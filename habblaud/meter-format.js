// Clipville 0.9.1: o arquivo do medidor de uso (meter/meter.mjs), conferido pelo processo de fundo
// (plugin/worker.src.js) antes de os números irem para a tela. O medidor grava um arquivo por conta; aqui só se aceita
// o formato exato, com números dentro dos limites, e o resto fica de fora. Puro: sem Node nem rede (testado em
// meter-format.test.mjs).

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
