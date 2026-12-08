// Testes do processo de fundo (worker.src.js), com um Paperclip de mentira: estado em memória e lista de membros fixa.
// O kit do Paperclip é trocado por um substituto mínimo, só para carregar o arquivo. Rodar:
//   node --test clipville/plugin/worker.test.mjs
import { registerHooks } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

// O medidor de uso (0.9.1): por padrão, uma pasta que não existe, como numa instalação sem medidor. O teste do medidor
// troca por uma pasta própria e devolve no fim.
const NO_METER_DIR = join(tmpdir(), `cv-sem-medidor-${process.pid}`);
process.env.CLIPVILLE_USAGE_DIR = NO_METER_DIR;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@paperclipai/plugin-sdk') {
      return { url: 'data:text/javascript,export const definePlugin=(d)=>({definition:d});export const runWorker=()=>{};', shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { default: plugin, runMeterTickForTest } = await import('./worker.src.js');

const CO = 'cccccccc-0000-4000-8000-000000000001';
const OTHER = '11111111-2222-3333-4444-555555555555';
const DONO = 'usuario-dono-0001';
const ADMIN = 'usuario-admin-0002';
const VISITA = 'visitante-0001';

function fakeCtx() {
  const state = new Map();
  // 0.10.0: a configuração da extensão por empresa e o cofre (código do segredo -> valor), e quem pediu o quê ao cofre.
  const configs = new Map();
  const secrets = new Map();
  const resolved = [];
  const data = new Map();
  const actions = new Map();
  const logs = [];
  const key = (i) => `${i.scopeKind}:${i.scopeId}:${i.namespace ?? ''}:${i.stateKey}`;
  const ctx = {
    state: {
      async get(i) {
        await new Promise((r) => setTimeout(r, 2));
        return state.has(key(i)) ? structuredClone(state.get(key(i))) : null;
      },
      async set(i, v) {
        await new Promise((r) => setTimeout(r, 2));
        state.set(key(i), structuredClone(v));
      },
      async delete(i) {
        state.delete(key(i));
      },
    },
    access: {
      members: {
        async list({ companyId }) {
          if (companyId !== CO) return [];
          return [
            { principalType: 'user', principalId: DONO, status: 'active', membershipRole: 'owner' },
            { principalType: 'user', principalId: ADMIN, status: 'active', membershipRole: 'admin' },
            { principalType: 'user', principalId: VISITA, status: 'active', membershipRole: 'viewer' },
            { principalType: 'user', principalId: 'saiu', status: 'archived', membershipRole: 'admin' },
            { principalType: 'agent', principalId: 'agente-1', status: 'active', membershipRole: 'owner' },
          ];
        },
      },
    },
    data: { register: (k, fn) => data.set(k, fn) },
    actions: { register: (k, fn) => actions.set(k, fn) },
    config: {
      async get(companyId) {
        return structuredClone(configs.get(companyId) ?? {});
      },
    },
    secrets: {
      async resolve(ref, opts) {
        resolved.push({ ref, opts });
        if (!secrets.has(ref?.secretId)) throw new Error('Secret is not bound to plugin');
        return secrets.get(ref.secretId);
      },
    },
    logger: { info: (m, meta) => logs.push({ m, meta }), warn: (m, meta) => logs.push({ m, meta, warn: true }), error() {}, debug() {} },
  };
  return { ctx, state, data, actions, logs, configs, secrets, resolved };
}

async function setup() {
  const f = fakeCtx();
  await plugin.definition.setup(f.ctx);
  const as = (type, userId, companyId = CO) => ({ actor: { type, userId, agentId: type === 'agent' ? 'agente-1' : null, runId: null, companyId }, companyId });
  const act = (name, params, context = as('user', DONO)) => f.actions.get(name)({ ...params, companyId: params.companyId ?? CO }, context);
  const read = () => f.data.get('config')({ companyId: CO });
  return { ...f, as, act, read };
}

const ROOMS = { version: 1, rooms: [{ id: 'teste', name: 'Teste', agents: ['2ad835ba-8e39-41bd-af8f-d003820abe99'] }], createAgent: false };

const NO_CHARS = { rev: 0, items: {} };

test('sem nada guardado, a leitura devolve a versão 0, nenhuma configuração e nenhum boneco', async () => {
  const t = await setup();
  assert.deepEqual(await t.read(), { rev: 0, config: null, hasPrevious: false, characters: NO_CHARS });
});

test('pode configurar: dono e administrador sim; visitante, quem saiu, agente e sistema não', async () => {
  const t = await setup();
  assert.equal((await t.act('can-edit', {})).canEdit, true);
  assert.equal((await t.act('can-edit', {}, t.as('user', ADMIN))).canEdit, true);
  assert.equal((await t.act('can-edit', {}, t.as('user', VISITA))).canEdit, false);
  assert.equal((await t.act('can-edit', {}, t.as('user', 'saiu'))).canEdit, false);
  assert.equal((await t.act('can-edit', {}, t.as('agent', null))).canEdit, false);
  assert.equal((await t.act('can-edit', {}, t.as('system', null))).canEdit, false);
});

test('gravar: o dono grava, a versão sobe e a leitura devolve o que foi gravado, já limpo', async () => {
  const t = await setup();
  const r = await t.act('save-config', { config: { ...ROOMS, desconhecido: 1 }, baseRev: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.rev, 1);
  assert.equal('desconhecido' in r.config, false);
  const back = await t.read();
  assert.equal(back.rev, 1);
  assert.deepEqual(back.config, { version: 1, rooms: ROOMS.rooms, createAgent: false });
  assert.equal('updatedBy' in back, false);
  assert.equal(t.logs.at(-1).meta.rev, 1);
  assert.equal(JSON.stringify(t.logs).includes('Teste'), false, 'o log não leva o conteúdo');
});

test('agente, sistema, visitante e outra empresa não gravam', async () => {
  const t = await setup();
  for (const ctx of [t.as('agent', null), t.as('system', null), t.as('user', VISITA), t.as('user', DONO, OTHER)]) {
    const r = await t.act('save-config', { config: ROOMS, baseRev: 0 }, ctx);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'forbidden');
  }
  // Pessoa sem ator de pessoa (userId vazio) também não.
  assert.equal((await t.act('save-config', { config: ROOMS, baseRev: 0 }, t.as('user', null))).code, 'forbidden');
  // Empresa que a pessoa não integra: a lista de membros não a tem.
  assert.equal((await t.act('save-config', { config: ROOMS, baseRev: 0, companyId: OTHER }, t.as('user', DONO, OTHER))).code, 'forbidden');
  assert.deepEqual(await t.read(), { rev: 0, config: null, hasPrevious: false, characters: NO_CHARS });
});

test('conflito: duas gravações a partir da mesma versão, só a primeira passa', async () => {
  const t = await setup();
  const [a, b] = await Promise.all([
    t.act('save-config', { config: ROOMS, baseRev: 0 }),
    t.act('save-config', { config: { version: 1, rooms: [] }, baseRev: 0 }, t.as('user', ADMIN)),
  ]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, false);
  assert.equal(b.code, 'conflict');
  assert.equal(b.rev, 1);
  assert.deepEqual((await t.read()).config.rooms, ROOMS.rooms);
});

test('configuração inválida ou grande demais: recusada, nada gravado', async () => {
  const t = await setup();
  const bad = await t.act('save-config', { config: { version: 1, rooms: [{ id: 'x', name: '' }] }, baseRev: 0 });
  assert.equal(bad.code, 'invalid');
  const big = await t.act('save-config', { config: { version: 1, junk: 'x'.repeat(70_000) }, baseRev: 0 });
  assert.equal(big.code, 'too_large');
  const noBase = await t.act('save-config', { config: ROOMS });
  assert.equal(noBase.code, 'invalid');
  assert.equal((await t.read()).rev, 0);
});

test('voltar à anterior e voltar ao padrão', async () => {
  const t = await setup();
  assert.equal((await t.act('restore-previous', { baseRev: 0 })).code, 'nothing_to_restore');
  await t.act('save-config', { config: ROOMS, baseRev: 0 });
  const second = await t.act('save-config', { config: { version: 1, rooms: [], fallbackRoom: 'Recepção' }, baseRev: 1 });
  assert.equal(second.rev, 2);
  assert.equal(second.hasPrevious, true);
  const back = await t.act('restore-previous', { baseRev: 2 });
  assert.equal(back.ok, true);
  assert.equal(back.rev, 3);
  assert.deepEqual(back.config.rooms, ROOMS.rooms);
  // A anterior agora é a que foi trocada ("Recepção").
  assert.equal((await t.act('restore-previous', { baseRev: 3 })).config.fallbackRoom, 'Recepção');
  const reset = await t.act('reset-config', { baseRev: 4 });
  assert.deepEqual([reset.ok, reset.rev, reset.config], [true, 0, null]);
  assert.deepEqual(await t.read(), { rev: 0, config: null, hasPrevious: true, characters: NO_CHARS });
  // Depois de voltar ao padrão, a versão nova continua subindo (nunca repete um número já usado).
  const again = await t.act('save-config', { config: ROOMS, baseRev: 0 });
  assert.equal(again.rev, 5);
  // Conflito com quem ainda estava na versão de antes do padrão.
  assert.equal((await t.act('reset-config', { baseRev: 4 })).code, 'conflict');
});

test('quem não pode configurar também não volta à anterior nem ao padrão', async () => {
  const t = await setup();
  await t.act('save-config', { config: ROOMS, baseRev: 0 });
  assert.equal((await t.act('reset-config', { baseRev: 1 }, t.as('user', VISITA))).code, 'forbidden');
  assert.equal((await t.act('restore-previous', { baseRev: 1 }, t.as('agent', null))).code, 'forbidden');
  assert.equal((await t.read()).rev, 1);
});

// ---------------------------------------------------------------- bonecos (etapa 4)

const BILBO = 'b8742013-017f-4c14-b2cc-5ddc27dc249c';
const GIMLI = 'c5a14090-72cd-42d3-bcb0-03b3f7ca3f74';
const CURLY = { look: 'm', parts: { hairStyle: 'curly', hair: '#87593A', bottomStyle: 'shorts' } };
const text = (r) => r.msg.replace(/\{(\d+)\}/g, (m, i) => String(r.args[Number(i)] ?? m));

test('boneco: o dono grava, a versão sobe, a leitura traz o boneco limpo e o log não leva o conteúdo', async () => {
  const t = await setup();
  const r = await t.act('save-character', { agentId: BILBO, character: { ...CURLY, seed: 42 } });
  assert.equal(r.ok, true);
  assert.equal(r.rev, 1);
  assert.deepEqual(r.items, { [BILBO]: { seed: 42, look: 'm', parts: { hair: '#87593a', hairStyle: 'curly', bottomStyle: 'shorts' } } });
  const back = await t.read();
  assert.deepEqual(back.characters, { rev: 1, items: r.items });
  assert.equal('updatedBy' in back.characters, false);
  // A configuração não muda por causa do boneco.
  assert.equal(back.rev, 0);
  assert.equal(back.config, null);
  const log = t.logs.at(-1);
  assert.equal(log.meta.agentId, BILBO);
  assert.equal(log.meta.rev, 1);
  assert.equal(JSON.stringify(t.logs).includes('curly'), false, 'o log não leva o conteúdo');
});

test('boneco: a administradora também grava; dois bonecos ao mesmo tempo ficam os dois', async () => {
  const t = await setup();
  const [a, b] = await Promise.all([
    t.act('save-character', { agentId: BILBO, character: CURLY }),
    t.act('save-character', { agentId: GIMLI, character: { parts: { facialHair: 'beard' } } }, t.as('user', ADMIN)),
  ]);
  assert.equal(a.ok && b.ok, true);
  assert.deepEqual(new Set([a.rev, b.rev]), new Set([1, 2]));
  const back = await t.read();
  assert.equal(back.characters.rev, 2);
  assert.deepEqual(Object.keys(back.characters.items).sort(), [BILBO, GIMLI].sort());
  // No mesmo boneco, vale o último.
  await t.act('save-character', { agentId: BILBO, character: { look: 'f' } });
  assert.deepEqual((await t.read()).characters.items[BILBO], { look: 'f' });
});

test('boneco: agente, sistema, visitante, quem saiu e outra empresa não gravam', async () => {
  const t = await setup();
  for (const ctx of [t.as('agent', null), t.as('system', null), t.as('user', VISITA), t.as('user', 'saiu'), t.as('user', DONO, OTHER), t.as('user', null)]) {
    for (const [name, params] of [
      ['save-character', { agentId: BILBO, character: CURLY }],
      ['reset-character', { agentId: BILBO }],
      ['replace-characters', { items: { [BILBO]: CURLY } }],
    ]) {
      const r = await t.act(name, params, ctx);
      assert.equal(r.ok, false, `${name} devia recusar`);
      assert.equal(r.code, 'forbidden');
    }
  }
  assert.deepEqual((await t.read()).characters, NO_CHARS);
});

test('boneco fora do formato e código de agente inválido: recusados com a frase, nada gravado', async () => {
  const t = await setup();
  const bad = await t.act('save-character', { agentId: BILBO, character: { parts: { hairStyle: 'chapeu' } } });
  assert.equal(bad.code, 'invalid');
  assert.equal(text(bad), `No boneco de ${BILBO}, a peça hairStyle não aceita o valor chapeu.`);
  assert.equal((await t.act('save-character', { agentId: BILBO, character: { name: 'Bilbo' } })).code, 'invalid');
  assert.equal((await t.act('save-character', { agentId: BILBO, character: { seed: -5 } })).code, 'invalid');
  for (const agentId of [undefined, '', '   ', 7, 'x'.repeat(81)]) {
    assert.match(text(await t.act('save-character', { agentId, character: CURLY })), /fora do tamanho/);
    assert.match(text(await t.act('reset-character', { agentId })), /fora do tamanho/);
  }
  assert.deepEqual((await t.read()).characters, NO_CHARS);
});

test('boneco vazio volta ao sorteio; voltar ao sorteio sem boneco guardado responde ok e não grava', async () => {
  const t = await setup();
  const none = await t.act('reset-character', { agentId: BILBO });
  assert.deepEqual(none, { ok: true, rev: 0, items: {} });
  await t.act('save-character', { agentId: BILBO, character: CURLY });
  await t.act('save-character', { agentId: GIMLI, character: CURLY });
  const empty = await t.act('save-character', { agentId: BILBO, character: { parts: {} } });
  assert.equal(empty.rev, 3);
  assert.deepEqual(Object.keys(empty.items), [GIMLI]);
  const reset = await t.act('reset-character', { agentId: GIMLI });
  assert.deepEqual([reset.ok, reset.rev, reset.items], [true, 4, {}]);
  const again = await t.act('reset-character', { agentId: GIMLI });
  assert.deepEqual([again.ok, again.rev], [true, 4]);
  assert.equal((await t.read()).characters.rev, 4);
});

test('boneco de número 201: recusado; trocar um dos 200 que já existem continua valendo', async () => {
  const t = await setup();
  const items = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`agente-${i}`, { look: 'm' }]));
  assert.equal((await t.act('replace-characters', { items })).ok, true);
  const extra = await t.act('save-character', { agentId: 'agente-novo', character: CURLY });
  assert.deepEqual([extra.ok, extra.code], [false, 'too_many']);
  assert.equal((await t.act('save-character', { agentId: 'agente-7', character: CURLY })).ok, true);
  assert.equal(Object.keys((await t.read()).characters.items).length, 200);
  // O mapa importado com 201 também é recusado inteiro.
  const big = await t.act('replace-characters', { items: { ...items, 'agente-200': CURLY } });
  assert.equal(big.code, 'invalid');
  assert.equal(text(big), 'São 201 bonecos; o limite é 200.');
});

