// Clipville: os formulários de pedido (desde a 0.11.0). Um formulário é um botão no painel de um agente coordenador que
// abre uma janela com campos; ao enviar, vira uma tarefa para esse agente, com os campos num bloco JSON no fim do texto.
// Os campos ficam na configuração do escritório (chave `forms`), não no código: cada instalação escreve os seus.
//
// Um módulo só para os lugares que usam a regra: a conferência da configuração (office-format.js, que roda no processo
// de fundo, na prévia e na tela) e a janela do formulário (request-form.ts). JavaScript puro, sem dependência, para rodar
// no Node e no navegador; os tipos para a tela estão em form-format.d.ts.
//
// As frases de erro saem em português, com lacunas {0}, {1}: a tela as passa por tr() (o inglês está em locale-en.ts).

export const FORM_LIMITS = Object.freeze({
  forms: 5,
  formId: 40,
  label: 80,
  buttonLabel: 40,
  intro: 600,
  titleTemplate: 120,
  fields: 90,
  subFields: 8,
  fieldId: 40,
  hint: 300,
  options: 20,
  optionValue: 40,
  optionLabel: 120,
  text: 300,
  textarea: 10_000,
  urls: 5,
  listRows: 10,
  siteFields: 10,
  /** Endereços que um formulário pode pôr na lista de rede de um agente, e o tamanho que a lista pode chegar. */
  networkList: 100,
});

const FORM_ID = /^[a-z0-9-]{1,40}$/;
const FIELD_ID = /^[a-z][a-z0-9_]{0,39}$/;
const OPTION_VALUE = /^[a-z0-9_-]{1,40}$/;
export const FIELD_TYPES = Object.freeze(['section', 'text', 'textarea', 'number', 'money', 'date', 'url', 'urls', 'select', 'multi', 'list']);
/** Os tipos que podem ir dentro de uma lista (uma linha da lista tem só campos simples). */
const ROW_TYPES = ['text', 'textarea', 'number', 'money', 'date', 'url', 'select'];
const FORM_KEYS = ['id', 'agent', 'label', 'intro', 'title', 'sites', 'files', 'fields'];
const FIELD_KEYS = ['id', 'type', 'label', 'hint', 'required', 'default', 'options', 'min', 'max', 'when', 'fields'];

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (s) => [...s].length;

class Invalid extends Error {
  constructor(msg, args) {
    super(msg);
    this.args = args;
  }
}
const bad = (msg, ...args) => {
  throw new Invalid(msg, args);
};

