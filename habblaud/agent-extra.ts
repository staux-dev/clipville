// Clipville: o que muda no painel do agente (ui/drawer.ts) e na linha do agente (ui/rows.ts) em relação ao
// Habblaud. As duas telas chamam as funções daqui em pontos marcados com "Clipville"; o resto delas fica como está.
//
// Pergunta, confirmação e pedido de aprovação se respondem no cartão de resposta (answer-card.ts), que este painel
// monta logo depois do alerta amarelo. O botão "Conversar" abre a janela do Clipville.
//
// Desde a 0.8.0, na reprodução da linha do tempo o agente vem do retrato reproduzido, sem o campo `clipville`: o
// "Conversar" fica desligado com a frase do Habblaud, o alerta amarelo diz o que ele esperava naquele momento, as
// linhas de estatística do Habblaud somem e uma nota diz que os pedidos e a conversa voltam ao vivo.
//
// Desde a 0.11.0, embaixo do "Conversar" vem um botão para cada formulário de pedido que aponta para o agente (chave
// `forms` da configuração); ele abre a janela do formulário (request-form.ts). Some na reprodução e fica desligado com o
// agente pausado.
import type { AgentInfo } from '../../../shared/types';
import type { ClipvilleTokens } from '../../../shared/clipville-types';
import type { UiContext } from '../ui/context';
import { ClipvilleAnswerCard } from './answer-card';
import { h, setAttr, setHidden, setText, setTitle } from '../ui/dom';
import { formatDateTime, formatDuration, formatTokens, formatUSD, relativeTime } from '../ui/format';
import { ICONS, pixelIcon } from '../ui/icons';
import { openClipvilleChat } from './chat-window';
import { openClipvilleForm } from './request-form';
import { clipvilleState } from './adapter';
import { isOwnPage } from './paperclip-link';
import { tr } from '../../../shared/i18n';

export const CHAT_ICON = pixelIcon(['.#########.', '#.........#', '#.#..#..#.#', '#.........#', '.#########.', '..##.......', '..#........']);
/** O ícone dos botões de formulário (0.11.0): uma folha com a ponta dobrada e linhas, do tamanho do balão do "Conversar". */
export const FORM_ICON = pixelIcon(['#######...', '#.....##..', '#.###.#.#.', '#.....####', '#.######.#', '#........#', '#.######.#', '#........#', '##########']);

/** Um link para uma página do Paperclip. Desde a 0.12.0, numa aba nova: na mesma aba, ele tirava a pessoa do Clipville. */
function link(text: string): HTMLAnchorElement {
  return h('a', { class: 'cv-link', text, attrs: { href: '/', target: '_blank', rel: 'noopener noreferrer' } });
}

function setLink(a: HTMLAnchorElement, url: string | undefined): void {
  const ok = isOwnPage(url);
  if (ok) setAttr(a, 'href', url);
  setHidden(a, !ok);
}

// ---------------------------------------------------------------- linha do agente (lista da esquerda, salas)

/**
 * Na lista: o cargo fica sempre à vista (no Habblaud ali vai "Principal" ou o tempo ocioso), quem não está
 * trabalhando mostra há quanto tempo fez a última coisa, e quem está com erro fica marcado (a linha fica vermelha
 * pelo CSS). A idade vai na linha da tarefa ("Sem tarefa agora · há 21 h"), escrita pelo CSS a partir do atributo
 * data-cv-age: na linha de baixo ela cortaria o texto da atividade.
 */
