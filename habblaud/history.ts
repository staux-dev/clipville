// Clipville: o histórico do "Meu dia" e da linha do tempo (etapa 6, versão 0.8.0).
//
// Funções puras, sem pedido de rede e sem tela. Recebem o que a ponte (adapter.ts) leu do Paperclip com o login de
// quem abriu a página (as rodadas, os pedidos de agente a uma pessoa, as tarefas e o cobrado do dia) e devolvem:
// - o dia do "Meu dia": o DayStats do Habblaud (shared/daystats.ts), montado pelo mesmo acumulador do Habblaud, mais os
//   números próprios do Clipville no campo `clipville`;
// - a lista dos dias com movimento;
// - o texto da linha do tempo, no formato dos arquivos que o Habblaud grava (shared/timeline.ts), que o player do
//   Habblaud reproduz sem saber que ele foi montado agora.
// Nada é gravado: tudo é montado de novo a cada pedido. Testes em history.test.ts (rodam na montagem).
// Na montagem este arquivo vai para client/src/clipville/history.ts.
//
// Créditos: Habblaud (c) 2026 Márcio Junior, licença MIT. Paperclip (c) Paperclip AI, licença MIT. Clipville, by Staux.

import { addDays, dayKeyOf, dayRange, mergeIntervals, queryDay, RETENTION_DAYS, StatsBook, type AgentRef, type DayStats } from '../../../shared/daystats';
import { compactAccount, compactRoom, TIMELINE_VERSION, type TimelineActivity, type TimelineAgent, type TimelineDelta, type TimelineKeyframe, type TimelinePatch } from '../../../shared/timeline';
import type { AgentInfo, OfficeSnapshot } from '../../../shared/types';
import type { ClipvilleDayExtras } from '../../../shared/clipville-types';
import { tr } from '../../../shared/i18n';

// ------------------------------------------------------------------ o que entra

/** Uma rodada, do jeito que o Paperclip guarda (horários em epoch ms; tokens e valor já convertidos em número). */
export interface HRun {
  id: string;
  agentId: string;
  issueId?: string;
  /** queued, running, succeeded, failed, cancelled ou timed_out. */
  status: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  /** Entrada nova, entrada relida do cache e saída. */
  fresh: number;
  cached: number;
  out: number;
  /** Quanto a rodada custaria pela tabela da API, em dólar. */
  costUsd: number;
  /** De que é a rodada: uma tarefa, a conversa de quem abriu a página ("mine") ou a de outra pessoa ("other"). */
  issueKind?: 'task' | 'mine' | 'other';
  /** O número da tarefa do jeito que a tela mostra ("STA-27 [@STA-22]"), só nas tarefas. */
  label?: string;
}

/** O tipo do pedido: pergunta, confirmação, aprovação ou outro cartão do Paperclip. */
export type HWaitKind = 'question' | 'confirm' | 'approval' | 'other';

/** Um pedido de agente a uma pessoa, aberto de `start` até `end`. */
export interface HWait {
  id: string;
  agentId: string;
  kind: HWaitKind;
  /** O número da tarefa do pedido, quando há. */
  issueRef?: string;
  /** O pedido foi feito dentro da conversa de quem abriu a página. */
  inChat?: boolean;
  start: number;
  /** Vazio: o pedido ainda espera resposta. */
  end?: number;
  /** O motivo, com as frases da mão levantada no mapa ("responder uma pergunta na STA-3"). */
  reason: string;
}

export interface HTask {
  id: string;
  createdAt: number;
  completedAt?: number;
  /** Pedido de uma pessoa: criada por ela, ou criada por um agente a partir de uma conversa com ela (desde a 0.8.2). */
  byPerson: boolean;
  assigneeAgentId?: string;
}

/** Um agente visível no mapa, com a sala e a conta de hoje (o Paperclip não guarda as de antes). */
export interface HAgent {
  id: string;
  name: string;
  createdAt: number;
  roomId: string;
  roomName: string;
  accountId: string;
  account: { name: string; short: string; color: string };
}

