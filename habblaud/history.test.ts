// Clipville: testes do histórico do "Meu dia" e da linha do tempo (history.ts). Rodam na montagem, pelo vitest do
// Habblaud (build.sh), como os testes dele. Os dados são um escritório pequeno em Brasília, no dia 03/12/2026, com os
// casos do projeto da etapa 6.
import { describe, expect, it } from 'vitest';
import { buildDay, buildTimeline, listDays, type HAgent, type HistoryInput, type HRun, type HTask, type HWait } from './history';
import { parseTimeline, type TimelineAgent, type TimelineDelta, type TimelineKeyframe } from '../../../shared/timeline';
import { TimelineReplay } from '../net/timeline';
import type { AccountInfo, AgentInfo, RoomInfo } from '../../../shared/types';

const TZ = 'America/Sao_Paulo';
const D = '2026-12-03';
/** Um instante em Brasília (UTC-3, sem horário de verão em 2026). */
const T = (day: string, hm: string): number => Date.parse(`${day}T${hm}:00-03:00`);
const MIN = 60_000;
const NOW = T(D, '21:00');

const MAX = { name: 'Conta Max', short: 'T', color: '#f08a3c' };
const mero: HAgent = { id: 'mero', name: 'Merovíngio', createdAt: T('2026-11-28', '00:33'), roomId: 'clipville:diretoria', roomName: 'Diretoria', accountId: 'cv:max', account: MAX };
// Criado no meio do dia: só existe da hora da criação em diante.
const bilbo: HAgent = { id: 'bilbo', name: 'Bilbo', createdAt: T(D, '12:34'), roomId: 'clipville:comercial', roomName: 'Comercial', accountId: 'cv:max', account: MAX };
// O Seraph fica escondido (não está na lista de agentes): nada dele conta.

const run = (p: Partial<HRun> & Pick<HRun, 'id' | 'agentId' | 'createdAt'>): HRun => ({ status: 'succeeded', fresh: 0, cached: 0, out: 0, costUsd: 0, issueKind: 'task', ...p });

const RUNS: HRun[] = [
  // Atravessa a meia-noite: 10 min em 02/12 e 20 min em 03/12; a contagem e os tokens ficam em 02/12.
  run({ id: 'r1', agentId: 'mero', createdAt: T('2026-12-02', '23:50'), startedAt: T('2026-12-02', '23:50'), finishedAt: T(D, '00:20'), fresh: 100, cached: 900, out: 50, costUsd: 0.5, label: 'STA-2' }),
  // Nunca começou (cancelada na fila): conta como rodada do dia, sem tempo.
  run({ id: 'r2', agentId: 'mero', createdAt: T(D, '02:00'), status: 'cancelled' }),
  // Deu erro.
  run({ id: 'r3', agentId: 'mero', createdAt: T(D, '13:00'), startedAt: T(D, '13:00'), finishedAt: T(D, '13:10'), status: 'failed', fresh: 10, cached: 90, out: 5, costUsd: 0.25, label: 'STA-3' }),
  run({ id: 'r4', agentId: 'bilbo', createdAt: T(D, '20:00'), startedAt: T(D, '20:00'), finishedAt: T(D, '20:30'), fresh: 1000, out: 100, costUsd: 1, label: 'STA-5' }),
  // Do agente escondido.
  run({ id: 'r5', agentId: 'seraph', createdAt: T(D, '20:40'), startedAt: T(D, '20:40'), finishedAt: T(D, '20:41'), fresh: 7, costUsd: 9 }),
  // Ainda rodando agora.
  run({ id: 'r6', agentId: 'mero', createdAt: T(D, '20:50'), startedAt: T(D, '20:50'), status: 'running' }),
];

const WAITS: HWait[] = [
  { id: 'w1', agentId: 'mero', kind: 'question', issueRef: 'STA-3', start: T(D, '13:15'), end: T(D, '14:00'), reason: 'responder uma pergunta na STA-3' },
  // Ao mesmo tempo que a w1 das 13:30 às 14:00: a soma passa do relógio.
  { id: 'w2', agentId: 'mero', kind: 'confirm', issueRef: 'STA-3', start: T(D, '13:30'), end: T(D, '14:30'), reason: 'confirmar um pedido na STA-3' },
  // Ainda aberta, durante uma rodada (a rodada vence: o agente aparece trabalhando).
  { id: 'w3', agentId: 'mero', kind: 'approval', start: T(D, '20:55'), reason: 'aprovar uma publicação' },
  { id: 'w4', agentId: 'seraph', kind: 'question', start: T(D, '10:00'), end: T(D, '11:00'), reason: 'responder uma pergunta' },
];

