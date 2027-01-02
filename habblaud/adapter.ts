// Clipville: a tela do Habblaud alimentada pelo Paperclip.
//
// Este módulo roda antes de todo o resto (é o primeiro import de client/src/main.ts). Ele troca window.fetch e
// window.EventSource, mas só para os endereços /api/* que a tela do Habblaud chama: esses pedidos nunca saem para a
// rede. As respostas são montadas aqui, com os dados do Paperclip lidos com o login de quem abriu a página (mesma
// origem) e por GET. Desde a versão 0.3.0 (etapa 2) a pessoa também responde por aqui o que os agentes pedem: a
// pergunta, a confirmação e o pedido de aprovação (clipvilleDecide, no fim deste arquivo). Essas respostas saem do
// navegador com o login da própria pessoa, pelos mesmos endereços que a tela do Paperclip usa; nenhuma chave fica
// guardada aqui. A etapa 3 usa a mesma sessão para conversar, comentar e criar tarefas.
// Desde a 0.6.0 (etapa 5) a configuração do escritório (salas, quem fica em cada uma, nomes das contas) vem do
// Paperclip, guardada pelo processo de fundo da extensão, e é gravada por quem pode configurar (seção "configuração do
// escritório", abaixo).
// Desde a 0.7.1, todo texto de tela daqui passa por tr() na hora do uso (inglês em locale-en.ts), e nunca ao carregar
// o arquivo: ele carrega antes do dicionário do idioma (client/src/main.ts).
// Desde a 0.7.0 (etapa 4) o boneco de cada agente também: o editor do Habblaud grava por PUT e DELETE em
// /api/agents/:id/character, que esta ponte atende (seção "bonecos", abaixo).
// Desde a 0.8.0 (etapa 6) o "Meu dia" e a linha do tempo pedem /api/stats e /api/timeline, e as respostas saem do
// histórico do Paperclip, só lido e montado na hora (seção "histórico", abaixo, e history.ts). Durante a reprodução da
// linha do tempo nada escreve no Paperclip.
// Desde a 0.9.0, o cartão de uso do plano de cada conta de assinatura do Claude (tirado do registro da rodada mais
// recente, seção "uso do plano") e quem está com o Clipville aberto (o aviso de presença ao processo de fundo, seção
// "quem está no Clipville").
// Desde a 0.13.0, a central de mensagens (inbox.ts): cada resposta não lida vai para a tela com o que diz de que pedido
// ela é e como ele está, e dá para marcar como lida sem abrir (seção "central de mensagens", perto do fim).
// Qualquer outro endereço (as imagens, o manifest das artes) segue para o fetch de verdade.
//
// Créditos: Habblaud (c) 2026 Márcio Junior, licença MIT. Paperclip (c) Paperclip AI, licença MIT. Clipville, by Staux.

import type {
  AccessInfo,
  AccountInfo,
  Activity,
  ActivityKind,
  AgentDetail,
  AgentInfo,
  AgentStatus,
  FeedItem,
  Notice,
  OfficeSnapshot,
  PermissionRequestInfo,
  Provider,
  RoomInfo,
  TaskItem,
} from '../../../shared/types';
import type { ClipvilleAgentExtra, ClipvilleCard, ClipvilleQuestion, ClipvilleRequest, ClipvilleTaskReply, ClipvilleTokens } from '../../../shared/clipville-types';
import { hash32 } from '../../../shared/hash';
import { addDays, canonicalTimeZone, dayKeyOf, dayRange, isValidTimeZone, parseDayKey, RETENTION_DAYS, systemTimeZone } from '../../../shared/daystats';
import { buildDay, buildTimeline, listDays, type HAgent, type HistoryInput, type HRun, type HTask, type HWait } from './history';
import { tr } from '../../../shared/i18n';
import { CHAT_LIMIT, CHAT_TEXT_MAX, FILE_BYTES_MAX, FILES_MAX, fileType, pcTime, taskTitle, withFileLinks, type ChatMessage, type OutgoingFile } from './chat-model';
import { cleanConfig, cleanText, DEFAULT_CONFIG, DEFAULT_FALLBACK, LIMITS, sameName, type OfficeConfig } from './office-format.js';
import { FORM_LIMITS, siteHosts, type OfficeForm } from './form-format.js';
import { CHARACTER_LIMITS, cleanAgentKey, cleanCharacter, readCharacters, type StoredCharacter } from './character-format.js';
import { codexReading, lastUsage, meterReadings, meterStatuses, type MeterStatus, type UsageReading } from './usage-log';
import { brandOf, engineOf, type Brand } from './engines';
import { formatClock, formatDateTime } from '../ui/format';

// ------------------------------------------------------------------ parâmetros

const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ endereço curto na barra do navegador
// A tela mora num arquivo de endereço comprido (/_plugins/<id>/ui/office/index.html?company=...). Na barra do navegador
// fica o endereço curto da porta de entrada, /<prefixo>/clipville (04/12/2026): é o que se guarda nos
// favoritos e se manda para alguém, e recarregar por ele passa pela porta de entrada e volta para cá. Antes da troca,
// um <base> prende os endereços relativos da tela (imagens, sons, clipville.default.json) à pasta de verdade; sem ele, depois
// da troca eles seriam procurados em /<prefixo>/.
(function shortAddress(): void {
  const p = params.get('prefix');
  if (!p || !location.pathname.startsWith('/_plugins/')) return;
  try {
    const b = document.createElement('base');
    b.href = new URL('.', location.href).href;
    document.head.prepend(b);
    // Só saem do endereço a empresa e o prefixo, que já foram lidos; o resto (um agente a abrir, por exemplo) continua.
    const rest = new URLSearchParams(params);
    rest.delete('company');
    rest.delete('prefix');
    const query = rest.toString();
    history.replaceState(history.state, '', `/${encodeURIComponent(p)}/clipville${query ? `?${query}` : ''}${location.hash}`);
  } catch {
    // Sem a troca a tela funciona igual, só com o endereço comprido na barra.
  }
})();

const START = Date.now();
/** De quanto em quanto tempo lê o Paperclip com a página na frente (e escondida). */
const POLL_MS = 5_000;
const POLL_HIDDEN_MS = 30_000;
/** Leitura completa (tarefas, cartões, aprovações) mesmo sem atividade nova. */
const FULL_EVERY_MS = 60_000;
/** Números que só mudam quando uma rodada acaba (tokens, valores, contas): relidos quando uma rodada começa ou termina e, fora isso, de 5 em 5 minutos. */
const STATS_EVERY_MS = 5 * 60_000;
/** Depois de uma rodada acabar, lê os números mais uma vez (o custo é anotado alguns segundos depois). */
const STATS_AGAIN_MS = 30_000;
/** O Paperclip entrega no máximo 1000 rodadas por pedido. */
const RUNS_MAX = 1000;
const FEED_FIRST = 40;
const RECENT_MAX = 30;
const VERSION = 'Clipville 0.13.2';
/** Tamanho máximo de uma resposta escrita e de uma nota (o Paperclip aceita mais; aqui é contra colar algo por engano). */
const ANSWER_MAX = 20_000;
const NOTE_MAX = 4_000;
/** Página de um pedido de aprovação: o mesmo limite do Seraph. */
const PAGE_MAX = 5_000_000;

const realFetch: typeof fetch = window.fetch.bind(window);

// ------------------------------------------------------------------ o que o Paperclip devolve (só o que usamos)

interface PcCompany {
  id: string;
  name: string;
  issuePrefix?: string;
  createdAt?: string;
}

