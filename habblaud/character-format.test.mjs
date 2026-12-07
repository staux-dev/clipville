// Testes do formato do boneco (character-format.js). Rodar: node --test clipville/habblaud/character-format.test.mjs
// Com CV_HABBLAUD=<pasta do Habblaud> o teste também compara as listas de estilo com as do Habblaud (shared/appearance.ts);
// a montagem (build.sh) roda assim, e para se uma lista mudar numa versão nova do Habblaud.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCESSORIES,
  BOTTOM_STYLES,
  CHARACTER_LIMITS,
  cleanAgentKey,
  cleanCharacter,
  cleanCharacters,
  FACIAL_HAIR,
  HAIR_STYLES,
  isEmptyCharacter,
  PART_KEYS,
  readCharacters,
  sameCharacters,
  TOP_STYLES,
} from './character-format.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = '66666666-7777-4888-9999-aaaaaaaaaaaa';

/** A frase como a tela mostra (as lacunas preenchidas, como o tr() faz). */
const text = (r) => r.msg.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < r.args.length ? String(r.args[Number(i)]) : m));

const fails = (input, msgPart) => {
  const r = cleanCharacter(input, 'Bilbo');
  assert.equal(r.ok, false, `devia recusar: ${JSON.stringify(input)}`);
  assert.equal(r.code, 'invalid');
  assert.match(text(r), msgPart);
  return r;
};

const GANDALF = {
  look: 'm',
  parts: { skin: '#F6CFB0', hairStyle: 'long', hair: '#d9dbe0', facialHair: 'beard', eyes: '#2f5f9e', topStyle: 'sweater', top: '#8a96a3', topAccent: '#c9ced6', bottomStyle: 'pants', bottom: '#6d7480', shoes: '#7d8592', accessory: 'none' },
};

test('boneco válido sai limpo: cores em minúsculas, peças na ordem do Habblaud', () => {
  const r = cleanCharacter({ ...GANDALF, seed: 123456789 }, 'Gandalf');
  assert.equal(r.ok, true);
  assert.equal(r.empty, false);
  assert.deepEqual(Object.keys(r.character), ['seed', 'look', 'parts']);
  assert.equal(r.character.parts.skin, '#f6cfb0');
  assert.deepEqual(Object.keys(r.character.parts), PART_KEYS.filter((k) => k in GANDALF.parts));
  // Semente nos dois extremos.
  assert.equal(cleanCharacter({ seed: 0 }).ok, true);
  assert.equal(cleanCharacter({ seed: CHARACTER_LIMITS.seed }).ok, true);
});

test('boneco vazio: sem semente, sem sorteio e sem peça', () => {
  assert.equal(cleanCharacter({}).empty, true);
  assert.equal(cleanCharacter({ parts: {} }).empty, true);
  assert.deepEqual(cleanCharacter({ parts: {} }).character, {});
  assert.equal(cleanCharacter({ look: 'f' }).empty, false);
  assert.equal(isEmptyCharacter(null), true);
});

test('as peças novas da 0.7.1 (chapéu de mago, elmo, capuz, coroa, barba comprida) passam', () => {
  for (const accessory of ['wizard_hat', 'helmet', 'hood', 'crown']) {
    const r = cleanCharacter({ parts: { accessory, accessoryColor: '#8a96a3' } });
    assert.equal(r.ok, true, accessory);
    assert.equal(r.character.parts.accessory, accessory);
  }
  const b = cleanCharacter({ look: 'm', parts: { hairStyle: 'long', facialHair: 'long_beard' } });
  assert.equal(b.ok, true);
  assert.equal(b.character.parts.facialHair, 'long_beard');
});

test('as peças novas da 0.9.1 (penteado para trás, barba grisalha) passam', () => {
  const r = cleanCharacter({ look: 'm', parts: { hairStyle: 'swept_back', facialHair: 'grey_beard', accessory: 'glasses' } });
  assert.equal(r.ok, true);
  assert.equal(r.character.parts.hairStyle, 'swept_back');
  assert.equal(r.character.parts.facialHair, 'grey_beard');
});

