// Clipville: conversa, tarefa nova e comentário no mapa do Habblaud. Licença MIT (NOTICE.md).
// Desde a 0.5.0: arquivos junto da mensagem (botão, arrastar ou colar imagem) e a tarefa aberta na própria janela, com o
// pedido, os comentários e o estado dela.
// Desde a 0.5.1: três pontinhos que se mexem enquanto o agente trabalha no que a janela mostra, e a lista "Tarefas
// fechadas", que reabre na janela uma tarefa já concluída ou cancelada.
// Desde a 0.13.0: a central de mensagens (inbox.ts). A mesma janela, aberta pelo contador "respostas novas", fica mais larga
// e ganha a lista do que está por ler ao lado da conversa; em tela estreita, a lista e a conversa se revezam.
import type { AgentInfo } from '../../../shared/types';
import type { UiContext } from '../ui/context';
import { h, iconButton, setAttr, setHidden, setText, setTitle } from '../ui/dom';
import { formatClock } from '../ui/format';
import { ICONS } from '../ui/icons';
import { Movable } from '../ui/movable';
import { focusPermission } from '../ui/permission';
import { clipvilleChatLoad, clipvilleChatRead, clipvilleChatReset, clipvilleChatSend, clipvilleClosedTasks, clipvilleComment, clipvilleDropUpload, clipvilleOrder, clipvilleState, clipvilleTaskLoad, clipvilleTaskSeen, refWithParent, type ClipvilleClosedTask, type ClipvilleTask } from './adapter';
import { CHAT_TEXT_MAX, FILE_ACCEPT, FILE_BYTES_MAX, FILES_MAX, fileType, sizeLabel, taskTitle, waitingSince, type ChatMessage, type OutgoingFile } from './chat-model';
import { dots, elapsed, requestText } from './chat-parts';
import { CHAT, ClipvilleInbox, type InboxItem } from './inbox';
import { markdown } from './md-lite';
import { isOwnPage } from './paperclip-link';
import { tr } from '../../../shared/i18n';

export function openClipvilleChat(agentId: string, opener?: HTMLElement | null): void {
  window.dispatchEvent(new CustomEvent('clipville:open-chat', { detail: { agentId, opener } }));
}

function pageLink(text: string, url: string): HTMLAnchorElement | null {
  return isOwnPage(url) ? h('a', { class: 'cv-link', text, attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } }) : null;
}

