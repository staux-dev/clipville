// Clipville: a janela de ajuda ("?"). Entra no lugar da ajuda do Habblaud (ui/help.ts), que ensina a instalar
// complementos do Claude Code e a usar o terminal, coisas que não existem aqui. Mesma forma de usar que a original
// (el, open, isOpen) e os mesmos estilos.
import type { HelpSection } from '../ui/context';
import { h, iconButton } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { tr } from '../../../shared/i18n';
import { clipvilleState } from './adapter';
import creditHtml from './staux-credito.html?raw';

/** O bloco "by staux" (o prompt piscando), pronto para pôr na tela. */
export function stauxCredit(cls = ''): HTMLElement {
  const el = h('span', { class: `cv-credit${cls ? ` ${cls}` : ''}` });
  el.innerHTML = creditHtml;
  return el;
}

// As listas guardam o texto em português; tr() na hora de montar a ajuda (inglês em locale-en.ts).
const STATUS: [string, string, string][] = [
  ['working', 'Trabalhando', 'Na mesa, digitando: tem uma rodada em andamento. A linha de baixo diz em qual tarefa.'],
  ['waiting', 'Precisa de você', 'Mão levantada: fez uma pergunta ou pediu uma aprovação, e só continua depois da sua resposta. Você responde no painel dele.'],
  ['idle', 'Ocioso', 'Sem rodada agora: passeia pelo escritório e se junta aos colegas.'],
  ['cv-error', 'Com erro', 'A última rodada falhou. Aviso vermelho sobre o boneco, e o painel dele mostra o motivo. Não é pedido de decisão: é coisa para consertar.'],
  ['cv-paused', 'Pausado', 'Pausado no Paperclip: continua no mapa, com o aviso "Pausado" sobre o boneco e a linha apagada na lista. O Conversar fica desligado.'],
];

const ICONS_HELP: [string, string][] = [
  ['🚀', 'Começou uma rodada'],
  ['⌨️', 'Trabalhando numa tarefa'],
  ['✅', 'Terminou a rodada'],
  ['💬', 'Comentou na tarefa'],
  ['📌', 'Criou uma tarefa'],
  ['🔄', 'A tarefa mudou de estado'],
  ['📝', 'Escreveu um documento'],
  ['✏️', 'Revisou um documento'],
  ['📎', 'Anexou um arquivo'],
  ['📦', 'Entregou um resultado'],
  ['✋', 'Perguntou algo para você'],
  ['🗳️', 'Pediu a sua aprovação'],
  ['🙋', 'Você respondeu a pergunta (⏭️ pulou)'],
  ['👍', 'Você aprovou ou aceitou o pedido (👎 recusou)'],
  ['🔁', 'Você pediu ajuste no pedido'],
  ['⏸️', 'Foi pausado (▶️ voltou)'],
  ['⚠️', 'A rodada deu erro'],
];

const ANSWER: string[] = [
  'O Clipville lê o Paperclip com o seu login. Quando você responde um cartão, o Paperclip registra a decisão em seu nome.',
  'Pergunta, confirmação e pedido de aprovação se respondem no painel do agente, no cartão "Pergunta para você" ou "Pede a sua aprovação". A tecla P e o botão "Responder" dos avisos levam até o cartão.',
  'No pedido de aprovação com página, o "Aprovar" só acende depois que você abre a página em "Ver a página". Ela aparece do jeito que vai ao ar, com os botões dela desligados.',
  '"Pedir ajuste", "Recusar" e "Pular" escrevem a sua decisão como comentário na tarefa, em seu nome: é esse comentário que acorda o agente para ele refazer ou seguir.',
  'Agente pausado não recebe resposta: o cartão fica travado até você tirar a pausa no Paperclip, porque responder com ele pausado trava a tarefa dele.',
  'Pedido que o Clipville ainda não sabe mostrar (sugestão de tarefas, lista de caixas, confirmação de um documento) fica com o link "Abrir no Paperclip para responder".',
  'O botão Paperclip, no canto de cima, volta para a página de onde você veio.',
  // 0.9.0
  'A fileira de rostos, ao lado do botão Paperclip, mostra quem está com o Clipville aberto agora, você primeiro. Rosto acinzentado: o Clipville está aberto numa aba escondida. Quem fecha o Clipville sai da fileira em até 2 minutos. Quem está só na tela do Paperclip não aparece.',
];

