// Clipville: testes da leitura do uso do plano no registro da rodada (usage-log.ts). Rodam na montagem, pelo vitest do
// Habblaud (build.sh). O formato é o do Paperclip 2026.1117.0, conferido num registro real em 07/12/2026.
import { describe, expect, it } from 'vitest';
import { codexReading, lastUsage, meterReadings, meterStatuses, usageEvent } from './usage-log';

/** O aviso de uso como o Claude Code escreve (uma linha do stream-json). */
const event = (five: number, week: number, fiveReset = 1796599200, weekReset = 1796788800): string =>
  JSON.stringify({
    type: 'rate_limit_event',
    rate_limit_info: {
      status: 'allowed',
      resetsAt: fiveReset,
      rateLimitType: 'five_hour',
      overageStatus: 'rejected',
      isUsingOverage: false,
      unifiedWindows: {
        five_hour: { utilization: five, resetsAt: fiveReset, status: 'allowed' },
        seven_day: { utilization: week, resetsAt: weekReset, status: 'allowed' },
      },
    },
    uuid: '5e513391-e762-4bd2-812f-6c04c26ec482',
    session_id: '8a25cea5-bc62-4578-a371-e89ed2c12505',
  });

const assistant = (text: string): string => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

/** Uma linha do registro do Paperclip (NDJSON): um pedaço da saída. */
const piece = (seq: number, chunk: string, ts: string, stream = 'stdout', attemptId = 'a1'): string => JSON.stringify({ ts, attemptId, stream, chunk, seq });

const T1 = '2026-12-06T19:19:44.400Z';
const T2 = '2026-12-06T19:25:10.000Z';

