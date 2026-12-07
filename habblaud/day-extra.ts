// Clipville: o que muda no painel "Meu dia" do Habblaud (ui/daystats.ts), desde a 0.8.0 (etapa 6). O painel chama
// as funções daqui em pontos marcados com "Clipville", e só quando o dia traz o campo `clipville`, que a ponte monta
// em history.ts; sem ele, o painel é o do Habblaud.
// - os destaques: "Rodadas" no lugar de "Sessões" (com as que deram erro), "Pedidos" com as tarefas concluídas, os
//   tokens separados em entrada nova, relida e saída, e o custo cobrado de verdade grande, com o valor pela tabela da
//   API embaixo (um traço quando o login não lê custos no Paperclip);
// - a legenda só com "Esperando você" e "Trabalhando" (o Clipville não tem "Ocioso" nem "Esperando o shell");
// - o cartão de cada conta com as rodadas e o cobrado, sem a regra "só tokens" do Codex;
// - a linha do rodapé quando o histórico é cortado pelas últimas 1.000 rodadas.
// Licença MIT; o painel é do Habblaud (Márcio Junior). Este arquivo é da Staux.
import type { DayStats, TimedStatus } from '../../../shared/daystats';
import type { ClipvilleDayExtras } from '../../../shared/clipville-types';
import { accountCards, type AccountCard } from '../ui/daystats-model';
import { formatInt, formatTokens, formatUSD } from '../ui/format';
import { intlLocale, tr } from '../../../shared/i18n';

/** Os estados que existem no Clipville, na ordem de empilhamento do Habblaud. */
export const CV_STATUSES: readonly TimedStatus[] = ['waiting', 'working'];

/** O que só o Clipville sabe do dia (rodadas, tokens separados, custo pela tabela), ou nada fora do Clipville. */
export function dayExtras(stats: DayStats): ClipvilleDayExtras | undefined {
  return (stats as DayStats & { clipville?: ClipvilleDayExtras }).clipville;
}

export interface DayTile {
  label: string;
  value: string;
  sub: string;
  title?: string;
  status?: TimedStatus;
}

const NO_COST = 'Seu login não lê os custos no Paperclip';

/** Os quatro blocos menores dos destaques, depois do "Esperando você" (que é o do Habblaud). */
export function dayTiles(stats: DayStats, x: ClipvilleDayExtras, working: string): DayTile[] {
  const c = stats.totals.counts;
  const done = c.tasksDone;
  return [
    { label: tr('Trabalhando'), value: working, sub: tr('soma do tempo de todos os agentes'), status: 'working' },
    { label: tr('Rodadas'), value: formatInt(x.runs), sub: tr('{0} com erro', [formatInt(x.failed)]) },
    {
      label: tr('Pedidos'),
      value: formatInt(c.prompts),
      sub: `${formatInt(done)} ${done === 1 ? tr('tarefa concluída') : tr('tarefas concluídas')}`,
      title: tr('Tarefas que uma pessoa pediu no dia, criando a tarefa ou numa conversa. As etapas que um agente cria para o time não contam.'),
    },
    {
      label: 'Tokens',
      value: formatTokens(c.tokensIn + c.tokensOut),
      sub: tr('{0} entrada nova · {1} relida · {2} saída', [formatTokens(x.fresh), formatTokens(x.cached), formatTokens(c.tokensOut)]),
    },
    x.costHidden
      ? { label: tr('Custo'), value: '—', sub: tr(NO_COST), title: tr(NO_COST) }
      : {
          label: tr('Custo'),
          value: formatUSD(c.costUSD),
          sub: tr('{0} pela tabela da API', [formatUSD(x.apiUSD)]),
          title: tr('Cobrado de verdade, das rodadas pela chave de API. Embaixo, quanto as rodadas custariam pela tabela da API.'),
        },
  ];
}

/** Os cartões "Por conta": as rodadas no lugar das sessões e o cobrado de verdade (um traço sem permissão de custo). */
export function dayAccountCards(stats: DayStats, x: ClipvilleDayExtras, isCodex: (id: string) => boolean): AccountCard[] {
  const billed = new Map(stats.accounts.map((a) => [a.id, a.counts.costUSD]));
  return accountCards(stats.accounts, isCodex).map((card) => {
    const runs = x.accounts[card.id]?.runs ?? 0;
    return {
      ...card,
      sessions: runs === 1 ? tr('1 rodada') : tr('{0} rodadas', [formatInt(runs)]),
      cost: x.costHidden ? '—' : formatUSD(billed.get(card.id) ?? 0),
    };
  });
}

/** A linha do rodapé quando as últimas 1.000 rodadas não alcançam o começo do histórico (vazio quando alcançam). */
export function historyCut(x: ClipvilleDayExtras | undefined): string {
  if (!x?.historyFrom) return '';
  const [y, m, d] = x.historyFrom.split('-').map(Number);
  const date = new Intl.DateTimeFormat(intlLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d));
  return tr('O histórico vai até {0}: as rodadas mais antigas ficaram fora das últimas 1.000.', [date]);
}