const CHAT: string[] = [
  'Quer saber alguma coisa? Use Conversa. Quer pedir um trabalho? Use Nova tarefa para falar com o coordenador.',
  'Depois de criar a tarefa, a janela passa a mostrar a tarefa: o pedido, os comentários do agente e o estado dela. Os botões com o número (como STA-17) abrem as tarefas do agente na janela, e o que você escreve ali vira comentário na tarefa. Quando a tarefa termina, a resposta final fica na tela e a caixa de texto dá lugar ao aviso.',
  'Enquanto o agente trabalha na conversa ou na tarefa que a janela mostra, três pontinhos se mexem embaixo da última mensagem, no lugar onde a resposta vai aparecer. Para rever uma tarefa que já terminou, escolha-a em Tarefas fechadas, ao lado de Tarefa nova: a lista traz as 5 mais recentes do agente.',
  'Para mandar arquivos, use Anexar, arraste os arquivos para a janela ou cole uma imagem na caixa de texto. Vão até 10 arquivos de até 10 MB por envio (PDF, imagem, áudio, vídeo, texto, planilha, documento e ZIP). O agente recebe os arquivos na mesma rodada.',
  'Cada mensagem em Conversa pede uma rodada do agente e usa a cota da conta dele. A bolinha no botão Conversar conta as mensagens dele que você ainda não leu. Nova conversa começa outro assunto e mantém o histórico na tela.',
  'O contador de respostas novas, na barra de cima, conta o que você ainda não leu nas conversas e nas tarefas que você pediu (pelo Tarefa nova ou no Paperclip). Clicar nele abre a central de mensagens: uma linha para cada resposta, com quem respondeu, o estado do pedido e o começo do texto. Abrir marca como lida; para tirar da lista sem abrir, use Marcar como lida. Nada é apagado: a tarefa e a conversa continuam no Paperclip.',
  'A conversa aparece no seu chat. No Paperclip, quem tem acesso à tarefa da conversa pode ver o histórico pelo link dela. Use outro canal para informações privadas.',
  'A aprovação de uma publicação é feita no cartão de aprovação, depois de abrir a página do pedido.',
];

/** Configurar o escritório (0.6.0). Os textos desta etapa passam por tr(): têm inglês em locale-en.ts. */
const OFFICE = (): string[] => [
  tr('Na engrenagem (Configurações), o botão "Configurar escritório…" abre a janela com as abas Salas, Agentes, Contas de IA, Pessoas e Avançado. Nada muda no escritório até você clicar em Salvar.'),
  tr('Em Salas você cria, renomeia, apaga e muda a ordem das salas. Em Agentes escolhe a sala de cada agente, o cargo que aparece e quem fica escondido. Em Contas de IA dá nome, letra e cor ao selo de cada conta. Em Pessoas escolhe o nome de cada pessoa na fileira de rostos.'),
  tr('Só o dono e os administradores da empresa no Paperclip mudam o escritório. Quem tem outro papel abre a janela só para ler.'),
  tr('A configuração fica guardada no Paperclip e vale para todas as pessoas da empresa. Atualizar o Clipville não mexe nela. Em Avançado dá para exportar uma cópia, importar, voltar à configuração anterior e voltar ao padrão.'),
  tr('Para renomear uma sala direto no mapa, clique nela com o botão direito, ou no lápis ao lado do nome, no painel da sala.'),
  tr('Novo agente: você vai para a tela do Paperclip para criar o agente.'),
  tr('O agente criado no Paperclip chega na sala geral. Quem pode configurar vê o aviso "Agente novo no escritório", com o botão Escolher sala.'),
];