/** Texto de uma linha: sem caracteres de controle nem de direção, espaços juntos, pontas cortadas. */
export function oneLine(s) {
  return String(s)
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Texto de várias linhas: as quebras ficam (como \n), o resto como em oneLine, e no máximo duas linhas vazias seguidas. */
export function multiLine(s) {
  return String(s)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ------------------------------------------------------------------ conferência da configuração

function cleanLabel(v, max, msg, ...args) {
  if (typeof v !== 'string') bad(msg, ...args, max);
  const t = oneLine(v);
  if (!t || count(t) > max) bad(msg, ...args, max);
  return t;
}

function cleanOptions(f, where) {
  if (!Array.isArray(f.options) || f.options.length < 2 || f.options.length > FORM_LIMITS.options) bad('O campo {0} precisa de 2 a {1} opções.', where, FORM_LIMITS.options);
  const out = [];
  for (const o of f.options) {
    if (!isObject(o) || typeof o.value !== 'string' || !OPTION_VALUE.test(o.value)) bad('Uma opção do campo {0} precisa de um valor de 1 a 40 letras minúsculas, números, _ ou hífen.', where);
    const label = cleanLabel(o.label, FORM_LIMITS.optionLabel, 'Uma opção do campo {0} precisa de um nome de até {1} letras.', where);
    if (out.some((x) => x.value === o.value)) bad('O campo {0} tem duas opções com o mesmo valor ({1}).', where, o.value);
    out.push({ value: o.value, label });
  }
  return out;
}

function cleanNumber(v, msg, ...args) {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e12) bad(msg, ...args);
  return v;
}

/** Confere um campo (de primeiro nível ou de dentro de uma lista) e devolve a versão limpa. `known` são os campos anteriores. */
function cleanField(f, where, known, inRow) {
  if (!isObject(f)) bad('O campo {0} está num formato que o Clipville não entende.', where);
  if (typeof f.id !== 'string' || !FIELD_ID.test(f.id)) bad('O campo {0} precisa de uma identificação de 1 a 40 letras minúsculas, números ou _, começando por letra.', where);
  const name = `${where} (${f.id})`;
  const types = inRow ? ROW_TYPES : FIELD_TYPES;
  if (typeof f.type !== 'string' || !types.includes(f.type)) bad(inRow ? 'O campo {0} tem um tipo que não pode ir dentro de uma lista.' : 'O campo {0} tem um tipo que o Clipville não conhece.', name);
  const out = { id: f.id, type: f.type, label: cleanLabel(f.label, FORM_LIMITS.label, 'O campo {0} precisa de um nome de até {1} letras.', name) };
  if (f.hint !== undefined) {
    if (typeof f.hint !== 'string' || count(oneLine(f.hint)) > FORM_LIMITS.hint) bad('A dica do campo {0} passa de {1} letras.', name, FORM_LIMITS.hint);
    const hint = oneLine(f.hint);
    if (hint) out.hint = hint;
  }
  const valued = f.type !== 'section';
  if (f.required !== undefined) {
    if (typeof f.required !== 'boolean') bad('O campo {0} só aceita true ou false em "required".', name);
    if (f.required && valued) out.required = true;
  }
  if (f.type === 'select' || f.type === 'multi') out.options = cleanOptions(f, name);
  if (f.min !== undefined || f.max !== undefined) {
    if (!['number', 'money', 'urls', 'list', 'text', 'textarea'].includes(f.type)) bad('O campo {0} não aceita "min" nem "max".', name);
    if (f.min !== undefined) out.min = cleanNumber(f.min, 'O mínimo do campo {0} precisa ser um número.', name);
    if (f.max !== undefined) out.max = cleanNumber(f.max, 'O máximo do campo {0} precisa ser um número.', name);
    if (out.min !== undefined && out.max !== undefined && out.min > out.max) bad('O mínimo do campo {0} passa do máximo.', name);
  }
  if (f.type === 'urls') {
    const max = out.max ?? 3;
    if (!Number.isInteger(max) || max < 1 || max > FORM_LIMITS.urls) bad('O campo {0} aceita de 1 a {1} endereços no máximo.', name, FORM_LIMITS.urls);
    out.max = max;
    delete out.min;
  }
  if (f.type === 'list') {
    const max = out.max ?? 5;
    const min = out.min ?? 0;
    if (!Number.isInteger(max) || max < 1 || max > FORM_LIMITS.listRows || !Number.isInteger(min) || min < 0 || min > max) bad('O campo {0} aceita de 0 a {1} linhas.', name, FORM_LIMITS.listRows);
    out.max = max;
    if (min) out.min = min;
    else delete out.min;
    if (!Array.isArray(f.fields) || !f.fields.length || f.fields.length > FORM_LIMITS.subFields) bad('A lista {0} precisa de 1 a {1} campos por linha.', name, FORM_LIMITS.subFields);
    const sub = [];
    f.fields.forEach((s, i) => {
      const c = cleanField(s, `${name}, coluna ${i + 1}`, [], true);
      if (sub.some((x) => x.id === c.id)) bad('A lista {0} tem dois campos com a mesma identificação ({1}).', name, c.id);
      sub.push(c);
    });
    out.fields = sub;
  } else if (f.fields !== undefined) bad('O campo {0} não aceita "fields" (só a lista aceita).', name);
  if ((f.type === 'text' || f.type === 'textarea') && out.max !== undefined) {
    const cap = f.type === 'text' ? FORM_LIMITS.text : FORM_LIMITS.textarea;
    if (!Number.isInteger(out.max) || out.max < 1 || out.max > cap) bad('O campo {0} aceita até {1} letras.', name, cap);
    delete out.min;
  }
  if (f.default !== undefined && valued) out.default = cleanDefault(out, f.default, name);
  if (f.when !== undefined) {
    if (inRow) bad('O campo {0} está dentro de uma lista e não aceita "when".', name);
    out.when = cleanWhen(f.when, name, known);
  }
  return out;
}

function cleanDefault(f, v, name) {
  const wrong = () => bad('O valor padrão do campo {0} não combina com o tipo dele.', name);
  switch (f.type) {
    case 'text':
    case 'textarea': {
      if (typeof v !== 'string') wrong();
      const t = f.type === 'text' ? oneLine(v) : multiLine(v);
      if (count(t) > (f.max ?? (f.type === 'text' ? FORM_LIMITS.text : FORM_LIMITS.textarea))) wrong();
      return t;
    }
    case 'number':
    case 'money':
      if (typeof v !== 'number' || !Number.isFinite(v)) wrong();
      return v;
    case 'date':
      if (typeof v !== 'string' || !DATE.test(v)) wrong();
      return v;
    case 'select':
      if (typeof v !== 'string' || !f.options.some((o) => o.value === v)) wrong();
      return v;
    case 'multi':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !f.options.some((o) => o.value === x))) wrong();
      return [...new Set(v)];
    default:
      return wrong();
  }
}

