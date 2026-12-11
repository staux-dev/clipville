// Clipville: o formato da configuração do escritório (versão 1) e a conferência dele.
//
// Um módulo só para os três lugares que conferem a configuração: o processo de fundo da extensão (plugin/worker.src.js,
// que é quem decide de verdade antes de gravar), a prévia (preview.mjs) e a tela (adapter.ts e office-config.ts, que
// repetem a conferência só para avisar antes). Assim não existem duas versões da regra.
// JavaScript puro, sem dependência, para rodar no Node e no navegador; os tipos para a tela estão em office-format.d.ts.
//
// As frases de erro saem em português, com lacunas {0}, {1}: a tela as passa por tr() (o inglês está em locale-en.ts).

import { cleanForms, isFormError } from './form-format.js';

export const FORMAT_VERSION = 1;

/** O padrão do produto: nenhuma sala criada, todos na sala geral, programas sem IA escondidos, botão "Novo agente" à vista. */
export const DEFAULT_CONFIG = Object.freeze({ version: 1, rooms: [], hideProcessAgents: true, createAgent: true });

/** Nome da sala geral quando a configuração não diz outro. */
export const DEFAULT_FALLBACK = 'Escritório';

export const LIMITS = Object.freeze({
  bytes: 64 * 1024,
  rooms: 30,
  roomId: 40,
  roomName: 40,
  roomAgents: 200,
  agentKey: 80,
  hide: 200,
  titles: 200,
  title: 60,
  looks: 200,
  accounts: 50,
  match: 120,
  accountName: 60,
  short: 2,
  people: 50,
  personName: 24,
  ordersTo: 50,
  byUser: 50,
  userKey: 120,
  publishAction: 60,
  publishUrl: 300,
});

const ROOM_ID = /^[a-z0-9-]{1,40}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const ACTION = /^[a-z0-9_]{1,60}$/;
/** Campos do formato, na ordem em que a configuração limpa sai. */
const FIELDS = ['version', 'rooms', 'fallbackRoom', 'hide', 'hideProcessAgents', 'titles', 'accounts', 'people', 'orders', 'publish', 'forms', 'looks', 'createAgent'];

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (s) => [...s].length;
/** Para comparar nomes: sem diferença de maiúsculas e com os acentos numa forma só. */
export const sameName = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

/**
 * Texto que vai para a tela: tira caracteres de controle e de direção do texto (que fariam um nome parecer outro),
 * junta os espaços e corta as pontas.
 */
export function cleanText(s) {
  return String(s)
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tamanho do texto em bytes (UTF-8), igual no Node e no navegador. */
export function byteSize(text) {
  return new TextEncoder().encode(text).length;
}

/** Uma identificação de sala nova a partir do nome: "Sala de Reunião" -> "sala-de-reuniao" (com sufixo se repetir). */
export function roomIdFor(name, taken) {
  const base =
    String(name)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'sala';
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const id = `${base}-${n}`;
    if (!used.has(id)) return id;
  }
  return `${base}-${Date.now().toString(36)}`.slice(0, 40);
}

class Invalid extends Error {
  constructor(code, msg, args) {
    super(msg);
    this.code = code;
    this.args = args;
  }
}

const bad = (msg, ...args) => {
  throw new Invalid('invalid', msg, args);
};

/**
 * Lista de textos curtos (ids ou nomes de agente): corta as pontas, tira os vazios e os repetidos. `tooMany` e `wrong`
 * são [frase, ...lacunas]; a frase de "demais" recebe ainda a quantidade e o limite.
 */
