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
// Versão 0.10.0: o medidor de uso passa para dentro da extensão. A chave da assinatura fica no cofre do Paperclip,
// ligada à configuração da extensão por empresa (instanceConfigSchema, campo usageMeters), e o processo de fundo a lê
// na hora de medir: é a permissão nova "secrets.read-ref" (ler um segredo que a configuração da extensão aponta; o
// Paperclip só entrega os segredos ligados a ela, e só da empresa da configuração). Instalar pede o passo 4 do README.
//
// Cuidado ao mudar as permissões (capabilities): o Paperclip 2026.1117.0 recusa atualizar uma extensão que pede
// permissão nova, e a tentativa ainda a desliga. O caminho é desinstalar sem apagar os dados e instalar de novo
// (README.md, "Montar e instalar").
export default {
  id: "clipville",
  apiVersion: 1,
  version: "0.12.1",
  displayName: "Clipville",
  description:
    "Your agents' office in pixel art: who is working, on what, and who is waiting for you. Built on the Habblaud office view (MIT, Márcio Junior), wired to Paperclip data. By Staux.",
  author: "Staux",
  categories: ["ui"],
  capabilities: ["ui.page.register", "ui.sidebar.register", "ui.action.register", "plugin.state.read", "plugin.state.write", "access.members.read", "secrets.read-ref"],
  // 0.10.0: o medidor de uso. O Clipville preenche isto pela aba "Contas de IA" da janela "Configurar escritório"; dá
  // para preencher também na tela de extensões do Paperclip.
  instanceConfigSchema: {
    type: "object",
    properties: {
      usageMeters: {
        type: "array",
        title: "Usage meters",
        description:
          "Claude subscription accounts whose plan usage Clipville measures while someone has it open (one tiny Haiku request every 5 minutes per account). Each token comes from `claude setup-token` and stays in the Paperclip secret store.",
        maxItems: 10,
        items: {
          type: "object",
          required: ["connectionId", "token"],
          properties: {
            connectionId: { type: "string", title: "AI connection id", pattern: "^[A-Za-z0-9-]{1,64}$" },
            token: { type: "string", format: "secret-ref", title: "Subscription token (claude setup-token)" },
          },
        },
      },
      claudeCommand: {
        type: "string",
        title: "Claude Code program",
        description: "Optional. Without it, Clipville runs `claude` from the PATH of the Paperclip server. Otherwise, an absolute path.",
        pattern: "^(claude|/[A-Za-z0-9._/+-]{1,200})$",
      },
    },
  },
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