export interface HistoryInput {
  /** Só os agentes visíveis: quem está escondido fica fora dos números, como fica fora do mapa. */
  agents: HAgent[];
  /** Todas as rodadas lidas, de todos os agentes (as de quem está escondido são ignoradas aqui). */
  runs: HRun[];
  /** A lista de rodadas veio cheia (o Paperclip entrega no máximo 1.000): as mais antigas ficaram de fora. */
  runsFull: boolean;
  waits: HWait[];
  tasks: HTask[];
  /** A sala geral do mapa: é onde contam as tarefas sem um responsável visível. */
  general: { roomId: string; roomName: string };
  /** O cobrado de cada agente no dia pedido, em dólar. null: o Paperclip recusou a leitura de custo. */
  billed?: ReadonlyMap<string, number> | null;
}

export type ClipvilleDayStats = DayStats & { clipville: ClipvilleDayExtras };

// ------------------------------------------------------------------ regras comuns

/** Uma rodada que ainda não terminou. */
const OPEN_RUN = new Set(['running', 'queued']);
/** Uma rodada que deu erro. */
const FAILED_RUN = new Set(['failed', 'timed_out']);
/** O intervalo entre dois quadros completos da linha do tempo: um só, no começo do dia. */
const TIMELINE_EVERY_MS = 86_400_000;
/** Quantos dias, no máximo, uma espera longa espalha pela lista de dias (contra um laço sem fim com dado estranho). */
const MAX_SPAN_DAYS = RETENTION_DAYS + 2;

/** Quando a rodada conta no dia: o começo ou, se ela nunca começou, a criação. */
const runAt = (r: HRun): number => r.startedAt ?? r.createdAt;

/** O trecho em que a rodada trabalhou: do começo ao fim, ou até agora se ela ainda roda. Sem começo, nenhum. */
function runSpan(r: HRun, now: number): [number, number] | null {
  if (r.startedAt === undefined) return null;
  // Uma rodada parada (com erro ou cancelada) sem a hora do fim não conta para sempre: fica sem tempo.
  const end = Math.min(r.finishedAt ?? (OPEN_RUN.has(r.status) ? now : r.startedAt), now);
  return end > r.startedAt ? [r.startedAt, end] : null;
}

/** O trecho em que o pedido esperou: até a resposta, ou até agora se ainda espera. */
function waitSpan(w: HWait, now: number): [number, number] | null {
  const end = Math.min(w.end ?? now, now);
  return end > w.start ? [w.start, end] : null;
}

/** Com a lista de rodadas cheia, o dia mais antigo que ficou inteiro (o da rodada mais antiga está cortado). */
function historyFrom(input: Pick<HistoryInput, 'runs' | 'runsFull'>, tz: string): string | undefined {
  if (!input.runsFull || !input.runs.length) return undefined;
  let oldest = Infinity;
  for (const r of input.runs) oldest = Math.min(oldest, runAt(r));
  return addDays(dayKeyOf(oldest, tz), 1);
}

function short(s: string, n = 46): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

// ------------------------------------------------------------------ o dia do "Meu dia"

/**
 * O dia `day` (AAAA-MM-DD no fuso `tz`) do escritório inteiro, montado pelo acumulador do Habblaud:
 * - o tempo das rodadas vira "Trabalhando", partido pelas horas (a rodada que atravessa a meia-noite divide o tempo
 *   entre os dois dias); a contagem e os tokens vão inteiros para a hora em que ela começou;
 * - cada pedido aberto vira "Esperando você", da criação até a resposta (ou até agora); dois pedidos ao mesmo tempo
 *   contam o dobro na soma, e o relógio com alguém esperando conta uma vez só;
 * - "Pedidos" são as tarefas criadas por uma pessoa no dia; "tarefas concluídas", as concluídas no dia, por qualquer um;
 * - o cobrado de cada agente entra na hora da primeira rodada dele no dia.
 */