test('peça fora da lista, cor mal escrita, semente fora da faixa, chave desconhecida: recusados com a frase certa', () => {
  fails({ parts: { hairStyle: 'moicano' } }, /No boneco de Bilbo, a peça hairStyle não aceita o valor moicano\./);
  fails({ parts: { accessory: 'chapeu_de_mago' } }, /peça accessory não aceita o valor chapeu_de_mago/);
  fails({ parts: { accessory: 'wizard-hat' } }, /peça accessory não aceita o valor wizard-hat/);
  fails({ parts: { facialHair: 1 } }, /peça facialHair não aceita/);
  fails({ parts: { hair: 'branco' } }, /No boneco de Bilbo, a cor da peça hair precisa estar no formato #rrggbb\./);
  fails({ parts: { hair: '#fff' } }, /cor da peça hair/);
  fails({ parts: { skin: '#12345g' } }, /cor da peça skin/);
  fails({ seed: -1 }, /A semente do boneco de Bilbo precisa ser um número inteiro de 0 a 4294967295\./);
  fails({ seed: CHARACTER_LIMITS.seed + 1 }, /semente/);
  fails({ seed: 1.5 }, /semente/);
  fails({ seed: '12' }, /semente/);
  fails({ look: 'x' }, /O sorteio do boneco de Bilbo só aceita "f" ou "m"\./);
  fails({ name: 'Bilbo' }, /O boneco de Bilbo tem um campo que o Clipville não conhece \(name\)\./);
  fails({ parts: { hat: 'wizard' } }, /O boneco de Bilbo tem uma peça que o Clipville não conhece \(hat\)\./);
  fails({ parts: 'long' }, /As peças do boneco de Bilbo estão num formato/);
  fails(null, /O boneco de Bilbo está num formato/);
  fails([], /O boneco de Bilbo está num formato/);
  fails('m', /O boneco de Bilbo está num formato/);
});

test('o texto que vem do arquivo vai curto e sem caracteres de controle para a frase', () => {
  const r = fails({ parts: { hairStyle: `<b>‮${'x'.repeat(100)}` } }, /não aceita o valor/);
  assert.ok(!/[‮]/.test(text(r)));
  assert.ok(text(r).length < 160);
  // O código do agente, quando vem do arquivo, também.
  const k = cleanCharacters({ [`‮${'y'.repeat(70)}`]: { look: 'x' } });
  assert.equal(k.ok, false);
  assert.ok(!/[‮]/.test(text(k)));
  assert.ok(text(k).length < 100);
});

test('o mapa: até 200 bonecos, código de 1 a 80 letras; um boneco inválido recusa o mapa inteiro', () => {
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`agente-${i}`, { look: 'f' }]));
  assert.equal(cleanCharacters(many(200)).ok, true);
  const r201 = cleanCharacters(many(201));
  assert.equal(r201.ok, false);
  assert.equal(text(r201), 'São 201 bonecos; o limite é 200.');
  assert.match(text(cleanCharacters({ ['x'.repeat(81)]: { look: 'm' } })), /fora do tamanho \(1 a 80 letras\)/);
  assert.match(text(cleanCharacters({ '  ': { look: 'm' } })), /fora do tamanho/);
  const one = cleanCharacters({ [AGENT]: GANDALF, outro: { parts: { hair: 'azul' } } });
  assert.equal(one.ok, false);
  assert.equal(text(one), 'No boneco de outro, a cor da peça hair precisa estar no formato #rrggbb.');
  for (const bad of [null, [], 'x', 3]) assert.match(text(cleanCharacters(bad)), /Os bonecos estão num formato/);
});

test('o mapa: bonecos vazios ficam de fora e são contados; espaços nas pontas do código saem', () => {
  const r = cleanCharacters({ [` ${AGENT} `]: GANDALF, vazio: {}, tambem: { parts: {} } });
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 2);
  assert.deepEqual(Object.keys(r.items), [AGENT]);
  assert.equal(r.items[AGENT].parts.skin, '#f6cfb0');
  assert.equal(cleanAgentKey(` ${AGENT} `), AGENT);
  assert.equal(cleanAgentKey(''), null);
  assert.equal(cleanAgentKey(7), null);
});