/** Imagem colada vem como "image.png": ganha um nome que diz quando foi colada ("imagem-142305.png"). */
function pastedName(file: File): string {
  if (file.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(file.name)) return file.name;
  const ext = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1]?.toLowerCase() ?? (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const d = new Date();
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${tr('imagem')}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${ext}`;
}

interface Draft {
  text: string;
  id: string;
  busy: boolean;
  error?: string;
  retry?: boolean;
  files: OutgoingFile[];
  /** "Enviando os arquivos (2 de 3)…", enquanto os arquivos sobem. */
  progress?: string;
}

interface Conversation {
  messages: ChatMessage[];
  cursor?: string;
  readId?: string;
  drafts: Map<string, Draft>;
}

/** Uma tarefa aberta na janela: o pedido e os comentários, lidos do Paperclip. */
interface TaskThread {
  messages: ChatMessage[];
  cursor?: string;
  task?: ClipvilleTask;
  loaded: boolean;
  error: string;
}

type TaskItem = { id: string; ref: string; parentRef?: string; title: string };

const ORDER = 'order';
const RESET = 'reset';
/** O mesmo texto da ponte (adapter.ts), que já chega traduzido: compare sempre com tr(CHAT_OFF). */
const CHAT_OFF = 'O chat com agentes está desligado neste Paperclip.';
/** Quanto tempo o resultado de um envio ("Comentário enviado.") fica na linha de estado. */
const RESULT_MS = 10_000;
/** Depois de você escrever, o Paperclip acorda o agente em segundos: os pontinhos esperam por ele até 1 minuto. */
const WAKE_MS = 60_000;
/** Com o agente ocupado em outra rodada, a sua mensagem espera na fila: os pontinhos ficam até 30 minutos. */
const QUEUE_MS = 30 * 60_000;
/**
 * As linhas da caixa de texto: conversa e comentário, e tarefa nova. Desde a 0.12.0, 4 e 6 (antes, 2 e 4): a caixa
 * ficou uns 70% mais alta (10/12/2026), para caber um pedido mais longo à vista.
 */
const CHAT_ROWS = 4;
const ORDER_ROWS = 6;

export class ClipvilleChatWindow {
  readonly el: HTMLElement;
  private agentId = '';
  /** A janela está como central de mensagens: com a lista do que está por ler, e a conversa só depois de escolher uma. */
  private center = false;
  private opener?: HTMLElement | null;
  /** O destino do texto: CHAT, ORDER ou o id de uma tarefa (a janela mostra a tarefa). */
  private dest = CHAT;
  private destKey = '';
  private view = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private reading = false;
  private readAgain = false;
  private readError = '';
  private loaded = false;
  private resetOpen = false;
  private lastResult: { text: string; at: number; url?: string; ref?: string } | null = null;
  /** Arquivo recusado ao anexar ("Não anexei ..."), até a próxima ação. */
  private notice = '';
  /** O que está desenhado na área de mensagens ('chat' ou o id da tarefa): ao trocar, a lista vai para o fim. */
  private shown = '';
  private filesKey = '';
  private threads = new Map<string, Conversation>();
  private tasks = new Map<string, TaskThread>();
  /** Tarefas criadas por esta janela, por agente: aparecem nos destinos antes de a lista do Paperclip trazê-las. */
  private created = new Map<string, TaskItem[]>();
  /** As últimas tarefas fechadas de cada agente, para a lista "Tarefas fechadas". */
  private closed = new Map<string, ClipvilleClosedTask[]>();
  private closedBusy = new Set<string>();
  private closedAgain = new Set<string>();
  /**
   * Por agente e destino, a sua mensagem depois da qual o agente já começou uma rodada ali. Quando essa rodada termina
   * sem resposta, os pontinhos apagam (em vez de esperar o minuto inteiro).
   */
  private ran = new Map<string, number>();
  /** O agente trabalhando no que a janela mostra: três pontinhos no lugar onde a resposta vai aparecer. */
  private typing = h('div', { class: 'cv-chat__typing', hidden: true, attrs: { 'aria-hidden': 'true' } }, dots());
  /** A mensagem subindo (do clique em "Enviar" até o Paperclip guardar): pontinhos antes de "Enviando…". */
  private sending = dots();
  private title = h('h2', { class: 'ui-term__name', attrs: { id: 'cv-chat-title' } });
  private role = h('span', { class: 'ui-term__room' });
  private account = h('span', { class: 'cv-chat__account' });
  private presence = h('div', { class: 'cv-chat__presence' });
  private complete = h('span');
  /**
   * 0.12.0 (10/12/2026): os seus pedidos com este agente e quem trabalha neles agora ("Bilbo está
   * trabalhando na STA-110, uma etapa do seu pedido STA-104"). Só na conversa e na tarefa nova.
   */
  private requests = h('div', { class: 'cv-chat__requests', role: 'status', hidden: true, attrs: { 'aria-label': tr('Seus pedidos com este agente') } });
  private taskHead = h('div', { class: 'cv-chat__task', hidden: true });
  private taskRef = h('strong');
  private taskName = h('span', { class: 'cv-chat__task-title' });
  private taskState = h('span', { class: 'cv-chat__badge' });
  private taskLink = h('span');
  private messages = h('div', { class: 'cv-chat__messages', role: 'log', tabIndex: 0, attrs: { 'aria-label': tr('Mensagens da conversa') } });
  private empty = h('p', { class: 'cv-chat__empty' });
  private destinations = h('div', { class: 'cv-chat__destinations', role: 'group', attrs: { 'aria-label': tr('Destino do texto') } });
  private question = this.button(tr('Ver pergunta'), () => this.showQuestion());
  private reset = this.button(tr('Nova conversa'), () => this.askReset());
  private resetRow = h('div', { class: 'cv-chat__reset', hidden: true });
  private taskNote = h('div', { class: 'cv-chat__closed', role: 'status', hidden: true });
  private taskNoteText = h('span');
  private text = h('textarea', { attrs: { id: 'cv-chat-text', maxlength: CHAT_TEXT_MAX, rows: CHAT_ROWS } });
  private label = h('label', { class: 'cv-chat__label', text: tr('Mensagem'), attrs: { for: 'cv-chat-text' } });
  private hint = h('p', { class: 'cv-chat__hint' });
  private send = this.button(tr('Enviar'), () => void this.submit());
  private inputRow = h('div', { class: 'cv-chat__input' });
  private attach: HTMLButtonElement;
  private fileInput = h('input', { type: 'file', hidden: true, attrs: { multiple: true, accept: FILE_ACCEPT, tabindex: -1, 'aria-hidden': 'true' } });
  private fileList = h('ul', { class: 'cv-chat__files', attrs: { 'aria-label': tr('Arquivos que vão junto') } });
  private attachRow = h('div', { class: 'cv-chat__attachrow' });
  private status = h('div', { class: 'cv-chat__status', role: 'status' });
  private statusText = h('span');
  private statusLink = h('span');
  private retry = this.button(tr('Tentar de novo'), () => void this.submit(this.resetOpen));
  private centerTitle = h('h2', { class: 'ui-term__name cv-chat__center', text: tr('Central de mensagens'), hidden: true, attrs: { id: 'cv-inbox-title' } });
  /** Só em tela estreita (clipville.css): em tela larga, a lista está ao lado. */
  private back = this.button(tr('Voltar à lista'), () => this.backToList());
  private who = h('div', { class: 'cv-chat__agent' }, this.title, this.role, this.account);
  private closeBtn = iconButton(ICONS.close, tr('Fechar conversa (Esc)'), () => this.close());
  /** A conversa inteira; na central sem conversa escolhida, dá lugar à frase de `pickHint`. */
  private main: HTMLElement;
  private pickHint = h('p', { class: 'cv-chat__pick', hidden: true });
  private inbox: ClipvilleInbox;
  private movable: Movable;

  constructor(private ctx: UiContext) {
    this.back.classList.add('cv-chat__back');
    const header = h('div', { class: 'ui-term__bar cv-chat__bar' }, this.centerTitle, this.back, this.who, this.closeBtn);
    this.resetRow.append(
      h('span', { text: tr('O agente começa do zero. O histórico fica na tela.') }),
      this.button(tr('Começar nova conversa'), () => void this.submit(true)),
      this.button(tr('Cancelar'), () => {
        this.resetOpen = false;
        this.render();
        this.reset.focus();
      }),
    );
    this.taskHead.append(this.taskRef, this.taskName, this.taskState, this.taskLink);
    this.taskNote.append(this.taskNoteText, this.button(tr('Voltar para a conversa'), () => {
      this.pick(CHAT);
      this.focusInput();
    }));
    const clip = h('span', { class: 'cv-chat__clip', attrs: { 'aria-hidden': 'true' } });
    clip.innerHTML = ICONS.attach;
    this.attach = h('button', {
      class: 'ui-btn cv-chat__button cv-chat__attach', type: 'button',
      title: tr('Até {0} arquivos de até 10 MB cada. Também dá para arrastar os arquivos para a janela ou colar uma imagem na caixa de texto.', [FILES_MAX]),
      on: { click: () => this.fileInput.click() },
    }, clip, tr('Anexar'));
    this.attachRow.append(this.attach, this.fileList);
    this.inputRow.append(this.text, this.send);
    this.status.append(this.sending, this.statusText, this.statusLink, this.retry);
    this.main = h('div', { class: 'cv-chat__main' },
      h('div', { class: 'cv-chat__tools' }, this.presence, this.complete, this.reset), this.requests, this.taskHead, this.resetRow,
      this.empty, this.messages, this.question,
      h('div', { class: 'cv-chat__composer' }, this.destinations, this.taskNote, this.hint, this.label, this.inputRow, this.attachRow, this.fileInput, this.status),
    );
    this.inbox = new ClipvilleInbox(ctx, (item) => this.openItem(item));
    this.el = h('section', { class: 'ui-term cv-chat', role: 'dialog', hidden: true, attrs: { 'aria-labelledby': this.title.id } },
      header, h('div', { class: 'cv-chat__body' }, this.inbox.el, this.main, this.pickHint),
    );
    this.ctx.root.append(this.el);
    // A central é mais larga do que a conversa: cada uma lembra o próprio lugar e o próprio tamanho.
    const isCenter = (): boolean => this.center;
    this.movable = new Movable(this.el, header, {
      get key() { return isCenter() ? 'clipville:inbox-window' : 'clipville:chat-window'; },
      enabled: () => !ctx.isNarrow(),
    });
    this.text.addEventListener('input', () => {
      const draft = this.draft();
      if (!draft || draft.busy) return;
      draft.text = this.text.value;
      this.edited(draft);
      this.render();
    });
    this.text.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || this.dest !== CHAT) return;
      e.preventDefault();
      if (!e.repeat && !this.send.disabled) void this.submit();
    });
    // Imagem colada (um print, por exemplo) vira anexo. Texto colado continua texto, mesmo que venha com imagem junto.
    this.text.addEventListener('paste', (e) => {
      const data = e.clipboardData;
      const files = Array.from(data?.files ?? []);
      if (!files.length || Array.from(data?.types ?? []).includes('text/plain')) return;
      e.preventDefault();
      this.addFiles(files, true);
    });
    this.fileInput.addEventListener('change', () => {
      this.addFiles(Array.from(this.fileInput.files ?? []));
      this.fileInput.value = '';
      this.focusInput();
    });
    // Arrastar arquivos para a janela. O arquivo solto aqui nunca abre no navegador (o que tiraria a pessoa do escritório).
    let depth = 0;
    const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    this.el.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      if (this.agentId) this.el.classList.add('is-dropping');
    });
    this.el.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    this.el.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) this.el.classList.remove('is-dropping');
    });
    this.el.addEventListener('drop', (e) => {
      depth = 0;
      this.el.classList.remove('is-dropping');
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.addFiles(Array.from(e.dataTransfer?.files ?? []));
    });
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.agentId) return;
      if (document.hidden) this.schedule();
      else void this.load();
    });
  }

  /** De quem é a conversa à vista; '' com a janela fechada e na central sem conversa escolhida. */
  get openAgentId(): string { return this.agentId; }

  get isOpen(): boolean { return this.center || !!this.agentId; }

  /**
   * Há texto escrito, arquivo escolhido ou envio em andamento em alguma conversa, aberta ou não (0.6.0): recarregar a
   * página agora perderia isso, então a tela só avisa que o escritório foi reorganizado, sem recarregar sozinha.
   */
  hasDraft(): boolean {
    for (const t of this.threads.values()) {
      for (const d of t.drafts.values()) if (d.busy || d.text.trim() || d.files.length) return true;
    }
    return false;
  }

  /** Abre a conversa sozinha (o botão "Conversar", a "Nova tarefa", a tecla T). */
  open(agentId: string, dest = CHAT, opener?: HTMLElement | null): void {
    if (!this.ctx.agent(agentId)?.clipville) return;
    this.setOpener(opener);
    this.setCenter(false);
    this.show(agentId, dest);
    this.focusInput();
  }

  /** Abre a central de mensagens na lista; com uma conversa à vista, ela fecha (o rascunho fica guardado). */
  openInbox(opener?: HTMLElement | null): void {
    this.setOpener(opener);
    this.leave();
    this.setCenter(true);
    this.el.hidden = false;
    this.render();
    if (!this.inbox.focusAt(0)) this.closeBtn.focus();
  }

  /** Uma linha da central: a conversa ou a tarefa abre ao lado da lista (ou no lugar dela, em tela estreita). */
  private openItem(item: InboxItem): void {
    const { agentId, dest, task } = item;
    if (!this.ctx.agent(agentId)?.clipville || (this.agentId === agentId && this.dest === dest)) return;
    this.leave();
    this.inbox.setOpen(item);
    this.show(agentId, dest, task && {
      item: { id: task.id, ref: task.ref, ...(task.parent ? { parentRef: task.parent.ref } : {}), title: task.title },
      closed: task.status === 'done' || task.status === 'cancelled' ? task.statusLabel : undefined,
    });
    // Em tela estreita a linha clicada sumiu: o foco vai para o botão que volta à lista.
    if (this.back.offsetParent) this.back.focus();
  }

  private backToList(): void {
    const index = this.inbox.openIndex();
    this.leave();
    this.render();
    if (!this.inbox.focusAt(index)) this.closeBtn.focus();
  }

  /** Para onde o foco volta quando a janela fecha. */
  private setOpener(opener?: HTMLElement | null): void {
    const active = document.activeElement;
    if (opener) this.opener = opener;
    else if (!this.el.contains(active)) this.opener = active instanceof HTMLElement ? active : null;
  }

  private setCenter(on: boolean): void {
    if (on === this.center) return;
    this.center = on;
    if (on) this.inbox.start();
    else {
      this.inbox.setOpen(null);
      this.inbox.stop();
    }
    this.renderFrame();
    this.movable.restore();
  }

  /** Fecha a conversa à vista e guarda o rascunho; quem chama decide se a janela fecha, mostra outra ou volta à lista. */
  private leave(): void {
    if (!this.agentId) return;
    this.agentId = '';
    this.view++;
    clearTimeout(this.timer);
    this.inbox.setOpen(null);
    this.syncOpen();
  }

  private show(agentId: string, dest: string, seed?: { item: TaskItem; closed?: string }): void {
    this.agentId = agentId;
    this.readError = '';
    this.loaded = false;
    this.destKey = '';
    this.filesKey = '';
    this.resetOpen = false;
    this.reading = false;
    this.readAgain = false;
    this.lastResult = null;
    this.notice = '';
    this.shown = '';
    this.view++;
    this.thread().cursor = undefined;
    this.dest = dest;
    if (this.isTask(dest)) this.seedTask(dest, seed?.item, seed?.closed);
    this.text.value = this.draft()?.text ?? '';
    this.syncOpen();
    this.el.hidden = false;
    this.renderFrame();
    this.drawMessages();
    this.render();
    void this.load();
    void this.loadClosed(agentId);
  }

  /**
   * Abre a janela na tarefa que outra parte da tela acabou de criar (o formulário de pedido, desde a 0.11.0), do mesmo
   * jeito que o botão "Tarefa nova" faz depois de enviar: a tarefa entra nos destinos antes de a lista do Paperclip
   * trazê-la, e a frase do resultado aparece embaixo da caixa de texto.
   */
  openCreated(agentId: string, task: { id: string; ref: string; title: string; url: string }, note: string, opener?: HTMLElement | null): void {
    if (!this.ctx.agent(agentId)?.clipville) return;
    const { id, ref, title, url } = task;
    const mine = this.created.get(agentId) ?? [];
    if (!mine.some((t) => t.id === id)) this.created.set(agentId, [...mine, { id, ref, title }]);
    const key = agentId + ':' + id;
    const tt = this.tasks.get(key) ?? { messages: [], loaded: false, error: '' };
    tt.task ??= { id, ref, title, status: 'todo', statusLabel: tr('a fazer'), open: true, assigneeAgentId: agentId, url };
    this.tasks.set(key, tt);
    this.open(agentId, id, opener);
    this.lastResult = { text: note, at: this.ctx.now() };
    this.render();
  }

  close(restoreFocus = true): void {
    this.leave();
    this.el.hidden = true;
    this.setCenter(false);
    if (restoreFocus && this.opener?.isConnected) this.opener.focus();
  }

  /**
   * Diz à ponte o que está à vista: a conversa ou a tarefa (0.8.3: a tarefa à vista sai do contador "respostas novas"). Só
   * conta como aberta, para o aviso "respondeu" não aparecer e para marcar como lida, a que está à vista.
   */
  private syncOpen(): void {
    const open = !!this.agentId;
    const target = this.target();
    clipvilleState.setOpenChat(open && target === CHAT ? this.agentId : '');
    clipvilleState.setOpenTask(open && target !== CHAT ? target : '');
  }

  private button(text: string, click: () => void): HTMLButtonElement {
    return h('button', { class: 'ui-btn cv-chat__button', type: 'button', text, on: { click } });
  }

  private isTask(dest: string): boolean {
    return dest !== CHAT && dest !== ORDER && dest !== RESET;
  }

  /** O que a área de mensagens mostra: a conversa (também na "Tarefa nova") ou a tarefa escolhida. */
  private target(): string {
    return this.isTask(this.dest) ? this.dest : CHAT;
  }

  private thread(): Conversation {
    let thread = this.threads.get(this.agentId);
    if (!thread) {
      thread = { messages: [], drafts: new Map() };
      this.threads.set(this.agentId, thread);
    }
    return thread;
  }

  private taskThread(taskId: string): TaskThread {
    const key = this.agentId + ':' + taskId;
    let t = this.tasks.get(key);
    if (!t) {
      t = { messages: [], loaded: false, error: '' };
      this.tasks.set(key, t);
    }
    return t;
  }

  /**
   * Antes da primeira leitura, a tarefa da lista já tem número e título: a janela abre com eles, sem esperar. A que vem
   * de "Tarefas fechadas" já abre fechada (com o estado dela), sem caixa de texto.
   */
  private seedTask(taskId: string, item?: TaskItem, closedLabel?: string): void {
    const t = this.taskThread(taskId);
    if (t.task) return;
    const known = item ?? this.taskItems().find((x) => x.id === taskId);
    if (!known) return;
    t.task = {
      id: known.id, ref: known.ref, ...(known.parentRef ? { parentRef: known.parentRef } : {}), title: known.title, status: '', statusLabel: closedLabel ?? '', open: !closedLabel,
      assigneeAgentId: this.agentId, url: clipvilleState.page('issues/' + encodeURIComponent(known.ref)),
    };
  }

  private draft(dest = this.dest): Draft | undefined {
    if (!this.agentId) return;
    const { drafts } = this.thread();
    let draft = drafts.get(dest);
    if (!draft) {
      draft = { text: '', id: crypto.randomUUID(), busy: false, files: [] };
      drafts.set(dest, draft);
    }
    return draft;
  }

  /**
   * O texto ou os arquivos mudaram depois de uma falha: é outro pedido, com outro código de envio (repetir igual conserva o
   * código do primeiro envio). A tarefa nova é a exceção: o código dela é a chave da tarefa no Paperclip, e outra chave
   * criaria uma segunda tarefa se a primeira chegou a nascer.
   */
  private edited(draft: Draft): void {
    if (draft.error && this.dest !== ORDER) draft.id = crypto.randomUUID();
    draft.error = undefined;
    draft.retry = false;
    this.lastResult = null;
    this.notice = '';
  }

  private pick(dest: string): void {
    const before = this.target();
    this.dest = dest;
    this.lastResult = null;
    this.notice = '';
    this.resetOpen = false;
    if (this.isTask(dest)) this.seedTask(dest);
    this.text.value = this.draft()?.text ?? '';
    if (this.target() !== before) {
      this.inbox.follow(this.agentId, this.target());
      this.syncOpen();
      this.drawMessages();
      void this.load();
    }
    this.render();
  }

  private focusInput(): void {
    if (!this.text.disabled && !this.text.closest('[hidden]')) this.text.focus();
    else if (!this.taskNote.hidden) this.taskNote.querySelector('button')?.focus();
    else this.closeBtn.focus();
  }

  /**
   * As tarefas que a janela oferece: as abertas do agente (lista do Paperclip), as criadas aqui que a lista ainda não
   * trouxe e a que está à vista, mesmo concluída (a resposta final fica na tela).
   */
  private taskItems(): TaskItem[] {
    const a = this.ctx.agent(this.agentId);
    const list: TaskItem[] = (a?.clipville?.commentable ?? []).map((t) => ({ id: t.id, ref: t.ref, ...(t.parentRef ? { parentRef: t.parentRef } : {}), title: t.title }));
    const have = new Set(list.map((t) => t.id));
    for (const t of this.created.get(this.agentId) ?? []) {
      if (have.has(t.id) || this.tasks.get(this.agentId + ':' + t.id)?.task?.open === false) continue;
      list.push(t);
      have.add(t.id);
    }
    const shown = this.isTask(this.dest) ? this.tasks.get(this.agentId + ':' + this.dest)?.task : undefined;
    if (shown && !have.has(shown.id)) list.push({ id: shown.id, ref: shown.ref, ...(shown.parentRef ? { parentRef: shown.parentRef } : {}), title: shown.title });
    return list;
  }

  private destinationsOf(a: AgentInfo): void {
    const tasks = this.taskItems();
    // As fechadas que não estão à vista: a que a janela mostra já tem o botão dela.
    const listed = new Set(tasks.map((t) => t.id));
    const closed = (this.closed.get(this.agentId) ?? []).filter((t) => !listed.has(t.id));
    const key = JSON.stringify([this.dest, a.clipville?.orders, tasks.map((t) => [t.id, t.ref, t.parentRef, t.title]), closed.map((t) => [t.id, t.ref, t.parentRef, t.title, t.statusLabel])]);
    if (key === this.destKey) return;
    this.destKey = key;
    const choose = (id: string, label: string, title?: string): HTMLButtonElement => {
      const b = this.button(label, () => {
        this.pick(id);
        this.focusInput();
      });
      b.title = title ?? '';
      b.setAttribute('aria-pressed', String(this.dest === id));
      return b;
    };
    this.destinations.replaceChildren(choose(CHAT, tr('Conversa')));
    if (tasks.length > 3) {
      const select = h('select', { attrs: { 'aria-label': tr('Abrir uma tarefa') } },
        h('option', { text: tr('Abrir uma tarefa'), attrs: { value: '' } }),
        ...tasks.map((t) => h('option', { text: refWithParent(t.ref, t.parentRef) + ' · ' + t.title, attrs: { value: t.id } })),
      );
      select.value = tasks.some((t) => t.id === this.dest) ? this.dest : '';
      select.addEventListener('change', () => {
        this.pick(select.value || CHAT);
        this.focusInput();
      });
      this.destinations.append(select);
    } else {
      for (const t of tasks) this.destinations.append(choose(t.id, refWithParent(t.ref, t.parentRef), tr('Abrir a {0} nesta janela: {1}', [refWithParent(t.ref, t.parentRef), t.title])));
    }
    if (a.clipville?.orders) this.destinations.append(choose(ORDER, tr('Tarefa nova')));
    if (closed.length) {
      const select = h('select', { class: 'cv-chat__closed-tasks', attrs: { 'aria-label': tr('Reabrir uma tarefa fechada nesta janela') } },
        h('option', { text: tr('Tarefas fechadas'), attrs: { value: '' } }),
        ...closed.map((t) => h('option', { text: `${refWithParent(t.ref, t.parentRef)} · ${taskTitle(t.title)} (${t.statusLabel})`, attrs: { value: t.id } })),
      );
      select.addEventListener('change', () => {
        const t = closed.find((x) => x.id === select.value);
        if (!t) return;
        this.seedTask(t.id, { id: t.id, ref: t.ref, ...(t.parentRef ? { parentRef: t.parentRef } : {}), title: t.title }, t.statusLabel);
        this.pick(t.id);
        this.focusInput();
      });
      this.destinations.append(select);
    }
  }

  /** A moldura: a conversa sozinha, ou a central com a lista. Quantas colunas cabem é o estilo que decide (clipville.css). */
  private renderFrame(): void {
    const { center } = this;
    const talking = !!this.agentId;
    this.el.classList.toggle('is-center', center);
    this.el.classList.toggle('has-conversation', talking);
    setHidden(this.centerTitle, !center);
    setHidden(this.inbox.el, !center);
    setHidden(this.back, !center || !talking);
    setHidden(this.who, center && !talking);
    setHidden(this.main, center && !talking);
    setHidden(this.pickHint, !center || talking);
    setText(this.pickHint, this.inbox.isEmpty ? '' : tr('Escolha uma resposta na lista para abrir aqui. Abrir marca como lida.'));
    setAttr(this.el, 'aria-labelledby', center ? this.centerTitle.id : this.title.id);
    const label = center ? tr('Fechar a central de mensagens (Esc)') : tr('Fechar conversa (Esc)');
    setAttr(this.closeBtn, 'aria-label', label);
    setTitle(this.closeBtn, label);
  }

  render(): void {
    if (this.center) {
      const opened = this.agentId && this.isTask(this.dest) ? this.taskThread(this.dest).task : undefined;
      if (opened?.status) this.inbox.refreshOpen(opened.status, opened.statusLabel);
      this.inbox.render();
      this.renderFrame();
    }
    if (!this.agentId) return;
    const a = this.ctx.agent(this.agentId);
    if (!a?.clipville) {
      // O agente saiu do escritório: a conversa fecha, e a central continua aberta na lista.
      if (!this.center) this.close();
      else if (this.main.contains(document.activeElement)) this.backToList();
      else {
        this.leave();
        this.render();
      }
      return;
    }
    const cv = a.clipville;
    const target = this.target();
    const inTask = target !== CHAT;
    const tt = inTask ? this.taskThread(target) : undefined;
    const task = tt?.task;
    const draft = this.draft()!;
    const resetDraft = this.resetOpen ? this.draft(RESET) : undefined;
    const chatBlocked = !!cv.chatOff || this.readError === tr(CHAT_OFF);
    // As frases de login vencido da ponte começam todas assim, em qualquer idioma (locale-en.ts).
    const expired = (s = ''): boolean => s.startsWith(tr('Seu login venceu'));
    const login = clipvilleState.loginExpired || expired(this.readError) || expired(tt?.error);
    const owner = task?.assigneeAgentId ? this.ctx.agent(task.assigneeAgentId)?.name ?? tr('outro agente') : '';
    // Por que a tarefa à vista não recebe comentário por esta janela ('' = recebe).
    const taskNote = !inTask ? '' : !task ? tt?.error ?? ''
      : !task.open ? tr('A {0} foi {1}.', [refWithParent(task.ref, task.parentRef), task.statusLabel])
      : task.assigneeAgentId !== a.id
        ? owner ? tr('A {0} está com {1} agora. Para comentar, use o Paperclip.', [task.ref, owner]) : tr('A {0} está sem responsável agora. Para comentar, use o Paperclip.', [task.ref])
        : '';
    const orderOff = this.dest === ORDER && !cv.orders;
    const blocked = !!cv.chatBlocked || login || orderOff || (this.dest === CHAT && chatBlocked) || (inTask && (!task || !!taskNote));
    const run = cv.chatRun;
    const account = this.ctx.account(a.account);
    setText(this.title, a.name);
    setText(this.role, a.role ?? '');
    setText(this.account, account?.name ?? '');
    if (account?.color) this.account.style.setProperty('--cv-account-color', account.color);
    setHidden(this.account, !account?.name);
    setText(this.presence, cv.paused ? tr('Pausado') : run?.state === 'running'
      ? (run.own ? tr('Respondendo a você') : (run.ref ? tr('Trabalhando na {0}', [run.label ?? run.ref]) : tr('Em outra rodada')))
      : a.status === 'waiting' ? tr('Esperando uma resposta') : tr('Livre'));
    const url = cv.chatUrl ?? '';
    if (this.complete.dataset.url !== url) {
      this.complete.dataset.url = url;
      const link = pageLink(tr('Conversa completa no Paperclip'), url);
      this.complete.replaceChildren(...(link ? [link] : []));
    }
    setHidden(this.complete, inTask || chatBlocked || !url);
    this.renderTaskHead(task);
    setHidden(this.taskHead, !inTask || !task);
    this.renderRequests(a, !inTask);
    setHidden(this.reset, this.dest !== CHAT || chatBlocked);
    this.reset.disabled = blocked || draft.busy || !!resetDraft?.busy;
    setHidden(this.resetRow, !this.resetOpen);
    for (const b of this.resetRow.querySelectorAll('button')) b.disabled = blocked || !!resetDraft?.busy;
    // A pergunta da conversa, ou o pedido do agente (pergunta ou aprovação) que é desta tarefa.
    const card = inTask ? (task && cv.card?.issueRef === task.ref ? cv.card : undefined) : cv.chatQuestion;
    setHidden(this.question, !card || (!inTask && chatBlocked));
    setText(this.question, inTask
      ? card?.kind === 'approval' ? tr('{0} pediu sua aprovação nesta tarefa. Ver no painel', [a.name]) : tr('{0} fez uma pergunta nesta tarefa. Ver no painel', [a.name])
      : tr('{0} fez uma pergunta. Ver no painel', [a.name]));
    this.destinationsOf(a);
    setHidden(this.taskNote, !taskNote);
    setText(this.taskNoteText, taskNote);
    for (const el of [this.label, this.inputRow, this.attachRow]) setHidden(el, !!taskNote);
    this.text.disabled = blocked || this.resetOpen;
    this.text.readOnly = draft.busy;
    this.text.rows = this.dest === ORDER ? ORDER_ROWS : CHAT_ROWS;
    setText(this.label, this.dest === CHAT ? tr('Mensagem') : this.dest === ORDER ? tr('Pedido') : task?.ref ? tr('Comentário na {0}', [task.ref]) : tr('Comentário na tarefa'));
    setText(this.send, this.dest === ORDER ? tr('Criar tarefa para {0}', [a.name]) : this.dest === CHAT ? tr('Enviar') : tr('Comentar'));
    const content = !!draft.text.trim() || (this.dest !== ORDER && draft.files.length > 0);
    this.send.disabled = !content || blocked || draft.busy || this.resetOpen;
    this.send.title = this.dest === ORDER ? '' : tr('Cada envio usa uma rodada do agente.');
    this.attach.disabled = blocked || draft.busy || this.resetOpen || draft.files.length >= FILES_MAX;
    this.renderFiles(draft);
    this.renderHint(a, draft, task, !!taskNote);

    const problem = login ? tr('Seu login venceu. Recarregue a página.')
      : cv.chatBlocked || (orderOff ? tr('Tarefa nova não está disponível para este agente.') : '')
        || (this.dest === CHAT ? this.readError : '') || (inTask && task ? tt?.error ?? '' : '');
    const pending = resetDraft ?? draft;
    const waiting = waitingSince(this.thread().messages);
    const showRun = this.dest === CHAT && waiting !== undefined;
    const failed = showRun && run?.state === 'failed' && run.at >= waiting;
    const result = this.lastResult && this.ctx.now() - this.lastResult.at < RESULT_MS ? this.lastResult : null;
    let status = problem || pending.error || this.notice || (pending.busy ? pending.progress || tr('Enviando…') : '') || result?.text || '';
    if (!status && showRun) {
      if (failed) status = tr('{0} não respondeu. A rodada deu erro.', [a.name]);
      else if (run?.state === 'running' && run.own) status = tr('Respondendo há {0}', [elapsed(this.ctx.now() - run.at)]);
      else if (run?.state === 'queued' || (run?.state === 'running' && !run.own)) {
        status = run.ref ? tr('Na fila. O agente está ocupado na {0} e responde quando terminar.', [run.label ?? run.ref]) : tr('Na fila. O agente responde quando puder.');
      } else status = tr('Enviada');
    }
    if (!status && inTask && task?.open && !taskNote && run?.ref && run.ref === task.ref) {
      status = run.state === 'running' ? tr('{0} está trabalhando nesta tarefa há {1}.', [a.name, elapsed(this.ctx.now() - run.at)])
        : run.state === 'queued' ? tr('Na fila: {0} começa esta tarefa quando puder.', [a.name]) : '';
    }
    const statusUrl = failed ? cv.agentUrl : result?.url;
    const statusLabel = failed ? tr('Ver o agente no Paperclip') : result?.ref ? tr('Abrir {0} no Paperclip', [result.ref]) : tr('Abrir a tarefa no Paperclip');
    setText(this.statusText, status);
    if (this.statusLink.dataset.url !== (statusUrl ?? '')) {
      this.statusLink.dataset.url = statusUrl ?? '';
      const link = pageLink(statusLabel, statusUrl ?? '');
      this.statusLink.replaceChildren(...(link ? [link] : []));
    }
    setHidden(this.retry, !pending.retry || blocked || pending.busy);
    setHidden(this.sending, !pending.busy);
    setHidden(this.status, !status && !statusUrl);
    this.setTyping(!login && this.working(a));
    const list = inTask ? tt!.messages : this.thread().messages;
    setText(this.empty, inTask
      ? (!tt!.loaded && !tt!.error ? tr('Carregando a tarefa…') : tt!.error || tr('A tarefa ainda não tem mensagens.'))
      : chatBlocked ? tr(CHAT_OFF) : !this.loaded && !this.readError ? tr('Carregando conversa…') : this.readError || tr('A conversa começa quando você envia uma mensagem.'));
    setHidden(this.empty, list.length > 0);
    setAttr(this.messages, 'aria-label', inTask ? (task?.ref ? tr('Mensagens da {0}', [task.ref]) : tr('Mensagens da tarefa')) : tr('Mensagens da conversa'));
  }

  /** A linha de cada pedido seu com este agente (no máximo 3), com o botão que abre o pedido nesta janela. */
  private renderRequests(a: AgentInfo, show: boolean): void {
    const list = show ? (a.clipville?.requests ?? []).slice(0, 3) : [];
    const now = this.ctx.now();
    const lines = list.map((r) => ({ r, text: requestText(r, now) }));
    const key = JSON.stringify(lines.map((x) => [x.r.id, x.r.state, x.text]));
    setHidden(this.requests, !list.length);
    if (this.requests.dataset.key === key) return;
    this.requests.dataset.key = key;
    this.requests.replaceChildren(...lines.map(({ r, text }) => {
      const closed = r.state === 'done' || r.state === 'cancelled';
      const open = this.button(tr('Abrir'), () => {
        if (closed) this.seedTask(r.id, { id: r.id, ref: r.ref, title: r.title }, r.state === 'done' ? tr('concluída') : tr('cancelada'));
        else this.seedTask(r.id, { id: r.id, ref: r.ref, title: r.title });
        this.pick(r.id);
        this.focusInput();
      });
      open.classList.add('cv-chat__request-open');
      open.setAttribute('aria-label', tr('Abrir o pedido {0} nesta janela: {1}', [r.ref, r.title]));
      open.title = tr('Abrir o pedido {0} nesta janela: {1}', [r.ref, r.title]);
      const active = r.state === 'step' || r.state === 'self';
      return h('p', { class: `cv-chat__request is-${r.state}`, attrs: { title: `${r.ref} · ${r.title}` } },
        ...(active ? [dots()] : []), h('span', { class: 'cv-chat__request-text', text }), open);
    }));
  }

  private renderTaskHead(task: ClipvilleTask | undefined): void {
    const key = task ? JSON.stringify([task.ref, task.parentRef, task.title, task.statusLabel, task.url]) : '';
    if (this.taskHead.dataset.key === key) return;
    this.taskHead.dataset.key = key;
    if (!task) return;
    setText(this.taskRef, refWithParent(task.ref, task.parentRef));
    setText(this.taskName, task.title);
    setTitle(this.taskName, task.title);
    setText(this.taskState, task.statusLabel);
    setHidden(this.taskState, !task.statusLabel);
    this.taskState.classList.toggle('is-closed', !task.open);
    const link = pageLink(tr('Abrir no Paperclip'), task.url);
    this.taskLink.replaceChildren(...(link ? [link] : []));
  }

  private renderHint(a: AgentInfo, draft: Draft, task: ClipvilleTask | undefined, off: boolean): void {
    const title = taskTitle(draft.text);
    const busy = a.clipville?.chatRun?.state === 'running';
    const hint = off ? ''
      : this.dest === ORDER ? (title ? tr('Título da tarefa: {0}', [title]) : tr('A primeira linha vira o título da tarefa.')) + (draft.files.length ? `\n${tr('Os arquivos vão junto do pedido.')}` : '')
      : this.isTask(this.dest) && task ? `${tr('Seu comentário vai para a {0}.', [task.ref])} ${busy ? tr('{0} lê quando terminar a rodada atual.', [a.name]) : tr('{0} lê em instantes.', [a.name])}`
      : '';
    setText(this.hint, hint);
    setHidden(this.hint, !hint);
  }

  /** Os arquivos escolhidos, cada um com o tamanho e o botão de tirar. */
  private renderFiles(draft: Draft): void {
    const key = JSON.stringify([draft.files.map((f) => f.key), draft.busy]);
    if (key === this.filesKey) return;
    this.filesKey = key;
    this.fileList.replaceChildren(...draft.files.map((f) => {
      const remove = iconButton(ICONS.close, tr('Remover {0}', [f.name]), () => this.removeFile(f.key), 'cv-chat__file-remove');
      remove.disabled = draft.busy;
      return h('li', { class: 'cv-chat__file', title: f.name },
        h('span', { class: 'cv-chat__file-name', text: f.name }), h('span', { class: 'cv-chat__file-size', text: sizeLabel(f.size) }), remove);
    }));
    setHidden(this.fileList, !draft.files.length);
  }

  /** Junta arquivos à mensagem. O que não pode ir (tipo, tamanho, vazio, passou de 10) fica de fora, com o motivo. */
  private addFiles(list: File[], pasted = false): void {
    const draft = this.draft();
    if (!draft || !list.length) return;
    if (draft.busy || this.text.disabled || this.text.closest('[hidden]')) {
      this.notice = tr('Agora não dá para anexar aqui.');
      this.render();
      return;
    }
    const refused: string[] = [];
    for (const file of list) {
      const name = pasted ? pastedName(file) : file.name || tr('arquivo');
      const type = fileType(name, file.type);
      const why = !type ? tr('esse tipo de arquivo não é aceito')
        : file.size <= 0 ? tr('o arquivo está vazio')
        : file.size > FILE_BYTES_MAX ? tr('passa de 10 MB')
        : draft.files.length >= FILES_MAX ? tr('cada envio leva até {0} arquivos', [FILES_MAX])
        : '';
      if (why) {
        refused.push(`${name} (${why})`);
        continue;
      }
      if (draft.files.some((f) => f.name === name && f.size === file.size && f.blob instanceof File && f.blob.lastModified === file.lastModified)) continue;
      draft.files.push({ key: crypto.randomUUID(), blob: file, name, size: file.size, type });
    }
    this.edited(draft);
    this.notice = refused.length ? tr('Não anexei {0}.', [refused.join('; ')]) : '';
    this.render();
  }

  private removeFile(key: string): void {
    const draft = this.draft();
    const f = draft?.files.find((x) => x.key === key);
    if (!draft || !f || draft.busy) return;
    draft.files = draft.files.filter((x) => x !== f);
    // Já tinha subido numa tentativa que falhou: sai do Paperclip também.
    if (f.attachmentId) void clipvilleDropUpload(f.attachmentId);
    this.edited(draft);
    this.render();
    this.attach.focus();
  }

  private askReset(): void {
    this.resetOpen = true;
    this.render();
    this.resetRow.querySelector('button')?.focus();
  }

  private showQuestion(): void {
    const agentId = this.agentId;
    const cv = this.ctx.agent(agentId)?.clipville;
    const inTask = this.target() !== CHAT;
    const card = inTask ? cv?.card : cv?.chatQuestion;
    if (!card) return;
    this.close(false);
    // Na tarefa, o pedido é o primeiro do agente (o painel já mostra esse); na conversa, o painel troca para o dela.
    window.dispatchEvent(new CustomEvent('clipville:chat-question', { detail: { agentId, cardId: inTask ? '' : card.id } }));
    focusPermission(this.ctx, agentId);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (!this.agentId) return;
    const target = this.target();
    let fast: boolean;
    if (target === CHAT) fast = waitingSince(this.thread().messages) !== undefined;
    else {
      // Na tarefa: rápido enquanto o agente trabalha nela, e nos 2 minutos depois de você escrever.
      const t = this.taskThread(target);
      const run = this.ctx.agent(this.agentId)?.clipville?.chatRun;
      const since = waitingSince(t.messages);
      fast = !!t.task?.open && ((!!run?.ref && run.ref === t.task.ref && run.state !== 'failed') || (since !== undefined && this.ctx.now() - since < 120_000));
    }
    this.timer = setTimeout(() => void this.load(), document.hidden ? 30_000 : fast ? 3_000 : 10_000);
  }

  private async load(): Promise<void> {
    if (!this.agentId) return;
    if (this.reading) {
      this.readAgain = true;
      return;
    }
    clearTimeout(this.timer);
    this.reading = true;
    const view = this.view;
    const agentId = this.agentId;
    const target = this.target();
    if (target === CHAT) {
      const thread = this.thread();
      const incremental = !!thread.cursor;
      const result = await clipvilleChatLoad(agentId, thread.cursor);
      if (view !== this.view) return;
      if (result.ok) {
        this.loaded = true;
        this.readError = '';
        const { cursor, messages, issueId, unread } = result.value;
        if (messages.length || !thread.cursor) {
          this.merge(thread, messages, !thread.cursor);
          if (this.target() === CHAT) this.drawMessages();
        }
        thread.cursor = cursor ?? thread.cursor;
        const latest = thread.messages.at(-1);
        // A resposta pode chegar entre as duas leituras (a da conversa, com o número de não lidas, e a das mensagens):
        // o número ainda vem zero, mas a resposta já está na tela. Ela conta como lida do mesmo jeito.
        const fresh = incremental && messages.some((m) => !m.mine);
        if (issueId && latest && (unread || fresh) && latest.id !== thread.readId && !document.hidden && this.target() === CHAT) {
          thread.readId = latest.id;
          if (!(await clipvilleChatRead(agentId, issueId, latest.id, latest.createdAt)) && thread.readId === latest.id) thread.readId = undefined;
          if (view !== this.view) return;
        }
      } else this.readError = result.text;
    } else {
      const t = this.taskThread(target);
      const result = await clipvilleTaskLoad(agentId, target, t.cursor);
      if (view !== this.view) return;
      if (result.ok) {
        const wasOpen = t.task?.open;
        t.loaded = true;
        t.error = '';
        t.task = result.value.task;
        // Fechou à vista: a lista "Tarefas fechadas" ganha esta, para reabrir depois de voltar à conversa.
        if (wasOpen && !t.task.open) void this.loadClosed(agentId);
        const { cursor, messages } = result.value;
        if (messages.length || !t.cursor) {
          this.merge(t, messages, !t.cursor);
          if (this.target() === target) this.drawMessages();
        }
        t.cursor = cursor ?? t.cursor;
        // A resposta está na tela: conta como lida (0.8.3; a ponte só grava se a tarefa estava no contador).
        const latest = t.messages.at(-1);
        if (latest && !document.hidden && this.target() === target) void clipvilleTaskSeen(target, latest.createdAt);
      } else t.error = result.text;
    }
    this.reading = false;
    this.render();
    if (this.readAgain || this.target() !== target) {
      this.readAgain = false;
      void this.load();
    } else this.schedule();
  }

  private merge(store: { messages: ChatMessage[] }, messages: ChatMessage[], replace = false): void {
    const byId = new Map((replace ? [] : store.messages).map((m) => [m.id, m]));
    for (const m of messages) byId.set(m.id, m);
    store.messages = [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  private drawMessages(): void {
    const target = this.target();
    const atEnd = this.shown !== target || this.messages.scrollHeight - this.messages.scrollTop - this.messages.clientHeight < 72;
    this.shown = target;
    const name = this.ctx.agent(this.agentId)?.name ?? '';
    const list = target === CHAT ? this.thread().messages : this.taskThread(target).messages;
    const show = list.map((m) => {
      if (m.reset) return h('div', { class: 'cv-chat__divider', text: tr('Nova conversa'), attrs: { role: 'separator', 'aria-label': tr('Nova conversa') } });
      const at = Date.parse(m.createdAt);
      const time = h('time', { text: Number.isFinite(at) ? formatClock(at) : '', attrs: { datetime: m.createdAt } });
      const source = m.sourceRef ? pageLink(tr('Sobre a {0}', [m.sourceRef]), clipvilleState.page('issues/' + encodeURIComponent(m.sourceRef))) : null;
      // O pedido da tarefa (a descrição dela) vem como a primeira mensagem.
      const request = m.id.startsWith('pedido:');
      const who = request ? (m.mine ? tr('Seu pedido') : m.author && m.author !== tr('Pedido') ? tr('Pedido de {0}', [m.author]) : tr('Pedido'))
        : m.mine ? tr('Você') : m.author ?? name;
      return h('article', { class: 'cv-chat__message' + (m.mine ? ' is-mine' : '') + (!m.mine && m.author ? ' is-other' : '') },
        h('div', { class: 'cv-chat__message-meta' }, h('span', { text: who }), time),
        markdown(m.body, 'cv-md', true), source,
      );
    });
    this.messages.replaceChildren(...show, this.typing);
    if (atEnd) this.messages.scrollTop = this.messages.scrollHeight;
  }

  /**
   * O agente está numa rodada no que a janela mostra (esta conversa ou esta tarefa), ou vai entrar numa por causa do que
   * você acabou de escrever: o Paperclip leva alguns segundos para acordá-lo e, se ele está ocupado em outra rodada,
   * a sua mensagem espera na fila. Rodada que termina sem resposta, falha ou agente pausado apagam os pontinhos.
   */
  private working(a: AgentInfo): boolean {
    const cv = a.clipville;
    if (!cv || cv.paused) return false;
    const target = this.target();
    const t = target === CHAT ? undefined : this.taskThread(target);
    if (t && !t.task?.open) return false;
    const run = cv.chatRun;
    const live = !!run && run.state !== 'failed';
    const here = live && (t ? !!run!.ref && run!.ref === t.task!.ref : run!.own);
    const key = this.agentId + ':' + target;
    const since = waitingSince(t ? t.messages : this.thread().messages);
    if (here) {
      if (since !== undefined && run!.at >= since) this.ran.set(key, since);
      return true;
    }
    if (since === undefined || this.ran.get(key) === since) return false;
    if (run?.state === 'failed' && run.at >= since) return false;
    const wait = this.ctx.now() - since;
    return wait < WAKE_MS || (live && wait < QUEUE_MS);
  }

  /** Mostra ou esconde os pontinhos; quem estava no fim da conversa continua vendo o fim. */
  private setTyping(on: boolean): void {
    if (this.typing.hidden === !on) return;
    const atEnd = this.messages.scrollHeight - this.messages.scrollTop - this.messages.clientHeight < 72;
    setHidden(this.typing, !on);
    if (on && atEnd) this.messages.scrollTop = this.messages.scrollHeight;
  }

  /** As últimas tarefas fechadas do agente: ao abrir a janela e quando uma tarefa fecha à vista. Sem a lista, a janela segue sem ela. */
  private async loadClosed(agentId: string): Promise<void> {
    if (this.closedBusy.has(agentId)) {
      this.closedAgain.add(agentId);
      return;
    }
    this.closedBusy.add(agentId);
    const result = await clipvilleClosedTasks(agentId);
    this.closedBusy.delete(agentId);
    if (result.ok) this.closed.set(agentId, result.value);
    if (this.closedAgain.delete(agentId)) void this.loadClosed(agentId);
    else if (result.ok && this.agentId === agentId) this.render();
  }

  private async submit(reset = false): Promise<void> {
    const a = this.ctx.agent(this.agentId);
    if (!a?.clipville || a.clipville.chatBlocked || clipvilleState.loginExpired || (this.text.disabled && !reset)) return;
    const target = reset ? RESET : this.dest;
    const draft = this.draft(target)!;
    const files = reset ? [] : draft.files;
    const content = !!draft.text.trim() || (target !== ORDER && files.length > 0);
    if (draft.busy || (!reset && !content)) return;
    if (!reset && target === CHAT && draft.text.trim() === '/new' && !files.length) {
      this.askReset();
      return;
    }
    const thread = this.thread();
    const view = this.view;
    const agentId = a.id;
    draft.error = undefined;
    draft.retry = false;
    draft.busy = true;
    draft.progress = undefined;
    this.lastResult = null;
    this.notice = '';
    this.render();
    const progress = files.length ? (done: number, total: number): void => {
      draft.progress = total === 1 ? tr('Enviando o arquivo…') : tr('Enviando os arquivos ({0} de {1})…', [done + 1, total]);
      if (this.agentId === agentId) this.render();
    } : undefined;
    let ok = false;
    if (reset || target === CHAT) {
      const result = reset ? await clipvilleChatReset(agentId, draft.id) : await clipvilleChatSend(agentId, draft.text, draft.id, files, progress);
      if (result.ok) {
        ok = true;
        this.merge(thread, [result.value]);
      } else this.failed(draft, result);
    } else if (target === ORDER) {
      const result = await clipvilleOrder(agentId, draft.text, draft.id, files, progress);
      if (result.ok) {
        ok = true;
        const { id, ref, title } = result.value;
        const mine = this.created.get(agentId) ?? [];
        if (!mine.some((t) => t.id === id)) this.created.set(agentId, [...mine, { id, ref, title }]);
        const tt = this.tasks.get(agentId + ':' + id) ?? { messages: [], loaded: false, error: '' };
        tt.task ??= { id, ref, title, status: 'todo', statusLabel: tr('a fazer'), open: true, assigneeAgentId: agentId, url: result.value.url };
        this.tasks.set(agentId + ':' + id, tt);
        if (view === this.view && this.dest === ORDER) {
          thread.drafts.delete(ORDER);
          // "Abrir": a janela passa a mostrar a tarefa criada, com o pedido e o que o agente for escrevendo nela.
          this.pick(id);
          this.lastResult = { text: tr('Tarefa {0} criada para {1}.', [ref, a.name]), at: this.ctx.now() };
          this.render();
          this.focusInput();
          return;
        }
        this.ctx.announce(tr('Tarefa {0} criada para {1}.', [ref, a.name]));
      } else this.failed(draft, result);
    } else {
      const result = await clipvilleComment(agentId, target, draft.text, draft.id, files, progress);
      if (result.ok) {
        ok = true;
        this.merge(this.tasks.get(agentId + ':' + target) ?? this.taskThread(target), [result.value.message]);
        if (view === this.view) this.lastResult = { text: tr('Comentário enviado na {0}.', [result.value.ref]), at: this.ctx.now() };
      } else this.failed(draft, result);
    }
    draft.busy = false;
    draft.progress = undefined;
    if (!ok) {
      if (this.agentId === agentId) this.render();
      return;
    }
    thread.drafts.delete(target);
    if (reset && thread.drafts.get(CHAT)?.text.trim() === '/new') thread.drafts.delete(CHAT);
    if (view !== this.view) return;
    if (reset) this.pick(CHAT);
    else if (target === this.dest) this.text.value = '';
    this.filesKey = '';
    this.drawMessages();
    this.render();
    this.focusInput();
    void this.load();
  }

  private failed(draft: Draft, result: { text: string; retry?: boolean }): void {
    draft.error = (result.retry ? `${tr('Não enviada.')} ` : '') + result.text;
    draft.retry = result.retry;
  }
}
