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

function meterWindow(v: unknown): UsageReadingWindow | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { utilization, resetsAt } = v as { utilization?: unknown; resetsAt?: unknown };
  if (typeof utilization !== 'number' || !Number.isFinite(utilization)) return undefined;
  const out: UsageReadingWindow = { utilization: Math.min(100, Math.max(0, utilization)) };
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt;
  return out;
}
