// Clipville: as peças de tela que o Habblaud não tem. Montadas uma vez por ui/index.ts (ponto marcado com
// "Clipville") e redesenhadas junto com o resto da interface:
// - botão "Paperclip", na barra de cima, que volta para a página de onde a pessoa veio;
// - contador "com erro", que só aparece quando há agente com erro;
// - contador "respostas novas", que só aparece quando um agente respondeu na conversa e você ainda não leu ou, desde a
//   0.8.3, numa tarefa que você pediu (desde a 0.13.0, clicar abre a central de mensagens, inbox.ts, com todas);
// - janela "Vida social", ao lado da atividade, com as partidas e apostas dos bonecos;
// - aviso de login vencido, com botão de recarregar;
// - crédito "by staux" na tela de abertura;
// - teclas: T conversa com o agente selecionado; P vai até o próximo pedido para responder por aqui (o cartão recebe o
//   foco) ou, sem nenhum, até o próximo que espera você. L (linha do tempo) e M ("Meu dia") são as do Habblaud.
// Desde a 0.8.0 (etapa 6), na reprodução da linha do tempo nada que escreve funciona: abrir a reprodução fecha a
// janela de conversa e a de configurar o escritório; T, N e P só dão o aviso do Habblaud ("Sem mensagens no
// timelapse..."); "Nova tarefa" e "respostas novas" somem; "Configurar escritório…" fica desligado; e a ponte
// recusa qualquer gravação no Paperclip (clipvilleState.setReplay). "Voltar ao vivo" devolve tudo.
// Desde a 0.6.0 (etapa 5):
// - a janela "Configurar escritório" (office-config.ts), aberta pela engrenagem e pelo aviso de agente novo;
// - o escritório reorganizado: com sala criada, apagada ou fora de ordem, a página recarrega sozinha e depois avisa "O
//   escritório foi reorganizado". Com texto escrito numa conversa ou com a janela de configuração aberta, ela só
//   mostra o aviso com o botão "Recarregar", para ninguém perder o que escreveu;
// - o aviso "Agente novo no escritório", uma vez por agente, para quem pode configurar.
// Desde a 0.9.0: a fileira de rostos na barra de cima, antes do "Paperclip", com quem está com o Clipville aberto agora
// (você primeiro; aba escondida, acinzentado; mais de 5 pessoas, os 5 primeiros e "+N"). Os dados vêm da ponte
// (clipvillePresence). Os cartões de uso do plano são os do Habblaud (ui/usage.ts), preenchidos pela ponte.
// Desde a 0.11.0: a janela dos formulários de pedido (request-form.ts), aberta pelo botão do formulário no painel do
// agente; depois do envio, a tarefa criada abre na janela de conversa. Formulário começado também segura o recarregar
// do escritório reorganizado, e a reprodução fecha a janela (o rascunho fica guardado).
import './clipville.css';

import type { FeedItem } from '../../../shared/types';
import { intlLocale, tr } from '../../../shared/i18n';
import { createAvatar, createAvatarPlaceholder, updateAvatar } from '../ui/avatar';
import type { UiComponent, UiContext } from '../ui/context';
import { h, KeyedList, setAttr, setHidden, setText, setTitle } from '../ui/dom';
import { formatClock, formatDateTime, formatInt } from '../ui/format';
import { ICONS, pixelIcon } from '../ui/icons';
import { waitingAgents } from '../ui/model';
import { focusPermission, nextPermissionAgent } from '../ui/permission';
import { clipvilleAgentsNotified, clipvilleNewAgents, clipvilleNotify, clipvillePresence, clipvilleState, type ClipvillePerson } from './adapter';
import { CHAT_ICON } from './agent-extra';
import { ClipvilleChatWindow } from './chat-window';
import { ClipvilleRequestForm } from './request-form';
import { isOwnPage } from './paperclip-link';
import { stauxCredit } from './help';
import { CHAT, unreadCount, unreadItems } from './inbox';
import { OfficeConfigWindow, openOfficeConfig, type OfficeTab } from './office-config';

/** Quanto a janela "Vida social" pode ocupar, e a largura abaixo da qual ela não aparece. */
const SOCIAL_MAX_W = 420;
const SOCIAL_MIN_W = 300;
const SOCIAL_KEEP = 50;
const BACK_KEY = 'clipville:volta';
/** A marca de "a página recarregou porque o escritório foi reorganizado": quem reorganizou e quando. */
const REORG_KEY = 'clipville:reorganizado';
/** Depois de recarregar por uma mudança de outra pessoa, não recarregar de novo sozinho por este tempo (evita voltas). */
const REORG_QUIET_MS = 30_000;
/** De quanto em quanto tempo, no máximo, procura agente novo sem sala. */
const NEW_AGENTS_EVERY_MS = 2_000;