/** Mudar o boneco de um agente (0.7.0, etapa 4). Também com inglês em locale-en.ts. */
const CHARACTER = (): string[] => [
  tr('No painel do agente, o lápis ao lado do nome abre o editor do boneco: pele, cabelo, barba, olhos, roupa, sapatos e acessório, com a prévia do corpo inteiro.'),
  tr('Sortear tira outro boneco inteiro. Feminino e Masculino mudam o que o Sortear tira; qualquer peça continua podendo ser escolhida à mão.'),
  tr('Salvar muda o boneco no mapa na hora, e para todas as pessoas da empresa: quem já está com o escritório aberto vê a mudança em até 30 segundos. Voltar ao sorteio apaga o boneco salvo, e o agente volta ao boneco sorteado de sempre.'),
  tr('Só o dono e os administradores da empresa no Paperclip veem o lápis. O nome do agente não muda aqui: é o do Paperclip.'),
  tr('O Exportar, em Configurar escritório, leva os bonecos no arquivo. Importar um arquivo com bonecos troca os bonecos de hoje pelos do arquivo.'),
];

const TOKENS: string[] = [
  'O quadradinho colorido ao lado do nome diz de qual conta de IA o agente gasta. Passe o mouse para ver o nome da conta.',
  'No painel do agente, os tokens vêm em três períodos (hoje, 7 dias e desde o início) e três colunas: "Entrada nova" é o texto lido pela primeira vez, "Relida" é o que voltou do cache (quase sempre a maior parte, e a mais barata) e "Saída" é o que o modelo escreveu.',
  '"Pela tabela da API" é quanto as rodadas custariam sem assinatura. "Cobrado de verdade" é só o que passou por chave de API.',
  'O cartão de cada conta de assinatura do Claude, na barra de cima, mostra o uso do plano: a janela de 5 horas e a da semana, com quando cada uma renova. O número é da conta inteira (inclui o que ela usou fora do escritório). Ele vem do medidor do escritório, quando ele está ligado (em Configurar escritório, aba "Contas de IA"), ou da última rodada de um agente nessa conta; passe o mouse para ver de onde ele veio e de quando é. As contas de assinatura do Codex têm o mesmo cartão, lido no leitor de uso do Paperclip.',
];

const SOCIAL: [string, string][] = [
  ['📺', 'TV no lounge, com pipoca.'],
  ['🎮', 'Videogame no sofá ou duelo nos fliperamas, com torcida.'],
  ['🏓', 'Pingue-pongue até 5 pontos.'],
  ['☕', 'Papo na copa.'],
  ['✊', 'Jokenpô valendo moedinhas.'],
];

const SHORTCUTS: [string[], string][] = [
  [['/'], 'Buscar agente, sala ou conta'],
  [['F'], 'Seguir o agente selecionado'],
  [['T'], 'Conversar com o agente selecionado'],
  [['N'], 'Criar uma tarefa para o coordenador'],
  [['P'], 'Ir até o próximo pedido para responder'],
  // Desde a 0.8.0, com os textos do Habblaud.
  [['L'], 'Abrir ou fechar o timelapse do dia'],
  [['M'], 'Meu dia: para onde foi o tempo (trabalhando, esperando você...)'],
  [['O', '0'], 'Visão geral do prédio'],
  [['Esc'], 'Fechar a conversa ou o painel aberto'],
  [['['], 'Mostrar ou ocultar a lista da esquerda'],
  [[']'], 'Mostrar ou ocultar a atividade e a vida social'],
  [['?'], 'Abrir esta ajuda'],
  [['←', '↑', '→', '↓'], 'Mover a câmera (também W A S D)'],
  [['+', '−'], 'Aproximar e afastar'],
];

/** `items` já traduzidos (as listas daqui passam por `trList`; OFFICE() e CHARACTER() já devolvem traduzido). */
const list = (items: string[]): HTMLElement => h('ul', { class: 'ui-help__list' }, ...items.map((text) => h('li', { text })));
const trList = (items: string[]): string[] => items.map((text) => tr(text));
const legend = (items: [string, string][], cls = 'ui-icon-legend'): HTMLElement =>
  h('ul', { class: cls }, ...items.map(([icon, text]) => h('li', {}, h('span', { class: 'ui-icon-legend__icon', text: icon, attrs: { 'aria-hidden': 'true' } }), h('span', { text: tr(text) }))));

export class HelpDialog {
  readonly el: HTMLDialogElement;