export function buildDay(input: HistoryInput, day: string, tz: string, now: number): ClipvilleDayStats {
  const { start } = dayRange(day, tz);
  const book = new StatsBook((t) => dayKeyOf(t, tz));
  const who = new Map<string, { agent: HAgent; ref: AgentRef }>();
  for (const a of input.agents) {
    who.set(a.id, { agent: a, ref: { key: `m:${a.id}`, room: a.roomId, roomName: a.roomName, account: a.accountId, accountMeta: { ...a.account } } });
  }
  let runs = 0;
  let failed = 0;
  let fresh = 0;
  let cached = 0;
  let apiUSD = 0;
  let tasksCreated = 0;
  const accountRuns = new Map<string, number>();
  const firstRun = new Map<string, number>();

  for (const r of input.runs) {
    const w = who.get(r.agentId);
    if (!w) continue; // agente escondido, ou que não existe mais
    const at = runAt(r);
    const span = runSpan(r, now);
    if (span) book.addTime(w.ref, 'working', span[0], span[1]);
    book.addCount(w.ref, 'tokensIn', r.fresh + r.cached, at);
    book.addCount(w.ref, 'tokensOut', r.out, at);
    book.markPresent(w.ref, at);
    if (dayKeyOf(at, tz) !== day) continue;
    runs++;
    if (FAILED_RUN.has(r.status)) failed++;
    fresh += r.fresh;
    cached += r.cached;
    apiUSD += r.costUsd;
    accountRuns.set(w.ref.account, (accountRuns.get(w.ref.account) ?? 0) + 1);
    const first = firstRun.get(r.agentId);
    if (first === undefined || at < first) firstRun.set(r.agentId, at);
  }

  const spans: Array<[number, number]> = [];
  for (const wt of input.waits) {
    const w = who.get(wt.agentId);
    if (!w) continue;
    const span = waitSpan(wt, now);
    if (!span) continue;
    book.addTime(w.ref, 'waiting', span[0], span[1]);
    book.addWait({
      agentId: wt.agentId,
      agentName: w.agent.name,
      roomId: w.ref.room,
      account: w.ref.account,
      start: span[0],
      end: span[1],
      reason: wt.reason,
      ...(wt.end === undefined ? { open: true } : {}),
    });
    spans.push(span);
  }
  for (const [from, to] of mergeIntervals(spans)) book.addWaitWall(from, to);

  // Tarefa sem responsável visível conta na sala geral, sem conta (a conta vazia sai da lista, abaixo).
  const general: AgentRef = { key: 'cv:geral', room: input.general.roomId, roomName: input.general.roomName, account: '' };
  for (const t of input.tasks) {
    const ref = (t.assigneeAgentId ? who.get(t.assigneeAgentId)?.ref : undefined) ?? general;
    if (t.byPerson) book.addCount(ref, 'prompts', 1, t.createdAt);
    if (t.completedAt !== undefined) book.addCount(ref, 'tasksDone', 1, t.completedAt);
    if (dayKeyOf(t.createdAt, tz) === day) tasksCreated++;
  }

  if (input.billed) {
    for (const [agentId, usd] of input.billed) {
      const w = who.get(agentId);
      if (w && usd > 0) book.addCount(w.ref, 'costUSD', usd, firstRun.get(agentId) ?? start);
    }
  }

  const stats = queryDay(book.list(), day, tz, now, { top: 10 });
  stats.accounts = stats.accounts.filter((a) => a.id !== '');
  const extras: ClipvilleDayExtras = {
    runs,
    failed,
    fresh,
    cached,
    apiUSD: Math.round(apiUSD * 10_000) / 10_000,
    costHidden: input.billed === null,
    tasksCreated,
    accounts: Object.fromEntries([...accountRuns].map(([id, n]) => [id, { runs: n }])),
  };
  const from = historyFrom(input, tz);
  if (from) extras.historyFrom = from;
  return { ...stats, clipville: extras };
}