test('trocar todos (Importar): grava o mapa limpo, guarda o de antes; um boneco inválido recusa tudo', async () => {
  const t = await setup();
  await t.act('save-character', { agentId: BILBO, character: CURLY });
  const before = await t.read();
  const r = await t.act('replace-characters', { items: { [GIMLI]: { parts: { facialHair: 'beard', hair: '#B0703C' } }, vazio: {} } });
  assert.equal(r.ok, true);
  assert.equal(r.rev, 2);
  assert.deepEqual(r.items, { [GIMLI]: { parts: { hair: '#b0703c', facialHair: 'beard' } } });
  assert.deepEqual((await t.read()).characters.items, r.items);
  const prev = t.state.get(`company:${CO}::characters.prev`);
  assert.deepEqual(prev.items, before.characters.items);
  assert.equal(prev.rev, 1);
  const bad = await t.act('replace-characters', { items: { [BILBO]: CURLY, outro: { parts: { hair: 'azul' } } } });
  assert.equal(bad.code, 'invalid');
  assert.match(text(bad), /No boneco de outro, a cor da peça hair/);
  assert.deepEqual((await t.read()).characters, { rev: 2, items: r.items });
  for (const items of [null, [], 'x']) assert.equal((await t.act('replace-characters', { items })).code, 'invalid');
});