  constructor() {
    const close = iconButton(ICONS.close, tr('Fechar ajuda'), () => this.el.close(), 'ui-icon-btn--sm');
    const statusList = h(
      'ul',
      { class: 'ui-legend' },
      ...STATUS.map(([s, label, text]) => h('li', {}, h('span', { class: `ui-status-dot is-${s}`, attrs: { 'aria-hidden': 'true' } }), h('strong', { text: tr(label) }), h('span', { text: tr(text) }))),
    );
    const shortcuts = h(
      'dl',
      { class: 'ui-shortcuts' },
      ...SHORTCUTS.flatMap(([k, text]) => [h('dt', {}, h('span', { class: 'ui-keys' }, ...k.map((key) => h('kbd', { class: 'ui-kbd', text: key })))), h('dd', { text: tr(text) })]),
    );
    const habblaud = h('a', { class: 'cv-link', text: 'Habblaud', attrs: { href: 'https://github.com/marmottajr/habblaud', target: '_blank', rel: 'noopener noreferrer' } });

    this.el = h(
      'dialog',
      { class: 'ui-dialog ui-help cv-help', attrs: { 'aria-labelledby': 'ui-help-title' } },
      h('div', { class: 'ui-dialog__head' }, h('h2', { text: tr('Como ler o escritório'), attrs: { id: 'ui-help-title' } }), close),
      h(
        'div',
        { class: 'ui-dialog__body' },
        h('section', { class: 'ui-help__intro' }, h('p', { text: tr('Cada sala é uma equipe do Paperclip e cada boneco é um agente. O que o boneco faz no mapa conta, na hora, o que o agente está fazendo no Paperclip.') })),
        h('section', {}, h('h3', { text: tr('O que cada estado quer dizer') }), statusList),
        h('section', {}, h('h3', { text: tr('Onde se responde') }), list(trList(ANSWER))),
        h('section', {}, h('h3', { text: tr('Conversar e pedir trabalho') }), list(trList(CHAT))),
        h('section', {}, h('h3', { text: tr('Configurar o escritório') }), list(OFFICE())),
        h('section', {}, h('h3', { text: tr('Mudar o boneco de um agente') }), list(CHARACTER())),
        h('section', {}, h('h3', { text: tr('Atividades') }), legend(ICONS_HELP)),
        h('section', {}, h('h3', { text: tr('Contas e tokens') }), list(trList(TOKENS))),
        h(
          'section',
          { class: 'ui-help__shell' },
          h('h3', { text: tr('Vida social') }),
          h('p', {
            class: 'ui-help__lead',
            text: tr('Quem está sem rodada se junta aos colegas. É só enfeite do mapa: não gasta token e não mexe no Paperclip. As partidas e as apostas aparecem na janela "Vida social", ao lado da atividade (em tela estreita, entram na própria lista de atividade).'),
          }),
          legend(SOCIAL, 'ui-shell-legend'),
        ),
        h(
          'section',
          {},
          h('h3', { text: tr('Controles') }),
          list(trList([
            'Arraste o escritório para mover a câmera e use a rolagem do mouse (ou pinça) para dar zoom.',
            'Clique em um boneco ou em uma sala para ver os detalhes; duplo clique aproxima a câmera.',
            'Passe o mouse sobre um boneco para ver o que ele está fazendo.',
          ])),
          shortcuts,
        ),
        h(
          'section',
          { class: 'cv-help__credits' },
          h('p', { class: 'cv-help__brand' }, h('strong', { text: clipvilleState.version }), stauxCredit()),
          h(
            'p',
            { class: 'ui-help__lead' },
            ...tr('A tela do escritório é a do {0} 1.0.3, de Márcio Junior, e os dados vêm do Paperclip, da Paperclip AI. Os dois são distribuídos com a licença MIT, e os avisos de autoria deles acompanham o Clipville.')
              .split('{0}')
              .flatMap((part, i) => (i === 0 ? [part] : [habblaud, part])),
          ),
        ),
      ),
    );
    // Clique no fundo (fora do conteúdo) fecha.
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.el.close();
    });
  }

  /** `section` existe só para ter a mesma forma da ajuda do Habblaud (lá ela rola até "Contas e uso" ou "Codex"). */
  open(_section?: HelpSection): void {
    if (!this.el.open) this.el.showModal();
  }

  get isOpen(): boolean {
    return this.el.open;
  }
}
