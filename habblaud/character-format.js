// Clipville: o formato do boneco de cada agente (etapa 4, versão 0.7.0; peças novas na 0.7.1) e a conferência dele.
//
// Um módulo só para os três lugares que conferem os bonecos: o processo de fundo da extensão (plugin/worker.src.js, que
// é quem decide de verdade antes de gravar), a prévia (preview.mjs) e a tela (adapter.ts e office-config.ts, que
// repetem a conferência para avisar antes e para deixar de fora o que não passar). Mesmo molde do office-format.js:
// JavaScript puro, sem dependência, para rodar no Node e no navegador; os tipos para a tela estão em
// character-format.d.ts.
//
// Um boneco é { seed?, look?, parts? }: a semente do sorteio do Habblaud (inteiro de 32 bits), o jeito do sorteio
// ("f" ou "m") e as peças escolhidas no editor, aplicadas por cima do sorteio. Nada disso é texto livre: cada peça é de
// uma lista fechada ou é uma cor #rrggbb.
//
// As listas de estilo são cópias das do Habblaud 1.0.3 com o remendo do Clipville (shared/appearance.ts, que desde a
// 0.7.1 traz no fim chapéu de mago, elmo, capuz, coroa e barba comprida). O teste (character-format.test.mjs) compara
// as duas quando acha o arquivo do Habblaud, e a montagem (build.sh) roda esse teste: se uma versão nova do Habblaud
// mudar uma lista, a montagem para.
//
// As frases de erro saem em português, com lacunas {0}, {1}: a tela as passa por tr() (o inglês está em locale-en.ts).
// A lacuna {0} é sempre o agente (o código dele; a tela troca pelo nome quando sabe).

export const HAIR_STYLES = Object.freeze(['short', 'buzz', 'spiky', 'side_part', 'curly', 'afro', 'bob', 'long', 'ponytail', 'bun', 'pigtails', 'mohawk', 'bald', 'wavy', 'swept_back']);
export const TOP_STYLES = Object.freeze(['tshirt', 'hoodie', 'shirt_tie', 'sweater', 'jacket', 'blouse', 'polo']);
export const ACCESSORIES = Object.freeze(['none', 'glasses', 'sunglasses', 'headphones', 'cap', 'beanie', 'earrings', 'bow', 'wizard_hat', 'helmet', 'hood', 'crown']);
export const FACIAL_HAIR = Object.freeze(['none', 'stubble', 'beard', 'mustache', 'goatee', 'long_beard', 'grey_beard']);
export const BOTTOM_STYLES = Object.freeze(['pants', 'shorts', 'skirt']);

/** As peças, na ordem fixa do Habblaud (PART_KEYS): o boneco limpo sai nesta ordem. */
export const PART_KEYS = Object.freeze(['skin', 'hair', 'hairStyle', 'eyes', 'top', 'topAccent', 'topStyle', 'bottom', 'bottomStyle', 'shoes', 'accessory', 'accessoryColor', 'facialHair']);

export const CHARACTER_LIMITS = Object.freeze({
  /** Bonecos guardados por empresa. */
  items: 200,
  /** Tamanho do código do agente (o mesmo `agentKey` do office-format.js). */
  agentKey: 80,
  /** Maior semente: inteiro de 32 bits sem sinal, como o parseSeed do Habblaud. */
  seed: 0xffffffff,
});

const STYLE_VALUES = Object.freeze({
  hairStyle: HAIR_STYLES,
  topStyle: TOP_STYLES,
  bottomStyle: BOTTOM_STYLES,
  accessory: ACCESSORIES,
  facialHair: FACIAL_HAIR,
});
const COLOR = /^#[0-9a-fA-F]{6}$/;
const CHARACTER_KEYS = ['seed', 'look', 'parts'];

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (s) => [...s].length;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Grava a chave como propriedade própria, mesmo que ela se chame "__proto__" (a atribuição comum trocaria o protótipo
 * do objeto em vez de criar a chave).
 */
