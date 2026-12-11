// Clipville: a janela de um formulário de pedido (desde a 0.11.0). Licença MIT (NOTICE.md).
//
// O formulário abre pelo botão com o nome dele no painel do agente que recebe o pedido (agent-extra.ts). Os campos vêm
// da configuração do escritório (chave `forms`, conferida em form-format.js). Ao enviar:
// 1. confere os campos (form-format.js) e aponta cada um que está errado;
// 2. se o formulário libera sites (`sites`), põe os sites dos campos de endereço na lista de rede do agente que vai
//    abri-los, com o login de quem envia (clipvilleFormSites); se não der, a tarefa nasce mesmo assim, com um aviso;
// 3. cria a tarefa para o agente, com o texto do pedido e o bloco JSON (buildRequest), pelo mesmo caminho do botão
//    "Tarefa nova" (clipvilleOrder: a mesma chave de envio, os mesmos arquivos);
// 4. fecha e abre a janela de conversa na tarefa criada.
// O rascunho fica na memória da página, por agente e formulário, até ser enviado ou limpo: fechar a janela não apaga.
import type { UiContext } from '../ui/context';
import { h, iconButton, setHidden, setText } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { intlLocale, tr } from '../../../shared/i18n';
import { clipvilleFormSites, clipvilleOrder, clipvilleState, type SitesResult } from './adapter';
import { CHAT_TEXT_MAX, FILE_ACCEPT, FILE_BYTES_MAX, FILES_MAX, fileType, sizeLabel, type OutgoingFile } from './chat-model';
import { buildRequest, checkAnswers, defaultAnswers, emptyRow, fieldShown, type FormAnswers, type FormField, type OfficeForm } from './form-format.js';

export function openClipvilleForm(agentId: string, formId: string, opener?: HTMLElement | null): void {
  window.dispatchEvent(new CustomEvent('clipville:open-form', { detail: { agentId, formId, opener } }));
}

interface FormDraft {
  answers: FormAnswers;
  files: OutgoingFile[];
  /** A chave da tarefa no Paperclip: a mesma em toda tentativa, para uma falha no meio não criar duas tarefas. */
  id: string;
  busy: boolean;
  /** A frase de cada campo errado, pela chave do campo ("valor", "opcoes.1.preco"). */
  errors: Record<string, string>;
  message: string;
  messageKind: '' | 'error' | 'progress';
}

type Row = Record<string, string>;

export class ClipvilleRequestForm {
  readonly el: HTMLDialogElement;
  private agentId = '';
  private form: OfficeForm | null = null;
  private opener: HTMLElement | null = null;
  private drafts = new Map<string, FormDraft>();
  private title = h('h2', { attrs: { id: 'cv-form-title' } });
  private sub = h('p', { class: 'cv-form__sub' });
  private body = h('div', { class: 'cv-form__body' });
  private files = h('ul', { class: 'cv-chat__files cv-form__files', attrs: { 'aria-label': tr('Arquivos que vão junto') } });
  private attach: HTMLButtonElement;
  private fileInput = h('input', { type: 'file', hidden: true, attrs: { multiple: true, accept: FILE_ACCEPT, tabindex: -1, 'aria-hidden': 'true' } });
  private filesRow = h('div', { class: 'cv-form__filesrow' });
  private msg = h('p', { class: 'cv-form__msg', role: 'status', hidden: true });
  private clearBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Limpar o formulário') });
  private cancelBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Fechar') });
  private sendBtn = h('button', { class: 'ui-btn cv-form__send', type: 'button', text: tr('Enviar pedido') });
  private confirmingClear = false;
  /** Cada campo e seção com o bloco dele, para mostrar e esconder sem redesenhar a janela. */
  private blocks: Array<{ field: FormField; el: HTMLElement }> = [];
  /** Os três pontinhos enquanto envia (a tela que espera precisa de movimento, não só de texto parado). */
  private dots = h('span', { class: 'cv-dots', hidden: true, attrs: { 'aria-hidden': 'true' } }, h('i'), h('i'), h('i'));
  private msgText = h('span');

