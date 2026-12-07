/** Aceita só um caminho na origem atual, mesmo depois de o navegador interpretar a URL. */
export function isOwnPage(url: string | undefined): url is string {
  return !!url && url.startsWith('/') && !url.startsWith('//') && !/[\\\u0000-\u0020\u007f]/.test(url)
    && new URL(url, location.origin).origin === location.origin;
}

/**
 * Endereço de fora que pode virar link na janela de conversa (decisão de produto, 06/12/2026): só https, sem usuário e
 * senha embutidos (o truque do "https://site-de-confiança@outro-site") e com o nome do site em letras comuns (nome
 * com letra parecida de outro alfabeto fica de fora). O texto do link é sempre o próprio endereço, então o que a
 * pessoa lê é para onde ela vai.
 */
export function isSafeExternal(url: string | undefined): url is string {
  if (!url || !/^https:\/\/\S+$/i.test(url) || /[\\\u0000-\u0020\u007f]/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') && !u.hostname.includes('xn--');
  } catch {
    return false;
  }
}

/** Tira do fim de um endereço solto no texto a pontuação que é da frase, não do endereço. */
export function trimUrl(raw: string): string {
  const count = (text: string, ch: string): number => text.split(ch).length - 1;
  let url = raw;
  while (url) {
    const last = url[url.length - 1];
    if (/[.,;:!?'"*_~]/.test(last)) url = url.slice(0, -1);
    else if (last === ')' && count(url, ')') > count(url, '(')) url = url.slice(0, -1);
    else if (last === ']' && count(url, ']') > count(url, '[')) url = url.slice(0, -1);
    else break;
  }
  return url;
}