interface PcAgent {
  id: string;
  name: string;
  role: string;
  title: string | null;
  status: string;
  reportsTo: string | null;
  adapterType: string;
  /** `provider` e `acpxAgent`: o motor de quem roda no "paperclip_runner" (engines.ts). */
  adapterConfig?: { model?: string; provider?: string; acpxAgent?: string } | null;
  /**
   * A conta de IA do agente. `mode` "responsible_user" (desde a 0.12.0 na tela): sem conexão fixa, cada rodada usa a conta
   * padrão da pessoa responsável por ela (quem pediu a tarefa).
   */
  runtimeConfig?: { aiConnection?: { mode?: string; method?: string; provider?: string; connectionId?: string } | null } | null;
  /** O nome do agente do jeito que o Paperclip usa nos endereços (ex.: "merov-ngio"). */
  urlKey?: string | null;
  errorReason?: string | null;
  pausedAt?: string | null;
  lastHeartbeatAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PcRun {
  id: string;
  status: string;
  agentId: string;
  issueId: string | null;
  startedAt: string | null;
  createdAt: string;
  finishedAt?: string | null;
  /** Quanto a rodada custaria pela tabela da API, em dólar (o Paperclip guarda como texto). */
  costUsd?: string | number | null;
  /** Entrada nova, entrada relida do cache e saída (também como texto), para o "Meu dia". */
  inputTokens?: string | number | null;
  cachedInputTokens?: string | number | null;
  outputTokens?: string | number | null;
  error?: string | null;
  /** O tamanho do registro da rodada, em bytes (só depois que ela termina; 0.9.0, para ler o fim do registro). */
  logBytes?: string | number | null;
  /** 0.12.0: a pessoa responsável pela rodada (quem pediu a tarefa); com ela se sabe a conta do agente "de quem pede". */
  responsibleUserId?: string | null;
  /** Só na leitura de uma rodada: a conta de IA que ela usou (`aiConnection`, gravada pelo Paperclip na partida). */
  contextSnapshot?: { aiConnection?: { connectionId?: unknown; accountName?: unknown; provider?: unknown; method?: unknown } | null } | null;
}

interface PcIssue {
  id: string;
  identifier: string;
  title: string;
  status: string;
  assigneeAgentId: string | null;
  updatedAt: string;
  conversationAgentId?: string | null;
  conversationUserId?: string | null;
  companyId?: string;
  /** O pedido, em Markdown (só na leitura de uma tarefa). */
  description?: string | null;
  createdAt?: string;
  createdByUserId?: string | null;
  createdByAgentId?: string | null;
  /** De onde a tarefa veio: a conversa em que a pessoa pediu, ou a tarefa em que o agente trabalhava. */
  originIssueId?: string | null;
  /** A tarefa-mãe, quando esta é uma etapa (tarefa filha) de outro pedido. */
  parentId?: string | null;
  /** Quando foi concluída ou cancelada (para o "Meu dia"). */
  completedAt?: string | null;
  cancelledAt?: string | null;
  /** Só na lista "não lidas por mim" (0.8.3): quando a pessoa criou, comentou ou leu a tarefa pela última vez. */
  myLastTouchAt?: string | null;
  /** O comentário mais recente de outra pessoa ou de um agente. */
  lastExternalCommentAt?: string | null;
  /**
   * 0.12.0: a pessoa responsável pela tarefa (quem pediu). O Paperclip passa a mesma pessoa às etapas que os agentes
   * criam. É por ela que o "precisa de você" se separa por pessoa.
   */
  responsibleUserId?: string | null;
}

interface PcChat extends PcIssue {
  conversationAgentId: string;
  conversationUserId: string;
  conversationBoundaryCommentId?: string | null;
  unreadMessageCount?: number;
  lastExternalCommentAt?: string | null;
}

interface PcComment {
  id: string;
  body: string;
  createdAt: string;
  authorUserId?: string;
  authorAgentId?: string;
  authorType?: string;
  origin?: string;
  /** "system_notice": aviso do próprio Paperclip, que não conta como mensagem por ler. */
  presentation?: { kind?: string } | null;
  conversationSessionGeneration?: number | null;
  deletedAt?: string | null;
  metadata?: { chatMessage?: { sourceTaskIdentifier?: string } };
}

interface PcInteraction {
  id: string;
  issueId: string;
  kind: string;
  status: string;
  title: string | null;
  createdByAgentId: string | null;
  createdAt: string;
  /** Se o Paperclip acorda o agente quando a pessoa responde (wake_assignee, wake_assignee_on_accept ou none). */
  continuationPolicy?: string | null;
  /** O pedido em si: as perguntas, o texto da confirmação (o formato muda com o tipo). */
  payload?: Record<string, unknown> | null;
  /** Quando a pessoa respondeu (ou o cartão foi descartado), para o "Meu dia". */
  resolvedAt?: string | null;
  dismissedAt?: string | null;
  updatedAt?: string | null;
}

interface PcApproval {
  id: string;
  type: string;
  status: string;
  requestedByAgentId: string | null;
  /** Título, resumo, riscos, recomendação e, nos pedidos de publicar, a pasta, o nome e o anexo. */
  payload?: Record<string, unknown> | null;
  createdAt: string;
  /** Quando a pessoa decidiu, para o "Meu dia". */
  decidedAt?: string | null;
  updatedAt?: string | null;
}

interface PcActivity {
  id: string;
  actorType: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  agentId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

/** Uma conexão de IA da empresa: de quem é e se é assinatura ou chave de API. */
interface PcConnection {
  id: string;
  name: string;
  ownerName?: string | null;
  method?: string | null;
  provider?: string | null;
}

/** Totais de tokens e de cobrança de um agente num período. */
interface PcCost {
  agentId: string;
  inputTokens?: number | string | null;
  cachedInputTokens?: number | string | null;
  outputTokens?: number | string | null;
  costCents?: number | string | null;
}

/** Um trecho do registro de uma rodada (0.9.0): NDJSON, um pedaço da saída por linha (usage-log.ts). */
interface PcRunLog {
  content?: string;
  /** Onde começa o próximo trecho, quando o registro continua depois deste. */
  nextOffset?: number;
}

/** Uma pessoa da empresa, na lista que qualquer membro ativo pode ler (user-directory; 0.9.0). */
interface PcDirectoryUser {
  principalId: string;
  status: string;
  membershipRole?: string | null;
  user?: { id?: string; name?: string | null } | null;
}

/**
 * A configuração do escritório (o formato está em office-format.js):
 * - rooms: as salas, na ordem do prédio, cada uma com `id` fixo (renomear não muda) e os agentes (pelo código no
 *   Paperclip; num arquivo escrito à mão, também pelo nome). Quem não está em nenhuma vai para a sala geral;
 * - fallbackRoom: o nome da sala geral;
 * - hide e hideProcessAgents: quem não aparece (pelo código ou pelo nome) e os programas sem IA, como o Seraph;
 * - titles: o cargo mostrado no lugar do que está no Paperclip; looks: 'f' ou 'm' (muda o visual sorteado);
 * - accounts: o nome de cada conta de IA na tela. `match` é o código (ou o nome) da conexão no Paperclip. Sem isto a
 *   tela monta o nome sozinha, com o que o Paperclip informa ("Assinatura Claude de Fulano");
 * - publish: o pedido de aprovação que publica uma página (`action` é o valor do campo `acao` no pedido, e `url` o
 *   endereço em que a página vai ficar, com {pasta} e {nome}). Sem isto, nenhum pedido conta como "publicar";
 * - orders: quem recebe tarefa nova pela janela; createAgent: se o botão "Novo agente" aparece;
 * - people: o nome de cada pessoa no Clipville (0.9.0), pelo código dela no Paperclip. Sem nome dado, vale o primeiro
 *   nome da conta do Paperclip.
 */
type ClipvilleConfig = OfficeConfig;

/** O login da pessoa venceu (o da portaria ou o do Paperclip): só recarregar a página resolve. */
class LoginExpired extends Error {}

/**
 * 0.12.0: o Paperclip não respondeu dentro do limite. Antes não havia limite: em 10/12/2026 uma resposta que nunca chegou
 * deixou o "Aprovar" apertado e o mapa parado até recarregar a página (as leituras andam uma de cada vez, e a seguinte
 * esperava para sempre a que travou).
 */
class Slow extends Error {}

/** Quanto tempo uma leitura, uma escrita e o envio de um arquivo esperam o Paperclip, contando a resposta inteira. */
const READ_TIMEOUT_MS = 25_000;
const WRITE_TIMEOUT_MS = 45_000;
const UPLOAD_TIMEOUT_MS = 5 * 60_000;

/** Roda um pedido ao Paperclip com limite de tempo (até o fim da leitura da resposta); estourado, vira `Slow`. */
async function timed<T>(path: string, ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await run(ctl.signal);
  } catch (err) {
    if (ctl.signal.aborted) throw new Slow(`o Paperclip não respondeu em ${Math.round(ms / 1000)} s (${path.split('?')[0]})`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function pc<T>(path: string): Promise<T> {
  // redirect "manual": login vencido na portaria responde com um redirecionamento para outro endereço, e é assim que
  // dá para separar esse caso de uma queda de conexão.
  return timed(path, READ_TIMEOUT_MS, async (signal) => {
    const res = await realFetch(path, { method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'manual', headers: { Accept: 'application/json' }, signal });
    if (res.type === 'opaqueredirect' || res.status === 401) throw new LoginExpired('login vencido');
    if (!res.ok) throw new WriteError(res.status, `Paperclip respondeu ${res.status} em ${path.split('?')[0]}`);
    return (await res.json()) as T;
  });
}

/** Leitura que pode faltar (sem permissão, endpoint ausente): devolve null. Login vencido continua subindo. */
function soft<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((err: unknown) => {
    if (err instanceof LoginExpired) throw err;
    return null;
  });
}

// ------------------------------------------------------------------ configuração do escritório (etapa 5)
// O padrão neutro do produto vem do pacote (clipville.default.json). A configuração da empresa fica guardada no
// Paperclip pelo processo de fundo da extensão (plugin/worker.src.js) e vale por cima do padrão. A leitura e a
// gravação passam pela ponte da extensão (POST /api/plugins/<id>/data/config e /actions/<ação>), com o login de quem
// abriu a página; a leitura se repete a cada 30 segundos. Quem decide se a gravação passa é o processo de fundo: aqui
// só se esconde o que a pessoa não pode usar.

/**
 * O id da extensão, tirado do endereço de verdade da tela (/_plugins/<id>/ui/office/). O endereço da barra do
 * navegador é trocado pelo curto ao abrir (acima), então vale o do <base>, nunca o `location`.
 */
const PLUGIN_ID = ((): string => {
  try {
    return decodeURIComponent(/^\/_plugins\/([^/]+)\/ui\//.exec(new URL(document.baseURI).pathname)?.[1] ?? '');
  } catch {
    return '';
  }
})();
/** Releitura da configuração com a página aberta, e nova tentativa depois de uma leitura que falhou. */
const CONFIG_EVERY_MS = 30_000;
const CONFIG_RETRY_MS = 10_000;
/** A sala geral tem um id que nenhuma sala criada pode ter (o `id` das salas só aceita letras, números e hífens). */
const GENERAL_ID = 'clipville:_geral';

/** A resposta do processo de fundo: a configuração guardada (null = nada guardado) e a versão dela. */
interface StoredConfig {
  rev: number;
  updatedAt?: string | null;
  config: OfficeConfig | null;
  hasPrevious?: boolean;
  /** Os bonecos (etapa 4), que vêm na mesma leitura: a versão deles e o mapa pelo código do agente. */
  characters?: { rev?: unknown; items?: unknown } | null;
}

let defaults: OfficeConfig = { ...DEFAULT_CONFIG };
let defaultsLoaded: Promise<void> | null = null;
/** A configuração guardada no Paperclip (null: nada guardado, vale o padrão). */
let stored: OfficeConfig | null = null;
/** A que vale na tela: o padrão com a guardada por cima. */
let config: ClipvilleConfig = { ...DEFAULT_CONFIG };
let configRev = 0;
let configAt = '';
let configHasPrevious = false;
/** 'loading' até a primeira leitura; 'ok' depois de uma leitura boa; 'failed' quando a primeira não veio (vale o padrão). */
let configState: 'loading' | 'ok' | 'failed' = 'loading';
let configCheckedAt = 0;
let configRetryAt = 0;
/** Ler de novo na próxima volta, sem esperar os 30 segundos (depois de um conflito, por exemplo). */
let configForce = false;
/** A ordem das salas que o mapa recebeu. Quando ela muda, o Habblaud só põe as salas no lugar novo recarregando. */
let shownRooms: string | null = null;
/** Quem abriu a página pode mudar o escritório (dono ou administrador da empresa, conferido pelo processo de fundo). */
let canEdit = false;
let editRole: string | null = null;
let editChecked: Promise<void> | null = null;
let editRetryAt = 0;

function loadDefaults(): Promise<void> {
  return (defaultsLoaded ??= realFetch('./clipville.default.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((c: unknown) => {
      const clean = c ? cleanConfig(c) : null;
      if (clean?.ok) defaults = clean.config;
    })
    .catch(() => undefined));
}

/** A ponte da extensão: uma leitura (data) ou uma ação (actions) do processo de fundo, com o login de quem usa. */
async function pluginCall<T>(kind: 'data' | 'actions', key: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!PLUGIN_ID || !companyId) throw new WriteError(404, '');
  const res = await pcPost(`/api/plugins/${encodeURIComponent(PLUGIN_ID)}/${kind}/${encodeURIComponent(key)}`, { companyId, params });
  const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
  return (body?.data ?? null) as T;
}

const roomOrder = (): string => (config.rooms ?? []).map((r) => r.id).join('/');
const configKey = (rev: number, at: string | null | undefined): string => `${rev}|${at ?? ''}`;

/**
 * Passa a valer a configuração lida ou gravada. `by`: quem mudou ('self' = esta página acabou de gravar; 'other' =
 * outra pessoa, percebido na releitura; 'load' = a leitura voltou depois de falhar na abertura).
 */
function applyConfig(v: StoredConfig, by: 'self' | 'other' | 'load'): void {
  const clean = v.config ? cleanConfig(v.config) : null;
  stored = clean?.ok ? clean.config : null;
  config = { ...defaults, ...(stored ?? {}) };
  configRev = Number.isInteger(v.rev) ? v.rev : 0;
  configAt = typeof v.updatedAt === 'string' ? v.updatedAt : '';
  configHasPrevious = !!v.hasPrevious;
  configState = 'ok';
  if (shownRooms !== null) {
    // O escritório já está na tela. Agente que troca de sala, nome de sala e conta mudam ao vivo; sala criada, apagada
    // ou fora de ordem, não: o Habblaud não muda o lugar das salas com a tela aberta, e é preciso recarregar
    // (`reload`). Quem decide entre recarregar e só avisar é a tela (ui.ts), que sabe se há texto digitado numa janela.
    window.dispatchEvent(new CustomEvent('clipville:reorganize', { detail: { by, reload: roomOrder() !== shownRooms } }));
  }
  window.dispatchEvent(new Event('clipville:config'));
}

/** Lê a configuração da empresa (no máximo a cada 30 s). Na primeira vez tenta três vezes antes de ficar com o padrão. */
async function refreshConfig(): Promise<void> {
  const now = Date.now();
  if (!configForce) {
    if (configState === 'ok' && now - configCheckedAt < CONFIG_EVERY_MS) return;
    if (configState === 'failed' && now < configRetryAt) return;
  }
  configForce = false;
  await loadDefaults();
  const tries = configState === 'loading' ? 3 : 1;
  for (let i = 0; i < tries; i++) {
    try {
      const v = await pluginCall<StoredConfig | null>('data', 'config');
      if (!v || typeof v !== 'object' || !Number.isInteger(v.rev)) throw new WriteError(502, '');
      configCheckedAt = Date.now();
      // Boneco mudado por outra pessoa: o mapa troca na próxima volta, sem recarregar e sem aviso de reorganização.
      applyCharacters(v.characters, false);
      if (configState !== 'ok' || configKey(v.rev, v.updatedAt) !== configKey(configRev, configAt) || !!v.hasPrevious !== configHasPrevious) {
        // Só a versão "tem anterior" mudou (a anterior foi gravada e o resto é igual): nada a reorganizar.
        const same = configState === 'ok' && configKey(v.rev, v.updatedAt) === configKey(configRev, configAt);
        if (same) {
          configHasPrevious = !!v.hasPrevious;
          window.dispatchEvent(new Event('clipville:config'));
        } else applyConfig(v, configState === 'failed' ? 'load' : 'other');
      }
      return;
    } catch (err) {
      if (err instanceof LoginExpired) throw err;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  // Sem resposta (a extensão reiniciando, por exemplo): fica a última configuração boa; sem nenhuma, o padrão.
  configRetryAt = Date.now() + CONFIG_RETRY_MS;
  if (configState === 'loading') {
    configState = 'failed';
    config = { ...defaults };
    hub.notify({ level: 'warn', text: `⚠️ ${tr('Não consegui ler a configuração do escritório')}. ${tr('O escritório aparece com a configuração padrão até a leitura voltar.')}` });
  }
}

/** Confere uma vez (e de novo quando a janela de configuração abre) se quem usa pode mudar o escritório. */
function checkEdit(force = false): Promise<void> {
  if (editChecked && !force) return editChecked;
  if (!force && Date.now() < editRetryAt) return Promise.resolve();
  const run = pluginCall<{ canEdit?: boolean; role?: string | null } | null>('actions', 'can-edit')
    .then((r) => {
      canEdit = r?.canEdit === true;
      editRole = typeof r?.role === 'string' ? r.role : null;
    })
    .catch(() => {
      // Sem resposta, nada de botão de mudar: tenta de novo daqui a pouco.
      canEdit = false;
      editChecked = null;
      editRetryAt = Date.now() + CONFIG_RETRY_MS;
    })
    .finally(() => window.dispatchEvent(new Event('clipville:config')));
  editChecked = run;
  return run;
}

// ------------------------------------------------------------------ bonecos (etapa 4)
// O boneco de cada agente fica guardado no Paperclip pelo processo de fundo, numa gaveta própria ao lado da
// configuração, e chega junto com ela na leitura de 30 em 30 segundos. Quem grava é o
// editor do Habblaud (PUT e DELETE em /api/agents/:id/character, atendidos em `route`, abaixo) e o Importar da janela
// "Configurar escritório" (clipvilleCharactersReplace).

/** Os bonecos guardados, pelo código do agente: só os que passaram na conferência (character-format.js). */
let characters: Record<string, StoredCharacter> = {};
let charactersRev = 0;

/**
 * Passa a valer o mapa de bonecos lido (`own` false) ou o que esta página acabou de gravar (`own` true). A versão só
 * sobe no processo de fundo, então uma leitura com versão igual ou menor é velha: pode ter saído antes de uma
 * gravação desta página, e não desfaz o boneco que acabou de mudar.
 */
function applyCharacters(v: unknown, own: boolean): void {
  const c = (v && typeof v === 'object' ? v : {}) as { rev?: unknown; items?: unknown };
  const rev = typeof c.rev === 'number' && Number.isInteger(c.rev) ? c.rev : 0;
  if (!own && rev <= charactersRev) return;
  characters = readCharacters(c.items);
  charactersRev = rev;
  window.dispatchEvent(new Event('clipville:config'));
}

/** O boneco guardado do agente (o código como chave própria do mapa, nunca algo herdado). */
function characterOf(agentId: string): StoredCharacter | undefined {
  return Object.prototype.hasOwnProperty.call(characters, agentId) ? characters[agentId] : undefined;
}

// ------------------------------------------------------------------ estado lido do Paperclip

let companyId = params.get('company') ?? '';
let company: PcCompany | null = null;
let agents: PcAgent[] = [];
let runs: PcRun[] = [];
let openIssues: PcIssue[] = [];
const issueInfo = new Map<string, { identifier: string; title: string; agentId?: string | null; kind?: 'task' | 'mine' | 'other'; parentId?: string | null }>();
let myChats = new Map<string, PcChat>();
let chatOff = false;
let openChatAgent = '';
/**
 * As tarefas que quem abriu a página pediu e que têm resposta que ela ainda não leu (0.8.3; ver `isTaskReply`). Vêm da
 * lista "não lidas por mim" do Paperclip (`unreadForUserId=me`, a mesma da caixa de entrada dele), na leitura completa.
 */
let unreadTasks: PcIssue[] = [];
/** A tarefa que a janela de conversa mostra agora: ela não acende o contador nem o aviso, e a janela a marca como lida. */
let openTaskId = '';
/** A resposta de cada tarefa que já deu aviso (o id da tarefa e a hora do comentário), para não avisar duas vezes. */
const taskSeen = new Map<string, string>();
/** Respostas que a janela já marcou ou tentou marcar como lidas (tarefa e hora da resposta): uma tentativa para cada uma. */
const taskReadTried = new Set<string>();
/** A hora da última mensagem que a janela mostrou de cada tarefa (ver `markShown`). */
const taskShown = new Map<string, string>();
/** Quando começou a última leitura completa que trouxe as duas listas do "por ler" (a das tarefas e a das conversas). */
let unreadAt = 0;
/**
 * O que esta tela marcou como lido ou, no "Desfazer" da central de mensagens, devolveu a não lido (0.13.0), pelo id da
 * tarefa ou da conversa no Paperclip. A leitura que está no ar pode ter saído antes da marca e trazer a lista do jeito de
 * antes: vale a marca até o retrato sair de uma leitura completa que começou depois de o Paperclip confirmar (`doneAt`).
 */
interface ReadMark {
  read: boolean;
  /** Lida até a resposta desta hora (ms): uma resposta mais nova aparece como sempre. */
  at: number;
  doneAt?: number;
  /** Devolvida a não lida: a tarefa, ou quantas mensagens da conversa estavam por ler, para voltar à lista na hora. */
  issue?: PcIssue;
  count?: number;
}
const readMarks = new Map<string, ReadMark>();
/** Conversas que o "Desfazer" devolveu à lista: voltar para ela não é resposta nova, e não dá aviso. */
const quietChats = new Set<string>();

/** Esta tela já marcou como lida a resposta desta hora. */
function markedRead(id: string, replyAt: string | null | undefined): boolean {
  const mark = readMarks.get(id);
  return !!mark?.read && pcTime(replyAt) <= mark.at;
}

/** O Paperclip não guardou a marca: ela sai, a menos que outra já tenha entrado no lugar dela. */
function dropMark(id: string, mark: ReadMark): void {
  if (readMarks.get(id) === mark) readMarks.delete(id);
}

/** Devolve à lista, na memória, uma resposta que o "Desfazer" tirou das lidas. */
function restoreUnread(id: string, mark: ReadMark): void {
  const { issue, count } = mark;
  if (issue && !unreadTasks.some((i) => i.id === id)) unreadTasks = [...unreadTasks, issue];
  if (!count) return;
  for (const chat of myChats.values()) if (chat.id === id && !chat.unreadMessageCount) chat.unreadMessageCount = count;
}

/** Antes de montar o retrato: caem as marcas que a última leitura completa já traz, e as outras continuam valendo. */
function settleReadMarks(): void {
  for (const [id, mark] of readMarks) {
    if (mark.doneAt !== undefined && mark.doneAt <= unreadAt) readMarks.delete(id);
    else if (!mark.read) restoreUnread(id, mark);
  }
}
/** Tarefas já buscadas uma a uma (não busca de novo se falhou). */
const issueTried = new Set<string>();
const needIssue = (id: string | null | undefined): boolean => {
  if (!id || issueTried.has(id)) return false;
  const info = issueInfo.get(id);
  return !info?.kind;
};
let interactions: PcInteraction[] = [];
let approvals: PcApproval[] = [];
/** Atividade da empresa, da mais antiga para a mais recente. */
let activity: PcActivity[] = [];
/** Atividade de cada agente que não aparece na janela acima (trabalhou há mais tempo), da mais antiga para a mais recente. */
const agentActs = new Map<string, PcActivity[]>();
let lastActivityId = '';
let lastLiveKey = '';
let lastFullAt = 0;
let statsAt = 0;
let statsAgainAt = 0;
let connections: PcConnection[] = [];
let tokens = new Map<string, ClipvilleTokens[]>();
let billed = new Map<string, number>();
/** Por agente: valor das rodadas pela tabela da API e a rodada mais recente. */
let runStats = new Map<string, { apiValue: number; last?: PcRun }>();
let chatRuns = new Map<string, PcRun>();
let runsPartial = false;
/** As rodadas lidas pelo refreshStats (as últimas 1.000), para o "Meu dia" e a linha do tempo. null = nunca lidas. */
let runList: PcRun[] | null = null;
/** A linha do tempo está reproduzindo outro momento: nada escreve no Paperclip (ui.ts avisa pelo setReplay). */
let replaying = false;
/**
 * Os cartões de cada tarefa e de cada conversa de quem abriu a página, todos (os já respondidos também), para o "Meu
 * dia" e a linha do tempo. Os das tarefas abertas e das conversas vêm da leitura completa (refresh); os das tarefas
 * fechadas são lidos quando o "Meu dia" pede um dia e valem até a página fechar.
 */
const histCards = new Map<string, { at: number; list: PcInteraction[]; issue: PcIssue; chat: boolean }>();
let loadedOnce = false;
let lastError = '';
let loginExpired = false;
/** Quem abriu a página (o id da pessoa no Paperclip), para a atividade dizer "Você". */
let me = '';
let myEmail = '';
/** O nome da conta de quem abriu a página no Paperclip (0.9.0: o rosto dela na fileira de quem está no Clipville). */
let myName = '';
/** Quem pediu cada cartão e cada aprovação: as linhas de resposta do registro vêm em nome da pessoa que clicou. */
const interactionOwner = new Map<string, string>();
const approvalOwner = new Map<string, string>();
/** As tarefas ligadas a cada pedido de aprovação pendente (o número "STA-3" no cartão). */
const approvalIssues = new Map<string, PcIssue[]>();
/** Uma resposta acabou de sair: a próxima leitura é completa, para o cartão sumir na hora. */
let forceFull = false;

const base = (): string => `/api/companies/${encodeURIComponent(companyId)}`;
const prefix = (): string => params.get('prefix') || company?.issuePrefix || '';
/** Endereço de uma página do Paperclip dentro da empresa (ex.: "issues", "chats/bilbo"). */
const pcPage = (path: string): string => (prefix() ? `/${encodeURIComponent(prefix())}/${path}` : '/');

function rememberIssue(i: PcIssue): void {
  const kind = i.conversationAgentId ? (me && i.conversationUserId === me ? 'mine' : 'other') : 'task';
  const parentId = i.parentId !== undefined ? i.parentId : issueInfo.get(i.id)?.parentId;
  issueInfo.set(i.id, { identifier: i.identifier, title: kind === 'task' ? i.title : '', agentId: i.assigneeAgentId, kind, parentId });
}

async function ensureCompany(): Promise<void> {
  if (!companyId) {
    const list = await pc<PcCompany[]>('/api/companies');
    if (!Array.isArray(list) || !list.length) throw new Error('nenhuma empresa no Paperclip');
    companyId = list[0].id;
  }
  if (!company) company = await pc<PcCompany>(base());
  const session = await pc<{ user?: { id?: string; email?: string; name?: string | null } | null } | null>('/api/auth/get-session');
  const user = session?.user;
  if (me && !user?.id) throw new LoginExpired('login vencido');
  if (me && user?.id !== me) {
    // Se outra pessoa entrou no Paperclip em outra aba, descarte o histórico da sessão anterior.
    location.reload();
    throw new LoginExpired('pessoa da sessão mudou');
  }
  me = user?.id ?? '';
  myEmail = user?.email?.toLowerCase() ?? '';
  myName = typeof user?.name === 'string' ? user.name : '';
  // Quem está no Clipville (0.9.0): o aviso começa quando a empresa e a pessoa são conhecidas.
  startPresence();
}

/** O registro de atividade diz o número e o título de tarefas já fechadas (que não vêm na lista de abertas). */
function harvestIssues(acts: readonly PcActivity[]): void {
  for (const a of acts) {
    harvestOwner(a);
    if (a.entityType !== 'issue') continue;
    const d = (a.details ?? {}) as Record<string, unknown>;
    const identifier = typeof d.identifier === 'string' ? d.identifier : '';
    // O título da tarefa só está em "criou a tarefa" (title) e em "comentou" (issueTitle); nos documentos, `title` é do documento.
    const raw = a.action === 'issue.created' ? d.title : d.issueTitle;
    const title = typeof raw === 'string' ? raw : '';
    if (!identifier && !title) continue;
    const cur = issueInfo.get(a.entityId);
    if (cur?.kind === 'mine' || cur?.kind === 'other') continue;
    issueInfo.set(a.entityId, { ...cur, identifier: cur?.identifier || identifier, title: cur?.title || title });
  }
}

/** Quem pediu o cartão ou a aprovação de que a linha fala (para a resposta da pessoa ir para a linha do agente). */
function harvestOwner(a: PcActivity): void {
  if (a.actorType !== 'agent') return;
  if (a.action === 'approval.created' && a.entityType === 'approval') approvalOwner.set(a.entityId, a.actorId);
  const id = (a.details as Record<string, unknown> | null)?.interactionId;
  if (a.action === 'issue.thread_interaction_created' && typeof id === 'string') interactionOwner.set(id, a.actorId);
}

/** A tarefa de que uma linha do registro fala: a própria (entidade "issue") ou a da rodada (details.issueId). */
function issueIdOf(a: PcActivity): string {
  if (a.entityType === 'issue') return a.entityId;
  const id = (a.details as Record<string, unknown> | null)?.issueId;
  return typeof id === 'string' ? id : '';
}

const byTime = (a: PcActivity, b: PcActivity): number => Date.parse(a.createdAt) - Date.parse(b.createdAt);

/**
 * Resposta nova numa tarefa que a própria pessoa pediu (0.8.3, 07/12/2026): a tarefa criada por ela (pelo
 * "Tarefa nova" ou pela tela do Paperclip), com um agente responsável e um comentário de outra pessoa ou de um agente
 * depois da última vez que ela criou, comentou ou leu. Ficam de fora:
 * - a tarefa que nasceu de uma conversa (o `originIssueId` aponta para algo que não é a tarefa-mãe): o aviso dela já
 *   chega na conversa;
 * - a tarefa que só está na lista por ter um cartão esperando a pessoa: ela já levanta a mão do agente.
 */
function isTaskReply(i: PcIssue): boolean {
  if (!me || i.conversationAgentId || i.createdByUserId !== me || i.createdByAgentId || !i.assigneeAgentId) return false;
  if (i.originIssueId && i.originIssueId !== i.parentId) return false;
  if (i.companyId && i.companyId !== companyId) return false;
  const reply = Date.parse(i.lastExternalCommentAt ?? '');
  const touched = Date.parse(i.myLastTouchAt ?? '') || 0;
  return Number.isFinite(reply) && reply > touched;
}

async function refresh(): Promise<void> {
  await ensureCompany();
  await refreshConfig();
  void checkEdit();
  const [ag, live, act] = await Promise.all([
    pc<PcAgent[]>(`${base()}/agents`),
    pc<PcRun[]>(`${base()}/live-runs`),
    pc<PcActivity[]>(`${base()}/activity?limit=80`),
  ]);
  agents = Array.isArray(ag) ? ag : [];
  runs = Array.isArray(live) ? live : [];
  const acts = (Array.isArray(act) ? act : []).slice().sort(byTime);
  const newest = acts.length ? acts[acts.length - 1].id : '';
  harvestIssues(acts);
  const now = Date.now();
  // Uma rodada começou ou terminou: tarefas, cartões e números podem ter mudado.
  const liveKey = runs
    .map((r) => `${r.id}:${r.status}`)
    .sort()
    .join(',');
  const liveChanged = liveKey !== lastLiveKey;
  const full = forceFull || !loadedOnce || newest !== lastActivityId || liveChanged || now - lastFullAt > FULL_EVERY_MS;
  activity = acts;
  if (full) {
    forceFull = false;
    const [issues, appr, chats, unread] = await Promise.all([
      pc<PcIssue[]>(`${base()}/issues?status=backlog,todo,in_progress,in_review,blocked`),
      pc<PcApproval[]>(`${base()}/approvals?status=pending`),
      pc<PcChat[]>(`${base()}/chats`).then((list) => {
        chatOff = false;
        return list;
      }).catch((err: unknown) => {
        if (err instanceof LoginExpired) throw err;
        if (err instanceof WriteError && err.status === 404) chatOff = true;
        return null;
      }),
      // Se a lista falhar, valem as tarefas da leitura anterior (o contador não pisca).
      soft(pc<PcIssue[]>(`${base()}/issues?unreadForUserId=me`)),
    ]);
    openIssues = Array.isArray(issues) ? issues.filter((i) => !i.conversationAgentId) : [];
    for (const i of openIssues) rememberIssue(i);
    if (Array.isArray(unread)) {
      unreadTasks = unread.filter(isTaskReply);
      for (const i of unreadTasks) {
        rememberIssue(i);
        void markShown(i);
      }
    }
    if (chatOff) myChats.clear();
    if (Array.isArray(chats)) {
      myChats = new Map(chats.filter((i) => me && i.conversationUserId === me).map((i) => [i.conversationAgentId, i]));
      for (const i of myChats.values()) rememberIssue(i);
    }
    // Se uma das duas listas não veio, valem as de antes, e as marcas de leitura desta tela também.
    if (Array.isArray(unread) && (chatOff || Array.isArray(chats))) unreadAt = now;
    approvals = (Array.isArray(appr) ? appr : []).filter((a) => a.status === 'pending');
    for (const a of approvals) if (a.requestedByAgentId) approvalOwner.set(a.id, a.requestedByAgentId);
    // Cartões (perguntas e pedidos de confirmação) só existem dentro das tarefas abertas. A lista traz também os já
    // respondidos: servem para saber de quem é cada um.
    const read = [...openIssues, ...myChats.values()];
    const lists = await Promise.all(read.map((i) => soft(pc<PcInteraction[]>(`/api/issues/${encodeURIComponent(i.id)}/interactions`))));
    // O "Meu dia" e a linha do tempo reaproveitam estas listas, sem ler de novo.
    read.forEach((i, k) => {
      const l = lists[k];
      if (Array.isArray(l)) histCards.set(i.id, { at: now, list: l, issue: i, chat: !!i.conversationAgentId });
    });
    const all = lists.flatMap((l) => (Array.isArray(l) ? l : []));
    for (const x of all) if (x?.id && x.createdByAgentId) interactionOwner.set(x.id, x.createdByAgentId);
    interactions = all.filter((x) => x && x.status === 'pending');
    // A tarefa ligada a cada aprovação nova (uma leitura por aprovação; o número dela aparece no cartão).
    await Promise.all(
      approvals
        .filter((a) => !approvalIssues.has(a.id))
        .map(async (a) => {
          const l = await soft(pc<PcIssue[]>(`/api/approvals/${encodeURIComponent(a.id)}/issues`));
          const linked = Array.isArray(l) ? l : [];
          approvalIssues.set(a.id, linked);
          for (const i of linked) {
            if (i.identifier && !issueInfo.has(i.id)) issueInfo.set(i.id, { identifier: i.identifier, title: i.title });
          }
        }),
    );
    await trackRequests(now);
    lastFullAt = now;
  }
  if (!loadedOnce || liveChanged || now - statsAt > STATS_EVERY_MS || (statsAgainAt && now > statsAgainAt)) {
    await refreshStats(now);
    statsAgainAt = liveChanged && loadedOnce ? now + STATS_AGAIN_MS : 0;
  }
  // Tarefas citadas (em rodada, no registro) que a tela ainda não sabe nomear: busca uma vez cada, antes de montar a
  // tela, para "Começou a trabalhar" sair com o número da tarefa.
  const wanted = new Set<string>();
  for (const r of runs) if (needIssue(r.issueId)) wanted.add(r.issueId!);
  for (const a of activity) if (needIssue(issueIdOf(a))) wanted.add(issueIdOf(a));
  for (const list of agentActs.values()) for (const a of list) if (needIssue(issueIdOf(a))) wanted.add(issueIdOf(a));
  const fetchIssues = (ids: Iterable<string>): Promise<unknown> => Promise.all(
    [...ids].slice(0, 20).map(async (id) => {
      issueTried.add(id);
      const i = await soft(pc<PcIssue>(`/api/issues/${encodeURIComponent(id)}`));
      if (i?.id) rememberIssue(i);
    }),
  );
  await fetchIssues(wanted);
  // A tarefa-mãe de cada etapa, para a etapa aparecer como "STA-27 [@STA-22]" já na primeira tela.
  const parents = new Set<string>();
  for (const info of issueInfo.values()) if (info.parentId && needIssue(info.parentId)) parents.add(info.parentId);
  await fetchIssues(parents);
  lastActivityId = newest;
  lastLiveKey = liveKey;
  loadedOnce = true;
  lastError = '';
  loginExpired = false;
}

/** Tokens por período, valor das rodadas, a última rodada, as contas de IA e a última atividade de quem está parado há tempo. */
async function refreshStats(now: number): Promise<void> {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const week = new Date(day.getTime() - 6 * 86_400_000);
  const costs = (query: string): Promise<PcCost[] | null> => soft(pc<PcCost[]>(`${base()}/costs/by-agent?${query}`));
  const [cToday, cWeek, cAll, allRuns, conns, dir] = await Promise.all([
    costs(`from=${encodeURIComponent(day.toISOString())}`),
    costs(`from=${encodeURIComponent(week.toISOString())}`),
    costs('period=all'),
    soft(pc<PcRun[]>(`${base()}/heartbeat-runs?limit=${RUNS_MAX}&summary=true`)),
    soft(pc<{ connections?: PcConnection[] }>(`${base()}/ai-connections`)),
    soft(pc<{ users?: PcDirectoryUser[] }>(`${base()}/user-directory`)),
  ]);
  if (dir && Array.isArray(dir.users)) applyDirectory(dir.users);
  if (cToday || cWeek || cAll) {
    const tok = new Map<string, ClipvilleTokens[]>();
    const bill = new Map<string, number>();
    const periods: Array<[ClipvilleTokens['key'], PcCost[] | null]> = [
      ['today', cToday],
      ['week', cWeek],
      ['all', cAll],
    ];
    for (const a of agents) {
      tok.set(
        a.id,
        periods.map(([key, list]) => {
          const row = Array.isArray(list) ? list.find((c) => c.agentId === a.id) : undefined;
          return { key, fresh: num(row?.inputTokens), cached: num(row?.cachedInputTokens), out: num(row?.outputTokens) };
        }),
      );
      const all = Array.isArray(cAll) ? cAll.find((c) => c.agentId === a.id) : undefined;
      bill.set(a.id, num(all?.costCents) / 100);
    }
    tokens = tok;
    billed = bill;
  }
  if (Array.isArray(allRuns)) {
    const rs = new Map<string, { apiValue: number; last?: PcRun }>();
    const byIssue = new Map<string, PcRun>();
    for (const r of allRuns) {
      const cur = rs.get(r.agentId) ?? { apiValue: 0 };
      cur.apiValue += num(r.costUsd);
      if (!cur.last || ms(r.startedAt ?? r.createdAt, 0) > ms(cur.last.startedAt ?? cur.last.createdAt, 0)) cur.last = r;
      rs.set(r.agentId, cur);
      const previous = r.issueId ? byIssue.get(r.issueId) : undefined;
      if (r.issueId && (!previous || ms(r.createdAt, 0) >= ms(previous.createdAt, 0))) byIssue.set(r.issueId, r);
    }
    runStats = rs;
    chatRuns = byIssue;
    runsPartial = allRuns.length >= RUNS_MAX;
    runList = allRuns;
  }
  if (conns && Array.isArray(conns.connections)) connections = conns.connections;
  // 0.12.0: a conta de cada pessoa nos agentes "de quem pede", antes do uso do plano (que precisa dela).
  if (Array.isArray(allRuns)) await learnPersonConns(allRuns, now);
  // O uso do plano depende das conexões (qual conta é de assinatura): depois delas.
  if (Array.isArray(allRuns)) await refreshUsage(allRuns);
  await refreshCodexUsage(now);
  // Quem não tem nada na janela geral (as 80 linhas mais recentes da empresa) ganha a própria lista, para a tela
  // dizer a última coisa que ele fez em vez de repetir "sem tarefa".
  const inWindow = new Set(activity.map(agentOf).filter(Boolean));
  await Promise.all(
    visibleAgents()
      .filter((a) => !inWindow.has(a.id))
      .map(async (a) => {
        const list = await soft(pc<PcActivity[]>(`${base()}/activity?agentId=${encodeURIComponent(a.id)}&limit=20`));
        if (Array.isArray(list)) {
          agentActs.set(a.id, list.slice().sort(byTime));
          harvestIssues(list);
        }
      }),
  );
  statsAt = now;
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : 0;
  return Number.isFinite(n) ? n : 0;
}

// ------------------------------------------------------------------ uso do plano (0.9.0)
// Toda rodada de um agente no Claude Code recebe da Anthropic o uso da conta naquele momento e o escreve no registro da
// rodada. Para cada conta de assinatura do Claude, a ponte lê o registro da rodada mais recente de um agente dessa conta,
// com o login de quem abriu a página e pela mesma rota que a tela do Paperclip usa para mostrar a rodada, e tira dele só
// o aviso de uso (usage-log.ts). No máximo 64 KB do começo e, se a rodada terminou e é maior, 64 KB do fim; o resto do
// registro (a conversa do agente) é descartado na hora. Releitura: junto com os números (refreshStats), quando uma rodada
// começa ou termina e, com uma rodada em andamento, de 5 em 5 minutos. Rodada terminada não é relida.

/** Os dois trechos lidos do registro de uma rodada, cada um com no máximo este tanto de bytes. */
const LOG_PIECE = 64 * 1024;
/** Até quanto tempo depois da medição o cartão de uso fica normal; depois, acinzentado. */
const USAGE_FRESH_MS = 30 * 60_000;
/** Quantas rodadas de uma conta tentar, da mais recente para trás, quando a mais recente não tem o aviso. */
const USAGE_RUNS_TRIED = 3;

type UsageFound = UsageReading & { agentId: string; runId: string };
/** O último aviso de uso de cada conta, pelo id da conta no retrato ("cv:<conexão>"). */
const usageByAccount = new Map<string, UsageFound>();
/**
 * 0.9.1: a última leitura do medidor de uso de cada conta (meter/meter.mjs), que chega junto com a presença, a cada 30
 * segundos. No cartão vale o número mais novo, do medidor ou da rodada de um agente.
 */
let meterByAccount = new Map<string, UsageReading>();
/** 0.10.0: como está o medidor dentro da extensão de cada conta ligada, pelo código da conexão (vem com a presença). */
let meterStatusByConn = new Map<string, MeterStatus>();
/**
 * 0.10.0: o uso de cada conta de assinatura do Codex que quem abre a tela pode ver, pelo id da conta no retrato, lido no
 * leitor de uso do próprio Paperclip (ele pergunta à OpenAI sem gastar cota) com o login de quem abre, de 5 em 5 minutos.
 */
const codexUsage = new Map<string, UsageReading>();
let codexUsageAt = 0;
const CODEX_USAGE_EVERY_MS = 5 * 60_000;
/** A rodada mais recente de cada conta que já foi lida, com o estado dela: rodada terminada não é lida de novo. */
const usageReadKey = new Map<string, string>();
/** O aviso de cada rodada terminada já lida (null: ela não tem), para não ler o mesmo registro duas vezes. */
const runUsage = new Map<string, UsageReading | null>();
const RUN_USAGE_MAX = 100;

const runInProgress = (r: PcRun): boolean => r.status === 'running' || r.status === 'queued';

/**
 * A conta de assinatura do Claude do agente agora (o mesmo id que `accountOf` dá ao selo), ou null: a de chave de API não
 * tem janela de 5 horas nem semanal, e a do Codex tem o leitor de uso do Paperclip (codexAccountOf).
 */
function usageAccountOf(a: PcAgent): string | null {
  return usageAccountOfRun(a, currentRunOf(a));
}

/**
 * A conta de assinatura do Claude que uma rodada usou (0.12.0): a fixa do agente ou, no agente "de quem pede", a da pessoa
 * responsável pela rodada (null enquanto a ponte não aprendeu qual é). Duas conexões marcadas como a mesma assinatura
 * dão o mesmo id.
 */
function usageAccountOfRun(a: PcAgent, r: PcRun | undefined, raw = false): string | null {
  if (agentBrand(a) !== 'anthropic') return null;
  // `raw`: o código da própria conexão, sem juntar as marcadas como a mesma assinatura (os números lidos nas rodadas
  // ficam guardados assim, e a tela junta na hora; mudar a configuração vale já na próxima tela).
  const canon = raw ? (id: string): string => id : canonicalConn;
  const link = a.runtimeConfig?.aiConnection;
  if (perPerson(a)) {
    const learned = personConnOf(a, r);
    if (!learned) return null;
    const method = connections.find((c) => c.id === learned.connId)?.method ?? (learned.method || link?.method);
    return method === 'subscription' ? `cv:${canon(learned.connId)}` : null;
  }
  const conn = link?.connectionId ? connections.find((c) => c.id === link.connectionId) : undefined;
  if (conn) return conn.method === 'subscription' ? `cv:${canon(conn.id)}` : null;
  if (link?.method !== 'subscription') return null;
  // 0.9.2: o mesmo código que o selo usa quando a conexão é de outra pessoa (accountOf).
  const linked = linkedConnectionId(a);
  return linked ? `cv:${canon(linked)}` : 'cv:claude:subscription';
}

/** 0.12.0: o número mais novo lido nas rodadas para uma conta do retrato, juntando as conexões da mesma assinatura. */
function runUsageOf(accountId: string): UsageFound | undefined {
  let best: UsageFound | undefined;
  for (const [key, found] of usageByAccount) {
    const conn = key.startsWith('cv:') ? key.slice(3) : '';
    const canonical = UUID_RE.test(conn) ? `cv:${canonicalConn(conn)}` : key;
    if (canonical === accountId && (!best || found.fetchedAt > best.fetchedAt)) best = found;
  }
  return best;
}

/**
 * 0.10.0: a conexão de assinatura do Codex do agente agora, se quem abre a tela pode ver a conexão (o leitor de uso do
 * Paperclip só responde a quem a conexão inclui), ou null. Desde a 0.12.0, no agente "de quem pede", a da pessoa
 * responsável pela rodada.
 */
function codexConnOf(a: PcAgent): string | null {
  if (providerOf(a) !== 'codex') return null;
  const id = perPerson(a) ? personConnOf(a, currentRunOf(a))?.connId : a.runtimeConfig?.aiConnection?.connectionId;
  const conn = id ? connections.find((c) => c.id === id) : undefined;
  return conn && conn.method === 'subscription' ? conn.id : null;
}

/** O id da conta do Codex no retrato (o mesmo do selo), ou null. */
function codexAccountOf(a: PcAgent): string | null {
  const id = codexConnOf(a);
  return id ? `cv:${canonicalConn(id)}` : null;
}

/** 0.10.0: relê o uso das contas do Codex no leitor de uso do Paperclip, no máximo de 5 em 5 minutos. */
async function refreshCodexUsage(now: number): Promise<void> {
  if (now - codexUsageAt < CODEX_USAGE_EVERY_MS) return;
  // A conexão que se pergunta ao Paperclip e o id da conta no retrato (o mesmo para duas conexões da mesma assinatura).
  const ids = new Map<string, string>();
  for (const a of agents) {
    const id = a.status === 'terminated' ? null : codexConnOf(a);
    if (id) ids.set(id, `cv:${canonicalConn(id)}`);
  }
  if (!ids.size) return;
  codexUsageAt = now;
  await Promise.all(
    [...ids].map(async ([id, key]) => {
      try {
        const reading = codexReading(await pc<unknown>(`${base()}/ai-connections/${encodeURIComponent(id)}/usage`), Date.now());
        const prev = codexUsage.get(key);
        if (reading && (!prev || reading.fetchedAt >= prev.fetchedAt)) codexUsage.set(key, reading);
      } catch (err) {
        if (err instanceof LoginExpired) throw err;
        // Sem permissão ou o Paperclip não respondeu: fica o número anterior (ou nenhum), que envelhece no cartão.
      }
    }),
  );
}

/** O código da conexão que o agente informa, se tiver o formato de um código (vale também para quem não vê a conexão). */
function linkedConnectionId(a: PcAgent): string | null {
  const id = a.runtimeConfig?.aiConnection?.connectionId;
  return typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : null;
}

// ------------------------------------------------------------------ a conta de quem pede (0.12.0)
// O agente em "conta de quem pede" (runtimeConfig.aiConnection.mode = "responsible_user") não tem conexão fixa: cada
// rodada usa a conta padrão da pessoa responsável por ela (quem pediu a tarefa). A lista de rodadas diz a pessoa, mas não
// a conta; a leitura de uma rodada diz as duas (contextSnapshot.aiConnection, que o Paperclip grava na partida). Essa
// leitura pesa de 50 a 220 KB, então a ponte guarda "pessoa + motor + tipo de conta -> conexão" e relê uma rodada por par
// no máximo de 30 em 30 minutos (a conta padrão de uma pessoa quase nunca muda). Antes da 0.12.0 esses agentes ganhavam
// um selo genérico, "Assinatura Claude", e um cartão de uso que misturava as contas de todo mundo.

interface PersonConn {
  connId: string;
  /** O nome da conta que o Paperclip gravou na rodada ("My Claude subscription"). */
  name: string;
  method: string;
  runId: string;
  at: number;
}

const personConns = new Map<string, PersonConn>();
const PERSON_CONN_TTL_MS = 30 * 60_000;
/** Quantas rodadas a ponte lê numa leitura de números, no máximo. */
const PERSON_READS_AT_ONCE = 4;
/** Rodadas terminadas que não dizem a conta (de antes de o Paperclip gravá-la): não são lidas de novo. */
const personConnMiss = new Set<string>();

const perPerson = (a: PcAgent): boolean => a.runtimeConfig?.aiConnection?.mode === 'responsible_user' && !linkedConnectionId(a);
const personKey = (userId: string, a: PcAgent): string => `${userId}|${agentBrand(a)}|${a.runtimeConfig?.aiConnection?.method ?? ''}`;

/** A pessoa responsável por uma rodada (a lista das em andamento pode vir sem ela: vale a da lista de rodadas). */
function responsibleOf(r: PcRun | undefined): string {
  if (!r) return '';
  const id = r.responsibleUserId ?? runList?.find((x) => x.id === r.id)?.responsibleUserId;
  return typeof id === 'string' ? id : '';
}

/** A conexão que a rodada usou, se o par "pessoa + motor + tipo de conta" já é conhecido. */
function personConnOf(a: PcAgent, r: PcRun | undefined): PersonConn | null {
  const user = responsibleOf(r);
  return user ? personConns.get(personKey(user, a)) ?? null : null;
}

/** A rodada que diz a conta do agente agora: a em andamento, a da fila ou a mais recente. */
function currentRunOf(a: PcAgent): PcRun | undefined {
  return runs.find((r) => r.agentId === a.id && r.status === 'running') ?? runs.find((r) => r.agentId === a.id && r.status === 'queued') ?? runStats.get(a.id)?.last;
}

/** Aprende a conexão dos pares novos (ou velhos) lendo uma rodada de cada. A rodada da fila ainda não diz a conta. */
async function learnPersonConns(allRuns: readonly PcRun[], now: number): Promise<void> {
  const who = new Map(agents.filter(perPerson).map((a) => [a.id, a]));
  if (!who.size) return;
  const start = (r: PcRun): number => ms(r.startedAt ?? r.createdAt, 0);
  const newest = new Map<string, PcRun>();
  for (const r of [...runs, ...allRuns]) {
    const a = who.get(r.agentId);
    const user = responsibleOf(r);
    if (!a || !user || !r.startedAt || r.status === 'queued' || personConnMiss.has(r.id)) continue;
    const key = personKey(user, a);
    const cur = newest.get(key);
    if (!cur || start(r) > start(cur)) newest.set(key, r);
  }
  const todo = [...newest]
    .filter(([key, r]) => {
      const known = personConns.get(key);
      return !known || (known.runId !== r.id && now - known.at > PERSON_CONN_TTL_MS);
    })
    .slice(0, PERSON_READS_AT_ONCE);
  await Promise.all(
    todo.map(async ([key, r]) => {
      const one = await soft(pc<PcRun>(`/api/heartbeat-runs/${encodeURIComponent(r.id)}`));
      if (!one) return;
      const c = one.contextSnapshot?.aiConnection;
      const connId = typeof c?.connectionId === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(c.connectionId) ? c.connectionId : '';
      if (!connId) {
        if (!runInProgress(one)) personConnMiss.add(r.id);
        while (personConnMiss.size > 500) personConnMiss.delete(personConnMiss.values().next().value!);
        return;
      }
      personConns.set(key, {
        connId,
        name: typeof c?.accountName === 'string' ? cleanText(c.accountName).slice(0, 80) : '',
        method: typeof c?.method === 'string' ? c.method : '',
        runId: r.id,
        at: now,
      });
    }),
  );
}

/** O nome de uma pessoa no Clipville: o da aba "Pessoas", ou o primeiro nome da conta dela no Paperclip. */
function personName(userId: string): string {
  if (!userId) return '';
  const given = (config.people ?? []).find((p) => p.match === userId)?.name;
  return given || firstName(directory.get(userId)?.name || (userId === me ? cleanText(myName) : '')) || '';
}

// ------------------------------------------------------------------ a mesma assinatura em duas conexões (0.12.0)
// A mesma assinatura pode estar conectada duas vezes no Paperclip (por exemplo, como conta pessoal, usada pelo
// coordenador e pelo medidor, e de novo como conta da empresa). A conta da configuração pode dizer `sameAs` (o código da
// outra conexão): as duas viram um selo e um cartão só, com o número mais novo das duas. Um nível só.

type AccountCfg = NonNullable<OfficeConfig['accounts']>[number];

/** A entrada da configuração de uma conexão (pelo código; num arquivo escrito à mão, também pelo nome). */
function accountCfg(connId: string): AccountCfg | undefined {
  const conn = connections.find((c) => c.id === connId);
  return (config.accounts ?? []).find((c) => c.match === connId || (!!conn && norm(c.match) === norm(conn.name)));
}

/** A conexão que dá o nome e o cartão: a do `sameAs` da configuração, ou ela mesma. */
function canonicalConn(connId: string): string {
  const to = accountCfg(connId)?.sameAs;
  return to && to !== connId ? to : connId;
}

/** O número mais novo do medidor entre as conexões de uma conta. */
function meterOf(accountId: string): UsageReading | undefined {
  let best: UsageReading | undefined;
  for (const [key, r] of meterByAccount) {
    if (`cv:${canonicalConn(key.slice(3))}` === accountId && (!best || r.fetchedAt > best.fetchedAt)) best = r;
  }
  return best;
}

/** O estado do medidor de uma conta: o da conexão dela ou o de uma conexão marcada como a mesma assinatura. */
function meterStatusOf(accountId: string): MeterStatus | undefined {
  for (const [connId, st] of meterStatusByConn) if (`cv:${canonicalConn(connId)}` === accountId) return st;
  return undefined;
}

/** Um trecho do registro, por GET. */
function runLog(runId: string, offset: number, align: boolean): Promise<PcRunLog> {
  return pc<PcRunLog>(`/api/heartbeat-runs/${encodeURIComponent(runId)}/log?offset=${offset}&limitBytes=${LOG_PIECE}${align ? '&alignStartToRecord=true' : ''}`);
}

/** O último aviso de uso do registro de uma rodada; 'error' se a leitura falhou (aí vale o número anterior). */
async function readRunUsage(r: PcRun): Promise<UsageReading | null | 'error'> {
  const done = !runInProgress(r);
  if (done && runUsage.has(r.id)) return runUsage.get(r.id) ?? null;
  try {
    const head = await runLog(r.id, 0, false);
    let found = lastUsage(typeof head?.content === 'string' ? head.content : '');
    // O fim do registro só numa rodada terminada: a em andamento ainda cresce, e o tamanho dela não é conhecido.
    const size = num(r.logBytes);
    if (done && typeof head?.nextOffset === 'number' && size > LOG_PIECE) {
      const tail = await runLog(r.id, Math.max(head.nextOffset, size - LOG_PIECE), true);
      const later = lastUsage(typeof tail?.content === 'string' ? tail.content : '');
      if (later && (!found || later.fetchedAt >= found.fetchedAt)) found = later;
    }
    if (done) {
      runUsage.set(r.id, found);
      while (runUsage.size > RUN_USAGE_MAX) runUsage.delete(runUsage.keys().next().value!);
    }
    return found;
  } catch (err) {
    if (err instanceof LoginExpired) throw err;
    return 'error';
  }
}

async function refreshUsage(allRuns: readonly PcRun[]): Promise<void> {
  // 0.12.0: a conta de cada rodada, e não a de cada agente: no agente "de quem pede", cada rodada pode ser de uma pessoa.
  const byId = new Map(agents.map((a) => [a.id, a]));
  const byAccount = new Map<string, PcRun[]>();
  for (const r of allRuns) {
    // A fila (rodada que ainda não começou) não tem registro.
    if (r.status === 'queued' || !r.startedAt) continue;
    const a = byId.get(r.agentId);
    const id = a ? usageAccountOfRun(a, r, true) : null;
    if (!id) continue;
    const list = byAccount.get(id) ?? [];
    list.push(r);
    byAccount.set(id, list);
  }
  const start = (r: PcRun): number => ms(r.startedAt ?? r.createdAt, 0);
  await Promise.all(
    [...byAccount].map(async ([accountId, list]) => {
      list.sort((x, y) => start(y) - start(x));
      const newest = list[0];
      if (!newest) return;
      const key = `${newest.id}:${newest.status}`;
      if (usageReadKey.get(accountId) === key && !runInProgress(newest)) return;
      for (const r of list.slice(0, USAGE_RUNS_TRIED)) {
        const found = await readRunUsage(r);
        // Erro na leitura: fica o número anterior, e a próxima releitura tenta de novo.
        if (found === 'error') return;
        if (!found) continue;
        const prev = usageByAccount.get(accountId);
        if (!prev || found.fetchedAt >= prev.fetchedAt) usageByAccount.set(accountId, { ...found, agentId: r.agentId, runId: r.id });
        break;
      }
      usageReadKey.set(accountId, key);
    }),
  );
}

const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** A nota da dica do cartão: de que rodada e de que agente veio o número, e o aviso de que ele é da conta inteira. */
function usageNote(found: UsageFound | undefined, now: number): string {
  if (!found) return tr('Ainda sem número: ele aparece depois da próxima rodada de um agente nesta conta.');
  const agent = agents.find((x) => x.id === found.agentId)?.name ?? tr('um agente');
  const when = sameDay(found.fetchedAt, now)
    ? tr('Medido na última rodada de {0}, às {1}.', [agent, formatClock(found.fetchedAt, false)])
    : tr('Medido na última rodada de {0}, em {1}.', [agent, formatDateTime(found.fetchedAt)]);
  return `${when} ${tr('O número é da conta inteira: inclui o que ela usou fora do escritório, como o Claude Code no computador e o claude.ai.')}`;
}

/** 0.10.0: o motivo de o medidor não ter medido, em português (para a aba "Contas de IA" e a dica do cartão). */
export function meterErrorText(code: string | undefined): string {
  switch (code) {
    case 'key_unavailable':
      return tr('o Paperclip não entregou a chave do medidor (ela foi apagada do cofre?).');
    case 'key_refused':
      return tr('a Anthropic recusou a chave (venceu, foi revogada ou foi colada errada).');
    case 'no_claude':
      return tr('o servidor do Paperclip não tem o Claude Code (o programa "claude").');
    case 'timeout':
      return tr('o Claude Code demorou mais de 90 segundos para responder.');
    default:
      return tr('a resposta não trouxe o aviso de uso (a Anthropic pode estar fora do ar).');
  }
}

/** 0.9.1: a nota da dica do cartão quando o número veio do medidor do escritório. */
function meterNote(found: UsageReading, now: number): string {
  const when = sameDay(found.fetchedAt, now)
    ? tr('Medido pelo medidor do escritório, às {0}.', [formatClock(found.fetchedAt, false)])
    : tr('Medido pelo medidor do escritório, em {0}.', [formatDateTime(found.fetchedAt)]);
  return `${when} ${tr('O número é da conta inteira: inclui o que ela usou fora do escritório, como o Claude Code no computador e o claude.ai.')}`;
}

/** 0.10.0: a nota da dica do cartão de uma conta do Codex. */
function codexNote(found: UsageReading | undefined, now: number): string {
  if (!found) return tr('Ainda sem número: o leitor de uso do Paperclip ainda não respondeu para esta conta.');
  const when = sameDay(found.fetchedAt, now)
    ? tr('Lido no leitor de uso do Paperclip, às {0}.', [formatClock(found.fetchedAt, false)])
    : tr('Lido no leitor de uso do Paperclip, em {0}.', [formatDateTime(found.fetchedAt)]);
  return `${when} ${tr('O número é da conta inteira: inclui o que ela usou fora do escritório.')}`;
}

// ------------------------------------------------------------------ os seus pedidos e como andam (0.12.0)
// Desde a 0.12.0 (10/12/2026): na janela de conversa do coordenador, uma linha dizendo quem trabalha no pedido agora
// ("Bilbo está trabalhando na STA-110, uma etapa do seu pedido STA-104"). Um pedido é uma tarefa principal (sem
// tarefa-mãe) em que quem abriu a tela é a pessoa responsável; as etapas são as tarefas abertas abaixo dela.

/** Os pedidos vistos abertos, para saber quando fecham. */
const requestOpen = new Map<string, { agentId: string; ref: string; title: string }>();
/** Os pedidos fechados há pouco: a janela diz "foi concluído" por uns minutos. */
const requestClosed = new Map<string, { agentId: string; ref: string; title: string; state: 'done' | 'cancelled'; at: number }>();
const REQUEST_CLOSED_MS = 15 * 60_000;
/** No máximo tantos pedidos por agente (a janela mostra os 3 primeiros). */
const REQUESTS_MAX = 5;

function parentIdOf(i: PcIssue): string | null {
  return issueInfo.get(i.id)?.parentId ?? i.parentId ?? null;
}

function isMyRequest(i: PcIssue): boolean {
  if (!me || i.conversationAgentId || !i.assigneeAgentId || parentIdOf(i)) return false;
  return (i.responsibleUserId ?? i.createdByUserId) === me;
}

/** Tarefa-mãe -> etapas abertas. */
function childrenOfOpen(): Map<string, string[]> {
  const kids = new Map<string, string[]>();
  for (const i of openIssues) {
    const parent = parentIdOf(i);
    if (!parent) continue;
    const list = kids.get(parent) ?? [];
    list.push(i.id);
    kids.set(parent, list);
  }
  return kids;
}

/** O pedido e as etapas abertas dele (até 3 níveis abaixo). */
function familyOf(id: string, kids: Map<string, string[]>): Set<string> {
  const out = new Set([id]);
  let level = [id];
  for (let depth = 0; depth < 3 && level.length; depth++) {
    level = level.flatMap((x) => kids.get(x) ?? []).filter((x) => !out.has(x));
    for (const x of level) out.add(x);
  }
  return out;
}

/** Depois de cada leitura completa: guarda os pedidos abertos e lê uma vez os que sumiram da lista (concluídos ou cancelados). */
async function trackRequests(now: number): Promise<void> {
  const open = new Set<string>();
  for (const i of openIssues) {
    if (!isMyRequest(i)) continue;
    open.add(i.id);
    requestOpen.set(i.id, { agentId: i.assigneeAgentId!, ref: i.identifier, title: i.title });
    requestClosed.delete(i.id);
  }
  const gone = [...requestOpen.keys()].filter((id) => !open.has(id)).slice(0, 10);
  await Promise.all(gone.map(async (id) => {
    const seen = requestOpen.get(id)!;
    requestOpen.delete(id);
    const i = await soft(pc<PcIssue>(`/api/issues/${encodeURIComponent(id)}`));
    if (i?.status === 'done' || i?.status === 'cancelled') {
      requestClosed.set(id, { ...seen, title: i.title || seen.title, state: i.status, at: ms(i.completedAt ?? i.cancelledAt ?? i.updatedAt, now) });
    }
  }));
  for (const [id, c] of requestClosed) if (now - c.at > REQUEST_CLOSED_MS) requestClosed.delete(id);
}

const REQUEST_ORDER: Record<ClipvilleRequest['state'], number> = { waiting: 0, step: 1, self: 2, queued: 3, done: 4, cancelled: 5, open: 6 };

/** Como uma tarefa aberta anda agora, contando as etapas dela: quem trabalha, quem está na fila ou quem espera a pessoa. */
function progressOf(p: PcIssue, kids: Map<string, string[]>, now: number): ClipvilleRequest {
  const nameOf = (id: string): string => agents.find((x) => x.id === id)?.name ?? '';
  const family = familyOf(p.id, kids);
  const item: ClipvilleRequest = { id: p.id, ref: p.identifier, title: p.title, state: 'open', at: ms(p.updatedAt, now) };
  const card = interactions.find((it) => family.has(it.issueId) && it.createdByAgentId)
    ?? approvals.find((ap) => ap.requestedByAgentId && (approvalIssues.get(ap.id) ?? []).some((i) => family.has(i.id)));
  const running = runs.filter((r) => r.status === 'running' && r.issueId && family.has(r.issueId)).sort((x, y) => ms(y.startedAt ?? y.createdAt) - ms(x.startedAt ?? x.createdAt))[0];
  const queued = runs.find((r) => r.status === 'queued' && r.issueId && family.has(r.issueId));
  if (card) {
    const by = 'requestedByAgentId' in card ? card.requestedByAgentId : card.createdByAgentId;
    const issueId = 'issueId' in card ? card.issueId : '';
    Object.assign(item, { state: 'waiting', who: nameOf(by ?? ''), ...(issueId && issueId !== p.id ? { stepRef: refOf(issueId) } : {}), at: ms(card.createdAt, now) });
  } else if (running) {
    const step = running.issueId !== p.id;
    Object.assign(item, { state: step ? 'step' : 'self', who: nameOf(running.agentId), ...(step ? { stepRef: refOf(running.issueId) } : {}), at: ms(running.startedAt ?? running.createdAt, now) });
  } else if (queued) {
    const step = queued.issueId !== p.id;
    Object.assign(item, { state: 'queued', who: nameOf(queued.agentId), ...(step ? { stepRef: refOf(queued.issueId) } : {}), at: ms(queued.createdAt, now) });
  }
  return item;
}

/** Uma tarefa com resposta não lida, com o que a central de mensagens diz dela (0.13.0). */
function taskReplyOf(i: PcIssue, kids: Map<string, string[]>, now: number): ClipvilleTaskReply {
  const closed = closedIssue(i);
  const closedAt = closed ? i.completedAt ?? i.cancelledAt : undefined;
  const parentRef = parentRefOf(i.id);
  const progress = closed ? undefined : progressOf(i, kids, now);
  return {
    id: i.id,
    ref: i.identifier,
    label: refLabel(i.id, i.identifier),
    at: i.lastExternalCommentAt ?? '',
    title: i.title ?? '',
    status: i.status,
    statusLabel: statusLabel(i.status),
    ...(i.createdAt ? { createdAt: i.createdAt } : {}),
    ...(closedAt ? { closedAt } : {}),
    ...(parentRef ? { parent: { ref: parentRef, title: titleOf(parentIdOf(i)) } } : {}),
    ...(progress && progress.state !== 'open' ? { progress } : {}),
  };
}

/** Os pedidos de quem abriu a tela que estão com este agente, e como cada um anda agora. */
function requestsOf(agentId: string, kids: Map<string, string[]>, now: number): ClipvilleRequest[] {
  const out: ClipvilleRequest[] = [];
  for (const p of openIssues) {
    if (p.assigneeAgentId === agentId && isMyRequest(p)) out.push(progressOf(p, kids, now));
  }
  for (const [id, c] of requestClosed) {
    if (c.agentId === agentId && now - c.at <= REQUEST_CLOSED_MS) out.push({ id, ref: c.ref, title: c.title, state: c.state, at: c.at });
  }
  return out.sort((x, y) => REQUEST_ORDER[x.state] - REQUEST_ORDER[y.state] || (y.at ?? 0) - (x.at ?? 0)).slice(0, REQUESTS_MAX);
}

// ------------------------------------------------------------------ tradução para o Habblaud

const ISSUE_STATUS: Record<string, string> = {
  backlog: 'na fila',
  todo: 'a fazer',
  in_progress: 'em andamento',
  in_review: 'em revisão',
  blocked: 'bloqueada',
  done: 'concluída',
  cancelled: 'cancelada',
};

const ROLE_LABEL: Record<string, string> = {
  ceo: 'Diretoria',
  general: 'Agente',
  researcher: 'Pesquisa',
  pm: 'Estratégia',
  designer: 'Design',
  qa: 'Revisão',
  engineer: 'Engenharia',
};

// Os dois mapas guardam o texto em português; a tradução sai na hora do uso, porque este arquivo carrega antes do
// dicionário do idioma (client/src/main.ts).
const statusLabel = (st: string): string => (ISSUE_STATUS[st] ? tr(ISSUE_STATUS[st]) : st);
const roleLabel = (role: string): string => (ROLE_LABEL[role] ? tr(ROLE_LABEL[role]) : role);

function short(s: string, n = 46): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function norm(s: string): string {
  return s.normalize('NFC').trim().toLowerCase();
}

function refOf(issueId: string | null | undefined): string {
  return (issueId && issueInfo.get(issueId)?.identifier) || '';
}

/** O número da tarefa-mãe, quando a tarefa é uma etapa de outro pedido (nunca o de uma conversa). */
function parentRefOf(issueId: string | null | undefined): string | undefined {
  const parentId = issueId ? issueInfo.get(issueId)?.parentId : null;
  const parent = parentId ? issueInfo.get(parentId) : undefined;
  return parent?.identifier && parent.kind !== 'mine' && parent.kind !== 'other' ? parent.identifier : undefined;
}

/**
 * O número da tarefa como aparece na tela: a etapa leva junto o pedido de que faz parte, "STA-27 [@STA-22]" (pedido
 * de produto, 06/12/2026: o número é o mesmo do Paperclip, e o pedido vem ao lado). Só para mostrar: para comparar e para
 * montar endereço, use o número puro.
 */
export function refWithParent(ref: string, parentRef?: string): string {
  return ref && parentRef ? `${ref} [@${parentRef}]` : ref;
}

function refLabel(issueId: string | null | undefined, ident = refOf(issueId)): string {
  return refWithParent(ident, parentRefOf(issueId));
}

function titleOf(issueId: string | null | undefined): string {
  return (issueId && issueInfo.get(issueId)?.title) || '';
}

/** Respostas da pessoa a um cartão (pergunta ou confirmação). */
const ANSWER_ACTIONS = new Set(['issue.thread_interaction_answered', 'issue.thread_interaction_skipped', 'issue.thread_interaction_accepted', 'issue.thread_interaction_rejected']);

/** De qual agente é a linha do registro: de quem fez, ou de quem recebeu a ação de uma pessoa (pausa, resposta, aprovação). */
function agentOf(a: PcActivity): string | null {
  if (a.agentId) return a.agentId;
  if (a.actorType === 'agent') return a.actorId;
  if (a.entityType === 'agent' && (a.action === 'agent.paused' || a.action === 'agent.resumed')) return a.entityId;
  const d = (a.details ?? {}) as Record<string, unknown>;
  if (a.action === 'approval.approved' || a.action === 'approval.rejected') {
    return typeof d.requestedByAgentId === 'string' ? d.requestedByAgentId : (approvalOwner.get(a.entityId) ?? null);
  }
  if (a.action === 'approval.revision_requested') return approvalOwner.get(a.entityId) ?? null;
  if (ANSWER_ACTIONS.has(a.action)) {
    const id = typeof d.interactionId === 'string' ? d.interactionId : '';
    return interactionOwner.get(id) ?? openIssues.find((i) => i.id === a.entityId)?.assigneeAgentId ?? null;
  }
  if (a.action === 'issue.created' || a.action === 'issue.comment_added') return issueInfo.get(a.entityId)?.agentId ?? null;
  return null;
}

/** Quem fez a ação de uma linha de resposta: "Você" (quem abriu a página), outra pessoa ou um agente. */
function whoDid(a: PcActivity): string {
  if (a.actorType === 'agent') return agents.find((x) => x.id === a.actorId)?.name ?? tr('Um agente');
  if (a.actorType !== 'user') return tr('O Paperclip');
  return me && a.actorId === me ? tr('Você') : tr('Outra pessoa');
}

function ms(iso: string | null | undefined, fallback = Date.now()): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : fallback;
}

/** Uma linha do registro de atividade do Paperclip, do jeito que o Habblaud mostra (ou null: não vale mostrar). */
function activityOf(a: PcActivity): Activity | null {
  const d = (a.details ?? {}) as Record<string, unknown>;
  const s = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  const issueId = issueIdOf(a);
  const ref = refLabel(issueId, s('identifier') || refOf(issueId));
  const at = ms(a.createdAt);
  const mk = (kind: ActivityKind, icon: string, text: string, detail?: string): Activity => ({
    id: a.id,
    kind,
    icon,
    text: short(text),
    ...(detail ? { detail: short(detail, 300) } : {}),
    at,
  });
  const issueKind = issueInfo.get(issueId)?.kind;
  if (issueKind === 'mine' || issueKind === 'other') {
    const mine = issueKind === 'mine';
    switch (a.action) {
      case 'environment.lease_acquired':
        return mk('respond', '⌨️', mine ? tr('Respondendo a você') : tr('Respondendo a outra pessoa'));
      case 'issue.comment_added':
        if (a.actorType === 'agent') return mk('communicate', '💬', mine ? tr('Respondeu a você') : tr('Respondeu a outra pessoa'), mine ? s('bodySnippet') : '');
        return mine && a.actorType === 'user' && a.actorId === me ? mk('communicate', '💬', tr('Você mandou uma mensagem')) : null;
      case 'issue.thread_interaction_created':
        return mine ? mk('ask', '✋', tr('Fez uma pergunta na conversa')) : null;
      default:
        return null;
    }
  }
  // Uma tarefa que ainda não foi classificada pode ser uma conversa que pertence a outra pessoa.
  if (issueId && issueKind !== 'task') return null;
  switch (a.action) {
    case 'environment.lease_acquired':
      return mk('prompt', '🚀', ref ? tr('Começou a trabalhar na {0}', [ref]) : tr('Começou uma rodada'), titleOf(issueId));
    case 'environment.lease_released':
      return mk('done', '✅', ref ? tr('Terminou a rodada na {0}', [ref]) : tr('Terminou a rodada'), titleOf(issueId));
    case 'issue.comment_added': {
      const text = a.actorType === 'user'
        ? ref ? tr('{0} comentou na {1}', [whoDid(a), ref]) : tr('{0} comentou na tarefa', [whoDid(a)])
        : ref ? tr('Comentou na {0}', [ref]) : tr('Comentou na tarefa');
      return mk('communicate', '💬', text, s('bodySnippet') || s('issueTitle'));
    }
    case 'issue.created': {
      const made = ref;
      const text = a.actorType === 'user'
        ? made ? tr('{0} criou a {1}', [whoDid(a), made]) : tr('{0} criou a tarefa', [whoDid(a)])
        : made ? tr('Criou a {0}', [made]) : tr('Criou a tarefa');
      return mk('delegate', '📌', text, s('title'));
    }
    case 'issue.updated': {
      // `changes` vem como lista de nomes (versões antigas) ou como objeto { status: { from, to } }.
      const ch = d.changes;
      const changed = Array.isArray(ch) ? ch.includes('status') : !!ch && typeof ch === 'object' && 'status' in ch;
      const st = s('status');
      if (!st || !changed) return null;
      return mk('plan', '🔄', `${ref || tr('Tarefa')}: ${statusLabel(st)}`, titleOf(issueId));
    }
    case 'issue.document_created':
      return mk('write', '📝', tr('Escreveu: {0}', [s('title') || tr('um documento')]), ref);
    case 'issue.document_updated':
      return mk('edit', '✏️', tr('Revisou: {0}', [s('title') || tr('um documento')]), ref);
    case 'issue.attachment_added':
      return mk('write', '📎', tr('Anexou {0}', [s('originalFilename') || tr('um arquivo')]), ref);
    case 'issue.work_product_created':
      return mk('write', '📦', ref ? tr('Entregou um resultado na {0}', [ref]) : tr('Entregou um resultado na tarefa'));
    case 'issue.thread_interaction_created':
      return mk('ask', '✋', ref ? tr('Perguntou algo para você na {0}', [ref]) : tr('Perguntou algo para você na tarefa'));
    // As respostas da pessoa: o Paperclip as registra em nome de quem clicou, e a linha vai para o agente que pediu.
    case 'issue.thread_interaction_answered':
      return mk('communicate', '🙋', ref ? tr('{0} respondeu a pergunta na {1}', [whoDid(a), ref]) : tr('{0} respondeu a pergunta', [whoDid(a)]));
    case 'issue.thread_interaction_skipped':
      return mk('other', '⏭️', ref ? tr('{0} pulou a pergunta na {1}', [whoDid(a), ref]) : tr('{0} pulou a pergunta', [whoDid(a)]), s('reason'));
    case 'issue.thread_interaction_accepted':
      return mk('done', '👍', ref ? tr('{0} aceitou o pedido na {1}', [whoDid(a), ref]) : tr('{0} aceitou o pedido', [whoDid(a)]));
    case 'issue.thread_interaction_rejected':
      return mk('done', '👎', ref ? tr('{0} recusou o pedido na {1}', [whoDid(a), ref]) : tr('{0} recusou o pedido', [whoDid(a)]), s('reason'));
    case 'approval.created':
      return mk('ask', '🗳️', tr('Pediu a sua aprovação'));
    case 'approval.approved':
      return mk('done', '👍', tr('{0} aprovou o pedido', [whoDid(a)]));
    case 'approval.rejected':
      return mk('done', '👎', tr('{0} recusou o pedido', [whoDid(a)]));
    case 'approval.revision_requested':
      return mk('plan', '🔁', tr('{0} pediu ajuste no pedido', [whoDid(a)]));
    case 'agent.paused':
      return mk('other', '⏸️', tr('Foi pausado no Paperclip'));
    case 'agent.resumed':
      return mk('other', '▶️', tr('Voltou da pausa'));
    default:
      return null;
  }
}

interface Place {
  roomId: string;
  roomName: string;
  slot: number;
}

/** O id da sala no retrato do escritório: o `id` fixo da configuração (renomear não cria outra sala). */
const roomSnapId = (id: string): string => `clipville:${id}`;
const generalName = (): string => config.fallbackRoom ?? DEFAULT_FALLBACK;

/** O agente é este? A tela grava o código; um arquivo escrito à mão pode usar o nome. */
function matchesAgent(agent: { id: string; name: string }, key: string): boolean {
  return agent.id === key || norm(agent.name) === norm(key);
}

/** O valor de uma lista por agente (cargo, visual): pelo código, senão pelo nome. */
function byAgent<T>(rec: Readonly<Record<string, T>> | undefined, a: PcAgent): T | undefined {
  if (!rec) return undefined;
  if (Object.prototype.hasOwnProperty.call(rec, a.id)) return rec[a.id];
  const key = Object.keys(rec).find((k) => norm(k) === norm(a.name));
  return key === undefined ? undefined : rec[key];
}

function isHidden(a: PcAgent): boolean {
  return (config.hide ?? []).some((k) => matchesAgent(a, k)) || (config.hideProcessAgents !== false && a.adapterType === 'process');
}

function visibleAgents(): PcAgent[] {
  return agents.filter((a) => a.status !== 'terminated' && !isHidden(a));
}

function orderAgents(): PcAgent[] {
  const visible = visibleAgents();
  const to = config.orders?.to;
  if (to === 'any') return visible;
  if (Array.isArray(to)) return [...new Set(to.flatMap((key) => visible.filter((agent) => matchesAgent(agent, key))))];
  return visible.filter((agent) => !agent.reportsTo);
}

function placeOf(a: { id: string; name: string }): Place {
  const rooms = config.rooms ?? [];
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.agents.some((k) => matchesAgent(a, k))) return { roomId: roomSnapId(r.id), roomName: r.name, slot: i };
  }
  return { roomId: GENERAL_ID, roomName: generalName(), slot: rooms.length };
}

/** O desenho do selo no Habblaud, que só tem dois: o do Codex e o comum ("claude"). O nome do motor vem de engineOf. */
function providerOf(a: PcAgent): Provider {
  return engineOf(a).id === 'codex' ? 'codex' : 'claude';
}

/** A empresa da conta de IA do agente: a da conexão ou, se o Paperclip não disse, a do motor. */
function agentBrand(a: PcAgent): Brand {
  const link = a.runtimeConfig?.aiConnection;
  return brandOf(link?.provider ?? connections.find((c) => c.id === link?.connectionId)?.provider, engineOf(a).id);
}

// ------------------------------------------------------------------ contas de IA

const ACCOUNT_COLORS = ['#f08a3c', '#a77bf3', '#4fd18b', '#7cc8ff', '#ff8fb1', '#ffd166'];

/** A conta de IA de um agente, do jeito que o selo mostra. O id é estável (o da conexão no Paperclip). */
function accountOf(a: PcAgent): Omit<AccountInfo, 'sessions'> {
  const provider = providerOf(a);
  const engine = engineOf(a);
  const brand = agentBrand(a);
  const link = a.runtimeConfig?.aiConnection;
  if (perPerson(a)) {
    // 0.12.0: o agente "de quem pede" mostra a conta da pessoa da rodada em andamento (ou da mais recente). Antes de a
    // ponte saber qual é, um selo cinza que diz isso.
    const run = currentRunOf(a);
    const learned = personConnOf(a, run);
    if (learned) return connAccount(learned.connId, provider, brand, { method: learned.method || link?.method, name: learned.name, owner: personName(responsibleOf(run)) });
    return {
      ...(provider === 'codex' ? { provider } : {}),
      configDir: '',
      usageStatus: 'disabled' as const,
      id: `cv:${engine.id}:quem-pede`,
      short: '?',
      name: tr('Conta de quem pede'),
      email: tr('cada rodada usa a conta de quem pediu a tarefa'),
      color: '#8b98b3',
    };
  }
  const conn = link?.connectionId ? connections.find((c) => c.id === link.connectionId) : undefined;
  if (conn) return connAccount(conn.id, provider, brand, {});
  // 0.9.2: a conta pessoal de outra pessoa não vem na lista de conexões de quem abre a tela (no Paperclip, só o dono a
  // vê), mas o agente diz o código dela. Com o código, a conta é a mesma das outras telas: o nome da configuração e os
  // números do medidor casam.
  const linked = linkedConnectionId(a);
  if (linked) return connAccount(linked, provider, brand, { method: link?.method });
  // O Paperclip não disse a conexão (ou quem abriu a tela não tem permissão de ver as conexões): nome genérico.
  const method = link?.method;
  const name = method === 'subscription' ? tr('Assinatura {0}', [planName(brand) || engine.name]) : method === 'api_key' ? apiName(brand) : engine.name;
  return { ...(provider === 'codex' ? { provider } : {}), configDir: '', usageStatus: 'disabled' as const, id: `cv:${engine.id}:${method ?? 'padrao'}`, short: engine.short, name, color: '#8b98b3' };
}

/**
 * O selo de uma conexão: o nome, a letra e a cor da configuração, ou os que a tela monta sozinha. Com `sameAs` na
 * configuração (0.12.0), vale a outra conexão: o id, o nome, a letra e a cor dela.
 */
function connAccount(connId: string, provider: Provider, brand: Brand, hint: { method?: string; name?: string; owner?: string }): Omit<AccountInfo, 'sessions'> {
  const id = canonicalConn(connId);
  const cfg = accountCfg(id);
  // O nome automático vem da conexão que vale ou, se quem abre a tela não a vê, da que o agente usa.
  const visible = connections.find((c) => c.id === id) ?? connections.find((c) => c.id === connId);
  const method = visible?.method ?? hint.method;
  const note = method === 'subscription' ? tr('assinatura') : method === 'api_key' ? tr('chave de API') : '';
  const auto = visible ? autoAccount(visible, brand) : hiddenAccount(id, brand, method, hint);
  return {
    ...(provider === 'codex' ? { provider } : {}),
    configDir: '',
    usageStatus: 'disabled' as const,
    id: `cv:${id}`,
    short: cfg?.short ?? auto.short,
    name: cfg?.name ?? auto.name,
    ...(note ? { email: note } : {}),
    color: cfg?.color ?? auto.color,
  };
}

/** O nome, a letra e a cor de uma conexão que quem abre a tela não vê (a conta pessoal de outra pessoa). */
function hiddenAccount(id: string, brand: Brand, method: string | undefined, hint: { name?: string; owner?: string }): { name: string; short: string; color: string } {
  const plan = planName(brand) || tr('de IA');
  const owner = (hint.owner ?? '').trim();
  if (!owner) return { name: method === 'subscription' ? tr('Assinatura {0}', [plan]) : method === 'api_key' ? apiName(brand) : hint.name || planName(brand) || tr('Conta de IA'), short: brand === 'openai' ? 'X' : planName(brand)[0] ?? '?', color: '#8b98b3' };
  const name = method === 'api_key' ? `${apiName(brand)} (${owner})` : tr('Assinatura {0} de {1}', [plan, owner]);
  const short = (/[\p{L}\p{N}]/u.exec(owner)?.[0] ?? '?').toUpperCase();
  return { name, short, color: ACCOUNT_COLORS[Math.abs(hash32(id)) % ACCOUNT_COLORS.length] };
}

/** O nome, a letra e a cor que a tela monta sozinha para uma conexão, quando a configuração não diz outros. */
function autoAccount(conn: PcConnection, agentsBrand: Brand): { name: string; short: string; color: string } {
  const subscription = conn.method === 'subscription';
  const owner = (conn.ownerName ?? '').trim();
  const brand = brandOf(conn.provider) || agentsBrand;
  const plan = planName(brand) || tr('de IA');
  const name = subscription ? (owner ? tr('Assinatura {0} de {1}', [plan, owner]) : tr('Assinatura {0}', [plan])) : apiName(brand);
  const short = (/[\p{L}\p{N}]/u.exec(subscription ? owner || name : 'A')?.[0] ?? '?').toUpperCase();
  const index = Math.max(0, connections.findIndex((c) => c.id === conn.id));
  return { name, short, color: ACCOUNT_COLORS[index % ACCOUNT_COLORS.length] };
}

const PLAN_NAMES: Record<Brand, string> = { anthropic: 'Claude', openai: 'ChatGPT', xai: 'Grok', google: 'Google', openrouter: 'OpenRouter', github: 'GitHub Copilot', '': '' };
const planName = (brand: Brand): string => PLAN_NAMES[brand];

function apiName(brand: Brand): string {
  switch (brand) {
    case 'anthropic': return tr('API da Anthropic');
    case 'openai': return tr('API da OpenAI');
    case 'xai': return tr('API da xAI');
    case 'google': return tr('API do Google');
    case 'openrouter': return tr('API do OpenRouter');
    case 'github': return tr('API do GitHub');
    default: return tr('Chave de API');
  }
}

/** Desde quando cada agente está no estado atual (para o "há 3 min" da tela). */
const since = new Map<string, { status: AgentStatus | 'paused'; at: number }>();

// ------------------------------------------------------------------ pedidos que os agentes esperam (cartões)

/**
 * Responder agora travaria a tarefa do agente pausado: o Paperclip cancela a rodada antes de ela começar (STA-2,
 * 03/12/2026). Em português aqui; tr() na hora do uso.
 */
const PAUSED_BLOCK = 'Agente pausado: responder agora travaria a tarefa dele. Tire a pausa no Paperclip e volte aqui para responder.';
const MONTH_MS = 30 * 86_400_000;
/** O mesmo padrão de pasta e de nome de página que o Seraph aceita. */
const NAME_OK = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** As perguntas de um cartão (no formato novo, questionSet, ou no antigo, questions). null = formato desconhecido. */
function questionsOf(p: Record<string, unknown>): ClipvilleQuestion[] | null {
  const setQs = (p.questionSet as { questions?: unknown } | null | undefined)?.questions;
  const canonical = Array.isArray(setQs);
  const list = canonical ? setQs : p.questions;
  if (!Array.isArray(list) || !list.length || list.length > 20) return null;
  const out: ClipvilleQuestion[] = [];
  for (const raw of list as unknown[]) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const id = str(q.id);
    if (!id) return null;
    const mode = canonical ? str(q.answerMode) : /^multi/.test(str(q.selectionMode)) ? 'multi_select' : 'single_select';
    const text = mode === 'text';
    // O "Outro" do formato antigo (opção freeText) não é escolha: vira o campo de texto.
    const options = (Array.isArray(q.options) ? (q.options as Array<Record<string, unknown>>) : [])
      .filter((o) => !!o && !!str(o.id) && !o.freeText)
      .map((o) => ({ id: str(o.id), label: str(o.label) || str(o.id), ...(str(o.description) ? { description: str(o.description) } : {}) }));
    const other = text || (canonical ? (q.customAnswer as { enabled?: unknown } | null | undefined)?.enabled === true : q.allowOther === true);
    if (!text && !options.length && !other) return null;
    out.push({ id, prompt: str(q.prompt) || str(q.question) || tr('Pergunta'), multi: mode === 'multi_select', required: q.required === true, other, ...(text ? { text: true } : {}), options: text ? [] : options });
  }
  return out;
}

