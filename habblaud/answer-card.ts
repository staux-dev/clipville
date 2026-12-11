// Clipville: o cartão de resposta no painel do agente, para responder pelo Clipville o que o agente pede. Três tipos:
// pergunta (opções, "Outro" e texto livre), confirmação (sim ou não) e pedido de aprovação (resumo, riscos e a página
// à vista). Entra logo depois do alerta amarelo, no lugar do cartão de permissão do Habblaud (ui/permission.ts), com
// os mesmos estilos (ui-perm). A resposta sai pela ponte (clipvilleDecide, em adapter.ts), com o login de quem usa.
//
// Travas: no pedido de aprovação com página, o "Aprovar" só acende depois que a página foi aberta ("Ver a página");
// "Pedir ajuste" pede uma nota; com o agente pausado, o cartão inteiro fica travado; uma resposta por cartão.
import type { AgentInfo } from '../../../shared/types';
import type { ClipvilleCard, ClipvilleQuestion } from '../../../shared/clipville-types';
import type { UiContext } from '../ui/context';
import { h, setAttr, setHidden, setText, setTitle } from '../ui/dom';
import { formatClock, relativeTime } from '../ui/format';
import { ICONS } from '../ui/icons';
import { PERMISSION_FOCUS_EVENT } from '../ui/permission';
import { clipvilleDecide, type ClipvilleAnswer, type ClipvilleDecision } from './adapter';
import { PageViewer } from './attachment-view';
import { markdown } from './md-lite';
import { tr } from '../../../shared/i18n';

const NOTE_MAX = 4_000;
const ANSWER_MAX = 20_000;
const SEEN_KEY = 'clipville:paginas-vistas';

/** Páginas de aprovação já abertas nesta aba ("aprovação:anexo"): o "Aprovar" delas fica aceso, mesmo depois de recarregar. */
const seen = new Set<string>(loadSeen());

function loadSeen(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-50) : [];
  } catch {
    return [];
  }
}

function markSeen(key: string): void {
  seen.add(key);
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-50)));
  } catch {
    // sem sessionStorage (modo privado): vale até recarregar
  }
}

/** A página de uma aprovação, com o anexo: se o agente mandar outra página na mesma aprovação, ela conta como não vista. */
const seenKey = (c: ClipvilleCard): string => `${c.id}:${c.attachment?.id ?? ''}`;

/** Só endereço do próprio site (começa com uma barra só). */
const ownPage = (url: string | undefined): url is string => !!url && url.startsWith('/') && !url.startsWith('//');

/** O formulário de baixo: pular (pergunta), dizer não (confirmação), pedir ajuste e recusar (aprovação). Em português; tr() no uso. */
type Mode = 'skip' | 'reject' | 'revise' | 'refuse';
type Phase = 'idle' | 'sending' | 'sent';

const FORM: Record<Mode, { label: string; placeholder: string; submit: string }> = {
  skip: { label: 'Pular a pergunta: o agente segue com a recomendação dele. O Clipville avisa ele por um comentário na tarefa.', placeholder: 'Motivo (opcional, vai para o agente)', submit: 'Pular' },
  reject: { label: 'O motivo é opcional e vai para o agente.', placeholder: 'Motivo (vai para o agente)', submit: 'Responder' },
  revise: { label: 'O que ajustar? A nota vai para o agente como comentário na tarefa, e ele refaz e pede de novo.', placeholder: 'Ex.: troque o prazo para 3 semanas', submit: 'Pedir ajuste' },
  refuse: { label: 'Recusar o pedido. O agente fica sabendo por um comentário na tarefa, com o motivo, se você escrever um.', placeholder: 'Motivo (opcional, vai para o agente)', submit: 'Recusar' },
};

/** Uma pergunta montada no cartão. */
interface QRefs {
  q: ClipvilleQuestion;
  el: HTMLElement;
  options: HTMLInputElement[];
  /** A caixa do "Outro" (ausente na pergunta só de texto e na que não aceita "Outro"). */
  other: HTMLInputElement | null;
  /** O campo de texto: o do "Outro" ou a resposta da pergunta só de texto. */
  text: HTMLInputElement | HTMLTextAreaElement | null;
}