test('voltar ao padrão, voltar à anterior e salvar a configuração não mexem nos bonecos', async () => {
  const t = await setup();
  await t.act('save-character', { agentId: BILBO, character: CURLY });
  await t.act('save-config', { config: ROOMS, baseRev: 0 });
  await t.act('save-config', { config: { version: 1, rooms: [] }, baseRev: 1 });
  await t.act('restore-previous', { baseRev: 2 });
  await t.act('reset-config', { baseRev: 3 });
  const back = await t.read();
  assert.equal(back.config, null);
  assert.deepEqual(back.characters.rev, 1);
  assert.deepEqual(Object.keys(back.characters.items), [BILBO]);
  // E gravar boneco não mexe na configuração nem conta como conflito para ela (depois do padrão, a versão nova é a 4).
  assert.equal((await t.act('save-config', { config: ROOMS, baseRev: 0 })).rev, 4);
  await t.act('save-character', { agentId: GIMLI, character: CURLY });
  assert.equal((await t.act('save-config', { config: { version: 1, rooms: [] }, baseRev: 4 })).ok, true);
});

// ---------------------------------------------------------------- quem está no Clipville (0.9.0)

const T0 = Date.parse('2026-12-07T14:00:00.000Z');
/** Conta os pedidos à lista de membros e deixa tirar alguém da empresa no meio do teste. */
function watchMembers(t) {
  const original = t.ctx.access.members.list;
  const w = { calls: 0, gone: new Set() };
  t.ctx.access.members.list = async (q) => {
    w.calls++;
    return (await original(q)).filter((m) => !w.gone.has(m.principalId));
  };
  return w;
}