export function cvRow(row: HTMLElement, parts: { role: HTMLElement; since: HTMLElement; task: HTMLElement }, agent: AgentInfo, now: number): void {
  const cv = agent.clipville;
  if (!cv) return;
  setText(parts.role, agent.role);
  setTitle(parts.role, agent.role);
  setHidden(parts.role, !agent.role);
  setHidden(parts.since, true);
  row.classList.toggle('is-cv-error', !!cv.error);
  row.classList.toggle('is-cv-paused', !!cv.paused && agent.status === 'idle');
  const unread = cv.chat?.unread ?? 0;
  let badge = parts.role.parentElement?.querySelector<HTMLElement>('.cv-unread--row');
  if (!badge && unread) {
    badge = h('span', { class: 'cv-unread cv-unread--row' });
    parts.role.after(badge);
  }
  if (badge) {
    setHidden(badge, !unread);
    setText(badge, String(unread));
    setAttr(badge, 'aria-label', tr('{0} mensagens não lidas', [unread]));
  }
  const act = agent.activity;
  // Pausado fica sem a idade: "Pausado no Paperclip · há 22 h" diria que a pausa tem 22 h, e o número é da última atividade.
  const show = agent.status !== 'working' && !(cv.paused && agent.status === 'idle') && !!act && !act.id.startsWith('idle:');
  setAttr(parts.task, 'data-cv-age', show ? relativeTime(act.at, now) : null);
}

// ---------------------------------------------------------------- painel do agente

/** As linhas da lista de estatísticas do painel (a classe KvList de ui/drawer.ts). */
interface StatList {
  /** A lista inteira (a seção "Estatísticas" é quem a contém). */
  readonly el?: HTMLElement;
  set(key: string, value: string | null): void;
  label(key: string, text: string): void;
  show(key: string, visible: boolean): void;
}

/** Em português; tr() na hora de desenhar. */
const PERIOD: Record<ClipvilleTokens['key'], string> = { today: 'Hoje', week: '7 dias', all: 'Desde o início' };

export class ClipvilleAgentPanel {
  /** Aviso vermelho "a última rodada deu erro", com o motivo. Vai logo depois do alerta amarelo. */
  readonly errorBox: HTMLElement;
  /** Link "Abrir no Paperclip para responder", dentro do alerta amarelo. */
  readonly waitLink: HTMLAnchorElement;
  /** Seção "Tokens": três períodos, separando entrada nova, releitura e saída. Vai antes das estatísticas. */
  readonly tokensSec: HTMLElement;
  /** Cartão de resposta (pergunta, confirmação, aprovação). Montado em attach(); vai logo depois do cartão do Habblaud. */
  card!: ClipvilleAnswerCard;

  private errorText: HTMLElement;
  private errorWhen: HTMLElement;
  private errorLink: HTMLAnchorElement;
  private cells = new Map<string, HTMLElement>();
  private note: HTMLElement;
  private iconSet = false;
  private chatCardId = '';
  private ctx: UiContext | null = null;
  /** Na reprodução, logo depois do botão "Conversar". */
  private replayNote = h('p', { class: 'cv-replay-note', hidden: true });
  /**
   * 0.12.0: o agente espera outra pessoa (o cartão é de um pedido dela). Logo depois do "Conversar": quem abriu a tela
   * fica sabendo, mas o cartão não aparece para ela ("o que é de cada um é de cada um", regra de produto de 07/12/2026).
   */
  private otherNote = h('p', { class: 'cv-replay-note cv-other-note', hidden: true });
  /** Os botões dos formulários de pedido (0.11.0), logo depois da nota da reprodução. */
  private forms = h('div', { class: 'cv-forms', hidden: true });
  private formsKey = '';