function keyList(v, max, tooMany, wrong) {
  if (!Array.isArray(v)) bad(...wrong);
  if (v.length > max) bad(...tooMany, v.length, max);
  const out = [];
  for (const raw of v) {
    if (typeof raw !== 'string') bad(...wrong);
    const k = raw.trim();
    if (count(k) > LIMITS.agentKey) bad('Um agente da lista tem mais de {0} letras no nome ou no código.', LIMITS.agentKey);
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/**
 * Confere e limpa uma configuração. Devolve { ok: true, config, ignored } com a configuração no formato limpo (só os
 * campos conhecidos, na ordem do formato) e a lista dos campos desconhecidos que foram jogados fora; ou
 * { ok: false, code: 'invalid' | 'too_large', msg, args } com a frase do problema.
 */
export function cleanConfig(input) {
  try {
    return { ok: true, ...clean(input) };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, code: err.code, msg: err.message, args: err.args };
    return { ok: false, code: 'invalid', msg: 'A configuração está num formato que o Clipville não entende.', args: [] };
  }
}

function clean(input) {
  if (!isObject(input)) bad('O arquivo não é uma configuração do Clipville.');
  let text;
  try {
    text = JSON.stringify(input);
  } catch {
    bad('O arquivo não é uma configuração do Clipville.');
  }
  if (byteSize(text) > LIMITS.bytes) throw new Invalid('too_large', 'A configuração passa de {0} KB.', [LIMITS.bytes / 1024]);
  const ignored = Object.keys(input).filter((k) => !FIELDS.includes(k));
  if (input.version === undefined) bad('Falta a versão do formato ("version": 1).');
  if (input.version !== FORMAT_VERSION) bad('Esta configuração é de outra versão do formato ({0}); o Clipville lê a versão 1.', String(input.version).slice(0, 20));
  const out = { version: FORMAT_VERSION };

  // Salas
  if (input.rooms !== undefined) {
    const rooms = input.rooms;
    if (!Array.isArray(rooms)) bad('A lista de salas está num formato que o Clipville não entende.');
    if (rooms.length > LIMITS.rooms) bad('São {0} salas; o limite é {1}.', rooms.length, LIMITS.rooms);
    const placed = new Set();
    out.rooms = rooms.map((r, i) => {
      const n = i + 1;
      if (!isObject(r)) bad('A sala {0} está num formato que o Clipville não entende.', n);
      for (const k of Object.keys(r)) if (!['id', 'name', 'agents'].includes(k)) ignored.push(`rooms[${i}].${k}`);
      if (typeof r.id !== 'string' || !ROOM_ID.test(r.id)) bad('A identificação da sala {0} precisa ter de 1 a 40 letras minúsculas, números ou hífens.', n);
      if (typeof r.name !== 'string') bad('A sala {0} precisa de um nome.', n);
      const name = cleanText(r.name);
      if (!name) bad('A sala {0} precisa de um nome.', n);
      if (count(name) > LIMITS.roomName) bad('O nome da sala {0} passa de {1} letras.', n, LIMITS.roomName);
      const agents = r.agents === undefined ? [] : keyList(r.agents, LIMITS.roomAgents, ['A sala {0} tem {1} agentes; o limite é {2}.', n], ['Os agentes da sala {0} estão num formato que o Clipville não entende.', n]);
      // O mesmo agente em duas salas fica só na primeira.
      const own = agents.filter((a) => !placed.has(a));
      for (const a of own) placed.add(a);
      return { id: r.id, name, agents: own };
    });
    const ids = new Set();
    for (const r of out.rooms) {
      if (ids.has(r.id)) bad('Duas salas têm a mesma identificação ({0}).', r.id);
      ids.add(r.id);
    }
    out.rooms.forEach((r, i) => {
      if (out.rooms.slice(0, i).some((o) => sameName(o.name, r.name))) bad('Duas salas têm o mesmo nome ({0}).', r.name);
    });
  }

  // Sala geral
  if (input.fallbackRoom !== undefined) {
    if (typeof input.fallbackRoom !== 'string') bad('O nome da sala geral precisa ter de 1 a {0} letras.', LIMITS.roomName);
    const name = cleanText(input.fallbackRoom);
    if (!name || count(name) > LIMITS.roomName) bad('O nome da sala geral precisa ter de 1 a {0} letras.', LIMITS.roomName);
    out.fallbackRoom = name;
  }
  const general = out.fallbackRoom ?? DEFAULT_FALLBACK;
  for (const r of out.rooms ?? []) if (sameName(r.name, general)) bad('A sala geral tem o mesmo nome que outra sala ({0}).', r.name);

  // Agentes escondidos
  if (input.hide !== undefined) out.hide = keyList(input.hide, LIMITS.hide, ['São {0} agentes escondidos; o limite é {1}.'], ['A lista de agentes escondidos está num formato que o Clipville não entende.']);
  if (input.hideProcessAgents !== undefined) {
    if (typeof input.hideProcessAgents !== 'boolean') bad('O campo {0} só aceita true ou false.', 'hideProcessAgents');
    out.hideProcessAgents = input.hideProcessAgents;
  }

  // Cargos
  if (input.titles !== undefined) {
    if (!isObject(input.titles)) bad('Os cargos estão num formato que o Clipville não entende.');
    const entries = Object.entries(input.titles);
    if (entries.length > LIMITS.titles) bad('São {0} cargos; o limite é {1}.', entries.length, LIMITS.titles);
    const titles = {};
    for (const [rawKey, v] of entries) {
      const key = rawKey.trim();
      if (!key || count(key) > LIMITS.agentKey) bad('Um cargo é de um agente com nome ou código fora do tamanho (1 a {0} letras).', LIMITS.agentKey);
      if (typeof v !== 'string') bad('O cargo de {0} está num formato que o Clipville não entende.', key);
      const t = cleanText(v);
      if (count(t) > LIMITS.title) bad('O cargo de {0} passa de {1} letras.', key, LIMITS.title);
      if (t) titles[key] = t;
    }
    out.titles = titles;
  }

  // Contas de IA
  if (input.accounts !== undefined) {
    if (!Array.isArray(input.accounts)) bad('As contas de IA estão num formato que o Clipville não entende.');
    if (input.accounts.length > LIMITS.accounts) bad('São {0} contas; o limite é {1}.', input.accounts.length, LIMITS.accounts);
    const accounts = [];
    input.accounts.forEach((a, i) => {
      const n = i + 1;
      if (!isObject(a)) bad('A conta {0} está num formato que o Clipville não entende.', n);
      for (const k of Object.keys(a)) if (!['match', 'name', 'short', 'color', 'sameAs'].includes(k)) ignored.push(`accounts[${i}].${k}`);
      if (typeof a.match !== 'string' || !a.match.trim() || count(a.match.trim()) > LIMITS.match) bad('A conta {0} precisa dizer a conexão (match), com até {1} letras.', n, LIMITS.match);
      const acc = { match: a.match.trim() };
      if (a.name !== undefined) {
        if (typeof a.name !== 'string') bad('O nome da conta {0} está num formato que o Clipville não entende.', n);
        const name = cleanText(a.name);
        if (count(name) > LIMITS.accountName) bad('O nome da conta {0} passa de {1} letras.', n, LIMITS.accountName);
        if (name) acc.name = name;
      }
      if (a.short !== undefined) {
        const s = typeof a.short === 'string' ? cleanText(a.short) : null;
        if (s === null || count(s) > LIMITS.short) bad('A letra do selo da conta {0} precisa ter 1 ou 2 letras.', n);
        if (s) acc.short = s;
      }
      if (a.color !== undefined) {
        if (typeof a.color !== 'string' || !COLOR.test(a.color)) bad('A cor da conta {0} precisa estar no formato #rrggbb.', n);
        acc.color = a.color.toLowerCase();
      }
      // 0.12.0: a mesma assinatura de outra conexão (o código dela). Vazio é o mesmo que nada.
      if (a.sameAs !== undefined && a.sameAs !== null && a.sameAs !== '') {
        if (typeof a.sameAs !== 'string' || !a.sameAs.trim() || count(a.sameAs.trim()) > LIMITS.match) bad('A conta {0} diz ser a mesma assinatura de uma conexão num formato que o Clipville não entende.', n);
        const to = a.sameAs.trim();
        if (to === acc.match) bad('A conta {0} diz ser a mesma assinatura dela mesma.', n);
        acc.sameAs = to;
      }
      if (!accounts.some((x) => x.match === acc.match)) accounts.push(acc);
    });
    // Um nível só: a conta apontada não pode apontar para uma terceira (nem de volta).
    for (const acc of accounts) {
      if (!acc.sameAs) continue;
      const target = accounts.find((x) => x.match === acc.sameAs);
      if (target?.sameAs) bad('A conta {0} diz ser a mesma assinatura de {1}, que por sua vez diz ser a mesma de outra. Aponte as duas para a mesma conexão.', acc.match, acc.sameAs);
    }
    out.accounts = accounts;
  }

  // Pessoas: o nome de cada pessoa no Clipville (desde a 0.9.0). `match` é o código da pessoa no Paperclip.
  // Nome vazio é o mesmo que nome nenhum (a pessoa aparece com o primeiro nome da conta do Paperclip).
  if (input.people !== undefined) {
    if (!Array.isArray(input.people)) bad('A lista de pessoas está num formato que o Clipville não entende.');
    if (input.people.length > LIMITS.people) bad('São {0} pessoas; o limite é {1}.', input.people.length, LIMITS.people);
    const people = [];
    input.people.forEach((p, i) => {
      const n = i + 1;
      if (!isObject(p)) bad('A pessoa {0} está num formato que o Clipville não entende.', n);
      for (const k of Object.keys(p)) if (!['match', 'name'].includes(k)) ignored.push(`people[${i}].${k}`);
      if (typeof p.match !== 'string' || !p.match.trim() || count(p.match.trim()) > LIMITS.userKey) bad('A pessoa {0} precisa dizer o código dela no Paperclip (match), com até {1} letras.', n, LIMITS.userKey);
      if (typeof p.name !== 'string') bad('O nome da pessoa {0} precisa ter até {1} letras.', n, LIMITS.personName);
      const name = cleanText(p.name);
      if (count(name) > LIMITS.personName) bad('O nome da pessoa {0} precisa ter até {1} letras.', n, LIMITS.personName);
      const match = p.match.trim();
      if (name && !people.some((x) => x.match === match)) people.push({ match, name });
    });
    out.people = people;
  }

  // Quem recebe tarefa nova
  if (input.orders !== undefined) {
    const o = input.orders;
    if (!isObject(o)) bad('Quem recebe tarefa nova (orders) está num formato que o Clipville não entende.');
    for (const k of Object.keys(o)) if (!['to', 'byUser'].includes(k)) ignored.push(`orders.${k}`);
    const orders = {};
    if (o.to !== undefined) {
      if (o.to === 'any') orders.to = 'any';
      else orders.to = keyList(o.to, LIMITS.ordersTo, ['São {0} agentes em orders.to; o limite é {1}.'], ['Quem recebe tarefa nova (orders) está num formato que o Clipville não entende.']);
    }
    if (o.byUser !== undefined) {
      if (!isObject(o.byUser)) bad('Quem recebe tarefa nova (orders) está num formato que o Clipville não entende.');
      const entries = Object.entries(o.byUser);
      if (entries.length > LIMITS.byUser) bad('São {0} pessoas em orders.byUser; o limite é {1}.', entries.length, LIMITS.byUser);
      const byUser = {};
      for (const [rawKey, v] of entries) {
        const key = rawKey.trim();
        if (!key || count(key) > LIMITS.userKey || typeof v !== 'string' || !v.trim() || count(v.trim()) > LIMITS.agentKey) bad('Quem recebe tarefa nova (orders) está num formato que o Clipville não entende.');
        byUser[key] = v.trim();
      }
      orders.byUser = byUser;
    }
    out.orders = orders;
  }

  // Regra de publicar
  if (input.publish !== undefined) {
    const p = input.publish;
    if (!isObject(p)) bad('A regra de publicar precisa ter a ação (até 60 letras minúsculas, números ou _) e um endereço https:// de até 300 letras.');
    for (const k of Object.keys(p)) if (!['action', 'url'].includes(k)) ignored.push(`publish.${k}`);
    const urlOk = typeof p.url === 'string' && p.url.startsWith('https://') && count(p.url) <= LIMITS.publishUrl && !/[\s<>"'`\u0000-\u001f]/.test(p.url);
    if (typeof p.action !== 'string' || !ACTION.test(p.action) || !urlOk) bad('A regra de publicar precisa ter a ação (até 60 letras minúsculas, números ou _) e um endereço https:// de até 300 letras.');
    out.publish = { action: p.action, url: p.url };
  }

  // Formulários de pedido (desde a 0.11.0): só no arquivo, sem botão na janela; a regra está em form-format.js.
  if (input.forms !== undefined) {
    try {
      const r = cleanForms(input.forms);
      if (r.forms.length) out.forms = r.forms;
      ignored.push(...r.ignored);
    } catch (err) {
      if (isFormError(err)) bad(err.message, ...(err.args ?? []));
      throw err;
    }
  }

  // Visual (boneco feminino ou masculino)
  if (input.looks !== undefined) {
    if (!isObject(input.looks)) bad('O visual dos agentes (looks) está num formato que o Clipville não entende.');
    const entries = Object.entries(input.looks);
    if (entries.length > LIMITS.looks) bad('São {0} agentes em looks; o limite é {1}.', entries.length, LIMITS.looks);
    const looks = {};
    for (const [rawKey, v] of entries) {
      const key = rawKey.trim();
      if (!key || count(key) > LIMITS.agentKey) bad('O visual dos agentes (looks) está num formato que o Clipville não entende.');
      if (v !== 'f' && v !== 'm') bad('O visual de {0} só aceita "f" ou "m".', key);
      looks[key] = v;
    }
    out.looks = looks;
  }

  if (input.createAgent !== undefined) {
    if (typeof input.createAgent !== 'boolean') bad('O campo {0} só aceita true ou false.', 'createAgent');
    out.createAgent = input.createAgent;
  }

  // Na ordem do formato (a mesma ao exportar e ao comparar).
  const config = {};
  for (const k of FIELDS) if (out[k] !== undefined) config[k] = out[k];
  return { config, ignored };
}

/** As duas configurações dizem a mesma coisa? (as duas já limpas) */
export function sameConfig(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** A regra de publicar mudou de uma configuração para a outra? (ausente conta como "sem regra") */
export function publishChanged(a, b) {
  return JSON.stringify(a?.publish ?? null) !== JSON.stringify(b?.publish ?? null);
}
