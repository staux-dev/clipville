// Testes do formato da configuração (office-format.js). Rodar: node --test clipville/habblaud/office-format.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanConfig, DEFAULT_CONFIG, LIMITS, publishChanged, roomIdFor, sameConfig } from './office-format.js';

const STAUX = {
  version: 1,
  rooms: [
    { id: 'diretoria', name: 'Diretoria', agents: ['66666666-7777-4888-9999-aaaaaaaaaaaa'] },
    { id: 'comercial', name: 'Comercial', agents: ['b8742013-017f-4c14-b2cc-5ddc27dc249c', 'c5a14090-72cd-42d3-bcb0-03b3f7ca3f74'] },
  ],
  fallbackRoom: 'Escritório',
  hide: ['c2c58bc4-287e-42c2-929c-6a723bd838c2'],
  hideProcessAgents: true,
  titles: { '66666666-7777-4888-9999-aaaaaaaaaaaa': 'Coordenador' },
  accounts: [{ match: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff', name: 'Conta Max', short: 'T', color: '#f08a3c' }],
  people: [{ match: 'pessoaA0000000000000000000000001', name: 'Ana' }],
  orders: { to: ['66666666-7777-4888-9999-aaaaaaaaaaaa'], byUser: {} },
  publish: { action: 'publicar_proposta', url: 'https://hub.staux.dev/{pasta}/propostas/{nome}' },
  looks: {},
  createAgent: false,
};

const fails = (input, msgPart, code = 'invalid') => {
  const r = cleanConfig(input);
  assert.equal(r.ok, false, `devia recusar: ${JSON.stringify(input).slice(0, 120)}`);
  assert.equal(r.code, code);
  // A frase como a tela mostra (as lacunas preenchidas, como o tr() faz).
  const text = r.msg.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < r.args.length ? String(r.args[Number(i)]) : m));
  if (msgPart) assert.match(text, msgPart);
  return r;
};

test('o padrão do produto e a configuração da Staux passam iguais', () => {
  const d = cleanConfig(DEFAULT_CONFIG);
  assert.equal(d.ok, true);
  assert.deepEqual(d.config, { version: 1, rooms: [], hideProcessAgents: true, createAgent: true });
  const s = cleanConfig(STAUX);
  assert.equal(s.ok, true);
  assert.deepEqual(s.config, STAUX);
  assert.deepEqual(s.ignored, []);
});

test('campo desconhecido é jogado fora e listado', () => {
  const r = cleanConfig({ ...STAUX, extra: 1, rooms: [{ ...STAUX.rooms[0], cor: 'azul' }], accounts: [{ ...STAUX.accounts[0], note: 'x' }] });
  assert.equal(r.ok, true);
  assert.equal('extra' in r.config, false);
  assert.equal('cor' in r.config.rooms[0], false);
  assert.equal('note' in r.config.accounts[0], false);
  assert.deepEqual(r.ignored.sort(), ['accounts[0].note', 'extra', 'rooms[0].cor'].sort());
});

test('versão: só a 1', () => {
  fails({ rooms: [] }, /versão/);
  fails({ version: 2 }, /outra versão/);
  fails({ version: '1' }, /outra versão/);
  fails(null, /não é uma configuração/);
  fails([], /não é uma configuração/);
  fails('texto', /não é uma configuração/);
});

test('tamanho: até 64 KB', () => {
  const big = { version: 1, hide: [], titles: {} };
  for (let i = 0; i < 200; i++) big.titles[`agente-${i}`.padEnd(80, 'x')] = 'y'.repeat(60);
  for (let i = 0; i < 200; i++) big.hide.push(`h-${i}`.padEnd(80, 'z'));
  // Passa de 64 KB com a junk abaixo.
  big.junk = 'j'.repeat(LIMITS.bytes);
  fails(big, /64 KB/, 'too_large');
});