/**
 * O que o cartão de confirmação mostra. null = fica só no Paperclip: a confirmação aponta para um documento, uma ação
 * de ferramenta ou um segredo, que só lá aparecem junto do pedido.
 */
function confirmOf(p: Record<string, unknown>): Partial<ClipvilleCard> | null {
  if (p.target || p.toolAction || p.secretProposal) return null;
  const prompt = str(p.prompt).trim();
  if (!prompt) return null;
  const reasonRequired = p.rejectRequiresReason === true;
  const t = (k: string): string => str(p[k]).trim();
  return {
    prompt,
    ...(t('detailsMarkdown') ? { details: str(p.detailsMarkdown) } : {}),
    ...(t('acceptLabel') ? { acceptLabel: t('acceptLabel') } : {}),
    ...(t('rejectLabel') ? { rejectLabel: t('rejectLabel') } : {}),
    reasonRequired,
    allowReason: reasonRequired || p.allowDeclineReason !== false,
    ...(t('rejectReasonLabel') ? { reasonLabel: t('rejectReasonLabel') } : {}),
    ...(t('declineReasonPlaceholder') ? { reasonPlaceholder: t('declineReasonPlaceholder') } : {}),
  };
}

/** O que o cartão de aprovação mostra. null = tipo de aprovação que só o Paperclip sabe mostrar. */
function approvalOf(ap: PcApproval): Partial<ClipvilleCard> | null {
  if (ap.type !== 'request_board_approval') return null;
  const p = (ap.payload ?? {}) as Record<string, unknown>;
  const risks = (Array.isArray(p.risks) ? p.risks : []).map(str).filter((r) => r.trim()).slice(0, 20);
  const anexo = str(p.anexo_id);
  const card: Partial<ClipvilleCard> = {
    ...(str(p.summary).trim() ? { summary: str(p.summary) } : {}),
    ...(risks.length ? { risks } : {}),
    ...(str(p.recommendedAction).trim() ? { recommendation: str(p.recommendedAction).trim() } : {}),
    ...(UUID_RE.test(anexo) ? { attachment: { id: anexo } } : {}),
  };
  const pub = config.publish;
  if (pub?.action && pub.url && str(p.acao) === pub.action) {
    const pasta = str(p.pasta);
    const nome = str(p.nome);
    const ok = NAME_OK.test(pasta) && NAME_OK.test(nome) && nome !== 'index';
    card.publishes = { where: ok ? pub.url.replace('{pasta}', pasta).replace('{nome}', nome) : '' };
    if (!ok) card.blocked = tr('O endereço de publicação deste pedido está fora do padrão. Responda no Paperclip.');
    else if (!card.attachment) card.blocked = tr('Este pedido publica uma página, mas não diz qual (falta o anexo). Responda no Paperclip.');
  }
  return card;
}

