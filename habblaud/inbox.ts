// Clipville: a central de mensagens (0.13.0, pedido de 12/12/2026), a lista que o contador "respostas novas" abre. Uma
// linha para cada conversa e para cada tarefa pedida por quem abriu a tela com resposta por ler, da mais nova para a mais
// antiga, com o que dá para saber sem abrir: quem respondeu e quando, de que pedido é, como ele está e o começo da
// resposta. A janela é a de conversa (chat-window.ts): em tela larga, a lista fica ao lado da conversa aberta; em tela
// estreita, uma no lugar da outra.
//
// Sai da lista o que foi lido, abrindo ou pelo "Marcar como lida", que tem "Desfazer". Nada é apagado: a marca é a mesma
// que a tela do Paperclip põe ao abrir a tarefa, e vale só para quem marcou.
import type { ClipvilleTaskReply } from '../../../shared/clipville-types';
import { tr } from '../../../shared/i18n';
import type { AgentInfo } from '../../../shared/types';
import { createAvatarPlaceholder, updateAvatar } from '../ui/avatar';
import type { UiContext } from '../ui/context';
import { h, KeyedList, setAttr, setHidden, setText, setTitle } from '../ui/dom';
import { formatDateTime, formatInt, relativeTime } from '../ui/format';
import { ICONS } from '../ui/icons';
import { clipvilleIsRead, clipvilleMarkRead, clipvilleReplyPreview, clipvilleUndoRead, type ClipvilleReadOutcome } from './adapter';
import { pcTime } from './chat-model';
import { dots, requestText } from './chat-parts';
import { plainText } from './md-lite';

/** O destino "conversa" da janela (chat-window.ts); qualquer outro destino é o id de uma tarefa. */
export const CHAT = 'chat';

/** Uma linha da central: a conversa com um agente ou uma tarefa sua, com resposta por ler. */
export interface InboxItem {
  key: string;
  agentId: string;
  /** CHAT ou o id da tarefa: o que a janela abre. */
  dest: string;
  /** Quantas respostas: na conversa, as mensagens por ler; na tarefa, 1. */
  count: number;
  /** A hora da resposta mais recente (ms). */
  at: number;
  /** A tarefa, com o pedido e o estado dela; sem ele, a linha é da conversa. */
  task?: ClipvilleTaskReply;
}

/** O que tem resposta por ler, da mais nova para a mais antiga. O contador da barra de cima conta estas mesmas linhas. */
export function unreadItems(agents: readonly AgentInfo[]): InboxItem[] {
  const out: InboxItem[] = [];
  const add = (agentId: string, dest: string, count: number, at: number, task?: ClipvilleTaskReply): void => {
    if (count > 0 && !clipvilleIsRead(agentId, dest, at)) out.push({ key: `${agentId}:${dest}`, agentId, dest, count, at, ...(task ? { task } : {}) });
  };
  for (const a of agents) {
    const chat = a.clipville?.chat;
    if (chat) add(a.id, CHAT, chat.unread, pcTime(chat.lastExternalAt));
    for (const t of a.clipville?.taskReplies ?? []) add(a.id, t.id, 1, pcTime(t.at), t);
  }
  return out.sort((x, y) => y.at - x.at);
}

/** Quantas respostas as linhas somam: o número do contador e o do alto da lista. */
export const unreadCount = (items: readonly InboxItem[]): number => items.reduce((sum, x) => sum + x.count, 0);

/** Quantas respostas são lidas no Paperclip ao mesmo tempo, para o começo delas aparecer na lista. */
const PREVIEWS_AT_ONCE = 3;
/** Até quantas letras do começo da resposta (o estilo mostra duas linhas). */
const PREVIEW_MAX = 220;

/** O começo da resposta de uma linha. `at` diz de qual resposta ele é: chegou outra, este não serve mais, e lê de novo. */
interface Preview {
  at: number;
  state: 'wait' | 'ok' | 'fail';
  text: string;
}

