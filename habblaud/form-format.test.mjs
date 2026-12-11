// Testes dos formulários de pedido (form-format.js, desde a 0.11.0). Rodar: node --test clipville/habblaud/form-format.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, checkAnswers, cleanForms, defaultAnswers, emptyRow, fieldShown, normalizeUrl, parseMoney, siteHosts } from './form-format.js';
import { cleanConfig } from './office-format.js';

const COORD = '66666666-7777-4888-9999-aaaaaaaaaaaa';
const ANALYST = '11111111-2222-4333-8444-555555555555';

const FORM = {
  id: 'pedido-de-orcamento',
  agent: COORD,
  label: 'Pedido de orçamento',
  intro: 'Preencha o que souber.',
  title: 'Orçamento: {cliente}',
  sites: { agent: ANALYST, fields: ['site', 'referencias'] },
  fields: [
    { id: 'cliente_sec', type: 'section', label: 'Cliente' },
    { id: 'cliente', type: 'text', label: 'Cliente', required: true },
    { id: 'pedido', type: 'textarea', label: 'O que o cliente pediu', required: true },
    { id: 'site', type: 'url', label: 'Site atual' },
    { id: 'referencias', type: 'urls', label: 'Sites de referência', max: 3 },
    { id: 'tipos', type: 'multi', label: 'O que está sendo vendido', required: true, options: [{ value: 'site', label: 'Site' }, { value: 'trafego', label: 'Tráfego' }, { value: 'outro', label: 'Outro' }] },
    { id: 'outro_qual', type: 'text', label: 'Qual?', when: { field: 'tipos', is: 'outro' } },
    { id: 'modelo', type: 'select', label: 'Modelo de preço', default: 'unico', options: [{ value: 'unico', label: 'Valor único' }, { value: 'mensal', label: 'Mensalidade' }] },
    { id: 'valor', type: 'money', label: 'Valor' },
    { id: 'contrato_meses', type: 'number', label: 'Meses de contrato', min: 1, max: 36, when: { field: 'modelo', is: ['mensal'] } },
    { id: 'opcoes_tem', type: 'select', label: 'Opções', default: 'nao', options: [{ value: 'nao', label: 'Não' }, { value: 'sim', label: 'Sim' }] },
    {
      id: 'opcoes', type: 'list', label: 'As opções', min: 2, max: 3, required: true, when: { field: 'opcoes_tem', is: 'sim' },
      fields: [{ id: 'nome', type: 'text', label: 'Nome', required: true }, { id: 'preco', type: 'money', label: 'Preço' }],
    },
    { id: 'rodadas', type: 'number', label: 'Rodadas de ajuste', default: 3 },
    { id: 'prazo_limite', type: 'date', label: 'Prazo que não pode passar' },
  ],
};

const clean = (form) => cleanForms([form]).forms[0];
const throws = (forms, part) => {
  try {
    cleanForms(forms);
  } catch (err) {
    const text = err.message.replace(/\{(\d+)\}/g, (m, i) => String(err.args?.[Number(i)] ?? m));
    if (part) assert.match(text, part);
    return;
  }
  assert.fail('devia recusar');
};

test('o formulário de exemplo passa e sai limpo', () => {
  const f = clean(FORM);
  assert.equal(f.id, 'pedido-de-orcamento');
  assert.equal(f.fields.length, FORM.fields.length);
  assert.deepEqual(f.fields.find((x) => x.id === 'outro_qual').when, { field: 'tipos', is: ['outro'] });
  assert.deepEqual(f.sites, { agent: ANALYST, fields: ['site', 'referencias'] });
  assert.equal(f.fields.find((x) => x.id === 'referencias').max, 3);
});

test('a configuração do escritório aceita os formulários e descarta chave desconhecida', () => {
  const r = cleanConfig({ version: 1, forms: [{ ...FORM, cor: 'azul' }] });
  assert.equal(r.ok, true);
  assert.equal(r.config.forms.length, 1);
  assert.ok(r.ignored.includes('forms[0].cor'));
  const bad = cleanConfig({ version: 1, forms: [{ ...FORM, id: 'Com Espaço' }] });
  assert.equal(bad.ok, false);
});