test('presença: cada pessoa vê as outras, por ordem de chegada, com a aba à vista ou escondida; nada é gravado', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  const a = await t.act('presence', { visible: true });
  // Sem a pasta do medidor nem o medidor da extensão ligado, as listas de números e de medidores vêm vazias.
  assert.deepEqual(a, { ok: true, people: [{ userId: DONO, visible: true, since: '2026-12-07T14:00:00.000Z' }], usage: [], meters: [] });
  tc.mock.timers.tick(5_000);
  const b = await t.act('presence', { visible: false }, t.as('user', ADMIN));
  assert.deepEqual(b.people, [
    { userId: DONO, visible: true, since: '2026-12-07T14:00:00.000Z' },
    { userId: ADMIN, visible: false, since: '2026-12-07T14:00:05.000Z' },
  ]);
  // O aviso seguinte não muda o "desde quando" e troca só a visibilidade.
  tc.mock.timers.tick(30_000);
  const c = await t.act('presence', { visible: false });
  assert.deepEqual(c.people.map((p) => [p.userId, p.visible, p.since]), [
    [DONO, false, '2026-12-07T14:00:00.000Z'],
    [ADMIN, false, '2026-12-07T14:00:05.000Z'],
  ]);
  // Qualquer membro ativo aparece, de qualquer papel.
  assert.equal((await t.act('presence', { visible: true }, t.as('user', VISITA))).people.length, 3);
  assert.equal(t.state.size, 0, 'a presença não grava nada');
});