/** "when": o campo só aparece quando um campo de escolha anterior tem um dos valores. */
function cleanWhen(w, name, known) {
  if (!isObject(w) || typeof w.field !== 'string') bad('A condição do campo {0} precisa dizer o campo (field) e os valores (is).', name);
  const target = known.find((k) => k.id === w.field);
  if (!target || (target.type !== 'select' && target.type !== 'multi')) bad('A condição do campo {0} precisa apontar para um campo de escolha que vem antes dele.', name);
  const list = Array.isArray(w.is) ? w.is : [w.is];
  if (!list.length || list.some((x) => typeof x !== 'string' || !target.options.some((o) => o.value === x))) bad('A condição do campo {0} usa um valor que o campo {1} não tem.', name, w.field);
  return { field: w.field, is: [...new Set(list)] };
}

/** Confere a lista de formulários da configuração. Devolve a lista limpa ou lança Invalid (msg, args). */
function cleanFormsOrThrow(input) {
  if (!Array.isArray(input)) bad('Os formulários (forms) estão num formato que o Clipville não entende.');
  if (input.length > FORM_LIMITS.forms) bad('São {0} formulários; o limite é {1}.', input.length, FORM_LIMITS.forms);
  const out = [];
  const ignored = [];
  input.forEach((form, i) => {
    const n = i + 1;
    if (!isObject(form)) bad('O formulário {0} está num formato que o Clipville não entende.', n);
    for (const k of Object.keys(form)) if (!FORM_KEYS.includes(k)) ignored.push(`forms[${i}].${k}`);
    if (typeof form.id !== 'string' || !FORM_ID.test(form.id)) bad('A identificação do formulário {0} precisa ter de 1 a 40 letras minúsculas, números ou hífens.', n);
    if (out.some((x) => x.id === form.id)) bad('Dois formulários têm a mesma identificação ({0}).', form.id);
    if (typeof form.agent !== 'string' || !form.agent.trim() || count(form.agent.trim()) > 80) bad('O formulário {0} precisa dizer o agente que recebe o pedido (agent).', form.id);
    const f = {
      id: form.id,
      agent: form.agent.trim(),
      label: cleanLabel(form.label, FORM_LIMITS.buttonLabel, 'O formulário {0} precisa de um nome de até {1} letras (label).', form.id),
    };
    if (form.intro !== undefined) {
      if (typeof form.intro !== 'string' || count(multiLine(form.intro)) > FORM_LIMITS.intro) bad('A apresentação do formulário {0} passa de {1} letras.', form.id, FORM_LIMITS.intro);
      const intro = multiLine(form.intro);
      if (intro) f.intro = intro;
    }
    f.title = form.title === undefined ? f.label : cleanLabel(form.title, FORM_LIMITS.titleTemplate, 'O título da tarefa do formulário {0} precisa ter até {1} letras.', form.id);
    if (!Array.isArray(form.fields) || !form.fields.length) bad('O formulário {0} precisa de pelo menos um campo.', form.id);
    const fields = [];
    let total = 0;
    form.fields.forEach((raw, j) => {
      const c = cleanField(raw, `${j + 1} do formulário ${form.id}`, fields, false);
      if (fields.some((x) => x.id === c.id)) bad('O formulário {0} tem dois campos com a mesma identificação ({1}).', form.id, c.id);
      total += 1 + (c.fields?.length ?? 0);
      fields.push(c);
    });
    if (total > FORM_LIMITS.fields) bad('O formulário {0} tem {1} campos; o limite é {2}.', form.id, total, FORM_LIMITS.fields);
    if (!fields.some((x) => x.type !== 'section')) bad('O formulário {0} precisa de pelo menos um campo.', form.id);
    // {campo} no título: só campos de texto ou de escolha do primeiro nível.
    for (const [, id] of f.title.matchAll(/\{([a-z][a-z0-9_]*)\}/g)) {
      const t = fields.find((x) => x.id === id);
      if (!t || !['text', 'select'].includes(t.type)) bad('O título da tarefa do formulário {0} usa {{1}}, que não é um campo de texto ou de escolha dele.', form.id, id);
    }
    if (form.sites !== undefined) {
      const s = form.sites;
      if (!isObject(s) || typeof s.agent !== 'string' || !s.agent.trim() || count(s.agent.trim()) > 80 || !Array.isArray(s.fields) || !s.fields.length || s.fields.length > FORM_LIMITS.siteFields) {
        bad('A liberação de sites do formulário {0} precisa dizer o agente (agent) e os campos de endereço (fields).', form.id);
      }
      const ids = [...new Set(s.fields)];
      for (const id of ids) {
        const t = fields.find((x) => x.id === id);
        if (typeof id !== 'string' || !t || (t.type !== 'url' && t.type !== 'urls')) bad('A liberação de sites do formulário {0} usa o campo {1}, que não é de endereço.', form.id, String(id).slice(0, 40));
      }
      f.sites = { agent: s.agent.trim(), fields: ids };
    }
    if (form.files !== undefined) {
      if (typeof form.files !== 'boolean') bad('O campo {0} só aceita true ou false.', 'files');
      if (!form.files) f.files = false;
    }
    f.fields = fields;
    out.push(f);
  });
  return { forms: out, ignored };
}