  constructor() {
    this.waitLink = link(tr('Abrir no Paperclip para responder'));
    this.waitLink.classList.add('cv-link--alert');

    this.errorText = h('p', { class: 'ui-alert__text' });
    this.errorWhen = h('span');
    this.errorLink = link(tr('Ver o agente no Paperclip'));
    const icon = h('span', { class: 'ui-alert__icon', attrs: { 'aria-hidden': 'true' } });
    icon.innerHTML = ICONS.warn;
    this.errorBox = h(
      'div',
      { class: 'ui-alert cv-error', role: 'alert', hidden: true },
      icon,
      h('div', {}, h('strong', { class: 'ui-alert__title', text: tr('A última rodada deu erro') }), this.errorText, h('p', { class: 'cv-error__meta' }, this.errorWhen, this.errorLink)),
    );

    const head = h(
      'tr',
      {},
      h('th'),
      h('th', { text: tr('Entrada nova'), title: tr('Texto que o modelo leu pela primeira vez') }),
      h('th', { text: tr('Relida'), title: tr('Texto relido do cache: é a maior parte e custa bem menos') }),
      h('th', { text: tr('Saída'), title: tr('Texto que o modelo escreveu') }),
    );
    const body = h('tbody');
    for (const key of ['today', 'week', 'all'] as const) {
      const row = h('tr', {}, h('th', { text: tr(PERIOD[key]), attrs: { scope: 'row' } }));
      for (const col of ['fresh', 'cached', 'out'] as const) {
        const td = h('td', { text: '—' });
        this.cells.set(`${key}:${col}`, td);
        row.append(td);
      }
      body.append(row);
    }
    this.note = h('p', { class: 'cv-tok__note' });
    this.tokensSec = h(
      'section',
      { class: 'ui-sec cv-tokens' },
      h('div', { class: 'ui-sec__head' }, h('h3', { class: 'ui-sec__title', text: 'Tokens' })),
      h('table', { class: 'cv-tok' }, h('thead', {}, head), body),
      this.note,
    );
  }

  /** Liga o painel à interface: o cartão de resposta precisa dela para avisar, redesenhar e abrir a página. */
  attach(ctx: UiContext): void {
    this.ctx = ctx;
    this.card = new ClipvilleAnswerCard(ctx);
    window.addEventListener('clipville:chat-question', (event) => {
      this.chatCardId = (event as CustomEvent<{ cardId: string }>).detail.cardId;
    });
  }

  /** O cartão de resposta está à mostra (o alerta amarelo some, como com o cartão do Habblaud). */
  get cardVisible(): boolean {
    return !!this.card?.visible;
  }

  /** Desenha o cartão de resposta do agente (ou o esconde, se ele não espera nada que se responda por aqui). */
  renderCard(a: AgentInfo | undefined): void {
    const question = a?.clipville?.chatQuestion;
    if (a?.clipville && question?.id === this.chatCardId) this.card?.render({ ...a, clipville: { ...a.clipville, card: question } });
    else {
      if (a) this.chatCardId = '';
      this.card?.render(a);
    }
  }

  /** Na reprodução da linha do tempo (o agente à vista é o do momento reproduzido). */
  private get replaying(): boolean {
    return !!this.ctx?.store.replaying;
  }

  /** Clique no botão do painel. */
  chat(a: AgentInfo | null, opener: HTMLElement): boolean {
    const cv = a?.clipville;
    if (!a || !cv || this.replaying) return false;
    openClipvilleChat(a.id, opener);
    return true;
  }

  /** O botão abre a janela, inclusive para ler o histórico com o agente pausado. */
  button(a: AgentInfo | null, live: boolean, btn: HTMLElement, label: HTMLElement, tag: HTMLElement): void {
    const cv = a?.clipville;
    const replay = this.replaying;
    if (!a || (!cv && !replay)) {
      this.formsKey = '';
      setHidden(this.forms, true);
      return;
    }
    if (!this.iconSet) {
      const icon = btn.querySelector('.ui-term-cta__icon');
      if (icon) icon.innerHTML = CHAT_ICON;
      this.iconSet = true;
    }
    if (!this.replayNote.isConnected) btn.after(this.replayNote);
    if (!this.otherNote.isConnected) this.replayNote.after(this.otherNote);
    if (!this.forms.isConnected) this.otherNote.after(this.forms);
    this.renderForms(a, live && !replay && !!cv);
    if (replay || !cv) {
      // Desligado como o Habblaud desliga o terminal: aria-disabled, e o clique mostra a frase embaixo do botão.
      setText(label, tr('Conversar'));
      setText(tag, '');
      tag.classList.remove('cv-unread');
      setHidden(tag, true);
      setAttr(btn, 'aria-label', tr('Conversar'));
      setAttr(btn, 'aria-disabled', 'true');
      btn.classList.add('is-disabled');
      btn.classList.remove('is-on');
      setTitle(btn, clipvilleState.replayBlock());
      return;
    }
    const enabled = live;
    const unread = cv.chat?.unread ?? 0;
    setText(label, tr('Conversar'));
    setText(tag, unread ? String(unread) : '');
    tag.classList.toggle('cv-unread', unread > 0);
    setHidden(tag, !unread);
    setAttr(btn, 'aria-label', unread ? tr('Conversar, {0} mensagens não lidas', [unread]) : tr('Conversar'));
    setAttr(btn, 'aria-disabled', enabled ? null : 'true');
    btn.classList.toggle('is-disabled', !enabled);
    btn.classList.remove('is-on');
    setTitle(
      btn,
      enabled
        ? tr('Conversar com {0}. Cada mensagem usa uma rodada. (T)', [a.name])
        : tr('Este agente não está mais no escritório.'),
    );
  }