// ------------------------------------------------------------------ os dias

/**
 * Os dias com rodada ou espera (no fuso `tz`), do mais recente para o mais antigo, até 30 dias para trás. Com a lista
 * de rodadas cheia, o dia da rodada mais antiga está pela metade e sai, com tudo o que vem antes dele. `withToday`: hoje
 * entra mesmo sem nada (o "Meu dia" sempre tem "Hoje"; a linha do tempo, não).
 */
export function listDays(input: Pick<HistoryInput, 'agents' | 'runs' | 'runsFull' | 'waits'>, tz: string, now: number, withToday = true): string[] {
  const today = dayKeyOf(now, tz);
  const visible = new Set(input.agents.map((a) => a.id));
  const days = new Set<string>();
  const touch = (from: number, to: number): void => {
    let d = dayKeyOf(from, tz);
    const last = dayKeyOf(Math.max(from, to - 1), tz);
    for (let i = 0; i < MAX_SPAN_DAYS; i++) {
      days.add(d);
      if (d >= last) break;
      d = addDays(d, 1);
    }
  };
  for (const r of input.runs) {
    if (!visible.has(r.agentId)) continue;
    const span = runSpan(r, now);
    touch(runAt(r), span ? span[1] : runAt(r));
  }
  for (const w of input.waits) {
    if (!visible.has(w.agentId)) continue;
    const span = waitSpan(w, now);
    if (span) touch(span[0], span[1]);
  }
  if (withToday) days.add(today);
  const oldest = addDays(today, -RETENTION_DAYS);
  const from = historyFrom(input, tz);
  return [...days].filter((d) => d <= today && d >= oldest && (d === today || !from || d >= from)).sort().reverse();
}

// ------------------------------------------------------------------ a linha do tempo

/** As frases da linha de atividade, as mesmas que a ponte usa ao vivo (adapter.ts, activityOf). */
function runStartActivity(r: HRun, at: number): TimelineActivity {
  if (r.issueKind === 'mine') return { kind: 'respond', icon: '⌨️', text: short(tr('Respondendo a você')), at };
  if (r.issueKind === 'other') return { kind: 'respond', icon: '⌨️', text: short(tr('Respondendo a outra pessoa')), at };
  return { kind: 'prompt', icon: '🚀', text: short(r.label ? tr('Começou a trabalhar na {0}', [r.label]) : tr('Começou uma rodada')), at };
}

function runEndActivity(r: HRun, at: number): TimelineActivity {
  if (FAILED_RUN.has(r.status)) {
    return { kind: 'error', icon: '⚠️', text: short(r.label ? tr('A rodada deu erro na {0}', [r.label]) : tr('A rodada deu erro')), at, error: true };
  }
  return { kind: 'done', icon: '✅', text: short(r.label ? tr('Terminou a rodada na {0}', [r.label]) : tr('Terminou a rodada')), at };
}

function waitActivity(w: HWait, at: number): TimelineActivity {
  if (w.kind === 'approval') return { kind: 'ask', icon: '🗳️', text: short(tr('Pediu a sua aprovação')), at };
  if (w.inChat) return { kind: 'ask', icon: '✋', text: short(tr('Fez uma pergunta na conversa')), at };
  return { kind: 'ask', icon: '✋', text: short(w.issueRef ? tr('Perguntou algo para você na {0}', [w.issueRef]) : tr('Perguntou algo para você na tarefa')), at };
}

interface RunPart {
  run: HRun;
  s: number;
  e: number;
}

interface WaitPart {
  wait: HWait;
  s: number;
  e: number;
}

/** O estado de um agente num instante, montado do zero (as rodadas e os pedidos dele, sem memória do passo anterior). */
interface AgentState {
  status: 'working' | 'waiting' | 'idle';
  waitingFor?: string;
  activity: TimelineActivity;
  /** Desde quando o estado vale, quando é o primeiro quadro do agente (nas mudanças, vale a hora da mudança). */
  since: number;
}