const TASKS: HTask[] = [
  { id: 't1', createdAt: T(D, '00:30'), completedAt: T(D, '20:36'), byPerson: true, assigneeAgentId: 'mero' },
  // Criada por agente e concluída no dia seguinte.
  { id: 't2', createdAt: T(D, '14:10'), completedAt: T('2026-12-04', '09:00'), byPerson: false, assigneeAgentId: 'bilbo' },
  { id: 't3', createdAt: T(D, '15:00'), byPerson: true },
  { id: 't4', createdAt: T(D, '16:00'), byPerson: true, assigneeAgentId: 'seraph' },
];

const input = (over: Partial<HistoryInput> = {}): HistoryInput => ({
  agents: [mero, bilbo],
  runs: RUNS,
  runsFull: false,
  waits: WAITS,
  tasks: TASKS,
  general: { roomId: 'clipville:_geral', roomName: 'Escritório' },
  billed: new Map([
    ['mero', 0.37],
    ['seraph', 5],
  ]),
  ...over,
});

describe('buildDay', () => {
  const s = buildDay(input(), D, TZ, NOW);

  it('corta o tempo das rodadas no dia e põe a contagem e os tokens na hora do começo', () => {
    // 20 min da r1 (depois da meia-noite) + 10 da r3 + 30 da r4 + 10 da r6 (até agora).
    expect(s.totals.ms.working).toBe(70 * MIN);
    expect(s.clipville.runs).toBe(4); // r2, r3, r4 e r6 (a r1 começou em 02/12; a r5 é de agente escondido)
    expect(s.clipville.failed).toBe(1);
    expect(s.clipville.fresh).toBe(1010);
    expect(s.clipville.cached).toBe(90);
    expect(s.clipville.apiUSD).toBe(1.25);
    expect(s.totals.counts.tokensIn).toBe(1100);
    expect(s.totals.counts.tokensOut).toBe(105);
    expect(s.clipville.accounts).toEqual({ 'cv:max': { runs: 4 } });

    const yesterday = buildDay(input(), '2026-12-02', TZ, NOW);
    expect(yesterday.totals.ms.working).toBe(10 * MIN);
    expect(yesterday.clipville.runs).toBe(1);
    expect(yesterday.totals.counts.tokensIn).toBe(1000);
  });

  it('soma as esperas, conta o relógio uma vez só e marca a que ainda está aberta', () => {
    expect(s.totals.ms.waiting).toBe((45 + 60 + 5) * MIN);
    expect(s.totals.waitWallMs).toBe((75 + 5) * MIN);
    expect(s.totals.waits).toBe(3);
    expect(s.waits.map((w) => [w.reason, w.ms / MIN, !!w.ongoing])).toEqual([
      ['confirmar um pedido na STA-3', 60, false],
      ['responder uma pergunta na STA-3', 45, false],
      ['aprovar uma publicação', 5, true],
    ]);
    expect(s.waits[0]).toMatchObject({ agentName: 'Merovíngio', roomName: 'Diretoria', account: 'cv:max' });
  });

  it('deixa o agente escondido fora de tudo', () => {
    expect(s.waits.some((w) => w.agentId === 'seraph')).toBe(false);
    expect(s.totals.counts.costUSD).toBe(0.37);
    expect(s.rooms.map((r) => r.id).sort()).toEqual(['clipville:_geral', 'clipville:comercial', 'clipville:diretoria']);
  });

  it('conta como pedido só a tarefa criada por pessoa, e a concluída no dia da conclusão', () => {
    expect(s.totals.counts.prompts).toBe(3); // t1, t3 e t4 (a t2 foi criada por agente)
    expect(s.totals.counts.tasksDone).toBe(1);
    expect(s.clipville.tasksCreated).toBe(4);
    // Sem responsável visível, a tarefa conta na sala geral, sem conta.
    expect(s.rooms.find((r) => r.id === 'clipville:_geral')?.counts.prompts).toBe(2);
    expect(s.accounts.map((a) => a.id)).toEqual(['cv:max']);
    expect(buildDay(input(), '2026-12-04', TZ, NOW).totals.counts.tasksDone).toBe(1);
  });

  it('separa por hora, por sala e por conta', () => {
    const h13 = s.hours.find((h) => h.hour === 13);
    expect(h13?.ms.working).toBe(10 * MIN);
    expect(h13?.ms.waiting).toBe((45 + 30) * MIN);
    expect(s.hours).toHaveLength(24);
    const diretoria = s.rooms.find((r) => r.id === 'clipville:diretoria');
    expect(diretoria?.ms.working).toBe(40 * MIN);
    expect(diretoria?.name).toBe('Diretoria');
    expect(s.accounts[0]).toMatchObject({ id: 'cv:max', name: 'Conta Max', short: 'T', color: '#f08a3c' });
    expect(s.accounts[0].ms.working).toBe(70 * MIN);
  });

  it('marca quando o custo não pode ser lido', () => {
    const hidden = buildDay(input({ billed: null }), D, TZ, NOW);
    expect(hidden.clipville.costHidden).toBe(true);
    expect(hidden.totals.counts.costUSD).toBe(0);
    expect(s.clipville.costHidden).toBe(false);
  });

  it('diz até onde vai o histórico quando a lista de rodadas veio cheia', () => {
    expect(s.clipville.historyFrom).toBeUndefined();
    expect(buildDay(input({ runsFull: true }), D, TZ, NOW).clipville.historyFrom).toBe('2026-12-03');
  });
});