/** O pedido no formato do Habblaud: liga o contador "para responder por aqui", o botão Responder dos avisos e a tecla P. */
function permissionOf(c: ClipvilleCard): PermissionRequestInfo {
  return { id: c.id, tool: `clipville:${c.kind}`, title: c.title, text: c.title, icon: c.kind === 'approval' ? '🗳️' : '✋', createdAt: c.createdAt, expiresAt: c.createdAt + MONTH_MS };
}

/**
 * 0.12.0: de quem é o pedido de um cartão de tarefa ou de conversa. Conversa: da pessoa da conversa (aqui só se leem as de
 * quem abriu a tela). Tarefa: da pessoa responsável por ela (quem pediu; as etapas que os agentes criam herdam a mesma
 * pessoa). '' = não se sabe (tarefa sem pessoa responsável): o cartão aparece para todos, como até a 0.11.0.
 */
function ownerOfIssue(issueId: string): string {
  if (issueInfo.get(issueId)?.kind === 'mine') return me;
  return openIssues.find((i) => i.id === issueId)?.responsibleUserId ?? '';
}

/** 0.12.0: de quem é um pedido de aprovação: a pessoa responsável pela tarefa ligada a ele. */
function ownerOfApproval(ap: PcApproval): string {
  for (const i of approvalIssues.get(ap.id) ?? []) {
    const who = i.responsibleUserId ?? openIssues.find((x) => x.id === i.id)?.responsibleUserId;
    if (who) return who;
  }
  return '';
}

/** 0.12.0: o agente espera outra pessoa (o pedido mais antigo dela). */
interface OtherWait {
  at: number;
  reason: string;
  owner: string;
}

interface Pending {
  at: number;
  /** "responder uma pergunta na STA-14" (o que a tela diz enquanto o agente espera). */
  reason: string;
  detail: string;
  /** A página do Paperclip do pedido. */
  url: string;
  /** Ausente: o pedido só se responde no Paperclip. */
  card?: ClipvilleCard;
}

/**
 * O que cada agente espera de quem abriu a tela. Com vários pedidos, vale o mais antigo que dá para responder por aqui
 * (ou, sem nenhum assim, o mais antigo de todos); os outros contam como "na fila".
 *
 * 0.12.0 ("o que é de cada um é de cada um", regra de produto de 07/12/2026): o cartão de um pedido de outra pessoa não
 * entra aqui. Vai para `others` (o mais antigo por agente), e a tela só diz que o agente espera aquela pessoa.
 */
function pendingByAgent(onlyChat = false, others?: Map<string, OtherWait>): Map<string, Pending> {
  const all = new Map<string, Pending[]>();
  const add = (agentId: string, p: Pending, owner = ''): void => {
    if (owner && me && owner !== me) {
      const prev = others?.get(agentId);
      if (others && (!prev || p.at < prev.at)) others.set(agentId, { at: p.at, reason: p.reason, owner });
      return;
    }
    const list = all.get(agentId) ?? [];
    list.push(p);
    all.set(agentId, list);
  };
  for (const it of interactions) {
    if (!it.createdByAgentId) continue;
    if (onlyChat && issueInfo.get(it.issueId)?.kind !== 'mine') continue;
    const ref = refOf(it.issueId);
    const at = ms(it.createdAt);
    const url = pcPage(`issues/${encodeURIComponent(ref || it.issueId)}`);
    const title = (it.title ?? '').trim();
    const p = (it.payload ?? {}) as Record<string, unknown>;
    const base = { id: it.id, agentId: it.createdByAgentId, ...(ref ? { issueRef: ref } : {}), url, createdAt: at };
    const owner = ownerOfIssue(it.issueId);
    // O motivo entra em frases como "Esperando você: responder uma pergunta na STA-3".
    const onRef = (pt: string, ptRef: string): string => (ref ? tr(ptRef, [ref]) : tr(pt));
    if (it.kind === 'ask_user_questions') {
      const questions = questionsOf(p);
      const many = !!questions && questions.length > 1;
      add(it.createdByAgentId, {
        at,
        url,
        detail: title,
        reason: many ? onRef('responder perguntas', 'responder perguntas na {0}') : onRef('responder uma pergunta', 'responder uma pergunta na {0}'),
        ...(questions ? { card: { ...base, kind: 'question' as const, title: title || short(questions[0].prompt, 120), questions } } : {}),
      }, owner);
    } else if (it.kind === 'request_confirmation') {
      const c = confirmOf(p);
      add(it.createdByAgentId, {
        at,
        url,
        detail: title || str(p.prompt),
        reason: onRef('confirmar um pedido', 'confirmar um pedido na {0}'),
        ...(c ? { card: { ...base, kind: 'confirm' as const, title: title || short(c.prompt ?? tr('Confirmação'), 120), ...c } } : {}),
      }, owner);
    } else {
      add(it.createdByAgentId, { at, url, detail: title, reason: onRef('ver um pedido', 'ver um pedido na {0}') }, owner);
    }
  }
  for (const ap of onlyChat ? [] : approvals) {
    if (!ap.requestedByAgentId) continue;
    const at = ms(ap.createdAt);
    const url = pcPage(`approvals/${encodeURIComponent(ap.id)}`);
    const title = str(ap.payload?.title).trim();
    const ref = (approvalIssues.get(ap.id) ?? []).find((i) => i.identifier)?.identifier ?? '';
    const a = approvalOf(ap);
    add(ap.requestedByAgentId, {
      at,
      url,
      detail: title,
      reason: a?.publishes ? tr('aprovar uma publicação') : tr('aprovar um pedido'),
      ...(a ? { card: { id: ap.id, kind: 'approval' as const, agentId: ap.requestedByAgentId, ...(ref ? { issueRef: ref } : {}), url, createdAt: at, title: title || tr('Pedido de aprovação'), ...a } } : {}),
    }, ownerOfApproval(ap));
  }
  const out = new Map<string, Pending>();
  for (const [agentId, list] of all) {
    list.sort((x, y) => x.at - y.at);
    const first = list.find((x) => x.card) ?? list[0];
    out.set(agentId, first.card && list.length > 1 ? { ...first, card: { ...first.card, more: list.length - 1 } } : first);
  }
  return out;
}

interface Built {
  snap: OfficeSnapshot;
  /** Agente -> sala, para o feed. */
  places: Map<string, Place & { name: string; account: string }>;
}

function build(now: number): Built {
  settleReadMarks();
  const list = visibleAgents();
  const live = new Map<string, PcRun>();
  for (const r of runs) {
    if (r.status === 'running' || (r.status === 'queued' && !live.has(r.agentId))) live.set(r.agentId, r);
  }
  const otherWaits = new Map<string, OtherWait>();
  const waits = pendingByAgent(false, otherWaits);
  const chatWaits = pendingByAgent(true);
  const kids = childrenOfOpen();
  const orderIds = new Set(orderAgents().map((a) => a.id));
  const actsOf = new Map<string, Activity[]>();
  const push = (who: string | null, a: PcActivity): void => {
    if (!who) return;
    const act = activityOf(a);
    if (!act) return;
    const arr = actsOf.get(who) ?? [];
    arr.push(act);
    actsOf.set(who, arr);
  };
  for (const a of activity) push(agentOf(a), a);
  // Quem não tem nada na janela geral usa a lista própria (lida de 5 em 5 minutos).
  for (const [id, acts] of agentActs) if (!actsOf.has(id)) for (const a of acts) push(id, a);

  const rooms = new Map<string, RoomInfo>();
  const places = new Map<string, Place & { name: string; account: string }>();
  const accounts = new Map<string, AccountInfo>();
  const out: AgentInfo[] = [];
  const addRoom = (place: Place): void => {
    if (rooms.has(place.roomId)) return;
    rooms.set(place.roomId, {
      id: place.roomId,
      name: place.roomName,
      path: `${company?.name ?? 'Paperclip'} · ${place.roomName}`,
      slot: place.slot,
      seed: hash32(place.roomId),
      createdAt: ms(company?.createdAt, START),
    });
  };
  // As salas criadas aparecem mesmo vazias (decisão de produto, 05/12/2026), para quem configurou ver o que criou. A sala
  // geral só aparece quando tem alguém.
  (config.rooms ?? []).forEach((r, i) => addRoom({ roomId: roomSnapId(r.id), roomName: r.name, slot: i }));

  for (const a of list) {
    const place = placeOf(a);
    addRoom(place);
    const provider = providerOf(a);
    const paused = a.status === 'paused';
    const acc = accountOf(a);
    const known = accounts.get(acc.id) ?? { ...acc, sessions: 0 };
    known.sessions++;
    accounts.set(acc.id, known);

    const run = live.get(a.id);
    const wait = waits.get(a.id);
    const otherWait = wait ? undefined : otherWaits.get(a.id);
    const stat = runStats.get(a.id);
    const lastRun = stat?.last;
    const key = encodeURIComponent(a.urlKey || a.id);
    const extra: ClipvilleAgentExtra = { chatUrl: pcPage(`chats/${key}`), agentUrl: pcPage(`agents/${key}`) };
    const chat = myChats.get(a.id);
    const chatRun = chat ? chatRuns.get(chat.id) : undefined;
    const chatWait = chatWaits.get(a.id);
    if (chat) extra.chat = { unread: markedRead(chat.id, chat.lastExternalCommentAt) ? 0 : chat.unreadMessageCount ?? 0, issueRef: chat.identifier, lastExternalAt: chat.lastExternalCommentAt ?? undefined };
    // A tarefa à vista na janela não conta: a janela a marca como lida.
    const replies = unreadTasks.filter((i) => i.assigneeAgentId === a.id && i.id !== openTaskId && !markedRead(i.id, i.lastExternalCommentAt));
    if (replies.length) extra.taskReplies = replies.map((i) => taskReplyOf(i, kids, now));
    if (chatOff) extra.chatOff = true;
    if (orderIds.has(a.id)) extra.orders = true;
    if (paused) {
      extra.paused = true;
      extra.chatBlocked = tr(CHAT_PAUSED);
    }
    if (chatWait?.card) extra.chatQuestion = paused ? { ...chatWait.card, blocked: tr(PAUSED_BLOCK) } : chatWait.card;
    const otherWho = otherWait ? personName(otherWait.owner) || tr('outra pessoa') : '';
    if (otherWait) extra.waitingOther = { who: otherWho, reason: otherWait.reason, at: otherWait.at };
    const requests = requestsOf(a.id, kids, now);
    if (requests.length) extra.requests = requests;
    let status: AgentStatus = 'idle';
    let waitingFor: string | undefined;
    let current: Activity | undefined;
    // Parado: conta desde o fim da última rodada (e não desde que a página abriu).
    let statusAt = lastRun?.finishedAt ? ms(lastRun.finishedAt, now) : ms(a.lastHeartbeatAt, now);
    if (run) {
      status = 'working';
      const info = run.issueId ? issueInfo.get(run.issueId) : undefined;
      const ref = info?.kind === 'task' ? info.identifier : '';
      // `ref` (o número puro) a janela de conversa compara com a tarefa à vista; `label` é o que aparece.
      const label = refLabel(run.issueId, ref);
      const reply = info?.kind === 'mine' ? tr('Respondendo a você') : info?.kind === 'other' ? tr('Respondendo a outra pessoa') : '';
      statusAt = ms(run.startedAt ?? run.createdAt, now);
      extra.chatRun = { state: run.status === 'queued' ? 'queued' : 'running', own: !!chat && chat.id === run.issueId, ref, ...(ref ? { label } : {}), at: statusAt };
      current = {
        id: `run:${run.id}`,
        kind: 'respond',
        icon: '⌨️',
        text: short(reply || (run.status === 'queued' ? (label ? tr('Na fila para a {0}', [label]) : tr('Na fila')) : label ? tr('Trabalhando na {0}', [label]) : tr('Trabalhando'))),
        ...(reply || (ref && info?.title) ? { detail: short(reply || info?.title || '', 300) } : {}),
        at: statusAt,
      };
    } else if (wait) {
      status = 'waiting';
      waitingFor = wait.reason;
      statusAt = wait.at;
      extra.waitUrl = wait.url;
      current = { id: `wait:${a.id}:${wait.at}`, kind: 'ask', icon: '✋', text: short(tr('Esperando você: {0}', [wait.reason])), ...(wait.detail ? { detail: short(wait.detail, 300) } : {}), at: wait.at };
    } else if (otherWait && !paused) {
      // 0.12.0: espera outra pessoa. Fica à toa no mapa, sem mão levantada e fora do "precisa de você" de quem abriu a
      // tela; a linha de baixo da lista diz quem ele espera.
      statusAt = otherWait.at;
      current = { id: `wait-other:${a.id}:${otherWait.at}`, kind: 'communicate', icon: '⏳', text: short(tr('Esperando {0}: {1}', [otherWho, otherWait.reason])), at: otherWait.at };
    } else if (paused) {
      // Pausado continua no mapa, como quem está à toa, com o aviso "Pausado" (clipville.paused). Se saísse do mapa
      // (estado "offline" do Habblaud), o painel dele não abriria, e é lá que se lê por que não dá para conversar.
      statusAt = ms(a.pausedAt ?? a.updatedAt, now);
    } else if (a.status === 'error') {
      // Erro não é pedido de decisão: o agente fica à toa, com um aviso vermelho próprio.
      const at = lastRun?.finishedAt ? ms(lastRun.finishedAt, now) : ms(a.updatedAt, now);
      const reason = (a.errorReason || lastRun?.error || '').trim();
      extra.error = { text: reason ? short(reason, 400) : tr('O Paperclip não registrou o motivo.'), at, url: extra.agentUrl };
      current = { id: `error:${a.id}:${at}`, kind: 'error', icon: '⚠️', text: tr('A última rodada deu erro'), ...(reason ? { detail: short(reason, 300) } : {}), at, error: true };
      statusAt = at;
    }
    if (!run && chatRun && ['failed', 'timed_out'].includes(chatRun.status)) {
      extra.chatRun = { state: 'failed', own: true, at: ms(chatRun.startedAt ?? chatRun.createdAt) };
    }
    // O cartão aparece mesmo com uma rodada em andamento. Com o agente pausado, ele aparece travado.
    if (wait?.card) extra.card = paused ? { ...wait.card, blocked: tr(PAUSED_BLOCK) } : wait.card;
    const phase = paused && status === 'idle' ? 'paused' : status;
    const prev = since.get(a.id);
    if (!prev || prev.status !== phase) since.set(a.id, { status: phase, at: statusAt });
    const recent = (actsOf.get(a.id) ?? []).slice(-RECENT_MAX);
    const last = recent.length ? recent[recent.length - 1] : undefined;
    const assigned = openIssues.filter((i) => i.assigneeAgentId === a.id);
    extra.commentable = assigned.map((i) => {
      const parentRef = parentRefOf(i.id);
      return { id: i.id, ref: i.identifier, ...(parentRef ? { parentRef } : {}), title: i.title, running: runs.some((r) => r.issueId === i.id && r.status === 'running') };
    });
    const tasks: TaskItem[] = assigned
      .slice(0, 8)
      .map((i) => ({
        id: i.identifier || i.id,
        title: short(`${refLabel(i.id, i.identifier)} · ${i.title}`, 90),
        status: i.status === 'in_progress' || i.status === 'in_review' || i.status === 'blocked' ? 'in_progress' : 'pending',
      }));
    const tok = tokens.get(a.id);
    if (tok) extra.tokens = tok;
    if (stat) {
      extra.apiValueUSD = stat.apiValue;
      if (runsPartial) extra.apiValuePartial = true;
    }
    if (billed.has(a.id)) extra.billedUSD = billed.get(a.id);
    if (run) extra.lastRun = { startedAt: ms(run.startedAt ?? run.createdAt, now), running: true };
    else if (lastRun) {
      const startedAt = ms(lastRun.startedAt ?? lastRun.createdAt, now);
      const running = lastRun.status === 'running' || lastRun.status === 'queued';
      extra.lastRun = {
        startedAt,
        ...(lastRun.finishedAt ? { durationMs: Math.max(0, ms(lastRun.finishedAt, startedAt) - startedAt) } : {}),
        ...(running ? { running } : {}),
        ...(lastRun.status === 'failed' || lastRun.status === 'timed_out' ? { failed: true } : {}),
      };
    }
    const today = tok?.find((t) => t.key === 'today');
    const name = a.name;
    const title = byAgent(config.titles, a) ?? a.title ?? roleLabel(a.role);
    // O boneco guardado (etapa 4). Sem ele, tudo sai como na 0.6.0: o sorteio pelo código do agente.
    const ch = characterOf(a.id);
    out.push({
      id: a.id,
      kind: 'main',
      ...(provider === 'codex' ? { provider } : {}),
      roomId: place.roomId,
      name,
      look: ch?.look ?? byAgent(config.looks, a) ?? 'm',
      role: title,
      // Linha de cima da lista: a tarefa. Linha de baixo (activity): o que está fazendo ou a última coisa que fez.
      title: current?.detail && status !== 'idle' ? current.detail : paused ? tr('Pausado no Paperclip') : tasks.length ? tasks[0].title : tr('Sem tarefa agora'),
      sessionId: a.id,
      account: acc.id,
      status,
      ...(waitingFor ? { waitingFor } : {}),
      activity: current ?? last ?? { id: `idle:${a.id}`, kind: 'done', icon: '☕', text: tr('Ainda não trabalhou'), at: ms(a.createdAt, now) },
      recent,
      tasks,
      ...(a.adapterConfig?.model ? { model: a.adapterConfig.model } : {}),
      startedAt: ms(a.createdAt, START),
      lastEventAt: Math.max(ms(a.lastHeartbeatAt ?? a.updatedAt, START), last?.at ?? 0),
      statusSince: since.get(a.id)!.at,
      stats: { toolCalls: 0, tokensIn: (today?.fresh ?? 0) + (today?.cached ?? 0), tokensOut: today?.out ?? 0, subagents: 0 },
      seed: ch?.seed ?? hash32(a.id),
      ...(ch?.parts ? { parts: ch.parts } : {}),
      // "Voltar ao sorteio" só aparece no editor de quem tem boneco guardado.
      ...(ch ? { custom: true as const } : {}),
      canMessage: false,
      ...(extra.card && !extra.card.blocked ? { permission: permissionOf(extra.card) } : {}),
      clipville: extra,
    });
    places.set(a.id, { ...place, name, account: acc.id });
  }

  // A ordem das salas que o mapa recebe na primeira vez: daqui em diante, mudar essa ordem pede recarregar a tela.
  if (shownRooms === null) shownRooms = roomOrder();

  // O uso do plano (0.9.0): a conta de assinatura do Claude ganha a marca `clipville` (o cartão aparece mesmo sem número
  // ainda) e, com um aviso de uso lido, as duas janelas. Medido há até 30 minutos, o cartão fica normal; depois,
  // acinzentado. As outras contas continuam "disabled" e sem cartão (o remendo de ui/usage.ts as deixa de fora).
  for (const a of list) {
    // 0.10.0: a conta do Codex, com o número do leitor de uso do Paperclip.
    const codexId = codexAccountOf(a);
    const codexAcc = codexId ? accounts.get(codexId) : undefined;
    if (codexId && codexAcc && !codexAcc.clipville) {
      const found = codexUsage.get(codexId);
      codexAcc.clipville = { note: codexNote(found, now), meter: true, ageText: 'Lido {0} no leitor de uso do Paperclip.', origin: 'leitor de uso do Paperclip' };
      if (found) {
        codexAcc.usage = {
          ...(found.fiveHour ? { fiveHour: { ...found.fiveHour } } : {}),
          ...(found.sevenDay ? { sevenDay: { ...found.sevenDay } } : {}),
          source: 'clipville',
          fetchedAt: found.fetchedAt,
        };
        codexAcc.usageStatus = now - found.fetchedAt <= USAGE_FRESH_MS ? 'ok' : 'stale';
      }
      continue;
    }
    const id = usageAccountOf(a);
    const acc = id ? accounts.get(id) : undefined;
    if (!id || !acc || acc.clipville) continue;
    // 0.9.1: vale o número mais novo, do medidor do escritório ou da rodada de um agente.
    const fromRun = runUsageOf(id);
    const fromMeter = meterOf(id);
    const found = fromMeter && (!fromRun || fromMeter.fetchedAt >= fromRun.fetchedAt) ? fromMeter : fromRun;
    acc.clipville = found && found === fromMeter ? { note: meterNote(found, now), meter: true } : { note: usageNote(fromRun, now) };
    // 0.10.0: o medidor da extensão tentou e falhou depois do número mostrado: a dica diz por quê.
    const st = meterStatusOf(id);
    if (st?.state === 'error' && (!found || (st.at ?? 0) > found.fetchedAt)) {
      acc.clipville.note = `${acc.clipville.note} ${tr('O medidor não conseguiu medir agora: {0}', [meterErrorText(st.code)])}`;
    }
    if (!found) continue;
    acc.usage = {
      ...(found.fiveHour ? { fiveHour: { ...found.fiveHour } } : {}),
      ...(found.sevenDay ? { sevenDay: { ...found.sevenDay } } : {}),
      source: 'clipville',
      fetchedAt: found.fetchedAt,
    };
    acc.usageStatus = now - found.fetchedAt <= USAGE_FRESH_MS ? 'ok' : 'stale';
  }

  // As contas entram no retrato para o selo ter nome e cor e, as de assinatura do Claude, para o cartão de uso do topo.
  const snap: OfficeSnapshot = {
    rev: 0,
    serverTime: now,
    rooms: [...rooms.values()].sort((x, y) => x.slot - y.slot),
    agents: out,
    accounts: [...accounts.values()],
    meta: {
      demo: false,
      sources: [{ label: 'paperclip', path: company?.name ?? 'Paperclip', sessions: out.filter((a) => a.status !== 'offline').length, ok: !lastError, ...(lastError ? { error: lastError } : {}) }],
      startedAt: START,
      version: VERSION,
      terminal: false,
      messages: false,
    },
  };
  return { snap, places };
}