test('recusa formulário torto', () => {
  throws([{ ...FORM, fields: [] }], /pelo menos um campo/);
  throws([{ ...FORM, fields: [{ id: 'a', type: 'section', label: 'Só seção' }] }], /pelo menos um campo/);
  throws([FORM, FORM], /mesma identificação/);
  throws([{ ...FORM, fields: [...FORM.fields, { id: 'cliente', type: 'text', label: 'De novo' }] }], /mesma identificação \(cliente\)/);
  throws([{ ...FORM, fields: [{ id: 'x', type: 'arquivo', label: 'X' }] }], /tipo que o Clipville não conhece/);
  throws([{ ...FORM, fields: [{ id: 'x', type: 'select', label: 'X', options: [{ value: 'a', label: 'A' }] }] }], /2 a 20 opções/);
  throws([{ ...FORM, fields: [{ id: 'x', type: 'select', label: 'X', default: 'c', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }] }], /valor padrão/);
  // A condição só aponta para campo de escolha que vem antes.
  throws([{ ...FORM, fields: [{ id: 'y', type: 'text', label: 'Y', when: { field: 'z', is: 'a' } }, { id: 'z', type: 'select', label: 'Z', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }] }], /campo de escolha que vem antes/);
  throws([{ ...FORM, fields: [{ id: 'z', type: 'select', label: 'Z', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }, { id: 'y', type: 'text', label: 'Y', when: { field: 'z', is: 'c' } }] }], /valor que o campo z não tem/);
  // Lista dentro de lista não existe.
  throws([{ ...FORM, fields: [{ id: 'l', type: 'list', label: 'L', fields: [{ id: 'm', type: 'list', label: 'M', fields: [{ id: 'n', type: 'text', label: 'N' }] }] }] }], /dentro de uma lista/);
  throws([{ ...FORM, sites: { agent: ANALYST, fields: ['cliente'] } }], /não é de endereço/);
  throws([{ ...FORM, title: 'Pedido: {pedido}' }], /não é um campo de texto ou de escolha/);
  throws([{ ...FORM, fields: [{ id: 'r', type: 'urls', label: 'R', max: 9 }] }], /de 1 a 5 endereços/);
  throws(Array.from({ length: 6 }, (_, i) => ({ ...FORM, id: `f${i}` })), /São 6 formulários/);
});

test('as respostas de partida usam o padrão de cada campo', () => {
  const f = clean(FORM);
  const a = defaultAnswers(f);
  assert.equal(a.modelo, 'unico');
  assert.equal(a.rodadas, '3');
  assert.deepEqual(a.tipos, []);
  assert.deepEqual(a.referencias, ['']);
  assert.equal(a.opcoes.length, 2);
  assert.deepEqual(emptyRow(f.fields.find((x) => x.id === 'opcoes')), { nome: '', preco: '' });
});

test('campo com condição só aparece quando a escolha bate', () => {
  const f = clean(FORM);
  const outro = f.fields.find((x) => x.id === 'outro_qual');
  assert.equal(fieldShown(outro, { tipos: ['site'] }), false);
  assert.equal(fieldShown(outro, { tipos: ['site', 'outro'] }), true);
  const meses = f.fields.find((x) => x.id === 'contrato_meses');
  assert.equal(fieldShown(meses, { modelo: 'unico' }), false);
  assert.equal(fieldShown(meses, { modelo: 'mensal' }), true);
});

test('com o formulário junto, a seção com condição esconde os campos dela, e a condição em cadeia também', () => {
  const f = clean({
    id: 'cadeia', agent: COORD, label: 'Cadeia', title: 'Cadeia',
    fields: [
      { id: 'tipo', type: 'select', label: 'Tipo', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      { id: 'sec_b', type: 'section', label: 'Só do B', when: { field: 'tipo', is: ['b'] } },
      { id: 'modo', type: 'select', label: 'Modo', default: 'x', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] },
      { id: 'detalhe', type: 'text', label: 'Detalhe do Y', required: true, when: { field: 'modo', is: ['y'] } },
      { id: 'geral', type: 'section', label: 'Geral' },
      { id: 'nota', type: 'text', label: 'Nota' },
    ],
  });
  const [, , modo, detalhe, , nota] = f.fields;
  // "modo" ficou com Y escolhido, mas a seção do B está escondida: nem ele nem o "detalhe" aparecem.
  assert.equal(fieldShown(modo, { tipo: 'a', modo: 'y' }, f), false);
  assert.equal(fieldShown(detalhe, { tipo: 'a', modo: 'y' }, f), false);
  assert.equal(fieldShown(detalhe, { tipo: 'b', modo: 'y' }, f), true);
  assert.equal(fieldShown(nota, { tipo: 'a' }, f), true);
  // E a conferência não cobra o campo obrigatório escondido.
  const r = checkAnswers(f, { tipo: 'a', modo: 'y', detalhe: '', nota: '' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.values, { tipo: 'a' });
  assert.equal(checkAnswers(f, { tipo: 'b', modo: 'y', detalhe: '', nota: '' }).ok, false);
});

test('dinheiro é lido do jeito que a pessoa escreve', () => {
  const cases = { '1500': 1500, '1.500': 1500, '1.500,50': 1500.5, '1500,5': 1500.5, 'R$ 1.500': 1500, '1,500.50': 1500.5, '1.500.000': 1500000, '12,90': 12.9, '0,5': 0.5, '1,500': 1500, '2.5': 2.5 };
  for (const [s, n] of Object.entries(cases)) assert.equal(parseMoney(s), n, s);
  for (const s of ['', 'mil', '1.50.0', '1,2,3,4,5', '1.5000', '--1']) assert.equal(parseMoney(s), null, s);
});

test('endereço de site: o que serve e o que não serve', () => {
  assert.equal(normalizeUrl('exemplo.com.br'), 'https://exemplo.com.br/');
  assert.equal(normalizeUrl('https://WWW.Exemplo.com/loja?x=1#topo'), 'https://www.exemplo.com/loja?x=1');
  assert.equal(normalizeUrl('http://exemplo.com'), 'http://exemplo.com/');
  for (const s of ['', 'exemplo', 'ftp://exemplo.com', 'https://user:senha@exemplo.com', 'https://exemplo.com:8080', 'https://127.0.0.1', 'https://192.168.0.10', 'http://[::1]/', 'https://localhost', 'https://painel.local', 'https://srv.internal', 'javascript:alert(1)', 'https://exemplo .com', 'https://-x.com', 'https://exemplo.123']) {
    assert.equal(normalizeUrl(s), null, s);
  }
  // Letra de outro alfabeto: o navegador converte para xn--, e o endereço segue (é o nome de verdade do site).
  assert.match(normalizeUrl('https://café.com.br') ?? '', /^https:\/\/xn--caf-dma\.com\.br\/$/);
});

test('cada site libera o nome dele e o par com ou sem www', () => {
  assert.deepEqual(siteHosts(['https://exemplo.com.br/x', 'www.outro.com', 'lixo', 'https://exemplo.com.br/y']), ['exemplo.com.br', 'www.exemplo.com.br', 'www.outro.com', 'outro.com']);
});

test('confere as respostas e só manda o que está à vista e preenchido', () => {
  const f = clean(FORM);
  const a = { ...defaultAnswers(f), cliente: '  Ateliê   Exemplo ', pedido: 'Quero um site\r\ncom catálogo', tipos: ['site'], valor: '1.500', site: 'atelie.com.br', referencias: ['ref1.com', '', 'ref2.com.br'], outro_qual: 'escondido' };
  const r = checkAnswers(f, a);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.values, {
    cliente: 'Ateliê Exemplo', pedido: 'Quero um site\ncom catálogo', site: 'https://atelie.com.br/', referencias: ['https://ref1.com/', 'https://ref2.com.br/'],
    tipos: ['site'], modelo: 'unico', valor: 1500, opcoes_tem: 'nao', rodadas: 3,
  });
});