test('presença: quem não avisa há mais de 90 segundos sai da lista; quem volta depois começa de novo', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  await t.act('presence', { visible: true }, t.as('user', ADMIN));
  tc.mock.timers.tick(90_000);
  assert.equal((await t.act('presence', { visible: true })).people.length, 2, 'com 90 segundos ainda aparece');
  tc.mock.timers.tick(1_000);
  assert.deepEqual((await t.act('presence', { visible: true })).people.map((p) => p.userId), [DONO]);
  const back = await t.act('presence', { visible: true }, t.as('user', ADMIN));
  assert.deepEqual(back.people.at(-1), { userId: ADMIN, visible: true, since: new Date(T0 + 91_000).toISOString() });
});

test('presença: agente, sistema, pessoa sem código, quem saiu, quem não é membro e outra empresa são recusados', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  for (const ctx of [t.as('agent', null), t.as('system', null), t.as('user', null), t.as('user', 'saiu'), t.as('user', 'estranho-0001'), t.as('user', DONO, OTHER)]) {
    assert.deepEqual(await t.act('presence', { visible: true }, ctx), { ok: false, code: 'forbidden' });
  }
  // Empresa que a pessoa não integra: a lista de membros não a tem.
  assert.deepEqual(await t.act('presence', { visible: true, companyId: OTHER }, t.as('user', DONO, OTHER)), { ok: false, code: 'forbidden' });
  // Nenhum recusado entrou na lista.
  assert.deepEqual((await t.act('presence', { visible: true })).people.map((p) => p.userId), [DONO]);
});

test('presença: do pedido só vale "aba à vista"; o resto é ignorado e o que não for true conta como escondida', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  const r = await t.act('presence', { visible: true, userId: ADMIN, since: 0, at: 0, people: [{ userId: VISITA }] });
  assert.deepEqual(r.people, [{ userId: DONO, visible: true, since: '2026-12-07T14:00:00.000Z' }]);
  for (const visible of ['sim', 1, undefined, null]) {
    assert.equal((await t.act('presence', { visible })).people[0].visible, false);
  }
});

test('presença: a lista de membros é lida no máximo uma vez por minuto; quem sai da empresa some da lista', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  const w = watchMembers(t);
  await t.act('presence', { visible: true });
  await t.act('presence', { visible: true }, t.as('user', ADMIN));
  tc.mock.timers.tick(59_000);
  await t.act('presence', { visible: true });
  assert.equal(w.calls, 1);
  // As gravações continuam conferindo o papel a cada pedido (não usam a lista guardada).
  await t.act('can-edit', {});
  assert.equal(w.calls, 2);
  w.gone.add(ADMIN);
  tc.mock.timers.tick(1_000);
  assert.deepEqual((await t.act('presence', { visible: true })).people.map((p) => p.userId), [DONO]);
  assert.equal(w.calls, 3);
  assert.deepEqual(await t.act('presence', { visible: true }, t.as('user', ADMIN)), { ok: false, code: 'forbidden' });
});

// ---------------------------------------------------------------- várias abas e o medidor de uso (0.9.1)