function put(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/** Um pedaço de texto que vem do arquivo e vai para a frase de erro: sem caracteres de controle e curto. */
function shown(v) {
  const s = String(v)
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return count(s) > 40 ? `${[...s].slice(0, 40).join('')}…` : s;
}

class Invalid extends Error {
  constructor(msg, args) {
    super(msg);
    this.args = args;
  }
}

const bad = (msg, ...args) => {
  throw new Invalid(msg, args);
};

/** O código do agente limpo (sem espaços nas pontas), ou null se ficar fora de 1 a 80 letras. */
export function cleanAgentKey(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim();
  return key && count(key) <= CHARACTER_LIMITS.agentKey ? key : null;
}

function check(input, who) {
  if (!isObject(input)) bad('O boneco de {0} está num formato que o Clipville não entende.', who);
  for (const k of Object.keys(input)) if (!CHARACTER_KEYS.includes(k)) bad('O boneco de {0} tem um campo que o Clipville não conhece ({1}).', who, shown(k));
  const out = {};
  if (input.seed !== undefined) {
    const s = input.seed;
    if (typeof s !== 'number' || !Number.isInteger(s) || s < 0 || s > CHARACTER_LIMITS.seed) bad('A semente do boneco de {0} precisa ser um número inteiro de 0 a 4294967295.', who);
    out.seed = s;
  }
  if (input.look !== undefined) {
    if (input.look !== 'f' && input.look !== 'm') bad('O sorteio do boneco de {0} só aceita "f" ou "m".', who);
    out.look = input.look;
  }
  if (input.parts !== undefined) {
    const p = input.parts;
    if (!isObject(p)) bad('As peças do boneco de {0} estão num formato que o Clipville não entende.', who);
    for (const k of Object.keys(p)) if (!PART_KEYS.includes(k)) bad('O boneco de {0} tem uma peça que o Clipville não conhece ({1}).', who, shown(k));
    const parts = {};
    for (const k of PART_KEYS) {
      const v = p[k];
      if (v === undefined) continue;
      const allowed = has(STYLE_VALUES, k) ? STYLE_VALUES[k] : null;
      if (allowed) {
        if (typeof v !== 'string' || !allowed.includes(v)) bad('No boneco de {0}, a peça {1} não aceita o valor {2}.', who, k, shown(v));
        parts[k] = v;
      } else {
        if (typeof v !== 'string' || !COLOR.test(v)) bad('No boneco de {0}, a cor da peça {1} precisa estar no formato #rrggbb.', who, k);
        parts[k] = v.toLowerCase();
      }
    }
    if (Object.keys(parts).length) out.parts = parts;
  }
  return out;
}

/** Boneco sem semente, sem sorteio e sem peça: não é gravado (vale o sorteio de sempre do agente). */
export function isEmptyCharacter(c) {
  return !c || (c.seed === undefined && c.look === undefined && !(c.parts && Object.keys(c.parts).length));
}

/**
 * Confere e limpa um boneco. `who` é o agente, para a frase de erro. Devolve { ok: true, character, empty } com o
 * boneco limpo (cores em minúsculas, peças na ordem de PART_KEYS, sem `parts` vazio) ou { ok: false, code: 'invalid',
 * msg, args } com a frase do problema. Chave desconhecida, no boneco ou nas peças, recusa o boneco inteiro.
 */
export function cleanCharacter(input, who = '') {
  // O código do agente também pode vir do arquivo: vai para a frase curto e sem caracteres de controle.
  const name = shown(who);
  try {
    const character = check(input, name);
    return { ok: true, character, empty: isEmptyCharacter(character) };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, code: 'invalid', msg: err.message, args: err.args };
    return { ok: false, code: 'invalid', msg: 'O boneco de {0} está num formato que o Clipville não entende.', args: [name] };
  }
}

/**
 * Confere e limpa o mapa de bonecos inteiro (o Importar e a ação replace-characters). Devolve { ok: true, items,
 * dropped } com os bonecos limpos, pelo código do agente, e quantos vieram vazios e ficaram de fora; ou { ok: false,
 * code: 'invalid', msg, args } com a frase do primeiro problema. Um boneco fora do formato recusa o mapa inteiro.
 */
export function cleanCharacters(input) {
  if (!isObject(input)) return { ok: false, code: 'invalid', msg: 'Os bonecos estão num formato que o Clipville não entende.', args: [] };
  const entries = Object.entries(input);
  if (entries.length > CHARACTER_LIMITS.items) return { ok: false, code: 'invalid', msg: 'São {0} bonecos; o limite é {1}.', args: [entries.length, CHARACTER_LIMITS.items] };
  const items = {};
  let dropped = 0;
  for (const [rawKey, value] of entries) {
    const key = cleanAgentKey(rawKey);
    if (!key) return { ok: false, code: 'invalid', msg: 'Um boneco é de um agente com código fora do tamanho (1 a {0} letras).', args: [CHARACTER_LIMITS.agentKey] };
    const r = cleanCharacter(value, key);
    if (!r.ok) return r;
    if (r.empty) dropped++;
    else put(items, key, r.character);
  }
  return { ok: true, items, dropped };
}

/**
 * O que a tela lê: só os bonecos que passam na conferência, sem recusar o resto (um boneco estragado não pode apagar
 * os outros da tela). Também corta em 200.
 */
export function readCharacters(input) {
  const out = {};
  if (!isObject(input)) return out;
  let n = 0;
  for (const [rawKey, value] of Object.entries(input)) {
    if (n >= CHARACTER_LIMITS.items) break;
    const key = cleanAgentKey(rawKey);
    if (!key) continue;
    const r = cleanCharacter(value, key);
    if (!r.ok || r.empty) continue;
    put(out, key, r.character);
    n++;
  }
  return out;
}

/** Os dois mapas dizem a mesma coisa? (os dois já limpos; a ordem dos agentes não conta) */
export function sameCharacters(a, b) {
  const sorted = (m) =>
    JSON.stringify(
      Object.keys(m ?? {})
        .sort()
        .map((k) => [k, m[k]]),
    );
  return sorted(a) === sorted(b);
}
