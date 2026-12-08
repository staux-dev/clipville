// Clipville (0.9.0): o uso do plano tirado do registro de uma rodada do Paperclip.
//
// Toda rodada de um agente no Claude Code recebe da Anthropic o uso da conta naquele momento e o escreve no registro da
// rodada (o aviso `rate_limit_event` do stream-json). O Paperclip guarda o registro como NDJSON, uma linha por pedaço da
// saída: {"ts":"...","attemptId":"...","stream":"stdout","chunk":"<texto>","seq":6}. Um pedaço pode cortar uma linha do
// stream-json no meio, então os pedaços de stdout são juntados na ordem antes de separar as linhas.
//
// Só o aviso de uso sai daqui: o resto do registro (a conversa do agente) é descartado na hora, sem ser guardado nem
// mostrado. Funções puras, testadas em usage-log.test.ts.

export interface UsageReadingWindow {
  /** Percentual usado, de 0 a 100 (a Anthropic manda de 0 a 1). */
  utilization: number;
  /** Quando a janela renova (epoch ms; a Anthropic manda em segundos). */
  resetsAt?: number;
}

export interface UsageReading {
  fiveHour?: UsageReadingWindow;
  sevenDay?: UsageReadingWindow;
  /** A hora do pedaço do registro em que o aviso apareceu (epoch ms): a hora da medição, não a da leitura. */
  fetchedAt: number;
}

interface Piece {
  attempt: number;
  seq: number;
  order: number;
  ts: number;
  text: string;
}

/**
 * O último aviso de uso de um trecho do registro (o `content` que o Paperclip devolve), ou null se não houver. Linhas
 * do NDJSON cortadas nas pontas do trecho lido são puladas. Cada trecho é lido sozinho: o começo e o fim de um registro
 * grande não se juntam, porque há um buraco entre eles.
 */
export function lastUsage(content: string): UsageReading | null {
  const attempts = new Map<string, number>();
  const pieces: Piece[] = [];
  let order = 0;
  for (const line of content.split('\n')) {
    if (!line.trim()) continue;
    let rec: { stream?: unknown; chunk?: unknown; seq?: unknown; ts?: unknown; attemptId?: unknown };
    try {
      rec = JSON.parse(line) as typeof rec;
    } catch {
      continue;
    }
    if (!rec || rec.stream !== 'stdout' || typeof rec.chunk !== 'string') continue;
    // Uma rodada repetida (outra tentativa) recomeça a contagem: cada tentativa fica junta, na ordem em que aparece.
    const key = typeof rec.attemptId === 'string' ? rec.attemptId : '';
    if (!attempts.has(key)) attempts.set(key, attempts.size);
    pieces.push({
      attempt: attempts.get(key)!,
      seq: typeof rec.seq === 'number' && Number.isFinite(rec.seq) ? rec.seq : Number.MAX_SAFE_INTEGER,
      order: order++,
      ts: typeof rec.ts === 'string' ? Date.parse(rec.ts) : Number.NaN,
      text: rec.chunk,
    });
  }
  pieces.sort((a, b) => a.attempt - b.attempt || a.seq - b.seq || a.order - b.order);
  let found: UsageReading | null = null;
  let attempt = -1;
  let buffer = '';
  let ts = Number.NaN;
  const flush = (line: string): void => {
    const reading = usageEvent(line, ts);
    if (reading) found = reading;
  };
  for (const p of pieces) {
    if (p.attempt !== attempt) {
      // Linha sem fim de uma tentativa anterior: ela termina ali.
      if (buffer) flush(buffer);
      buffer = '';
      attempt = p.attempt;
    }
    buffer += p.text;
    ts = p.ts;
    let nl = buffer.indexOf('\n');
    while (nl >= 0) {
      flush(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      nl = buffer.indexOf('\n');
    }
  }
  if (buffer) flush(buffer);
  return found;
}

/** Uma linha do stream-json: o aviso de uso com pelo menos uma das janelas, ou null. */
export function usageEvent(line: string, ts: number): UsageReading | null {
  if (!line.includes('rate_limit_event') || !Number.isFinite(ts)) return null;
  let ev: { type?: unknown; rate_limit_info?: { unifiedWindows?: unknown } | null } | null;
  try {
    ev = JSON.parse(line) as typeof ev;
  } catch {
    return null;
  }
  if (!ev || ev.type !== 'rate_limit_event') return null;
  const w = ev.rate_limit_info?.unifiedWindows as { five_hour?: unknown; seven_day?: unknown } | null | undefined;
  if (!w || typeof w !== 'object') return null;
  const fiveHour = windowOf(w.five_hour);
  const sevenDay = windowOf(w.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}), fetchedAt: ts };
}

function windowOf(v: unknown): UsageReadingWindow | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { utilization, resetsAt } = v as { utilization?: unknown; resetsAt?: unknown };
  if (typeof utilization !== 'number' || !Number.isFinite(utilization)) return undefined;
  // Duas casas: 0.17 vezes 100 dá 17.000000000000004 no ponto flutuante.
  const pct = Math.round(Math.min(1, Math.max(0, utilization)) * 10_000) / 100;
  const out: UsageReadingWindow = { utilization: pct };
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt * 1000;
  return out;
}

/**
 * Clipville 0.9.1: as leituras do medidor de uso (meter/meter.mjs) que o processo de fundo manda junto com a presença,
 * pelo id da conta no retrato ("cv:<conexão>"), ou null se a resposta não as trouxer (processo de fundo de antes da
 * 0.9.1). O processo de fundo já conferiu o formato; aqui ele é conferido de novo, porque vem de fora da tela. No medidor,
 * `utilization` já vem de 0 a 100 e as horas em ms.
 */