test('presença por aba: à vista se qualquer aba estiver à vista; o aviso da aba de trás não apaga o da frente', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  const outra = t.as('user', ADMIN);
  await t.act('presence', { visible: true, tab: 'frente' }, outra);
  tc.mock.timers.tick(1_000);
  // A aba de trás avisa por último, escondida: na 0.9.0, isso deixava a outra pessoa cinza com a aba da frente aberta.
  await t.act('presence', { visible: false, tab: 'tras' }, outra);
  const r = await t.act('presence', { visible: true, tab: 'neo' });
  assert.deepEqual(r.people.map((p) => [p.userId, p.visible]), [[ADMIN, true], [DONO, true]]);
  // A da frente também escondida: nenhuma aba dela à vista.
  await t.act('presence', { visible: false, tab: 'frente' }, outra);
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).people.map((p) => p.visible), [false, true]);
  // A da frente volta e depois fecha (para de avisar); a de trás continua avisando, escondida.
  await t.act('presence', { visible: true, tab: 'frente' }, outra);
  tc.mock.timers.tick(60_000);
  await t.act('presence', { visible: false, tab: 'tras' }, outra);
  assert.equal((await t.act('presence', { visible: true, tab: 'neo' })).people[0].visible, true, 'com 60 segundos a da frente ainda conta');
  tc.mock.timers.tick(31_000);
  const after = await t.act('presence', { visible: false, tab: 'tras' }, outra);
  // A da frente passou de 90 segundos sem avisar e saiu; a pessoa continua, cinza, com o mesmo "desde quando".
  assert.deepEqual(after.people.map((p) => [p.userId, p.visible, p.since]), [
    [ADMIN, false, '2026-12-07T14:00:00.000Z'],
    [DONO, true, '2026-12-07T14:00:01.000Z'],
  ]);
  assert.equal(t.state.size, 0, 'a presença por aba também não grava nada');
});

test('presença por aba: código fora do formato conta como uma aba só; com mais de 10 abas, sai a que avisou há mais tempo', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const t = await setup();
  // Tela da 0.9.0 (sem código) e códigos inválidos caem todos na mesma aba: o último aviso, escondido, vale para ela.
  await t.act('presence', { visible: true });
  for (const tab of ['', 'a b', 'x'.repeat(65), 7, null, '../etc', { id: 'x' }]) await t.act('presence', { visible: false, tab });
  assert.equal((await t.act('presence', { visible: false, tab: '-' })).people[0].visible, false, 'eram todas a mesma aba');
  const outra = t.as('user', ADMIN);
  const mine = (r) => r.people.find((p) => p.userId === ADMIN);
  await t.act('presence', { visible: true, tab: 'velha' }, outra);
  for (let i = 0; i < 9; i++) {
    tc.mock.timers.tick(1);
    await t.act('presence', { visible: false, tab: `aba-${i}` }, outra);
  }
  assert.equal(mine(await t.act('presence', { visible: false, tab: 'aba-8' }, outra)).visible, true, 'dez abas: a velha, à vista, ainda conta');
  tc.mock.timers.tick(1);
  assert.equal(mine(await t.act('presence', { visible: false, tab: 'aba-9' }, outra)).visible, false, 'a 11ª aba tira a que avisou há mais tempo');
});

test('medidor de uso: a resposta da presença traz só os números conferidos da empresa de quem pede, sem o código da empresa', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const dir = mkdtempSync(join(tmpdir(), 'cv-medidor-'));
  process.env.CLIPVILLE_USAGE_DIR = dir;
  tc.after(() => {
    process.env.CLIPVILLE_USAGE_DIR = NO_METER_DIR;
    rmSync(dir, { recursive: true, force: true });
  });
  const good = {
    v: 1,
    companyId: CO,
    connectionId: 'conexao-max-0001',
    measuredAt: T0 - 60_000,
    fiveHour: { utilization: 25, resetsAt: T0 + 3_600_000 },
    sevenDay: { utilization: 31, resetsAt: T0 + 86_400_000 },
  };
  const put = (name, v) => writeFileSync(join(dir, name), typeof v === 'string' ? v : JSON.stringify(v));
  put('conexao-max-0001.json', { ...good, token: 'nao-pode-passar' });
  put('outra-empresa.json', { ...good, companyId: OTHER, connectionId: 'outra-empresa' });
  put('torto.json', '{"v":1,');
  put('fora-da-faixa.json', { ...good, connectionId: 'fora', fiveHour: { utilization: 250 }, sevenDay: { utilization: -3 } });
  put('grande.json', { ...good, connectionId: 'grande', lixo: 'x'.repeat(5000) });
  put('versao-2.json', { ...good, v: 2, connectionId: 'versao-2' });
  put('leia-me.txt', good);
  const t = await setup();
  const { companyId: _company, v: _version, ...expected } = good;
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).usage, [expected]);
  // Quem não é da empresa não recebe nada: nem a lista de pessoas, nem os números.
  assert.deepEqual(await t.act('presence', { visible: true, companyId: OTHER }, t.as('user', DONO, OTHER)), { ok: false, code: 'forbidden' });
  // A pasta é relida no máximo a cada 10 segundos.
  put('conexao-max-0001.json', { ...good, measuredAt: T0 + 5_000, fiveHour: { utilization: 40 } });
  tc.mock.timers.tick(9_999);
  assert.equal((await t.act('presence', { visible: true, tab: 'neo' })).usage[0].fiveHour.utilization, 25);
  tc.mock.timers.tick(1);
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).usage, [{ ...expected, measuredAt: T0 + 5_000, fiveHour: { utilization: 40 } }]);
  // A pasta sumiu (o medidor foi desinstalado): na releitura seguinte, a lista fica vazia.
  rmSync(dir, { recursive: true, force: true });
  tc.mock.timers.tick(10_000);
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).usage, []);
});