type ReorgBy = 'self' | 'other' | 'load';
interface ReorgMark {
  by: ReorgBy;
  at: number;
  shown?: boolean;
}

function readMark(): ReorgMark | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(REORG_KEY) ?? 'null') as ReorgMark | null;
    return v && typeof v.at === 'number' ? v : null;
  } catch {
    return null;
  }
}

function writeMark(m: ReorgMark): void {
  try {
    sessionStorage.setItem(REORG_KEY, JSON.stringify(m));
  } catch {
    // sem sessionStorage: depois de recarregar, o aviso não aparece
  }
}

/** O que ui/index.ts entrega: a barra de cima e a lista de atividade já montadas. */
export interface ClipvilleParts {
  topbar: { el: HTMLElement };
  /** A lista de atividade: quando `socialSink` devolve true, o evento de vida social não entra nela. */
  feed: { el: HTMLElement; socialSink: ((item: FeedItem) => boolean) | null };
}

function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}

/**
 * Para onde o botão "Paperclip" volta: a página do Paperclip de onde a pessoa veio (guardada para sobreviver a um
 * recarregar) ou, sem isso, a lista de tarefas. Só aceita página do próprio site.
 */
function backTarget(): string {
  let from = '';
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    // Não serve: outra origem, arquivo de extensão, a API e a porta de entrada do Clipville (que só redireciona para cá).
    if (ref && ref.origin === location.origin && !ref.pathname.startsWith('/_plugins/') && !ref.pathname.startsWith('/api/') && !/\/clipville\/?$/.test(ref.pathname)) {
      from = ref.pathname + ref.search + ref.hash;
    }
  } catch {
    from = '';
  }
  try {
    if (from) sessionStorage.setItem(BACK_KEY, from);
    else from = sessionStorage.getItem(BACK_KEY) ?? '';
  } catch {
    // sem sessionStorage (modo privado): vale só o que veio do navegador
  }
  return isOwnPage(from) ? from : clipvilleState.page('issues');
}

// ---------------------------------------------------------------- janela "Vida social"

class SocialPanel {
  readonly el: HTMLElement;
  private scroller: HTMLElement;
  private rows: KeyedList<FeedItem>;
  private items: FeedItem[] = [];
  private empty: HTMLElement;
  private ticker: HTMLElement;
  private toggleBtn: HTMLButtonElement;
  private hovering = false;
  private dirty = false;
  /** Há espaço para a janela: enquanto for false, os eventos voltam para a lista de atividade. */
  shown = false;

  constructor(
    private ctx: UiContext,
    private feedEl: HTMLElement,
  ) {
    const list = h('ol', { class: 'cv-social__list', role: 'log', attrs: { 'aria-label': tr('Partidas e apostas dos bonecos'), 'aria-live': 'off' } });
    this.rows = new KeyedList<FeedItem>(list, { key: (f) => f.id, create: (f) => this.createRow(f), update: (li, f) => this.updateRow(li, f) });
    this.empty = h('p', { class: 'ui-feed__empty', text: tr('As partidas e as apostas dos bonecos aparecem aqui. É só enfeite: não gasta token.') });
    this.ticker = h('span', { class: 'ui-feed__ticker', attrs: { 'aria-hidden': 'true' } });
    this.toggleBtn = h('button', { class: 'ui-icon-btn ui-icon-btn--sm', type: 'button', on: { click: () => ctx.togglePanel('feed') } });
    this.scroller = h('div', { class: 'ui-feed__scroll' }, list, this.empty);
    this.scroller.addEventListener('mouseenter', () => (this.hovering = true));
    this.scroller.addEventListener('mouseleave', () => (this.hovering = false));
    this.el = h(
      'section',
      { class: 'ui-panel cv-social', hidden: true, attrs: { 'aria-label': tr('Vida social'), id: 'cv-social' } },
      h('div', { class: 'ui-feed__head' }, h('button', { class: 'ui-feed__title', type: 'button', on: { click: () => ctx.togglePanel('feed') } }, h('h2', { text: tr('Vida social') }), this.ticker), this.toggleBtn),
      this.scroller,
    );
  }

  /** Recebe um evento de vida social. Devolve false quando a janela não está na tela (ele vai para a atividade). */
  accept(f: FeedItem): boolean {
    if (!this.shown) return false;
    if (!this.items.some((x) => x.id === f.id)) {
      this.items.push(f);
      this.items = this.items.slice(-SOCIAL_KEEP);
      this.dirty = true;
    }
    return true;
  }