  /**
   * Um botão por formulário do agente, no mesmo desenho do "Conversar" (linha inteira, ícone em pixels e o nome na
   * letra do Habblaud; ajuste de 08/12/2026). Redesenha só quando o agente, os formulários ou o estado mudam.
   * Pausado, fica apagado como o "Conversar" (aria-disabled, para a dica continuar aparecendo).
   */
  private renderForms(a: AgentInfo, live: boolean): void {
    const list = live ? clipvilleState.forms(a.id) : [];
    const paused = !!a.clipville?.paused;
    const key = list.length ? JSON.stringify([a.id, paused, list.map((f) => [f.id, f.label])]) : '';
    if (key === this.formsKey) return;
    this.formsKey = key;
    setHidden(this.forms, !list.length);
    this.forms.replaceChildren(...list.map((f) => {
      const icon = h('span', { class: 'ui-term-cta__icon', attrs: { 'aria-hidden': 'true' } });
      icon.innerHTML = FORM_ICON;
      const b = h('button', {
        class: 'ui-btn ui-term-cta cv-forms__btn', type: 'button',
        title: paused ? tr('Agente pausado. Tire a pausa no Paperclip e volte.') : tr('Abre o formulário "{0}". Ao enviar, vira uma tarefa para {1}.', [f.label, a.name]),
        attrs: { 'aria-haspopup': 'dialog' },
      }, icon, h('span', { class: 'ui-term-cta__label', text: f.label }));
      setAttr(b, 'aria-disabled', paused ? 'true' : null);
      b.classList.toggle('is-disabled', paused);
      b.addEventListener('click', () => {
        if (!paused) openClipvilleForm(a.id, f.id, b);
      });
      return b;
    }));
  }

  /** Texto do alerta amarelo: onde se responde (no Habblaud ele manda ir ao terminal). */
  alert(a: AgentInfo, text: HTMLElement): void {
    if (this.replaying) {
      setText(text, a.waitingFor ? tr('Neste momento ele esperava você {0}.', [a.waitingFor]) : tr('Neste momento ele esperava uma resposta sua.'));
      return;
    }
    const cv = a.clipville;
    if (!cv) return;
    setText(text, a.waitingFor ? tr('Ele espera você {0}. A resposta é dada no Paperclip.', [a.waitingFor]) : tr('Ele espera uma resposta sua, dada no Paperclip.'));
  }

