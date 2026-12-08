// Testes do medidor de uso (meter.mjs) e da conferência do arquivo dele (habblaud/meter-format.js): o que o medidor
// grava tem de passar na conferência do processo de fundo. Roda com: node --test meter/meter.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLAUDE_ARGS, meterConfig, meterFile, readingFromStream } from './meter.mjs';
import { METER_CLAUDE_ARGS, METER_LIMITS, cleanMeterConfig, cleanMeterReading, meterFailure, readingFromStream as readingInExtension } from '../habblaud/meter-format.js';

const COMPANY = 'cccccccc-0000-4000-8000-000000000001';
const CONN = 'c0ffee00-0000-4000-8000-000000000001';
// O aviso real do Claude Code 2.1.337 (07/12/2026), com os códigos trocados.
const EVENT = JSON.stringify({
  type: 'rate_limit_event',
  rate_limit_info: {
    status: 'allowed', resetsAt: 1796679600, rateLimitType: 'five_hour', overageStatus: 'rejected', isUsingOverage: false,
    unifiedWindows: { five_hour: { utilization: 0.17, resetsAt: 1796679600, status: 'allowed' }, seven_day: { utilization: 0.3, resetsAt: 1796788800, status: 'allowed' } },
  },
  uuid: 'x', session_id: 'y',
});
const STREAM = [
  JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' }),
  EVENT,
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok rate_limit_event' }] } }),
  JSON.stringify({ type: 'result', subtype: 'success' }),
].join('\n');

test('lê as duas janelas do aviso, em porcentagem e milissegundos', () => {
  assert.deepEqual(readingFromStream(STREAM), {
    fiveHour: { utilization: 17, resetsAt: 1796679600_000 },
    sevenDay: { utilization: 30, resetsAt: 1796788800_000 },
  });
});

test('sem aviso, com aviso sem janela ou com linha quebrada: nada', () => {
  assert.equal(readingFromStream(''), null);
  assert.equal(readingFromStream('{"type":"result"}\n{"type":"rate_limit_event","rate_limit_info":{"status":"allowed"}}'), null);
  assert.equal(readingFromStream('{"type":"rate_limit_event","rate_limit_info":{"unifiedWin'), null);
  assert.equal(readingFromStream('texto rate_limit_event solto'), null);
});

test('vale o último aviso, e número fora da faixa fica dentro dela', () => {
  const later = EVENT.replace('"utilization":0.17', '"utilization":1.4').replace('"utilization":0.3', '"utilization":-2');
  assert.deepEqual(readingFromStream(`${EVENT}\n${later}`), {
    fiveHour: { utilization: 100, resetsAt: 1796679600_000 },
    sevenDay: { utilization: 0, resetsAt: 1796788800_000 },
  });
});

test('o arquivo do medidor passa na conferência do processo de fundo e é pequeno', () => {
  const file = meterFile(readingFromStream(STREAM), COMPANY, CONN, 1796660000_000);
  const text = JSON.stringify(file);
  assert.ok(Buffer.byteLength(text) < METER_LIMITS.bytes / 8);
  assert.deepEqual(cleanMeterReading(JSON.parse(text)), {
    companyId: COMPANY, connectionId: CONN, measuredAt: 1796660000_000,
    fiveHour: { utilization: 17, resetsAt: 1796679600_000 }, sevenDay: { utilization: 30, resetsAt: 1796788800_000 },
  });
});

test('a conferência recusa arquivo fora do formato', () => {
  const ok = { v: 1, companyId: COMPANY, connectionId: CONN, measuredAt: 1, sevenDay: { utilization: 30 } };
  assert.ok(cleanMeterReading(ok));
  assert.equal(cleanMeterReading(null), null);
  assert.equal(cleanMeterReading([ok]), null);
  assert.equal(cleanMeterReading({ ...ok, v: 2 }), null);
  assert.equal(cleanMeterReading({ ...ok, companyId: '../etc' }), null);
  assert.equal(cleanMeterReading({ ...ok, connectionId: 'x'.repeat(65) }), null);
  assert.equal(cleanMeterReading({ ...ok, measuredAt: 'agora' }), null);
  assert.equal(cleanMeterReading({ ...ok, sevenDay: { utilization: 130 } }), null);
  assert.equal(cleanMeterReading({ ...ok, sevenDay: { utilization: Number.NaN } }), null);
  assert.equal(cleanMeterReading({ ...ok, sevenDay: undefined, fiveHour: undefined }), null);
  // Campo a mais não passa adiante.
  assert.deepEqual(Object.keys(cleanMeterReading({ ...ok, token: 'sk-ant-segredo' })).sort(), ['companyId', 'connectionId', 'measuredAt', 'sevenDay']);
});