  render(): void {
    const { root } = this.ctx;
    // A janela fica à direita da atividade, que tem largura máxima fixa (--feed-max). O que sobra até a borda (ou
    // até o painel do agente, quando ele está preso à direita) é dela, até SOCIAL_MAX_W.
    const cs = getComputedStyle(root);
    const px = (name: string, fallback: number): number => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fallback;
    };
    const gap = px('--gap', 10);
    const left = (root.classList.contains('has-sidebar') ? px('--side-w', 304) + gap * 2 : gap) + px('--feed-max', 700) + gap;
    const right = root.classList.contains('has-drawer') ? px('--drawer-w', 380) + gap * 2 : gap;
    const room = innerWidth - left - right;
    this.shown = !this.ctx.isNarrow() && !root.classList.contains('is-city') && room >= SOCIAL_MIN_W && !this.feedEl.hidden;
    setHidden(this.el, !this.shown);
    if (!this.shown) return;
    this.el.style.left = `${left}px`;
    this.el.style.width = `${Math.min(SOCIAL_MAX_W, room)}px`;

    const open = this.ctx.isPanelOpen('feed');
    this.toggleBtn.innerHTML = open ? ICONS.chevronDown : ICONS.chevronUp;
    const label = open ? tr('Recolher a atividade e a vida social ( ] )') : tr('Abrir a atividade e a vida social ( ] )');
    setAttr(this.toggleBtn, 'aria-label', label);
    setTitle(this.toggleBtn, label);
    setAttr(this.toggleBtn, 'aria-expanded', String(open));
    const latest = this.items[this.items.length - 1];
    setText(this.ticker, latest ? `${latest.agentName} ${latest.activity.text}` : '');
    setHidden(this.empty, this.items.length > 0);
    if (!open) return;
    this.rows.sync(this.items);
    if (this.dirty && !this.hovering) {
      this.dirty = false;
      requestAnimationFrame(() => (this.scroller.scrollTop = this.scroller.scrollHeight));
    }
  }

  private createRow(f: FeedItem): HTMLElement {
    const a = this.ctx.agent(f.agentId);
    const btn = h(
      'button',
      { class: 'cv-social__row', type: 'button' },
      h('time', { class: 'ui-feed__time' }),
      a ? createAvatar(a, 'xs') : createAvatarPlaceholder('xs'),
      h('span', { class: 'ui-feed__who' }),
      h('span', { class: 'ui-feed__icon', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'ui-feed__text' }),
    );
    btn.addEventListener('click', () => {
      if (this.ctx.agent(f.agentId)) this.ctx.select({ type: 'agent', id: f.agentId }, { focus: true });
    });
    return h('li', { class: 'cv-social__item' }, btn);
  }

  private updateRow(li: HTMLElement, f: FeedItem): void {
    const btn = li.firstElementChild as HTMLElement;
    const [time, , who, icon, text] = btn.children as unknown as HTMLElement[];
    setText(time, formatClock(f.activity.at, false));
    setAttr(time, 'datetime', new Date(f.activity.at).toISOString());
    setText(who, f.agentName);
    setText(icon, f.activity.icon);
    setText(text, f.activity.text);
    setTitle(btn, `${formatClock(f.activity.at)} · ${f.agentName} ${f.activity.text} (${f.roomName})`);
  }
}

// ---------------------------------------------------------------- quem está no Clipville (0.9.0)

/** Quantos rostos aparecem na barra; o resto vira "+N", com os nomes na dica. */
const PEOPLE_SHOWN = 5;
/** No celular (até 600 px) os rostos dividem a primeira linha da barra com o logo e o "Paperclip" (clipville.css), e
 *  cabem dois rostos e o "+N" (0.12.2). */
const PEOPLE_SHOWN_NARROW = 2;
let narrow: MediaQueryList | null = null;

const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** A dica de um rosto: "Você (Ana)", "Bruno: Clipville aberto desde 14:02" ou "Bruno: Clipville aberto numa aba escondida". */
function personHint(p: ClipvillePerson, now: number): string {
  if (p.me) return tr('Você ({0})', [p.name]);
  if (!p.visible) return tr('{0}: Clipville aberto numa aba escondida', [p.name]);
  return tr('{0}: Clipville aberto desde {1}', [p.name, sameDay(p.since, now) ? formatClock(p.since, false) : formatDateTime(p.since)]);
}