  constructor(private ctx: UiContext) {
    const close = iconButton(ICONS.close, tr('Fechar (Esc)'), () => this.close(), 'ui-icon-btn--sm');
    this.attach = h('button', {
      class: 'ui-btn cv-chat__button cv-chat__attach', type: 'button',
      title: tr('Até {0} arquivos de até 10 MB cada.', [FILES_MAX]),
      on: { click: () => this.fileInput.click() },
    });
    const clip = h('span', { class: 'cv-chat__clip', attrs: { 'aria-hidden': 'true' } });
    clip.innerHTML = ICONS.attach;
    this.attach.append(clip, tr('Anexar arquivos'));
    this.filesRow.append(this.attach, this.files);
    this.msg.append(this.dots, this.msgText);
    this.fileInput.addEventListener('change', () => {
      this.addFiles(Array.from(this.fileInput.files ?? []));
      this.fileInput.value = '';
    });
    this.clearBtn.addEventListener('click', () => this.clear());
    this.cancelBtn.addEventListener('click', () => this.close());
    this.sendBtn.addEventListener('click', () => void this.submit());
    this.el = h(
      'dialog',
      { class: 'ui-dialog cv-form', attrs: { 'aria-labelledby': 'cv-form-title' } },
      h('div', { class: 'ui-dialog__head' }, h('div', {}, this.title, this.sub), close),
      this.body,
      h('div', { class: 'cv-form__foot' }, this.filesRow, this.msg, h('div', { class: 'cv-form__actions' }, this.clearBtn, h('span', { class: 'cv-form__gap' }), this.cancelBtn, this.sendBtn)),
      this.fileInput,
    ) as HTMLDialogElement;
    ctx.root.append(this.el);
    this.el.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
    // As teclas do escritório (T, N, P, /) não valem com a janela aberta.
    this.el.addEventListener('keydown', (e) => e.stopPropagation());
    this.el.addEventListener('keyup', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return this.el.open;
  }

  /** Há formulário começado ou enviando (recarregar a página agora perderia o que foi escrito). */
  hasDraft(): boolean {
    for (const [key, d] of this.drafts) {
      if (d.busy || d.files.length) return true;
      const form = this.formOf(key);
      if (form && JSON.stringify(d.answers) !== JSON.stringify(defaultAnswers(form))) return true;
    }
    return false;
  }

  private formOf(key: string): OfficeForm | null {
    const [agentId, formId] = key.split('\n');
    return clipvilleState.forms(agentId).find((f) => f.id === formId) ?? null;
  }

  private get key(): string {
    return `${this.agentId}\n${this.form?.id ?? ''}`;
  }

  private draft(): FormDraft {
    let d = this.drafts.get(this.key);
    if (!d) {
      d = { answers: defaultAnswers(this.form!), files: [], id: crypto.randomUUID(), busy: false, errors: {}, message: '', messageKind: '' };
      this.drafts.set(this.key, d);
    }
    return d;
  }

  open(agentId: string, formId: string, opener?: HTMLElement | null): void {
    const form = clipvilleState.forms(agentId).find((f) => f.id === formId);
    const agent = this.ctx.agent(agentId);
    if (!form || !agent?.clipville) return;
    this.agentId = agentId;
    this.form = form;
    this.opener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    this.confirmingClear = false;
    setText(this.title, form.label);
    setText(this.sub, tr('Vira uma tarefa para {0}.', [agent.name]));
    this.build();
    this.renderFoot();
    if (!this.el.open) this.el.showModal();
    this.body.scrollTop = 0;
    this.body.querySelector<HTMLElement>('input, textarea, select')?.focus();
  }

  close(): void {
    if (this.el.open) this.el.close();
    this.agentId = '';
    if (this.opener?.isConnected) this.opener.focus();
  }

  // ---------------------------------------------------------------- os campos

  private build(): void {
    const form = this.form!;
    const d = this.draft();
    this.blocks = [];
    // Campos novos: o rodapé volta a travar ou destravar todos (ver renderFoot).
    this.body.classList.remove('is-busy');
    const parts: HTMLElement[] = [];
    if (form.intro) parts.push(h('p', { class: 'cv-form__intro', text: form.intro }));
    for (const f of form.fields) {
      const el = f.type === 'section' ? h('h3', { class: 'cv-form__section', text: f.label }) : this.field(f, d);
      el.hidden = !fieldShown(f, d.answers, form);
      this.blocks.push({ field: f, el });
      parts.push(el);
    }
    this.body.replaceChildren(...parts);
    this.attach.hidden = form.files === false;
    this.renderFiles();
  }

  /** Um campo: o nome, a dica, o controle e a linha do erro. */
  private field(f: FormField, d: FormDraft): HTMLElement {
    const id = `cv-form-${f.id}`;
    const wrap = h('div', { class: `cv-form__field cv-form__field--${f.type}`, attrs: { 'data-field': f.id } });
    const label = f.type === 'multi' || f.type === 'urls' || f.type === 'list'
      ? h('span', { class: 'cv-form__label', attrs: { id: `${id}-label` } }, f.label, f.required ? h('span', { class: 'cv-form__req', text: ' *', attrs: { 'aria-hidden': 'true' } }) : null)
      : h('label', { class: 'cv-form__label', attrs: { for: id } }, f.label, f.required ? h('span', { class: 'cv-form__req', text: ' *', attrs: { 'aria-hidden': 'true' } }) : null);
    wrap.append(label);
    if (f.hint) wrap.append(h('p', { class: 'cv-form__hint', text: f.hint, attrs: { id: `${id}-hint` } }));
    wrap.append(this.control(f, d, id));
    wrap.append(h('p', { class: 'cv-form__error', hidden: true, attrs: { 'data-error': f.id } }));
    return wrap;
  }

  private control(f: FormField, d: FormDraft, id: string): HTMLElement {
    const a = d.answers;
    const describedBy = f.hint ? `${id}-hint` : undefined;
    switch (f.type) {
      case 'textarea':
        return this.textInput(f, id, String(a[f.id] ?? ''), (v) => this.set(f.id, v), describedBy, true);
      case 'select':
        return this.select(f, id, String(a[f.id] ?? ''), (v) => this.set(f.id, v), describedBy);
      case 'multi': {
        const box = h('div', { class: 'cv-form__checks', role: 'group', attrs: { 'aria-labelledby': `${id}-label` } });
        const chosen = new Set(Array.isArray(a[f.id]) ? (a[f.id] as string[]) : []);
        for (const o of f.options ?? []) {
          const input = h('input', { type: 'checkbox', attrs: { value: o.value } });
          input.checked = chosen.has(o.value);
          input.addEventListener('change', () => {
            const now = Array.from(box.querySelectorAll<HTMLInputElement>('input:checked')).map((x) => x.value);
            this.set(f.id, now);
          });
          box.append(h('label', { class: 'cv-form__check' }, input, h('span', { text: o.label })));
        }
        return box;
      }
      case 'urls': {
        const box = h('div', { class: 'cv-form__urls', role: 'group', attrs: { 'aria-labelledby': `${id}-label` } });
        const draw = (): void => {
          const list = Array.isArray(a[f.id]) && (a[f.id] as string[]).length ? (a[f.id] as string[]) : [''];
          a[f.id] = list;
          const rows = list.map((v, i) => {
            const input = this.textInput({ ...f, type: 'url' }, i === 0 ? id : `${id}-${i}`, v, (nv) => {
              list[i] = nv;
              this.set(f.id, list);
            }, describedBy, false);
            input.setAttribute('aria-label', `${f.label} ${i + 1}`);
            const row = h('div', { class: 'cv-form__urlrow' }, input);
            if (list.length > 1) {
              row.append(h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Remover'), on: { click: () => { list.splice(i, 1); this.set(f.id, list); draw(); } } }));
            }
            return row;
          });
          const more = h('button', { class: 'ui-btn ui-btn--sm cv-form__more', type: 'button', text: tr('Mais um endereço'), on: { click: () => { list.push(''); draw(); (box.querySelectorAll('input')[list.length - 1] as HTMLInputElement | undefined)?.focus(); } } });
          more.hidden = list.length >= (f.max ?? 3);
          box.replaceChildren(...rows, more);
        };
        draw();
        return box;
      }
      case 'list': {
        const box = h('div', { class: 'cv-form__list', role: 'group', attrs: { 'aria-labelledby': `${id}-label` } });
        const draw = (): void => {
          const rows = (Array.isArray(a[f.id]) ? (a[f.id] as Row[]) : []);
          a[f.id] = rows;
          const els = rows.map((row, i) => {
            const cells = (f.fields ?? []).map((s) => {
              const cid = `${id}-${i}-${s.id}`;
              const control = s.type === 'select'
                ? this.select(s, cid, row[s.id] ?? '', (v) => { row[s.id] = v; this.set(f.id, rows); })
                : this.textInput(s, cid, row[s.id] ?? '', (v) => { row[s.id] = v; this.set(f.id, rows); }, undefined, s.type === 'textarea');
              return h('div', { class: `cv-form__cell cv-form__cell--${s.type}` },
                h('label', { class: 'cv-form__celllabel', attrs: { for: cid } }, s.label, s.required ? h('span', { class: 'cv-form__req', text: ' *', attrs: { 'aria-hidden': 'true' } }) : null),
                control,
                h('p', { class: 'cv-form__error', hidden: true, attrs: { 'data-error': `${f.id}.${i}.${s.id}` } }));
            });
            const rm = h('button', { class: 'ui-btn ui-btn--sm cv-form__rm', type: 'button', text: tr('Remover'), title: tr('Remover esta linha'), on: { click: () => { rows.splice(i, 1); this.set(f.id, rows); draw(); } } });
            rm.hidden = rows.length <= (f.min ?? 0);
            return h('div', { class: 'cv-form__row' }, h('span', { class: 'cv-form__rownum', text: String(i + 1) }), ...cells, rm);
          });
          const add = h('button', { class: 'ui-btn ui-btn--sm cv-form__more', type: 'button', text: tr('Adicionar linha'), on: { click: () => { rows.push(emptyRow(f)); this.set(f.id, rows); draw(); } } });
          add.hidden = rows.length >= (f.max ?? 5);
          box.replaceChildren(...els, add);
          this.paintErrors();
        };
        draw();
        return box;
      }
      default:
        return this.textInput(f, id, String(a[f.id] ?? ''), (v) => this.set(f.id, v), describedBy, false);
    }
  }

  private textInput(f: FormField, id: string, value: string, change: (v: string) => void, describedBy: string | undefined, multi: boolean): HTMLInputElement | HTMLTextAreaElement {
    const el = multi
      ? h('textarea', { class: 'cv-form__input cv-form__textarea', attrs: { id, rows: (f.max ?? 10_000) > 2000 ? 6 : 3, maxlength: f.max ?? 10_000 } })
      : h('input', { class: 'cv-form__input', type: f.type === 'date' ? 'date' : 'text', attrs: { id } });
    if (!multi) {
      const input = el as HTMLInputElement;
      if (f.type === 'text') input.maxLength = f.max ?? 300;
      if (f.type === 'number') input.inputMode = 'numeric';
      if (f.type === 'money') {
        input.inputMode = 'decimal';
        input.placeholder = '0,00';
      }
      if (f.type === 'url') {
        input.inputMode = 'url';
        input.placeholder = tr('exemplo.com.br');
        input.spellcheck = false;
        input.autocapitalize = 'off';
      }
    }
    el.value = value;
    if (describedBy) el.setAttribute('aria-describedby', describedBy);
    if (f.required) el.setAttribute('aria-required', 'true');
    el.addEventListener('input', () => change(el.value));
    return el;
  }

  private select(f: FormField, id: string, value: string, change: (v: string) => void, describedBy?: string): HTMLSelectElement {
    const el = h('select', { class: 'cv-form__input cv-form__select', attrs: { id } });
    if (!f.options?.some((o) => o.value === value) || !f.required) el.append(h('option', { text: tr('Escolha…'), attrs: { value: '' } }));
    for (const o of f.options ?? []) el.append(h('option', { text: o.label, attrs: { value: o.value } }));
    el.value = value;
    if (describedBy) el.setAttribute('aria-describedby', describedBy);
    if (f.required) el.setAttribute('aria-required', 'true');
    el.addEventListener('change', () => change(el.value));
    return el;
  }

  /** Guarda a resposta e mostra ou esconde os campos que dependem dela. */
  private set(id: string, value: FormAnswers[string]): void {
    const d = this.draft();
    d.answers[id] = value;
    // O erro de um campo some quando a pessoa mexe nele.
    for (const k of Object.keys(d.errors)) if (k === id || k.startsWith(`${id}.`)) delete d.errors[k];
    if (d.messageKind === 'error') {
      d.message = '';
      d.messageKind = '';
    }
    this.confirmingClear = false;
    for (const b of this.blocks) setHidden(b.el, !fieldShown(b.field, d.answers, this.form!));
    this.paintErrors();
    this.renderFoot();
  }

  private paintErrors(): void {
    const d = this.drafts.get(this.key);
    for (const p of this.body.querySelectorAll<HTMLElement>('[data-error]')) {
      const text = d?.errors[p.dataset.error ?? ''] ?? '';
      setText(p, text);
      setHidden(p, !text);
      const control = p.parentElement?.querySelector<HTMLElement>('input, textarea, select');
      if (control && p.parentElement?.classList.contains('cv-form__cell')) control.classList.toggle('is-invalid', !!text);
      if (p.parentElement?.classList.contains('cv-form__field')) p.parentElement.classList.toggle('is-invalid', !!text);
    }
  }

  // ---------------------------------------------------------------- arquivos

  private addFiles(list: File[]): void {
    const d = this.draft();
    const refused: string[] = [];
    for (const file of list) {
      const type = fileType(file.name, file.type);
      if (!type || file.size <= 0 || file.size > FILE_BYTES_MAX || d.files.length >= FILES_MAX) {
        refused.push(file.name);
        continue;
      }
      if (d.files.some((f) => f.name === file.name && f.size === file.size)) continue;
      d.files.push({ key: crypto.randomUUID(), blob: file, name: file.name, size: file.size, type });
    }
    d.message = refused.length ? tr('Não anexei {0}: só PDF, imagem, áudio, vídeo, texto e Office, até 10 MB cada, no máximo {1} arquivos.', [refused.join(', ').slice(0, 120), FILES_MAX]) : '';
    d.messageKind = refused.length ? 'error' : '';
    this.renderFiles();
    this.renderFoot();
  }

  private renderFiles(): void {
    const d = this.drafts.get(this.key);
    const files = d?.files ?? [];
    this.files.replaceChildren(...files.map((f) => h('li', { class: 'cv-chat__file' },
      h('span', { class: 'cv-chat__file-name', text: f.name, title: f.name }),
      h('span', { class: 'cv-chat__file-size', text: sizeLabel(f.size) }),
      iconButton(ICONS.close, tr('Remover {0}', [f.name]), () => {
        if (!d || d.busy) return;
        d.files = d.files.filter((x) => x !== f);
        this.renderFiles();
        this.renderFoot();
      }, 'cv-chat__file-remove'))));
    setHidden(this.files, !files.length);
  }

  // ---------------------------------------------------------------- rodapé, limpar e enviar

  private renderFoot(): void {
    const d = this.drafts.get(this.key);
    const busy = !!d?.busy;
    const text = this.confirmingClear ? tr('Clique de novo em "Limpar o formulário" para apagar tudo o que foi escrito.') : d?.message ?? '';
    setText(this.msgText, text);
    setHidden(this.msg, !text);
    setHidden(this.dots, this.confirmingClear || d?.messageKind !== 'progress');
    this.msg.classList.toggle('is-error', d?.messageKind === 'error' || this.confirmingClear);
    this.sendBtn.disabled = busy || clipvilleState.loginExpired;
    this.clearBtn.disabled = busy;
    this.attach.disabled = busy || (d?.files.length ?? 0) >= FILES_MAX;
    setText(this.sendBtn, busy ? tr('Enviando…') : tr('Enviar pedido'));
    // Enquanto envia, os campos ficam travados: mudar agora não mudaria o pedido que já saiu.
    if (this.body.classList.contains('is-busy') !== busy) {
      this.body.classList.toggle('is-busy', busy);
      for (const el of this.body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>('input, textarea, select, button')) el.disabled = busy;
    }
  }

  private clear(): void {
    if (!this.confirmingClear) {
      this.confirmingClear = true;
      this.renderFoot();
      return;
    }
    this.confirmingClear = false;
    this.drafts.delete(this.key);
    this.build();
    this.renderFoot();
    this.body.scrollTop = 0;
  }

  private sitesNote(r: SitesResult): string {
    if (r.ok) return '';
    const who = r.agentName || tr('o agente');
    switch (r.reason) {
      case 'forbidden': return tr('Os sites não entraram na lista de {0}: só quem pode configurar agentes no Paperclip (dono ou administrador) libera site. {0} vai anotar que não conseguiu abrir.', [who]);
      case 'full': return tr('Os sites não entraram na lista de {0}: a lista dele chegou a 100 sites. Peça a quem administra para limpar a lista no Paperclip.', [who]);
      case 'nolist': return tr('{0} não usa lista de sites no Paperclip; nada mudou na configuração dele.', [who]);
      case 'notfound': return tr('O agente que abre os sites não está mais no escritório; os sites não foram liberados.');
      case 'login': return tr('Seu login venceu antes de liberar os sites. Recarregue a página.');
      default: return tr('Não consegui liberar os sites para {0} (o Paperclip respondeu com erro{1}). {0} vai anotar que não conseguiu abrir.', [who, r.detail ? ` ${r.detail}` : '']);
    }
  }

  private async submit(): Promise<void> {
    const form = this.form;
    const agentId = this.agentId;
    if (!form || !agentId) return;
    const d = this.draft();
    if (d.busy) return;
    this.confirmingClear = false;
    const checked = checkAnswers(form, d.answers);
    if (!checked.ok) {
      d.errors = Object.fromEntries(Object.entries(checked.errors).map(([k, [msg, ...args]]) => [k, tr(msg, args)]));
      d.message = tr('Confira os campos marcados em vermelho.');
      d.messageKind = 'error';
      this.paintErrors();
      this.renderFoot();
      const first = this.body.querySelector<HTMLElement>('.cv-form__field.is-invalid, .cv-form__cell .is-invalid');
      first?.scrollIntoView({ block: 'center' });
      (first?.matches('input, textarea, select') ? first : first?.querySelector<HTMLElement>('input, textarea, select'))?.focus();
      return;
    }
    d.errors = {};
    // Só redesenha se a janela ainda mostra este formulário (a pessoa pode ter fechado ou aberto outro no meio do envio).
    const paint = (): void => {
      if (this.agentId === agentId && this.form?.id === form.id) this.renderFoot();
    };
    const request = (notes: string[]): string => buildRequest(form, checked.values, { t: (s, args) => tr(s, args), lang: intlLocale(), files: d.files, notes }).text;
    // O texto tem de caber no Paperclip antes de qualquer coisa mudar (a sobra é para um aviso dos sites).
    const size = request([]).length;
    if (size > CHAT_TEXT_MAX - 600) {
      d.message = tr('O pedido ficou com {0} letras, e cabem {1}. Encurte os textos mais longos.', [size.toLocaleString(intlLocale()), (CHAT_TEXT_MAX - 600).toLocaleString(intlLocale())]);
      d.messageKind = 'error';
      paint();
      return;
    }
    d.busy = true;
    const notes: string[] = [];
    let sitesText = '';
    const urls = (form.sites?.fields ?? []).flatMap((id) => {
      const v = checked.values[id];
      return Array.isArray(v) ? (v as string[]) : typeof v === 'string' ? [v] : [];
    });
    if (form.sites && urls.length) {
      d.message = tr('Liberando os sites para {0}…', [clipvilleState.agentName(form.sites.agent) || tr('o agente')]);
      d.messageKind = 'progress';
      paint();
      const r = await clipvilleFormSites(form.sites.agent, urls);
      if (r.ok) sitesText = r.added.length ? tr('{0} pode abrir os sites do pedido.', [r.agentName]) : '';
      else {
        sitesText = this.sitesNote(r);
        notes.push(tr('Aviso do formulário: {0}', [sitesText]));
      }
    }
    const text = request(notes);
    d.message = d.files.length ? tr('Criando a tarefa e enviando os arquivos…') : tr('Criando a tarefa…');
    d.messageKind = 'progress';
    paint();
    const progress = d.files.length ? (done: number, total: number): void => {
      d.message = total === 1 ? tr('Enviando o arquivo…') : tr('Enviando os arquivos ({0} de {1})…', [done + 1, total]);
      paint();
    } : undefined;
    const result = await clipvilleOrder(agentId, text, d.id, d.files, progress);
    d.busy = false;
    if (!result.ok) {
      d.message = result.text;
      d.messageKind = 'error';
      paint();
      return;
    }
    this.drafts.delete(`${agentId}\n${form.id}`);
    const agentName = this.ctx.agent(agentId)?.name ?? '';
    const sent = d.files.length;
    const created = sent
      ? tr('Tarefa {0} criada para {1}, com {2}.', [result.value.ref, agentName, sent === 1 ? tr('1 arquivo') : tr('{0} arquivos', [sent])])
      : tr('Tarefa {0} criada para {1}.', [result.value.ref, agentName]);
    const note = [created, sitesText].filter(Boolean).join(' ');
    if (this.agentId === agentId && this.form?.id === form.id) {
      this.el.close();
      this.agentId = '';
    }
    window.dispatchEvent(new CustomEvent('clipville:open-created', { detail: { agentId, task: result.value, note, opener: this.opener } }));
  }
}
