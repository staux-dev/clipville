// Clipville: as peças pequenas que a janela de conversa (chat-window.ts) e a central de mensagens (inbox.ts) dividem.
// Saíram de chat-window.ts na 0.13.0, sem mudar.
import type { ClipvilleRequest } from '../../../shared/clipville-types';
import { tr } from '../../../shared/i18n';
import { h } from '../ui/dom';

/** "12 s", "4 min". */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`;
}

/** Três pontinhos que se mexem: o agente trabalhando, ou a mensagem subindo. Só enfeite; o texto ao lado diz o quê. */
export function dots(): HTMLElement {
  return h('span', { class: 'cv-dots', attrs: { 'aria-hidden': 'true' } }, h('i'), h('i'), h('i'));
}

/** 0.12.0: a frase de um pedido seu ("Bilbo está trabalhando na STA-110, uma etapa do seu pedido STA-104, há 4 min."). */
export function requestText(r: ClipvilleRequest, now: number): string {
  const who = r.who || tr('Um agente');
  const since = r.at ? elapsed(now - r.at) : '';
  switch (r.state) {
    case 'step':
      return since ? tr('{0} está trabalhando na {1}, uma etapa do seu pedido {2}, há {3}.', [who, r.stepRef ?? '', r.ref, since])
        : tr('{0} está trabalhando na {1}, uma etapa do seu pedido {2}.', [who, r.stepRef ?? '', r.ref]);
    case 'self':
      return since ? tr('{0} está trabalhando no seu pedido {1}, há {2}.', [who, r.ref, since]) : tr('{0} está trabalhando no seu pedido {1}.', [who, r.ref]);
    case 'queued':
      return r.stepRef ? tr('Seu pedido {0} está na fila: {1} começa a {2} quando puder.', [r.ref, who, r.stepRef])
        : tr('Seu pedido {0} está na fila: {1} começa quando puder.', [r.ref, who]);
    case 'waiting':
      return r.stepRef ? tr('Seu pedido {0} espera uma resposta sua: {1} perguntou na {2}. O cartão está no painel de {1}.', [r.ref, who, r.stepRef])
        : tr('Seu pedido {0} espera uma resposta sua. O cartão está no painel de {1}.', [r.ref, who]);
    case 'done':
      return tr('Seu pedido {0} foi concluído.', [r.ref]);
    case 'cancelled':
      return tr('Seu pedido {0} foi cancelado.', [r.ref]);
    default:
      return tr('Seu pedido {0} está aberto, e ninguém trabalha nele neste momento.', [r.ref]);
  }
}