/**
 * A fileira de rostos, antes do botão "Paperclip". O rosto é o do boneco guardado para a pessoa (chave "user:<código>")
 * ou, sem ele, o sorteado pelo código dela; o nome é o da aba "Pessoas" ou o primeiro nome da conta (adapter.ts). Nome e
 * dica entram como texto, nunca como HTML. Em tela estreita o nome some e fica só na dica (clipville.css).
 */
class PeopleRow {
  readonly el: HTMLElement;
  private faces: KeyedList<ClipvillePerson>;
  private more: HTMLElement;
  /** Quantos itens a fileira tinha no último desenho: mudou, a barra refaz a conta dos cartões de uso. */
  private count = -1;

  constructor() {
    const list = h('div', { class: 'cv-people__list' });
    this.more = h('span', { class: 'cv-people__more', hidden: true });
    this.el = h('div', { class: 'cv-people', role: 'group', hidden: true, attrs: { 'aria-label': tr('Quem está com o Clipville aberto') } }, list, this.more);
    this.faces = new KeyedList<ClipvillePerson>(list, {
      key: (p) => p.userId,
      animate: false,
      create: () => {
        const face = createAvatarPlaceholder('sm');
        face.classList.add('cv-person__face');
        // role="img": o leitor de tela lê a dica inteira ("Bruno: Clipville aberto desde 14:02"), não só o nome.
        return h('span', { class: 'cv-person', role: 'img' }, face, h('span', { class: 'cv-person__name', attrs: { 'aria-hidden': 'true' } }));
      },
      update: (el, p) => {
        updateAvatar(el.firstElementChild as HTMLElement, { seed: p.seed, look: p.character?.look ?? 'm', kind: 'main', parts: p.character?.parts }, 'sm');
        setText(el.lastElementChild as HTMLElement, p.name);
        el.classList.toggle('is-away', !p.visible);
        el.classList.toggle('is-me', p.me);
        const hint = personHint(p, Date.now());
        setTitle(el, hint);
        setAttr(el, 'aria-label', hint);
      },
    });
  }

  render(): void {
    const people = clipvillePresence();
    narrow ??= matchMedia('(max-width: 600px)');
    const shown = narrow.matches ? PEOPLE_SHOWN_NARROW : PEOPLE_SHOWN;
    this.faces.sync(people.slice(0, shown));
    const rest = people.slice(shown);
    setHidden(this.more, rest.length === 0);
    if (rest.length) {
      setText(this.more, `+${formatInt(rest.length)}`);
      const hint = tr('Também com o Clipville aberto: {0}', [rest.map((p) => p.name).join(', ')]);
      setTitle(this.more, hint);
      setAttr(this.more, 'aria-label', hint);
    }
    setHidden(this.el, people.length === 0);
    const count = Math.min(people.length, shown + 1);
    if (count !== this.count) {
      this.count = count;
      // Os cartões de uso medem a barra só quando as contas ou a janela mudam (ui/usage.ts): um rosto a mais ou a menos
      // também muda o espaço deles.
      requestAnimationFrame(() => dispatchEvent(new Event('clipville:topbar')));
    }
  }
}

// ---------------------------------------------------------------- ícones dos números da barra de cima (0.12.2)

/** Desenhados na grade dos ícones do Habblaud (10 pixels, 2 px de tela por pixel), como a mão do "precisa de você". */
const COUNTER_ICONS: readonly (readonly [string, string])[] = [
  // Salas: uma porta, com a maçaneta e o chão.
  ['rooms', pixelIcon(['.########.', '.#......#.', '.#......#.', '.#......#.', '.#......#.', '.#....#.#.', '.#......#.', '.#......#.', '.#......#.', '##########'])],
  // Agentes: uma pessoa.
  ['agents', pixelIcon(['...####...', '..######..', '..######..', '..######..', '...####...', '..........', '..######..', '.########.', '##########', '##########'])],
  // Trabalhando: um notebook com linhas de texto na tela.
  ['working', pixelIcon(['.########.', '.#......#.', '.#.##...#.', '.#.####.#.', '.#.##...#.', '.#......#.', '.########.', '##########'])],
];

// ---------------------------------------------------------------- o componente