test('código "__proto__" não troca o protótipo do mapa guardado', async () => {
  const t = await setup();
  const r = await t.act('save-character', { agentId: '__proto__', character: { look: 'f' } });
  assert.equal(r.ok, true);
  assert.equal(Object.getPrototypeOf(r.items), Object.prototype);
  assert.deepEqual(JSON.parse(JSON.stringify((await t.read()).characters.items)), JSON.parse('{"__proto__": {"look": "f"}}'));
  assert.equal((await t.act('reset-character', { agentId: '__proto__' })).rev, 2);
});

// ------------------------------------------------------------------ o medidor dentro da extensão (0.10.0)

const GOOD_KEY = 'sk-ant-oat01-chave-boa-de-teste-0123456789';
const SECRET_GOOD = 'aaaaaaaa-0000-4000-8000-000000000001';
const SECRET_BAD = 'aaaaaaaa-0000-4000-8000-000000000002';
const SECRET_GONE = 'aaaaaaaa-0000-4000-8000-000000000003';
const CONN = 'conexao-max-0001';

/** Um Claude Code de mentira: anota cada chamada e responde como o de verdade (aviso de uso com a chave boa; 401 sem ela). */
function fakeClaude(tc) {
  const dir = mkdtempSync(join(tmpdir(), 'cv-claude-falso-'));
  tc.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = join(dir, 'chamadas.txt');
  const path = join(dir, 'claude-falso.mjs');
  writeFileSync(
    path,
    `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const t = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? '';
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), home: process.env.HOME ?? '', good: t === ${JSON.stringify(GOOD_KEY)}, keyInArgs: t !== '' && process.argv.join(' ').includes(t), env: Object.keys(process.env).sort() }) + '\\n');
if (t === ${JSON.stringify(GOOD_KEY)}) {
  console.log(JSON.stringify({ type: 'system', subtype: 'init' }));
  console.log(JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.06, resetsAt: 1796679600 }, seven_day: { utilization: 0.36, resetsAt: 1796788800 } } } }));
  console.log(JSON.stringify({ type: 'result', subtype: 'success' }));
} else {
  console.log(JSON.stringify({ type: 'system', subtype: 'api_retry', error_status: 401, error: 'authentication_failed' }));
}
`,
    { mode: 0o755 },
  );
  return { path, calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []) };
}

const meterCfg = (claude, secretId = SECRET_GOOD, extra = {}) => ({ usageMeters: [{ connectionId: CONN, token: { type: 'secret_ref', secretId } }], claudeCommand: claude, ...extra });

test('medidor da extensão: mede só com alguém olhando, uma vez a cada 5 minutos por conta; a chave não aparece em lugar nenhum', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const fake = fakeClaude(tc);
  const t = await setup();
  t.configs.set(CO, meterCfg(fake.path));
  t.secrets.set(SECRET_GOOD, GOOD_KEY);
  // Ninguém olhando: o relógio não mede.
  await runMeterTickForTest();
  assert.equal(fake.calls().length, 0, 'sem ninguém na empresa, nenhuma medição');
  // Alguém com a aba escondida: também não.
  const hidden = await t.act('presence', { visible: false, tab: 'neo' });
  assert.deepEqual(hidden.meters, [{ connectionId: CONN, state: 'waiting' }]);
  await runMeterTickForTest();
  assert.equal(fake.calls().length, 0, 'aba escondida não conta');
  // Com a aba à vista, a próxima volta do relógio mede.
  await t.act('presence', { visible: true, tab: 'neo' });
  await runMeterTickForTest();
  const calls = fake.calls();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].good, true, 'a chave do cofre chegou ao Claude Code');
  assert.equal(calls[0].keyInArgs, false, 'a chave não vai na linha de comando');
  assert.deepEqual(calls[0].args, ['-p', 'ok', '--model', 'haiku', '--output-format', 'stream-json', '--verbose', '--tools', '', '--system-prompt', 'Responda apenas: ok', '--max-turns', '1', '--no-session-persistence', '--strict-mcp-config']);
  assert.ok(calls[0].home && !existsSync(calls[0].home), 'a pasta de trabalho da medição foi apagada');
  assert.deepEqual(t.resolved.map((x) => x.opts), [{ companyId: CO, configPath: 'usageMeters.0.token' }]);
  const r = await t.act('presence', { visible: true, tab: 'neo' });
  assert.deepEqual(r.usage, [{ connectionId: CONN, measuredAt: T0, fiveHour: { utilization: 6, resetsAt: 1796679600_000 }, sevenDay: { utilization: 36, resetsAt: 1796788800_000 } }]);
  assert.deepEqual(r.meters, [{ connectionId: CONN, state: 'ok', measuredAt: T0 }]);
  // Nem registro nem resposta levam a chave ou o código do segredo.
  assert.ok(!JSON.stringify(t.logs).includes(GOOD_KEY) && !JSON.stringify(r).includes(GOOD_KEY));
  assert.ok(!JSON.stringify(r).includes(SECRET_GOOD));
  // Antes de 5 minutos, não mede de novo; depois, mede.
  tc.mock.timers.tick(299_999);
  await t.act('presence', { visible: true, tab: 'neo' });
  await runMeterTickForTest();
  assert.equal(fake.calls().length, 1);
  tc.mock.timers.tick(1);
  await runMeterTickForTest();
  assert.equal(fake.calls().length, 2);
});

