#!/usr/bin/env node
// Clipville 0.9.1: o medidor de uso. Programa sem IA, fora do Paperclip, que mede o uso de uma assinatura do Claude e
// grava só os números, para o cartão de uso do Clipville mostrar o uso de agora sem esperar a rodada de um agente.
//
// Como mede: faz ao Claude Code a menor pergunta possível (o Haiku responde "ok", sem ferramentas e sem histórico) e lê
// o aviso de uso que a Anthropic manda junto com a resposta (o `rate_limit_event` do stream-json): quanto da janela de 5
// horas e da semana a conta inteira já usou, e quando cada uma renova. É o mesmo aviso que os agentes gravam no
// registro da rodada, e o número bate com o painel de uso do Claude Code.
//
// O que grava: um arquivo por conta, `<pasta>/<código da conexão>.json`, legível por todos (só números e horas):
//   {"v":1,"companyId":"...","connectionId":"...","measuredAt":<ms>,
//    "fiveHour":{"utilization":<0 a 100>,"resetsAt":<ms>},"sevenDay":{"utilization":<0 a 100>,"resetsAt":<ms>}}
// O processo de fundo do Clipville (plugin/worker.src.js) lê a pasta, confere o formato (habblaud/meter-format.js) e
// manda os números de cada empresa só para quem é dela. A gravação é atômica (arquivo novo e troca de nome).
//
// A chave: um token de longa duração da assinatura (`claude setup-token`, só de inferência), num arquivo legível só
// pelo usuário que roda o medidor. Ela vai para o Claude Code pelo ambiente (CLAUDE_CODE_OAUTH_TOKEN), nunca pela linha
// de comando, e não aparece em mensagem nenhuma.
//
// Configuração, pelo ambiente:
//   CLIPVILLE_METER_TOKEN_FILE  o arquivo da chave (obrigatório)
//   CLIPVILLE_COMPANY_ID        o código da empresa no Paperclip (obrigatório)
//   CLIPVILLE_CONNECTION_ID     o código da conexão de IA do Paperclip que usa essa assinatura (obrigatório)
//   CLIPVILLE_USAGE_DIR         a pasta onde gravar (padrão /var/lib/clipville-usage)
//   CLAUDE_BIN                  o Claude Code (padrão "claude", pelo PATH)
// Mede uma vez e sai; o timer do systemd (meter/clipville-meter.timer) chama de 5 em 5 minutos. Saída 0: gravou; 1:
// configuração ou chave faltando; 2: a medição não trouxe o aviso (o arquivo anterior fica e envelhece no Clipville).

import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_USAGE_DIR = "/var/lib/clipville-usage";
/** Os códigos do Paperclip são UUID; aqui só se exige um nome de arquivo seguro. */
const ID = /^[A-Za-z0-9-]{1,64}$/;
const TIMEOUT_MS = 90_000;
/** A pergunta: o Haiku, sem ferramentas, sem histórico e com um prompt de sistema de três palavras. */
export const CLAUDE_ARGS = Object.freeze([
  "-p", "ok",
  "--model", "haiku",
  "--output-format", "stream-json", "--verbose",
  "--tools", "",
  "--system-prompt", "Responda apenas: ok",
  "--max-turns", "1",
  "--no-session-persistence",
  "--strict-mcp-config",
]);

/** O último aviso de uso da saída do Claude Code (stream-json), com pelo menos uma das janelas, ou null. */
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
    const fiveHour = windowOf(w.five_hour);
    const sevenDay = windowOf(w.seven_day);
    if (!fiveHour && !sevenDay) continue;
    found = { ...(fiveHour ? { fiveHour } : {}), ...(sevenDay ? { sevenDay } : {}) };
  }
  return found;
}

