// Manifesto da extensão Clipville para o Paperclip (lido pelo carregador de extensões na instalação).
// Versão 0.2.0 (04/12/2026): a página /<prefixo>/clipville (porta de entrada da tela cheia) e o botão "Clipville" na
// barra de cima do Paperclip. "ui.action.register" é só a permissão de pôr o botão na barra.
// Versão 0.6.0 (etapa 5): a configuração do escritório fica guardada no Paperclip, por empresa, pelo processo de fundo
// ("plugin.state.read" e "plugin.state.write"), e o processo de fundo confere o papel de quem grava na lista de membros
// da empresa ("access.members.read"; só o dono e o administrador gravam). O resto continua igual: a tela lê o Paperclip
// pelo navegador de quem abre, com o login dessa pessoa.
// Versão 0.7.0 (etapa 4): o boneco de cada agente, montado pelo editor, fica guardado do mesmo jeito, numa gaveta
// própria ao lado da configuração. As permissões não mudam.
// Versão 0.7.1: peças novas para o boneco (chapéu de mago, elmo, capuz, coroa e barba comprida) e as telas das versões
// anteriores em inglês. O processo de fundo passa a aceitar as peças novas; as permissões não mudam.
// Versão 0.8.0 (etapa 6): o painel "Meu dia" e a linha do tempo, montados na tela a partir do histórico do Paperclip
// lido com o login de quem abre. Nada é guardado; o processo de fundo e as permissões não mudam.
// Versão 0.8.1: a primeira publicada no GitHub. A tela é a da 0.8.0; muda a descrição, agora em inglês.
// Versão 0.8.2: no "Meu dia", o pedido feito numa conversa também conta em "Pedidos". As permissões não mudam.
// Versão 0.8.3: o contador "respostas novas" conta também a resposta numa tarefa que a pessoa pediu. As permissões não
// mudam.
// Versão 0.9.0: o cartão de uso do plano de cada conta de assinatura do Claude, lido pela tela no registro da rodada
// mais recente, e a fileira de rostos de quem está com o Clipville aberto. O processo de fundo ganha a ação "presence"
// (guarda só na memória quem avisou nos últimos 90 segundos e confere na lista de membros que é uma pessoa da empresa).
// As permissões não mudam.
// Versão 0.9.1: o medidor de uso (meter/meter.mjs, opcional, fora do Paperclip) grava os números de cada conta numa
// pasta, e o processo de fundo lê essa pasta e manda os números junto com a resposta da presença, só para quem é da
// empresa. A presença passa a contar cada aba separada. Peças novas do boneco: penteado para trás e barba grisalha.
// Ler a pasta é leitura de arquivo do próprio processo, não permissão do Paperclip: as permissões não mudam.
// Versão 0.9.2: quem não vê a conta pessoal de outra pessoa (no Paperclip, só o dono a vê) passa a ver o cartão dela
// pelo código que o agente informa, com o nome da configuração e os números do medidor. Só a tela muda; as permissões
// não mudam.
//
// Cuidado ao mudar as permissões (capabilities): o Paperclip 2026.1117.0 recusa atualizar uma extensão que pede
// permissão nova, e a tentativa ainda a desliga. O caminho é desinstalar sem apagar os dados e instalar de novo
// (README.md, "Montar e instalar").
export default {
  id: "clipville",
  apiVersion: 1,
  version: "0.9.2",
  displayName: "Clipville",
  description:
    "Your agents' office in pixel art: who is working, on what, and who is waiting for you. Built on the Habblaud office view (MIT, Márcio Junior), wired to Paperclip data. By Staux.",
  author: "Staux",
  categories: ["ui"],
  capabilities: ["ui.page.register", "ui.sidebar.register", "ui.action.register", "plugin.state.read", "plugin.state.write", "access.members.read"],
  entrypoints: {
    worker: "./dist/worker.js",
    ui: "./dist/ui",
  },
  ui: {
    slots: [
      {
        type: "page",
        id: "clipville-office",
        displayName: "Clipville",
        exportName: "ClipvillePage",
        routePath: "clipville",
      },
      {
        type: "globalToolbarButton",
        id: "clipville-toolbar",
        displayName: "Clipville",
        exportName: "ClipvilleToolbarButton",
      },
    ],
    launchers: [
      {
        id: "clipville-nav",
        displayName: "Clipville",
        placementZone: "sidebar",
        action: { type: "navigate", target: "clipville" },
      },
    ],
  },
};