test('salas: identificação, nome, repetidos, limites', () => {
  fails({ version: 1, rooms: [{ id: 'A', name: 'x' }] }, /identificação/);
  fails({ version: 1, rooms: [{ id: 'a b', name: 'x' }] }, /identificação/);
  fails({ version: 1, rooms: [{ id: 'x'.repeat(41), name: 'x' }] }, /identificação/);
  fails({ version: 1, rooms: [{ id: 'a', name: '   ' }] }, /precisa de um nome/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'x'.repeat(41) }] }, /passa de 40/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Sala' }, { id: 'a', name: 'Outra' }] }, /mesma identificação/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Sala' }, { id: 'b', name: 'SALA' }] }, /mesmo nome/);
  fails({ version: 1, rooms: Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, name: `S${i}` })) }, /31 salas/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Sala', agents: 'Bilbo' }] }, /agentes da sala 1/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Sala', agents: Array.from({ length: 201 }, (_, i) => `a${i}`) }] }, /201 agentes/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Sala', agents: ['x'.repeat(81)] }] }, /80 letras/);
  // A sala geral não pode ter o nome de uma sala criada (nem o padrão "Escritório").
  fails({ version: 1, rooms: [{ id: 'a', name: 'escritório' }] }, /sala geral/);
  fails({ version: 1, rooms: [{ id: 'a', name: 'Recepção' }], fallbackRoom: 'recepção' }, /sala geral/);
  fails({ version: 1, fallbackRoom: '' }, /sala geral/);
  assert.equal(cleanConfig({ version: 1, rooms: [{ id: 'a', name: 'Escritório' }], fallbackRoom: 'Recepção' }).ok, true);
});