describe('uso do plano no registro da rodada', () => {
  it('acha o aviso no começo: porcentagem de 0 a 100, renovação em ms, hora do pedaço', () => {
    const content = [
      piece(1, '[paperclip] Rodada começando\n', '2026-12-06T19:19:33.500Z'),
      piece(2, `${JSON.stringify({ type: 'system', subtype: 'init' })}\n`, '2026-12-06T19:19:35.000Z'),
      piece(6, `${event(0.17, 0.02)}\n`, T1),
      piece(7, `${assistant('Olá')}\n`, '2026-12-06T19:19:50.000Z'),
      piece(8, 'erro qualquer\n', '2026-12-06T19:19:51.000Z', 'stderr'),
    ].join('\n');
    expect(lastUsage(content)).toEqual({
      fiveHour: { utilization: 17, resetsAt: 1796599200_000 },
      sevenDay: { utilization: 2, resetsAt: 1796788800_000 },
      fetchedAt: Date.parse(T1),
    });
  });

  it('com dois avisos, vale o último', () => {
    const content = [piece(6, `${event(0.17, 0.02)}\n`, T1), piece(40, `${assistant('trabalhando')}\n`, '2026-12-06T19:22:00.000Z'), piece(90, `${event(0.21, 0.03)}\n`, T2)].join('\n');
    const r = lastUsage(content);
    expect(r?.fiveHour?.utilization).toBe(21);
    expect(r?.sevenDay?.utilization).toBe(3);
    expect(r?.fetchedAt).toBe(Date.parse(T2));
  });

  it('linha cortada entre dois pedaços: junta antes de ler, e a hora é a do pedaço em que a linha termina', () => {
    const line = event(0.33, 0.05);
    const cut = 120;
    const content = [piece(6, line.slice(0, cut), T1), piece(7, `${line.slice(cut)}\n${assistant('ok')}\n`, T2)].join('\n');
    const r = lastUsage(content);
    expect(r?.fiveHour?.utilization).toBe(33);
    expect(r?.fetchedAt).toBe(Date.parse(T2));
  });

  it('pedaços fora de ordem: vale a ordem do seq', () => {
    const line = event(0.4, 0.06);
    const content = [piece(7, `${line.slice(80)}\n`, T2), piece(6, line.slice(0, 80), T1)].join('\n');
    expect(lastUsage(content)?.fiveHour?.utilization).toBe(40);
  });

  it('sem aviso: null (rodada que não chegou a falar com a Anthropic)', () => {
    const content = [piece(1, '[paperclip] Rodada começando\n', T1), piece(2, `${assistant('nada')}\n`, T2)].join('\n');
    expect(lastUsage(content)).toBeNull();
    expect(lastUsage('')).toBeNull();
  });

  it('linha do NDJSON cortada na ponta do trecho lido: pulada, o resto vale', () => {
    const full = piece(6, `${event(0.17, 0.02)}\n`, T1);
    const content = [full, piece(7, `${assistant('x'.repeat(200))}\n`, T2).slice(0, 90)].join('\n');
    expect(lastUsage(content)?.fiveHour?.utilization).toBe(17);
    // O aviso que o corte deixou pela metade não vale.
    const half = [piece(6, `${assistant('a')}\n`, T1), piece(7, `${event(0.5, 0.5)}\n`, T2).slice(0, 150)].join('\n');
    expect(lastUsage(half)).toBeNull();
    // Nem o aviso cujo fim ficou fora do trecho (a linha do stream-json sem o resto).
    const tail = piece(6, event(0.5, 0.5).slice(0, 100), T1);
    expect(lastUsage(tail)).toBeNull();
  });

  it('outra tentativa da mesma rodada recomeça o seq: cada tentativa fica junta, na ordem em que aparece', () => {
    const content = [
      piece(6, `${event(0.1, 0.01)}\n`, T1, 'stdout', 'primeira'),
      piece(1, `${assistant('de novo')}\n`, T2, 'stdout', 'segunda'),
      piece(2, `${event(0.12, 0.01)}\n`, T2, 'stdout', 'segunda'),
    ].join('\n');
    expect(lastUsage(content)?.fiveHour?.utilization).toBe(12);
  });

  it('só uma das janelas, valores fora da faixa e aviso sem janelas', () => {
    const onlyWeek = JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { seven_day: { utilization: 0.5, resetsAt: 1796788800 } } } });
    expect(usageEvent(onlyWeek, 1)).toEqual({ sevenDay: { utilization: 50, resetsAt: 1796788800_000 }, fetchedAt: 1 });
    const odd = JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 1.7 }, seven_day: { utilization: -1, resetsAt: 'amanhã' } } } });
    expect(usageEvent(odd, 1)).toEqual({ fiveHour: { utilization: 100 }, sevenDay: { utilization: 0 }, fetchedAt: 1 });
    expect(usageEvent(JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed' } }), 1)).toBeNull();
    expect(usageEvent(JSON.stringify({ type: 'assistant', text: 'rate_limit_event' }), 1)).toBeNull();
    // Sem a hora do pedaço não há como dizer quando foi medido.
    expect(usageEvent(event(0.17, 0.02), Number.NaN)).toBeNull();
  });
});

describe('números do medidor de uso (0.9.1), que chegam com a resposta da presença', () => {
  it('cada leitura vira a conta "cv:<código da conexão>", com a hora da medição', () => {
    const m = meterReadings([
      { connectionId: 'c0ffee00-0000-4000-8000-000000000001', measuredAt: 1_000, fiveHour: { utilization: 25, resetsAt: 2_000 }, sevenDay: { utilization: 31 } },
    ]);
    expect(m?.get('cv:c0ffee00-0000-4000-8000-000000000001')).toEqual({ fiveHour: { utilization: 25, resetsAt: 2_000 }, sevenDay: { utilization: 31 }, fetchedAt: 1_000 });
  });

  it('sem lista: null (processo de fundo antigo); leitura fora do formato fica de fora; números presos de 0 a 100', () => {
    expect(meterReadings(undefined)).toBeNull();
    expect(meterReadings({ connectionId: 'x' })).toBeNull();
    expect(meterReadings([])?.size).toBe(0);
    const m = meterReadings([
      { connectionId: 'a b', measuredAt: 1, fiveHour: { utilization: 1 } },
      { connectionId: 'sem-hora', measuredAt: 0, fiveHour: { utilization: 1 } },
      { connectionId: 'sem-janela', measuredAt: 5 },
      null,
      'texto',
      { connectionId: 'fora', measuredAt: 5, fiveHour: { utilization: 140 }, sevenDay: { utilization: -2, resetsAt: 'amanhã' } },
    ]);
    expect([...(m?.keys() ?? [])]).toEqual(['cv:fora']);
    expect(m?.get('cv:fora')).toEqual({ fiveHour: { utilization: 100 }, sevenDay: { utilization: 0 }, fetchedAt: 5 });
  });
});