export function meterReadings(v: unknown): Map<string, UsageReading> | null {
  if (!Array.isArray(v)) return null;
  const out = new Map<string, UsageReading>();
  for (const raw of v.slice(0, 20)) {
    const m = (raw ?? {}) as { connectionId?: unknown; measuredAt?: unknown; fiveHour?: unknown; sevenDay?: unknown };
    if (typeof m.connectionId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(m.connectionId)) continue;
    if (typeof m.measuredAt !== 'number' || !Number.isFinite(m.measuredAt) || m.measuredAt <= 0) continue;
    const fiveHour = meterWindow(m.fiveHour);
    const sevenDay = meterWindow(m.sevenDay);
    if (!fiveHour && !sevenDay) continue;
    out.set(`cv:${m.connectionId}`, { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}), fetchedAt: m.measuredAt });
  }
  return out;
}

/** 0.10.0: como está o medidor dentro da extensão para uma conta, como o processo de fundo manda junto com a presença. */
export interface MeterStatus {
  /** "waiting": ligado, sem medição ainda; "ok": a última medição deu certo; "error": a última tentativa falhou. */
  state: 'waiting' | 'ok' | 'error';
  /** Por que falhou: key_unavailable, key_refused, no_claude, timeout ou no_reading. */
  code?: string;
  /** Quando falhou (epoch ms). */
  at?: number;
  /** A última medição que deu certo (epoch ms). */
  measuredAt?: number;
}

const METER_STATES = new Set(['waiting', 'ok', 'error']);
const METER_CODES = new Set(['key_unavailable', 'key_refused', 'no_claude', 'timeout', 'no_reading']);
const okTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Clipville 0.10.0: o estado do medidor de cada conta ligada, pelo código da conexão, ou null se a resposta não o
 * trouxer (processo de fundo de antes da 0.10.0). Conferido de novo aqui, porque vem de fora da tela.
 */
export function meterStatuses(v: unknown): Map<string, MeterStatus> | null {
  if (!Array.isArray(v)) return null;
  const out = new Map<string, MeterStatus>();
  for (const raw of v.slice(0, 20)) {
    const m = (raw ?? {}) as { connectionId?: unknown; state?: unknown; code?: unknown; at?: unknown; measuredAt?: unknown };
    if (typeof m.connectionId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(m.connectionId)) continue;
    if (typeof m.state !== 'string' || !METER_STATES.has(m.state)) continue;
    const s: MeterStatus = { state: m.state as MeterStatus['state'] };
    if (s.state === 'error') s.code = typeof m.code === 'string' && METER_CODES.has(m.code) ? m.code : 'no_reading';
    if (okTime(m.at)) s.at = m.at;
    if (okTime(m.measuredAt)) s.measuredAt = m.measuredAt;
    out.set(m.connectionId, s);
  }
  return out;
}

/**
 * Clipville 0.10.0: o uso de uma conta do Codex tirado da resposta do leitor de uso do Paperclip
 * (GET /api/companies/<empresa>/ai-connections/<conexão>/usage), ou null se ela não trouxer as janelas. O Paperclip
 * pergunta à OpenAI sem gastar cota e devolve `limits`; a janela principal do Codex é a de 5 horas e a secundária, a da
 * semana (pela duração, quando ela vem). `usedPercent` já vem de 0 a 100, e as horas em texto ISO.
 */
export function codexReading(v: unknown, now: number): UsageReading | null {
  if (!v || typeof v !== 'object') return null;
  const body = v as { status?: unknown; checkedAt?: unknown; limits?: unknown };
  if (body.status !== 'ok' || !Array.isArray(body.limits)) return null;
  let fiveHour: UsageReadingWindow | undefined;
  let sevenDay: UsageReadingWindow | undefined;
  for (const raw of body.limits.slice(0, 40)) {
    const l = (raw ?? {}) as { id?: unknown; scope?: unknown; windowDurationSeconds?: unknown; usedPercent?: unknown; resetsAt?: unknown };
    if (typeof l.id !== 'string' || !l.id.startsWith('codex.') || (l.scope !== null && l.scope !== undefined)) continue;
    if (typeof l.usedPercent !== 'number' || !Number.isFinite(l.usedPercent)) continue;
    const secs = typeof l.windowDurationSeconds === 'number' && Number.isFinite(l.windowDurationSeconds) ? l.windowDurationSeconds : null;
    const kind = secs !== null ? (secs <= 6 * 3600 ? 'five' : secs >= 6 * 86_400 ? 'week' : null) : l.id.endsWith('.primary_window') ? 'five' : l.id.endsWith('.secondary_window') ? 'week' : null;
    if (!kind) continue;
    const w: UsageReadingWindow = { utilization: Math.min(100, Math.max(0, l.usedPercent)) };
    const reset = typeof l.resetsAt === 'string' ? Date.parse(l.resetsAt) : Number.NaN;
    if (Number.isFinite(reset) && reset > 0) w.resetsAt = reset;
    if (kind === 'five' && !fiveHour) fiveHour = w;
    if (kind === 'week' && !sevenDay) sevenDay = w;
  }
  if (!fiveHour && !sevenDay) return null;
  const checked = typeof body.checkedAt === 'string' ? Date.parse(body.checkedAt) : Number.NaN;
  return { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}), fetchedAt: Number.isFinite(checked) && checked > 0 ? checked : now };
}

function meterWindow(v: unknown): UsageReadingWindow | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { utilization, resetsAt } = v as { utilization?: unknown; resetsAt?: unknown };
  if (typeof utilization !== 'number' || !Number.isFinite(utilization)) return undefined;
  const out: UsageReadingWindow = { utilization: Math.min(100, Math.max(0, utilization)) };
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt;
  return out;
}