/** Para office-format.js: { forms, ignored } ou lança um erro com `message` e `args` (a frase e as lacunas). */
export function cleanForms(input) {
  return cleanFormsOrThrow(input);
}

export function isFormError(err) {
  return err instanceof Invalid;
}

// ------------------------------------------------------------------ respostas

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * O campo aparece com estas respostas? A condição "when" olha o valor do campo de escolha. Com o formulário junto, vale
 * também o que está em volta: o campo some quando a seção dele tem condição e ela some, e quando o campo de escolha da
 * condição está escondido (um valor que ficou escolhido num campo escondido não mostra nada).
 */
export function fieldShown(field, answers, form) {
  if (form) {
    if (field.type !== 'section') {
      const at = form.fields.indexOf(field);
      for (let i = at - 1; i >= 0; i--) {
        const s = form.fields[i];
        if (s.type !== 'section') continue;
        if (s.when && !fieldShown(s, answers, form)) return false;
        break;
      }
    }
    // O campo da condição sempre vem antes (cleanWhen): a volta termina.
    const ctl = field.when && form.fields.find((x) => x.id === field.when.field);
    if (ctl && !fieldShown(ctl, answers, form)) return false;
  }
  if (!field.when) return true;
  const v = answers[field.when.field];
  if (Array.isArray(v)) return v.some((x) => field.when.is.includes(x));
  return typeof v === 'string' && field.when.is.includes(v);
}