// ------------------------------------------------------------------ o stream falso (/api/stream)

const ES_CONNECTING = 0;
const ES_OPEN = 1;
const ES_CLOSED = 2;

class ClipvilleEventSource extends EventTarget {
  static readonly CONNECTING = ES_CONNECTING;
  static readonly OPEN = ES_OPEN;
  static readonly CLOSED = ES_CLOSED;
  readonly CONNECTING = ES_CONNECTING;
  readonly OPEN = ES_OPEN;
  readonly CLOSED = ES_CLOSED;
  readyState = ES_CONNECTING;
  readonly url: string;
  readonly withCredentials = false;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;

  constructor(url: string | URL) {
    super();
    this.url = new URL(String(url), document.baseURI).href;
    const path = new URL(this.url).pathname;
    if (path === '/api/stream') hub.add(this);
    // Terminal, terminal interativo e cidade online não existem no Clipville: o stream desiste na hora.
    else setTimeout(() => this.fail(), 0);
  }

  close(): void {
    this.readyState = ES_CLOSED;
    hub.remove(this);
  }

  /** Entrega um evento nomeado (snapshot, feed, notice) com o JSON em `data`. */
  send(type: string, data: unknown): void {
    if (this.readyState !== ES_OPEN) return;
    const ev = new MessageEvent(type, { data: JSON.stringify(data) });
    this.dispatchEvent(ev);
  }

  open(): void {
    if (this.readyState !== ES_CONNECTING) return;
    this.readyState = ES_OPEN;
    const ev = new Event('open');
    this.onopen?.(ev);
    this.dispatchEvent(ev);
  }

  fail(): void {
    if (this.readyState === ES_CLOSED) return;
    this.readyState = ES_CLOSED;
    hub.remove(this);
    const ev = new Event('error');
    this.onerror?.(ev);
    this.dispatchEvent(ev);
  }
}

const hub = (() => {
  const streams = new Set<ClipvilleEventSource>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let rev = 0;
  let lastKey = '';
  let current: OfficeSnapshot | null = null;
  let places = new Map<string, Place & { name: string; account: string }>();
  const feed: FeedItem[] = [];
  const sentFeed = new Set<string>();
  const statusSeen = new Map<string, AgentStatus>();
  const errorSeen = new Map<string, number>();
  let failures = 0;
  /** Uma resposta saiu durante uma leitura: lê de novo logo que ela acabar. */
  let kickAgain = false;
  /** Avisos pedidos antes do primeiro retrato. */
  const early: Notice[] = [];

  function schedule(delay: number): void {
    if (timer) clearTimeout(timer);
    timer = streams.size ? setTimeout(() => void tick(), delay) : null;
  }

  function broadcast(type: string, data: unknown): void {
    for (const s of streams) s.send(type, data);
  }

  function notices(snap: OfficeSnapshot, first: boolean): Notice[] {
    const out: Notice[] = [];
    // A resposta que chegou com a tarefa à vista na janela já foi vista: não avisa depois que a janela fechar.
    for (const i of unreadTasks) if (i.id === openTaskId) taskSeen.set(i.id, i.lastExternalCommentAt ?? '');
    for (const a of snap.agents) {
      const prev = statusSeen.get(a.id);
      statusSeen.set(a.id, a.status);
      const errAt = a.clipville?.error?.at ?? 0;
      const errPrev = errorSeen.get(a.id) ?? 0;
      errorSeen.set(a.id, errAt);
      const chat = a.clipville?.chat;
      const oldChat = chatSeen.get(a.id);
      if (chat) chatSeen.set(a.id, chat);
      const replies = (a.clipville?.taskReplies ?? []).filter((r) => taskSeen.get(r.id) !== r.at);
      for (const r of replies) taskSeen.set(r.id, r.at);
      const quiet = !!chat?.unread && quietChats.delete(a.id);
      if (first) continue;
      if (a.id !== openChatAgent && !quiet && chat?.unread && (chat.unread > (oldChat?.unread ?? 0) || chat.lastExternalAt !== oldChat?.lastExternalAt)) {
        out.push({ id: `cv-chat-${a.id}-${snap.serverTime}`, level: 'alert', text: tr('{0} respondeu', [a.name]), agentId: a.id, roomId: a.roomId, at: snap.serverTime });
      }
      for (const r of replies) {
        out.push({ id: `cv-task-${r.id}-${snap.serverTime}`, level: 'alert', text: short(tr('{0} respondeu na {1}', [a.name, r.label]), 120), agentId: a.id, roomId: a.roomId, at: snap.serverTime });
      }
      if (errAt && errAt !== errPrev) {
        out.push({ id: `cv-erro-${a.id}-${errAt}`, level: 'warn', text: short(`⚠️ ${tr('{0}: a última rodada deu erro', [a.name])}`, 120), agentId: a.id, roomId: a.roomId, at: snap.serverTime });
      }
      if (prev === a.status) continue;
      if (a.status === 'waiting') {
        out.push({ id: `cv-${a.id}-${snap.serverTime}`, level: 'alert', text: short(`✋ ${tr('{0} precisa de você: {1}', [a.name, a.waitingFor ?? tr('responder')])}`, 120), agentId: a.id, roomId: a.roomId, at: snap.serverTime });
      } else if (prev === 'working' && a.status === 'idle' && !errAt) {
        out.push({ id: `cv-${a.id}-${snap.serverTime}`, level: 'success', text: short(`✅ ${tr('{0} terminou a rodada', [a.name])}`, 120), agentId: a.id, roomId: a.roomId, at: snap.serverTime });
      }
    }
    return out;
  }

  const chatSeen = new Map<string, NonNullable<ClipvilleAgentExtra['chat']>>();

  function newFeed(): FeedItem[] {
    const fresh: FeedItem[] = [];
    for (const a of activity) {
      if (sentFeed.has(a.id)) continue;
      const who = agentOf(a);
      const place = who ? places.get(who) : undefined;
      const act = place ? activityOf(a) : null;
      sentFeed.add(a.id);
      if (!who || !place || !act) continue;
      fresh.push({ id: a.id, agentId: who, roomId: place.roomId, agentName: place.name, roomName: place.roomName, account: place.account, activity: act });
    }
    return fresh;
  }

  /** Monta o retrato com os dados já lidos e manda para a tela, se mudou. */
  function publish(): void {
    const now = Date.now();
    const built = build(now);
    places = built.places;
    const first = current === null;
    const { rev: _r, serverTime: _t, ...rest } = built.snap;
    const key = JSON.stringify(rest);
    if (key !== lastKey || first) {
      lastKey = key;
      current = { ...built.snap, rev: ++rev };
      for (const s of streams) s.open();
      broadcast('snapshot', current);
      notices(current, first).forEach((n) => broadcast('notice', n));
      // Avisos pedidos antes de a tela abrir (a configuração que não veio, o escritório reorganizado).
      early.splice(0).forEach((n) => broadcast('notice', n));
    } else {
      // Nada mudou, mas um stream novo (depois de uma queda) ainda espera o primeiro retrato para abrir.
      for (const s of streams) {
        if (s.readyState !== ES_CONNECTING) continue;
        s.open();
        s.send('snapshot', current);
      }
    }
    const fresh = newFeed();
    if (fresh.length) {
      feed.push(...fresh);
      feed.splice(0, Math.max(0, feed.length - 200));
      broadcast('feed', first ? fresh.slice(-FEED_FIRST) : fresh);
    }
  }

  async function tick(): Promise<void> {
    timer = null;
    if (busy) return;
    busy = true;
    try {
      await refresh();
      failures = 0;
      publish();
    } catch (err) {
      failures++;
      loginExpired = err instanceof LoginExpired;
      lastError = err instanceof Error ? err.message : String(err);
      console.warn('[clipville] não consegui ler o Paperclip:', lastError);
      // Sem dado nenhum ainda, falhando seguido ou com o login vencido: derruba os streams e a tela mostra o aviso.
      if (!current || failures >= 3 || loginExpired) for (const s of [...streams]) s.fail();
      window.dispatchEvent(new Event('clipville:state'));
    } finally {
      busy = false;
      schedule(kickAgain ? 0 : document.visibilityState === 'hidden' ? POLL_HIDDEN_MS : POLL_MS);
      kickAgain = false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && streams.size && !busy) schedule(0);
  });

  return {
    add(s: ClipvilleEventSource): void {
      streams.add(s);
      // O stream novo só abre depois de uma leitura que deu certo (em `tick`): assim, depois de uma queda, a tela
      // continua em "Reconectando…" até o Paperclip responder de verdade.
      if (!timer && !busy) schedule(0);
    },
    remove(s: ClipvilleEventSource): void {
      streams.delete(s);
      if (!streams.size && timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    snapshot: (): OfficeSnapshot | null => current,
    /** Lê o Paperclip de novo agora, por inteiro (depois de uma resposta, para o cartão sumir na hora). */
    kick(): void {
      forceFull = true;
      if (busy) kickAgain = true;
      else schedule(0);
    },
    /**
     * Manda um retrato novo agora, com os dados já lidos, sem ler o Paperclip (etapa 4: o boneco salvo aparece na hora,
     * e não depois de uma leitura inteira, de 1 a 2 segundos). Com uma leitura em andamento, não precisa: o retrato dela
     * já sai com o que mudou aqui na memória.
     */
    redraw(): void {
      if (!current || busy) return;
      try {
        publish();
      } catch {
        // Não deu para montar com o que havia: lê tudo de novo, como antes.
        forceFull = true;
        schedule(0);
      }
    },
    /** Um aviso no canto da tela (o resultado de uma resposta). Antes de a tela abrir, ele espera o primeiro retrato. */
    notify(n: Omit<Notice, 'id' | 'at'>): void {
      const at = Date.now();
      const notice: Notice = { ...n, id: `cv-resp-${at}-${Math.random().toString(36).slice(2, 8)}`, at };
      if (current) broadcast('notice', notice);
      else early.push(notice);
    },
  };
})();

// ------------------------------------------------------------------ histórico: "Meu dia" e linha do tempo (etapa 6)
// O painel "Meu dia" e a linha do tempo do Habblaud pedem /api/stats, /api/stats/days, /api/timeline/days e
// /api/timeline/<dia>. As respostas são montadas aqui, na hora, pelo history.ts, com o histórico do Paperclip lido com
// o login de quem abriu a página:
// - as rodadas: a lista que o refreshStats já lê (as últimas 1.000), mais as em andamento (live-runs);
// - as aprovações (todas), as tarefas (a lista padrão, da mais recente para trás, só até a véspera do dia pedido) e os
//   cartões das tarefas que tocam o dia pedido ou a véspera, mais os das tarefas abertas e das conversas de quem abriu;
// - o cobrado de cada agente no dia.
// Tudo por GET e guardado só na memória da página: o que vale para hoje é relido depois de 60 s; um dia passado, não.
// Para listar os dias, a ponte não lê os cartões de todas as tarefas: usa as rodadas, as aprovações e os cartões que já
// leu (um dia com espera quase sempre tem rodada também).

const HISTORY_TTL_MS = 60_000;
/** A lista de tarefas, de 100 em 100, no máximo 1.000. */
const ISSUE_PAGE = 100;
const ISSUE_PAGES_MAX = 10;
/** Quantas listas de cartões são lidas ao mesmo tempo. */
const CARD_READS_AT_ONCE = 6;
// Em minúsculas e sem ponto, como os erros do servidor do Habblaud: o painel mostra entre parênteses.
const RUNS_UNREADABLE = 'não consegui ler as rodadas no Paperclip';

let histApprovals: { at: number; list: PcApproval[] } | null = null;
let histIssues: { at: number; from: number; complete: boolean; list: PcIssue[] } | null = null;
/** O cobrado por agente em cada dia (pelo começo do dia). null: o Paperclip recusou a leitura de custo. */
const histBilled = new Map<number, { at: number; byAgent: Map<string, number> | null }>();

const closedIssue = (i: PcIssue): boolean => i.status === 'done' || i.status === 'cancelled';

/** As rodadas para o histórico, com o estado mais novo das que estão em andamento. null: não deu para ler. */
async function historyRuns(): Promise<PcRun[] | null> {
  if (!runList) {
    // A leitura dos números ainda não trouxe a lista (ou falhou): tenta uma vez aqui (é o "Tentar de novo" do painel).
    const list = await soft(pc<PcRun[]>(`${base()}/heartbeat-runs?limit=${RUNS_MAX}&summary=true`));
    if (Array.isArray(list)) runList = list;
  }
  if (!runList) return null;
  const byId = new Map(runList.map((r) => [r.id, r]));
  for (const r of runs) byId.set(r.id, { ...byId.get(r.id), ...r });
  return [...byId.values()];
}

async function readApprovals(now: number): Promise<PcApproval[]> {
  if (!histApprovals || now - histApprovals.at > HISTORY_TTL_MS) {
    const list = await soft(pc<PcApproval[]>(`${base()}/approvals`));
    if (Array.isArray(list)) histApprovals = { at: now, list };
  }
  return histApprovals?.list ?? [];
}

/** As tarefas mudadas desde `from`, da mais recente para a mais antiga (a lista padrão, de página em página). */
async function readIssues(from: number, now: number): Promise<PcIssue[]> {
  const c = histIssues;
  if (c && now - c.at <= HISTORY_TTL_MS && (c.complete || c.from <= from)) return c.list;
  const list: PcIssue[] = [];
  let complete = false;
  for (let page = 0; page < ISSUE_PAGES_MAX; page++) {
    const rows = await soft(pc<PcIssue[]>(`${base()}/issues?sortField=updated&sortDir=desc&limit=${ISSUE_PAGE}&offset=${page * ISSUE_PAGE}`));
    // Falhou no meio: fica o que já havia, sem guardar (o próximo pedido tenta de novo).
    if (!Array.isArray(rows)) return c?.list ?? list;
    list.push(...rows);
    if (rows.length < ISSUE_PAGE) {
      complete = true;
      break;
    }
    if (ms(rows[rows.length - 1].updatedAt, 0) < from) break;
  }
  histIssues = { at: now, from, complete, list };
  return list;
}

/** Lê os cartões que faltam (aos poucos). Os de tarefa fechada valem até a página fechar; os de tarefa aberta, 60 s. */
async function readCards(issues: PcIssue[], now: number): Promise<void> {
  const want = new Map<string, PcIssue>();
  for (const i of issues) {
    const c = histCards.get(i.id);
    if (!c || (!(closedIssue(c.issue) && closedIssue(i)) && now - c.at > HISTORY_TTL_MS)) want.set(i.id, i);
  }
  const list = [...want.values()];
  for (let k = 0; k < list.length; k += CARD_READS_AT_ONCE) {
    await Promise.all(
      list.slice(k, k + CARD_READS_AT_ONCE).map(async (i) => {
        const cards = await soft(pc<PcInteraction[]>(`/api/issues/${encodeURIComponent(i.id)}/interactions`));
        if (Array.isArray(cards)) histCards.set(i.id, { at: now, list: cards, issue: i, chat: !!i.conversationAgentId });
      }),
    );
  }
}

/** O cobrado de cada agente no dia [start, end). null: sem permissão de custo (ou a leitura falhou agora). */
async function readBilled(start: number, end: number, today: boolean, now: number): Promise<Map<string, number> | null> {
  const c = histBilled.get(start);
  if (c && (!today || now - c.at <= HISTORY_TTL_MS)) return c.byAgent;
  // O `to` do Paperclip inclui o próprio instante: o fim do dia menos 1 ms.
  const q = `from=${encodeURIComponent(new Date(start).toISOString())}&to=${encodeURIComponent(new Date(end - 1).toISOString())}`;
  try {
    const rows = await pc<PcCost[]>(`${base()}/costs/by-agent?${q}`);
    const byAgent = new Map<string, number>();
    for (const r of Array.isArray(rows) ? rows : []) byAgent.set(r.agentId, num(r.costCents) / 100);
    histBilled.set(start, { at: now, byAgent });
    return byAgent;
  } catch (err) {
    if (err instanceof LoginExpired) throw err;
    // Sem permissão de custo: o traço, guardado. Outra falha: o traço desta vez, e lê de novo no próximo pedido.
    if (err instanceof WriteError && err.status === 403) histBilled.set(start, { at: now, byAgent: null });
    return null;
  }
}

/** O motivo de um cartão, com as mesmas frases da mão levantada no mapa (pendingByAgent). */
function cardReason(it: PcInteraction, ref: string): string {
  const onRef = (pt: string, ptRef: string): string => (ref ? tr(ptRef, [ref]) : tr(pt));
  if (it.kind === 'ask_user_questions') {
    const questions = questionsOf((it.payload ?? {}) as Record<string, unknown>);
    return questions && questions.length > 1 ? onRef('responder perguntas', 'responder perguntas na {0}') : onRef('responder uma pergunta', 'responder uma pergunta na {0}');
  }
  if (it.kind === 'request_confirmation') return onRef('confirmar um pedido', 'confirmar um pedido na {0}');
  return onRef('ver um pedido', 'ver um pedido na {0}');
}

/** Os pedidos de agente a uma pessoa: os cartões já lidos e as aprovações. `fresh`: as tarefas recém-lidas. */
function historyWaits(approvalList: readonly PcApproval[], fresh: ReadonlyMap<string, PcIssue>): HWait[] {
  const out: HWait[] = [];
  for (const [issueId, c] of histCards) {
    // Só as conversas de quem abriu a página (as de outra pessoa, ela nem lê).
    if (c.chat && c.issue.conversationUserId !== me) continue;
    const issue = fresh.get(issueId) ?? c.issue;
    const ref = issue.identifier || refOf(issueId);
    for (const it of c.list) {
      if (!it?.createdByAgentId) continue;
      const start = ms(it.createdAt, NaN);
      if (!Number.isFinite(start)) continue;
      let end: number | undefined;
      if (it.status !== 'pending') end = ms(it.resolvedAt ?? it.dismissedAt ?? it.updatedAt, start);
      // Pedido esquecido numa tarefa que já fechou: o mapa não levanta mais a mão por ele, e a espera acaba ali.
      else if (closedIssue(issue)) end = ms(issue.cancelledAt ?? issue.completedAt ?? issue.updatedAt, start);
      out.push({
        id: it.id,
        agentId: it.createdByAgentId,
        kind: it.kind === 'ask_user_questions' ? 'question' : it.kind === 'request_confirmation' ? 'confirm' : 'other',
        ...(ref ? { issueRef: ref } : {}),
        ...(c.chat ? { inChat: true } : {}),
        start,
        ...(end !== undefined ? { end } : {}),
        reason: cardReason(it, ref),
      });
    }
  }
  for (const ap of approvalList) {
    if (!ap.requestedByAgentId) continue;
    const start = ms(ap.createdAt, NaN);
    if (!Number.isFinite(start)) continue;
    const end = ap.status === 'pending' ? undefined : ms(ap.decidedAt ?? ap.updatedAt, start);
    out.push({
      id: ap.id,
      agentId: ap.requestedByAgentId,
      kind: 'approval',
      start,
      ...(end !== undefined ? { end } : {}),
      reason: approvalOf(ap)?.publishes ? tr('aprovar uma publicação') : tr('aprovar um pedido'),
    });
  }
  return out;
}

function historyRun(r: PcRun): HRun {
  const info = r.issueId ? issueInfo.get(r.issueId) : undefined;
  const createdAt = ms(r.createdAt, 0);
  const out: HRun = { id: r.id, agentId: r.agentId, status: r.status, createdAt, fresh: num(r.inputTokens), cached: num(r.cachedInputTokens), out: num(r.outputTokens), costUsd: num(r.costUsd) };
  if (r.issueId) out.issueId = r.issueId;
  if (r.startedAt) out.startedAt = ms(r.startedAt, createdAt);
  if (r.finishedAt) out.finishedAt = ms(r.finishedAt, out.startedAt ?? createdAt);
  if (info?.kind) out.issueKind = info.kind;
  if (info?.kind === 'task' && info.identifier) out.label = refLabel(r.issueId);
  return out;
}

/**
 * Tarefa que um agente criou a partir de uma conversa com uma pessoa (desde a 0.8.2): ela conta como pedido dessa pessoa.
 * O Paperclip guarda a conversa de origem em `originIssueId`, e a tarefa nascida de conversa fica sem tarefa-mãe (por
 * desenho do Paperclip); as etapas que o agente cria para o time apontam para o pedido e têm tarefa-mãe.
 */
const chatOrigin = (i: PcIssue): string | null =>
  i.createdByAgentId && !i.parentId && i.originIssueId ? i.originIssueId : null;

function historyTasks(list: readonly PcIssue[]): HTask[] {
  const fromChat = (i: PcIssue): boolean => {
    const origin = chatOrigin(i);
    const kind = origin ? issueInfo.get(origin)?.kind : undefined;
    return kind === 'mine' || kind === 'other';
  };
  return list
    .filter((i) => !i.conversationAgentId)
    .map((i) => ({
      id: i.id,
      createdAt: ms(i.createdAt, 0),
      ...(i.completedAt ? { completedAt: ms(i.completedAt, 0) } : {}),
      byPerson: (!!i.createdByUserId && !i.createdByAgentId) || fromChat(i),
      ...(i.assigneeAgentId ? { assigneeAgentId: i.assigneeAgentId } : {}),
    }));
}

/** Os agentes visíveis, com a sala e a conta de hoje. */
function historyAgents(): HAgent[] {
  return visibleAgents().map((a) => {
    const place = placeOf(a);
    const acc = accountOf(a);
    return { id: a.id, name: a.name, createdAt: ms(a.createdAt, 0), roomId: place.roomId, roomName: place.roomName, accountId: acc.id, account: { name: acc.name, short: acc.short, color: acc.color } };
  });
}

/** Tudo o que o history.ts precisa para montar o dia `day`. null: as rodadas não puderam ser lidas. */
async function dayInput(day: string, tz: string, now: number, withBilled: boolean): Promise<HistoryInput | null> {
  const list = await historyRuns();
  if (!list) return null;
  const { start, end } = dayRange(day, tz);
  // A véspera também: o pedido que começou ontem e entrou pelo dia pedido, e o estado de cada um no começo do dia.
  const from = dayRange(addDays(day, -1), tz).start;
  const [approvalList, issueList] = await Promise.all([readApprovals(now), readIssues(from, now)]);
  for (const i of issueList) rememberIssue(i);
  // A conversa de origem de cada tarefa criada por agente no período: a lista de tarefas não traz as conversas, e a que
  // a tela ainda não conhece é lida uma vez (a conversa é aberta na empresa; só responder nela é de quem conversa).
  const origins = new Set<string>();
  for (const i of issueList) {
    const origin = chatOrigin(i);
    if (origin && ms(i.createdAt, 0) >= from && ms(i.createdAt, 0) < end && needIssue(origin)) origins.add(origin);
  }
  await Promise.all([...origins].slice(0, 20).map(async (id) => {
    issueTried.add(id);
    const o = await soft(pc<PcIssue>(`/api/issues/${encodeURIComponent(id)}`));
    if (o?.id) rememberIssue(o);
  }));
  const touching = issueList.filter((i) => ms(i.createdAt, 0) < end && ms(i.updatedAt, 0) >= from);
  await readCards([...touching, ...openIssues, ...myChats.values()], now);
  const input: HistoryInput = {
    agents: historyAgents(),
    runs: list.map(historyRun),
    runsFull: (runList?.length ?? 0) >= RUNS_MAX,
    waits: historyWaits(approvalList, new Map(issueList.map((i) => [i.id, i]))),
    tasks: historyTasks(issueList),
    general: { roomId: GENERAL_ID, roomName: generalName() },
  };
  if (withBilled) input.billed = await readBilled(start, end, day === dayKeyOf(now, tz), now);
  return input;
}

/** O que a lista de dias precisa: as rodadas, as aprovações e os cartões já lidos. */
async function daysInput(now: number): Promise<Pick<HistoryInput, 'agents' | 'runs' | 'runsFull' | 'waits'> | null> {
  const list = await historyRuns();
  if (!list) return null;
  const approvalList = await readApprovals(now);
  return { agents: historyAgents(), runs: list.map(historyRun), runsFull: (runList?.length ?? 0) >= RUNS_MAX, waits: historyWaits(approvalList, new Map()) };
}

/** O fuso e o dia pedidos ao "Meu dia", validados como o Habblaud valida (server/http/stats.ts). */
function statsQuery(url: URL, now: number): { ok: true; day: string; tz: string } | { ok: false; status: number; error: string } {
  const tz = canonicalTimeZone(timeZoneOf(url)) ?? systemTimeZone();
  const today = dayKeyOf(now, tz);
  const day = url.searchParams.get('day') ?? today;
  if (!parseDayKey(day)) return { ok: false, status: 400, error: tr('dia inválido: use AAAA-MM-DD (ex.: 2026-10-08)') };
  if (day > today) return { ok: false, status: 400, error: tr('dia no futuro') };
  if (day < addDays(today, -RETENTION_DAYS)) return { ok: false, status: 404, error: tr('o Clipville mostra só os últimos {0} dias', [RETENTION_DAYS]) };
  return { ok: true, day, tz };
}

const TIMELINE_DAY_PATH = /^\/api\/timeline\/([^/]+)$/;

/** As rotas do "Meu dia" e da linha do tempo; null quando o endereço não é uma delas. */
async function historyRoute(p: string, url: URL): Promise<Response | null> {
  if (p !== '/api/stats' && p !== '/api/stats/days' && !TIMELINE_DAY_PATH.test(p)) return null;
  const now = Date.now();
  try {
    if (p === '/api/stats') {
      const q = statsQuery(url, now);
      if (!q.ok) return json({ error: q.error }, q.status);
      const input = await dayInput(q.day, q.tz, now, true);
      if (!input) return json({ error: tr(RUNS_UNREADABLE) }, 502);
      return json({ source: 'real', demoAvailable: false, today: dayKeyOf(now, q.tz), serverTime: now, stats: buildDay(input, q.day, q.tz, now) });
    }
    if (p === '/api/stats/days') {
      const tz = canonicalTimeZone(timeZoneOf(url)) ?? systemTimeZone();
      const input = await daysInput(now);
      if (!input) return json({ error: tr(RUNS_UNREADABLE) }, 502);
      return json({ tz, today: dayKeyOf(now, tz), days: listDays(input, tz, now), demoAvailable: false });
    }
    // A linha do tempo não manda o fuso: o dia dela é o do navegador (client/src/ui/timelapse.ts).
    const tz = systemTimeZone();
    if (p === '/api/timeline/days') {
      const input = await daysInput(now);
      if (!input) return json({ error: tr(RUNS_UNREADABLE) }, 502);
      const days = listDays(input, tz, now, false).map((day) => {
        const { start, end } = dayRange(day, tz);
        return { day, bytes: 0, from: start, to: Math.min(end - 1_000, now) };
      });
      return json({ recording: true, days });
    }
    const day = TIMELINE_DAY_PATH.exec(p)?.[1] ?? '';
    if (!parseDayKey(day)) return json({ error: tr('dia inválido: use AAAA-MM-DD') }, 400);
    const input = await dayInput(day, tz, now, false);
    if (!input) return json({ error: tr(RUNS_UNREADABLE) }, 502);
    if (!listDays(input, tz, now, false).includes(day)) return json({ error: tr('nada gravado neste dia') }, 404);
    // Na reprodução, os cartões de uso somem (0.9.0): o retrato reproduzido traz as contas, e o número de agora, com a
    // hora de outro momento, enganaria. Sem número e sem a marca da ponte, a conta não ganha cartão.
    const snap = hub.snapshot();
    const accounts = (snap?.accounts ?? []).map(({ usage: _usage, clipville: _clip, ...a }) => ({ ...a, usageStatus: 'disabled' as const }));
    const text = buildTimeline(input, day, tz, now, { rooms: snap?.rooms ?? [], agents: snap?.agents ?? [], accounts });
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
  } catch (err) {
    if (err instanceof LoginExpired) return json({ error: tr('seu login venceu: recarregue a página') }, 401);
    console.warn('[clipville] não consegui montar o histórico:', err);
    return json({ error: tr(RUNS_UNREADABLE) }, 502);
  }
}

// ------------------------------------------------------------------ as rotas REST do Habblaud

const ACCESS: AccessInfo ={ remote: false, local: false, permissions: false, messages: false, terminal: false, spawn: false, world: false };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

function timeZoneOf(url: URL): string {
  const tz = url.searchParams.get('tz') ?? '';
  return tz && isValidTimeZone(tz) ? tz : systemTimeZone();
}

async function agentDetail(id: string): Promise<Response> {
  const agent = hub.snapshot()?.agents.find((a) => a.id === id);
  if (!agent) return json({ error: tr('Agente desconhecido: ele saiu do escritório?') }, 404);
  let history = agent.recent;
  try {
    const acts = await pc<PcActivity[]>(`${base()}/activity?agentId=${encodeURIComponent(id)}&limit=200`);
    const own = Array.isArray(acts) ? acts : [];
    harvestIssues(own);
    // As respostas da pessoa não vêm na lista do agente (o Paperclip as registra em nome de quem clicou): entram as da
    // janela geral que são deste agente.
    const seen = new Set(own.map((x) => x.id));
    const list = [...own, ...activity.filter((x) => !seen.has(x.id) && agentOf(x) === id)].sort(byTime);
    history = list
      .map(activityOf)
      .filter((x): x is Activity => !!x)
      .slice(-200);
  } catch {
    // fica o `recent`
  }
  const detail: AgentDetail = { agent, history };
  return json(detail);
}

/**
 * Renomear uma sala pelo mapa (botão direito, ou o lápis no painel da sala): o Habblaud manda { id, name } para
 * /api/rooms/rename, e aqui isso vira uma gravação da configuração com o nome trocado (na sala geral, o
 * `fallbackRoom`). O processo de fundo confere de novo quem pode e o formato.
 */
async function renameRoom(body: unknown): Promise<Response> {
  const b = (body && typeof body === 'object' ? body : {}) as { id?: unknown; name?: unknown };
  const id = typeof b.id === 'string' ? b.id : '';
  const name = cleanText(typeof b.name === 'string' ? b.name : '');
  if (!canEdit) return json({ error: tr('Só o dono ou um administrador da empresa muda o escritório') }, 403);
  if (!name) return json({ error: tr('A sala precisa de um nome') }, 400);
  if ([...name].length > LIMITS.roomName) return json({ error: tr('O nome da sala passa de {0} letras.', [LIMITS.roomName]) }, 400);
  const next = structuredClone(config);
  const rooms = next.rooms ?? [];
  const room = rooms.find((r) => roomSnapId(r.id) === id);
  if (!room && id !== GENERAL_ID) return json({ error: tr('Esta sala não está mais no escritório.') }, 404);
  const others = [...rooms.filter((r) => r !== room).map((r) => r.name), ...(room ? [generalName()] : [])];
  if (others.some((n) => sameName(n, name))) return json({ error: tr('Já existe uma sala com esse nome.') }, 409);
  if (room) room.name = name;
  else next.fallbackRoom = name;
  const r = await clipvilleOfficeSave(next, configRev);
  if (r.ok) return json({ ok: true });
  return json({ error: officeErrorText(r) }, r.code === 'forbidden' ? 403 : 409);
}

type CharacterResult = { ok?: boolean; code?: string; msg?: string; args?: unknown[]; rev?: number; items?: unknown } | null;

/**
 * Uma gravação de bonecos no processo de fundo; deu certo, o mapa novo passa a valer na hora: a tela redesenha com os
 * dados já lidos, porque boneco não muda nada no Paperclip (não precisa ler tudo de novo).
 */
async function characterAction(action: 'save-character' | 'reset-character' | 'replace-characters', params: Record<string, unknown>): Promise<CharacterResult | 'login' | 'network'> {
  let r: CharacterResult;
  try {
    r = await pluginCall<CharacterResult>('actions', action, params);
  } catch (err) {
    if (err instanceof LoginExpired) {
      loginExpired = true;
      window.dispatchEvent(new Event('clipville:state'));
      return 'login';
    }
    return 'network';
  }
  if (!r || typeof r !== 'object') return 'network';
  if (r.ok) {
    applyCharacters({ rev: r.rev, items: r.items }, true);
    hub.redraw();
  } else if (r.code === 'forbidden') void checkEdit(true);
  return r;
}

/**
 * O editor do Habblaud grava o boneco aqui: PUT /api/agents/:id/character com { seed, look, parts } (o `name` que o
 * editor manda é ignorado: o nome é o do agente no Paperclip) e DELETE para "Voltar ao sorteio". O processo de fundo
 * confere de novo quem pode e o formato. O editor mostra o texto de `error` quando não dá certo.
 */
async function characterRoute(rawId: string, method: 'PUT' | 'DELETE', body: unknown): Promise<Response> {
  let agentId: string | null;
  try {
    agentId = cleanAgentKey(decodeURIComponent(rawId));
  } catch {
    agentId = null;
  }
  if (!agentId) return json({ error: tr('Agente desconhecido: ele saiu do escritório?') }, 404);
  if (!canEdit) return json({ error: tr('Só o dono ou um administrador da empresa muda o escritório') }, 403);
  const name = agents.find((a) => a.id === agentId)?.name ?? agentId;
  // A frase de erro do formato cita o agente pelo código; aqui ela sai com o nome.
  const sentence = (msg: string, args: unknown[] = []): string => tr(msg, args.map((x, i) => (i === 0 && x === agentId ? name : x)));
  let params: Record<string, unknown> = { agentId };
  if (method === 'PUT') {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const character: Record<string, unknown> = {};
    for (const k of ['seed', 'look', 'parts']) if (b[k] !== undefined) character[k] = b[k];
    // Confere antes de mandar só para avisar mais rápido: quem decide é o processo de fundo.
    const clean = cleanCharacter(character, agentId);
    if (!clean.ok) return json({ error: sentence(clean.msg, clean.args) }, 400);
    params = { agentId, character: clean.character };
  }
  const r = await characterAction(method === 'PUT' ? 'save-character' : 'reset-character', params);
  if (r === 'login') return json({ error: tr('Seu login venceu. Recarregue a página para entrar de novo.') }, 401);
  if (r !== 'network' && r?.ok) return json({ ok: true });
  if (r !== 'network' && r?.code === 'forbidden') return json({ error: tr('Só o dono ou um administrador da empresa muda o escritório') }, 403);
  if (r !== 'network' && r?.code === 'invalid') return json({ error: r.msg ? sentence(r.msg, r.args) : tr('Não consegui salvar o boneco. Tente de novo.') }, 400);
  if (r !== 'network' && r?.code === 'too_many') return json({ error: tr('O escritório já tem {0} bonecos salvos. Volte algum ao sorteio antes de salvar outro.', [CHARACTER_LIMITS.items]) }, 409);
  return json({ error: tr('Não consegui salvar o boneco. Tente de novo.') }, 502);
}

const CHARACTER_PATH = /^\/api\/agents\/([^/]+)\/character$/;

async function route(method: string, url: URL, body?: unknown): Promise<Response> {
  const p = url.pathname;
  if (method === 'POST' && p === '/api/rooms/rename') return renameRoom(body);
  const character = CHARACTER_PATH.exec(p);
  if (character && (method === 'PUT' || method === 'DELETE')) return characterRoute(character[1], method, body);
  if (method === 'GET' || method === 'HEAD') {
    if (p === '/api/access') return json(ACCESS);
    if (p === '/api/health') return json({ ok: true });
    const m = /^\/api\/agents\/([^/]+)$/.exec(p);
    if (m) return agentDetail(decodeURIComponent(m[1]));
    const history = await historyRoute(p, url);
    if (history) return history;
    return json({ error: tr('Não disponível no Clipville.') }, 404);
  }
  // As outras rotas de escrita do Habblaud (demonstração, mensagens, permissões, terminal) não existem aqui. As
  // respostas aos agentes não passam por elas: saem por clipvilleDecide, direto para o Paperclip.
  return json({ error: tr('Indisponível no Clipville por enquanto: use o Paperclip.') }, 403);
}

function install(): void {
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let url: URL;
    try {
      url = new URL(input instanceof Request ? input.url : String(input), document.baseURI);
    } catch {
      return realFetch(input, init);
    }
    if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      // Só o renomear sala e o boneco mandam corpo, e em texto (JSON) pequeno.
      let body: unknown;
      if (typeof init?.body === 'string' && init.body.length <= 4096) {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = undefined;
        }
      }
      return route(method, url, body);
    }
    return realFetch(input, init);
  };
  (window as unknown as { EventSource: unknown }).EventSource = ClipvilleEventSource;
  Object.assign(window, { clipville: { version: VERSION, snapshot: () => hub.snapshot(), error: () => lastError } });
}

