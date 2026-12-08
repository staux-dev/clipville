// Clipville 0.9.1: o arquivo do medidor de uso (meter/meter.mjs), conferido pelo processo de fundo
// (plugin/worker.src.js) antes de os números irem para a tela. O medidor grava um arquivo por conta; aqui só se aceita
// o formato exato, com números dentro dos limites, e o resto fica de fora. Puro: sem Node nem rede (testado em
// meter/meter.test.mjs). Desde a 0.10.0, também as regras puras do medidor dentro da extensão (fim do arquivo).

/** Os códigos do Paperclip são UUID; aqui só se exige um texto curto e seguro. */
const ID = /^[A-Za-z0-9-]{1,64}$/;

/** Quantos arquivos da pasta são lidos, e o tamanho máximo de cada um (um arquivo de verdade tem uns 250 bytes). */
export const METER_LIMITS = Object.freeze({ files: 20, bytes: 4096 });

/**
 * Uma leitura do medidor, conferida: { companyId, connectionId, measuredAt, fiveHour?, sevenDay? }, ou null se o
 * arquivo estiver fora do formato. `utilization` de 0 a 100; horas em ms.
 */
export function cleanMeterReading(v) {
  if (!v || typeof v !== "object" || Array.isArray(v) || v.v !== 1) return null;
  const { companyId, connectionId, measuredAt } = v;
  if (typeof companyId !== "string" || !ID.test(companyId)) return null;
  if (typeof connectionId !== "string" || !ID.test(connectionId)) return null;
  if (typeof measuredAt !== "number" || !Number.isFinite(measuredAt) || measuredAt <= 0) return null;
  const fiveHour = cleanWindow(v.fiveHour);
  const sevenDay = cleanWindow(v.sevenDay);
  if (!fiveHour && !sevenDay) return null;
  return { companyId, connectionId, measuredAt, ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}) };
}

function cleanWindow(w) {
  if (!w || typeof w !== "object" || Array.isArray(w)) return undefined;
  const { utilization, resetsAt } = w;
  if (typeof utilization !== "number" || !Number.isFinite(utilization) || utilization < 0 || utilization > 100) return undefined;
  const out = { utilization };
  if (typeof resetsAt === "number" && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt;
  return out;
}

// ------------------------------------------------------------------ o medidor dentro da extensão (0.10.0)
// Desde a 0.10.0 o próprio processo de fundo da extensão mede (plugin/worker.src.js), sem programa nem passo no
// servidor: a chave da assinatura fica no cofre do Paperclip, ligada à configuração da extensão, e a pergunta é a mesma
// do medidor de fora (meter/meter.mjs), que continua valendo para quem já o instalou.

/** O formato de um código de segredo do Paperclip (UUID), o mesmo que o Paperclip confere ao guardar a configuração. */
const SECRET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** O programa do Claude Code: o nome "claude" (procurado no PATH do Paperclip) ou um caminho absoluto simples. */
const CLAUDE_COMMAND = /^(?:claude|\/[A-Za-z0-9._/+-]{1,200})$/;

/** Quantas contas a extensão mede por empresa. */
export const METER_MAX_ACCOUNTS = 10;

/**
 * A pergunta ao Claude Code: o Haiku, sem ferramentas, sem histórico e com um prompt de sistema de três palavras (igual
 * à do meter/meter.mjs). O que interessa é o aviso de uso que a Anthropic manda junto com a resposta.
 */
export const METER_CLAUDE_ARGS = Object.freeze([
  "-p", "ok",
  "--model", "haiku",
  "--output-format", "stream-json", "--verbose",
  "--tools", "",
  "--system-prompt", "Responda apenas: ok",
  "--max-turns", "1",
  "--no-session-persistence",
  "--strict-mcp-config",
]);

/**
 * O último aviso de uso da saída do Claude Code (stream-json), com pelo menos uma das janelas, ou null. A Anthropic
 * manda o uso de 0 a 1 e a renovação em segundos; aqui sai de 0 a 100 e em ms (o formato do arquivo do medidor).
 */
export function readingFromStream(text) {
  let found = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes("rate_limit_event")) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (!ev || ev.type !== "rate_limit_event") continue;
    const w = ev.rate_limit_info?.unifiedWindows;
    if (!w || typeof w !== "object") continue;
    const fiveHour = streamWindow(w.five_hour);
    const sevenDay = streamWindow(w.seven_day);
    if (!fiveHour && !sevenDay) continue;
    found = { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}) };
  }
  return found;
}

function streamWindow(v) {
  if (!v || typeof v !== "object") return undefined;
  const { utilization, resetsAt } = v;
  if (typeof utilization !== "number" || !Number.isFinite(utilization)) return undefined;
  // Duas casas: 0.17 vezes 100 dá 17.000000000000004 no ponto flutuante.
  const out = { utilization: Math.round(Math.min(1, Math.max(0, utilization)) * 10_000) / 100 };
  if (typeof resetsAt === "number" && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt * 1000;
  return out;
}

/**
 * Por que a medição não trouxe o aviso: "no_claude" (o programa não existe), "timeout", "key_refused" (a Anthropic
 * recusou a chave: vencida, revogada ou colada errada) ou "no_reading" (qualquer outro motivo).
 */
export function meterFailure(err, stdout) {
  if (err && err.code === "ENOENT") return "no_claude";
  if (err && err.killed) return "timeout";
  const out = String(stdout ?? "");
  if (out.includes('"authentication_failed"') || out.includes('"error_status":401') || out.includes('"error_status":403')) return "key_refused";
  return "no_reading";
}

/**
 * A configuração do medidor guardada no Paperclip para uma empresa (o `configJson` da extensão), conferida:
 * { meters: [{ connectionId, token, configPath }], claude }. `token` é a referência ao segredo do cofre
 * ({ type: "secret_ref", secretId, version? }), nunca o valor; `configPath` é onde ela está na configuração (o
 * Paperclip liga o segredo à extensão por esse caminho). Entrada fora do formato fica de fora; conta repetida vale a
 * primeira.
 */
export function cleanMeterConfig(v) {
  const out = { meters: [], claude: "claude" };
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  if (typeof v.claudeCommand === "string" && CLAUDE_COMMAND.test(v.claudeCommand) && !v.claudeCommand.includes("..")) out.claude = v.claudeCommand;
  const list = Array.isArray(v.usageMeters) ? v.usageMeters : [];
  const seen = new Set();
  list.forEach((m, i) => {
    if (out.meters.length >= METER_MAX_ACCOUNTS || !m || typeof m !== "object" || Array.isArray(m)) return;
    const { connectionId, token } = m;
    if (typeof connectionId !== "string" || !ID.test(connectionId) || seen.has(connectionId)) return;
    if (!token || typeof token !== "object" || token.type !== "secret_ref" || typeof token.secretId !== "string" || !SECRET_ID.test(token.secretId)) return;
    const version = token.version;
    if (version !== undefined && version !== "latest" && !(Number.isInteger(version) && version > 0)) return;
    seen.add(connectionId);
    out.meters.push({
      connectionId,
      token: { type: "secret_ref", secretId: token.secretId, ...(version !== undefined ? { version } : {}) },
      configPath: `usageMeters.${i}.token`,
    });
  });
  return out;
}
