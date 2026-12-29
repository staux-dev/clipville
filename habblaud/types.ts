// Clipville: o que a ponte (client/src/clipville/adapter.ts) acrescenta a cada agente além do que o Habblaud conhece.
// Vai no campo opcional `clipville` de AgentInfo (shared/types.ts). Na montagem este arquivo vira
// shared/clipville-types.ts.

/** Tokens de um período: entrada nova, entrada relida do cache e saída. */
export interface ClipvilleTokens {
  key: 'today' | 'week' | 'all';
  fresh: number;
  cached: number;
  out: number;
}

export interface ClipvilleAgentExtra {
  /** A última rodada falhou (o agente está em "error" no Paperclip). Não é pedido de decisão: não levanta a mão. */
  error?: { text: string; at: number; url?: string };
  /** Agente pausado no Paperclip. */
  paused?: boolean;
  /** Página do chat do Paperclip com este agente. */
  chatUrl?: string;
  /** Por que não dá para conversar agora (agente pausado). */
  chatBlocked?: string;
  chatOff?: boolean;
  chat?: { unread: number; issueRef: string; lastExternalAt?: string };
  /**
   * Tarefas deste agente que você pediu e que têm resposta que você ainda não leu (0.8.3): entram no contador "respostas
   * novas" e, desde a 0.13.0, na central de mensagens.
   */
  taskReplies?: ClipvilleTaskReply[];
  orders?: boolean;
  commentable?: Array<{ id: string; ref: string; parentRef?: string; title: string; running: boolean }>;
  chatQuestion?: ClipvilleCard;
  chatRun?: { state: 'queued' | 'running' | 'failed'; own: boolean; ref?: string; label?: string; at: number };
  /** Página do Paperclip onde se responde o que o agente espera (a tarefa ou o pedido de aprovação). */
  waitUrl?: string;
  /** Página do agente no Paperclip. */
  agentUrl?: string;
  /** Tokens por período (hoje, 7 dias, desde o início). Ausente enquanto o Paperclip não respondeu. */
  tokens?: ClipvilleTokens[];
  /** Quanto as rodadas custariam pela tabela da API (o valor que cada rodada anotou), em dólar, desde o início. */
  apiValueUSD?: number;
  /** A lista de rodadas lida não cobre o histórico inteiro: o valor acima é só das rodadas mais recentes. */
  apiValuePartial?: boolean;
  /** Quanto foi cobrado de verdade (rodadas pagas por chave de API), em dólar, desde o início. */
  billedUSD?: number;
  /** A rodada mais recente do agente. */
  lastRun?: { startedAt: number; durationMs?: number; running?: boolean; failed?: boolean };
  /** O pedido que o agente espera e que dá para responder pelo Clipville (o mais antigo, quando há vários). */
  card?: ClipvilleCard;
  /**
   * 0.12.0: o agente espera uma resposta de outra pessoa (o cartão é de uma tarefa que ela pediu). Não levanta a mão nem
   * conta no "precisa de você": quem abre a tela só fica sabendo. `who` é o nome da pessoa no Clipville.
   */
  waitingOther?: { who: string; reason: string; at: number };
  /**
   * 0.12.0: os seus pedidos que estão com este agente (tarefas principais em que você é a pessoa responsável) e como
   * andam, para a janela de conversa dizer quem trabalha neles agora. Os concluídos ficam uns minutos na lista.
   */
  requests?: ClipvilleRequest[];
}

/**
 * Um pedido seu e como ele anda (0.12.0). `state`: `step` (um agente trabalha numa etapa), `self` (o próprio agente
 * trabalha no pedido), `queued` (uma etapa ou o pedido na fila), `waiting` (espera uma resposta sua), `open` (aberto,
 * sem nada em andamento agora), `done` e `cancelled` (fechado há pouco).
 */
export interface ClipvilleRequest {
  id: string;
  ref: string;
  title: string;
  state: 'step' | 'self' | 'queued' | 'waiting' | 'open' | 'done' | 'cancelled';
  /** Quem trabalha ou está na fila (o nome do agente). */
  who?: string;
  /** A etapa em andamento ou na fila ("STA-110"). */
  stepRef?: string;
  /** Desde quando está assim (ms). */
  at?: number;
}

/**
 * Uma tarefa que você pediu, com resposta que você ainda não leu. `label` é o número como aparece ("STA-27 [@STA-22]") e
 * `at`, a hora da resposta. O resto é da central de mensagens (0.13.0), para dar para saber de que pedido é e como ele
 * está sem abrir.
 */
export interface ClipvilleTaskReply {
  id: string;
  ref: string;
  label: string;
  at: string;
  title: string;
  /** O estado no Paperclip ("done", "cancelled", "in_progress"...) e como ele aparece na tela ("concluída"...). */
  status: string;
  statusLabel: string;
  /** Quando você fez o pedido e, na concluída ou cancelada, quando ela fechou. */
  createdAt?: string;
  closedAt?: string;
  /** O pedido de que esta tarefa é uma etapa. */
  parent?: { ref: string; title: string };
  /** Na tarefa aberta: quem trabalha nela agora, se está na fila ou se espera uma resposta sua. */
  progress?: ClipvilleRequest;
}