function stateAt(t: number, agent: HAgent, runs: readonly RunPart[], waits: readonly WaitPart[]): AgentState {
  let run: RunPart | undefined;
  let lastRunEnd: RunPart | undefined;
  for (const r of runs) {
    if (r.s <= t && t < r.e && (!run || r.s > run.s)) run = r;
    if (r.e <= t && (!lastRunEnd || r.e > lastRunEnd.e)) lastRunEnd = r;
  }
  let wait: WaitPart | undefined;
  let lastWaitStart: WaitPart | undefined;
  let lastWaitEnd = -Infinity;
  for (const w of waits) {
    if (w.s <= t && t < w.e && (!wait || w.s < wait.s || (w.s === wait.s && w.wait.id < wait.wait.id))) wait = w;
    if (w.s <= t && (!lastWaitStart || w.s > lastWaitStart.s)) lastWaitStart = w;
    if (w.e <= t && w.e > lastWaitEnd) lastWaitEnd = w.e;
  }
  // A mesma ordem do retrato ao vivo (adapter.ts, build): rodada em andamento, depois pedido aberto, depois à toa.
  if (run) return { status: 'working', activity: runStartActivity(run.run, run.s), since: run.s };
  if (wait) {
    return { status: 'waiting', waitingFor: wait.wait.reason, activity: waitActivity(wait.wait, wait.s), since: Math.max(wait.s, lastRunEnd?.e ?? -Infinity) };
  }
  // À toa: a última coisa que aconteceu (o fim de uma rodada ou um pedido já respondido); sem nada, "Ainda não trabalhou".
  const since = Math.max(agent.createdAt, lastRunEnd?.e ?? -Infinity, lastWaitEnd);
  if (lastRunEnd && (!lastWaitStart || lastRunEnd.e >= lastWaitStart.s)) return { status: 'idle', activity: runEndActivity(lastRunEnd.run, lastRunEnd.e), since };
  if (lastWaitStart) return { status: 'idle', activity: waitActivity(lastWaitStart.wait, lastWaitStart.s), since };
  return { status: 'idle', activity: { kind: 'done', icon: '☕', text: short(tr('Ainda não trabalhou')), at: agent.createdAt }, since };
}

/** O agente completo do jeito que a linha do tempo guarda, com o boneco, a sala e a conta do mapa ao vivo. */
function timelineAgent(base: AgentInfo, agent: HAgent, st: AgentState, since: number): TimelineAgent {
  const out: TimelineAgent = {
    id: base.id,
    kind: 'main',
    roomId: base.roomId,
    name: base.name,
    look: base.look,
    role: base.role,
    account: base.account,
    status: st.status,
    statusSince: since,
    startedAt: agent.createdAt,
    activity: st.activity,
    seed: base.seed,
  };
  if (base.provider) out.provider = base.provider;
  if (st.waitingFor) out.waitingFor = st.waitingFor;
  if (base.parts && Object.keys(base.parts).length) out.parts = { ...base.parts };
  return out;
}

/** O que mudou no agente (só os campos que o estado muda). */
function agentPatch(prev: TimelineAgent, next: TimelineAgent): TimelinePatch<TimelineAgent> | null {
  const patch: TimelinePatch<TimelineAgent> = {};
  let changed = false;
  if (prev.status !== next.status) {
    patch.status = next.status;
    patch.statusSince = next.statusSince;
    changed = true;
  }
  if (prev.waitingFor !== next.waitingFor) {
    patch.waitingFor = next.waitingFor ?? null;
    changed = true;
  }
  if (JSON.stringify(prev.activity) !== JSON.stringify(next.activity)) {
    patch.activity = next.activity ?? null;
    changed = true;
  }
  return changed ? patch : null;
}

