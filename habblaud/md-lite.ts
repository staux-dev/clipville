// Clipville: Markdown simples (o resumo e os detalhes que os agentes escrevem nos pedidos) montado como elementos da
// página, sem innerHTML: nenhum texto vindo de um agente vira HTML. Cobre parágrafos, quebras de linha, listas (com
// - * + ou numeradas), títulos (#), citação (>), linha (---), **negrito**, *itálico* e `código`. Nos cartões, link vira
// o texto dele seguido do endereço entre parênteses, sem ser clicável: o cartão não leva a pessoa para fora. Na janela
// de conversa (paperclipLinks), endereço https de fora vira link que abre em outra aba, e o texto do link é sempre o
// próprio endereço, nunca um rótulo escrito pelo agente (decisão de produto, 06/12/2026).
import { h } from '../ui/dom';
import { isOwnPage, isSafeExternal, trimUrl } from './paperclip-link';

const INLINE =
  /\*\*(.+?)\*\*|__(.+?)__|`([^`\n]+)`|!?\[([^\]\n]*)\]\(([^)\s]+)\)|\*(?![\s*])(.+?)(?<![\s*])\*|(?<![\p{L}\p{N}_])_(?![\s_])(.+?)(?<![\s_])_(?![\p{L}\p{N}_])|<(https:\/\/[^\s<>]+)>|(?<![\p{L}\p{N}_/])(https:\/\/[^\s<>"`]+)|\n/gu;

/** Link para um endereço de fora: o texto é o endereço, e ele abre em outra aba, sem contar à página de onde veio. */
function external(url: string): HTMLElement {
  return h('a', { class: 'cv-link cv-link--ext', text: url, attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } });
}

/** Uma linha de texto com a formatação de dentro (negrito, itálico, código, link, quebra). */
function inline(text: string, paperclipLinks: boolean): Node[] {
  const out: Node[] = [];
  let last = 0;
  INLINE.lastIndex = 0;
  for (let m = INLINE.exec(text); m; m = INLINE.exec(text)) {
    if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
    if (m[1] !== undefined || m[2] !== undefined) out.push(h('strong', { text: m[1] ?? m[2] }));
    else if (m[3] !== undefined) out.push(h('code', { text: m[3] }));
    else if (m[4] !== undefined) {
      const [, , , , label, url] = m;
      // Imagem nunca é carregada: na conversa, a do próprio Paperclip (um anexo) vira link para abrir; fora dela, só o nome.
      if (m[0].startsWith('!')) out.push(paperclipLinks && isOwnPage(url) ? h('a', { class: 'cv-link', text: label || 'imagem', attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } }) : document.createTextNode(label));
      else if (paperclipLinks && isOwnPage(url)) out.push(h('a', { class: 'cv-link', text: label || url, attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } }));
      else if (paperclipLinks && isSafeExternal(url)) {
        if (label && label !== url) out.push(document.createTextNode(`${label} (`), external(url), document.createTextNode(')'));
        else out.push(external(url));
      }
      else out.push(document.createTextNode(label === url ? label : `${label} (${url})`));
    }
    else if (m[6] !== undefined || m[7] !== undefined) out.push(h('em', { text: m[6] ?? m[7] }));
    else if (m[8] !== undefined) out.push(paperclipLinks && isSafeExternal(m[8]) ? external(m[8]) : document.createTextNode(m[0]));
    else if (m[9] !== undefined) {
      // Endereço solto no texto: a pontuação do fim é da frase e volta para o texto.
      const url = paperclipLinks ? trimUrl(m[9]) : '';
      if (isSafeExternal(url)) {
        out.push(external(url));
        INLINE.lastIndex = m.index + url.length;
      } else out.push(document.createTextNode(m[9]));
    }
    else out.push(h('br'));
    last = INLINE.lastIndex;
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  return out;
}