describe('estado do medidor dentro da extensão (0.10.0), que chega com a resposta da presença', () => {
  it('cada conta ligada vira uma entrada pelo código da conexão; erro sem motivo conhecido vira "no_reading"', () => {
    const m = meterStatuses([
      { connectionId: 'conexao-1', state: 'ok', measuredAt: 1_000 },
      { connectionId: 'conexao-2', state: 'error', code: 'key_refused', at: 2_000, measuredAt: 1_000 },
      { connectionId: 'conexao-3', state: 'error', code: 'rm -rf', at: 3_000 },
      { connectionId: 'conexao-4', state: 'waiting' },
    ]);
    expect(m?.get('conexao-1')).toEqual({ state: 'ok', measuredAt: 1_000 });
    expect(m?.get('conexao-2')).toEqual({ state: 'error', code: 'key_refused', at: 2_000, measuredAt: 1_000 });
    expect(m?.get('conexao-3')).toEqual({ state: 'error', code: 'no_reading', at: 3_000 });
    expect(m?.get('conexao-4')).toEqual({ state: 'waiting' });
  });

  it('sem lista: null (processo de fundo antigo); entrada fora do formato fica de fora', () => {
    expect(meterStatuses(undefined)).toBeNull();
    const m = meterStatuses([{ connectionId: 'a b', state: 'ok' }, { connectionId: 'x', state: 'ligado' }, null, { connectionId: 'y', state: 'ok', at: -1 }]);
    expect([...(m?.keys() ?? [])]).toEqual(['y']);
    expect(m?.get('y')).toEqual({ state: 'ok' });
  });
});

describe('uso do Codex pelo leitor de uso do Paperclip (0.10.0)', () => {
  const body = {
    status: 'ok',
    checkedAt: '2026-12-07T20:00:00.000Z',
    limits: [
      { id: 'codex.primary_window', scope: null, windowDurationSeconds: 18000, usedPercent: 12.5, resetsAt: '2026-12-07T23:00:00.000Z' },
      { id: 'codex.secondary_window', scope: null, windowDurationSeconds: 604800, usedPercent: 40, resetsAt: '2026-12-12T00:00:00.000Z' },
      { id: 'code_review.primary_window', scope: 'code_review', windowDurationSeconds: 18000, usedPercent: 99 },
      { id: 'spend_control', scope: null, usedPercent: 80 },
    ],
  };

  it('a janela principal é a de 5 horas e a secundária, a da semana; revisão de código e gasto ficam de fora', () => {
    expect(codexReading(body, 5)).toEqual({
      fiveHour: { utilization: 12.5, resetsAt: Date.parse('2026-12-07T23:00:00.000Z') },
      sevenDay: { utilization: 40, resetsAt: Date.parse('2026-12-12T00:00:00.000Z') },
      fetchedAt: Date.parse('2026-12-07T20:00:00.000Z'),
    });
  });

  it('sem a duração, vale primária = 5 horas e secundária = semana; número preso de 0 a 100', () => {
    const r = codexReading({ status: 'ok', limits: [{ id: 'codex.secondary_window', usedPercent: 130 }] }, 77);
    expect(r).toEqual({ sevenDay: { utilization: 100 }, fetchedAt: 77 });
  });

  it('erro do Paperclip, sem permissão ou sem janelas: null', () => {
    expect(codexReading({ status: 'unavailable', errorCode: 'permission_denied', limits: [] }, 1)).toBeNull();
    expect(codexReading({ status: 'ok', limits: [{ id: 'spend_control', usedPercent: 3 }] }, 1)).toBeNull();
    expect(codexReading(null, 1)).toBeNull();
  });
});