install();

// ------------------------------------------------------------------ quem está no Clipville (0.9.0)
// Cada tela aberta avisa o processo de fundo da extensão "estou aqui" a cada 30 segundos e na hora em que a aba muda de
// visibilidade, pela ponte da extensão e com o login de quem usa. A resposta é quem mais está com o Clipville aberto na
// mesma empresa: só o código da pessoa, se a aba está à vista e desde quando. Quem é a pessoa o processo de fundo sabe
// pelo Paperclip, nunca por algo que esta tela mande. Os nomes vêm da lista de pessoas do Paperclip (user-directory,
// lida em refreshStats com o mesmo login) e da aba "Pessoas" da configuração. O aviso não grava nada no Paperclip:
// continua durante a reprodução da linha do tempo.

const PRESENCE_EVERY_MS = 30_000;
/**
 * 0.9.1: o código desta aba, sorteado ao abrir a página. Com ele o processo de fundo conta cada aba separada, e a pessoa
 * aparece à vista se qualquer aba dela estiver à vista.
 */
const PRESENCE_TAB = (() => {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
})();
/** Lista sem aviso que deu certo há este tempo fica velha: sobra só quem abriu a página (o mesmo prazo do processo de fundo). */
const PRESENCE_TTL_MS = 90_000;

interface PresenceEntry {
  userId: string;
  visible: boolean;
  since: number;
}

let presence: PresenceEntry[] = [];
let presenceAt = 0;
let presenceStarted = false;
let presenceBusy = false;
let presenceAgain = false;
/** As pessoas ativas da empresa, pelo código: o nome da conta no Paperclip e o papel (owner, admin, member...). */
let directory = new Map<string, { name: string; role: string }>();

function applyDirectory(users: readonly PcDirectoryUser[]): void {
  const next = new Map<string, { name: string; role: string }>();
  for (const u of users) {
    if (!u || u.status !== 'active' || typeof u.principalId !== 'string' || !u.principalId) continue;
    next.set(u.principalId, { name: typeof u.user?.name === 'string' ? cleanText(u.user.name) : '', role: typeof u.membershipRole === 'string' ? u.membershipRole : '' });
  }
  directory = next;
  window.dispatchEvent(new Event('clipville:presence'));
}

/** A lista que o processo de fundo devolveu, conferida (null: resposta fora do formato). */
function readPresence(v: unknown): PresenceEntry[] | null {
  if (!Array.isArray(v)) return null;
  const out: PresenceEntry[] = [];
  for (const raw of v.slice(0, 200)) {
    const p = (raw ?? {}) as { userId?: unknown; visible?: unknown; since?: unknown };
    if (typeof p.userId !== 'string' || !p.userId || p.userId.length > 200) continue;
    const since = typeof p.since === 'string' ? Date.parse(p.since) : Number.NaN;
    out.push({ userId: p.userId, visible: p.visible === true, since: Number.isFinite(since) ? since : Date.now() });
  }
  return out;
}

async function presencePing(): Promise<void> {
  // Um aviso por vez; a aba que mudou de visibilidade no meio de um aviso manda outro logo depois.
  if (presenceBusy) {
    presenceAgain = true;
    return;
  }
  presenceBusy = true;
  try {
    const r = await pluginCall<{ ok?: boolean; people?: unknown; usage?: unknown; meters?: unknown } | null>('actions', 'presence', {
      visible: document.visibilityState === 'visible',
      tab: PRESENCE_TAB,
    });
    // 0.9.1: os números do medidor de uso vêm junto; o cartão os pega no próximo retrato (de 5 em 5 segundos).
    const meter = r?.ok ? meterReadings(r.usage) : null;
    if (meter) meterByAccount = meter;
    // 0.10.0: o estado do medidor de cada conta ligada (a aba "Contas de IA" mostra).
    const status = r?.ok ? meterStatuses(r.meters) : null;
    if (status && JSON.stringify([...status]) !== JSON.stringify([...meterStatusByConn])) {
      meterStatusByConn = status;
      window.dispatchEvent(new Event('clipville:meters'));
    }
    const list = r?.ok ? readPresence(r.people) : null;
    if (list) {
      presence = list;
      presenceAt = Date.now();
      window.dispatchEvent(new Event('clipville:presence'));
    }
  } catch {
    // Sem resposta (a extensão reiniciando, o login vencido): fica a última lista, que envelhece sozinha (clipvillePresence).
  } finally {
    presenceBusy = false;
    if (presenceAgain) {
      presenceAgain = false;
      void presencePing();
    }
  }
}

/** Começa o aviso de presença (uma vez por página), quando a empresa e a pessoa já são conhecidas. */
function startPresence(): void {
  if (presenceStarted || !companyId || !PLUGIN_ID || !me) return;
  presenceStarted = true;
  void presencePing();
  setInterval(() => void presencePing(), PRESENCE_EVERY_MS);
  document.addEventListener('visibilitychange', () => void presencePing());
}

/** Uma pessoa na fileira de rostos da barra de cima. */
export interface ClipvillePerson {
  userId: string;
  /** O nome que aparece: o da aba "Pessoas" ou, sem ele, o primeiro nome da conta no Paperclip. */
  name: string;
  /** O nome da conta no Paperclip ('' se a lista de pessoas não veio). */
  accountName: string;
  visible: boolean;
  /** Desde quando está com o Clipville aberto (epoch ms). */
  since: number;
  me: boolean;
  /** O sorteio do rosto: o do rosto guardado ou o código da pessoa. */
  seed: number;
  /** O rosto guardado na gaveta dos bonecos (chave "user:<código>"), se houver; sem ele, vale o sorteio. */
  character?: StoredCharacter;
}

const firstName = (s: string): string => s.trim().split(/\s+/)[0] ?? '';

function personView(userId: string, since: number, visible: boolean, isMe: boolean): ClipvillePerson {
  const accountName = directory.get(userId)?.name || (isMe ? cleanText(myName) : '');
  const given = (config.people ?? []).find((p) => p.match === userId)?.name;
  const ch = characterOf(`user:${userId}`);
  return {
    userId,
    name: given || firstName(accountName) || tr('Pessoa'),
    accountName,
    visible,
    since,
    me: isMe,
    seed: ch?.seed ?? hash32(userId),
    ...(ch ? { character: ch } : {}),
  };
}

/** Quem está com o Clipville aberto: você primeiro, depois os outros por ordem de chegada. */
export function clipvillePresence(): ClipvillePerson[] {
  if (!me) return [];
  const fresh = Date.now() - presenceAt <= PRESENCE_TTL_MS ? presence : [];
  const mine = fresh.find((p) => p.userId === me);
  const list = [personView(me, mine?.since ?? START, document.visibilityState === 'visible', true)];
  for (const p of fresh) if (p.userId !== me) list.push(personView(p.userId, p.since, p.visible, false));
  return list;
}

// ------------------------------------------------------------------ o que a tela do Clipville consulta (ui.ts)

export const clipvilleState = {
  version: VERSION,
  /** O login venceu (portaria ou Paperclip): a tela pede para recarregar. */
  get loginExpired(): boolean {
    return loginExpired;
  },
  /** Por que a última leitura falhou ('' se deu certo). */
  get lastError(): string {
    return lastError;
  },
  /** Prefixo da empresa nos endereços do Paperclip (ex.: "STA"). */
  get prefix(): string {
    return prefix();
  },
  /** Endereço de uma página do Paperclip dentro da empresa. */
  page: (path: string): string => pcPage(path),
  /**
   * Os formulários de pedido (0.11.0) que abrem pelo painel deste agente: os da configuração que apontam para ele, só se
   * ele recebe tarefa nova (o formulário vira uma tarefa para ele).
   */
  forms(agentId: string): OfficeForm[] {
    const agent = orderAgents().find((a) => a.id === agentId);
    if (!agent) return [];
    return (config.forms ?? []).filter((f) => matchesAgent(agent, f.agent));
  },
  /** O nome do agente de uma chave da configuração (código ou nome), ou '' se ele não está no escritório. */
  agentName(key: string): string {
    return agents.find((a) => a.status !== 'terminated' && matchesAgent(a, key))?.name ?? '';
  },
  orderTarget(): string | undefined {
    const list = orderAgents();
    const byUser = config.orders?.byUser ?? {};
    const key = byUser[me] || byUser[myEmail];
    return (key ? list.find((agent) => matchesAgent(agent, key)) ?? list[0] : list[0])?.id;
  },
  setOpenChat(agentId: string): void {
    openChatAgent = agentId;
  },
  /** A tarefa que a janela de conversa mostra ('' = nenhuma): sai do contador "respostas novas" na hora. */
  setOpenTask(taskId: string): void {
    if (openTaskId === taskId) return;
    openTaskId = taskId;
    hub.redraw();
  },
  /** A linha do tempo entrou ou saiu da reprodução (ui.ts): durante ela, nada escreve no Paperclip. */
  setReplay(on: boolean): void {
    replaying = on;
  },
  get replaying(): boolean {
    return replaying;
  },
  /** A frase que a tela mostra quando algo que escreve é tentado durante a reprodução. */
  replayBlock: (): string => tr(REPLAY_BLOCK),
  /** Quem usa pode mudar o escritório (dono ou administrador; a trava de verdade é do processo de fundo). */
  get canConfigure(): boolean {
    return canEdit;
  },
  /**
   * O botão "Novo agente" aparece (createAgent; na instalação da Staux fica desligado). Antes da primeira leitura da
   * configuração ele fica escondido, para não piscar numa instalação que o desliga.
   */
  get createAgent(): boolean {
    return configState !== 'loading' && config.createAgent !== false;
  },
  /** A configuração já foi lida (ou a primeira leitura falhou e vale o padrão). */
  get configReady(): boolean {
    return configState !== 'loading';
  },
  /** A tela de criar agente do Paperclip, dentro da empresa. */
  newAgentUrl: (): string => pcPage('agents/new'),
  /** A sala do mapa é uma das salas da configuração (ou a geral): só essas se renomeiam. */
  isOfficeRoom: (roomId: string): boolean => roomId === GENERAL_ID || (config.rooms ?? []).some((r) => roomSnapId(r.id) === roomId),
};

// ------------------------------------------------------------------ configurar o escritório (etapa 5)

/** Um agente na aba Agentes: todos os da empresa, inclusive os escondidos e os programas sem IA. */
export interface OfficeAgent {
  id: string;
  name: string;
  /** O cargo que o Paperclip informa (o que vale quando o campo da tela fica em branco). */
  paperclipTitle: string;
  process: boolean;
  paused: boolean;
  connectionId?: string;
  createdAt: string;
}

/** Uma conexão de IA na aba Contas: o nome no Paperclip, o que a tela monta sozinha e quantos agentes a usam. */
export interface OfficeConnection {
  id: string;
  name: string;
  subscription: boolean;
  owner: string;
  provider: Provider;
  /** A empresa da conta: só a assinatura do Claude ("anthropic") tem o medidor de uso. */
  brand: Brand;
  agents: number;
  auto: { name: string; short: string; color: string };
  /**
   * 0.12.0: a conta padrão de uma pessoa, vista nas rodadas dos agentes "de quem pede" (`agents` conta esses agentes).
   * Quem abre a tela pode não ver a conexão no Paperclip (a conta pessoal de outra pessoa).
   */
  perPerson?: boolean;
}

export interface OfficeView {
  state: 'loading' | 'ok' | 'failed';
  rev: number;
  updatedAt: string;
  hasPrevious: boolean;
  /** Há configuração guardada (senão, vale o padrão do produto). */
  stored: boolean;
  canEdit: boolean;
  role: string | null;
  /** A configuração que vale, já com o padrão por baixo (uma cópia: mexer nela não muda nada). */
  config: OfficeConfig;
  defaults: OfficeConfig;
  agents: OfficeAgent[];
  connections: OfficeConnection[];
  companyName: string;
  companyPrefix: string;
  /** Os bonecos guardados (etapa 4), uma cópia: vão no Exportar. */
  characters: Record<string, StoredCharacter>;
  /**
   * As pessoas ativas da empresa (0.9.0), para a aba "Pessoas": o código, o nome da conta no Paperclip e o papel. Vazia
   * enquanto a lista do Paperclip não veio.
   */
  people: Array<{ id: string; name: string; role: string; me: boolean; face: { seed: number; look: 'f' | 'm'; parts?: StoredCharacter['parts'] } }>;
}

/** O resultado de gravar: o código do problema vem do processo de fundo (ou daqui, quando nem chegou lá). */
export type OfficeResult =
  | { ok: true; rev: number }
  | { ok: false; code: 'forbidden' | 'conflict' | 'invalid' | 'too_large' | 'nothing_to_restore' | 'login' | 'network'; msg?: string; args?: unknown[]; rev?: number };