  /** Chamado a cada desenho do painel, depois do que o Habblaud já desenhou. */
  render(a: AgentInfo, live: boolean, now: number, stats: StatList, hide: HTMLElement[], statusText: HTMLElement): void {
    const replay = this.replaying;
    // Na reprodução vale o agente do momento reproduzido, mesmo quando o painel ainda guarda o de agora.
    const cv = replay ? undefined : a.clipville;
    // Agente com erro: o estado escrito no painel é "Com erro" (para o Habblaud ele está só ocioso), com o ponto vermelho.
    const failed = !!cv?.error && live && a.status === 'idle';
    const paused = !!cv?.paused && live && a.status === 'idle';
    if (failed) setText(statusText, tr('Com erro'));
    else if (paused) setText(statusText, tr('Pausado'));
    statusText.previousElementSibling?.classList.toggle('is-cv-error', failed);
    statusText.previousElementSibling?.classList.toggle('is-cv-paused', paused);
    setHidden(this.errorBox, !cv?.error || !live);
    setHidden(this.tokensSec, !cv?.tokens);
    setLink(this.waitLink, a.status === 'waiting' ? cv?.waitUrl : undefined);
    setText(this.replayNote, replay ? tr('Reprodução: os pedidos e a conversa voltam quando você voltar ao vivo (L).') : '');
    setHidden(this.replayNote, !replay);
    const other = live ? cv?.waitingOther : undefined;
    setText(this.otherNote, other ? tr('Esperando {0}: {1}. O pedido é de {0}, e só {0} responde.', [other.who, other.reason]) : '');
    setHidden(this.otherNote, !other);
    // As linhas de estatística do Habblaud (ferramentas, tokens, custo...) falariam de um agente sem esses números.
    const statsSec = stats.el?.closest<HTMLElement>('.ui-sec');
    if (statsSec) setHidden(statsSec, replay);
    if (replay) {
      for (const el of hide) setHidden(el, true);
      return;
    }
    if (!cv) return;
    // Subagentes não existem no Paperclip do jeito do Claude Code: a seção some.
    for (const el of hide) setHidden(el, true);

    if (cv.error) {
      setText(this.errorText, cv.error.text);
      setText(this.errorWhen, `${relativeTime(cv.error.at, now)} · `);
      setLink(this.errorLink, cv.error.url);
    }

    if (cv.tokens) {
      for (const t of cv.tokens) {
        setText(this.cells.get(`${t.key}:fresh`)!, formatTokens(t.fresh));
        setText(this.cells.get(`${t.key}:cached`)!, formatTokens(t.cached));
        setText(this.cells.get(`${t.key}:out`)!, formatTokens(t.out));
      }
      const parts: string[] = [];
      if (cv.apiValueUSD !== undefined) {
        const usd = formatUSD(cv.apiValueUSD);
        parts.push(cv.apiValuePartial ? tr('As últimas 1000 rodadas custariam {0} pela tabela da API.', [usd]) : tr('Desde o início, as rodadas custariam {0} pela tabela da API.', [usd]));
      }
      if (cv.billedUSD !== undefined) {
        parts.push(cv.billedUSD > 0 ? tr('Cobrado de verdade: {0}, das rodadas pela chave de API. O resto saiu da assinatura.', [formatUSD(cv.billedUSD)]) : tr('Nada foi cobrado à parte: tudo saiu da assinatura.'));
      }
      setText(this.note, parts.join(' '));
      setHidden(this.note, parts.length === 0);
    }

    // Estatísticas: o que o Paperclip não informa some; "Início" e "Duração" passam a falar da última rodada
    // (no Habblaud eram da sessão aberta, e aqui mostravam a data em que o agente foi criado).
    for (const key of ['tools', 'tokensIn', 'tokensOut', 'cost', 'lines', 'subs', 'perm', 'session', 'branch', 'bg']) stats.show(key, false);
    const run = cv.lastRun;
    stats.label('start', tr('Última rodada'));
    stats.set('start', run ? `${formatDateTime(run.startedAt)}${run.failed ? ` ${tr('(deu erro)')}` : ''}` : tr('Ainda não rodou'));
    stats.label('duration', run?.running ? tr('Rodando há') : tr('Duração da última rodada'));
    stats.set('duration', !run ? null : run.running ? formatDuration(now - run.startedAt) : run.durationMs !== undefined ? formatDuration(run.durationMs) : null);
  }
}
