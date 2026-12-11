// Clipville: a janela "Configurar escritório" (etapa 5, versão 0.6.0). Licença MIT (NOTICE.md).
//
// Abre pela engrenagem (Configurações, grupo "Escritório", botão "Configurar escritório…") e pelo aviso de agente novo.
// Cinco abas: Salas, Agentes, Contas de IA, Pessoas (desde a 0.9.0: o nome de cada pessoa na fileira de rostos da barra
// de cima) e Avançado. A pessoa mexe à vontade e nada muda no escritório até o
// "Salvar", que manda a configuração inteira, com a versão de partida, para o processo de fundo da extensão
// (adapter.ts, clipvilleOfficeSave). Quem decide se a gravação passa é o processo de fundo; aqui só se desligam os
// controles de quem não pode mudar.
// Tudo o que a pessoa digita e todo nome que vem do Paperclip vai para a tela como texto (textContent e value), nunca
// como HTML.
// Etapa 4 (0.7.0): o Exportar leva também os bonecos dos agentes (chave `characters`), e o Importar de um arquivo com
// bonecos os deixa pendentes até o "Salvar", que grava a configuração (se mudou) e depois troca os bonecos. Arquivo sem
// a chave `characters` não mexe em boneco nenhum. "Voltar à anterior" e "Voltar ao padrão" não tocam nos bonecos.
import { createAvatar } from '../ui/avatar';
import type { UiContext } from '../ui/context';
import { h, iconButton, setAttr, setHidden, setText } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { createAccountChip } from '../ui/widgets';
import { intlLocale, tr } from '../../../shared/i18n';
import {
  clipvilleCharactersReplace,
  clipvilleIsInstanceAdmin,
  clipvilleMatchesAgent,
  clipvilleMeterOff,
  clipvilleMeterOn,
  clipvilleMeterStatus,
  clipvilleNotify,
  clipvilleOffice,
  clipvilleOfficeReload,
  clipvilleOfficeReset,
  clipvilleOfficeRestore,
  clipvilleOfficeSave,
  meterErrorText,
  officeErrorText,
  type OfficeAgent,
  type OfficeConnection,
  type OfficeResult,
  type OfficeView,
} from './adapter';
import { cleanConfig, cleanText, DEFAULT_FALLBACK, LIMITS, publishChanged, roomIdFor, sameName, type OfficeAccount, type OfficeConfig, type OfficePerson, type OfficeRoom } from './office-format.js';
import { cleanCharacters, sameCharacters, type StoredCharacter } from './character-format.js';

export type OfficeTab = 'rooms' | 'agents' | 'accounts' | 'people' | 'advanced';

/** Abre a janela (quem a monta é o ui.ts, que escuta este evento). */
export function openOfficeConfig(tab?: OfficeTab, opener?: HTMLElement | null): void {
  window.dispatchEvent(new CustomEvent('clipville:office-config', { detail: { tab, opener } }));
}

/**
 * O grupo "Escritório" do topo das Configurações, com o botão que abre a janela. `beforeOpen` fecha as Configurações e
 * devolve o elemento que recebe o foco quando a janela fechar (o botão da engrenagem).
 */
export function officeSettingsGroup(beforeOpen: () => HTMLElement | null): HTMLElement {
  const btn = h('button', { class: 'ui-btn', type: 'button', text: tr('Configurar escritório…'), attrs: { 'aria-haspopup': 'dialog' } });
  btn.addEventListener('click', () => openOfficeConfig(undefined, beforeOpen()));
  return h(
    'div',
    { class: 'ui-set-group cv-office-entry' },
    h('h3', { text: tr('Escritório') }),
    h(
      'div',
      { class: 'ui-set' },
      h('div', { class: 'ui-set__text' }, h('span', { class: 'ui-set__label', text: tr('Salas, agentes e contas de IA') }), h('span', { class: 'ui-set__hint', text: tr('Vale para todas as pessoas da empresa.') })),
      btn,
    ),
  );
}

const TABS: [OfficeTab, string][] = [
  ['rooms', 'Salas'],
  ['agents', 'Agentes'],
  ['accounts', 'Contas de IA'],
  ['people', 'Pessoas'],
  ['advanced', 'Avançado'],
];

let uid = 0;
const nextId = (p: string): string => `cv-office-${p}-${++uid}`;
const count = (s: string): number => [...s].length;

/**
 * A configuração no formato limpo, sem as listas vazias: é assim que ela é comparada e gravada. Null quando ela não
 * passa na conferência (o "Salvar" mostra o motivo).
 */
function canonical(c: OfficeConfig | null): OfficeConfig | null {
  if (!c) return null;
  const r = cleanConfig(c);
  if (!r.ok) return null;
  const out: OfficeConfig = r.config;
  if (out.hide && !out.hide.length) delete out.hide;
  if (out.titles && !Object.keys(out.titles).length) delete out.titles;
  if (out.accounts && !out.accounts.length) delete out.accounts;
  if (out.people && !out.people.length) delete out.people;
  if (out.looks && !Object.keys(out.looks).length) delete out.looks;
  return out;
}

const same = (a: OfficeConfig | null, b: OfficeConfig | null): boolean => JSON.stringify(a) === JSON.stringify(b);

/** "1 sala" ou "3 salas" (já traduzido). */
function plural(n: number, one: string, many: string): string {
  return n === 1 ? tr(one, [n]) : tr(many, [n]);
}

/** Uma chave liga-desliga do Habblaud (ui-switch), com id próprio para o rótulo. */
function toggle(label: string, on: boolean, disabled: boolean, click: () => void): { row: HTMLElement; btn: HTMLButtonElement } {
  const id = nextId('sw');
  const btn = h('button', { class: 'ui-switch', type: 'button', role: 'switch', attrs: { 'aria-checked': String(on), 'aria-labelledby': id } }, h('span', { class: 'ui-switch__knob' }));
  btn.disabled = disabled;
  btn.addEventListener('click', click);
  return { row: h('span', { class: 'cv-office__switch' }, h('span', { class: 'cv-office__switch-label', text: label, attrs: { id } }), btn), btn };
}

interface Confirm {
  text: string;
  ok: string;
  cancel: string;
  danger?: boolean;
  run: () => void;
}

interface Imported {
  summary: string;
  /** A linha dos bonecos no resumo (o arquivo traz bonecos, nenhum, ou não fala deles). */
  charactersLine: string;
  /**
   * Os bonecos do arquivo, já conferidos, esperando o "Salvar" (substituem os de hoje). Sem a chave `characters` no
   * arquivo, fica de fora: os bonecos de hoje não mudam.
   */
  characters?: Record<string, StoredCharacter>;
  ignored: string[];
  /** A regra de publicar muda (o resumo diz em destaque). */
  publish: boolean;
  publishUrl?: string;
}

export class OfficeConfigWindow {
  readonly el: HTMLDialogElement;
  private tab: OfficeTab = 'rooms';
  private view: OfficeView | null = null;
  /** A configuração de quando a edição começou (já no formato limpo) e a versão dela. */
  private base: OfficeConfig | null = null;
  private baseRev = 0;
  private baseAt = '';
  /** O que a pessoa está montando: nada disso vale no escritório até o "Salvar". */
  private draft: OfficeConfig | null = null;
  private loading = false;
  private busy = false;
  /** Outra pessoa gravou enquanto esta janela tinha mudança pendente. */
  private otherChanged = false;
  private imported: Imported | null = null;
  private pending: Confirm | null = null;
  private opener: HTMLElement | null = null;
  private lastEdit = false;
  private tabs = new Map<OfficeTab, HTMLButtonElement>();
  private title = h('h2', { text: tr('Configurar escritório'), attrs: { id: 'cv-office-title' } });
  private readonly = h('p', { class: 'cv-office__readonly', hidden: true });
  private conflict = h('div', { class: 'cv-office__conflict', role: 'alert', hidden: true });
  private body = h('div', { class: 'cv-office__body', role: 'tabpanel', tabIndex: -1 });
  private msg = h('p', { class: 'cv-office__msg', role: 'status' });
  private confirmBox = h('div', { class: 'cv-office__confirm', hidden: true, role: 'group' });
  private confirmText = h('p', { class: 'cv-office__confirm-text' });
  private confirmOk = h('button', { class: 'ui-btn', type: 'button' });
  private confirmCancel = h('button', { class: 'ui-btn', type: 'button' });
  private discardBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Descartar') });
  private saveBtn = h('button', { class: 'ui-btn cv-office__save', type: 'button', text: tr('Salvar') });
  private fileInput = h('input', { type: 'file', hidden: true, attrs: { accept: '.json,application/json', tabindex: -1, 'aria-hidden': 'true' } });
  /** 0.10.0: quem abriu a janela administra a instalação do Paperclip (null: ainda conferindo). Só essa pessoa liga o medidor. */
  private admin: boolean | null = null;
  /** 0.10.0: o estado de cada bloco "Medidor de uso" (aberto para colar a chave, gravando, a última mensagem). */
  private meterUi = new Map<string, { open: boolean; busy: boolean; msg: string; kind: '' | 'ok' | 'error' }>();
  /** 0.10.0: quem redesenha a linha de estado de cada medidor quando o processo de fundo manda um estado novo. */
  private meterPainters = new Map<string, () => void>();