/**
 * As respostas de partida: o padrão de cada campo. Texto e número ficam como o texto que a pessoa vê; a escolha, como o
 * valor; a lista de escolhas, como a lista de valores; endereços e listas, como listas.
 */
export function defaultAnswers(form) {
  const a = {};
  for (const f of form.fields) {
    if (f.type === 'section') continue;
    a[f.id] = initialValue(f);
  }
  return a;
}

function initialValue(f) {
  switch (f.type) {
    case 'multi':
      return f.default ? [...f.default] : [];
    case 'urls':
      return [''];
    case 'list':
      return Array.from({ length: f.min ?? 0 }, () => emptyRow(f));
    case 'number':
    case 'money':
      return f.default === undefined ? '' : formatNumber(f.default, f.type);
    default:
      return f.default ?? '';
  }
}

export function emptyRow(list) {
  const row = {};
  for (const s of list.fields) row[s.id] = initialValue(s);
  return row;
}

function formatNumber(n, type) {
  if (type === 'money') return n.toFixed(2).replace('.', ',').replace(/,00$/, '');
  return String(n).replace('.', ',');
}

/**
 * Lê um valor em dinheiro do jeito que a pessoa escreve: "1500", "1.500", "1.500,50", "1500,5", "R$ 1.500", "1,500.50".
 * Devolve o número (até 2 casas) ou null.
 */
export function parseMoney(s) {
  let t = String(s).trim().replace(/^(r\$|us\$|\$|usd|brl)\s*/i, '').replace(/\s+/g, '');
  if (!t) return null;
  if (!/^-?[\d.,]+$/.test(t)) return null;
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Os dois: o último é o das casas decimais.
    if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // Só vírgula: decimal se tiver 1 ou 2 casas depois dela, senão milhar ("1,500"), com grupos de 3 algarismos.
    const parts = t.split(',');
    const after = t.length - lastComma - 1;
    if (parts.length === 2 && after <= 2) t = t.replace(',', '.');
    else t = parts.slice(1).every((p) => p.length === 3) ? parts.join('') : '';
  } else if (lastDot >= 0) {
    // Só ponto: milhar quando todo grupo depois de um ponto tem 3 algarismos ("1.500", "1.500.000"); senão, decimal.
    const parts = t.split('.');
    t = parts.length > 1 && parts.slice(1).every((p) => p.length === 3) ? parts.join('') : (parts.length === 2 ? t : '');
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : null;
}

/** Número inteiro escrito pela pessoa ("12", "1.200"). */
export function parseInteger(s) {
  const t = String(s).trim().replace(/[.\s]/g, '');
  if (!/^-?\d{1,12}$/.test(t)) return null;
  return Number(t);
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Nomes que nunca são de um site público: a própria máquina, a rede local, nomes sem ponto. */
const PRIVATE_NAME = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion)$/;

/**
 * Um endereço de site digitado pela pessoa, no formato que vai para o pedido ("https://exemplo.com.br/loja"), ou null.
 * Aceita sem o "https://". Recusa: outro protocolo, usuário e senha no endereço, número de IP, porta, nome sem ponto ou
 * da rede local, e nome com letra de outro alfabeto escrita direto (o navegador o mostra como "xn--").
 */
export function normalizeUrl(s) {
  const t = String(s).trim();
  if (!t || /\s/.test(t) || count(t) > 300) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  let u;
  try {
    u = new URL(withScheme);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host.length > 253 || !host.includes('.') || IPV4.test(host) || host.startsWith('[') || PRIVATE_NAME.test(host)) return null;
  if (!/^[a-z0-9.-]+$/.test(host) || host.split('.').some((p) => !p || p.length > 63 || p.startsWith('-') || p.endsWith('-'))) return null;
  if (!/^[a-z]{2,63}$|^xn--[a-z0-9-]{1,59}$/.test(host.split('.').pop())) return null;
  u.hostname = host;
  u.hash = '';
  return u.toString();
}

