// Clipville: a janela que mostra a página de um pedido de aprovação, para a pessoa ver o que está aprovando. A página
// vem do Paperclip (com o login de quem usa) e entra num quadro lacrado: sandbox vazio, ou seja, sem script, sem
// formulário, sem abrir janela, sem mexer na página de fora e com origem própria (nada lá dentro alcança o Paperclip
// nem o login). É o mesmo arquivo, byte a byte, que o Seraph publica quando o pedido é aprovado.
import { h, iconButton, setHidden, setText } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { clipvillePage } from './adapter';
import { tr } from '../../../shared/i18n';

/** Sem resposta do quadro (uma imagem de fora que não carrega), a página conta como vista depois disto. */
const SHOWN_FALLBACK_MS = 4_000;

export class PageViewer {
  readonly el: HTMLDialogElement;
  private body: HTMLElement;
  private msg: HTMLElement;
  private heading: HTMLElement;
  private frame: HTMLIFrameElement | null = null;
  private req = 0;

  constructor(root: HTMLElement) {
    const close = iconButton(ICONS.close, tr('Fechar a página'), () => this.el.close(), 'ui-icon-btn--sm');
    this.heading = h('h2', { text: tr('Página do pedido'), attrs: { id: 'cv-viewer-title' } });
    this.msg = h('p', { class: 'cv-viewer__msg', role: 'status' });
    this.body = h('div', { class: 'cv-viewer__body' }, this.msg);
    this.el = h(
      'dialog',
      { class: 'ui-dialog cv-viewer', attrs: { 'aria-labelledby': 'cv-viewer-title' } },
      h('div', { class: 'ui-dialog__head' }, this.heading, close),
      h('p', { class: 'cv-viewer__note', text: tr('Do jeito que vai ao ar. Os botões e os formulários da página ficam desligados aqui.') }),
      this.body,
    );
    // Clique no fundo (fora da janela) fecha. O teclado fica dentro da janela: sem isto, o Esc chegava antes ao atalho
    // do escritório, que fechava o painel do agente (e o cartão junto) e deixava a página aberta por cima.
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.el.close();
    });
    this.el.addEventListener('keydown', (e) => e.stopPropagation());
    this.el.addEventListener('close', () => {
      this.req++;
      this.frame?.remove();
      this.frame = null;
    });
    root.append(this.el);
  }

  /** Abre a página do anexo `id`. `onShown` roda quando ela aparece de verdade no quadro. */
  async open(id: string, title: string, onShown: () => void): Promise<void> {
    const req = ++this.req;
    setText(this.heading, title);
    setText(this.msg, tr('Carregando a página…'));
    setHidden(this.msg, false);
    this.frame?.remove();
    this.frame = null;
    if (!this.el.open) this.el.showModal();
    const r = await clipvillePage(id);
    if (req !== this.req || !this.el.open) return;
    if (!r.ok) return void setText(this.msg, r.text);
    const frame = document.createElement('iframe');
    // A trava vem antes do conteúdo: nada da página chega a rodar.
    frame.setAttribute('sandbox', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('title', title);
    frame.className = 'cv-viewer__frame';
    let shown = false;
    const show = (): void => {
      if (shown || req !== this.req) return;
      shown = true;
      setHidden(this.msg, true);
      onShown();
    };
    frame.addEventListener('load', show, { once: true });
    setTimeout(show, SHOWN_FALLBACK_MS);
    frame.srcdoc = withNoReferrer(r.html);
    this.frame = frame;
    this.body.append(frame);
  }
}

/** A página não conta a ninguém de onde foi aberta (as imagens e as letras que ela busca fora). */
function withNoReferrer(html: string): string {
  const meta = '<meta name="referrer" content="no-referrer">';
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + meta) : meta + html;
}