export class ClipvilleUi implements UiComponent {
  private back: HTMLAnchorElement;
  private errorBtn: HTMLButtonElement;
  private errorValue: HTMLElement;
  private errorCursor = 0;
  private unreadBtn: HTMLButtonElement;
  private unreadValue: HTMLElement;
  private unreadLabel: HTMLElement;
  private social: SocialPanel;
  private loginBanner: HTMLElement;
  private chat: ClipvilleChatWindow;
  /** A janela dos formulários de pedido (0.11.0). */
  private form: ClipvilleRequestForm;
  private office: OfficeConfigWindow;
  private newTask: HTMLButtonElement;
  /** Quem está com o Clipville aberto (0.9.0). */
  private people = new PeopleRow();
  /** O aviso azul do Clipville (escritório reorganizado, agente novo): um de cada vez. */
  private infoBanner: HTMLElement;
  private infoText = h('span', { class: 'ui-banner__text' });
  private infoActions = h('span', { class: 'cv-info__actions' });
  private info: '' | 'reorg' | 'agents' = '';
  private newAgentsAt = 0;
  /** O escritório está na reprodução da linha do tempo (o último retrato visto). */
  private replay = false;

  constructor(
    private ctx: UiContext,
    parts: ClipvilleParts,
  ) {
    const { root } = ctx;
    root.classList.add('cv-root');
    this.chat = new ClipvilleChatWindow(ctx);
    this.form = new ClipvilleRequestForm(ctx);
    this.office = new OfficeConfigWindow(ctx);
    addEventListener('clipville:office-config', (event) => {
      const d = (event as CustomEvent<{ tab?: OfficeTab; opener?: HTMLElement | null }>).detail ?? {};
      if (this.ctx.store.replaying) {
        this.replayBlocked();
        return;
      }
      void this.office.open(d.tab, d.opener);
    });
    // Depois de uma gravação desta página, a janela de configuração fecha logo em seguida: a decisão de recarregar
    // espera esse instante (setTimeout), para não confundir a janela que está fechando com uma janela aberta.
    addEventListener('clipville:reorganize', (event) => {
      const { by, reload } = (event as CustomEvent<{ by: ReorgBy; reload: boolean }>).detail;
      setTimeout(() => this.reorganized(by, reload), 0);
    });
    this.newTask = h('button', {
      class: 'ui-btn cv-new-task', type: 'button', text: tr('Nova tarefa'), hidden: true,
      title: tr('Criar uma tarefa para o coordenador (N)'), attrs: { 'aria-haspopup': 'dialog' },
      on: { click: () => this.openOrder() },
    });
    parts.topbar.el.querySelector('.ui-topbar__right')?.prepend(this.newTask);
    window.addEventListener('clipville:open-chat', (event) => {
      const { agentId, opener } = (event as CustomEvent<{ agentId: string; opener?: HTMLElement }>).detail;
      this.chat.open(agentId, 'chat', opener);
    });
    // O formulário de pedido (botão no painel do agente) e, depois de enviado, a tarefa criada na janela de conversa.
    window.addEventListener('clipville:open-form', (event) => {
      const { agentId, formId, opener } = (event as CustomEvent<{ agentId: string; formId: string; opener?: HTMLElement | null }>).detail;
      if (this.ctx.store.replaying) {
        this.replayBlocked();
        return;
      }
      if (this.chat.isOpen) this.chat.close(false);
      this.form.open(agentId, formId, opener);
    });
    window.addEventListener('clipville:open-created', (event) => {
      const { agentId, task, note, opener } = (event as CustomEvent<{ agentId: string; task: { id: string; ref: string; title: string; url: string }; note: string; opener?: HTMLElement | null }>).detail;
      if (this.ctx.store.replaying || this.form.isOpen || document.querySelector('dialog[open]')) {
        clipvilleNotify('info', note);
        return;
      }
      this.chat.openCreated(agentId, task, note, opener);
    });

    // Botão "Paperclip": um link comum, para o botão do meio e o "abrir em nova aba" também funcionarem.
    this.back = h('a', { class: 'ui-btn cv-back', attrs: { href: '/' } });
    this.back.innerHTML = ICONS.chevronLeft;
    this.back.append(h('span', { text: 'Paperclip' }));
    parts.topbar.el.querySelector('.ui-topbar__right')?.append(this.people.el, this.back);
    // A lista de quem está aqui chega a cada 30 segundos; um nome novo na aba "Pessoas" ou um rosto novo chegam pela
    // configuração.
    addEventListener('clipville:presence', () => ctx.invalidate());
    addEventListener('clipville:config', () => ctx.invalidate());

    // Os números da barra têm um ícone em cima (0.12.2): o do "precisa de você" (a mão) vem do Habblaud; o dos outros
    // três entra aqui. O nome do número continua na dica e no leitor de tela (clipville.css).
    for (const [key, svg] of COUNTER_ICONS) {
      const counter = parts.topbar.el.querySelector(`.ui-counter--${key}`);
      if (!counter || counter.querySelector('.ui-counter__icon')) continue;
      const counterIcon = h('span', { class: 'ui-counter__icon', attrs: { 'aria-hidden': 'true' } });
      counterIcon.innerHTML = svg;
      counter.prepend(counterIcon);
    }

    // Contador "com erro": antes do "precisa de você"; some quando não há erro.
    const icon = h('span', { class: 'ui-counter__icon', attrs: { 'aria-hidden': 'true' } });
    icon.innerHTML = ICONS.warn;
    this.errorValue = h('span', { class: 'ui-counter__value', text: '0' });
    this.errorBtn = h('button', { class: 'ui-counter cv-counter-error', type: 'button', hidden: true, on: { click: () => this.focusNextError() } }, icon, this.errorValue, h('span', { class: 'ui-counter__label', text: tr('com erro') }));
    const waiting = parts.topbar.el.querySelector('.ui-counter--waiting');
    waiting?.parentElement?.insertBefore(this.errorBtn, waiting);

    // Contador "respostas novas": o que os agentes responderam e você ainda não leu, nas conversas e nas tarefas que você
    // pediu. Clicar abre a central de mensagens, com uma linha para cada. Some quando não há nada para ler.
    const chatIcon = h('span', { class: 'ui-counter__icon', attrs: { 'aria-hidden': 'true' } });
    chatIcon.innerHTML = CHAT_ICON;
    this.unreadValue = h('span', { class: 'ui-counter__value', text: '0' });
    this.unreadLabel = h('span', { class: 'ui-counter__label', text: tr('respostas novas') });
    this.unreadBtn = h('button', { class: 'ui-counter cv-counter-unread', type: 'button', hidden: true, attrs: { 'aria-haspopup': 'dialog' }, on: { click: () => this.chat.openInbox(this.unreadBtn) } }, chatIcon, this.unreadValue, this.unreadLabel);
    this.errorBtn.parentElement?.insertBefore(this.unreadBtn, this.errorBtn);

    this.social = new SocialPanel(ctx, parts.feed.el);
    parts.feed.socialSink = (item) => this.social.accept(item);
    parts.feed.el.insertAdjacentElement('afterend', this.social.el);

    this.loginBanner = h(
      'div',
      { class: 'ui-banner cv-banner', role: 'alert', hidden: true },
      h('span', { class: 'ui-banner__dot', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'ui-banner__text', text: tr('Seu login venceu. Recarregue a página para entrar de novo; o escritório mostra o último estado que ele leu.') }),
      h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Recarregar'), on: { click: () => location.reload() } }),
    );
    root.append(this.loginBanner);

    this.infoBanner = h(
      'div',
      { class: 'ui-banner ui-banner--update cv-banner cv-info', role: 'status', hidden: true },
      h('span', { class: 'ui-banner__dot', attrs: { 'aria-hidden': 'true' } }),
      this.infoText,
      this.infoActions,
    );
    root.append(this.infoBanner);

    // A página acabou de recarregar porque o escritório foi reorganizado: o aviso aparece uma vez.
    const mark = readMark();
    if (mark && !mark.shown && Date.now() - mark.at < 60_000) {
      clipvilleNotify('info', mark.by === 'other' ? tr('O escritório foi reorganizado por outra pessoa') : tr('O escritório foi reorganizado'));
      writeMark({ ...mark, shown: true });
    }

    // Crédito na tela de abertura (a ajuda tem o dela, com os avisos de licença).
    root.querySelector('.ui-splash__inner')?.append(stauxCredit('cv-credit--splash'));

    addEventListener('resize', () => ctx.invalidate());
    addEventListener('clipville:state', () => ctx.invalidate());
    // Fase de captura: roda antes do tratador de teclas do Habblaud, que ignora o que já foi tratado.
    addEventListener('keydown', (e) => this.onKey(e), true);
  }