/** O que a janela de configuração mostra. */
export function clipvilleOffice(): OfficeView {
  const counts = new Map<string, number>();
  for (const a of agents) {
    const id = a.runtimeConfig?.aiConnection?.connectionId;
    if (id && a.status !== 'terminated') counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  // 0.12.0: as contas padrão das pessoas, aprendidas nas rodadas dos agentes "de quem pede". Cada uma conta os agentes
  // "de quem pede" do mesmo motor (todos podem rodar nela, conforme quem pede).
  const learned = new Map<string, OfficeConnection>();
  const live = agents.filter((a) => a.status !== 'terminated');
  for (const [key, pcn] of personConns) {
    const [user, brand] = key.split('|') as [string, Brand];
    const provider: Provider = brand === 'openai' ? 'codex' : 'claude';
    const users = live.filter((a) => perPerson(a) && agentBrand(a) === brand).length;
    if (!users) continue;
    const seen = learned.get(pcn.connId);
    if (seen) continue;
    const visible = connections.find((c) => c.id === pcn.connId);
    const owner = personName(user);
    learned.set(pcn.connId, {
      id: pcn.connId,
      name: visible?.name ?? pcn.name ?? pcn.connId.slice(0, 8),
      subscription: (visible?.method ?? pcn.method) === 'subscription',
      owner: owner || (visible?.ownerName ?? '').trim(),
      provider,
      brand,
      agents: users,
      auto: visible ? autoAccount(visible, brand) : hiddenAccount(pcn.connId, brand, pcn.method, { name: pcn.name, owner }),
      perPerson: true,
    });
  }
  // O nome automático depende do motor do agente que usa a conexão (o mesmo que o selo mostra).
  const providerOfConn = (c: PcConnection): Provider => {
    const user = agents.find((a) => a.status !== 'terminated' && a.runtimeConfig?.aiConnection?.connectionId === c.id);
    return user ? providerOf(user) : brandOf(c.provider) === 'openai' ? 'codex' : 'claude';
  };
  const brandOfConn = (c: PcConnection): Brand => {
    const user = agents.find((a) => a.status !== 'terminated' && a.runtimeConfig?.aiConnection?.connectionId === c.id);
    return brandOf(c.provider) || (user ? agentBrand(user) : '');
  };
  return {
    state: configState,
    rev: configRev,
    updatedAt: configAt,
    hasPrevious: configHasPrevious,
    stored: !!stored,
    canEdit,
    role: editRole,
    config: structuredClone(config),
    defaults: structuredClone(defaults),
    agents: agents
      .filter((a) => a.status !== 'terminated')
      .map((a) => ({
        id: a.id,
        name: a.name,
        paperclipTitle: a.title ?? roleLabel(a.role),
        process: a.adapterType === 'process',
        paused: a.status === 'paused',
        ...(a.runtimeConfig?.aiConnection?.connectionId ? { connectionId: a.runtimeConfig.aiConnection.connectionId } : {}),
        createdAt: a.createdAt,
      }))
      .sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')),
    // As conexões que os agentes da empresa usam (as outras não aparecem em selo nenhum). Desde a 0.12.0, também as contas
    // padrão das pessoas que os agentes "de quem pede" usaram; a que já está na lista ganha a contagem deles.
    connections: [
      ...connections
        .filter((c) => counts.has(c.id))
        .map((c): OfficeConnection => {
          const provider = providerOfConn(c);
          const brand = brandOfConn(c);
          const per = learned.get(c.id);
          learned.delete(c.id);
          return { id: c.id, name: c.name, subscription: c.method === 'subscription', owner: (c.ownerName ?? '').trim(), provider, brand, agents: (counts.get(c.id) ?? 0) + (per?.agents ?? 0), auto: autoAccount(c, brand) };
        }),
      ...learned.values(),
    ],
    companyName: company?.name ?? '',
    companyPrefix: prefix(),
    characters: structuredClone(characters),
    people: [...directory]
      .map(([id, p]) => {
        // O mesmo rosto da fileira da barra de cima: o guardado para a pessoa ou o sorteado pelo código dela.
        const ch = characterOf(`user:${id}`);
        return { id, name: p.name, role: p.role, me: id === me, face: { seed: ch?.seed ?? hash32(id), look: ch?.look ?? 'm', ...(ch?.parts ? { parts: ch.parts } : {}) } };
      })
      .sort((x, y) => Number(y.me) - Number(x.me) || x.name.localeCompare(y.name, 'pt-BR')),
  };
}

// ------------------------------------------------------------------ o medidor de uso dentro da extensão (0.10.0)
// Ligar, trocar a chave e desligar gravam na hora, direto no Paperclip e com o login de quem clica (não esperam o
// "Salvar" da janela). A chave vai do campo da tela para o cofre do Paperclip (POST /api/companies/<empresa>/secrets),
// criptografada lá, e a tela não a guarda nem a mostra de novo; a configuração da extensão
// (POST /api/plugins/<id>/config) passa a apontar para o segredo, e o Paperclip liga o segredo à extensão. O Paperclip só
// aceita mudar a configuração de uma extensão de quem administra a instalação.

export type MeterResult = { ok: true } | { ok: false; text: string };

/** O estado do medidor de uma conta (null: a conta não está ligada ao medidor, ou o processo de fundo ainda não disse). */
export function clipvilleMeterStatus(connectionId: string): MeterStatus | null {
  return meterStatusByConn.get(connectionId) ?? null;
}

let adminCheck: Promise<boolean> | null = null;
/** Quem abriu a tela administra a instalação do Paperclip (só essa pessoa liga o medidor)? Lido uma vez por página. */
export function clipvilleIsInstanceAdmin(): Promise<boolean> {
  adminCheck ??= pc<{ isInstanceAdmin?: unknown }>('/api/cli-auth/me')
    .then((r) => r?.isInstanceAdmin === true)
    .catch(() => {
      adminCheck = null;
      return false;
    });
  return adminCheck;
}

interface MeterEntry {
  connectionId: string;
  token: { type: 'secret_ref'; secretId: string; version?: number | 'latest' };
}

/** A configuração da extensão desta empresa, como o Paperclip guarda (vazia se ainda não há). */
async function pluginConfig(): Promise<Record<string, unknown>> {
  const r = await pc<{ configJson?: unknown } | null>(`/api/plugins/${encodeURIComponent(PLUGIN_ID)}/config?companyId=${encodeURIComponent(companyId)}`);
  const c = r?.configJson;
  return c && typeof c === 'object' && !Array.isArray(c) ? { ...(c as Record<string, unknown>) } : {};
}

const metersOf = (c: Record<string, unknown>): MeterEntry[] => (Array.isArray(c.usageMeters) ? (c.usageMeters as MeterEntry[]).filter((m) => m && typeof m === 'object') : []);

async function savePluginConfig(c: Record<string, unknown>): Promise<void> {
  await pcPost(`/api/plugins/${encodeURIComponent(PLUGIN_ID)}/config`, { companyId, configJson: c });
}

/** Apaga um segredo que o medidor deixou de usar; se não der, fica no cofre sem uso (nada quebra). */
async function dropSecret(secretId: string | undefined): Promise<void> {
  if (!secretId || !/^[0-9a-f-]{36}$/i.test(secretId)) return;
  try {
    await pcWrite('DELETE', `/api/secrets/${encodeURIComponent(secretId)}`);
  } catch {
    // sem permissão ou já apagado
  }
}

function meterWriteText(err: unknown): string {
  if (err instanceof LoginExpired) return tr('Seu login venceu. Recarregue a página para entrar de novo.');
  if (err instanceof WriteError && err.status === 403) return tr('O Paperclip recusou: só quem administra a instalação do Paperclip liga, troca ou desliga o medidor.');
  return tr('Não consegui falar com o Paperclip. Nada mudou no medidor; tente de novo.');
}

/**
 * Liga o medidor numa conta, ou troca a chave dela: guarda a chave no cofre como um segredo novo, aponta a configuração
 * para ele e, só depois de a configuração passar, apaga o segredo de antes. Se a configuração não passar, o segredo novo
 * é apagado e nada muda.
 */
export async function clipvilleMeterOn(connectionId: string, accountName: string, token: string): Promise<MeterResult> {
  const value = token.trim();
  if (!PLUGIN_ID || !companyId) return { ok: false, text: tr('Não consegui falar com o Paperclip. Nada mudou no medidor; tente de novo.') };
  if (!/^[A-Za-z0-9-]{1,64}$/.test(connectionId)) return { ok: false, text: tr('Esta conta não tem um código que o medidor aceite.') };
  if (value.length < 20 || value.length > 4096 || /\s/.test(value)) return { ok: false, text: tr('Isso não parece uma chave do "claude setup-token": ela é uma linha só, sem espaços, e começa com "sk-ant-".') };
  let created = '';
  try {
    const cur = await pluginConfig();
    const before = metersOf(cur).find((m) => m.connectionId === connectionId);
    const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const secret = await (
      await pcPost(`${base()}/secrets`, {
        name: `Clipville: medidor de uso de ${cleanText(accountName).slice(0, 60) || connectionId} (${stamp})`,
        value,
        description: tr('Chave da assinatura (claude setup-token) que o Clipville usa para medir o uso do plano. Apagar desliga o medidor desta conta.'),
      })
    ).json() as { id?: unknown };
    created = typeof secret?.id === 'string' ? secret.id : '';
    if (!created) return { ok: false, text: tr('O Paperclip não devolveu o segredo criado. Nada mudou no medidor; tente de novo.') };
    const next = metersOf(cur).filter((m) => m.connectionId !== connectionId);
    next.push({ connectionId, token: { type: 'secret_ref', secretId: created } });
    await savePluginConfig({ ...cur, usageMeters: next });
    created = '';
    await dropSecret(before?.token?.secretId);
    void presencePing();
    return { ok: true };
  } catch (err) {
    await dropSecret(created);
    return { ok: false, text: meterWriteText(err) };
  }
}

/** Desliga o medidor de uma conta: tira a conta da configuração e apaga o segredo dela do cofre. */
export async function clipvilleMeterOff(connectionId: string): Promise<MeterResult> {
  if (!PLUGIN_ID || !companyId) return { ok: false, text: tr('Não consegui falar com o Paperclip. Nada mudou no medidor; tente de novo.') };
  try {
    const cur = await pluginConfig();
    const before = metersOf(cur).find((m) => m.connectionId === connectionId);
    if (before) {
      await savePluginConfig({ ...cur, usageMeters: metersOf(cur).filter((m) => m.connectionId !== connectionId) });
      await dropSecret(before.token?.secretId);
    }
    meterStatusByConn.delete(connectionId);
    window.dispatchEvent(new Event('clipville:meters'));
    void presencePing();
    return { ok: true };
  } catch (err) {
    return { ok: false, text: meterWriteText(err) };
  }
}

/** A frase de um resultado que não deu certo (já traduzida). */
export function officeErrorText(r: Extract<OfficeResult, { ok: false }>): string {
  switch (r.code) {
    case 'forbidden':
      return tr('Só o dono ou um administrador da empresa muda o escritório');
    case 'conflict':
      return tr('Outra pessoa mudou o escritório enquanto você editava');
    case 'nothing_to_restore':
      return tr('Não há configuração anterior guardada.');
    case 'login':
      return tr('Seu login venceu. Recarregue a página para entrar de novo.');
    case 'invalid':
    case 'too_large':
      return r.msg ? tr(r.msg, r.args ?? []) : tr('A configuração está num formato que o Clipville não entende.');
    default:
      return tr('Não consegui falar com o Paperclip. Nada foi gravado; tente de novo.');
  }
}

type WorkerResult = { ok?: boolean; code?: string; msg?: string; args?: unknown[]; rev?: number; updatedAt?: string; config?: OfficeConfig | null; hasPrevious?: boolean } | null;

const KNOWN_CODES = new Set(['forbidden', 'conflict', 'invalid', 'too_large', 'nothing_to_restore']);

/** Uma ação de gravação no processo de fundo; deu certo, a configuração nova passa a valer na hora. */
async function officeAction(action: 'save-config' | 'restore-previous' | 'reset-config', params: Record<string, unknown>): Promise<OfficeResult> {
  let r: WorkerResult;
  try {
    r = await pluginCall<WorkerResult>('actions', action, params);
  } catch (err) {
    if (err instanceof LoginExpired) {
      loginExpired = true;
      window.dispatchEvent(new Event('clipville:state'));
      return { ok: false, code: 'login' };
    }
    return { ok: false, code: 'network' };
  }
  if (!r?.ok) {
    const code = (KNOWN_CODES.has(r?.code ?? '') ? r!.code : 'network') as Extract<OfficeResult, { ok: false }>['code'];
    if (code === 'conflict' || code === 'forbidden') {
      // A versão guardada mudou (ou o papel da pessoa): lê de novo agora.
      configForce = true;
      if (code === 'forbidden') void checkEdit(true);
      hub.kick();
    }
    return { ok: false, code, ...(r?.msg ? { msg: r.msg, args: r.args ?? [] } : {}), ...(Number.isInteger(r?.rev) ? { rev: r!.rev } : {}) };
  }
  applyConfig({ rev: r.rev ?? 0, updatedAt: r.updatedAt ?? null, config: r.config ?? null, hasPrevious: r.hasPrevious }, 'self');
  configCheckedAt = Date.now();
  hub.kick();
  return { ok: true, rev: r.rev ?? 0 };
}

/** Grava a configuração inteira, a partir da versão `baseRev` (a que a pessoa tinha na tela quando começou a mexer). */
export async function clipvilleOfficeSave(next: OfficeConfig, baseRev: number): Promise<OfficeResult> {
  const clean = cleanConfig(next);
  if (!clean.ok) return { ok: false, code: clean.code, msg: clean.msg, args: clean.args };
  return officeAction('save-config', { config: clean.config, baseRev });
}

export function clipvilleOfficeRestore(baseRev: number): Promise<OfficeResult> {
  return officeAction('restore-previous', { baseRev });
}

export function clipvilleOfficeReset(baseRev: number): Promise<OfficeResult> {
  return officeAction('reset-config', { baseRev });
}

/**
 * Troca todos os bonecos pelos do arquivo importado (o "Salvar" da janela de configuração, depois da configuração). O
 * mapa já vem conferido pela janela; o processo de fundo confere de novo e guarda o de antes.
 */
export async function clipvilleCharactersReplace(items: Record<string, StoredCharacter>): Promise<OfficeResult> {
  const r = await characterAction('replace-characters', { items });
  if (r === 'login') return { ok: false, code: 'login' };
  if (r === 'network' || !r) return { ok: false, code: 'network' };
  if (r.ok) return { ok: true, rev: typeof r.rev === 'number' ? r.rev : 0 };
  if (r.code === 'forbidden') return { ok: false, code: 'forbidden' };
  if (r.code === 'invalid') return { ok: false, code: 'invalid', ...(r.msg ? { msg: r.msg, args: r.args ?? [] } : {}) };
  return { ok: false, code: 'network' };
}

/** Lê a configuração e a permissão de novo, agora (a janela abrindo, ou o "Recarregar" depois de um conflito). */
export async function clipvilleOfficeReload(): Promise<void> {
  configForce = true;
  try {
    await Promise.all([refreshConfig(), checkEdit(true)]);
  } catch {
    // login vencido: o aviso de login aparece pela leitura normal
  }
  hub.kick();
}

/** O lugar de cada agente na configuração que vale (a sala geral é `null`). */
export function clipvilleRoomOf(agent: { id: string; name: string }): string | null {
  const room = (config.rooms ?? []).find((r) => r.agents.some((k) => matchesAgent(agent, k)));
  return room ? room.id : null;
}

export { matchesAgent as clipvilleMatchesAgent };

const NOTIFIED_KEY = (): string => `clipville:agentes-avisados:${companyId}`;

/**
 * Agentes novos na sala geral, para o aviso "Agente novo no escritório": visíveis, fora de todas as salas, criados
 * depois da última gravação da configuração (quem configurou não teve como escolher a sala deles) e ainda não
 * avisados neste navegador. Só para quem pode configurar, e só quando já existe alguma sala criada.
 */
export function clipvilleNewAgents(): Array<{ id: string; name: string; room: string }> {
  if (!canEdit || configState !== 'ok' || !stored || !(config.rooms ?? []).length || !configAt) return [];
  const since = Date.parse(configAt);
  if (!Number.isFinite(since)) return [];
  let seen: string[] = [];
  try {
    seen = JSON.parse(localStorage.getItem(NOTIFIED_KEY()) ?? '[]') as string[];
  } catch {
    seen = [];
  }
  return visibleAgents()
    .filter((a) => ms(a.createdAt, 0) > since && !seen.includes(a.id) && placeOf(a).roomId === GENERAL_ID)
    .map((a) => ({ id: a.id, name: a.name, room: generalName() }));
}

/** Um aviso no canto da tela (o mesmo dos outros avisos do Clipville). Antes de a tela abrir, ele espera o primeiro retrato. */
export function clipvilleNotify(level: Notice['level'], text: string): void {
  hub.notify({ level, text });
}

/** Lembra, neste navegador, que o aviso de agente novo já apareceu para estes agentes. */
export function clipvilleAgentsNotified(ids: readonly string[]): void {
  try {
    const seen = new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY()) ?? '[]') as string[]);
    for (const id of ids) seen.add(id);
    localStorage.setItem(NOTIFIED_KEY(), JSON.stringify([...seen].slice(-500)));
  } catch {
    // sem localStorage: o aviso pode voltar ao recarregar
  }
}

// ------------------------------------------------------------------ responder pelo Clipville (etapa 2)

/** Uma resposta a uma pergunta, no formato do Paperclip: o "Outro" vai em otherText, com optionIds vazio. */
export interface ClipvilleAnswer {
  questionId: string;
  optionIds: string[];
  otherText?: string;
}

/** O que a pessoa decidiu num cartão. */
export type ClipvilleDecision =
  | { kind: 'answer'; answers: ClipvilleAnswer[] }
  | { kind: 'skip'; note?: string }
  | { kind: 'accept' }
  | { kind: 'reject'; note?: string }
  | { kind: 'approve' }
  | { kind: 'revise'; note: string }
  | { kind: 'refuse'; note?: string };

export interface ClipvilleResult {
  ok: boolean;
  /** O que a tela mostra (o resultado ou o erro), em frase inteira. */
  text: string;
  /** O pedido já foi respondido por outro caminho: o cartão fica travado até a tela se atualizar e ele sumir. */
  final?: boolean;
}

/** Políticas em que o próprio Paperclip acorda o agente quando a pessoa responde. */
const WAKES_ON_ANSWER = new Set(['wake_assignee', 'wake_assignee_on_accept']);
/** Respostas já enviadas por esta página (o clique duplo não manda duas vezes). */
const sent = new Set<string>();

class WriteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A frase do Habblaud na reprodução da linha do tempo: o escritório mostrado é o de outro momento. */
const REPLAY_BLOCK = 'Sem mensagens no timelapse: o escritório mostrado é o de outro momento';
/**
 * A leitura da extensão (configuração e bonecos) e o aviso de presença (0.9.0) vão por POST, mas não escrevem no
 * Paperclip: continuam valendo na reprodução.
 */
const PLUGIN_READ = /^\/api\/plugins\/[^/]+\/(?:data\/|actions\/presence$)/;

/**
 * Escreve no Paperclip com o login de quem usa. Mesma origem: o navegador manda o cookie e a origem da página, que o
 * Paperclip confere antes de aceitar a escrita (a trava contra pedido forjado por outro site).
 */
async function pcPost(path: string, body: unknown): Promise<Response> {
  return pcWrite('POST', path, body);
}

/** O mesmo, com outro método (PATCH, DELETE) ou com um corpo pronto (o arquivo de um anexo, em FormData). */
async function pcWrite(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<Response> {
  // Durante a reprodução da linha do tempo nada escreve. A tela já desliga cada botão; esta é a segunda trava.
  if (replaying && !PLUGIN_READ.test(path)) throw new WriteError(409, tr(REPLAY_BLOCK));
  const form = body instanceof FormData;
  // 0.12.0: com limite de tempo. A resposta volta já lida (um corpo novo com o mesmo texto), para o limite valer até o
  // fim dela e quem chama continuar usando res.json().
  return timed(path, form ? UPLOAD_TIMEOUT_MS : WRITE_TIMEOUT_MS, async (signal) => {
    const res = await realFetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      // Com FormData, o navegador põe o Content-Type (com a fronteira entre as partes).
      headers: form || body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: form ? (body as FormData) : JSON.stringify(body) }),
      signal,
    });
    if (res.type === 'opaqueredirect' || res.status === 401) throw new LoginExpired('login vencido');
    if (!res.ok) {
      let message = '';
      try {
        const j = (await res.json()) as { error?: unknown; message?: unknown } | null;
        message = str(j?.error) || str(j?.message);
      } catch {
        // sem corpo legível
      }
      throw new WriteError(res.status, message);
    }
    const text = await res.text();
    // 204 e parecidos não podem ter corpo.
    return new Response([204, 205, 304].includes(res.status) ? null : text, { status: res.status, statusText: res.statusText, headers: res.headers });
  });
}

/** Numa aprovação, a tarefa que recebe o comentário que acorda o agente: a ligada a ela que está aberta, de preferência a dele. */
async function approvalTask(approvalId: string, agentId: string): Promise<string> {
  const list = await soft(pc<PcIssue[]>(`/api/approvals/${encodeURIComponent(approvalId)}/issues`));
  const open = (Array.isArray(list) ? list : []).filter((i) => i.status !== 'done' && i.status !== 'cancelled');
  return (open.find((i) => i.assigneeAgentId === agentId) ?? open[0])?.id ?? '';
}

const clip = (s: string | undefined, max: number): string => (s ?? '').trim().slice(0, max);

function unsend(key: string, text: string): ClipvilleResult {
  sent.delete(key);
  return { ok: false, text };
}

function decideError(err: unknown, gone: boolean): string {
  if (gone) return tr('Este pedido já foi respondido (talvez pelo Paperclip). A tela se atualiza em instantes.');
  if (err instanceof LoginExpired) return tr('Seu login venceu: recarregue a página e responda de novo.');
  // 0.12.0: a resposta pode ter chegado ao Paperclip sem a confirmação ter voltado. A tela relê na hora: se o cartão
  // sumir, chegou; se ficar, responder de novo é seguro (o Paperclip recusa a segunda resposta ao mesmo pedido).
  if (err instanceof Slow) return tr('O Paperclip não confirmou a resposta a tempo. A tela confere em instantes se ela chegou; se o cartão continuar aqui, responda de novo.');
  if (err instanceof WriteError) {
    if (err.status === 403) return tr('O Paperclip não deixou você responder este pedido. Responda pelo Paperclip.');
    if (err.status === 422) {
      return err.message
        ? tr('O Paperclip recusou a resposta ("{0}"). Confira e tente de novo, ou responda pelo Paperclip.', [short(err.message, 160)])
        : tr('O Paperclip recusou a resposta. Confira e tente de novo, ou responda pelo Paperclip.');
    }
    return tr('O Paperclip respondeu com erro ({0}). Tente de novo em instantes, ou responda pelo Paperclip.', [err.status]);
  }
  return tr('Não consegui falar com o Paperclip. Confira a conexão e tente de novo.');
}

/**
 * Manda ao Paperclip a decisão da pessoa num cartão, com o login dela. Quando o Paperclip não acorda o agente sozinho
 * (pergunta pulada, aprovação recusada ou com ajuste pedido, cartão que não acorda ninguém), escreve a decisão como
 * comentário na tarefa, em nome da pessoa: comentário de pessoa acorda o agente da tarefa, e fica registrado nela.
 */
export async function clipvilleDecide(card: ClipvilleCard, d: ClipvilleDecision): Promise<ClipvilleResult> {
  const key = `${card.kind}:${card.id}`;
  if (sent.has(key)) return { ok: false, text: tr('Esta resposta já foi enviada.') };
  const agent = agents.find((a) => a.id === card.agentId);
  const name = agent?.name ?? tr('o agente');
  if (agent?.status === 'paused') return { ok: false, text: tr(PAUSED_BLOCK) };
  if (card.blocked) return { ok: false, text: card.blocked };
  sent.add(key);
  // O comentário sai em nome da pessoa: nele só entra texto fixo, o código curto do pedido (gerado pelo Paperclip) e o
  // que a própria pessoa escreveu. Título e rótulos são escritos pelo agente e ficariam parecendo palavras dela. O texto
  // fixo sai no idioma de quem responde (o dicionário vem com o Clipville, não do agente).
  const ref = UUID_RE.test(card.id) ? card.id.slice(0, 8) : '';
  try {
    let comment = '';
    let task = '';
    let done: string;
    if (card.kind === 'approval') {
      if (!approvals.some((x) => x.id === card.id)) throw new WriteError(409, '');
      const at = `/api/approvals/${encodeURIComponent(card.id)}`;
      if (d.kind === 'approve') {
        await pcPost(`${at}/approve`, {});
        done = tr('Aprovado');
      } else if (d.kind === 'revise') {
        const note = clip(d.note, NOTE_MAX);
        if (!note) return unsend(key, tr('Escreva o que ajustar: a nota vai para o agente.'));
        await pcPost(`${at}/request-revision`, { decisionNote: note });
        // Pedir ajuste não acorda o agente no Paperclip: o comentário leva a nota até ele.
        comment = `${tr('Pedi ajuste no pedido de aprovação {0} pelo Clipville:', [ref])}\n\n${note}`;
        done = tr('Ajuste pedido');
      } else if (d.kind === 'refuse') {
        const note = clip(d.note, NOTE_MAX);
        await pcPost(`${at}/reject`, note ? { decisionNote: note } : {});
        comment = `${tr('Recusei o pedido de aprovação {0} pelo Clipville.', [ref])}${note ? `\n\n${tr('Motivo: {0}', [note])}` : ''}`;
        done = tr('Recusado');
      } else return unsend(key, tr('Essa resposta não cabe num pedido de aprovação.'));
      if (comment) task = await approvalTask(card.id, card.agentId);
    } else {
      const it = interactions.find((x) => x.id === card.id);
      if (!it) throw new WriteError(409, '');
      const at = `/api/issues/${encodeURIComponent(it.issueId)}/interactions/${encodeURIComponent(it.id)}`;
      const policy = it.continuationPolicy ?? '';
      task = it.issueId;
      if (card.kind === 'question' && d.kind === 'answer') {
        const answers = d.answers.slice(0, 20).map((a) => ({
          questionId: a.questionId,
          optionIds: a.optionIds.slice(0, 50),
          ...(a.otherText?.trim() ? { otherText: clip(a.otherText, ANSWER_MAX) } : {}),
        }));
        if (!answers.length) return unsend(key, tr('Responda ao menos uma pergunta, ou use "Pular".'));
        await pcPost(`${at}/respond`, { answers });
        if (!WAKES_ON_ANSWER.has(policy)) comment = tr('Respondi o cartão de perguntas {0} pelo Clipville.', [ref]);
        done = tr('Resposta enviada');
      } else if (card.kind === 'question' && d.kind === 'skip') {
        const note = clip(d.note, NOTE_MAX);
        await pcPost(`${at}/skip`, note ? { reason: note } : {});
        // Pular nunca acorda o agente no Paperclip: é o comentário que faz ele seguir.
        comment = `${tr('Pulei o cartão de perguntas {0} pelo Clipville. Siga com a sua recomendação.', [ref])}${note ? `\n\n${tr('Motivo: {0}', [note])}` : ''}`;
        done = tr('Pergunta pulada');
      } else if (card.kind === 'confirm' && d.kind === 'accept') {
        await pcPost(`${at}/accept`, {});
        if (!WAKES_ON_ANSWER.has(policy)) comment = tr('Aceitei o pedido de confirmação {0} pelo Clipville.', [ref]);
        done = tr('"{0}" enviado', [card.acceptLabel ?? tr('Sim')]);
      } else if (card.kind === 'confirm' && d.kind === 'reject') {
        const note = clip(d.note, NOTE_MAX);
        if (card.reasonRequired && !note) return unsend(key, tr('Escreva o motivo: este pedido só aceita a recusa com um motivo.'));
        await pcPost(`${at}/reject`, note ? { reason: note } : {});
        if (policy !== 'wake_assignee') comment = `${tr('Recusei o pedido de confirmação {0} pelo Clipville.', [ref])}${note ? `\n\n${tr('Motivo: {0}', [note])}` : ''}`;
        done = tr('"{0}" enviado', [card.rejectLabel ?? tr('Não')]);
      } else return unsend(key, tr('Essa resposta não cabe neste cartão.'));
    }
    let woke = true;
    if (comment) {
      woke = false;
      if (task) {
        try {
          await pcPost(`/api/issues/${encodeURIComponent(task)}/comments`, { body: comment, clientRequestId: crypto.randomUUID() });
          woke = true;
        } catch {
          // a decisão já foi gravada: só o aviso muda
        }
      }
    }
    hub.kick();
    hub.notify({ level: woke ? 'success' : 'warn', text: short(`${woke ? '✓' : '⚠️'} ${name}: ${done.charAt(0).toLowerCase()}${done.slice(1)}`, 120), agentId: card.agentId });
    return {
      ok: true,
      text: woke ? tr('{0}: {1} vai ler e continuar.', [done, name]) : tr('{0}, mas {1} não foi acordado: comente na tarefa, no Paperclip, para ele continuar.', [done, name]),
    };
  } catch (err) {
    const gone = err instanceof WriteError && (err.status === 404 || err.status === 409 || (err.status === 422 && /pending|no longer|already/i.test(err.message)));
    if (gone || err instanceof Slow) hub.kick();
    if (!gone) sent.delete(key);
    return { ok: false, text: decideError(err, gone), ...(gone ? { final: true } : {}) };
  }
}

// ------------------------------------------------------------------ conversa, tarefa nova e comentário (etapa 3)

// Os dois em português; tr() na hora do uso.
const CHAT_OFF = 'O chat com agentes está desligado neste Paperclip.';
const CHAT_PAUSED = 'Agente pausado. Tire a pausa no Paperclip e volte.';
const issuePath = (id: string): string => `/api/issues/${encodeURIComponent(id)}`;
const chatPath = (agentId: string): string => `${base()}/chats/${encodeURIComponent(agentId)}`;

type ChatResult<T> = { ok: true; value: T } | { ok: false; text: string; retry?: boolean };
/** Quantos arquivos já subiram, de quantos: a janela mostra "Enviando os arquivos (2 de 3)…". */
type Progress = (done: number, total: number) => void;

/** Um arquivo não subiu: o nome dele vai na frase de erro. */
class UploadFailed extends Error {
  constructor(
    readonly file: string,
    readonly reason: unknown,
  ) {
    super(file);
  }
}

const fileCount = (n: number): string => (n === 1 ? tr('1 arquivo') : tr('{0} arquivos', [n]));

function chatError(err: unknown): ChatResult<never> {
  if (err instanceof UploadFailed) {
    const name = short(err.file, 60);
    const why = err.reason;
    if (why instanceof LoginExpired) return { ok: false, text: tr('Seu login venceu. Recarregue a página.') };
    if (why instanceof WriteError) {
      if (why.status === 403) return { ok: false, text: tr('O Paperclip não deixou anexar {0} com o seu login.', [name]) };
      if (why.status === 429) return { ok: false, text: tr('O Paperclip limitou os envios. Aguarde um pouco e tente de novo.'), retry: true };
      if (why.status >= 400 && why.status < 500) {
        return {
          ok: false,
          text: why.message
            ? tr('O Paperclip recusou {0} ("{1}"). Tire o arquivo e tente de novo.', [name, short(why.message, 120)])
            : tr('O Paperclip recusou {0}. Tire o arquivo e tente de novo.', [name]),
        };
      }
    }
    return { ok: false, text: tr('A conexão caiu enquanto {0} subia.', [name]), retry: true };
  }
  if (err instanceof LoginExpired) return { ok: false, text: tr('Seu login venceu. Recarregue a página.') };
  if (err instanceof WriteError) {
    if (err.status === 403) return { ok: false, text: tr('O Paperclip não permitiu esta ação com o seu login.') };
    if (err.status === 404) return { ok: false, text: tr('O Paperclip não encontrou este item. Confira se ele ainda está aberto.') };
    if (err.status === 409 && /task is paused/i.test(err.message)) return { ok: false, text: tr('A tarefa está pausada no Paperclip.') };
    if (err.status === 429) return { ok: false, text: tr('O Paperclip limitou os envios. Aguarde um pouco e tente de novo.'), retry: true };
    if (err.status < 500) return { ok: false, text: tr('O Paperclip recusou a operação. Confira o destino e o texto.'), retry: err.status === 409 };
  }
  return { ok: false, text: tr('Não consegui falar com o Paperclip. Tente de novo quando a conexão voltar.'), retry: true };
}

function assertOwnChat(chat: PcChat, agentId: string): void {
  if (!me || chat.conversationUserId !== me || chat.conversationAgentId !== agentId || !UUID_RE.test(chat.id)) throw new WriteError(403, '');
}

function chatMessage(c: PcComment): ChatMessage {
  const mine = c.authorUserId === me && !c.authorAgentId;
  const ref = c.metadata?.chatMessage?.sourceTaskIdentifier;
  return {
    id: c.id,
    body: c.body,
    createdAt: c.createdAt,
    mine,
    reset: mine && c.body.trim() === '/new',
    agentReply: !!c.authorAgentId && c.origin !== 'fast_response',
    sourceRef: typeof ref === 'string' && /^[a-z0-9]+-\d+$/i.test(ref) ? ref : undefined,
  };
}

export async function clipvilleChatLoad(agentId: string, afterId?: string): Promise<ChatResult<{ messages: ChatMessage[]; issueId?: string; cursor?: string; unread: number }>> {
  if (chatOff) return { ok: false, text: tr(CHAT_OFF) };
  if (!UUID_RE.test(agentId)) return { ok: false, text: tr('O agente não está mais no escritório.') };
  try {
    const chat = await pc<PcChat | null>(chatPath(agentId));
    if (!chat) return { ok: true, value: { messages: [], unread: 0 } };
    assertOwnChat(chat, agentId);
    rememberIssue(chat);
    const incremental = !!afterId && UUID_RE.test(afterId);
    const query = incremental ? `order=asc&limit=${CHAT_LIMIT}&after=${encodeURIComponent(afterId)}` : `order=desc&limit=${CHAT_LIMIT}`;
    const raw = await pc<PcComment[]>(`${issuePath(chat.id)}/comments?${query}`);
    const ordered = incremental ? raw : raw.slice().reverse();
    const messages = ordered.filter((c) => c.id !== afterId && !c.deletedAt).map(chatMessage);
    return { ok: true, value: { issueId: chat.id, messages, unread: chat.unreadMessageCount ?? 0, cursor: ordered.at(-1)?.id } };
  } catch (err) {
    if (err instanceof WriteError && err.status === 404 && err.message.includes('/chats/')) return { ok: false, text: tr(CHAT_OFF) };
    return chatError(err);
  }
}

async function writableAgent(agentId: string): Promise<PcAgent | null> {
  if (!me || !UUID_RE.test(agentId) || !visibleAgents().some((a) => a.id === agentId)) throw new WriteError(403, '');
  const fresh = await pc<PcAgent[]>(`${base()}/agents`);
  const agent = fresh.find((a) => a.id === agentId && a.status !== 'terminated');
  if (!agent) throw new WriteError(404, '');
  return agent.status === 'paused' ? null : agent;
}

function wrote(agentId: string, text: string): void {
  hub.kick();
  hub.notify({ level: 'info', text, agentId });
}

/** Confere o texto e os arquivos antes de enviar: devolve o que está errado, ou '' quando está tudo certo. */
function outgoingProblem(text: string, files: readonly OutgoingFile[], needText: boolean): string {
  if (files.length > FILES_MAX) return tr('Mande no máximo {0} arquivos de cada vez.', [FILES_MAX]);
  const bad = files.find((f) => !fileType(f.name, f.type) || f.size <= 0 || f.size > FILE_BYTES_MAX || f.blob.size !== f.size);
  if (bad) return tr('O arquivo {0} não pode ir (tipo, tamanho ou arquivo vazio). Tire o arquivo e tente de novo.', [short(bad.name, 60)]);
  if (!text.trim() && (needText || !files.length)) return needText ? tr('Escreva o pedido: a primeira linha vira o título.') : tr('Escreva uma mensagem ou anexe um arquivo.');
  const links = needText ? '' : withFileLinks('', files.map((f) => ({ name: f.name, attachmentId: '00000000-0000-0000-0000-000000000000' })));
  if (text.trim().length + links.length > CHAT_TEXT_MAX) return tr('O texto passou de 20.000 caracteres.');
  return '';
}

/** Sobe um arquivo para a tarefa (ou a conversa), com o login de quem usa. Devolve o id do anexo no Paperclip. */
async function pcUpload(issueId: string, f: OutgoingFile): Promise<string> {
  const form = new FormData();
  // O tipo vai explícito: sem ele, o navegador manda "application/octet-stream" para .md, .csv e outros.
  form.append('file', f.blob.slice(0, f.blob.size, fileType(f.name, f.type)), f.name);
  const res = await pcWrite('POST', `${base()}/issues/${encodeURIComponent(issueId)}/attachments`, form);
  const att = (await res.json()) as { id?: unknown } | null;
  const id = typeof att?.id === 'string' ? att.id : '';
  if (!UUID_RE.test(id)) throw new WriteError(502, '');
  return id;
}

/**
 * Sobe, um de cada vez, os arquivos que ainda não estão nesta tarefa, e devolve os ids na ordem em que foram escolhidos.
 * Cada arquivo guarda onde ficou: depois de uma falha, tentar de novo só sobe o que faltou.
 */
async function uploadAll(issueId: string, files: readonly OutgoingFile[], progress?: Progress): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) {
    let id = f.issueId === issueId ? f.attachmentId : undefined;
    if (!id) {
      progress?.(ids.length, files.length);
      try {
        id = await pcUpload(issueId, f);
      } catch (err) {
        throw new UploadFailed(f.name, err);
      }
      f.attachmentId = id;
      f.issueId = issueId;
    }
    ids.push(id);
  }
  return ids;
}