/** As peças de uma linha que mudam. */
interface Row {
  item: InboxItem;
  open: HTMLButtonElement;
  face: HTMLElement;
  name: HTMLElement;
  role: HTMLElement;
  badge: HTMLElement;
  badgeText: HTMLElement;
  live: HTMLElement;
  time: HTMLElement;
  ref: HTMLElement;
  title: HTMLElement;
  step: HTMLElement;
  now: HTMLElement;
  text: HTMLElement;
  from: HTMLElement;
  read: HTMLButtonElement;
  opened: HTMLElement;
}

const BADGE: Record<string, string> = { done: 'done', cancelled: 'cancelled', in_progress: 'progress', in_review: 'review', blocked: 'waiting' };

/** Como a linha diz o estado: o da tarefa no Paperclip ou, se for o caso, que alguém trabalha nela agora ou espera você. */
function badgeOf(task: ClipvilleTaskReply | undefined): { kind: string; text: string } {
  if (!task) return { kind: 'chat', text: tr('conversa') };
  switch (task.progress?.state) {
    case 'self':
    case 'step':
      return { kind: 'live', text: tr('trabalhando agora') };
    case 'waiting':
      return { kind: 'waiting', text: tr('espera você') };
    case 'queued':
      return { kind: 'todo', text: tr('na fila') };
    default:
      return { kind: BADGE[task.status] ?? 'todo', text: task.statusLabel };
  }
}

export class ClipvilleInbox {
  readonly el: HTMLElement;
  /** A linha que a janela mostra aberta: fica na lista, destacada, até outra abrir, mesmo já lida. */
  private open: InboxItem | null = null;
  private shown = false;
  /** As linhas na ordem da tela. */
  private order: string[] = [];
  private previews = new Map<string, Preview>();
  private queue: InboxItem[] = [];
  private loading = 0;
  /**
   * As linhas à vista ou perto disso: só delas o começo da resposta é lido. Guarda o elemento, e não a chave: a linha que
   * sai e volta vira outro elemento, e o aviso de que o antigo saiu pode chegar depois do aviso de que o novo entrou.
   */
  private near = new Set<Element>();
  private rowOf = new WeakMap<Element, Row>();
  private rows: KeyedList<InboxItem>;
  private watcher: IntersectionObserver;
  /** Até onde a lista estava rolada: em tela estreita ela some enquanto uma conversa está aberta. */
  private top = 0;
  /** A última marca, para o "Desfazer" (espera a marca chegar ao Paperclip antes de desfazer). */
  private last: { items: InboxItem[]; result: Promise<ClipvilleReadOutcome> } | null = null;
  private count = h('strong', { class: 'cv-inbox__count' });
  private all = h('button', { class: 'ui-btn cv-chat__button', type: 'button', text: tr('Marcar todas como lidas'), on: { click: () => void this.mark(this.unread().filter((x) => x.key !== this.open?.key)) } });
  private tools = h('div', { class: 'cv-inbox__tools' }, this.count, this.all);
  private empty = h('p', { class: 'cv-inbox__empty', hidden: true, text: tr('Tudo lido. Quando um agente responder, a resposta aparece aqui.') });
  private scroller: HTMLElement;
  private noteText = h('span', { class: 'cv-inbox__note-text' });
  private undoBtn = h('button', { class: 'ui-btn cv-chat__button', type: 'button', text: tr('Desfazer'), hidden: true, on: { click: () => void this.undo() } });
  private note = h('div', { class: 'cv-inbox__note', role: 'status' }, this.noteText, this.undoBtn);