  render(): void {
    this.syncReplay();
    const target = backTarget();
    setAttr(this.back, 'href', target);
    setTitle(this.back, target === clipvilleState.page('issues') ? tr('Voltar ao Paperclip, na lista de tarefas') : tr('Voltar à página do Paperclip de onde você veio'));

    const errors = this.errorAgents().length;
    setHidden(this.errorBtn, errors === 0);
    setText(this.errorValue, formatInt(errors));
    const hint = errors === 1 ? tr('1 agente com erro na última rodada. Clique para ir até ele.') : tr('{0} agentes com erro na última rodada. Clique para ir até cada um.', [formatInt(errors)]);
    setTitle(this.errorBtn, hint);
    setAttr(this.errorBtn, 'aria-label', hint);

    // Cada mensagem não lida de conversa conta uma; cada tarefa com resposta não lida conta uma (0.8.3).
    const items = unreadItems(this.ctx.store.snapshot?.agents ?? []);
    const unread = unreadCount(items);
    const inChats = unreadCount(items.filter((x) => x.dest === CHAT));
    const inTasks = unread - inChats;
    setHidden(this.unreadBtn, unread === 0);
    setText(this.unreadValue, formatInt(unread));
    setText(this.unreadLabel, unread === 1 ? tr('resposta nova') : tr('respostas novas'));
    const unreadHint = unread === 1
      ? (inTasks ? tr('1 resposta nova numa tarefa que você pediu. Clique para abrir a central de mensagens.') : tr('1 resposta nova numa conversa. Clique para abrir a central de mensagens.'))
      : !inTasks ? tr('{0} respostas novas nas conversas. Clique para abrir a central de mensagens.', [formatInt(unread)])
      : !inChats ? tr('{0} respostas novas nas tarefas que você pediu. Clique para abrir a central de mensagens.', [formatInt(unread)])
      : tr('{0} respostas novas nas conversas e nas tarefas que você pediu. Clique para abrir a central de mensagens.', [formatInt(unread)]);
    setTitle(this.unreadBtn, unreadHint);
    setAttr(this.unreadBtn, 'aria-label', unreadHint);

    this.social.render();
    this.people.render();
    setHidden(this.newTask, this.replay || !clipvilleState.orderTarget());
    this.chat.render();

    const expired = clipvilleState.loginExpired;
    setHidden(this.loginBanner, !expired);
    // Com o login vencido, o aviso comum de "sem conexão" não ajuda: quem aparece é o de recarregar.
    this.ctx.root.classList.toggle('cv-login-expired', expired);
    this.checkNewAgents();
    setHidden(this.infoBanner, !this.info || expired);
  }