/** Tira do Paperclip um arquivo que subiu mas não foi com mensagem nenhuma (a pessoa desistiu dele depois de uma falha). */
export async function clipvilleDropUpload(attachmentId: string): Promise<void> {
  if (!UUID_RE.test(attachmentId)) return;
  try {
    await pcWrite('DELETE', `/api/attachments/${encodeURIComponent(attachmentId)}`);
  } catch {
    // Fica guardado no Paperclip, solto: nenhum agente o recebe.
  }
}

export async function clipvilleChatSend(agentId: string, text: string, clientRequestId: string, files: readonly OutgoingFile[] = [], progress?: Progress): Promise<ChatResult<ChatMessage>> {
  const typed = text.trim();
  const problem = outgoingProblem(typed, files, false);
  if (problem) return { ok: false, text: problem };
  if (!UUID_RE.test(clientRequestId)) return { ok: false, text: tr('Não consegui preparar o envio. Recarregue a página.') };
  if (chatOff) return { ok: false, text: tr(CHAT_OFF) };
  try {
    if (!(await writableAgent(agentId))) return { ok: false, text: tr(CHAT_PAUSED) };
    let chat = await pc<PcChat | null>(chatPath(agentId));
    if (!chat) {
      try {
        chat = await (await pcPost(chatPath(agentId), {})).json() as PcChat;
      } catch (err) {
        if (!(err instanceof WriteError) || err.status !== 409) throw err;
        chat = await pc<PcChat | null>(chatPath(agentId));
        if (!chat) throw err;
      }
    }
    assertOwnChat(chat, agentId);
    const attachmentIds = await uploadAll(chat.id, files, progress);
    const body = withFileLinks(typed, files);
    const res = await pcPost(`${issuePath(chat.id)}/comments`, { body, clientRequestId, ...(attachmentIds.length ? { attachmentIds } : {}) });
    const message = chatMessage(await res.json() as PcComment);
    rememberIssue(chat);
    wrote(agentId, body === '/new' ? tr('Nova conversa iniciada.') : files.length ? tr('Mensagem enviada com {0}.', [fileCount(files.length)]) : tr('Mensagem enviada.'));
    return { ok: true, value: message };
  } catch (err) {
    return chatError(err);
  }
}

export function clipvilleChatReset(agentId: string, clientRequestId: string): Promise<ChatResult<ChatMessage>> {
  return clipvilleChatSend(agentId, '/new', clientRequestId);
}

export async function clipvilleChatRead(agentId: string, issueId: string, commentId: string, commentAt: string): Promise<boolean> {
  if (!UUID_RE.test(issueId) || !UUID_RE.test(commentId) || issueInfo.get(issueId)?.kind !== 'mine' || openChatAgent !== agentId) return false;
  const mark: ReadMark = { read: true, at: pcTime(commentAt) };
  readMarks.set(issueId, mark);
  try {
    await pcPost(`${issuePath(issueId)}/read`, { throughCommentId: commentId });
    mark.doneAt = Date.now();
    hub.kick();
    return true;
  } catch {
    dropMark(issueId, mark);
    return false;
  }
}

/**
 * A janela mostrou a tarefa até a mensagem de `latestAt` (0.8.3). Se a tarefa está entre as que têm resposta não lida,
 * marca como lida. Se não está, não grava nada, mas a hora fica anotada: a janela lê a tarefa mais vezes do que a tela lê
 * a lista, e a resposta que ela acabou de mostrar pode só entrar na lista depois de a pessoa já ter saído dali (0.13.0).
 */
export async function clipvilleTaskSeen(taskId: string, latestAt: string): Promise<void> {
  if (openTaskId !== taskId || !UUID_RE.test(taskId)) return;
  taskShown.set(taskId, latestAt);
  const i = unreadTasks.find((x) => x.id === taskId);
  if (i) await markShown(i);
}

/**
 * Marca como lida no Paperclip, com o login de quem usa, a tarefa cuja resposta a janela já mostrou: é a mesma marca que a
 * tela do Paperclip põe ao abrir a tarefa, e vale lá também. A resposta que chegou depois do que a janela mostrou fica por
 * ler. Uma vez por resposta: se a pessoa a devolver a não lida no Paperclip, ela continua não lida.
 */
async function markShown(i: PcIssue): Promise<void> {
  const taskId = i.id;
  const reply = i.lastExternalCommentAt ?? '';
  const key = `${taskId}:${reply}`;
  if (taskReadTried.has(key) || !(Date.parse(taskShown.get(taskId) ?? '') >= Date.parse(reply))) return;
  taskReadTried.add(key);
  const mark: ReadMark = { read: true, at: pcTime(reply) };
  readMarks.set(taskId, mark);
  try {
    await pcPost(`${issuePath(taskId)}/read`, {});
    mark.doneAt = Date.now();
    unreadTasks = unreadTasks.filter((x) => x.id !== taskId);
    hub.kick();
  } catch (err) {
    dropMark(taskId, mark);
    console.warn('[clipville] não consegui marcar a tarefa como lida:', err instanceof Error ? err.message : err);
  }
}

// ------------------------------------------------------------------ central de mensagens (0.13.0)
// Pedido de 12/12/2026: ver de uma vez tudo o que tem resposta por ler e marcar como lida sem abrir. A marca é a mesma que
// a tela do Paperclip põe ao abrir a tarefa, e só guarda até onde esta pessoa leu: a tarefa, os comentários e o que as
// outras pessoas veem não mudam, e nada é apagado.

/** Uma resposta da lista: de quem, o destino (a conversa, "chat", ou o id da tarefa) e a hora da resposta mostrada. */
export interface ClipvilleReadTarget {
  key: string;
  agentId: string;
  dest: string;
  at: number;
}

export interface ClipvilleReadOutcome {
  /** As que deram certo, as que já têm outra resposta, mais nova que a da lista, e as que o Paperclip recusou. */
  done: string[];
  newer: string[];
  failed: string[];
  /** A frase do primeiro erro. */
  error?: string;
}

/**
 * Esta tela já marcou a resposta como lida, mesmo que o retrato que está nela ainda seja o de antes da marca (com uma
 * leitura no ar, o retrato novo só sai quando ela acaba). O contador e a central de mensagens perguntam aqui.
 */
export function clipvilleIsRead(agentId: string, dest: string, at: number): boolean {
  const mark = readMarks.get(dest === 'chat' ? myChats.get(agentId)?.id ?? '' : dest);
  return !!mark?.read && at <= mark.at;
}

/** O que o "Desfazer" precisa de cada resposta marcada como lida. */
interface ReadUndo {
  id: string;
  agentId: string;
  mark: ReadMark;
  issue?: PcIssue;
  count?: number;
  /** Na conversa: a mensagem até onde você já tinha lido antes ('' = nunca tinha lido nada). */
  before?: string;
}
const readUndo = new Map<string, ReadUndo>();
/** Quantas marcas vão ao Paperclip ao mesmo tempo. */
const READS_AT_ONCE = 4;

/** A mensagem conta no "por ler" do Paperclip: escrita por um agente, e não um aviso do sistema. */
const countsUnread = (c: PcComment): boolean => !!c.authorAgentId && !c.deletedAt && c.authorType !== 'system' && (c.origin ?? 'comment') === 'comment' && c.presentation?.kind !== 'system_notice';

async function inBatches<T>(list: readonly T[], run: (item: T) => Promise<void>): Promise<void> {
  for (let k = 0; k < list.length; k += READS_AT_ONCE) await Promise.all(list.slice(k, k + READS_AT_ONCE).map(run));
}

/** O começo da resposta mais recente (em Markdown) e quem escreveu, quando não foi o agente da linha. null: não deu para ler. */
export async function clipvilleReplyPreview(agentId: string, dest: string): Promise<{ body: string; author?: string } | null> {
  const id = dest === 'chat' ? myChats.get(agentId)?.id ?? '' : dest;
  if (!UUID_RE.test(id)) return null;
  try {
    const raw = await pc<PcComment[]>(`${issuePath(id)}/comments?order=desc&limit=5`);
    const last = raw.filter((c) => !c.deletedAt).map((c) => taskMessage(c, agentId)).find((m) => !m.mine && m.body.trim());
    return last ? { body: last.body.slice(0, 4_000), ...(last.author ? { author: last.author } : {}) } : null;
  } catch {
    return null;
  }
}

/** Marca uma conversa como lida até a resposta que a lista mostrava. Devolve até onde ela já estava lida antes. */
async function markChatRead(agentId: string, at: number): Promise<string> {
  const chat = myChats.get(agentId);
  if (!chat) throw new WriteError(404, '');
  assertOwnChat(chat, agentId);
  const raw = await pc<PcComment[]>(`${issuePath(chat.id)}/comments?order=desc&limit=${CHAT_LIMIT}`);
  // Um milissegundo de folga: a lista de conversas traz a hora com mais casas do que os comentários.
  const from = raw.findIndex((c) => !at || pcTime(c.createdAt) <= at + 1);
  if (from < 0) throw new WriteError(404, '');
  let left = chat.unreadMessageCount ?? 0;
  let before = '';
  for (const c of raw.slice(from)) {
    if (left > 0) {
      if (countsUnread(c)) left--;
    } else {
      before = c.id;
      break;
    }
  }
  await pcPost(`${issuePath(chat.id)}/read`, { throughCommentId: raw[from].id });
  return before;
}

/**
 * Marca respostas como lidas sem abrir, com o login de quem usa. A lista e o contador mudam na hora; se o Paperclip
 * recusar, a resposta volta para a lista. A marca de uma tarefa vale para tudo o que chegou até agora, então antes dela a
 * lista do Paperclip é lida de novo: a tarefa que recebeu outra resposta nesse meio-tempo fica por ler (`newer`).
 */
export async function clipvilleMarkRead(targets: readonly ClipvilleReadTarget[]): Promise<ClipvilleReadOutcome> {
  const out: ClipvilleReadOutcome = { done: [], newer: [], failed: [] };
  let todo: Array<ClipvilleReadTarget & { undo: ReadUndo }> = [];
  for (const t of targets) {
    const chat = t.dest === 'chat' ? myChats.get(t.agentId) : undefined;
    const issue = t.dest === 'chat' ? undefined : unreadTasks.find((i) => i.id === t.dest);
    const id = chat?.id ?? issue?.id ?? '';
    if (!UUID_RE.test(id)) {
      // Já foi lida em outra aba ou no Paperclip, e a tela ainda não sabia: nada a gravar, só a linha sai.
      readMarks.set(t.dest, { read: true, at: t.at, doneAt: Date.now() });
      out.done.push(t.key);
      continue;
    }
    const mark: ReadMark = { read: true, at: t.at };
    readMarks.set(id, mark);
    todo.push({ ...t, undo: { id, agentId: t.agentId, mark, ...(issue ? { issue } : {}), ...(chat ? { count: chat.unreadMessageCount ?? 0 } : {}) } });
  }
  hub.redraw();
  const refused = (t: ClipvilleReadTarget & { undo: ReadUndo }, err: unknown): void => {
    dropMark(t.undo.id, t.undo.mark);
    out.failed.push(t.key);
    const why = chatError(err);
    if (!why.ok) out.error ??= why.text;
  };
  try {
    if (todo.some((t) => t.undo.issue)) {
      const fresh = await soft(pc<PcIssue[]>(`${base()}/issues?unreadForUserId=me`));
      if (Array.isArray(fresh)) {
        unreadTasks = fresh.filter(isTaskReply);
        todo = todo.filter((t) => {
          const now = t.undo.issue && unreadTasks.find((i) => i.id === t.undo.id);
          if (!now || pcTime(now.lastExternalCommentAt) <= t.at) return true;
          dropMark(t.undo.id, t.undo.mark);
          out.newer.push(t.key);
          return false;
        });
      }
    }
    await inBatches(todo, async (t) => {
      try {
        if (t.undo.issue) await pcPost(`${issuePath(t.undo.id)}/read`, {});
        else t.undo.before = await markChatRead(t.agentId, t.at);
        t.undo.mark.doneAt = Date.now();
        readUndo.set(t.key, t.undo);
        out.done.push(t.key);
      } catch (err) {
        refused(t, err);
      }
    });
  } catch (err) {
    // A leitura de antes das marcas falhou (login vencido): nenhuma foi marcada.
    for (const t of todo) refused(t, err);
  }
  if (out.newer.length || out.failed.length) hub.redraw();
  hub.kick();
  return out;
}

/** O "Desfazer" da central: as respostas voltam a não lidas, como estavam antes da marca. */
export async function clipvilleUndoRead(keys: readonly string[]): Promise<ClipvilleReadOutcome> {
  const out: ClipvilleReadOutcome = { done: [], newer: [], failed: [] };
  const list = keys.flatMap((key) => {
    const undo = readUndo.get(key);
    return undo ? [{ key, undo }] : [];
  });
  for (const { undo } of list) {
    undo.mark = { read: false, at: 0, issue: undo.issue, count: undo.count };
    readMarks.set(undo.id, undo.mark);
    restoreUnread(undo.id, undo.mark);
    if (undo.count) quietChats.add(undo.agentId);
    // A janela pode marcar de novo como lida esta mesma resposta, mas só se a pessoa abrir a tarefa outra vez.
    for (const tried of taskReadTried) if (tried.startsWith(`${undo.id}:`)) taskReadTried.delete(tried);
    taskShown.delete(undo.id);
  }
  hub.redraw();
  await inBatches(list, async ({ key, undo }) => {
    try {
      await pcWrite('DELETE', `${issuePath(undo.id)}/read`);
      // Numa conversa, sem marca nenhuma contariam todas as mensagens do agente: volta a marca de antes.
      if (undo.before) await pcPost(`${issuePath(undo.id)}/read`, { throughCommentId: undo.before });
      undo.mark.doneAt = Date.now();
      readUndo.delete(key);
      out.done.push(key);
    } catch (err) {
      dropMark(undo.id, undo.mark);
      out.failed.push(key);
      const why = chatError(err);
      if (!why.ok) out.error ??= why.text;
    }
  });
  hub.kick();
  return out;
}

const taskPage = (i: PcIssue): string => pcPage(`issues/${encodeURIComponent(i.identifier || i.id)}`);
const isClosed = (status: string): boolean => status === 'done' || status === 'cancelled';

/**
 * Cria a tarefa para o coordenador. Sem arquivo, num pedido só, como na etapa 3. Com arquivo, em três passos, para o
 * agente receber os arquivos na mesma rodada em que recebe a tarefa:
 * 1. a tarefa nasce guardada (backlog) e sem responsável, e por isso ninguém acorda;
 * 2. os arquivos sobem para ela;
 * 3. um pedido só entrega a tarefa ao agente, muda para "a fazer" e põe o comentário com os arquivos. O Paperclip acorda
 *    o agente uma vez, com esse comentário e os arquivos dele na mensagem de trabalho (a "Attachment directive" manda o
 *    agente baixar e ler cada um).
 * Repetir com a mesma chave (depois de uma falha) devolve a mesma tarefa: os arquivos que já subiram não sobem de novo,
 * e a entrega não se repete se já tinha acontecido. A janela mantém a chave mesmo quando a pessoa corrige o texto depois
 * da falha (outra chave criaria uma segunda tarefa); por isso a entrega leva o título e o texto de novo, já corrigidos.
 */
export async function clipvilleOrder(agentId: string, text: string, idempotencyKey: string, files: readonly OutgoingFile[] = [], progress?: Progress): Promise<ChatResult<{ id: string; ref: string; url: string; title: string }>> {
  const title = taskTitle(text);
  if (!title || text.length > CHAT_TEXT_MAX || !UUID_RE.test(idempotencyKey)) return { ok: false, text: tr('Escreva um pedido de até 20.000 caracteres.') };
  const problem = outgoingProblem(text, files, true);
  if (problem) return { ok: false, text: problem };
  if (!orderAgents().some((a) => a.id === agentId)) return { ok: false, text: tr('Tarefa nova é com o coordenador.') };
  try {
    const agent = await writableAgent(agentId);
    if (!agent) return { ok: false, text: tr(CHAT_PAUSED) };
    let issue: PcIssue;
    if (!files.length) {
      issue = await (await pcPost(`${base()}/issues`, { title, description: text, status: 'todo', priority: 'medium', assigneeAgentId: agentId, idempotencyKey })).json() as PcIssue;
    } else {
      issue = await (await pcPost(`${base()}/issues`, { title, description: text, status: 'backlog', priority: 'medium', idempotencyKey })).json() as PcIssue;
      if (!UUID_RE.test(issue?.id ?? '')) throw new WriteError(502, '');
      const delivered = issue.assigneeAgentId === agentId && issue.status !== 'backlog';
      if (!delivered) {
        const attachmentIds = await uploadAll(issue.id, files, progress);
        const res = await pcWrite('PATCH', issuePath(issue.id), {
          title,
          description: text,
          assigneeAgentId: agentId,
          status: 'todo',
          comment: withFileLinks(tr('Arquivos do pedido:'), files),
          commentClientRequestId: idempotencyKey,
          attachmentIds,
        });
        issue = { ...issue, ...((await res.json()) as Partial<PcIssue>) };
      }
    }
    if (!UUID_RE.test(issue?.id ?? '')) throw new WriteError(502, '');
    rememberIssue(issue);
    wrote(agentId, files.length ? tr('Tarefa {0} criada para {1}, com {2}.', [issue.identifier, agent.name, fileCount(files.length)]) : tr('Tarefa {0} criada para {1}.', [issue.identifier, agent.name]));
    return { ok: true, value: { id: issue.id, ref: issue.identifier, url: taskPage(issue), title: issue.title } };
  } catch (err) {
    return chatError(err);
  }
}

/** Resultado de liberar os sites de um formulário na lista de rede de um agente (0.11.0). */
export type SitesResult =
  | { ok: true; agentName: string; added: string[] }
  | { ok: false; agentName: string; reason: 'notfound' | 'nolist' | 'full' | 'forbidden' | 'login' | 'error'; detail?: string };

/**
 * Põe na lista de rede de um agente (a lista de sites que a caixa de areia dele deixa abrir) os sites dos endereços do
 * formulário, com o login de quem envia: o Paperclip só aceita de quem pode configurar o agente (dono ou administrador).
 * Lê a lista do momento e grava só a chave `networkAllowlist` (o Paperclip junta com o resto da configuração do
 * agente); nunca tira nada da lista e nunca liga a lista num agente que não usa. Agente sem lista (`networkScope`
 * diferente de "allowlist") fica como está. Só nomes de site público, conferidos em form-format.js.
 */
export async function clipvilleFormSites(agentKey: string, urls: readonly string[]): Promise<SitesResult> {
  const hosts = siteHosts(urls);
  let agentName = '';
  try {
    const fresh = await pc<PcAgent[]>(`${base()}/agents`);
    const agent = fresh.find((a) => a.status !== 'terminated' && matchesAgent(a, agentKey));
    if (!agent) return { ok: false, agentName, reason: 'notfound' };
    agentName = agent.name;
    if (!hosts.length) return { ok: true, agentName, added: [] };
    const cfg = (agent.adapterConfig ?? {}) as { networkScope?: unknown; networkAllowlist?: unknown };
    if (cfg.networkScope !== 'allowlist' || !Array.isArray(cfg.networkAllowlist)) return { ok: false, agentName, reason: 'nolist' };
    const now = cfg.networkAllowlist.filter((x): x is string => typeof x === 'string');
    const known = new Set(now.map((x) => x.trim().toLowerCase()));
    const added = hosts.filter((h) => !known.has(h));
    if (!added.length) return { ok: true, agentName, added: [] };
    if (now.length + added.length > FORM_LIMITS.networkList) return { ok: false, agentName, reason: 'full' };
    await pcWrite('PATCH', `/api/agents/${encodeURIComponent(agent.id)}`, { adapterConfig: { networkAllowlist: [...now, ...added] } });
    return { ok: true, agentName, added };
  } catch (err) {
    if (err instanceof LoginExpired) return { ok: false, agentName, reason: 'login' };
    if (err instanceof WriteError && (err.status === 403 || err.status === 401)) return { ok: false, agentName, reason: 'forbidden' };
    return { ok: false, agentName, reason: 'error', detail: err instanceof WriteError ? String(err.status) : '' };
  }
}

export async function clipvilleComment(agentId: string, issueId: string, text: string, clientRequestId: string, files: readonly OutgoingFile[] = [], progress?: Progress): Promise<ChatResult<{ ref: string; url: string; message: ChatMessage }>> {
  const typed = text.trim();
  const problem = outgoingProblem(typed, files, false);
  if (problem) return { ok: false, text: problem };
  if (!UUID_RE.test(clientRequestId)) return { ok: false, text: tr('Não consegui preparar o envio. Recarregue a página.') };
  const unavailable = { ok: false, text: tr('Esta tarefa deixou de estar aberta para este agente. Escolha outra tarefa.') } as const;
  if (!UUID_RE.test(issueId)) return unavailable;
  try {
    const [agent, issue] = await Promise.all([writableAgent(agentId), pc<PcIssue>(issuePath(issueId))]);
    if (!agent) return { ok: false, text: tr(CHAT_PAUSED) };
    // Confere na tarefa lida agora, e não na lista de 5 em 5 segundos: a tarefa recém-criada pela janela pode ainda não estar nela.
    if (issue.conversationAgentId || issue.assigneeAgentId !== agentId || isClosed(issue.status) || (issue.companyId && issue.companyId !== companyId)) return unavailable;
    const attachmentIds = await uploadAll(issueId, files, progress);
    const res = await pcPost(`${issuePath(issueId)}/comments`, { body: withFileLinks(typed, files), clientRequestId, ...(attachmentIds.length ? { attachmentIds } : {}) });
    const message = taskMessage((await res.json()) as PcComment, agentId);
    wrote(agentId, files.length ? tr('Você comentou na {0}, com {1}.', [issue.identifier, fileCount(files.length)]) : tr('Você comentou na {0}.', [issue.identifier]));
    return { ok: true, value: { ref: issue.identifier, url: taskPage(issue), message } };
  } catch (err) {
    return chatError(err);
  }
}

/** Uma tarefa aberta na janela: o cabeçalho que ela mostra. */
export interface ClipvilleTask {
  id: string;
  ref: string;
  /** O número da tarefa-mãe, quando esta é uma etapa de outro pedido. */
  parentRef?: string;
  title: string;
  status: string;
  /** "em andamento", "concluída"... */
  statusLabel: string;
  open: boolean;
  assigneeAgentId: string | null;
  url: string;
}

/** Um comentário de tarefa, do jeito que a janela mostra: quem não é você nem o agente da janela leva o nome junto. */
function taskMessage(c: PcComment, agentId: string): ChatMessage {
  const mine = !!me && c.authorUserId === me && !c.authorAgentId;
  const author = mine || c.authorAgentId === agentId ? undefined
    : c.authorAgentId ? agents.find((a) => a.id === c.authorAgentId)?.name ?? tr('Outro agente')
    : c.authorUserId ? tr('Outra pessoa')
    : 'Paperclip';
  return { id: c.id, body: c.body, createdAt: c.createdAt, mine, reset: false, agentReply: !!c.authorAgentId, ...(author ? { author } : {}) };
}

/**
 * Lê uma tarefa para mostrar na janela: o pedido (a descrição, como a primeira mensagem) e os comentários. Só tarefa da
 * empresa, e nunca uma conversa (a de outra pessoa não aparece aqui). Com `afterId`, só os comentários novos.
 */
export async function clipvilleTaskLoad(agentId: string, taskId: string, afterId?: string): Promise<ChatResult<{ task: ClipvilleTask; messages: ChatMessage[]; cursor?: string }>> {
  if (!UUID_RE.test(taskId)) return { ok: false, text: tr('Esta tarefa não está disponível aqui.') };
  try {
    const issue = await pc<PcIssue>(issuePath(taskId));
    if (!issue?.id || issue.id !== taskId || issue.conversationAgentId || (issue.companyId && issue.companyId !== companyId)) return { ok: false, text: tr('Esta tarefa não está disponível aqui.') };
    rememberIssue(issue);
    await knowParents([issue]);
    const incremental = !!afterId && UUID_RE.test(afterId);
    const query = incremental ? `order=asc&limit=${CHAT_LIMIT}&after=${encodeURIComponent(afterId)}` : `order=desc&limit=${CHAT_LIMIT}`;
    const raw = await pc<PcComment[]>(`${issuePath(taskId)}/comments?${query}`);
    const ordered = incremental ? raw : raw.slice().reverse();
    const messages = ordered.filter((c) => c.id !== afterId && !c.deletedAt).map((c) => taskMessage(c, agentId));
    const description = issue.description?.trim();
    if (!incremental && description) {
      const mine = !!me && issue.createdByUserId === me;
      const author = mine ? undefined : issue.createdByAgentId ? agents.find((a) => a.id === issue.createdByAgentId)?.name ?? tr('Outro agente') : tr('Pedido');
      messages.unshift({ id: `pedido:${issue.id}`, body: description, createdAt: issue.createdAt ?? new Date(0).toISOString(), mine, reset: false, agentReply: false, ...(author ? { author } : {}) });
    }
    const task: ClipvilleTask = {
      id: issue.id,
      ref: issue.identifier,
      ...(parentRefOf(issue.id) ? { parentRef: parentRefOf(issue.id) } : {}),
      title: issue.title,
      status: issue.status,
      statusLabel: statusLabel(issue.status),
      open: !isClosed(issue.status),
      assigneeAgentId: issue.assigneeAgentId,
      url: taskPage(issue),
    };
    return { ok: true, value: { task, messages, cursor: ordered.at(-1)?.id } };
  } catch (err) {
    return chatError(err);
  }
}

/** Busca uma vez cada tarefa-mãe que a tela ainda não sabe nomear (a janela mostra "STA-27 [@STA-22]"). */
async function knowParents(list: readonly PcIssue[]): Promise<void> {
  const ids = [...new Set(list.map((i) => i.parentId).filter((id): id is string => !!id && UUID_RE.test(id) && needIssue(id)))];
  await Promise.all(ids.slice(0, 10).map(async (id) => {
    issueTried.add(id);
    const p = await soft(pc<PcIssue>(`/api/issues/${encodeURIComponent(id)}`));
    if (p?.id) rememberIssue(p);
  }));
}

/** Quantas tarefas fechadas a janela oferece para reabrir. */
const CLOSED_MAX = 5;

/** Uma tarefa fechada que a janela oferece para reabrir: número, título e como ela fechou ("concluída", "cancelada"). */
export interface ClipvilleClosedTask {
  id: string;
  ref: string;
  /** O número da tarefa-mãe, quando esta é uma etapa de outro pedido. */
  parentRef?: string;
  title: string;
  statusLabel: string;
}

/**
 * As últimas tarefas fechadas (concluídas ou canceladas) do agente, da mais recente para a mais antiga, para a janela
 * reabrir uma delas. Lidas com o login de quem usa; só tarefa da empresa e do agente, nunca conversa.
 */
export async function clipvilleClosedTasks(agentId: string): Promise<ChatResult<ClipvilleClosedTask[]>> {
  if (!UUID_RE.test(agentId)) return { ok: true, value: [] };
  try {
    const list = await pc<PcIssue[]>(
      `${base()}/issues?status=done,cancelled&assigneeAgentId=${encodeURIComponent(agentId)}&sortField=updated&sortDir=desc&limit=${CLOSED_MAX * 2}`,
    );
    const chosen = (Array.isArray(list) ? list : [])
      .filter((i) => !!i && UUID_RE.test(i.id) && !!i.identifier && i.assigneeAgentId === agentId && isClosed(i.status)
        && !i.conversationAgentId && (!i.companyId || i.companyId === companyId))
      .slice(0, CLOSED_MAX);
    for (const i of chosen) rememberIssue(i);
    await knowParents(chosen);
    const value = chosen.map((i) => {
      const parentRef = parentRefOf(i.id);
      return { id: i.id, ref: i.identifier, ...(parentRef ? { parentRef } : {}), title: i.title ?? '', statusLabel: statusLabel(i.status) };
    });
    return { ok: true, value };
  } catch (err) {
    return chatError(err);
  }
}

/** A página anexada a um pedido de aprovação, lida com o login de quem usa: o mesmo arquivo que seria publicado. */
export async function clipvillePage(id: string): Promise<{ ok: true; html: string } | { ok: false; text: string }> {
  if (!UUID_RE.test(id)) return { ok: false, text: tr('O pedido aponta para um anexo inválido. Veja pelo Paperclip.') };
  const path = `/api/attachments/${encodeURIComponent(id)}/content`;
  try {
    // 0.12.0: com limite de tempo, como as outras leituras (a página tem até 5 MB: o limite é o de um arquivo).
    return await timed(path, UPLOAD_TIMEOUT_MS, async (signal): Promise<{ ok: true; html: string } | { ok: false; text: string }> => {
      const res = await realFetch(path, { method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'manual', signal });
      if (res.type === 'opaqueredirect' || res.status === 401) return { ok: false, text: tr('Seu login venceu: recarregue a página.') };
      if (!res.ok) return { ok: false, text: tr('O Paperclip não entregou a página (erro {0}). Veja pelo Paperclip.', [res.status]) };
      if (!/html/i.test(res.headers.get('Content-Type') ?? '')) return { ok: false, text: tr('O anexo não é uma página (HTML). Veja pelo Paperclip.') };
      if (Number(res.headers.get('Content-Length') ?? 0) > PAGE_MAX) return { ok: false, text: tr('A página tem mais de 5 MB. Veja pelo Paperclip.') };
      const html = await res.text();
      if (!html.trim()) return { ok: false, text: tr('A página está vazia.') };
      if (html.length > PAGE_MAX) return { ok: false, text: tr('A página tem mais de 5 MB. Veja pelo Paperclip.') };
      return { ok: true, html };
    });
  } catch {
    return { ok: false, text: tr('Não consegui ler a página no Paperclip. Tente de novo.') };
  }
}