test('o mesmo agente em duas salas fica só na primeira; espaços e repetidos saem', () => {
  const r = cleanConfig({ version: 1, rooms: [{ id: 'a', name: 'A', agents: [' Bilbo ', 'Bilbo', ''] }, { id: 'b', name: 'B', agents: ['Bilbo', 'Gimli'] }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.config.rooms[0].agents, ['Bilbo']);
  assert.deepEqual(r.config.rooms[1].agents, ['Gimli']);
});

test('textos: controle e direção saem, espaços juntam; HTML fica como texto', () => {
  const r = cleanConfig({ version: 1, rooms: [{ id: 'a', name: ' <script>alert(1)</script>\n‮Sala ' }], titles: { Bilbo: '  Redator\tchefe ' } });
  assert.equal(r.ok, true);
  assert.equal(r.config.rooms[0].name, '<script>alert(1)</script> Sala');
  assert.equal(r.config.titles.Bilbo, 'Redator chefe');
  fails({ version: 1, titles: { Bilbo: 'x'.repeat(61) } }, /cargo de Bilbo passa de 60/);
  assert.deepEqual(cleanConfig({ version: 1, titles: { Bilbo: '  ' } }).config.titles, {});
});

test('contas: conexão, nome, letra e cor', () => {
  fails({ version: 1, accounts: [{ name: 'x' }] }, /conexão/);
  fails({ version: 1, accounts: [{ match: 'c', name: 'x'.repeat(61) }] }, /passa de 60/);
  fails({ version: 1, accounts: [{ match: 'c', short: 'ABC' }] }, /1 ou 2 letras/);
  fails({ version: 1, accounts: [{ match: 'c', color: 'red' }] }, /#rrggbb/);
  fails({ version: 1, accounts: [{ match: 'c', color: '#12345' }] }, /#rrggbb/);
  fails({ version: 1, accounts: Array.from({ length: 51 }, (_, i) => ({ match: `c${i}` })) }, /51 contas/);
  const r = cleanConfig({ version: 1, accounts: [{ match: 'c', color: '#ABCDEF', name: ' ', short: '' }, { match: 'c', name: 'repetida' }] });
  assert.deepEqual(r.config.accounts, [{ match: 'c', color: '#abcdef' }]);
});

test('contas: a mesma assinatura em duas conexões (sameAs, 0.12.0)', () => {
  const ok = cleanConfig({ version: 1, accounts: [{ match: 'pessoal', name: 'Max pessoal' }, { match: 'empresa', sameAs: ' pessoal ' }] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.config.accounts, [{ match: 'pessoal', name: 'Max pessoal' }, { match: 'empresa', sameAs: 'pessoal' }]);
  // Vazio é o mesmo que nada.
  assert.deepEqual(cleanConfig({ version: 1, accounts: [{ match: 'a', name: 'A', sameAs: '' }] }).config.accounts, [{ match: 'a', name: 'A' }]);
  fails({ version: 1, accounts: [{ match: 'a', sameAs: 'a' }] }, /dela mesma/);
  fails({ version: 1, accounts: [{ match: 'a', sameAs: 7 }] }, /não entende/);
  fails({ version: 1, accounts: [{ match: 'a', sameAs: 'x'.repeat(121) }] }, /não entende/);
  // Um nível só: nem cadeia, nem as duas apontando uma para a outra.
  fails({ version: 1, accounts: [{ match: 'a', sameAs: 'b' }, { match: 'b', sameAs: 'c' }] }, /por sua vez/);
  fails({ version: 1, accounts: [{ match: 'a', sameAs: 'b' }, { match: 'b', sameAs: 'a' }] }, /por sua vez/);
});

test('pessoas: código, nome de até 24 letras, repetidos e vazios saem', () => {
  fails({ version: 1, people: {} }, /lista de pessoas/);
  fails({ version: 1, people: ['Ana'] }, /pessoa 1 está num formato/);
  fails({ version: 1, people: [{ name: 'Ana' }] }, /código dela no Paperclip/);
  fails({ version: 1, people: [{ match: '  ', name: 'Ana' }] }, /código dela no Paperclip/);
  fails({ version: 1, people: [{ match: 'x'.repeat(121), name: 'Ana' }] }, /até 120 letras/);
  fails({ version: 1, people: [{ match: 'u1', name: 7 }] }, /nome da pessoa 1 precisa ter até 24/);
  fails({ version: 1, people: [{ match: 'u1', name: 'x'.repeat(25) }] }, /até 24 letras/);
  fails({ version: 1, people: Array.from({ length: 51 }, (_, i) => ({ match: `u${i}`, name: 'N' })) }, /51 pessoas/);
  const r = cleanConfig({
    version: 1,
    people: [
      { match: ' u1 ', name: '  <b>Ana</b>\n‮ ', apelido: 'x' },
      { match: 'u1', name: 'Repetida' },
      { match: 'u2', name: '   ' },
      { match: 'u3', name: 'x'.repeat(24) },
    ],
  });
  assert.equal(r.ok, true);
  // HTML fica como texto (a tela mostra como texto); controle e direção saem; nome vazio é nome nenhum.
  assert.deepEqual(r.config.people, [{ match: 'u1', name: '<b>Ana</b>' }, { match: 'u3', name: 'x'.repeat(24) }]);
  assert.deepEqual(r.ignored, ['people[0].apelido']);
  // Entra na ordem do formato, depois das contas.
  assert.deepEqual(Object.keys(cleanConfig({ orders: { to: 'any' }, people: [], accounts: [], version: 1 }).config), ['version', 'accounts', 'people', 'orders']);
});

test('regra de publicar: ação e endereço https', () => {
  fails({ version: 1, publish: { action: 'publicar proposta', url: 'https://x' } }, /regra de publicar/);
  fails({ version: 1, publish: { action: 'p', url: 'http://x' } }, /regra de publicar/);
  fails({ version: 1, publish: { action: 'p', url: 'javascript:alert(1)' } }, /regra de publicar/);
  fails({ version: 1, publish: { action: 'p', url: `https://${'x'.repeat(300)}` } }, /regra de publicar/);
  fails({ version: 1, publish: { action: 'p', url: 'https://x/"onmouseover=' } }, /regra de publicar/);
  fails({ version: 1, publish: { url: 'https://x' } }, /regra de publicar/);
  assert.equal(publishChanged(STAUX, { ...STAUX, publish: { action: 'publicar_proposta', url: 'https://outro/{pasta}/{nome}' } }), true);
  assert.equal(publishChanged(STAUX, { ...STAUX }), false);
  assert.equal(publishChanged({ version: 1 }, STAUX), true);
});

test('orders, looks, booleanos', () => {
  assert.deepEqual(cleanConfig({ version: 1, orders: { to: 'any' } }).config.orders, { to: 'any' });
  fails({ version: 1, orders: { to: 'todos' } }, /orders/);
  fails({ version: 1, orders: { byUser: { x: 1 } } }, /orders/);
  fails({ version: 1, looks: { Bilbo: 'x' } }, /"f" ou "m"/);
  fails({ version: 1, createAgent: 'sim' }, /createAgent/);
  fails({ version: 1, hideProcessAgents: 1 }, /hideProcessAgents/);
});

test('a configuração limpa sai na ordem do formato e compara igual', () => {
  const shuffled = { createAgent: false, publish: STAUX.publish, version: 1, rooms: STAUX.rooms };
  const r = cleanConfig(shuffled);
  assert.deepEqual(Object.keys(r.config), ['version', 'rooms', 'publish', 'createAgent']);
  assert.equal(sameConfig(r.config, cleanConfig({ version: 1, rooms: STAUX.rooms, publish: STAUX.publish, createAgent: false }).config), true);
});

test('identificação de sala nova a partir do nome', () => {
  assert.equal(roomIdFor('Sala de Reunião', []), 'sala-de-reuniao');
  assert.equal(roomIdFor('Sala de Reunião', ['sala-de-reuniao']), 'sala-de-reuniao-2');
  assert.equal(roomIdFor('!!!', []), 'sala');
  assert.match(roomIdFor('x'.repeat(80), []), /^[a-z0-9-]{1,40}$/);
});