  // ---------------------------------------------------------------- reprodução da linha do tempo (0.8.0)

  /**
   * Entrou ou saiu da reprodução. O Habblaud não avisa quando entra: quem diz é o retrato (`store.replaying`, ligado
   * pelo primeiro retrato reproduzido e desligado pelo "Voltar ao vivo"). Ao entrar, fecham a conversa (o rascunho
   * fica guardado) e a janela de configurar o escritório, e a ponte passa a recusar gravações.
   */
  private syncReplay(): void {
    const on = this.ctx.store.replaying;
    if (on === this.replay) return;
    this.replay = on;
    clipvilleState.setReplay(on);
    if (on) {
      if (this.chat.isOpen) this.chat.close(false);
      if (this.form.isOpen) this.form.close();
      if (this.office.isOpen) this.office.close();
    }
    const entry = this.ctx.root.querySelector<HTMLButtonElement>('.cv-office-entry .ui-btn');
    if (entry) {
      entry.disabled = on;
      setTitle(entry, on ? clipvilleState.replayBlock() : '');
    }
  }

  /** Na reprodução nada que escreve funciona: o aviso é a frase do Habblaud. */
  private replayBlocked(): void {
    clipvilleNotify('info', clipvilleState.replayBlock());
  }

  // ---------------------------------------------------------------- escritório reorganizado e agente novo (0.6.0)

