// Clipville: os textos da tela do Habblaud que mudam aqui. Na montagem este arquivo vira shared/clipville-texts.ts,
// e a função tr() (shared/i18n.ts) passa todo texto por clipvilleText() antes de procurar a tradução.
//
// Duas regras, nesta ordem:
// 1. Se o texto de origem (em português, exatamente como está no código do Habblaud) está em TEXTS, vale o daqui.
//    São as frases que falam de terminal, de servidor do Habblaud ou de sessão do Claude Code, coisas que não existem
//    no Clipville. Desde a 0.7.1, o texto daqui também passa pelo dicionário: o inglês dele fica em locale-en.ts.
// 2. Em todo o resto, a palavra "Habblaud" vira "Clipville" na saída (o nome aparece em dezenas de frases).

const TEXTS: Readonly<Record<string, string>> = {
  // Barra de cima
  'Salas abertas (uma por projeto)': 'Salas do escritório',
  'Agentes no escritório (principais e subagentes)': 'Agentes no escritório, contando os pausados',
  'Agentes processando um pedido agora': 'Agentes com uma rodada em andamento agora',
  'Agentes esperando sua resposta no terminal': 'Agentes esperando a sua decisão: uma pergunta ou um pedido de aprovação',
  'Recebendo eventos do servidor em tempo real': 'Lendo o Paperclip a cada 5 segundos',
  'Sem conexão com o servidor do Habblaud': 'Sem conexão com o Paperclip',
  'Feed de atividade ( ] )': 'Atividade e vida social ( ] )',
  // Abertura e avisos de conexão
  'O servidor do Habblaud não responde. Confira se ele está rodando (npm run dev ou npm start); seguimos tentando.':
    'O Paperclip não responde. Seguimos tentando.',
  'Não foi possível conectar ao servidor do Habblaud. Tentando de novo…': 'Não foi possível ler o Paperclip. Tentando de novo…',
  'Sem conexão com o servidor do Habblaud há algum tempo. O escritório mostra o último estado conhecido.':
    'Sem conexão com o Paperclip há algum tempo. O escritório mostra o último estado conhecido.',
  'O servidor do Habblaud não responde. Confira se ele está rodando (npm run dev ou npm start).': 'O Paperclip não responde.',
  'Abra o Claude Code em qualquer projeto{0} e veja seu agente chegar.': 'Nenhum agente para mostrar. Crie os agentes no Paperclip e eles aparecem aqui.',
  'Abra o Claude Code{0} ou o Codex em qualquer projeto e veja seu agente chegar.': 'Nenhum agente para mostrar. Crie os agentes no Paperclip e eles aparecem aqui.',
  // Notificação do navegador e balão de quem espera
  'Habblaud — precisa de você': 'Clipville: precisa de você',
  'Responder no terminal': 'Responder no Paperclip',
  // Responder pelo Clipville (contador da barra de cima, tecla P, botão Responder dos avisos)
  '1 pedido (permissão ou pergunta) dá': '1 pedido (pergunta ou aprovação) dá',
  '{0} pedidos (permissões ou perguntas) dão': '{0} pedidos (perguntas ou aprovações) dão',
  'Nenhum pedido de permissão ou pergunta para responder agora.': 'Nenhuma pergunta ou aprovação para responder agora.',
  'Responder pelo escritório (aprovar, recusar ou responder a pergunta)': 'Responder pelo Clipville (responder a pergunta, aprovar, pedir ajuste ou recusar)',
  // Lista da esquerda
  'Buscar agente, projeto ou conta': 'Buscar agente, sala ou conta',
  'Nenhuma sessão aberta no momento.': 'Nenhum agente no escritório agora.',
  // Estados
  'Aguardando instruções': 'Sem tarefa agora',
  'Agente principal': 'Agente',
  // Painel do agente
  'Este agente já saiu do escritório.': 'Este agente não está mais no escritório.',
  'Custo estimado': 'Custo',
  'Copiar caminho': 'Copiar o nome',
  // "Meu dia" (0.8.0): os números vêm do histórico do Paperclip, não de uma gravação do próprio Clipville; e o
  // escritório é dividido em salas, não em projetos. O cabeçalho "Sala" da tabela entra pelo remendo ("Projeto" aparece
  // também em outras telas).
  '“Esperando você” é o tempo de mão levantada no escritório (permissão, pergunta ou escolha). ':
    '"Trabalhando" é o tempo das rodadas. "Esperando você" é o tempo em que uma pergunta, uma confirmação ou um pedido de aprovação de um agente ficou sem resposta. ',
  'O Habblaud só conta o que acontece enquanto ele está rodando.':
    'Os números vêm do histórico do Paperclip: contam também o que aconteceu com o Clipville fechado.',
  'Ainda não há tempo registrado hoje. Os números aparecem assim que algum agente trabalhar com o Habblaud aberto.':
    'Ainda não houve rodada nem espera hoje.',
  'Nada registrado neste dia.': 'Nenhuma rodada nem espera neste dia.',
  'Por projeto': 'Por sala',
  'Nenhum projeto com tempo neste dia.': 'Nenhuma sala com tempo neste dia.',
  'Tempo de agentes por projeto': 'Tempo de agentes por sala',
  // Linha do tempo (0.8.0): ela sai do mesmo histórico do "Meu dia", lido no Paperclip.
  'Nada gravado ainda: o Habblaud grava o escritório enquanto está ligado. Volte daqui a pouco.':
    'Nada para reproduzir ainda: os dias aparecem aqui depois da primeira rodada.',
  'Não foi possível buscar a linha do tempo no servidor.': 'Não foi possível ler a linha do tempo no Paperclip.',
  // Configurações
  'Os textos das atividades vêm do servidor: seguem HABBLAUD_LANG ou o idioma do sistema onde o Habblaud roda (o inglês, só com HABBLAUD_LANG=en).':
    'Os textos próprios do Clipville existem em português e em inglês. Em espanhol e em francês, eles ficam em português.',
};

/** O texto de origem trocado pelo do Clipville, ou null quando ele não muda. */
export function clipvilleText(src: string): string | null {
  return Object.prototype.hasOwnProperty.call(TEXTS, src) ? TEXTS[src] : null;
}

/** O nome do produto na saída de qualquer texto. */
export function clipvilleBrand(text: string): string {
  return text.includes('Habblaud') ? text.replace(/Habblaud/g, 'Clipville') : text;
}