test('"__proto__" como código vira uma chave comum, sem mexer no protótipo', () => {
  const r = cleanCharacters(JSON.parse('{"__proto__": {"look": "f"}, "a": {"look": "m"}}'));
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.items).sort(), ['__proto__', 'a']);
  assert.equal(Object.getPrototypeOf(r.items), Object.prototype);
  assert.equal(r.items.look, undefined);
  const read = readCharacters(JSON.parse('{"__proto__": {"look": "f"}}'));
  assert.equal(Object.getPrototypeOf(read), Object.prototype);
  assert.deepEqual(JSON.parse(JSON.stringify(read)), JSON.parse('{"__proto__": {"look": "f"}}'));
});

test('a leitura da tela deixa de fora só o que não passa, e corta em 200', () => {
  const r = readCharacters({ [AGENT]: GANDALF, ruim: { parts: { hair: 'azul' } }, vazio: {}, ['y'.repeat(90)]: { look: 'f' } });
  assert.deepEqual(Object.keys(r), [AGENT]);
  assert.deepEqual(readCharacters(null), {});
  const big = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`a${i}`, { look: 'm' }]));
  assert.equal(Object.keys(readCharacters(big)).length, 200);
});

test('comparar dois mapas: a ordem dos agentes não conta', () => {
  assert.equal(sameCharacters({ a: { look: 'f' }, b: { look: 'm' } }, { b: { look: 'm' }, a: { look: 'f' } }), true);
  assert.equal(sameCharacters({ a: { look: 'f' } }, { a: { look: 'm' } }), false);
  assert.equal(sameCharacters({}, null), true);
});

test('o mapa cheio (200 bonecos com as 13 peças) fica abaixo de 100 KB', () => {
  const full = { seed: 4294967295, look: 'f', parts: { ...GANDALF.parts, topStyle: 'shirt_tie', bottomStyle: 'skirt', accessoryColor: '#2b2b33', hair: '#d9dbe0' } };
  const items = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`${AGENT.slice(0, 30)}${String(i).padStart(6, '0')}`, full]));
  const r = cleanCharacters(items);
  assert.equal(r.ok, true);
  assert.ok(new TextEncoder().encode(JSON.stringify(r.items)).length < 100 * 1024);
});

test('os bonecos da Staux (clipville-staux/bonecos-v1.json) passam', (t) => {
  const file = path.resolve(HERE, '../../clipville-staux/bonecos-v1.json');
  if (!fs.existsSync(file)) return t.skip('o arquivo dos bonecos da Staux não está nesta cópia');
  const r = cleanCharacters(JSON.parse(fs.readFileSync(file, 'utf8')));
  assert.equal(r.ok, true, r.ok ? '' : text(r));
  assert.equal(r.dropped, 0);
});

test('as listas de estilo são as mesmas do Habblaud (shared/appearance.ts)', (t) => {
  const dir = process.env.CV_HABBLAUD || '/root/clipville/habblaud';
  const file = path.join(dir, 'shared', 'appearance.ts');
  if (!fs.existsSync(file)) {
    if (process.env.CV_HABBLAUD) assert.fail(`não achei ${file}`);
    return t.skip('o Habblaud não está nesta máquina (a montagem compara)');
  }
  const src = fs.readFileSync(file, 'utf8');
  const listOf = (name) => {
    const m = new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\]`).exec(src);
    assert.ok(m, `a lista ${name} sumiu do Habblaud`);
    return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  };
  assert.deepEqual(listOf('HAIR_STYLES'), [...HAIR_STYLES]);
  assert.deepEqual(listOf('TOP_STYLES'), [...TOP_STYLES]);
  assert.deepEqual(listOf('ACCESSORIES'), [...ACCESSORIES]);
  assert.deepEqual(listOf('FACIAL_HAIR'), [...FACIAL_HAIR]);
  assert.deepEqual(listOf('BOTTOM_STYLES'), [...BOTTOM_STYLES]);
  assert.deepEqual(listOf('PART_KEYS'), [...PART_KEYS]);
  // E a semente: o mesmo limite do parseSeed.
  assert.match(src, /raw <= 0xffffffff/);
});