test('a configuração exige a chave, a empresa e a conexão, e a chave nunca vai na linha de comando', () => {
  assert.deepEqual(meterConfig({}).problems, ['CLIPVILLE_METER_TOKEN_FILE', 'CLIPVILLE_COMPANY_ID', 'CLIPVILLE_CONNECTION_ID']);
  const c = meterConfig({ CLIPVILLE_METER_TOKEN_FILE: '/x', CLIPVILLE_COMPANY_ID: COMPANY, CLIPVILLE_CONNECTION_ID: CONN });
  assert.deepEqual(c.problems, []);
  assert.equal(c.dir, '/var/lib/clipville-usage');
  assert.equal(c.claude, 'claude');
  assert.ok(!CLAUDE_ARGS.some((a) => /sk-ant|token/i.test(a)));
  assert.equal(CLAUDE_ARGS[CLAUDE_ARGS.indexOf('--model') + 1], 'haiku');
  assert.equal(CLAUDE_ARGS[CLAUDE_ARGS.indexOf('--tools') + 1], '');
});

// ------------------------------------------------------------------ 0.10.0: as regras do medidor dentro da extensão

test('dentro da extensão, a pergunta e a leitura do aviso são as mesmas do medidor de fora', () => {
  assert.deepEqual([...METER_CLAUDE_ARGS], [...CLAUDE_ARGS]);
  assert.deepEqual(readingInExtension(STREAM), readingFromStream(STREAM));
  assert.equal(readingInExtension('nada aqui'), null);
});

test('motivo da falha: programa ausente, tempo esgotado, chave recusada (401 da Anthropic) e o resto', () => {
  assert.equal(meterFailure({ code: 'ENOENT' }, ''), 'no_claude');
  assert.equal(meterFailure({ killed: true }, ''), 'timeout');
  const refused = JSON.stringify({ type: 'system', subtype: 'api_retry', attempt: 1, error_status: 401, error: 'authentication_failed' });
  assert.equal(meterFailure(null, refused), 'key_refused');
  assert.equal(meterFailure({ code: 1 }, '{"type":"result"}'), 'no_reading');
});

test('configuração do medidor: só entra o que está no formato; conta repetida vale a primeira; caminho do segredo pela posição', () => {
  const S1 = 'aaaaaaaa-0000-4000-8000-000000000001';
  const S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
  const c = cleanMeterConfig({
    claudeCommand: '/usr/bin/claude',
    usageMeters: [
      { connectionId: 'x y', token: { type: 'secret_ref', secretId: S1 } },
      { connectionId: CONN, token: { type: 'secret_ref', secretId: S1, version: 3 } },
      { connectionId: CONN, token: { type: 'secret_ref', secretId: S2 } },
      { connectionId: 'outra', token: { type: 'secret_ref', secretId: S2, version: 'latest' } },
      { connectionId: 'texto', token: S1 },
      { connectionId: 'versao', token: { type: 'secret_ref', secretId: S1, version: -1 } },
    ],
  });
  assert.equal(c.claude, '/usr/bin/claude');
  assert.deepEqual(c.meters, [
    { connectionId: CONN, token: { type: 'secret_ref', secretId: S1, version: 3 }, configPath: 'usageMeters.1.token' },
    { connectionId: 'outra', token: { type: 'secret_ref', secretId: S2, version: 'latest' }, configPath: 'usageMeters.3.token' },
  ]);
  for (const bad of ['sh', '/usr/../bin/sh', 'claude; rm -rf /', '', 42]) assert.equal(cleanMeterConfig({ claudeCommand: bad }).claude, 'claude');
  assert.deepEqual(cleanMeterConfig(null), { meters: [], claude: 'claude' });
  const many = Array.from({ length: 15 }, (_, i) => ({ connectionId: `conta-${i}`, token: { type: 'secret_ref', secretId: S1 } }));
  assert.equal(cleanMeterConfig({ usageMeters: many }).meters.length, 10);
});