describe('listDays', () => {
  it('lista os dias com rodada ou espera, do mais recente para o mais antigo, sempre com hoje', () => {
    expect(listDays(input(), TZ, NOW)).toEqual(['2026-12-03', '2026-12-02']);
    // Sem a rodada e o pedido ainda abertos, 04/12 fica vazio e não aparece.
    const closed = input({ runs: RUNS.filter((r) => r.id !== 'r6'), waits: WAITS.filter((w) => w.id !== 'w3') });
    const later = T('2026-12-05', '10:00');
    expect(listDays(closed, TZ, later)).toEqual(['2026-12-05', '2026-12-03', '2026-12-02']);
    // A linha do tempo não lista hoje sem nada.
    expect(listDays(closed, TZ, later, false)).toEqual(['2026-12-03', '2026-12-02']);
    expect(listDays(input({ runs: [], waits: [] }), TZ, NOW, false)).toEqual([]);
    // A rodada e o pedido que continuam abertos passam por todos os dias até agora.
    expect(listDays(input(), TZ, later)).toEqual(['2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02']);
  });

  it('tira o dia cortado quando a lista de rodadas veio cheia, e os dias de mais de 30 dias', () => {
    expect(listDays(input({ runsFull: true }), TZ, NOW)).toEqual(['2026-12-03']);
    const old = run({ id: 'old', agentId: 'mero', createdAt: T('2026-10-20', '10:00'), startedAt: T('2026-10-20', '10:00'), finishedAt: T('2026-10-20', '10:05') });
    expect(listDays(input({ runs: [old, ...RUNS] }), TZ, NOW)).toEqual(['2026-12-03', '2026-12-02']);
  });

  it('não conta os dias do agente escondido', () => {
    const only = run({ id: 'x', agentId: 'seraph', createdAt: T('2026-12-01', '10:00'), startedAt: T('2026-12-01', '10:00'), finishedAt: T('2026-12-01', '10:05') });
    expect(listDays(input({ runs: [only], waits: [] }), TZ, NOW)).toEqual(['2026-12-03']);
  });
});