/**
 * O texto da linha do tempo do dia `day`: um registro JSON por linha, no formato do Habblaud.
 * - O primeiro registro é um quadro completo no começo do dia, com as salas e as contas do mapa ao vivo (`snap`), para
 *   os nomes, as posições e os bonecos serem os de hoje.
 * - Cada troca de estado de um agente (começou ou terminou uma rodada, abriu ou fechou um pedido) é uma mudança.
 * - Quem foi criado durante o dia entra completo numa mudança, na hora da criação; quem veio depois fica de fora.
 * - O último registro é uma mudança vazia no fim do dia (um segundo antes da meia-noite) ou agora, se for hoje.
 * Devolve '' para um dia que ainda não começou.
 */
export function buildTimeline(input: HistoryInput, day: string, tz: string, now: number, snap: Pick<OfficeSnapshot, 'rooms' | 'agents' | 'accounts'>): string {
  const { start, end } = dayRange(day, tz);
  const to = Math.min(end - 1_000, now);
  if (to < start) return '';
  const live = new Map(snap.agents.map((a) => [a.id, a]));
  const runsOf = new Map<string, RunPart[]>();
  for (const r of input.runs) {
    const span = runSpan(r, now);
    if (!span) continue;
    const list = runsOf.get(r.agentId) ?? [];
    list.push({ run: r, s: span[0], e: span[1] });
    runsOf.set(r.agentId, list);
  }
  const waitsOf = new Map<string, WaitPart[]>();
  for (const w of input.waits) {
    const span = waitSpan(w, now);
    if (!span) continue;
    const list = waitsOf.get(w.agentId) ?? [];
    list.push({ wait: w, s: span[0], e: span[1] });
    waitsOf.set(w.agentId, list);
  }

  const keyAgents: TimelineAgent[] = [];
  const changes = new Map<number, Array<[string, TimelinePatch<TimelineAgent>]>>();
  const change = (at: number, id: string, patch: TimelinePatch<TimelineAgent>): void => {
    const list = changes.get(at) ?? [];
    list.push([id, patch]);
    changes.set(at, list);
  };
  for (const agent of input.agents) {
    const base = live.get(agent.id);
    if (!base || agent.createdAt > to) continue;
    const runs = runsOf.get(agent.id) ?? [];
    const waits = waitsOf.get(agent.id) ?? [];
    const t0 = Math.max(start, agent.createdAt);
    const first = stateAt(t0, agent, runs, waits);
    let prev = timelineAgent(base, agent, first, agent.createdAt > start ? t0 : first.since);
    if (agent.createdAt > start) change(t0, agent.id, prev);
    else keyAgents.push(prev);
    // Só o que acontece antes do último registro: a rodada e o pedido ainda abertos "terminam" agora, e isso não é uma
    // mudança de verdade.
    const times = new Set<number>();
    for (const p of [...runs, ...waits]) {
      if (p.s > t0 && p.s < to) times.add(p.s);
      if (p.e > t0 && p.e < to) times.add(p.e);
    }
    for (const t of [...times].sort((a, b) => a - b)) {
      const st = stateAt(t, agent, runs, waits);
      const next = timelineAgent(base, agent, st, st.status === prev.status ? prev.statusSince : t);
      const patch = agentPatch(prev, next);
      if (patch) change(t, agent.id, patch);
      prev = next;
    }
  }

  const key: TimelineKeyframe = {
    t: 'k',
    at: start,
    v: TIMELINE_VERSION,
    every: TIMELINE_EVERY_MS,
    rooms: snap.rooms.map((r) => compactRoom(r)),
    agents: keyAgents,
    accounts: snap.accounts.map((a) => compactAccount(a)),
  };
  const lines = [JSON.stringify(key)];
  for (const at of [...changes.keys()].sort((a, b) => a - b)) {
    const d: TimelineDelta = { t: 'd', at, agents: changes.get(at) };
    lines.push(JSON.stringify(d));
  }
  const last: TimelineDelta = { t: 'd', at: to };
  lines.push(JSON.stringify(last));
  return `${lines.join('\n')}\n`;
}