/**
 * O que a ponte diz a mais sobre uma conta de assinatura do Claude (desde a 0.9.0). Vai no campo opcional `clipville` de
 * AccountInfo (shared/types.ts); a conta que o tem ganha o cartão de uso na barra de cima, mesmo sem número ainda.
 */
export interface ClipvilleAccountExtra {
  /** Para a dica do cartão: de que rodada e de que agente veio o número, e o aviso de que ele é da conta inteira. */
  note?: string;
  /** 0.9.1: o número veio do medidor do escritório (meter/meter.mjs), e não da rodada de um agente. */
  meter?: boolean;
  /**
   * 0.10.0: a frase da idade do número no cartão, em português, com {0} no lugar da idade (o cartão traduz). Sem ela,
   * vale a do medidor do escritório ou a da rodada. Usada pelo cartão do Codex.
   */
  ageText?: string;
  /** 0.10.0: o nome da origem do número na dica do cartão, em português (o cartão traduz). Usada pelo cartão do Codex. */
  origin?: string;
}

/** Uma opção de uma pergunta. */
export interface ClipvilleOption {
  id: string;
  label: string;
  description?: string;
}

/** Uma pergunta de um cartão de perguntas. */
export interface ClipvilleQuestion {
  id: string;
  prompt: string;
  /** Pode escolher mais de uma opção. */
  multi: boolean;
  /** Sem resposta nela, o "Responder" fica desligado. */
  required: boolean;
  /** Aceita uma resposta escrita ("Outro"). */
  other: boolean;
  /** Pergunta só de texto (sem opções para marcar). */
  text?: boolean;
  options: ClipvilleOption[];
}

/**
 * Pedido de um agente para responder pelo Clipville: pergunta (com opções), confirmação (sim ou não) ou aprovação
 * (com a página à vista). A resposta sai do navegador de quem usa, com o login dessa pessoa no Paperclip.
 */
export interface ClipvilleCard {
  /** Id do cartão (pergunta e confirmação) ou do pedido de aprovação, no Paperclip. */
  id: string;
  kind: 'question' | 'confirm' | 'approval';
  /** O agente que pediu. */
  agentId: string;
  /** "STA-14": a tarefa do cartão, ou a tarefa ligada à aprovação. */
  issueRef?: string;
  /** Página do Paperclip onde o mesmo pedido aparece (a tarefa ou a aprovação). */
  url?: string;
  title: string;
  createdAt: number;
  /** Perguntas (pergunta). */
  questions?: ClipvilleQuestion[];
  /** O pedido em si (confirmação), em Markdown. */
  prompt?: string;
  /** Detalhes do pedido (confirmação), em Markdown. */
  details?: string;
  /** Nome dos botões da confirmação (o padrão é "Sim" e "Não"). */
  acceptLabel?: string;
  rejectLabel?: string;
  /** Dizer "Não" pede motivo. */
  reasonRequired?: boolean;
  /** Dizer "Não" aceita motivo. */
  allowReason?: boolean;
  /** Rótulo e exemplo da caixa do motivo. */
  reasonLabel?: string;
  reasonPlaceholder?: string;
  /** Resumo (aprovação), em Markdown. */
  summary?: string;
  /** Riscos (aprovação). */
  risks?: string[];
  /** O que o agente recomenda (aprovação). */
  recommendation?: string;
  /** Página anexada, para ver antes de aprovar. */
  attachment?: { id: string };
  /** O "aprovado" publica (o Seraph põe a página no ar): onde ela vai ficar. */
  publishes?: { where: string };
  /** Por que não dá para responder por aqui agora ('' ou ausente = dá). */
  blocked?: string;
  /** Outros pedidos do mesmo agente esperando depois deste. */
  more?: number;
}

/**
 * Os números do "Meu dia" que o DayStats do Habblaud não tem (desde a 0.8.0, etapa 6). Vão no campo `clipville` do dia
 * que a ponte devolve em /api/stats (montado em history.ts); sem ele, o painel funciona como no Habblaud.
 */
export interface ClipvilleDayExtras {
  /** Rodadas do dia (pelo começo, ou pela criação se nunca começaram). */
  runs: number;
  /** Rodadas que deram erro (estado failed ou timed_out). */
  failed: number;
  /** Entrada nova e entrada relida do cache, somadas das rodadas do dia. */
  fresh: number;
  cached: number;
  /** Quanto as rodadas do dia custariam pela tabela da API, em dólar. */
  apiUSD: number;
  /** O Paperclip recusou a leitura de custo para quem abriu a página: o painel mostra um traço. */
  costHidden: boolean;
  /** Todas as tarefas criadas no dia, por pessoa ou por agente (só para conferir; a tela não mostra). */
  tasksCreated: number;
  /** Rodadas do dia por conta de IA (o id da conta no retrato). */
  accounts: Record<string, { runs: number }>;
  /** O histórico foi cortado nas últimas 1.000 rodadas: o dia mais antigo que ficou inteiro (AAAA-MM-DD). */
  historyFrom?: string;
}