/** Os nomes de site que um endereço libera: o dele e o par com ou sem "www." (o site costuma mandar de um para o outro). */
export function siteHosts(urls) {
  const out = [];
  for (const raw of urls) {
    const url = normalizeUrl(raw);
    if (!url) continue;
    const host = new URL(url).hostname;
    const pair = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
    for (const h of [host, pair]) if (h.includes('.') && !out.includes(h)) out.push(h);
  }
  return out;
}

/**
 * Confere as respostas. Devolve { ok: true, values } com os valores prontos para o pedido (só dos campos à vista, sem os
 * vazios), ou { ok: false, errors } com a frase de cada campo errado, pela chave do campo ("valor", "opcoes.1.preco").
 * As frases vêm como [frase, ...lacunas], para a tela traduzir.
 */
export function checkAnswers(form, answers) {
  const errors = {};
  const values = {};
  for (const f of form.fields) {
    if (f.type === 'section' || !fieldShown(f, answers, form)) continue;
    const r = checkValue(f, answers[f.id], f.id, errors);
    if (r !== undefined) values[f.id] = r;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

function checkValue(f, raw, key, errors) {
  const fail = (msg, ...args) => {
    errors[key] = [msg, ...args];
    return undefined;
  };
  const required = () => (f.required ? fail('Preencha este campo.') : undefined);
  switch (f.type) {
    case 'text':
    case 'textarea': {
      const t = f.type === 'text' ? oneLine(raw ?? '') : multiLine(raw ?? '');
      if (!t) return required();
      const max = f.max ?? (f.type === 'text' ? FORM_LIMITS.text : FORM_LIMITS.textarea);
      if (count(t) > max) return fail('Até {0} letras.', max);
      return t;
    }
    case 'number':
    case 'money': {
      const s = String(raw ?? '').trim();
      if (!s) return required();
      const n = f.type === 'money' ? parseMoney(s) : parseInteger(s);
      if (n === null) return fail(f.type === 'money' ? 'Escreva só o valor, como 1.500 ou 1.500,50.' : 'Escreva um número inteiro.');
      if (f.min !== undefined && n < f.min) return fail('O mínimo é {0}.', f.min);
      if (f.max !== undefined && n > f.max) return fail('O máximo é {0}.', f.max);
      return n;
    }
    case 'date': {
      const s = String(raw ?? '').trim();
      if (!s) return required();
      if (!DATE.test(s) || Number.isNaN(Date.parse(`${s}T12:00:00Z`))) return fail('Escolha uma data.');
      return s;
    }
    case 'url': {
      const s = String(raw ?? '').trim();
      if (!s) return required();
      const u = normalizeUrl(s);
      return u ?? fail('Este endereço não serve: escreva o endereço do site, como exemplo.com.br.');
    }
    case 'urls': {
      const list = (Array.isArray(raw) ? raw : []).map((x) => String(x ?? '').trim()).filter(Boolean);
      if (!list.length) return required();
      if (list.length > f.max) return fail('No máximo {0} endereços.', f.max);
      const out = [];
      for (const s of list) {
        const u = normalizeUrl(s);
        if (!u) return fail('O endereço {0} não serve: escreva o endereço do site, como exemplo.com.br.', s.slice(0, 80));
        if (!out.includes(u)) out.push(u);
      }
      return out;
    }
    case 'select': {
      const s = typeof raw === 'string' ? raw : '';
      if (!s) return required();
      if (!f.options.some((o) => o.value === s)) return fail('Escolha uma das opções.');
      return s;
    }
    case 'multi': {
      const list = (Array.isArray(raw) ? raw : []).filter((x) => f.options.some((o) => o.value === x));
      if (!list.length) return required() ?? undefined;
      return f.options.map((o) => o.value).filter((v) => list.includes(v));
    }
    case 'list': {
      const rows = Array.isArray(raw) ? raw : [];
      const out = [];
      rows.forEach((row, i) => {
        const empty = f.fields.every((s) => isEmpty(row?.[s.id]));
        if (empty) return;
        const r = {};
        for (const s of f.fields) {
          const v = checkValue(s, row?.[s.id], `${key}.${i}.${s.id}`, errors);
          if (v !== undefined) r[s.id] = v;
        }
        out.push(r);
      });
      if (out.length > f.max) return fail('No máximo {0} linhas.', f.max);
      if (f.min && out.length < f.min && (out.length || f.required)) return fail('Preencha pelo menos {0} linhas.', f.min);
      if (!out.length) return required();
      return out;
    }
    default:
      return undefined;
  }
}

function isEmpty(v) {
  if (Array.isArray(v)) return v.every((x) => !String(x ?? '').trim());
  return !String(v ?? '').trim();
}

// ------------------------------------------------------------------ o texto da tarefa

const optionLabel = (f, v) => f.options?.find((o) => o.value === v)?.label ?? v;

function showValue(f, v, lang) {
  switch (f.type) {
    case 'select':
      return optionLabel(f, v);
    case 'multi':
      return v.map((x) => optionLabel(f, x)).join(', ');
    case 'urls':
      return v.join(', ');
    case 'money':
      return v.toLocaleString(lang, { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
    case 'number':
      return v.toLocaleString(lang);
    default:
      return String(v);
  }
}

/** Texto de várias linhas no corpo da tarefa: cada linha como citação ("> "), para nenhuma linha fechar o bloco JSON. */
const quote = (t) => t.split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');

/**
 * O título e o texto da tarefa. O título sai do modelo do formulário ({campo} vira o valor); o texto tem a frase de
 * abertura, cada campo à vista com o nome e o valor (para quem lê no Paperclip) e, no fim, o bloco JSON com os valores,
 * que é o que o agente lê. `t` traduz as frases fixas (a tela passa o tr(); sem ele, português).
 */
export function buildRequest(form, values, opts = {}) {
  const t = opts.t ?? ((s, args = []) => s.replace(/\{(\d+)\}/g, (m, i) => String(args[Number(i)] ?? m)));
  const lang = opts.lang ?? 'pt-BR';
  let title = form.title.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, id) => {
    const f = form.fields.find((x) => x.id === id);
    const v = values[id];
    return f && v !== undefined ? oneLine(showValue(f, v, lang)) : '';
  });
  title = oneLine(title.replace(/[:\-–—]\s*$/, '')) || form.label;
  const lines = [title, '', t('Pedido feito pelo formulário "{0}" do Clipville. Os campos estão no bloco JSON do fim; a lista abaixo é o mesmo, para leitura.', [form.label])];
  for (const note of opts.notes ?? []) lines.push('', oneLine(note));
  let section = '';
  for (const f of form.fields) {
    if (f.type === 'section') {
      section = f.label;
      continue;
    }
    if (!fieldShown(f, values, form) || values[f.id] === undefined) continue;
    if (section) {
      lines.push('', `**${section}**`);
      section = '';
    }
    const v = values[f.id];
    if (f.type === 'textarea') lines.push('', `${f.label}:`, quote(v), '');
    else if (f.type === 'list') {
      lines.push(`${f.label}:`);
      for (const row of v) {
        const parts = f.fields.filter((s) => row[s.id] !== undefined).map((s) => `${s.label}: ${oneLine(showValue(s, row[s.id], lang))}`);
        lines.push(`- ${parts.join('; ')}`);
      }
    } else lines.push(`- ${f.label}: ${showValue(f, v, lang)}`);
  }
  if (opts.files?.length) lines.push('', t('Arquivos: {0} (vão num comentário logo depois da criação da tarefa).', [opts.files.length]));
  const json = { formulario: form.id, campos: values };
  lines.push('', '```json', JSON.stringify(json, null, 2), '```');
  return { title, text: lines.join('\n').replace(/\n{3,}/g, '\n\n') };
}