  constructor(private ctx: UiContext) {
    const close = iconButton(ICONS.close, tr('Fechar (Esc)'), () => this.requestClose(), 'ui-icon-btn--sm');
    const tablist = h('div', { class: 'cv-office__tabs', role: 'tablist', attrs: { 'aria-label': tr('Partes da configuração') } });
    for (const [key, label] of TABS) {
      const b = h('button', { class: 'cv-office__tab', type: 'button', role: 'tab', text: tr(label), attrs: { id: `cv-office-tab-${key}`, 'aria-controls': 'cv-office-panel', 'aria-selected': 'false' } });
      b.addEventListener('click', () => this.pick(key));
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const i = TABS.findIndex(([k]) => k === key);
        const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
        this.pick(next);
        this.tabs.get(next)?.focus();
      });
      this.tabs.set(key, b);
      tablist.append(b);
    }
    this.body.id = 'cv-office-panel';
    this.confirmOk.addEventListener('click', () => {
      const p = this.pending;
      this.pending = null;
      this.renderChrome();
      p?.run();
    });
    this.confirmCancel.addEventListener('click', () => {
      this.pending = null;
      this.renderChrome();
      this.saveBtn.focus();
    });
    this.confirmBox.append(this.confirmText, h('div', { class: 'cv-office__confirm-actions' }, this.confirmCancel, this.confirmOk));
    this.discardBtn.addEventListener('click', () => this.discard());
    this.saveBtn.addEventListener('click', () => void this.save());
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      this.fileInput.value = '';
      if (f) void this.importFile(f);
    });

    this.el = h(
      'dialog',
      { class: 'ui-dialog cv-office', attrs: { 'aria-labelledby': 'cv-office-title' } },
      h('div', { class: 'ui-dialog__head' }, this.title, close),
      this.readonly,
      this.conflict,
      tablist,
      this.body,
      h('div', { class: 'cv-office__foot' }, this.msg, this.confirmBox, h('div', { class: 'cv-office__actions' }, this.discardBtn, this.saveBtn)),
      this.fileInput,
    ) as HTMLDialogElement;
    ctx.root.append(this.el);
    // Esc e clique no fundo passam pela mesma pergunta do "x": com mudança pendente, a janela pergunta antes de fechar.
    this.el.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.requestClose();
    });
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.requestClose();
    });
    // As teclas do escritório (T, N, P, /) não valem com a janela aberta.
    this.el.addEventListener('keydown', (e) => e.stopPropagation());
    this.el.addEventListener('keyup', (e) => e.stopPropagation());
    addEventListener('clipville:config', () => this.onConfig());
    // 0.10.0: só a linha de estado muda (redesenhar a aba apagaria a chave que a pessoa está colando).
    addEventListener('clipville:meters', () => {
      for (const paint of this.meterPainters.values()) paint();
    });
  }

  get isOpen(): boolean {
    return this.el.open;
  }

  /** Há mudança que ainda não foi salva (na configuração, ou bonecos de um arquivo importado). */
  get dirty(): boolean {
    return this.configDirty || this.charactersPending;
  }

  private get configDirty(): boolean {
    return !!this.draft && !!this.base && !same(canonical(this.draft), this.base);
  }

  /** O arquivo importado traz bonecos diferentes dos guardados hoje. */
  private get charactersPending(): boolean {
    const c = this.imported?.characters;
    return c !== undefined && !sameCharacters(c, this.view?.characters ?? {});
  }

  /** A frase de um problema de boneco, com o nome do agente no lugar do código dele, quando ele é conhecido. */
  private characterError(msg: string, args: unknown[]): string {
    const agents = this.view?.agents ?? [];
    return tr(msg, args.map((x, i) => (i === 0 ? (agents.find((a) => a.id === x)?.name ?? x) : x)));
  }

  async open(tab?: OfficeTab, opener?: HTMLElement | null): Promise<void> {
    if (tab) this.tab = tab;
    this.opener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (this.el.open) {
      this.render();
      return;
    }
    this.pending = null;
    this.otherChanged = false;
    this.imported = null;
    this.draft = null;
    this.say('');
    this.meterUi.clear();
    this.loading = true;
    this.el.showModal();
    if (this.admin === null) {
      void clipvilleIsInstanceAdmin().then((v) => {
        this.admin = v;
        if (this.el.open && this.tab === 'accounts' && !this.meterTyping()) this.renderBody();
      });
    }
    this.render();
    this.tabs.get(this.tab)?.focus();
    // Lê a configuração e a permissão de novo agora: a janela começa da versão guardada mais recente.
    await clipvilleOfficeReload();
    if (!this.el.open) return;
    this.loading = false;
    this.startEditing();
  }

  /** Fecha sem perguntar (as mudanças pendentes se perdem). */
  close(): void {
    this.pending = null;
    this.draft = null;
    this.base = null;
    this.imported = null;
    this.otherChanged = false;
    if (this.el.open) this.el.close();
    if (this.opener?.isConnected) this.opener.focus();
  }

  /** Fecha; com mudança pendente, pergunta antes. */
  requestClose(): void {
    if (this.busy) return;
    if (this.pending) {
      this.pending = null;
      this.renderChrome();
      return;
    }
    if (!this.dirty || !this.canEdit()) return this.close();
    this.ask({
      text: tr('Fechar sem salvar? As mudanças desta janela se perdem.'),
      ok: tr('Fechar sem salvar'),
      cancel: tr('Continuar editando'),
      danger: true,
      run: () => this.close(),
    });
  }

  private canEdit(): boolean {
    return !!this.view?.canEdit && this.view.state === 'ok';
  }

  /** Começa a edição a partir da configuração guardada agora. */
  private startEditing(): void {
    const v = clipvilleOffice();
    this.view = v;
    this.base = canonical(v.config) ?? v.config;
    this.baseRev = v.rev;
    this.baseAt = v.updatedAt;
    this.draft = structuredClone(this.base);
    this.otherChanged = false;
    this.imported = null;
    this.lastEdit = this.canEdit();
    this.render();
  }

  /** A configuração guardada (ou a permissão) mudou enquanto a janela estava aberta. */
  private onConfig(): void {
    if (!this.el.open || this.loading || this.busy || !this.draft) return;
    const v = clipvilleOffice();
    const changed = v.rev !== this.baseRev || v.updatedAt !== this.baseAt;
    const editChanged = (v.canEdit && v.state === 'ok') !== this.lastEdit;
    this.view = v;
    if (changed) {
      if (!this.dirty) {
        this.startEditing();
        this.say(tr('Outra pessoa mudou o escritório. A janela já mostra a versão nova.'), 'warn');
        return;
      }
      this.otherChanged = true;
    }
    if (editChanged) {
      this.lastEdit = this.canEdit();
      this.render();
    } else this.renderChrome();
  }

  private pick(tab: OfficeTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.render();
  }

  private say(text: string, kind: '' | 'ok' | 'error' | 'warn' = ''): void {
    setText(this.msg, text);
    this.msg.className = `cv-office__msg${kind ? ` is-${kind}` : ''}`;
  }

  private ask(c: Confirm): void {
    this.pending = c;
    this.renderChrome();
    this.confirmCancel.focus();
  }

  // ---------------------------------------------------------------- desenho

  private render(): void {
    this.renderChrome();
    this.renderBody();
  }

  /** O que não depende da aba: avisos de cima, abas, rodapé. */
  private renderChrome(): void {
    const v = this.view;
    const ro = !this.loading && !!v && v.state === 'ok' && !v.canEdit;
    setHidden(this.readonly, !ro);
    setText(this.readonly, tr('Só o dono ou um administrador da empresa muda o escritório. Esta janela está aberta só para ler.'));
    setHidden(this.conflict, !this.otherChanged);
    if (this.otherChanged && !this.conflict.childElementCount) {
      this.conflict.append(
        h('span', { text: tr('Outra pessoa mudou o escritório enquanto você editava. Recarregue para ver a versão nova; as suas mudanças desta janela se perdem.') }),
        h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Recarregar'), on: { click: () => this.reloadFromServer() } }),
      );
    }
    for (const [key, b] of this.tabs) {
      const on = key === this.tab;
      setAttr(b, 'aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    setAttr(this.body, 'aria-labelledby', `cv-office-tab-${this.tab}`);
    const edit = this.canEdit() && !this.loading;
    const dirty = this.dirty;
    this.saveBtn.disabled = !edit || !dirty || this.busy || !!this.pending;
    this.discardBtn.disabled = !edit || !dirty || this.busy || !!this.pending;
    setAttr(this.saveBtn, 'aria-busy', this.busy ? 'true' : null);
    setHidden(this.discardBtn, !edit);
    setHidden(this.saveBtn, !edit);
    const p = this.pending;
    setHidden(this.confirmBox, !p);
    if (p) {
      setText(this.confirmText, p.text);
      setText(this.confirmOk, p.ok);
      setText(this.confirmCancel, p.cancel);
      this.confirmOk.className = `ui-btn${p.danger ? ' ui-btn--danger' : ''}`;
    }
  }

  private renderBody(): void {
    // Guarda o foco (o mesmo controle depois de redesenhar: a seta da sala que subiu, por exemplo).
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    this.body.replaceChildren();
    const v = this.view;
    if (this.loading || !v || !this.draft) {
      this.body.append(h('p', { class: 'cv-office__lead', text: tr('Lendo a configuração do escritório…') }));
      return;
    }
    if (v.state !== 'ok') {
      this.body.append(h('p', { class: 'cv-office__lead is-error', text: tr('Não consegui ler a configuração do escritório. Feche a janela e tente de novo daqui a pouco.') }));
      return;
    }
    const ro = !this.canEdit() || this.busy;
    if (this.tab === 'rooms') this.renderRooms(ro);
    else if (this.tab === 'agents') this.renderAgents(ro);
    else if (this.tab === 'accounts') this.renderAccounts(ro);
    else if (this.tab === 'people') this.renderPeople(ro);
    else this.renderAdvanced(ro);
    if (focusKey) this.body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus();
  }

  /** Uma mudança no rascunho que não muda a forma da aba (texto digitado): só o rodapé. */
  private touched(): void {
    if (this.msg.classList.contains('is-ok')) this.say('');
    this.renderChrome();
  }

  /** Uma mudança no rascunho que muda a aba (sala nova, agente escondido): redesenha. */
  private changed(): void {
    if (this.msg.classList.contains('is-ok')) this.say('');
    this.render();
  }

  // ---------------------------------------------------------------- quem está em qual sala (no rascunho)

  private rooms(): OfficeRoom[] {
    return (this.draft!.rooms ??= []);
  }

  private generalName(): string {
    return cleanText(this.draft?.fallbackRoom ?? '') || DEFAULT_FALLBACK;
  }

  /** A sala do agente no rascunho (a primeira que o cita), ou null para a sala geral. */
  private roomOf(a: OfficeAgent): OfficeRoom | null {
    return this.rooms().find((r) => r.agents.some((k) => clipvilleMatchesAgent(a, k))) ?? null;
  }

  private hiddenByList(a: OfficeAgent): boolean {
    return (this.draft!.hide ?? []).some((k) => clipvilleMatchesAgent(a, k));
  }

  private hiddenByProcess(a: OfficeAgent): boolean {
    return a.process && this.draft!.hideProcessAgents !== false;
  }

  private visible(a: OfficeAgent): boolean {
    return !this.hiddenByList(a) && !this.hiddenByProcess(a);
  }

  /** Quantos agentes à vista no mapa ficam na sala (null = sala geral). */
  private headcount(room: OfficeRoom | null): number {
    return (this.view?.agents ?? []).filter((a) => this.visible(a) && this.roomOf(a)?.id === room?.id).length;
  }

  /** O nome de uma sala que já existe (entre as outras e a sala geral)? */
  private nameTaken(name: string, except: OfficeRoom | null, generalToo = true): boolean {
    return this.rooms().some((r) => r !== except && sameName(cleanText(r.name), name)) || (generalToo && sameName(this.generalName(), name));
  }

  /** O problema do nome de uma sala (null = serve). `room` null é a sala geral. */
  private roomNameProblem(raw: string, room: OfficeRoom | null): string | null {
    const name = cleanText(raw);
    if (!name) return tr('A sala precisa de um nome');
    if (count(name) > LIMITS.roomName) return tr('O nome da sala passa de {0} letras.', [LIMITS.roomName]);
    if (room === null ? this.rooms().some((r) => sameName(cleanText(r.name), name)) : this.nameTaken(name, room)) return tr('Já existe uma sala com esse nome.');
    return null;
  }

  // ---------------------------------------------------------------- aba Salas

  private renderRooms(ro: boolean): void {
    const rooms = this.rooms();
    const list = h('ol', { class: 'cv-office__rooms' });
    rooms.forEach((room, i) => list.append(this.roomRow(room, i, ro)));
    list.append(this.generalRow(ro));

    const newName = h('input', { class: 'cv-office__input', type: 'text', attrs: { maxlength: LIMITS.roomName, placeholder: tr('Nome da sala nova'), 'aria-label': tr('Nome da sala nova'), 'data-focus': 'new-room', spellcheck: 'false' } });
    const newError = h('p', { class: 'cv-office__error', role: 'alert', hidden: true });
    const add = h('button', { class: 'ui-btn', type: 'button', text: tr('Nova sala'), attrs: { 'data-focus': 'new-room-btn' } });
    const full = rooms.length >= LIMITS.rooms;
    newName.disabled = ro || full;
    add.disabled = ro || full;
    const create = (): void => {
      const name = cleanText(newName.value);
      const problem = this.roomNameProblem(name, null) ?? (this.nameTaken(name, null) ? tr('Já existe uma sala com esse nome.') : null);
      if (problem) {
        setText(newError, problem);
        setHidden(newError, false);
        newName.focus();
        return;
      }
      rooms.push({ id: roomIdFor(name, rooms.map((r) => r.id)), name, agents: [] });
      newName.value = '';
      this.changed();
      this.body.querySelector<HTMLInputElement>('[data-focus="new-room"]')?.focus();
      this.say(tr('Sala {0} criada. Ela vai para o mapa quando você salvar.', [name]), 'ok');
    };
    add.addEventListener('click', create);
    newName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        create();
      }
    });
    newName.addEventListener('input', () => setHidden(newError, true));

    this.body.append(
      h('p', { class: 'cv-office__lead', text: tr('As salas aparecem no prédio nesta ordem. Quem não está em nenhuma sala fica na sala geral, a última da lista.') }),
      list,
      h('div', { class: 'cv-office__new' }, newName, add),
      newError,
      h('p', { class: 'cv-office__hint', text: full ? tr('O escritório já tem {0} salas, o limite.', [LIMITS.rooms]) : tr('Até {0} salas, cada uma com um nome diferente, de 1 a {1} letras. Uma sala vazia aparece no mapa, vazia.', [LIMITS.rooms, LIMITS.roomName]) }),
    );
  }

  private roomRow(room: OfficeRoom, i: number, ro: boolean): HTMLElement {
    const rooms = this.rooms();
    const n = this.headcount(room);
    const input = h('input', { class: 'cv-office__input cv-office__room-name', type: 'text', attrs: { maxlength: LIMITS.roomName, 'aria-label': tr('Nome da sala {0}', [i + 1]), 'data-focus': `room:${room.id}`, spellcheck: 'false' } });
    input.value = room.name;
    input.disabled = ro;
    const error = h('p', { class: 'cv-office__error', role: 'alert', hidden: true });
    const check = (): void => {
      const problem = this.roomNameProblem(room.name, room);
      setText(error, problem ?? '');
      setHidden(error, !problem);
      input.classList.toggle('is-invalid', !!problem);
    };
    input.addEventListener('input', () => {
      room.name = input.value;
      check();
      this.touched();
    });
    input.addEventListener('change', () => {
      const clean = cleanText(input.value);
      if (clean !== input.value) input.value = clean;
      room.name = clean;
      check();
      this.touched();
    });
    check();
    const shown = cleanText(room.name) || tr('(sem nome)');
    const up = iconButton(ICONS.chevronUp, tr('Subir a sala {0}', [shown]), () => this.moveRoom(i, -1), 'ui-icon-btn--sm');
    const down = iconButton(ICONS.chevronDown, tr('Descer a sala {0}', [shown]), () => this.moveRoom(i, 1), 'ui-icon-btn--sm');
    up.dataset.focus = `up:${room.id}`;
    down.dataset.focus = `down:${room.id}`;
    up.disabled = ro || i === 0;
    down.disabled = ro || i === rooms.length - 1;
    const del = h('button', { class: 'ui-btn ui-btn--sm ui-btn--danger', type: 'button', text: tr('Apagar'), attrs: { 'aria-label': tr('Apagar a sala {0}', [shown]), 'data-focus': `del:${room.id}` } });
    del.disabled = ro;
    del.addEventListener('click', () => this.deleteRoom(room));
    return h(
      'li',
      { class: 'cv-office__room' },
      h('div', { class: 'cv-office__room-main' }, input, h('span', { class: 'cv-office__count', text: n ? plural(n, '{0} agente', '{0} agentes') : tr('vazia') })),
      h('div', { class: 'cv-office__room-tools' }, up, down, del),
      error,
    );
  }

  private generalRow(ro: boolean): HTMLElement {
    const input = h('input', { class: 'cv-office__input cv-office__room-name', type: 'text', attrs: { maxlength: LIMITS.roomName, 'aria-label': tr('Nome da sala geral'), 'data-focus': 'general', spellcheck: 'false' } });
    input.value = this.draft!.fallbackRoom ?? DEFAULT_FALLBACK;
    input.disabled = ro;
    const error = h('p', { class: 'cv-office__error', role: 'alert', hidden: true });
    const check = (): void => {
      const problem = this.roomNameProblem(this.draft!.fallbackRoom ?? DEFAULT_FALLBACK, null);
      setText(error, problem ?? '');
      setHidden(error, !problem);
      input.classList.toggle('is-invalid', !!problem);
    };
    const set = (value: string): void => {
      this.draft!.fallbackRoom = value;
      check();
      this.touched();
    };
    input.addEventListener('input', () => set(input.value));
    input.addEventListener('change', () => {
      const clean = cleanText(input.value);
      if (clean !== input.value) input.value = clean;
      set(clean);
    });
    check();
    const n = this.headcount(null);
    return h(
      'li',
      { class: 'cv-office__room is-general' },
      h('div', { class: 'cv-office__room-main' }, input, h('span', { class: 'cv-office__count', text: n ? plural(n, '{0} agente', '{0} agentes') : tr('vazia') })),
      h('p', { class: 'cv-office__hint', text: tr('Sala geral: fica quem não está em nenhuma outra sala. Não dá para apagar, e ela só aparece no mapa quando tem alguém.') }),
      error,
    );
  }

  private moveRoom(i: number, step: -1 | 1): void {
    const rooms = this.rooms();
    const j = i + step;
    if (j < 0 || j >= rooms.length) return;
    [rooms[i], rooms[j]] = [rooms[j], rooms[i]];
    this.changed();
  }

  private deleteRoom(room: OfficeRoom): void {
    const remove = (): void => {
      const rooms = this.rooms();
      const i = rooms.indexOf(room);
      if (i < 0) return;
      rooms.splice(i, 1);
      this.changed();
      this.body.querySelector<HTMLElement>('[data-focus="new-room"]')?.focus();
      this.say(tr('Sala {0} apagada. O mapa muda quando você salvar.', [cleanText(room.name) || tr('(sem nome)')]), 'ok');
    };
    const n = this.headcount(room);
    if (!n) return remove();
    const general = this.generalName();
    this.ask({
      text: `${n === 1 ? tr('O agente desta sala vai para a sala {0}.', [general]) : tr('Os {0} agentes desta sala vão para a sala {1}.', [n, general])} ${tr('Apagar a sala {0}?', [cleanText(room.name) || tr('(sem nome)')])}`,
      ok: tr('Apagar a sala'),
      cancel: tr('Cancelar'),
      danger: true,
      run: remove,
    });
  }

  // ---------------------------------------------------------------- aba Agentes

  private renderAgents(ro: boolean): void {
    const d = this.draft!;
    const labelId = nextId('process');
    const process = h('button', { class: 'ui-switch', type: 'button', role: 'switch', attrs: { 'aria-checked': String(d.hideProcessAgents !== false), 'aria-labelledby': labelId, 'data-focus': 'process' } }, h('span', { class: 'ui-switch__knob' }));
    process.disabled = ro;
    process.addEventListener('click', () => {
      d.hideProcessAgents = d.hideProcessAgents === false;
      this.changed();
    });
    const agents = this.view?.agents ?? [];
    const list = h('ul', { class: 'cv-office__agents' });
    for (const a of agents) list.append(this.agentRow(a, ro));
    this.body.append(
      h(
        'div',
        { class: 'ui-set cv-office__set' },
        h('div', { class: 'ui-set__text' }, h('span', { class: 'ui-set__label', text: tr('Esconder programas sem IA'), attrs: { id: labelId } }), h('span', { class: 'ui-set__hint', text: tr('Programas que não usam IA (como o que publica as páginas aprovadas) ficam fora do mapa.') })),
        process,
      ),
      h('p', { class: 'cv-office__lead', text: tr('Todos os agentes da empresa no Paperclip, inclusive os escondidos. O cargo em branco usa o que está no Paperclip.') }),
      agents.length ? list : h('p', { class: 'cv-office__hint', text: tr('Nenhum agente nesta empresa ainda.') }),
    );
  }

  private agentRow(a: OfficeAgent, ro: boolean): HTMLElement {
    const d = this.draft!;
    const room = this.roomOf(a);
    const select = h('select', { class: 'cv-office__select', attrs: { 'aria-label': tr('Sala de {0}', [a.name]), 'data-focus': `room-of:${a.id}` } });
    for (const r of this.rooms()) select.append(h('option', { text: cleanText(r.name) || tr('(sem nome)'), attrs: { value: r.id } }));
    select.append(h('option', { text: tr('{0} (sala geral)', [this.generalName()]), attrs: { value: '' } }));
    select.value = room?.id ?? '';
    select.disabled = ro;
    select.addEventListener('change', () => {
      for (const r of this.rooms()) r.agents = r.agents.filter((k) => !clipvilleMatchesAgent(a, k));
      const target = this.rooms().find((r) => r.id === select.value);
      if (target) target.agents.push(a.id);
      this.touched();
    });

    const title = h('input', { class: 'cv-office__input', type: 'text', attrs: { maxlength: LIMITS.title, placeholder: a.paperclipTitle, 'aria-label': tr('Cargo de {0} no escritório', [a.name]), 'data-focus': `title:${a.id}`, spellcheck: 'false' } });
    const key = Object.keys(d.titles ?? {}).find((k) => clipvilleMatchesAgent(a, k));
    title.value = key ? d.titles![key] : '';
    title.disabled = ro;
    title.addEventListener('input', () => {
      const titles = (d.titles ??= {});
      for (const k of Object.keys(titles)) if (clipvilleMatchesAgent(a, k)) delete titles[k];
      const t = title.value.trim();
      if (t) titles[a.id] = title.value;
      this.touched();
    });

    const byProcess = this.hiddenByProcess(a);
    const shown = toggle(tr('Aparece no escritório'), this.visible(a), ro || byProcess, () => {
      const hide = (d.hide ??= []);
      if (this.hiddenByList(a)) d.hide = hide.filter((k) => !clipvilleMatchesAgent(a, k));
      else hide.push(a.id);
      this.changed();
    });
    shown.btn.dataset.focus = `shown:${a.id}`;
    const tags: HTMLElement[] = [];
    if (a.process) tags.push(h('span', { class: 'cv-office__tag', text: tr('programa sem IA') }));
    if (a.paused) tags.push(h('span', { class: 'cv-office__tag', text: tr('pausado') }));
    return h(
      'li',
      { class: `cv-office__agent${this.visible(a) ? '' : ' is-hidden'}` },
      h('div', { class: 'cv-office__agent-head' }, h('strong', { class: 'cv-office__agent-name', text: a.name, title: a.name }), ...tags),
      h(
        'div',
        { class: 'cv-office__agent-fields' },
        h('label', { class: 'cv-office__field' }, h('span', { class: 'cv-office__field-label', text: tr('Sala') }), select),
        h('label', { class: 'cv-office__field' }, h('span', { class: 'cv-office__field-label', text: tr('Cargo') }), title),
        shown.row,
      ),
      byProcess ? h('p', { class: 'cv-office__hint', text: tr('Escondido pela chave "Esconder programas sem IA", lá em cima.') }) : null,
    );
  }

  // ---------------------------------------------------------------- aba Contas de IA

  private renderAccounts(ro: boolean): void {
    const conns = this.view?.connections ?? [];
    this.meterPainters.clear();
    this.body.append(
      h('p', { class: 'cv-office__lead', text: tr('O quadradinho colorido ao lado do nome de cada agente diz em qual conta de IA ele roda. Aqui você escolhe o nome, a letra e a cor de cada conta. Em branco, a tela monta o nome sozinha com o que o Paperclip informa.') }),
      conns.length
        ? h('ul', { class: 'cv-office__accounts' }, ...conns.map((c) => this.accountRow(c, ro)))
        : h('p', { class: 'cv-office__hint', text: tr('Nenhuma conexão de IA para mostrar: os agentes não usam conexão do Paperclip, ou o seu login não pode ver as conexões.') }),
    );
  }

  /** A entrada da conta na configuração (pelo código da conexão; num arquivo escrito à mão, também pelo nome). */
  private accountOf(c: OfficeConnection): OfficeAccount | undefined {
    return (this.draft!.accounts ?? []).find((x) => x.match === c.id || sameName(x.match.trim(), c.name.trim()));
  }

  /** Muda um campo da conta; com tudo em branco, a entrada sai da configuração. */
  private setAccount(c: OfficeConnection, field: 'name' | 'short' | 'color' | 'sameAs', value: string | undefined): void {
    const d = this.draft!;
    const list = (d.accounts ??= []);
    let acc = this.accountOf(c);
    if (!acc) {
      acc = { match: c.id };
      list.push(acc);
    }
    acc.match = c.id;
    if (value === undefined || !value.trim()) delete acc[field];
    else acc[field] = value;
    if (!acc.name && !acc.short && !acc.color && !acc.sameAs) d.accounts = list.filter((x) => x !== acc);
  }

  private accountRow(c: OfficeConnection, ro: boolean): HTMLElement {
    const acc = this.accountOf(c);
    const chip = createAccountChip('md');
    if (c.provider === 'codex') chip.dataset.provider = 'codex';
    const label = h('strong', { class: 'cv-office__acc-name' });
    const paint = (): void => {
      const now = this.accountOf(c);
      setText(chip, cleanText(now?.short ?? '') || c.auto.short);
      chip.style.setProperty('--acc', now?.color ?? c.auto.color);
      setText(label, cleanText(now?.name ?? '') || c.auto.name);
      label.title = label.textContent ?? '';
    };
    const name = h('input', { class: 'cv-office__input', type: 'text', attrs: { maxlength: LIMITS.accountName, placeholder: c.auto.name, 'aria-label': tr('Nome na tela da conta {0}', [c.name]), 'data-focus': `acc-name:${c.id}`, spellcheck: 'false' } });
    name.value = acc?.name ?? '';
    const short = h('input', { class: 'cv-office__input cv-office__short', type: 'text', attrs: { maxlength: LIMITS.short, placeholder: c.auto.short, 'aria-label': tr('Letra do selo da conta {0}', [c.name]), 'data-focus': `acc-short:${c.id}`, spellcheck: 'false' } });
    short.value = acc?.short ?? '';
    const color = h('input', { class: 'cv-office__color', type: 'color', attrs: { 'aria-label': tr('Cor da conta {0}', [c.name]), 'data-focus': `acc-color:${c.id}` } });
    color.value = acc?.color ?? c.auto.color;
    const auto = h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Cor automática'), attrs: { 'data-focus': `acc-auto:${c.id}` } });
    // 0.12.0: "é a mesma assinatura de" outra conexão (a mesma conta conectada duas vezes no Paperclip). Com ela marcada,
    // o selo e o cartão usam o nome, a letra e a cor da outra, e os campos desta ficam apagados.
    const same = this.sameAsField(c, acc, ro);
    const aliased = !!acc?.sameAs;
    for (const el of [name, short, color, auto]) el.disabled = ro || aliased;
    setHidden(auto, !acc?.color);
    name.addEventListener('input', () => {
      this.setAccount(c, 'name', name.value);
      paint();
      this.touched();
    });
    short.addEventListener('input', () => {
      this.setAccount(c, 'short', short.value);
      paint();
      this.touched();
    });
    color.addEventListener('input', () => {
      this.setAccount(c, 'color', color.value.toLowerCase());
      setHidden(auto, false);
      paint();
      this.touched();
    });
    auto.addEventListener('click', () => {
      this.setAccount(c, 'color', undefined);
      color.value = c.auto.color;
      setHidden(auto, true);
      paint();
      this.touched();
      color.focus();
    });
    paint();
    const kind = c.subscription ? tr('assinatura') : tr('chave de API');
    const meta = [
      tr('no Paperclip: {0}', [c.name]),
      kind,
      ...(c.owner ? [tr('de {0}', [c.owner])] : []),
      // 0.12.0: a conta padrão de uma pessoa, vista nas rodadas dos agentes "de quem pede".
      c.perPerson ? tr('usada pelos agentes de conta de quem pede ({0})', [c.agents]) : plural(c.agents, '{0} agente', '{0} agentes'),
    ].join(' · ');
    return h(
      'li',
      { class: 'cv-office__account' },
      h('div', { class: 'cv-office__acc-head' }, chip, label, h('span', { class: 'cv-office__acc-meta', text: meta, title: meta })),
      h(
        'div',
        { class: 'cv-office__acc-fields' },
        h('label', { class: 'cv-office__field cv-office__field--grow' }, h('span', { class: 'cv-office__field-label', text: tr('Nome na tela') }), name),
        h('label', { class: 'cv-office__field' }, h('span', { class: 'cv-office__field-label', text: tr('Letra') }), short),
        h('label', { class: 'cv-office__field' }, h('span', { class: 'cv-office__field-label', text: tr('Cor') }), color),
        auto,
      ),
      same,
      this.meterBlock(c),
    );
  }

  /**
   * 0.12.0: a escolha "É a mesma assinatura de", com as outras conexões do mesmo motor e do mesmo tipo (assinatura ou chave)
   * que não apontam para uma terceira. Null quando não há outra para escolher e nada está marcado.
   */
  private sameAsField(c: OfficeConnection, acc: OfficeAccount | undefined, ro: boolean): HTMLElement | null {
    const all = this.view?.connections ?? [];
    const others = all.filter((o) => o.id !== c.id && o.provider === c.provider && o.subscription === c.subscription && !this.accountOfId(o.id)?.sameAs);
    const current = acc?.sameAs ?? '';
    if (!others.length && !current) return null;
    // Uma conexão que outras apontam para ela não pode apontar para uma terceira (um nível só).
    const pointed = all.some((o) => o.id !== c.id && this.accountOfId(o.id)?.sameAs === c.id);
    const select = h('select', { class: 'cv-office__input cv-office__same', attrs: { 'aria-label': tr('A conta {0} é a mesma assinatura de', [c.name]), 'data-focus': `acc-same:${c.id}` } },
      h('option', { text: tr('Nenhuma: é uma assinatura à parte'), attrs: { value: '' } }),
      ...others.map((o) => h('option', { text: `${cleanText(this.accountOfId(o.id)?.name ?? '') || o.auto.name} (${tr('no Paperclip: {0}', [o.name])})`, attrs: { value: o.id } })),
    );
    if (current && !others.some((o) => o.id === current)) select.append(h('option', { text: tr('Outra conexão ({0})', [current.slice(0, 8)]), attrs: { value: current } }));
    select.value = current;
    select.disabled = ro || (pointed && !current);
    select.addEventListener('change', () => {
      this.setAccount(c, 'sameAs', select.value || undefined);
      this.touched();
      this.renderBody();
      this.body.querySelector<HTMLSelectElement>(`[data-focus="acc-same:${CSS.escape(c.id)}"]`)?.focus();
    });
    const hint = current
      ? tr('O selo e o cartão de uso desta conta usam o nome, a letra e a cor da outra, com o número mais novo das duas.')
      : pointed
        ? tr('Outra conta aponta para esta: ela não pode apontar para uma terceira.')
        : tr('Use quando a mesma conta estiver conectada duas vezes no Paperclip (uma pessoal e uma da empresa, por exemplo): as duas viram um cartão só.');
    return h('div', { class: 'cv-office__same-row' },
      h('label', { class: 'cv-office__field cv-office__field--grow' }, h('span', { class: 'cv-office__field-label', text: tr('É a mesma assinatura de') }), select),
      h('p', { class: 'cv-office__hint', text: hint }),
    );
  }

  /** A entrada da configuração de uma conexão pelo código (as da lista da aba). */
  private accountOfId(id: string): OfficeAccount | undefined {
    const c = (this.view?.connections ?? []).find((o) => o.id === id);
    return c ? this.accountOf(c) : (this.draft!.accounts ?? []).find((x) => x.match === id);
  }

  // ---------------------------------------------------------------- o medidor de uso (0.10.0)

  /** Há uma chave sendo colada num bloco aberto (redesenhar a aba a apagaria). */
  private meterTyping(): boolean {
    return [...this.body.querySelectorAll<HTMLInputElement>('.cv-office__meter-key')].some((i) => i.value.length > 0);
  }

  /** A frase do estado do medidor de uma conta. */
  private meterStatusText(connectionId: string): { text: string; on: boolean; error: boolean } {
    const st = clipvilleMeterStatus(connectionId);
    const when = (t: number): string => {
      const d = new Date(t);
      const today = d.toDateString() === new Date().toDateString();
      return today ? d.toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString(intlLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    };
    if (!st) return { text: tr('Desligado.'), on: false, error: false };
    if (st.state === 'waiting') return { text: tr('Ligado. A primeira medição chega em até 1 minuto, enquanto alguém está com o Clipville à vista.'), on: true, error: false };
    if (st.state === 'error') {
      return { text: tr('Ligado, mas a última tentativa falhou ({0}): {1}', [st.at ? when(st.at) : '?', meterErrorText(st.code)]), on: true, error: true };
    }
    return { text: tr('Ligado. Última medição: {0}.', [st.measuredAt ? when(st.measuredAt) : '?']), on: true, error: false };
  }

  /**
   * O bloco "Medidor de uso" de uma conta de assinatura do Claude: o estado para todo mundo e, para quem administra a
   * instalação, ligar (colar a chave), trocar a chave e desligar. Estes botões gravam na hora, sem o "Salvar".
   */
  private meterBlock(c: OfficeConnection): HTMLElement | null {
    if (!c.subscription || c.provider === 'codex') return null;
    const ui = this.meterUi.get(c.id) ?? { open: false, busy: false, msg: '', kind: '' as const };
    this.meterUi.set(c.id, ui);
    const status = h('p', { class: 'cv-office__meter-status', attrs: { 'aria-live': 'polite' } });
    const msg = h('p', { class: `cv-office__msg${ui.kind ? ` is-${ui.kind}` : ''}`, role: 'status', text: ui.msg });
    setHidden(msg, !ui.msg);
    const actions = h('div', { class: 'cv-office__meter-actions' });
    const paint = (): void => {
      const s = this.meterStatusText(c.id);
      setText(status, s.text);
      status.classList.toggle('is-error', s.error);
      if (!ui.open) this.meterButtons(c, actions, s.on);
    };
    this.meterPainters.set(c.id, paint);
    const head = h('div', { class: 'cv-office__meter-head' }, h('strong', { text: tr('Medidor de uso') }), status);
    const box = h('div', { class: 'cv-office__meter' }, head);
    if (this.admin === null) box.append(h('p', { class: 'cv-office__hint', text: tr('Conferindo se você pode ligar o medidor…') }));
    else if (!this.admin) box.append(h('p', { class: 'cv-office__hint', text: tr('Só quem administra a instalação do Paperclip liga, troca ou desliga o medidor.') }));
    else if (ui.open) box.append(this.meterForm(c, ui));
    else box.append(actions);
    box.append(msg);
    paint();
    return box;
  }

  /** Os botões do bloco fechado: "Ligar o medidor…" (desligado) ou "Trocar a chave…" e "Desligar" (ligado). */
  private meterButtons(c: OfficeConnection, actions: HTMLElement, on: boolean): void {
    if (!this.admin) return;
    const ui = this.meterUi.get(c.id)!;
    const open = (): void => {
      ui.open = true;
      ui.msg = '';
      this.renderBody();
      this.body.querySelector<HTMLInputElement>(`[data-focus="meter-key:${CSS.escape(c.id)}"]`)?.focus();
    };
    const btn = (text: string, click: () => void, focus: string, danger = false): HTMLButtonElement => {
      const b = h('button', { class: `ui-btn ui-btn--sm${danger ? ' ui-btn--danger' : ''}`, type: 'button', text, attrs: { 'data-focus': `${focus}:${c.id}` } });
      b.disabled = ui.busy || this.busy;
      b.addEventListener('click', click);
      return b;
    };
    actions.replaceChildren(
      ...(on
        ? [
            btn(tr('Trocar a chave…'), open, 'meter-change'),
            btn(
              tr('Desligar'),
              () =>
                this.ask({
                  text: tr('Desligar o medidor da conta {0}? A chave sai do cofre do Paperclip, e o cartão de uso desta conta volta a mudar só quando um agente roda.', [this.shownName(c)]),
                  ok: tr('Desligar o medidor'),
                  cancel: tr('Manter ligado'),
                  danger: true,
                  run: () => void this.meterRun(c, () => clipvilleMeterOff(c.id), tr('Medidor desligado. A chave saiu do cofre do Paperclip.')),
                }),
              'meter-off',
              true,
            ),
          ]
        : [btn(tr('Ligar o medidor…'), open, 'meter-on')]),
    );
  }

  /** O nome da conta como a tela mostra: o desta janela, se houver, ou o que a tela monta sozinha. */
  private shownName(c: OfficeConnection): string {
    return cleanText(this.accountOf(c)?.name ?? '') || c.auto.name;
  }

  /** O formulário de colar a chave, com o passo a passo. */
  private meterForm(c: OfficeConnection, ui: { open: boolean; busy: boolean }): HTMLElement {
    const key = h('input', {
      class: 'cv-office__input cv-office__meter-key',
      type: 'password',
      attrs: { autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-ant-oat01-…', 'aria-label': tr('Chave do claude setup-token para a conta {0}', [c.name]), 'data-focus': `meter-key:${c.id}` },
    });
    const save = h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Guardar e ligar') });
    const cancel = h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Cancelar') });
    for (const el of [key, save, cancel]) el.disabled = ui.busy;
    save.addEventListener('click', () => {
      const value = key.value;
      key.value = '';
      void this.meterRun(c, () => clipvilleMeterOn(c.id, c.name, value), tr('Medidor ligado. A chave ficou no cofre do Paperclip; a primeira medição chega em até 1 minuto.'));
    });
    key.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save.click();
    });
    cancel.addEventListener('click', () => {
      ui.open = false;
      key.value = '';
      this.renderBody();
    });
    const steps = h(
      'ol',
      { class: 'cv-office__meter-steps' },
      h('li', {}, h('span', { text: tr('No seu computador, abra o terminal e rode ') }), h('code', { text: 'claude setup-token' }), h('span', { text: '.' })),
      h('li', { text: tr('Entre com a conta desta assinatura ({0}) e copie a chave que aparece no fim: uma linha só, que começa com "sk-ant-".', [this.shownName(c)]) }),
      h('li', { text: tr('Cole a chave aqui e clique em "Guardar e ligar".') }),
    );
    return h(
      'div',
      { class: 'cv-office__meter-form' },
      steps,
      h('div', { class: 'cv-office__meter-row' }, key, save, cancel),
      h('p', {
        class: 'cv-office__hint',
        text: tr('A chave fica no cofre do Paperclip, criptografada, e o Clipville não a mostra de novo. De 5 em 5 minutos, e só enquanto alguém está com o Clipville à vista, o Clipville faz ao Claude a menor pergunta possível com ela (gasta um pouquinho da janela de 5 horas) e mostra no cartão o uso de agora. Este botão grava na hora, sem o "Salvar".'),
      }),
    );
  }

  /** Roda ligar ou desligar, com o bloco travado enquanto grava, e mostra o resultado no próprio bloco. */
  private async meterRun(c: OfficeConnection, work: () => Promise<{ ok: true } | { ok: false; text: string }>, done: string): Promise<void> {
    const ui = this.meterUi.get(c.id);
    if (!ui || ui.busy) return;
    ui.busy = true;
    ui.msg = '';
    this.renderBody();
    const r = await work();
    ui.busy = false;
    if (r.ok) {
      ui.open = false;
      ui.msg = done;
      ui.kind = 'ok';
    } else {
      ui.msg = r.text;
      ui.kind = 'error';
    }
    if (this.el.open) this.renderBody();
  }

  // ---------------------------------------------------------------- aba Pessoas (0.9.0)

  private renderPeople(ro: boolean): void {
    const people = this.view?.people ?? [];
    this.body.append(
      h('p', { class: 'cv-office__lead', text: tr('A fileira de rostos da barra de cima mostra quem está com o Clipville aberto. Aqui você escolhe o nome que aparece embaixo do rosto de cada pessoa. Em branco, aparece o primeiro nome da conta do Paperclip.') }),
      people.length
        ? h('ul', { class: 'cv-office__accounts cv-office__people' }, ...people.map((p) => this.personRow(p, ro)))
        : h('p', { class: 'cv-office__hint', text: tr('A lista de pessoas da empresa ainda não chegou do Paperclip. Feche a janela e abra de novo daqui a pouco.') }),
    );
  }

  /** O nome dado à pessoa na configuração (pelo código dela no Paperclip). */
  private personOf(id: string): OfficePerson | undefined {
    return (this.draft!.people ?? []).find((x) => x.match === id);
  }

  /** Muda o nome; em branco, a entrada sai da configuração. A entrada que já existe fica no mesmo lugar da lista. */
  private setPerson(id: string, value: string): void {
    const list = (this.draft!.people ??= []);
    const i = list.findIndex((x) => x.match === id);
    if (!value.trim()) {
      if (i >= 0) list.splice(i, 1);
    } else if (i >= 0) list[i] = { match: id, name: value };
    else list.push({ match: id, name: value });
  }

  private personRow(p: OfficeView['people'][number], ro: boolean): HTMLElement {
    const firstName = p.name.trim().split(/\s+/)[0] ?? '';
    const fallback = firstName || tr('Pessoa');
    const account = p.name || tr('(sem nome no Paperclip)');
    const role = p.role === 'owner' ? tr('dono') : p.role === 'admin' ? tr('administrador') : tr('membro');
    const meta = [tr('no Paperclip: {0}', [account]), role, ...(p.me ? [tr('você')] : [])].join(' · ');
    const label = h('strong', { class: 'cv-office__acc-name' });
    const paint = (): void => {
      const shown = cleanText(this.personOf(p.id)?.name ?? '') || fallback;
      setText(label, shown);
      label.title = shown;
    };
    const name = h('input', { class: 'cv-office__input', type: 'text', attrs: { maxlength: LIMITS.personName, placeholder: fallback, 'aria-label': tr('Nome no Clipville de {0}', [account]), 'data-focus': `person:${p.id}`, spellcheck: 'false' } });
    name.value = this.personOf(p.id)?.name ?? '';
    name.disabled = ro;
    name.addEventListener('input', () => {
      this.setPerson(p.id, name.value);
      paint();
      this.touched();
    });
    paint();
    return h(
      'li',
      { class: 'cv-office__account cv-office__person' },
      h('div', { class: 'cv-office__acc-head' }, createAvatar({ seed: p.face.seed, look: p.face.look, kind: 'main', parts: p.face.parts }, 'sm'), label, h('span', { class: 'cv-office__acc-meta', text: meta, title: meta })),
      h('div', { class: 'cv-office__acc-fields' }, h('label', { class: 'cv-office__field cv-office__field--grow' }, h('span', { class: 'cv-office__field-label', text: tr('Nome no Clipville') }), name)),
    );
  }

  // ---------------------------------------------------------------- aba Avançado

  private renderAdvanced(ro: boolean): void {
    const v = this.view!;
    const exportBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Exportar'), attrs: { 'data-focus': 'export' }, on: { click: () => this.exportFile() } });
    const importBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Importar'), attrs: { 'data-focus': 'import' }, on: { click: () => this.fileInput.click() } });
    const restoreBtn = h('button', { class: 'ui-btn', type: 'button', text: tr('Voltar à configuração anterior'), attrs: { 'data-focus': 'restore' }, on: { click: () => this.askRestore() } });
    const resetBtn = h('button', { class: 'ui-btn ui-btn--danger', type: 'button', text: tr('Voltar ao padrão'), attrs: { 'data-focus': 'reset' }, on: { click: () => this.askReset() } });
    importBtn.disabled = ro;
    restoreBtn.disabled = ro || !v.hasPrevious;
    resetBtn.disabled = ro || !v.stored;
    const when = v.updatedAt ? new Date(v.updatedAt) : null;
    const savedAt = when && Number.isFinite(when.getTime()) ? when.toLocaleString(intlLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '';
    const state = v.stored ? tr('Configuração guardada no Paperclip: versão {0}, gravada em {1}.', [v.rev, savedAt || '?']) : tr('Nada guardado ainda: vale a configuração padrão do Clipville.');

    const row = (btn: HTMLElement, text: string): HTMLElement => h('div', { class: 'cv-office__adv' }, btn, h('p', { class: 'cv-office__hint', text }));
    const box = this.importBox();
    this.body.append(
      h('p', { class: 'cv-office__lead', text: state }),
      row(exportBtn, tr('Baixa a configuração inteira e os bonecos dos agentes num arquivo: serve de cópia de segurança e para levar tudo para outra instalação.')),
      row(importBtn, tr('Lê um arquivo exportado, confere e mostra o que muda. Só grava quando você clicar em Salvar.')),
      ...(box ? [box] : []),
      row(restoreBtn, v.hasPrevious ? tr('Traz de volta a configuração de antes da última gravação.') : tr('Ainda não há configuração anterior guardada.')),
      row(resetBtn, tr('Apaga a configuração da empresa e volta ao padrão: nenhuma sala criada, todos os agentes na sala geral.')),
      h(
        'p',
        { class: 'cv-office__hint cv-office__file-only' },
        tr('Ficam só no arquivo, sem botão nesta janela: quem recebe tarefa nova pela janela de conversa (orders), a regra de publicar do cartão de aprovação (publish), o sorteio feminino ou masculino de quem ainda não tem boneco salvo (looks), o botão Novo agente (createAgent) e os formulários de pedido (forms). Para mudar: Exportar, editar o arquivo e Importar.'),
      ),
    );
  }

  private importBox(): HTMLElement | null {
    const i = this.imported;
    if (!i) return null;
    const box = h(
      'div',
      { class: 'cv-office__import', role: 'status' },
      h('strong', { text: tr('Arquivo importado (falta salvar):') }),
      h('p', { text: i.summary }),
      h('p', { text: i.charactersLine }),
    );
    if (i.publish) {
      box.append(
        h('p', {
          class: 'cv-office__import-warn',
          text: i.publishUrl ? tr('Atenção: a regra de publicar muda. O cartão de aprovação passa a mostrar o endereço {0}.', [i.publishUrl]) : tr('Atenção: a regra de publicar muda. Sem ela, nenhum pedido de aprovação conta como publicar uma página.'),
        }),
      );
    }
    if (i.ignored.length) {
      const shown = i.ignored.slice(0, 10).join(', ');
      box.append(h('p', { class: 'cv-office__hint', text: i.ignored.length > 10 ? tr('Campos que o Clipville não conhece e deixou de fora: {0} e mais {1}.', [shown, i.ignored.length - 10]) : tr('Campos que o Clipville não conhece e deixou de fora: {0}.', [shown]) }));
    }
    return box;
  }

  private exportFile(): void {
    const c = canonical(this.draft);
    if (!c) {
      this.say(this.problemText() ?? tr('A configuração está num formato que o Clipville não entende.'), 'error');
      return;
    }
    const prefix = (this.view?.companyPrefix ?? '').replace(/[^A-Za-z0-9-]/g, '') || 'escritorio';
    const d = new Date();
    const two = (n: number): string => String(n).padStart(2, '0');
    const file = `clipville-${prefix}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.json`;
    // Os bonecos vão na chave `characters`, quando há algum: os guardados, ou os de um arquivo importado que ainda não
    // foi salvo (nesse caso a chave vai mesmo vazia, para o arquivo dizer o mesmo que a janela).
    const pending = this.imported?.characters;
    const chars = pending ?? this.view?.characters ?? {};
    const out: OfficeConfig & { characters?: Record<string, StoredCharacter> } = pending !== undefined || Object.keys(chars).length ? { ...c, characters: chars } : c;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(out, null, 2)}\n`], { type: 'application/json' }));
    const a = h('a', { attrs: { href: url, download: file }, hidden: true });
    this.el.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    this.say(this.dirty ? tr('Arquivo {0} baixado, com as mudanças desta janela que ainda não foram salvas.', [file]) : tr('Arquivo {0} baixado.', [file]), 'ok');
  }

  private async importFile(file: File): Promise<void> {
    if (!this.canEdit()) return;
    this.imported = null;
    // Um arquivo muito maior que o limite nem é lido.
    if (file.size > LIMITS.bytes * 4) {
      this.say(tr('A configuração passa de {0} KB.', [LIMITS.bytes / 1024]), 'error');
      this.render();
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      this.say(tr('O arquivo não é uma configuração do Clipville.'), 'error');
      this.render();
      return;
    }
    // Os bonecos saem antes da conferência da configuração (senão viram "campo desconhecido" no resumo). Um boneco fora
    // do formato recusa o arquivo inteiro, e nada fica pendente.
    let characters: Record<string, StoredCharacter> | undefined;
    if (data && typeof data === 'object' && !Array.isArray(data) && Object.prototype.hasOwnProperty.call(data, 'characters')) {
      const { characters: raw, ...rest } = data as Record<string, unknown>;
      const cr = cleanCharacters(raw);
      if (!cr.ok) {
        this.say(this.characterError(cr.msg, cr.args), 'error');
        this.render();
        return;
      }
      characters = cr.items;
      data = rest;
    }
    const r = cleanConfig(data);
    if (!r.ok) {
      this.say(tr(r.msg, r.args), 'error');
      this.render();
      return;
    }
    const next = canonical({ ...(this.view?.defaults ?? { version: 1 }), ...r.config }) ?? r.config;
    const rooms = next.rooms?.length ?? 0;
    const placed = new Set((next.rooms ?? []).flatMap((x) => x.agents)).size;
    const accounts = next.accounts?.length ?? 0;
    const named = next.people?.length ?? 0;
    const publish = publishChanged(this.base, next);
    const n = characters ? Object.keys(characters).length : 0;
    this.imported = {
      summary: tr('{0}, {1}, {2}, {3}, regra de publicar: {4}.', [
        plural(rooms, '{0} sala', '{0} salas'),
        plural(placed, '{0} agente com sala', '{0} agentes com sala'),
        plural(accounts, '{0} conta', '{0} contas'),
        plural(named, '{0} pessoa com nome', '{0} pessoas com nome'),
        publish ? tr('muda') : tr('não muda'),
      ]),
      charactersLine: !characters
        ? tr('O arquivo não traz bonecos: os bonecos de hoje continuam como estão.')
        : n
          ? plural(n, '{0} boneco no arquivo: ao salvar, ele substitui os bonecos de hoje.', '{0} bonecos no arquivo: ao salvar, eles substituem os bonecos de hoje.')
          : tr('Nenhum boneco no arquivo: ao salvar, os bonecos de hoje voltam ao sorteio.'),
      ...(characters ? { characters } : {}),
      ignored: r.ignored,
      publish,
      ...(publish && next.publish ? { publishUrl: next.publish.url } : {}),
    };
    this.draft = structuredClone(next);
    this.say(this.dirty ? tr('Arquivo lido. Confira as abas e clique em Salvar para gravar.') : tr('O arquivo é igual à configuração guardada: não há o que salvar.'), 'ok');
    this.render();
  }

  private askRestore(): void {
    const lost = this.dirty ? ` ${tr('As mudanças desta janela que não foram salvas se perdem.')}` : '';
    this.ask({
      text: tr('Trazer de volta a configuração de antes da última gravação? A de agora fica guardada como a anterior.') + lost,
      ok: tr('Voltar à anterior'),
      cancel: tr('Cancelar'),
      run: () => void this.apply(() => clipvilleOfficeRestore(this.baseRev), tr('A configuração anterior voltou.')),
    });
  }

  private askReset(): void {
    const lost = this.dirty ? ` ${tr('As mudanças desta janela que não foram salvas se perdem.')}` : '';
    this.ask({
      text: `${tr('Apagar a configuração da empresa e voltar ao padrão? Todas as salas somem e todos os agentes vão para a sala geral. A configuração de agora fica guardada como a anterior.')} ${tr('Os bonecos continuam como estão.')}${lost}`,
      ok: tr('Voltar ao padrão'),
      cancel: tr('Cancelar'),
      danger: true,
      run: () => void this.apply(() => clipvilleOfficeReset(this.baseRev), tr('O escritório voltou ao padrão.')),
    });
  }

  // ---------------------------------------------------------------- gravar

  /** O primeiro problema do rascunho, já com a aba e o controle onde ele está. */
  private problem(): { text: string; tab: OfficeTab; focus?: string } | null {
    const rooms = this.rooms();
    for (const r of rooms) {
      const p = this.roomNameProblem(r.name, r);
      if (p) return { text: `${cleanText(r.name) || tr('(sem nome)')}: ${p}`, tab: 'rooms', focus: `room:${r.id}` };
    }
    const g = this.roomNameProblem(this.draft?.fallbackRoom ?? DEFAULT_FALLBACK, null);
    if (g) return { text: `${tr('Sala geral')}: ${g}`, tab: 'rooms', focus: 'general' };
    const r = cleanConfig(this.draft);
    if (!r.ok) return { text: tr(r.msg, r.args), tab: this.tab };
    return null;
  }

  private problemText(): string | null {
    return this.problem()?.text ?? null;
  }

  private async save(): Promise<void> {
    if (!this.canEdit() || this.busy || !this.dirty) return;
    const p = this.problem();
    const next = canonical(this.draft);
    if (p || !next) {
      if (p && p.tab !== this.tab) this.pick(p.tab);
      this.say(p?.text ?? tr('A configuração está num formato que o Clipville não entende.'), 'error');
      if (p?.focus) this.body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(p.focus)}"]`)?.focus();
      return;
    }
    if (this.charactersPending) return this.saveWithCharacters(next, this.imported!.characters!);
    await this.apply(() => clipvilleOfficeSave(next, this.baseRev), tr('Escritório salvo.'));
  }

  /**
   * O "Salvar" de um arquivo importado com bonecos: primeiro a configuração (se mudou), depois os bonecos. São duas
   * gravações no Paperclip. Se a primeira falha, nada foi gravado. Se só a segunda falha, a janela diz que a
   * configuração foi salva e os bonecos não, e continua aberta com os bonecos pendentes, para tentar de novo.
   */
  private async saveWithCharacters(next: OfficeConfig, chars: Record<string, StoredCharacter>): Promise<void> {
    if (this.busy) return;
    const withConfig = this.configDirty;
    this.busy = true;
    this.say(tr('Gravando…'));
    this.render();
    let first: OfficeResult | null = null;
    let second: OfficeResult | null = null;
    try {
      if (withConfig) first = await clipvilleOfficeSave(next, this.baseRev);
      if (!first || first.ok) second = await clipvilleCharactersReplace(chars);
    } finally {
      this.busy = false;
    }
    if (first && !first.ok) {
      if (first.code === 'conflict') this.otherChanged = true;
      if (first.code === 'forbidden') this.view = clipvilleOffice();
      this.say(officeErrorText(first), 'error');
      this.render();
      return;
    }
    if (second?.ok) {
      this.close();
      clipvilleNotify('success', `✅ ${withConfig ? tr('Escritório e bonecos salvos.') : tr('Bonecos salvos.')}`);
      return;
    }
    // A configuração (se mudou) já está gravada: ela vira a base da janela. Os bonecos continuam pendentes.
    const v = clipvilleOffice();
    this.view = v;
    if (withConfig) {
      this.base = canonical(v.config) ?? v.config;
      this.baseRev = v.rev;
      this.baseAt = v.updatedAt;
      this.draft = structuredClone(this.base);
    }
    const r = (second ?? { ok: false, code: 'network' }) as Extract<OfficeResult, { ok: false }>;
    const why =
      r.code === 'network'
        ? tr('Não consegui falar com o Paperclip para gravar os bonecos. Clique em Salvar para tentar de novo.')
        : r.code === 'invalid' && r.msg
          ? this.characterError(r.msg, r.args ?? [])
          : officeErrorText(r);
    this.say(withConfig ? `${tr('A configuração foi salva, mas os bonecos não.')} ${why}` : why, 'error');
    this.render();
  }

  /** Grava (salvar, voltar à anterior, voltar ao padrão); deu certo, a janela fecha e o escritório muda. */
  private async apply(run: () => Promise<OfficeResult>, done: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.say(tr('Gravando…'));
    this.render();
    let r: OfficeResult;
    try {
      r = await run();
    } finally {
      this.busy = false;
    }
    if (r.ok) {
      this.close();
      clipvilleNotify('success', `✅ ${done}`);
      return;
    }
    if (r.code === 'conflict') this.otherChanged = true;
    if (r.code === 'forbidden') this.view = clipvilleOffice();
    this.say(officeErrorText(r), 'error');
    this.render();
  }

  /** Joga fora o que não foi salvo e volta à versão guardada mais recente. */
  private async reloadFromServer(): Promise<void> {
    this.conflict.replaceChildren();
    this.loading = true;
    this.otherChanged = false;
    this.render();
    await clipvilleOfficeReload();
    this.loading = false;
    if (!this.el.open) return;
    this.startEditing();
    this.say(tr('A janela mostra a versão guardada mais recente.'), 'ok');
  }

  private discard(): void {
    if (!this.dirty) return;
    this.draft = structuredClone(this.base);
    this.imported = null;
    this.say(tr('Mudanças descartadas.'), 'ok');
    this.render();
  }
}