/** O texto em Markdown, pronto para pôr na tela. */
export function markdown(src: string, cls = 'cv-md', paperclipLinks = false): HTMLElement {
  const root = h('div', { class: cls });
  const inLine = (text: string): Node[] => inline(text, paperclipLinks);
  let para: string[] = [];
  let list: HTMLElement | null = null;
  let item: HTMLElement | null = null;
  const endPara = (): void => {
    if (para.length) root.append(h('p', {}, ...inLine(para.join('\n'))));
    para = [];
  };
  const endList = (): void => {
    list = null;
    item = null;
  };
  const listOf = (tag: 'ul' | 'ol', start?: string): HTMLElement => {
    if (!list || list.tagName.toLowerCase() !== tag) {
      list = tag === 'ol' && start && start !== '1' ? h('ol', { attrs: { start } }) : h(tag);
      root.append(list);
    }
    return list;
  };
  let code: string[] | null = null;
  const endCode = (): void => {
    if (code) root.append(h('pre', {}, h('code', { text: code.join('\n') })));
    code = null;
  };
  for (const raw of src.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (code) {
      if (/^\s{0,3}```\s*$/.test(line)) endCode();
      else code.push(raw);
      continue;
    }
    if (paperclipLinks && /^\s{0,3}```[^`]*$/.test(line)) {
      endPara();
      endList();
      code = [];
      continue;
    }
    if (!line.trim()) {
      endPara();
      endList();
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line))) {
      endPara();
      endList();
      root.append(h('p', { class: 'cv-md__h' }, h('strong', {}, ...inLine(m[1]))));
    } else if ((m = /^\s*[-*+]\s+(.*)$/.exec(line)) && !/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      endPara();
      item = h('li', {}, ...inLine(m[1]));
      listOf('ul').append(item);
    } else if ((m = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line))) {
      endPara();
      item = h('li', {}, ...inLine(m[2]));
      listOf('ol', m[1]).append(item);
    } else if ((m = /^\s*>\s?(.*)$/.exec(line))) {
      endPara();
      endList();
      root.append(h('blockquote', {}, ...inLine(m[1])));
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      endPara();
      endList();
      root.append(h('hr'));
    } else if (item && /^\s/.test(raw)) {
      // Linha recuada logo depois de um item: continuação dele.
      item.append(document.createTextNode(' '), ...inLine(line.trim()));
    } else {
      endList();
      para.push(line.trim());
    }
  }
  endPara();
  endCode();
  return root;
}

/**
 * O começo de um texto em Markdown, sem a formatação e numa linha só, até `max` letras: a resposta de um agente na lista
 * da central de mensagens (0.13.0). Passa pelo mesmo leitor da conversa, então nada vira HTML aqui também.
 */
export function plainText(src: string, max: number): string {
  // Linha que só separa o título de uma tabela do resto ("|---|---|") não diz nada; nas outras, a barra vira um ponto. De
  // um link fica só o texto dele: aqui não há onde clicar, e o endereço tomaria o lugar da frase.
  const lines = src.slice(0, 4_000).replace(/!?\[([^\]\n]+)\]\([^)\s]+\)/g, '$1').split('\n').flatMap((raw) => {
    const line = raw.trim();
    if (/^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$/.test(line)) return [];
    return line.length > 1 && line.startsWith('|') && line.endsWith('|') ? [line.slice(1, -1).split('|').map((cell) => cell.trim()).join(' · ')] : [raw];
  });
  const root = markdown(lines.join('\n'), 'cv-md', true);
  for (const br of root.querySelectorAll('br')) br.replaceWith(' ');
  // Um título ou um item de lista quase nunca termina com ponto: sem um sinal no meio, ele se misturaria à frase seguinte.
  const text = Array.from(root.querySelectorAll('p, li, blockquote, pre'), (el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    .reduce((out, part) => (out ? `${out}${/[.!?:;,…]$/.test(out) ? '' : ' ·'} ${part}` : part), '');
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : text;
}