describe('buildTimeline', () => {
  const room = (id: string, name: string, slot: number): RoomInfo => ({ id, name, path: `Staux Office · ${name}`, slot, seed: slot + 1, createdAt: T('2026-11-27', '10:00') });
  const liveAgent = (a: HAgent, seed: number): AgentInfo =>
    ({ id: a.id, kind: 'main', roomId: a.roomId, name: a.name, look: 'm', role: 'Diretoria', sessionId: a.id, account: a.accountId, status: 'idle', recent: [], tasks: [], startedAt: a.createdAt, lastEventAt: 0, statusSince: 0, stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 }, seed, parts: { hair: 'long' } }) as unknown as AgentInfo;
  const account: AccountInfo = { id: 'cv:max', short: 'T', name: 'Conta Max', color: '#f08a3c', configDir: '', sessions: 2, usageStatus: 'disabled' };
  const snap = { rooms: [room('clipville:diretoria', 'Diretoria', 0), room('clipville:comercial', 'Comercial', 1)], agents: [liveAgent(mero, 11), liveAgent(bilbo, 22)], accounts: [account] };

  const text = buildTimeline(input(), D, TZ, NOW, snap);
  const recs = parseTimeline(text);
  const deltas = recs.slice(1) as TimelineDelta[];
  const changesOf = (id: string) => deltas.flatMap((d) => (d.agents ?? []).filter(([who]) => who === id).map(([, p]) => ({ at: d.at, p: p! })));

  it('o parseTimeline do Habblaud lê o texto inteiro, sem descartar linha', () => {
    expect(recs.length).toBe(text.trim().split('\n').length);
  });

  it('começa com um quadro completo no começo do dia, com as salas, as contas e os bonecos do mapa', () => {
    const k = recs[0] as TimelineKeyframe;
    expect(k.t).toBe('k');
    expect(k.at).toBe(T(D, '00:00'));
    expect(k.every).toBe(86_400_000);
    expect(k.rooms.map((r) => r.name)).toEqual(['Diretoria', 'Comercial']);
    expect(k.accounts.map((a) => a.name)).toEqual(['Conta Max']);
    // O Bilbo ainda não existia à meia-noite; o Merovíngio estava no meio da rodada que atravessou a meia-noite.
    expect(k.agents.map((a) => a.id)).toEqual(['mero']);
    expect(k.agents[0]).toMatchObject({ status: 'working', statusSince: T('2026-12-02', '23:50'), seed: 11, parts: { hair: 'long' }, roomId: 'clipville:diretoria' });
    expect(k.agents[0].activity?.text).toBe('Começou a trabalhar na STA-2');
  });

  it('tem as mudanças em ordem de tempo e termina numa mudança vazia agora', () => {
    for (let i = 1; i < recs.length; i++) expect(recs[i].at).toBeGreaterThanOrEqual(recs[i - 1].at);
    const last = recs[recs.length - 1] as TimelineDelta;
    expect(last).toEqual({ t: 'd', at: NOW });
    const past = parseTimeline(buildTimeline(input(), '2026-12-02', TZ, NOW, snap));
    expect(past[past.length - 1]).toEqual({ t: 'd', at: T(D, '00:00') - 1_000 });
  });

  it('muda o estado a cada rodada e pedido, na ordem: trabalhando, esperando, à toa', () => {
    const mine = changesOf('mero').map(({ at, p }) => [new Date(at).toISOString().slice(11, 16), p.status, p.waitingFor, p.activity?.text]);
    expect(mine).toEqual([
      ['03:20', 'idle', undefined, 'Terminou a rodada na STA-2'],
      ['16:00', 'working', undefined, 'Começou a trabalhar na STA-3'],
      ['16:10', 'idle', undefined, 'A rodada deu erro na STA-3'],
      ['16:15', 'waiting', 'responder uma pergunta na STA-3', 'Perguntou algo para você na STA-3'],
      // A primeira pergunta foi respondida, e a confirmação continua esperando.
      ['17:00', undefined, 'confirmar um pedido na STA-3', 'Perguntou algo para você na STA-3'],
      ['17:30', 'idle', null, undefined],
      // A aprovação abre às 20:55 com a rodada em andamento: a rodada vence, e o agente continua trabalhando.
      ['23:50', 'working', undefined, 'Começou uma rodada'],
    ]);
    const err = changesOf('mero').find(({ p }) => p.activity?.kind === 'error');
    expect(err?.p.activity?.error).toBe(true);
  });

  it('põe o agente criado no meio do dia completo, na hora da criação', () => {
    const [first] = changesOf('bilbo');
    expect(first.at).toBe(T(D, '12:34'));
    const full = first.p as TimelineAgent;
    expect(full).toMatchObject({ id: 'bilbo', roomId: 'clipville:comercial', name: 'Bilbo', status: 'idle', seed: 22, kind: 'main' });
    expect(full.activity?.text).toBe('Ainda não trabalhou');
  });

  it('o player do Habblaud reproduz o dia', () => {
    const replay = new TimelineReplay(D, recs);
    const at = (hm: string) => {
      const t = T(D, hm);
      replay.moveTo(t);
      return replay.snapshot(t, { includeDemo: false });
    };
    expect(at('12:00').agents.map((a) => a.id)).toEqual(['mero']);
    const waiting = at('13:20').agents.find((a) => a.id === 'mero');
    expect(waiting?.status).toBe('waiting');
    expect(waiting?.waitingFor).toBe('responder uma pergunta na STA-3');
    expect(at('20:10').agents.map((a) => [a.id, a.status])).toEqual([
      ['mero', 'idle'],
      ['bilbo', 'working'],
    ]);
    expect(at('20:57').agents.find((a) => a.id === 'mero')?.status).toBe('working');
    expect(replay.isOff(NOW)).toBe(false);
    expect(replay.peaks({ includeDemo: false }).length).toBeGreaterThan(0);
  });

  it('não devolve nada para um dia que ainda não começou', () => {
    expect(buildTimeline(input(), '2026-12-04', TZ, NOW, snap)).toBe('');
  });
});