/** Uma janela do aviso: a Anthropic manda o uso de 0 a 1 e a renovação em segundos; o arquivo guarda de 0 a 100 e ms. */
function windowOf(v) {
  if (!v || typeof v !== "object") return undefined;
  const { utilization, resetsAt } = v;
  if (typeof utilization !== "number" || !Number.isFinite(utilization)) return undefined;
  // Duas casas: 0.17 vezes 100 dá 17.000000000000004 no ponto flutuante.
  const out = { utilization: Math.round(Math.min(1, Math.max(0, utilization)) * 10_000) / 100 };
  if (typeof resetsAt === "number" && Number.isFinite(resetsAt) && resetsAt > 0) out.resetsAt = resetsAt * 1000;
  return out;
}

/** O conteúdo do arquivo de uma conta. */
export function meterFile(reading, companyId, connectionId, measuredAt) {
  return {
    v: 1,
    companyId,
    connectionId,
    measuredAt,
    ...(reading.fiveHour ? { fiveHour: reading.fiveHour } : {}),
    ...(reading.sevenDay ? { sevenDay: reading.sevenDay } : {}),
  };
}

/** A configuração tirada do ambiente, com a lista do que falta ou não vale. */
export function meterConfig(env) {
  const problems = [];
  const tokenFile = env.CLIPVILLE_METER_TOKEN_FILE || "";
  const companyId = env.CLIPVILLE_COMPANY_ID || "";
  const connectionId = env.CLIPVILLE_CONNECTION_ID || "";
  if (!tokenFile) problems.push("CLIPVILLE_METER_TOKEN_FILE");
  if (!ID.test(companyId)) problems.push("CLIPVILLE_COMPANY_ID");
  if (!ID.test(connectionId)) problems.push("CLIPVILLE_CONNECTION_ID");
  return { tokenFile, companyId, connectionId, dir: env.CLIPVILLE_USAGE_DIR || DEFAULT_USAGE_DIR, claude: env.CLAUDE_BIN || "claude", problems };
}

const pct = (w) => (w ? `${w.utilization}%` : "sem número");

function runClaude(bin, env) {
  return new Promise((resolve) => {
    execFile(bin, [...CLAUDE_ARGS], { env, timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) =>
      resolve({ err, stdout: String(stdout ?? "") }),
    );
  });
}

async function main() {
  const c = meterConfig(process.env);
  if (c.problems.length) {
    console.error(`medidor: configuração faltando ou inválida: ${c.problems.join(", ")}.`);
    return 1;
  }
  let token = "";
  try {
    token = (await readFile(c.tokenFile, "utf8")).trim();
  } catch {
    token = "";
  }
  if (!token) {
    console.error("medidor: não consegui ler a chave (o arquivo não existe, está vazio ou não é deste usuário).");
    return 1;
  }
  // Só o necessário para o Claude Code, com a chave pelo ambiente. Sem atualização automática e sem tráfego que não
  // seja a pergunta.
  const env = {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: process.env.HOME || "/tmp",
    LANG: "C.UTF-8",
    CLAUDE_CODE_OAUTH_TOKEN: token,
    DISABLE_AUTOUPDATER: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  };
  token = "";
  const started = Date.now();
  const { err, stdout } = await runClaude(c.claude, env);
  const reading = readingFromStream(stdout);
  if (!reading) {
    // A chave venceu ou foi revogada, a Anthropic está fora do ar, ou o Claude Code mudou o aviso. O arquivo anterior
    // fica como está: no Clipville, o número envelhece e o cartão fica acinzentado.
    const why = err ? `o Claude Code saiu com ${err.killed ? "tempo esgotado" : `o código ${err.code ?? "?"}`}` : "sem erro do Claude Code";
    console.error(`medidor: a medição não trouxe o aviso de uso (${why}).`);
    return 2;
  }
  const file = meterFile(reading, c.companyId, c.connectionId, Date.now());
  await mkdir(c.dir, { recursive: true });
  const path = join(c.dir, `${c.connectionId}.json`);
  const tmp = `${path}.${process.pid}.novo`;
  await writeFile(tmp, `${JSON.stringify(file)}\n`, { mode: 0o644 });
  await rename(tmp, path);
  console.log(`medidor: 5 h ${pct(file.fiveHour)}, semana ${pct(file.sevenDay)} (${Date.now() - started} ms).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`medidor: erro inesperado: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(2);
    },
  );
}