  private showInfo(kind: 'reorg' | 'agents', text: string, actions: [string, () => void][]): void {
    this.info = kind;
    setText(this.infoText, text);
    this.infoActions.replaceChildren(...actions.map(([label, click]) => h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: label, on: { click } })));
    this.ctx.invalidate();
  }

  private hideInfo(): void {
    this.info = '';
    this.ctx.invalidate();
  }

  /**
   * A configuração mudou com o escritório na tela. Sem mudança de salas (`reload` falso), o mapa acompanha sozinho; com
   * ela, a página recarrega, menos quando isso perderia algo: texto escrito numa conversa, a janela de configuração
   * aberta ou, numa mudança de outra pessoa, uma recarga há menos de 30 segundos (aí só o aviso, com o botão).
   */
  private reorganized(by: ReorgBy, reload: boolean): void {
    if (!reload) {
      if (by === 'other') clipvilleNotify('info', tr('O escritório foi reorganizado por outra pessoa'));
      return;
    }
    const mark = readMark();
    const recent = by !== 'self' && !!mark && Date.now() - mark.at < REORG_QUIET_MS;
    if (this.office.isOpen || this.chat.hasDraft() || this.form.hasDraft() || recent) {
      this.showInfo(
        'reorg',
        by === 'other' ? tr('O escritório foi reorganizado por outra pessoa. Recarregue a página para ver as salas no lugar novo.') : tr('O escritório foi reorganizado. Recarregue a página para ver as salas no lugar novo.'),
        [[tr('Recarregar'), () => this.reloadNow(by)]],
      );
      return;
    }
    this.reloadNow(by);
  }

  private reloadNow(by: ReorgBy): void {
    writeMark({ by, at: Date.now() });
    location.reload();
  }

  /** Agente criado no Paperclip depois da última gravação, sem sala: avisa uma vez, para quem pode configurar. */
  private checkNewAgents(): void {
    const now = Date.now();
    if (this.info || now - this.newAgentsAt < NEW_AGENTS_EVERY_MS) return;
    this.newAgentsAt = now;
    const list = clipvilleNewAgents();
    if (!list.length) return;
    clipvilleAgentsNotified(list.map((a) => a.id));
    const names = new Intl.ListFormat(intlLocale(), { type: 'conjunction' }).format(list.map((a) => a.name));
    this.showInfo(
      'agents',
      list.length === 1 ? tr('Agente novo no escritório: {0} está na sala {1}.', [names, list[0].room]) : tr('Agentes novos no escritório: {0} estão na sala {1}.', [names, list[0].room]),
      [
        [
          tr('Escolher sala'),
          () => {
            this.hideInfo();
            openOfficeConfig('agents', null);
          },
        ],
        [tr('Agora não'), () => this.hideInfo()],
      ],
    );
  }

  private errorAgents() {
    return (this.ctx.store.snapshot?.agents ?? []).filter((a) => a.clipville?.error && a.status !== 'offline').sort((a, b) => (a.clipville!.error!.at ?? 0) - (b.clipville!.error!.at ?? 0));
  }

  private focusNextError(): void {
    const list = this.errorAgents();
    if (!list.length) return;
    const sel = this.ctx.selection();
    let i = this.errorCursor % list.length;
    if (sel?.type === 'agent' && list[i].id === sel.id) i = (i + 1) % list.length;
    this.errorCursor = i + 1;
    this.ctx.select({ type: 'agent', id: list[i].id }, { focus: true });
  }

  private openOrder(): void {
    const id = clipvilleState.orderTarget();
    if (id) this.chat.open(id, 'order', this.newTask);
    else this.ctx.announce(tr('Nenhum coordenador está disponível neste escritório.'));
  }

  private onKey(e: KeyboardEvent): void {
    if (document.querySelector('dialog[open]')) {
      // Com uma janela aberta, L e M não abrem a linha do tempo nem o "Meu dia" por baixo dela: a reprodução fecharia a
      // janela de configurar o escritório sem salvar. O "Meu dia" aberto fecha com o M pelo próprio painel.
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target) && /^[lm]$/i.test(e.key)) e.preventDefault();
      return;
    }
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && this.chat.isOpen) {
      e.preventDefault();
      this.chat.close();
      return;
    }
    if (isTyping(e.target)) return;
    const { ctx } = this;
    const sel = ctx.selection();
    const key = e.key.toLowerCase();
    if (ctx.store.replaying && (key === 't' || key === 'n' || key === 'p')) {
      e.preventDefault();
      this.replayBlocked();
      return;
    }
    switch (key) {
      case 't': {
        e.preventDefault();
        const a = sel?.type === 'agent' ? ctx.agent(sel.id) : undefined;
        const cv = a?.clipville;
        if (!a || !cv) ctx.announce(tr('Selecione um agente para conversar.'));
        else if (this.chat.openAgentId === a.id) this.chat.close();
        else this.chat.open(a.id);
        break;
      }
      case 'n':
        e.preventDefault();
        this.openOrder();
        break;
      case 'p': {
        e.preventDefault();
        // Primeiro quem tem cartão para responder por aqui; depois, quem espera algo que só se responde no Paperclip.
        const next = nextPermissionAgent(ctx.store.snapshot?.agents ?? [], sel?.type === 'agent' ? sel.id : undefined);
        if (next) {
          focusPermission(ctx, next.id);
          break;
        }
        const list = waitingAgents(ctx.store.snapshot?.agents ?? []);
        if (!list.length) {
          ctx.announce(tr('Ninguém espera a sua decisão agora.'));
          break;
        }
        const at = sel?.type === 'agent' ? list.findIndex((a) => a.id === sel.id) : -1;
        ctx.select({ type: 'agent', id: list[(at + 1) % list.length].id }, { focus: true });
        break;
      }
    }
  }
}