export class ClipvilleAnswerCard {
  readonly el: HTMLElement;
  private card: ClipvilleCard | null = null;
  private phase: Phase = 'idle';
  private mode: Mode = 'skip';
  private formOpen = false;
  private pendingFocus: string | null = null;
  private qrefs: QRefs[] = [];
  private viewer: PageViewer | null = null;

  private icon: HTMLElement;
  private title: HTMLElement;
  private what: HTMLElement;
  private timer: HTMLElement;
  private body: HTMLElement;
  private askForm: HTMLFormElement;
  private pageRow: HTMLElement;
  private pageBtn: HTMLButtonElement;
  private pageSeen: HTMLElement;
  private note: HTMLElement;
  private queue: HTMLElement;
  private primaryBtn: HTMLButtonElement;
  private secondBtn: HTMLButtonElement;
  private denyBtn: HTMLButtonElement;
  private form: HTMLFormElement;
  private formLabel: HTMLElement;
  private reason: HTMLTextAreaElement;
  private formSubmit: HTMLButtonElement;
  private link: HTMLAnchorElement;
  private status: HTMLElement;

  constructor(private ctx: UiContext) {
    this.icon = h('span', { class: 'ui-perm__icon', attrs: { 'aria-hidden': 'true' } });
    this.title = h('strong', { class: 'ui-perm__title' });
    this.what = h('p', { class: 'ui-perm__what' });
    this.timer = h('span', { class: 'ui-perm__timer' });
    this.body = h('div', { class: 'cv-card__body' });

    this.askForm = h('form', { class: 'ui-perm-ask', attrs: { 'aria-label': tr('Perguntas do agente') } });
    this.askForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.sendAnswer();
    });
    this.askForm.addEventListener('change', () => this.sync());
    this.askForm.addEventListener('input', () => this.sync());

    this.pageBtn = h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Ver a página'), on: { click: () => this.openPage() } });
    this.pageSeen = h('span', { class: 'cv-card__seen', text: `✓ ${tr('vista')}`, hidden: true });
    this.pageRow = h('p', { class: 'cv-card__page', hidden: true }, h('span', { text: tr('Página do pedido:') }), this.pageBtn, this.pageSeen);

    this.note = h('p', { class: 'ui-perm__note', hidden: true });
    this.queue = h('p', { class: 'ui-perm__queue', hidden: true });

    this.primaryBtn = h('button', { class: 'ui-btn ui-perm__btn ui-perm__btn--allow', type: 'button', on: { click: () => this.primary() } });
    this.secondBtn = h('button', {
      class: 'ui-btn ui-perm__btn',
      type: 'button',
      attrs: { 'aria-expanded': 'false' },
      on: { click: () => this.toggleForm(this.card?.kind === 'approval' ? 'revise' : 'skip') },
    });
    this.denyBtn = h('button', {
      class: 'ui-btn ui-perm__btn ui-perm__btn--deny',
      type: 'button',
      attrs: { 'aria-expanded': 'false' },
      on: { click: () => this.toggleForm(this.card?.kind === 'approval' ? 'refuse' : 'reject') },
    });

    this.formLabel = h('p', { class: 'cv-card__formlabel' });
    this.reason = h('textarea', { class: 'ui-perm__reason', attrs: { rows: 3, maxlength: NOTE_MAX } });
    this.reason.addEventListener('input', () => this.sync());
    this.formSubmit = h('button', { class: 'ui-btn ui-perm__btn', type: 'submit' });
    this.form = h(
      'form',
      { class: 'ui-perm__deny', hidden: true },
      this.formLabel,
      this.reason,
      h('div', { class: 'ui-perm__actions' }, this.formSubmit, h('button', { class: 'ui-btn ui-perm__btn', type: 'button', text: tr('Cancelar'), on: { click: () => this.toggleForm(this.mode, false) } })),
    );
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitForm();
    });
    // Esc dentro do formulário fecha só o formulário (não o painel).
    this.form.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.toggleForm(this.mode, false);
    });

    // 0.12.0: numa aba nova (09/12/2026): na mesma aba, o link tirava a pessoa do Clipville.
    this.link = h('a', { class: 'cv-link cv-card__link', attrs: { href: '/', target: '_blank', rel: 'noopener noreferrer' } });
    this.status = h('p', { class: 'ui-perm__status', role: 'status', attrs: { 'aria-live': 'polite' } });

    this.el = h(
      'section',
      { class: 'ui-perm cv-card', hidden: true, tabIndex: -1 },
      h('div', { class: 'ui-perm__head' }, this.icon, h('div', { class: 'ui-perm__head-text' }, this.title, this.what), this.timer),
      this.body,
      this.askForm,
      this.pageRow,
      this.note,
      this.queue,
      h('div', { class: 'ui-perm__actions' }, this.primaryBtn, this.secondBtn, this.denyBtn),
      this.form,
      this.status,
      this.link,
    );
    // Tecla P, contador "precisa de você" e botão Responder dos avisos: o cartão aparece e recebe o foco.
    ctx.root.addEventListener(PERMISSION_FOCUS_EVENT, (e) => {
      this.pendingFocus = (e as CustomEvent<string>).detail;
      ctx.invalidate();
    });
  }

  /** O cartão está à mostra (o agente espera um pedido que se responde por aqui). */
  get visible(): boolean {
    return !this.el.hidden;
  }

  render(agent: AgentInfo | undefined): void {
    const card = agent?.clipville?.card;
    if (!agent || !card) {
      setHidden(this.el, true);
      if (this.card) this.reset(null);
      return;
    }
    if (!this.card || card.id !== this.card.id || card.kind !== this.card.kind || card.agentId !== this.card.agentId) this.reset(card);
    // A cópia mais nova: a trava de pausa e a fila mudam sem o cartão mudar.
    this.card = card;
    setHidden(this.el, false);
    const now = this.ctx.now();
    setText(this.timer, relativeTime(card.createdAt, now));
    setTitle(this.timer, tr('Pedido feito às {0}', [formatClock(card.createdAt)]));
    setText(this.what, card.issueRef ? `${card.issueRef} · ${card.title}` : card.title);
    setTitle(this.what, card.title);
    setText(this.queue, card.more ? (card.more === 1 ? tr('+1 pedido deste agente na fila, depois deste') : tr('+{0} pedidos deste agente na fila, depois deste', [card.more])) : '');
    setHidden(this.queue, !card.more);
    this.sync();
    if (this.pendingFocus === agent.id) {
      this.pendingFocus = null;
      requestAnimationFrame(() => {
        this.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        this.el.focus({ preventScroll: true });
      });
    }
  }

  /** Monta o cartão de novo (só quando o pedido muda: o que a pessoa marcou e escreveu sobrevive às leituras). */
  private reset(card: ClipvilleCard | null): void {
    this.card = card;
    this.phase = 'idle';
    this.formOpen = false;
    this.reason.value = '';
    setText(this.status, '');
    this.status.classList.remove('is-error');
    this.qrefs = [];
    this.askForm.replaceChildren();
    this.body.replaceChildren();
    if (!card) return;
    const kind = card.kind;
    this.el.dataset.kind = kind;
    this.icon.innerHTML = kind === 'question' ? ICONS.help : kind === 'confirm' ? ICONS.hand : ICONS.check;
    const many = (card.questions?.length ?? 0) > 1;
    const heading = kind === 'question' ? (many ? tr('Perguntas para você') : tr('Pergunta para você')) : kind === 'confirm' ? tr('Pede uma confirmação') : card.publishes ? tr('Pede para publicar') : tr('Pede a sua aprovação');
    setText(this.title, heading);
    setAttr(this.el, 'aria-label', heading);

    if (kind === 'question') {
      this.qrefs = (card.questions ?? []).map((q, n) => this.question(card.id, q, n));
      this.askForm.replaceChildren(...this.qrefs.map((r) => r.el));
    } else if (kind === 'confirm') {
      this.body.append(markdown(card.prompt ?? ''));
      if (card.details) this.body.append(h('details', { class: 'cv-card__details' }, h('summary', { text: tr('Detalhes') }), markdown(card.details)));
    } else {
      if (card.summary) this.body.append(markdown(card.summary));
      if (card.risks?.length) this.body.append(h('p', { class: 'cv-card__label', text: tr('Riscos') }), h('ul', { class: 'cv-card__risks' }, ...card.risks.map((r) => h('li', { text: r }))));
      if (card.recommendation) this.body.append(h('p', { class: 'cv-card__label', text: tr('Recomendação do agente') }), h('p', { class: 'cv-card__text', text: card.recommendation }));
      if (card.publishes?.where) this.body.append(h('p', { class: 'cv-card__label', text: tr('Onde a página vai ficar') }), h('p', { class: 'cv-card__text', text: card.publishes.where }));
    }
    setHidden(this.askForm, kind !== 'question');
    setHidden(this.body, kind === 'question');

    setText(this.primaryBtn, `✓ ${kind === 'question' ? tr('Responder') : kind === 'confirm' ? card.acceptLabel ?? tr('Sim') : card.publishes ? tr('Aprovar e publicar') : tr('Aprovar')}`);
    setText(this.secondBtn, kind === 'approval' ? tr('Pedir ajuste…') : tr('Pular…'));
    setTitle(this.secondBtn, kind === 'approval' ? tr('Devolver ao agente para refazer, com uma nota sua') : tr('Não responder agora: o agente segue com a recomendação dele'));
    setText(this.denyBtn, kind === 'approval' ? `✕ ${tr('Recusar…')}` : `✕ ${card.rejectLabel ?? tr('Não')}…`);
    setTitle(this.denyBtn, kind === 'approval' ? tr('Recusar o pedido (o agente fica sabendo)') : tr('Responder que não, com um motivo se quiser'));
    setHidden(this.secondBtn, kind === 'confirm');
    setHidden(this.denyBtn, kind === 'question');

    const url = ownPage(card.url) ? card.url : '';
    setAttr(this.link, 'href', url || '/');
    setHidden(this.link, !url);
    setText(this.link, kind === 'approval' ? tr('Abrir o pedido no Paperclip') : card.issueRef ? tr('Abrir a {0} no Paperclip', [card.issueRef]) : tr('Abrir a tarefa no Paperclip'));
  }

  /** Uma pergunta: rádios (escolha única) ou caixas (várias), cada opção com a descrição, e o "Outro" com texto. */
  private question(cardId: string, q: ClipvilleQuestion, n: number): QRefs {
    const name = `cv-ask-${cardId}-${n}`;
    const legend = h('legend', { class: 'ui-perm-ask__legend' }, h('span', { class: 'ui-ask__question', text: q.prompt }), q.required ? null : h('span', { class: 'cv-card__optional', text: tr('(opcional)') }));
    if (q.text) {
      const text = h('textarea', { class: 'ui-perm-ask__text cv-card__answer', attrs: { rows: 3, maxlength: ANSWER_MAX, placeholder: tr('Escreva a sua resposta'), 'aria-label': tr('Resposta para: {0}', [q.prompt]) } });
      return { q, el: h('fieldset', { class: 'ui-perm-ask__q' }, legend, text), options: [], other: null, text };
    }
    const input = (value: string): HTMLInputElement => h('input', { class: 'ui-perm-ask__input', type: q.multi ? 'checkbox' : 'radio', attrs: { name, value } });
    const optText = (label: string, description?: string): HTMLElement =>
      h('span', { class: 'ui-perm-ask__opt-text' }, h('strong', { text: label }), description ? h('span', { class: 'ui-ask__desc', text: description }) : null);
    const options = q.options.map((o) => ({ box: input(o.id), o }));
    const other = q.other ? input('cv:outro') : null;
    const text = other ? h('input', { class: 'ui-perm-ask__text', type: 'text', attrs: { maxlength: ANSWER_MAX, placeholder: tr('Escreva a sua resposta'), autocomplete: 'off', 'aria-label': tr('Outra resposta para: {0}', [q.prompt]) } }) : null;
    if (other && text) {
      // Escrever no campo marca o "Outro"; Enter manda as respostas; Esc sai do campo (sem fechar o painel).
      text.addEventListener('input', () => {
        if (text.value.trim() && !other.checked) other.checked = true;
      });
      text.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.sendAnswer();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          text.blur();
        }
      });
    }
    const el = h(
      'fieldset',
      { class: 'ui-perm-ask__q' },
      legend,
      h('p', { class: 'ui-ask__hint', text: q.multi ? tr('Pode escolher mais de uma') : tr('Escolha uma') }),
      ...options.map(({ box, o }) => h('label', { class: 'ui-perm-ask__opt' }, box, optText(o.label, o.description))),
      other && text ? h('div', { class: 'ui-perm-ask__other' }, h('label', { class: 'ui-perm-ask__opt' }, other, optText(tr('Outro'))), text) : null,
    );
    return { q, el, options: options.map((x) => x.box), other, text };
  }

  /** As respostas marcadas, no formato do Paperclip; null enquanto falta uma obrigatória (ou se nenhuma foi respondida). */
  private answers(): ClipvilleAnswer[] | null {
    const out: ClipvilleAnswer[] = [];
    for (const r of this.qrefs) {
      const typed = (r.text?.value ?? '').trim().slice(0, ANSWER_MAX);
      const otherText = r.q.text || r.other?.checked ? typed : '';
      // Escolha única com o "Outro" marcado: vale o texto, sem opção (é assim que o Paperclip guarda o "Outro").
      const optionIds = !r.q.multi && r.other?.checked ? [] : r.options.filter((i) => i.checked).map((i) => i.value);
      if (!optionIds.length && !otherText) {
        if (r.q.required) return null;
        continue;
      }
      out.push({ questionId: r.q.id, optionIds, ...(otherText ? { otherText } : {}) });
    }
    return out.length ? out : null;
  }

  private busy(): boolean {
    return this.phase !== 'idle';
  }

  private canApprove(): boolean {
    const c = this.card;
    if (!c || c.kind !== 'approval' || c.blocked) return false;
    return !c.attachment || seen.has(seenKey(c));
  }

  /** O botão verde: Responder, Sim ou Aprovar. */
  private primary(): void {
    const c = this.card;
    if (!c || this.busy() || c.blocked) return;
    if (c.kind === 'question') this.sendAnswer();
    else if (c.kind === 'confirm') void this.send({ kind: 'accept' });
    else if (this.canApprove()) void this.send({ kind: 'approve' });
  }

  private sendAnswer(): void {
    const answers = this.answers();
    if (answers && this.card?.kind === 'question' && !this.busy() && !this.card.blocked) void this.send({ kind: 'answer', answers });
  }

  private needsNote(): boolean {
    return this.mode === 'revise' || (this.mode === 'reject' && !!this.card?.reasonRequired);
  }

  private toggleForm(mode: Mode, open = !(this.formOpen && this.mode === mode)): void {
    const c = this.card;
    if (!c || this.busy() || c.blocked) return;
    this.mode = mode;
    this.formOpen = open;
    if (open) {
      const f = FORM[mode];
      const required = this.needsNote();
      const no = c.rejectLabel ?? tr('Não');
      const label = mode === 'reject' ? `${tr('Responder "{0}".', [no])} ${c.reasonLabel ?? (required ? tr('Escreva o motivo: ele vai para o agente.') : tr(f.label))}` : tr(f.label);
      setText(this.formLabel, label);
      setAttr(this.reason, 'placeholder', mode === 'reject' && c.reasonPlaceholder ? c.reasonPlaceholder : tr(f.placeholder));
      setAttr(this.reason, 'aria-label', label);
      setHidden(this.reason, mode === 'reject' && !c.allowReason);
      setText(this.formSubmit, mode === 'reject' ? tr('Responder "{0}"', [no]) : tr(f.submit));
      this.formSubmit.className = `ui-btn ui-perm__btn${mode === 'refuse' || mode === 'reject' ? ' ui-perm__btn--deny' : ''}`;
      requestAnimationFrame(() => (this.reason.hidden ? this.formSubmit : this.reason).focus());
    } else {
      (mode === 'skip' || mode === 'revise' ? this.secondBtn : this.denyBtn).focus();
    }
    this.sync();
  }

  private submitForm(): void {
    const c = this.card;
    if (!c || this.busy() || c.blocked || !this.formOpen) return;
    const note = this.reason.hidden ? '' : this.reason.value.trim().slice(0, NOTE_MAX);
    if (this.needsNote() && !note) return void this.reason.focus();
    const d: ClipvilleDecision =
      this.mode === 'skip' ? { kind: 'skip', note } : this.mode === 'reject' ? { kind: 'reject', note } : this.mode === 'revise' ? { kind: 'revise', note } : { kind: 'refuse', note };
    void this.send(d);
  }

  private async send(d: ClipvilleDecision): Promise<void> {
    const c = this.card;
    if (!c || this.busy()) return;
    this.phase = 'sending';
    this.status.classList.remove('is-error');
    setText(this.status, tr('Enviando a resposta…'));
    this.sync();
    const r = await clipvilleDecide(c, d);
    // Enquanto a resposta ia, o cartão mudou (outro agente, outro pedido): o resultado não é deste.
    if (this.card?.id !== c.id) return;
    // "Já respondido" também trava: clicar de novo daria o mesmo erro, e o cartão some na próxima leitura.
    this.phase = r.ok || r.final ? 'sent' : 'idle';
    if (r.ok || r.final) this.formOpen = false;
    this.status.classList.toggle('is-error', !r.ok);
    setText(this.status, r.text);
    this.ctx.announce(r.text);
    this.sync();
    this.ctx.invalidate();
  }

  private openPage(): void {
    const c = this.card;
    if (!c?.attachment) return;
    this.viewer ??= new PageViewer(this.ctx.root);
    const key = seenKey(c);
    void this.viewer.open(c.attachment.id, c.title, () => {
      markSeen(key);
      this.sync();
      this.ctx.invalidate();
    });
  }

  /** Liga e desliga botões e campos, e escreve o aviso do cartão (trava, página por ver). */
  private sync(): void {
    const c = this.card;
    if (!c) return;
    const blocked = !!c.blocked;
    const off = this.busy() || blocked;
    for (const el of this.askForm.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) el.disabled = off;

    const page = c.kind === 'approval' && !!c.attachment;
    const wasSeen = page && seen.has(seenKey(c));
    setHidden(this.pageRow, !page);
    setHidden(this.pageSeen, !wasSeen);
    setText(this.pageBtn, wasSeen ? tr('Ver de novo') : tr('Ver a página'));

    let primaryOff = off;
    let hint = '';
    if (c.kind === 'question') {
      const ready = !!this.answers();
      primaryOff = primaryOff || !ready;
      hint = ready ? tr('Mandar as respostas ao agente') : tr('Responda as perguntas obrigatórias (no "Outro", escreva a resposta)');
    } else if (c.kind === 'approval') {
      primaryOff = primaryOff || !this.canApprove();
      hint = page && !wasSeen ? tr('Abra a página antes: o "Aprovar" acende depois que você a vê') : c.publishes ? tr('Aprovar: a página vai para o ar') : tr('Aprovar o pedido');
    } else {
      hint = tr('Responder que sim');
    }
    this.primaryBtn.disabled = primaryOff;
    setTitle(this.primaryBtn, hint);
    this.secondBtn.disabled = off;
    this.denyBtn.disabled = off;

    const formSecond = this.formOpen && (this.mode === 'skip' || this.mode === 'revise');
    const formDeny = this.formOpen && (this.mode === 'reject' || this.mode === 'refuse');
    setAttr(this.secondBtn, 'aria-expanded', String(formSecond));
    setAttr(this.denyBtn, 'aria-expanded', String(formDeny));
    this.secondBtn.classList.toggle('is-on', formSecond);
    this.denyBtn.classList.toggle('is-on', formDeny);
    setHidden(this.form, !this.formOpen);
    this.reason.disabled = off;
    this.formSubmit.disabled = off || (this.needsNote() && !this.reason.value.trim());

    const note = blocked
      ? c.blocked!
      : page && !wasSeen
        ? tr('O "Aprovar" acende depois que você abre a página e vê o que está aprovando.')
        : c.kind === 'approval' && !c.attachment
          ? tr('Este pedido não tem página para ver: confira o resumo antes de aprovar.')
          : '';
    setText(this.note, note);
    setHidden(this.note, !note);
    this.note.classList.toggle('cv-card__block', blocked);
  }
}