  constructor(
    private ctx: UiContext,
    private onOpen: (item: InboxItem) => void,
  ) {
    const list = h('ul', { class: 'cv-inbox__list', attrs: { 'aria-label': tr('Respostas por ler') } });
    this.scroller = h('div', { class: 'cv-inbox__scroll', on: { scroll: () => {
      if (this.scroller.clientHeight) this.top = this.scroller.scrollTop;
    } } }, this.empty, list);
    this.el = h('div', { class: 'cv-inbox', hidden: true }, this.tools, this.scroller, this.note);
    this.rows = new KeyedList<InboxItem>(list, { key: (x) => x.key, create: (x) => this.createRow(x), update: (li, x) => this.updateRow(li, x) });
    this.watcher = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        // A linha saiu da lista.
        if (!target.isConnected) this.watcher.unobserve(target);
        if (!isIntersecting) this.near.delete(target);
        else {
          this.near.add(target);
          this.want(this.rowOf.get(target)!.item);
        }
      }
    }, { root: this.scroller, rootMargin: '300px 0px' });
  }

  /** A lista não tem nada (nem a linha aberta). */
  get isEmpty(): boolean {
    return !this.order.length;
  }

  /** A central abriu. O começo de resposta que não deu para ler da outra vez é pedido de novo. */
  start(): void {
    if (this.shown) return;
    this.shown = true;
    for (const [key, p] of this.previews) if (p.state === 'fail') this.previews.delete(key);
    this.say('');
  }

  stop(): void {
    if (!this.shown) return;
    this.shown = false;
    for (const item of this.queue.splice(0)) this.previews.delete(item.key);
    this.watcher.disconnect();
    this.near.clear();
    this.last = null;
    this.top = 0;
    this.rows.clear();
    this.order = [];
  }

  setOpen(item: InboxItem | null): void {
    this.open = item;
  }

  /** A janela leu de novo a tarefa aberta ao lado: depois de lida ela sai do retrato, e a linha dela acompanha o estado. */
  refreshOpen(status: string, statusLabel: string): void {
    const item = this.open;
    if (!item?.task) return;
    const seen = this.ctx.agent(item.agentId)?.clipville?.requests?.find((r) => r.id === item.dest);
    const progress = seen && !['open', 'done', 'cancelled'].includes(seen.state) ? seen : undefined;
    this.open = { ...item, task: { ...item.task, status, statusLabel, progress } };
  }

  /** A janela trocou de conversa sem passar pela lista (os botões de destino dela): o destaque acompanha. */
  follow(agentId: string, dest: string): void {
    const key = `${agentId}:${dest}`;
    if (this.shown && this.open?.key !== key) this.open = this.unread().find((x) => x.key === key) ?? null;
  }

  /** O lugar da linha aberta na lista, para o foco voltar para perto dela (ver `focusAt`). */
  openIndex(): number {
    return this.open ? this.order.indexOf(this.open.key) : -1;
  }

  /** Põe o foco na linha deste lugar da lista, ou na última. false: a lista está vazia. */
  focusAt(index: number): boolean {
    this.scroller.scrollTop = this.top;
    const row = this.rowAt(Math.min(Math.max(index, 0), this.order.length - 1));
    row?.open.focus();
    return !!row;
  }

  render(): void {
    const unread = this.unread();
    // A linha aberta fica com os dados da última vez que ela veio por ler: depois de lida, ela some do retrato.
    const opened = this.open && unread.find((x) => x.key === this.open!.key);
    if (opened) this.open = opened;
    const list = this.open && !opened ? [...unread, this.open].sort((x, y) => y.at - x.at) : unread;
    this.order = list.map((x) => x.key);
    this.rows.sync(list);
    const n = unreadCount(unread);
    setText(this.count, n === 1 ? tr('1 resposta nova') : tr('{0} respostas novas', [formatInt(n)]));
    setHidden(this.tools, !n);
    setHidden(this.all, unread.filter((x) => x.key !== this.open?.key).length < 2);
    setHidden(this.empty, list.length > 0);
  }

  private unread(): InboxItem[] {
    return unreadItems(this.ctx.store.snapshot?.agents ?? []);
  }

  private rowAt(index: number): Row | undefined {
    const li = this.rows.get(this.order[index] ?? '');
    return li && this.rowOf.get(li);
  }

  /** "STA-53" ou "Conversa com Ana": como as frases da central chamam uma linha. */
  private nameOf(item: InboxItem): string {
    return item.task?.ref ?? tr('Conversa com {0}', [this.ctx.agent(item.agentId)?.name ?? '']);
  }

  // ---------------------------------------------------------------- as linhas

  private createRow(item: InboxItem): HTMLElement {
    const span = (cls: string, hidden = false): HTMLElement => h('span', { class: `cv-inbox__${cls}`, hidden });
    const check = h('span', { attrs: { 'aria-hidden': 'true' } });
    check.innerHTML = ICONS.check;
    const row: Row = {
      item,
      open: h('button', { class: 'cv-inbox__open', type: 'button', on: { click: () => this.onOpen(row.item) } }),
      read: h('button', { class: 'ui-btn cv-inbox__read', type: 'button', on: { click: () => void this.mark([row.item]) } }, check, tr('Marcar como lida')),
      face: createAvatarPlaceholder('sm'),
      name: h('strong', { class: 'cv-inbox__name' }),
      role: span('role'),
      badge: span('badge'),
      badgeText: h('span'),
      live: dots(),
      time: h('time', { class: 'cv-inbox__time' }),
      ref: h('strong', { class: 'cv-inbox__ref' }),
      title: span('title'),
      step: span('step', true),
      now: span('now', true),
      text: span('text'),
      from: span('from'),
      opened: h('span', { class: 'cv-inbox__opened', text: tr('Aberta ao lado'), hidden: true }),
    };
    row.badge.append(row.live, row.badgeText);
    // Os espaços entre as peças são para o leitor de tela, que lê a linha inteira como o nome do botão.
    row.open.append(
      row.face,
      h('span', { class: 'cv-inbox__body' },
        h('span', { class: 'cv-inbox__top' }, row.name, ' ', row.role, ' ', row.badge, ' ', row.time), ' ',
        h('span', { class: 'cv-inbox__request' }, row.ref, ' ', row.title), ' ', row.step, ' ', row.now, ' ', row.text),
    );
    const li = h('li', { class: 'cv-inbox__item' }, row.open, h('div', { class: 'cv-inbox__foot' }, row.from, row.opened, row.read));
    this.rowOf.set(li, row);
    this.watcher.observe(li);
    return li;
  }

  private updateRow(li: HTMLElement, item: InboxItem): void {
    const row = this.rowOf.get(li)!;
    row.item = item;
    const { task } = item;
    const now = this.ctx.now();
    const a = this.ctx.agent(item.agentId);
    const opened = item.key === this.open?.key;
    li.classList.toggle('is-open', opened);
    setAttr(row.open, 'aria-current', opened ? 'true' : null);
    setHidden(row.read, opened);
    setHidden(row.opened, !opened);
    setAttr(row.read, 'aria-label', tr('Marcar como lida: {0}', [this.nameOf(item)]));
    if (a) updateAvatar(row.face, a, 'sm');
    setText(row.name, a?.name ?? '');
    setText(row.role, a?.role ?? '');

    const badge = badgeOf(task);
    setAttr(row.badge, 'data-kind', badge.kind);
    setText(row.badgeText, badge.text);
    setHidden(row.live, badge.kind !== 'live');
    const closed = badge.kind === 'done' || badge.kind === 'cancelled' ? pcTime(task?.closedAt) : 0;
    setTitle(row.badge, closed ? tr('Fechada em {0}', [formatDateTime(closed)]) : '');
    setText(row.time, item.at ? relativeTime(item.at, now) : '');
    setTitle(row.time, item.at ? formatDateTime(item.at) : '');
    setAttr(row.time, 'datetime', item.at ? new Date(item.at).toISOString() : null);

    setHidden(row.ref, !task);
    setText(row.ref, task?.ref ?? '');
    setText(row.title, task ? task.title : item.count === 1 ? tr('1 mensagem nova na conversa') : tr('{0} mensagens novas na conversa', [formatInt(item.count)]));
    setTitle(row.title, task?.title ?? '');
    const parent = task?.parent;
    setHidden(row.step, !parent);
    const step = parent ? tr('Etapa do pedido {0}', [parent.title ? `${parent.ref} · ${parent.title}` : parent.ref]) : '';
    setText(row.step, step);
    setTitle(row.step, step);
    const progress = task?.progress;
    setHidden(row.now, !progress);
    setText(row.now, progress ? requestText(progress, now) : '');

    const preview = this.previews.get(item.key);
    setText(row.text, preview?.at === item.at ? preview.text : '');
    const asked = pcTime(task?.createdAt);
    setText(row.from, asked ? tr('Seu pedido de {0}', [formatDateTime(asked)]) : '');
    // A linha está à vista e chegou outra resposta nela: lê o começo da nova.
    if (this.near.has(li)) this.want(item);
  }

  // ---------------------------------------------------------------- o começo da resposta

  private want(item: InboxItem): void {
    if (!this.shown || this.previews.get(item.key)?.at === item.at) return;
    this.previews.set(item.key, { at: item.at, state: 'wait', text: '' });
    this.queue.push(item);
    this.load();
  }

  private load(): void {
    while (this.loading < PREVIEWS_AT_ONCE && this.queue.length) {
      const item = this.queue.shift()!;
      this.loading++;
      void clipvilleReplyPreview(item.agentId, item.dest).then((reply) => {
        this.loading--;
        if (this.previews.get(item.key)?.at === item.at) {
          const text = reply ? (reply.author ? `${reply.author}: ` : '') + plainText(reply.body, PREVIEW_MAX) : '';
          this.previews.set(item.key, { at: item.at, state: reply ? 'ok' : 'fail', text });
        }
        this.load();
        if (this.shown) this.ctx.invalidate();
      });
    }
  }

  // ---------------------------------------------------------------- marcar como lida e desfazer

  private say(text: string, undo = false): void {
    setText(this.noteText, text);
    setHidden(this.undoBtn, !undo);
    this.note.classList.toggle('is-empty', !text);
  }

  /** Tira as linhas da lista na hora e grava a marca no Paperclip. O que ele recusar volta para a lista, com o motivo. */
  private async mark(items: InboxItem[]): Promise<void> {
    if (!items.length) return;
    const index = this.order.indexOf(items[0].key);
    const result = clipvilleMarkRead(items.map(({ key, agentId, dest, at }) => ({ key, agentId, dest, at })));
    const op = { items, result };
    this.last = op;
    const n = unreadCount(items);
    const one = items.length === 1 ? items[0] : undefined;
    this.say(one ? tr('{0} marcada como lida. Ela continua no Paperclip.', [this.nameOf(one)]) : tr('{0} respostas marcadas como lidas. Elas continuam no Paperclip.', [formatInt(n)]), true);
    this.render();
    this.ctx.invalidate();
    // O botão clicado saiu da tela: o foco vai para o da próxima linha, para seguir marcando pelo teclado.
    const next = this.rowAt(Math.min(index, this.order.length - 1));
    (next && !next.read.hidden ? next.read : next?.open ?? this.undoBtn).focus({ preventScroll: true });
    const { done, newer, failed, error } = await result;
    if (!failed.length && !newer.length) return;
    this.render();
    this.ctx.invalidate();
    const refs = items.filter((x) => newer.includes(x.key)).map((x) => this.nameOf(x));
    this.say(
      [
        failed.length ? `${one ? tr('Não deu para marcar como lida.') : tr('{0} de {1} não puderam ser marcadas como lidas.', [formatInt(failed.length), formatInt(items.length)])} ${error ?? ''}` : '',
        refs.length === 1 ? tr('Chegou outra resposta na {0}: ela continua na lista.', refs) : refs.length ? tr('Chegaram outras respostas em {0}: elas continuam na lista.', [refs.join(', ')]) : '',
      ].filter(Boolean).join(' ').trim(),
      this.last === op && done.length > 0,
    );
  }

  private async undo(): Promise<void> {
    const op = this.last;
    if (!op) return;
    this.last = null;
    // O Safari não põe o foco no botão clicado com o mouse: sem foco em lugar nenhum, a linha que volta o recebe também.
    const active = document.activeElement;
    const hadFocus = this.note.contains(active) || active === document.body;
    this.say(tr('Devolvendo à lista…'));
    const { done } = await op.result;
    const back = await clipvilleUndoRead(done);
    this.ctx.invalidate();
    // Outra linha foi marcada enquanto esta voltava: o aviso da tela já é o dela.
    if (this.last) return;
    this.say(back.failed.length ? `${tr('Não deu para desfazer.')} ${back.error ?? ''}`.trim() : back.done.length ? tr('De volta à lista.') : '');
    if (!hadFocus || !this.shown) return;
    this.render();
    const index = this.order.indexOf(back.done[0] ?? '');
    this.rowAt(Math.max(index, 0))?.open.focus();
  }
}