test('medidor da extensão: chave recusada, segredo fora do cofre e programa que não existe viram estado de erro com o motivo', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const fake = fakeClaude(tc);
  const t = await setup();
  t.secrets.set(SECRET_BAD, 'sk-ant-oat01-chave-que-a-anthropic-recusa');
  const errorOf = async () => (await t.act('presence', { visible: true, tab: 'neo' })).meters[0];
  t.configs.set(CO, meterCfg(fake.path, SECRET_BAD));
  await t.act('presence', { visible: true, tab: 'neo' });
  await runMeterTickForTest();
  assert.deepEqual(await errorOf(), { connectionId: CONN, state: 'error', code: 'key_refused', at: T0 });
  // Outra chave: a configuração muda (como pela tela), a conta começa do zero e mede na próxima volta.
  await plugin.definition.onConfigChanged(meterCfg(fake.path, SECRET_GONE), { companyId: CO });
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).meters, [{ connectionId: CONN, state: 'waiting' }]);
  await runMeterTickForTest();
  assert.equal((await errorOf()).code, 'key_unavailable');
  assert.equal(fake.calls().length, 1, 'sem chave, o Claude Code nem é chamado');
  await plugin.definition.onConfigChanged(meterCfg('/caminho/que/nao/existe/claude'), { companyId: CO });
  t.secrets.set(SECRET_GOOD, GOOD_KEY);
  await runMeterTickForTest();
  assert.equal((await errorOf()).code, 'no_claude');
  assert.ok(!JSON.stringify(t.logs).includes('chave-que-a-anthropic-recusa'));
});

test('medidor da extensão: conta tirada da configuração some da resposta; outra empresa não vê nada; configuração torta não mede', async (tc) => {
  tc.mock.timers.enable({ apis: ['Date'], now: T0 });
  const fake = fakeClaude(tc);
  const t = await setup();
  t.secrets.set(SECRET_GOOD, GOOD_KEY);
  t.configs.set(CO, meterCfg(fake.path));
  await t.act('presence', { visible: true, tab: 'neo' });
  await runMeterTickForTest();
  assert.equal((await t.act('presence', { visible: true, tab: 'neo' })).usage.length, 1);
  assert.deepEqual(await t.act('presence', { visible: true, companyId: OTHER }, t.as('user', DONO, OTHER)), { ok: false, code: 'forbidden' });
  await plugin.definition.onConfigChanged({ usageMeters: [] }, { companyId: CO });
  const off = await t.act('presence', { visible: true, tab: 'neo' });
  assert.deepEqual(off.meters, []);
  assert.deepEqual(off.usage, [], 'desligado, o número medido aqui sai junto');
  // Configuração torta (código de segredo que não é UUID, programa com "..", conta repetida): só o que presta vale.
  await plugin.definition.onConfigChanged(
    {
      claudeCommand: '/usr/../bin/sh',
      usageMeters: [
        { connectionId: 'x y', token: { type: 'secret_ref', secretId: SECRET_GOOD } },
        { connectionId: CONN, token: { type: 'secret_ref', secretId: 'nao-e-uuid' } },
        { connectionId: CONN, token: SECRET_GOOD },
      ],
    },
    { companyId: CO },
  );
  assert.deepEqual((await t.act('presence', { visible: true, tab: 'neo' })).meters, []);
  await runMeterTickForTest();
  assert.equal(fake.calls().length, 1);
});