test('aponta cada campo errado', () => {
  const f = clean(FORM);
  const a = { ...defaultAnswers(f), cliente: '', pedido: 'x', tipos: [], valor: 'mil reais', site: 'localhost', modelo: 'mensal', contrato_meses: '48', opcoes_tem: 'sim', opcoes: [{ nome: 'Básico', preco: '900' }, { nome: '', preco: '1200' }], prazo_limite: '2026-13-45' };
  const r = checkAnswers(f, a);
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['cliente', 'contrato_meses', 'opcoes.1.nome', 'prazo_limite', 'site', 'tipos', 'valor'].sort());
  assert.equal(r.errors.contrato_meses[0], 'O máximo é {0}.');
});

test('lista com mínimo: uma linha só não basta, linha vazia não conta', () => {
  const f = clean(FORM);
  const base = { ...defaultAnswers(f), cliente: 'X', pedido: 'Y', tipos: ['site'], opcoes_tem: 'sim' };
  const one = checkAnswers(f, { ...base, opcoes: [{ nome: 'Única', preco: '' }, { nome: '', preco: '' }] });
  assert.deepEqual(one.errors?.opcoes, ['Preencha pelo menos {0} linhas.', 2]);
  const two = checkAnswers(f, { ...base, opcoes: [{ nome: 'A', preco: '900' }, { nome: 'B', preco: '1.200,00' }, { nome: '', preco: '' }] });
  assert.equal(two.ok, true);
  assert.deepEqual(two.values.opcoes, [{ nome: 'A', preco: 900 }, { nome: 'B', preco: 1200 }]);
});

test('o texto da tarefa: título do modelo, lista para leitura e o bloco JSON no fim', () => {
  const f = clean(FORM);
  const values = { cliente: 'Ateliê Exemplo', pedido: 'Quero um site\n```\nfim', tipos: ['site', 'outro'], outro_qual: 'Fotos', modelo: 'unico', valor: 1500.5, opcoes_tem: 'nao', rodadas: 3, referencias: ['https://ref1.com/'] };
  const { title, text } = buildRequest(f, values, { files: [{ name: 'a.pdf' }] });
  assert.equal(title, 'Orçamento: Ateliê Exemplo');
  assert.equal(text.split('\n')[0], title);
  assert.match(text, /- O que está sendo vendido: Site, Outro/);
  assert.match(text, /- Valor: 1\.500,50/);
  assert.match(text, /\*\*Cliente\*\*/);
  // A linha "```" do pedido vira citação e não fecha o bloco JSON antes da hora.
  assert.match(text, /^> ```$/m);
  const blocks = text.split('\n').filter((l) => l.startsWith('```'));
  assert.deepEqual(blocks, ['```json', '```']);
  const json = JSON.parse(text.slice(text.indexOf('```json') + 7, text.lastIndexOf('```')));
  assert.deepEqual(json, { formulario: 'pedido-de-orcamento', campos: values });
  assert.match(text, /Arquivos: 1/);
});

test('título sem o valor do campo fica sem a sobra do modelo', () => {
  const f = clean({ ...FORM, title: 'Orçamento: {cliente}' });
  assert.equal(buildRequest(f, {}).title, 'Orçamento');
});
