// Clipville: todos os textos do Clipville em inglês. Mesmo formato do dicionário do Habblaud (shared/locales/en.ts):
// chave = o texto em português, exatamente como passado a tr(); valor = o inglês, com as mesmas lacunas {0}, {1}. Na
// montagem, o main.ts junta este dicionário ao do Habblaud quando o idioma é o inglês, e a entrada daqui vale quando os
// dois têm a mesma chave (são duas: "Recusar" e "Recusado", marcadas abaixo).
// Até a 0.7.0 só estavam aqui os textos da etapa 5 (configurar o escritório) e da etapa 4 (os bonecos). Desde a 0.7.1
// estão também os das versões anteriores (painel do agente, cartões, conversa, avisos, ajuda), os textos do Habblaud
// trocados em texts.ts e as peças novas do boneco. Os textos do editor que já existem no Habblaud ("Editar personagem",
// "Sortear", "Personagem salvo: {0}.") vêm do dicionário dele.
// Os comentários que o Clipville escreve no Paperclip em nome de quem responde (ex.: "Pedi ajuste no pedido...") saem no
// idioma da tela dessa pessoa. Espanhol e francês: sem entrada, o texto fica em português, como o resto do Clipville.
export const CLIPVILLE_EN: Readonly<Record<string, string>> = {
  // Configurações e janela "Configurar escritório"
  Mapa: 'Map',
  'Configurar escritório': 'Configure office',
  'Configurar escritório…': 'Configure office…',
  'Salas, agentes e contas de IA': 'Rooms, agents and AI accounts',
  'Vale para todas as pessoas da empresa.': 'Applies to everyone in the company.',
  'Partes da configuração': 'Configuration sections',
  Salas: 'Rooms',
  Agentes: 'Agents',
  'Contas de IA': 'AI accounts',
  Avançado: 'Advanced',
  'Fechar (Esc)': 'Close (Esc)',
  Descartar: 'Discard',
  'Fechar sem salvar': 'Close without saving',
  'Fechar sem salvar? As mudanças desta janela se perdem.': 'Close without saving? The changes in this window will be lost.',
  'Continuar editando': 'Keep editing',
  'Só o dono ou um administrador da empresa muda o escritório. Esta janela está aberta só para ler.':
    'Only the company owner or an admin can change the office. This window is read-only for you.',
  'Outra pessoa mudou o escritório enquanto você editava. Recarregue para ver a versão nova; as suas mudanças desta janela se perdem.':
    'Someone else changed the office while you were editing. Reload to see the new version; your changes in this window will be lost.',
  'Outra pessoa mudou o escritório. A janela já mostra a versão nova.': 'Someone else changed the office. The window already shows the new version.',
  'Lendo a configuração do escritório…': 'Reading the office configuration…',
  'Não consegui ler a configuração do escritório. Feche a janela e tente de novo daqui a pouco.':
    "Couldn't read the office configuration. Close the window and try again in a moment.",
  'Gravando…': 'Saving…',
  'Escritório salvo.': 'Office saved.',
  'Mudanças descartadas.': 'Changes discarded.',
  'A janela mostra a versão guardada mais recente.': 'The window shows the latest saved version.',
  '(sem nome)': '(no name)',

  // Aba Salas
  'As salas aparecem no prédio nesta ordem. Quem não está em nenhuma sala fica na sala geral, a última da lista.':
    'Rooms appear in the building in this order. Agents who are in no room stay in the general room, the last one on the list.',
  'Nome da sala nova': 'New room name',
  'Nova sala': 'New room',
  'Nome da sala {0}': 'Name of room {0}',
  'Nome da sala geral': 'General room name',
  'Subir a sala {0}': 'Move room {0} up',
  'Descer a sala {0}': 'Move room {0} down',
  Apagar: 'Delete',
  'Apagar a sala {0}': 'Delete room {0}',
  'Apagar a sala {0}?': 'Delete room {0}?',
  'Apagar a sala': 'Delete room',
  vazia: 'empty',
  '{0} agente': '{0} agent',
  '{0} agentes': '{0} agents',
  'Sala geral': 'General room',
  'Sala geral: fica quem não está em nenhuma outra sala. Não dá para apagar, e ela só aparece no mapa quando tem alguém.':
    "General room: agents who are in no other room stay here. It can't be deleted, and it only shows on the map when someone is in it.",
  'Até {0} salas, cada uma com um nome diferente, de 1 a {1} letras. Uma sala vazia aparece no mapa, vazia.':
    'Up to {0} rooms, each with a different name of 1 to {1} characters. An empty room shows on the map, empty.',
  'O escritório já tem {0} salas, o limite.': 'The office already has {0} rooms, the limit.',
  'Sala {0} criada. Ela vai para o mapa quando você salvar.': 'Room {0} created. It goes on the map when you save.',
  'Sala {0} apagada. O mapa muda quando você salvar.': 'Room {0} deleted. The map changes when you save.',
  'O agente desta sala vai para a sala {0}.': 'The agent in this room will move to the {0} room.',
  'Os {0} agentes desta sala vão para a sala {1}.': 'The {0} agents in this room will move to the {1} room.',
  'A sala precisa de um nome': 'The room needs a name',
  'O nome da sala passa de {0} letras.': 'The room name is longer than {0} characters.',
  'Já existe uma sala com esse nome.': 'There is already a room with this name.',
  'Esta sala não está mais no escritório.': 'This room is no longer in the office.',

  // Aba Agentes
  'Esconder programas sem IA': 'Hide programs without AI',
  'Programas que não usam IA (como o que publica as páginas aprovadas) ficam fora do mapa.':
    "Programs that don't use AI (like the one that publishes approved pages) stay off the map.",
  'Todos os agentes da empresa no Paperclip, inclusive os escondidos. O cargo em branco usa o que está no Paperclip.':
    "All of the company's agents in Paperclip, hidden ones included. A blank title uses the one in Paperclip.",
  'Nenhum agente nesta empresa ainda.': 'No agents in this company yet.',
  Sala: 'Room',
  'Sala de {0}': "{0}'s room",
  '{0} (sala geral)': '{0} (general room)',
  Cargo: 'Title',
  'Cargo de {0} no escritório': "{0}'s title in the office",
  'Aparece no escritório': 'Shows in the office',
  'programa sem IA': 'program without AI',
  pausado: 'paused',
  'Escondido pela chave "Esconder programas sem IA", lá em cima.': 'Hidden by the "Hide programs without AI" switch, at the top.',

  // Aba Contas de IA
  'O quadradinho colorido ao lado do nome de cada agente diz em qual conta de IA ele roda. Aqui você escolhe o nome, a letra e a cor de cada conta. Em branco, a tela monta o nome sozinha com o que o Paperclip informa.':
    "The colored square next to each agent's name tells which AI account it runs on. Here you choose each account's name, letter and color. Left blank, the screen builds the name from what Paperclip reports.",
  'Nenhuma conexão de IA para mostrar: os agentes não usam conexão do Paperclip, ou o seu login não pode ver as conexões.':
    "No AI connection to show: the agents don't use a Paperclip connection, or your login can't see the connections.",
  'Nome na tela': 'Name on screen',
  'Nome na tela da conta {0}': 'On-screen name for account {0}',
  Letra: 'Letter',
  'Letra do selo da conta {0}': 'Badge letter for account {0}',
  Cor: 'Color',
  'Cor da conta {0}': 'Color for account {0}',
  'Cor automática': 'Automatic color',
  assinatura: 'subscription',
  'chave de API': 'API key',
  'de {0}': "{0}'s",
  'no Paperclip: {0}': 'in Paperclip: {0}',

  // Aba Avançado
  Exportar: 'Export',
  Importar: 'Import',
  'Voltar à configuração anterior': 'Restore previous configuration',
  'Voltar ao padrão': 'Reset to default',
  'Configuração guardada no Paperclip: versão {0}, gravada em {1}.': 'Configuration saved in Paperclip: version {0}, saved on {1}.',
  'Nada guardado ainda: vale a configuração padrão do Clipville.': "Nothing saved yet: Clipville's default configuration applies.",
  'Baixa a configuração inteira e os bonecos dos agentes num arquivo: serve de cópia de segurança e para levar tudo para outra instalação.':
    "Downloads the whole configuration and the agents' characters as a file: use it as a backup and to take everything to another installation.",
  'Lê um arquivo exportado, confere e mostra o que muda. Só grava quando você clicar em Salvar.':
    'Reads an exported file, checks it and shows what changes. It only saves when you click Save.',
  'Traz de volta a configuração de antes da última gravação.': 'Brings back the configuration from before the last save.',
  'Ainda não há configuração anterior guardada.': 'There is no previous configuration saved yet.',
  'Apaga a configuração da empresa e volta ao padrão: nenhuma sala criada, todos os agentes na sala geral.':
    "Deletes the company's configuration and goes back to the default: no rooms, all agents in the general room.",
  'Ficam só no arquivo, sem botão nesta janela: quem recebe tarefa nova pela janela de conversa (orders), a regra de publicar do cartão de aprovação (publish), o sorteio feminino ou masculino de quem ainda não tem boneco salvo (looks) e o botão Novo agente (createAgent). Para mudar: Exportar, editar o arquivo e Importar.':
    'Only in the file, with no button in this window: who receives new tasks from the chat window (orders), the publish rule of the approval card (publish), the feminine or masculine randomizing for agents without a saved character (looks) and the New agent button (createAgent). To change them: Export, edit the file and Import.',
  'Arquivo importado (falta salvar):': 'Imported file (not saved yet):',
  '{0}, {1}, {2}, {3}, regra de publicar: {4}.': '{0}, {1}, {2}, {3}, publish rule: {4}.',
  '{0} sala': '{0} room',
  '{0} salas': '{0} rooms',
  '{0} agente com sala': '{0} agent with a room',
  '{0} agentes com sala': '{0} agents with a room',
  '{0} conta': '{0} account',
  '{0} contas': '{0} accounts',
  '{0} pessoa com nome': '{0} person with a name',
  '{0} pessoas com nome': '{0} people with a name',
  muda: 'changes',
  'não muda': 'unchanged',
  'Atenção: a regra de publicar muda. O cartão de aprovação passa a mostrar o endereço {0}.': 'Attention: the publish rule changes. The approval card will show the address {0}.',
  'Atenção: a regra de publicar muda. Sem ela, nenhum pedido de aprovação conta como publicar uma página.':
    'Attention: the publish rule changes. Without it, no approval request counts as publishing a page.',
  'Campos que o Clipville não conhece e deixou de fora: {0}.': 'Fields Clipville does not know and left out: {0}.',
  'Campos que o Clipville não conhece e deixou de fora: {0} e mais {1}.': 'Fields Clipville does not know and left out: {0} and {1} more.',
  'Arquivo {0} baixado.': 'File {0} downloaded.',
  'Arquivo {0} baixado, com as mudanças desta janela que ainda não foram salvas.': "File {0} downloaded, with this window's changes that haven't been saved yet.",
  'Arquivo lido. Confira as abas e clique em Salvar para gravar.': 'File read. Check the tabs and click Save to store it.',
  'O arquivo é igual à configuração guardada: não há o que salvar.': 'The file is the same as the saved configuration: there is nothing to save.',
  'As mudanças desta janela que não foram salvas se perdem.': "This window's unsaved changes will be lost.",
  'Trazer de volta a configuração de antes da última gravação? A de agora fica guardada como a anterior.':
    'Bring back the configuration from before the last save? The current one is kept as the previous one.',
  'Voltar à anterior': 'Restore previous',
  'A configuração anterior voltou.': 'The previous configuration is back.',
  'Apagar a configuração da empresa e voltar ao padrão? Todas as salas somem e todos os agentes vão para a sala geral. A configuração de agora fica guardada como a anterior.':
    "Delete the company's configuration and go back to the default? All rooms disappear and all agents go to the general room. The current configuration is kept as the previous one.",
  'O escritório voltou ao padrão.': 'The office is back to the default.',
  'Os bonecos continuam como estão.': 'The characters stay as they are.',
  'O arquivo não traz bonecos: os bonecos de hoje continuam como estão.': "The file has no characters: today's characters stay as they are.",
  '{0} boneco no arquivo: ao salvar, ele substitui os bonecos de hoje.': "{0} character in the file: when you save, it replaces today's characters.",
  '{0} bonecos no arquivo: ao salvar, eles substituem os bonecos de hoje.': "{0} characters in the file: when you save, they replace today's characters.",
  'Nenhum boneco no arquivo: ao salvar, os bonecos de hoje voltam ao sorteio.': "No characters in the file: when you save, today's characters go back to random.",
  'Escritório e bonecos salvos.': 'Office and characters saved.',
  'Bonecos salvos.': 'Characters saved.',
  'A configuração foi salva, mas os bonecos não.': 'The configuration was saved, but the characters were not.',
  'Não consegui falar com o Paperclip para gravar os bonecos. Clique em Salvar para tentar de novo.':
    "Couldn't reach Paperclip to save the characters. Click Save to try again.",

  // Resultados da gravação (adapter.ts)
  'Só o dono ou um administrador da empresa muda o escritório': 'Only the company owner or an admin can change the office',
  'Outra pessoa mudou o escritório enquanto você editava': 'Someone else changed the office while you were editing',
  'Não há configuração anterior guardada.': 'There is no previous configuration saved.',
  'Seu login venceu. Recarregue a página para entrar de novo.': 'Your login expired. Reload the page to sign in again.',
  'Não consegui falar com o Paperclip. Nada foi gravado; tente de novo.': "Couldn't reach Paperclip. Nothing was saved; try again.",
  'Não consegui ler a configuração do escritório': "Couldn't read the office configuration",
  'O escritório aparece com a configuração padrão até a leitura voltar.': 'The office shows the default configuration until reading works again.',
  'Pedido sem a versão de partida.': 'Request without the starting version.',

  // Escritório reorganizado e agente novo (ui.ts)
  'O escritório foi reorganizado': 'The office was reorganized',
  'O escritório foi reorganizado por outra pessoa': 'The office was reorganized by someone else',
  'O escritório foi reorganizado. Recarregue a página para ver as salas no lugar novo.': 'The office was reorganized. Reload the page to see the rooms in their new places.',
  'O escritório foi reorganizado por outra pessoa. Recarregue a página para ver as salas no lugar novo.':
    'The office was reorganized by someone else. Reload the page to see the rooms in their new places.',
  Recarregar: 'Reload',
  'Agente novo no escritório: {0} está na sala {1}.': 'New agent in the office: {0} is in the {1} room.',
  'Agentes novos no escritório: {0} estão na sala {1}.': 'New agents in the office: {0} are in the {1} room.',
  'Escolher sala': 'Choose room',
  'Agora não': 'Not now',

  // Botão "Novo agente" e renomear sala no mapa (remendo do Habblaud)
  'Novo agente: você vai para a tela do Paperclip para criar o agente.': "New agent: you'll go to Paperclip's screen to create the agent.",
  'Enter salva · Esc cancela': 'Enter saves · Esc cancels',

  // Ajuda
  'Configurar o escritório': 'Configuring the office',
  'Na engrenagem (Configurações), o botão "Configurar escritório…" abre a janela com as abas Salas, Agentes, Contas de IA, Pessoas e Avançado. Nada muda no escritório até você clicar em Salvar.':
    'In the gear (Settings), the "Configure office…" button opens the window with the Rooms, Agents, AI accounts, People and Advanced tabs. Nothing changes in the office until you click Save.',
  'Em Salas você cria, renomeia, apaga e muda a ordem das salas. Em Agentes escolhe a sala de cada agente, o cargo que aparece e quem fica escondido. Em Contas de IA dá nome, letra e cor ao selo de cada conta. Em Pessoas escolhe o nome de cada pessoa na fileira de rostos.':
    "In Rooms you create, rename, delete and reorder rooms. In Agents you choose each agent's room, the title shown and who stays hidden. In AI accounts you give each account's badge a name, letter and color. In People you choose each person's name in the row of faces.",
  'Só o dono e os administradores da empresa no Paperclip mudam o escritório. Quem tem outro papel abre a janela só para ler.':
    "Only the company's owner and admins in Paperclip can change the office. Anyone with another role opens the window read-only.",
  'A configuração fica guardada no Paperclip e vale para todas as pessoas da empresa. Atualizar o Clipville não mexe nela. Em Avançado dá para exportar uma cópia, importar, voltar à configuração anterior e voltar ao padrão.':
    "The configuration is stored in Paperclip and applies to everyone in the company. Updating Clipville doesn't touch it. In Advanced you can export a copy, import, restore the previous configuration and reset to the default.",
  'Para renomear uma sala direto no mapa, clique nela com o botão direito, ou no lápis ao lado do nome, no painel da sala.':
    "To rename a room right on the map, right-click it, or click the pencil next to its name in the room's panel.",
  'O agente criado no Paperclip chega na sala geral. Quem pode configurar vê o aviso "Agente novo no escritório", com o botão Escolher sala.':
    'An agent created in Paperclip arrives in the general room. Whoever can configure sees the "New agent in the office" notice, with the Choose room button.',
  'Mudar o boneco de um agente': "Changing an agent's character",
  'No painel do agente, o lápis ao lado do nome abre o editor do boneco: pele, cabelo, barba, olhos, roupa, sapatos e acessório, com a prévia do corpo inteiro.':
    "In the agent's panel, the pencil next to the name opens the character editor: skin, hair, beard, eyes, clothes, shoes and accessory, with a full-body preview.",
  'Sortear tira outro boneco inteiro. Feminino e Masculino mudam o que o Sortear tira; qualquer peça continua podendo ser escolhida à mão.':
    'Randomize picks a whole new character. Feminine and Masculine change what Randomize picks; any piece can still be chosen by hand.',
  'Salvar muda o boneco no mapa na hora, e para todas as pessoas da empresa: quem já está com o escritório aberto vê a mudança em até 30 segundos. Voltar ao sorteio apaga o boneco salvo, e o agente volta ao boneco sorteado de sempre.':
    'Save changes the character on the map right away, for everyone in the company: whoever already has the office open sees the change within 30 seconds. Back to random deletes the saved character, and the agent goes back to its usual random character.',
  'Só o dono e os administradores da empresa no Paperclip veem o lápis. O nome do agente não muda aqui: é o do Paperclip.':
    "Only the company's owner and admins in Paperclip see the pencil. The agent's name doesn't change here: it is the one in Paperclip.",
  'O Exportar, em Configurar escritório, leva os bonecos no arquivo. Importar um arquivo com bonecos troca os bonecos de hoje pelos do arquivo.':
    "Export, in Configure office, puts the characters in the file. Importing a file with characters replaces today's characters with the ones in the file.",

  // Editor do boneco (remendo do Habblaud, etapa 4)
  Feminino: 'Feminine',
  Masculino: 'Masculine',
  'Jeito do sorteio': 'Randomize style',
  'Muda o que o Sortear tira. Qualquer peça continua podendo ser escolhida à mão.': 'Changes what Randomize picks. Any piece can still be chosen by hand.',
  'Vale para todos: quem abrir este escritório vê o agente com este boneco.': 'Applies to everyone: whoever opens this office sees the agent with this character.',

  // Gravação do boneco (adapter.ts)
  'Agente desconhecido: ele saiu do escritório?': 'Unknown agent: did it leave the office?',
  'O escritório já tem {0} bonecos salvos. Volte algum ao sorteio antes de salvar outro.':
    'The office already has {0} saved characters. Send one back to random before saving another.',
  'Não consegui salvar o boneco. Tente de novo.': "Couldn't save the character. Try again.",

  // Conferência da configuração (office-format.js): as frases que o processo de fundo e a tela devolvem
  'Falta a versão do formato ("version": 1).': 'The format version is missing ("version": 1).',
  'Esta configuração é de outra versão do formato ({0}); o Clipville lê a versão 1.': 'This configuration is from another format version ({0}); Clipville reads version 1.',
  'A configuração passa de {0} KB.': 'The configuration is larger than {0} KB.',
  'A lista de salas está num formato que o Clipville não entende.': "The room list is in a format Clipville doesn't understand.",
  'São {0} salas; o limite é {1}.': 'There are {0} rooms; the limit is {1}.',
  'A sala {0} está num formato que o Clipville não entende.': "Room {0} is in a format Clipville doesn't understand.",
  'A identificação da sala {0} precisa ter de 1 a 40 letras minúsculas, números ou hífens.': 'The ID of room {0} must have 1 to 40 lowercase letters, numbers or hyphens.',
  'A sala {0} precisa de um nome.': 'Room {0} needs a name.',
  'O nome da sala {0} passa de {1} letras.': 'The name of room {0} is longer than {1} characters.',
  'Duas salas têm a mesma identificação ({0}).': 'Two rooms have the same ID ({0}).',
  'Duas salas têm o mesmo nome ({0}).': 'Two rooms have the same name ({0}).',
  'A sala {0} tem {1} agentes; o limite é {2}.': 'Room {0} has {1} agents; the limit is {2}.',
  'Os agentes da sala {0} estão num formato que o Clipville não entende.': "The agents of room {0} are in a format Clipville doesn't understand.",
  'Um agente da lista tem mais de {0} letras no nome ou no código.': 'An agent on the list has more than {0} characters in its name or ID.',
  'O nome da sala geral precisa ter de 1 a {0} letras.': 'The general room name must have 1 to {0} characters.',
  'A sala geral tem o mesmo nome que outra sala ({0}).': 'The general room has the same name as another room ({0}).',
  'São {0} agentes escondidos; o limite é {1}.': 'There are {0} hidden agents; the limit is {1}.',
  'A lista de agentes escondidos está num formato que o Clipville não entende.': "The hidden agents list is in a format Clipville doesn't understand.",
  'O campo {0} só aceita true ou false.': 'The {0} field only accepts true or false.',
  'Os cargos estão num formato que o Clipville não entende.': "The titles are in a format Clipville doesn't understand.",
  'São {0} cargos; o limite é {1}.': 'There are {0} titles; the limit is {1}.',
  'Um cargo é de um agente com nome ou código fora do tamanho (1 a {0} letras).': 'A title belongs to an agent whose name or ID is out of range (1 to {0} characters).',
  'O cargo de {0} está num formato que o Clipville não entende.': "The title of {0} is in a format Clipville doesn't understand.",
  'O cargo de {0} passa de {1} letras.': 'The title of {0} is longer than {1} characters.',
  'As contas de IA estão num formato que o Clipville não entende.': "The AI accounts are in a format Clipville doesn't understand.",
  'São {0} contas; o limite é {1}.': 'There are {0} accounts; the limit is {1}.',
  'A conta {0} está num formato que o Clipville não entende.': "Account {0} is in a format Clipville doesn't understand.",
  'A conta {0} precisa dizer a conexão (match), com até {1} letras.': 'Account {0} must name the connection (match), with up to {1} characters.',
  'O nome da conta {0} está num formato que o Clipville não entende.': "The name of account {0} is in a format Clipville doesn't understand.",
  'O nome da conta {0} passa de {1} letras.': 'The name of account {0} is longer than {1} characters.',
  'A letra do selo da conta {0} precisa ter 1 ou 2 letras.': 'The badge letter of account {0} must have 1 or 2 characters.',
  'A cor da conta {0} precisa estar no formato #rrggbb.': 'The color of account {0} must be in the #rrggbb format.',
  'Quem recebe tarefa nova (orders) está num formato que o Clipville não entende.': "Who receives new tasks (orders) is in a format Clipville doesn't understand.",
  'São {0} agentes em orders.to; o limite é {1}.': 'There are {0} agents in orders.to; the limit is {1}.',
  'São {0} pessoas em orders.byUser; o limite é {1}.': 'There are {0} people in orders.byUser; the limit is {1}.',
  'A regra de publicar precisa ter a ação (até 60 letras minúsculas, números ou _) e um endereço https:// de até 300 letras.':
    'The publish rule needs the action (up to 60 lowercase letters, numbers or _) and an https:// address of up to 300 characters.',
  'O visual dos agentes (looks) está num formato que o Clipville não entende.': "The agents' looks are in a format Clipville doesn't understand.",
  'São {0} agentes em looks; o limite é {1}.': 'There are {0} agents in looks; the limit is {1}.',
  'O visual de {0} só aceita "f" ou "m".': 'The look of {0} only accepts "f" or "m".',
  'O arquivo não é uma configuração do Clipville.': 'The file is not a Clipville configuration.',
  'A configuração está num formato que o Clipville não entende.': "The configuration is in a format Clipville doesn't understand.",

  // Conferência do boneco (character-format.js): {0} é o agente
  'O boneco de {0} está num formato que o Clipville não entende.': "{0}'s character is in a format Clipville doesn't understand.",
  'O boneco de {0} tem um campo que o Clipville não conhece ({1}).': "{0}'s character has a field Clipville doesn't know ({1}).",
  'A semente do boneco de {0} precisa ser um número inteiro de 0 a 4294967295.': "The seed of {0}'s character must be a whole number from 0 to 4294967295.",
  'O sorteio do boneco de {0} só aceita "f" ou "m".': 'The randomize style of {0}\'s character only accepts "f" or "m".',
  'As peças do boneco de {0} estão num formato que o Clipville não entende.': "The pieces of {0}'s character are in a format Clipville doesn't understand.",
  'O boneco de {0} tem uma peça que o Clipville não conhece ({1}).': "{0}'s character has a piece Clipville doesn't know ({1}).",
  'No boneco de {0}, a peça {1} não aceita o valor {2}.': "In {0}'s character, the {1} piece doesn't accept the value {2}.",
  'No boneco de {0}, a cor da peça {1} precisa estar no formato #rrggbb.': "In {0}'s character, the color of the {1} piece must be in the #rrggbb format.",
  'Os bonecos estão num formato que o Clipville não entende.': "The characters are in a format Clipville doesn't understand.",
  'São {0} bonecos; o limite é {1}.': 'There are {0} characters; the limit is {1}.',
  'Um boneco é de um agente com código fora do tamanho (1 a {0} letras).': 'A character belongs to an agent whose ID is out of range (1 to {0} characters).',

  // ------------------------------------------------------------------ desde a 0.7.1: os textos das versões anteriores

  // Painel do agente (agent-extra.ts) e nomes das contas de IA (adapter.ts)
  '{0} mensagens não lidas': '{0} unread messages',
  'Abrir no Paperclip para responder': 'Open in Paperclip to answer',
  'Ver o agente no Paperclip': 'View the agent in Paperclip',
  'Entrada nova': 'New input',
  'Texto que o modelo leu pela primeira vez': 'Text the model read for the first time',
  Relida: 'Cache read',
  'Texto relido do cache: é a maior parte e custa bem menos': "Text read again from the cache: it's most of it and costs much less",
  Saída: 'Output',
  'Texto que o modelo escreveu': 'Text the model wrote',
  Conversar: 'Chat',
  'Conversar, {0} mensagens não lidas': 'Chat, {0} unread messages',
  'Conversar com {0}. Cada mensagem usa uma rodada. (T)': 'Chat with {0}. Each message uses a run. (T)',
  'Este agente não está mais no escritório.': 'This agent is no longer in the office.',
  // "{0}" é um dos motivos de espera, abaixo ("answer a question on STA-3").
  'Ele espera você {0}. A resposta é dada no Paperclip.': "It's waiting for you to {0}. The answer is given in Paperclip.",
  'Ele espera uma resposta sua, dada no Paperclip.': "It's waiting for your answer, given in Paperclip.",
  'Com erro': 'Failed',
  '(deu erro)': '(failed)',
  'As últimas 1000 rodadas custariam {0} pela tabela da API.': 'The last 1000 runs would cost {0} at API prices.',
  'Desde o início, as rodadas custariam {0} pela tabela da API.': 'Since the start, the runs would cost {0} at API prices.',
  'Cobrado de verdade: {0}, das rodadas pela chave de API. O resto saiu da assinatura.':
    'Actually charged: {0}, from the runs on the API key. The rest came out of the subscription.',
  'Nada foi cobrado à parte: tudo saiu da assinatura.': 'Nothing was charged separately: everything came out of the subscription.',
  'Última rodada': 'Last run',
  'Ainda não rodou': "Hasn't run yet",
  'Rodando há': 'Running for',
  'Duração da última rodada': 'Last run duration',
  '7 dias': '7 days',
  'Desde o início': 'All time',
  'Assinatura {0}': '{0} subscription',
  // {0} é o plano, {1} é a dona ou o dono da conta.
  'Assinatura {0} de {1}': "{1}'s {0} subscription",
  'API da OpenAI': 'OpenAI API',
  'API da Anthropic': 'Anthropic API',

  // Estado das tarefas, papéis e o que o agente faz agora (adapter.ts)
  'na fila': 'queued',
  'a fazer': 'to do',
  'em revisão': 'in review',
  bloqueada: 'blocked',
  cancelada: 'cancelled',
  Diretoria: 'Leadership',
  Pesquisa: 'Research',
  Estratégia: 'Strategy',
  Design: 'Design',
  Revisão: 'Review',
  Engenharia: 'Engineering',
  Tarefa: 'Task',
  'Na fila para a {0}': 'Queued for {0}',
  'Na fila': 'Queued',
  'Trabalhando na {0}': 'Working on {0}',
  'Respondendo a você': 'Replying to you',
  'Respondendo a outra pessoa': 'Replying to someone else',
  'O Paperclip não registrou o motivo.': "Paperclip didn't record the reason.",
  'A última rodada deu erro': 'The last run failed',
  'Pausado no Paperclip': 'Paused in Paperclip',
  'Sem tarefa agora': 'No task right now',
  'Ainda não trabalhou': "Hasn't worked yet",
  // Motivos de espera: completam "It's waiting for you to {0}" e "{0} needs you: {1}".
  'responder perguntas': 'answer questions',
  'responder perguntas na {0}': 'answer questions on {0}',
  'responder uma pergunta na {0}': 'answer a question on {0}',
  'confirmar um pedido': 'confirm a request',
  'confirmar um pedido na {0}': 'confirm a request on {0}',
  'ver um pedido': 'look at a request',
  'ver um pedido na {0}': 'look at a request on {0}',
  'aprovar uma publicação': 'approve a publication',
  'aprovar um pedido': 'approve a request',
  responder: 'respond',
  'Agente pausado: responder agora travaria a tarefa dele. Tire a pausa no Paperclip e volte aqui para responder.':
    'Agent paused: answering now would lock its task. Unpause it in Paperclip and come back here to answer.',

  // Atividade e avisos (adapter.ts)
  'Um agente': 'An agent',
  'O Paperclip': 'Paperclip',
  Você: 'You',
  'Outra pessoa': 'Someone else',
  'Outro agente': 'Another agent',
  'Respondeu a você': 'Replied to you',
  'Respondeu a outra pessoa': 'Replied to someone else',
  'Você mandou uma mensagem': 'You sent a message',
  'Fez uma pergunta na conversa': 'Asked a question in the chat',
  'Começou a trabalhar na {0}': 'Started working on {0}',
  'Começou uma rodada': 'Started a run',
  'Terminou a rodada na {0}': 'Finished the run on {0}',
  'Terminou a rodada': 'Finished the run',
  '{0} comentou na {1}': '{0} commented on {1}',
  '{0} comentou na tarefa': '{0} commented on the task',
  'Comentou na {0}': 'Commented on {0}',
  'Comentou na tarefa': 'Commented on the task',
  '{0} criou a {1}': '{0} created {1}',
  '{0} criou a tarefa': '{0} created the task',
  'Criou a {0}': 'Created {0}',
  'Criou a tarefa': 'Created the task',
  'Escreveu: {0}': 'Wrote: {0}',
  'um documento': 'a document',
  'Revisou: {0}': 'Revised: {0}',
  'Anexou {0}': 'Attached {0}',
  'um arquivo': 'a file',
  'Entregou um resultado na {0}': 'Delivered a result on {0}',
  'Entregou um resultado na tarefa': 'Delivered a result on the task',
  'Perguntou algo para você na {0}': 'Asked you something on {0}',
  'Perguntou algo para você na tarefa': 'Asked you something on the task',
  '{0} respondeu a pergunta na {1}': '{0} answered the question on {1}',
  '{0} respondeu a pergunta': '{0} answered the question',
  '{0} pulou a pergunta na {1}': '{0} skipped the question on {1}',
  '{0} pulou a pergunta': '{0} skipped the question',
  '{0} aceitou o pedido na {1}': '{0} accepted the request on {1}',
  '{0} aceitou o pedido': '{0} accepted the request',
  '{0} recusou o pedido na {1}': '{0} declined the request on {1}',
  '{0} recusou o pedido': '{0} declined the request',
  'Pediu a sua aprovação': 'Asked for your approval',
  '{0} aprovou o pedido': '{0} approved the request',
  '{0} pediu ajuste no pedido': '{0} requested changes to the request',
  'Foi pausado no Paperclip': 'Was paused in Paperclip',
  'Voltou da pausa': 'Resumed',
  '{0} respondeu': '{0} replied',
  '{0} respondeu na {1}': '{0} replied on {1}',
  '{0}: a última rodada deu erro': '{0}: the last run failed',
  '{0} precisa de você: {1}': '{0} needs you: {1}',
  '{0} terminou a rodada': '{0} finished the run',
  'Não disponível no Clipville.': 'Not available in Clipville.',
  'Indisponível no Clipville por enquanto: use o Paperclip.': 'Not available in Clipville yet: use Paperclip.',

  // Cartões de pergunta, confirmação e aprovação (answer-card.ts, attachment-view.ts, adapter.ts)
  Pergunta: 'Question',
  Confirmação: 'Confirmation',
  'Pedido de aprovação': 'Approval request',
  'O endereço de publicação deste pedido está fora do padrão. Responda no Paperclip.':
    "This request's publishing address is outside the expected pattern. Answer it in Paperclip.",
  'Este pedido publica uma página, mas não diz qual (falta o anexo). Responda no Paperclip.':
    "This request publishes a page but doesn't say which one (the attachment is missing). Answer it in Paperclip.",
  'Ver a página': 'View the page',
  vista: 'seen',
  'Página do pedido:': 'Request page:',
  'Página do pedido': 'Request page',
  'Pedido feito às {0}': 'Requested at {0}',
  '+1 pedido deste agente na fila, depois deste': '+1 more request from this agent in the queue after this one',
  '+{0} pedidos deste agente na fila, depois deste': '+{0} more requests from this agent in the queue after this one',
  'Pede uma confirmação': 'Asks for a confirmation',
  'Pede para publicar': 'Asks to publish',
  'Pede a sua aprovação': 'Asks for your approval',
  Riscos: 'Risks',
  'Recomendação do agente': "Agent's recommendation",
  'Onde a página vai ficar': 'Where the page will be published',
  Sim: 'Yes',
  Não: 'No',
  Aprovar: 'Approve',
  'Aprovar e publicar': 'Approve and publish',
  'Pedir ajuste…': 'Request changes…',
  'Pedir ajuste': 'Request changes',
  'Pular…': 'Skip…',
  Pular: 'Skip',
  'Recusar…': 'Reject…',
  // Estas duas trocam o inglês do Habblaud ("Deny" e "Denied", do botão de permissão do terminal, que o Clipville não
  // mostra): aqui são a recusa de um pedido de aprovação.
  Recusar: 'Reject',
  Recusado: 'Rejected',
  'Devolver ao agente para refazer, com uma nota sua': 'Send it back to the agent to redo, with a note from you',
  'Não responder agora: o agente segue com a recomendação dele': "Don't answer now: the agent goes ahead with its recommendation",
  'Recusar o pedido (o agente fica sabendo)': 'Reject the request (the agent is told)',
  'Responder que não, com um motivo se quiser': 'Answer no, with a reason if you want',
  'Abrir o pedido no Paperclip': 'Open the request in Paperclip',
  'Abrir a {0} no Paperclip': 'Open {0} in Paperclip',
  'Abrir a tarefa no Paperclip': 'Open the task in Paperclip',
  '(opcional)': '(optional)',
  'Resposta para: {0}': 'Answer to: {0}',
  'Responder "{0}".': 'Answer "{0}".',
  'Responder "{0}"': 'Answer "{0}"',
  'Escreva o motivo: ele vai para o agente.': 'Write the reason: it goes to the agent.',
  'Ver de novo': 'View again',
  'Responda as perguntas obrigatórias (no "Outro", escreva a resposta)': 'Answer the required questions (for "Other", write the answer)',
  'Abra a página antes: o "Aprovar" acende depois que você a vê': 'Open the page first: "Approve" lights up after you see it',
  'Aprovar: a página vai para o ar': 'Approve: the page goes live',
  'Aprovar o pedido': 'Approve the request',
  'Responder que sim': 'Answer yes',
  'O "Aprovar" acende depois que você abre a página e vê o que está aprovando.':
    '"Approve" lights up after you open the page and see what you\'re approving.',
  'Este pedido não tem página para ver: confira o resumo antes de aprovar.': 'This request has no page to view: check the summary before approving.',
  'Pular a pergunta: o agente segue com a recomendação dele. O Clipville avisa ele por um comentário na tarefa.':
    'Skip the question: the agent goes ahead with its recommendation. Clipville tells it with a comment on the task.',
  'Motivo (opcional, vai para o agente)': 'Reason (optional, goes to the agent)',
  'O motivo é opcional e vai para o agente.': 'The reason is optional and goes to the agent.',
  'Motivo (vai para o agente)': 'Reason (goes to the agent)',
  'O que ajustar? A nota vai para o agente como comentário na tarefa, e ele refaz e pede de novo.':
    'What should change? The note goes to the agent as a comment on the task, and it redoes the work and asks again.',
  'Ex.: troque o prazo para 3 semanas': 'E.g.: change the deadline to 3 weeks',
  'Recusar o pedido. O agente fica sabendo por um comentário na tarefa, com o motivo, se você escrever um.':
    'Reject the request. The agent is told with a comment on the task, including the reason if you write one.',
  'Fechar a página': 'Close the page',
  'Do jeito que vai ao ar. Os botões e os formulários da página ficam desligados aqui.':
    "Exactly as it will go live. The page's buttons and forms are turned off here.",
  'Carregando a página…': 'Loading the page…',
  'Este pedido já foi respondido (talvez pelo Paperclip). A tela se atualiza em instantes.':
    'This request has already been answered (maybe in Paperclip). The screen will update in a moment.',
  'O Paperclip não deixou você responder este pedido. Responda pelo Paperclip.': "Paperclip didn't let you answer this request. Answer it in Paperclip.",
  'O Paperclip recusou a resposta ("{0}"). Confira e tente de novo, ou responda pelo Paperclip.':
    'Paperclip rejected the answer ("{0}"). Check it and try again, or answer in Paperclip.',
  'O Paperclip recusou a resposta. Confira e tente de novo, ou responda pelo Paperclip.':
    'Paperclip rejected the answer. Check it and try again, or answer in Paperclip.',
  'O Paperclip respondeu com erro ({0}). Tente de novo em instantes, ou responda pelo Paperclip.':
    'Paperclip returned an error ({0}). Try again in a moment, or answer in Paperclip.',
  'Não consegui falar com o Paperclip. Confira a conexão e tente de novo.': "Couldn't reach Paperclip. Check the connection and try again.",
  'Esta resposta já foi enviada.': 'This answer has already been sent.',
  'Escreva o que ajustar: a nota vai para o agente.': 'Write what should change: the note goes to the agent.',
  'Ajuste pedido': 'Changes requested',
  'Essa resposta não cabe num pedido de aprovação.': "That answer doesn't fit an approval request.",
  'Responda ao menos uma pergunta, ou use "Pular".': 'Answer at least one question, or use "Skip".',
  'Resposta enviada': 'Answer sent',
  'Pergunta pulada': 'Question skipped',
  '"{0}" enviado': '"{0}" sent',
  'Escreva o motivo: este pedido só aceita a recusa com um motivo.': 'Write the reason: this request only accepts a "no" with a reason.',
  'Essa resposta não cabe neste cartão.': "That answer doesn't fit this card.",
  '{0}: {1} vai ler e continuar.': '{0}: {1} will read it and continue.',
  '{0}, mas {1} não foi acordado: comente na tarefa, no Paperclip, para ele continuar.':
    "{0}, but {1} wasn't woken up: comment on the task in Paperclip so it continues.",
  // Comentários que o Clipville escreve no Paperclip em nome de quem respondeu (adapter.ts)
  'Pedi ajuste no pedido de aprovação {0} pelo Clipville:': 'I requested changes to approval request {0} through Clipville:',
  'Recusei o pedido de aprovação {0} pelo Clipville.': 'I rejected approval request {0} through Clipville.',
  'Motivo: {0}': 'Reason: {0}',
  'Respondi o cartão de perguntas {0} pelo Clipville.': 'I answered question card {0} through Clipville.',
  'Pulei o cartão de perguntas {0} pelo Clipville. Siga com a sua recomendação.':
    'I skipped question card {0} through Clipville. Go ahead with your recommendation.',
  'Aceitei o pedido de confirmação {0} pelo Clipville.': 'I accepted confirmation request {0} through Clipville.',
  'Recusei o pedido de confirmação {0} pelo Clipville.': 'I declined confirmation request {0} through Clipville.',
  'Arquivos do pedido:': 'Files for the request:',

  // Conversa, tarefa nova e comentário (chat-window.ts, adapter.ts)
  'O chat com agentes está desligado neste Paperclip.': 'Chat with agents is turned off in this Paperclip.',
  'Agente pausado. Tire a pausa no Paperclip e volte.': 'Agent paused. Unpause it in Paperclip and come back.',
  imagem: 'image',
  arquivo: 'file',
  'Mensagens da conversa': 'Chat messages',
  'Destino do texto': 'Where the text goes',
  'Ver pergunta': 'See the question',
  'Nova conversa': 'New chat',
  Mensagem: 'Message',
  'Arquivos que vão junto': 'Files to send',
  'Fechar conversa (Esc)': 'Close chat (Esc)',
  'O agente começa do zero. O histórico fica na tela.': 'The agent starts from scratch. The history stays on screen.',
  'Começar nova conversa': 'Start a new chat',
  'Voltar para a conversa': 'Back to the chat',
  'Até {0} arquivos de até 10 MB cada. Também dá para arrastar os arquivos para a janela ou colar uma imagem na caixa de texto.':
    'Up to {0} files of up to 10 MB each. You can also drag files into the window or paste an image into the text box.',
  Conversa: 'Chat',
  'Abrir uma tarefa': 'Open a task',
  'Abrir a {0} nesta janela: {1}': 'Open {0} in this window: {1}',
  'Tarefa nova': 'New task',
  'Reabrir uma tarefa fechada nesta janela': 'Reopen a closed task in this window',
  'Tarefas fechadas': 'Closed tasks',
  // Todo aviso de login vencido começa com o inglês de "Seu login venceu": a janela de conversa reconhece o aviso por
  // esse começo.
  'Seu login venceu': 'Your login expired',
  'Seu login venceu. Recarregue a página.': 'Your login expired. Reload the page.',
  'Seu login venceu: recarregue a página.': 'Your login expired: reload the page.',
  'Seu login venceu: recarregue a página e responda de novo.': 'Your login expired: reload the page and answer again.',
  'Seu login venceu. Recarregue a página para entrar de novo; o escritório mostra o último estado que ele leu.':
    'Your login expired. Reload the page to sign in again; the office shows the last state it read.',
  // {1} é o estado da tarefa fechada ("completed", "cancelled").
  'A {0} foi {1}.': '{0} was {1}.',
  'A {0} está com {1} agora. Para comentar, use o Paperclip.': '{0} is assigned to {1} now. To comment, use Paperclip.',
  'A {0} está sem responsável agora. Para comentar, use o Paperclip.': '{0} has no assignee now. To comment, use Paperclip.',
  'Em outra rodada': 'In another run',
  'Esperando uma resposta': 'Waiting for an answer',
  Livre: 'Available',
  'Conversa completa no Paperclip': 'Full chat in Paperclip',
  '{0} pediu sua aprovação nesta tarefa. Ver no painel': '{0} asked for your approval on this task. See it in the panel',
  '{0} fez uma pergunta nesta tarefa. Ver no painel': '{0} asked a question on this task. See it in the panel',
  '{0} fez uma pergunta. Ver no painel': '{0} asked a question. See it in the panel',
  'Comentário na {0}': 'Comment on {0}',
  'Comentário na tarefa': 'Comment on the task',
  'Criar tarefa para {0}': 'Create a task for {0}',
  Comentar: 'Comment',
  'Cada envio usa uma rodada do agente.': "Each send uses one of the agent's runs.",
  'Tarefa nova não está disponível para este agente.': "New task isn't available for this agent.",
  '{0} não respondeu. A rodada deu erro.': "{0} didn't reply. The run failed.",
  'Respondendo há {0}': 'Replying for {0}',
  'Na fila. O agente está ocupado na {0} e responde quando terminar.': "Queued. The agent is busy on {0} and will reply when it's done.",
  'Na fila. O agente responde quando puder.': 'Queued. The agent will reply when it can.',
  Enviada: 'Sent',
  'Não enviada.': 'Not sent.',
  '{0} está trabalhando nesta tarefa há {1}.': '{0} has been working on this task for {1}.',
  'Na fila: {0} começa esta tarefa quando puder.': 'Queued: {0} will start this task when it can.',
  'Abrir {0} no Paperclip': 'Open {0} in Paperclip',
  'Carregando a tarefa…': 'Loading the task…',
  'A tarefa ainda não tem mensagens.': 'The task has no messages yet.',
  'Carregando conversa…': 'Loading the chat…',
  'A conversa começa quando você envia uma mensagem.': 'The chat starts when you send a message.',
  'Mensagens da {0}': 'Messages on {0}',
  'Mensagens da tarefa': 'Task messages',
  'Abrir no Paperclip': 'Open in Paperclip',
  'Título da tarefa: {0}': 'Task title: {0}',
  'A primeira linha vira o título da tarefa.': 'The first line becomes the task title.',
  'Os arquivos vão junto do pedido.': 'The files go with the request.',
  'Seu comentário vai para a {0}.': 'Your comment goes to {0}.',
  '{0} lê quando terminar a rodada atual.': '{0} will read it after the current run.',
  '{0} lê em instantes.': '{0} will read it in a moment.',
  'Agora não dá para anexar aqui.': "Attaching isn't available here right now.",
  // Motivos de um arquivo recusado: entram em "Didn't attach {0}." como "nome (motivo)".
  'esse tipo de arquivo não é aceito': "this file type isn't accepted",
  'o arquivo está vazio': 'the file is empty',
  'passa de 10 MB': "it's over 10 MB",
  'cada envio leva até {0} arquivos': 'each send takes up to {0} files',
  'Não anexei {0}.': "Didn't attach {0}.",
  'Sobre a {0}': 'About {0}',
  'Seu pedido': 'Your request',
  'Pedido de {0}': 'Request from {0}',
  'Enviando o arquivo…': 'Uploading the file…',
  'Enviando os arquivos ({0} de {1})…': 'Uploading the files ({0} of {1})…',
  'Tarefa {0} criada para {1}.': 'Task {0} created for {1}.',
  'Tarefa {0} criada para {1}, com {2}.': 'Task {0} created for {1}, with {2}.',
  'Comentário enviado na {0}.': 'Comment sent on {0}.',
  '1 arquivo': '1 file',
  '{0} arquivos': '{0} files',
  'O Paperclip não deixou anexar {0} com o seu login.': "Paperclip didn't let your login attach {0}.",
  'O Paperclip limitou os envios. Aguarde um pouco e tente de novo.': 'Paperclip is limiting sends. Wait a little and try again.',
  'O Paperclip recusou {0} ("{1}"). Tire o arquivo e tente de novo.': 'Paperclip rejected {0} ("{1}"). Remove the file and try again.',
  'O Paperclip recusou {0}. Tire o arquivo e tente de novo.': 'Paperclip rejected {0}. Remove the file and try again.',
  'A conexão caiu enquanto {0} subia.': 'The connection dropped while {0} was uploading.',
  'O Paperclip não permitiu esta ação com o seu login.': "Paperclip didn't allow this action with your login.",
  'O Paperclip não encontrou este item. Confira se ele ainda está aberto.': "Paperclip couldn't find this item. Check that it's still open.",
  'A tarefa está pausada no Paperclip.': 'The task is paused in Paperclip.',
  'O Paperclip recusou a operação. Confira o destino e o texto.': 'Paperclip rejected the operation. Check the destination and the text.',
  'Não consegui falar com o Paperclip. Tente de novo quando a conexão voltar.': "Couldn't reach Paperclip. Try again when the connection is back.",
  'O agente não está mais no escritório.': 'The agent is no longer in the office.',
  'Mande no máximo {0} arquivos de cada vez.': 'Send at most {0} files at a time.',
  'O arquivo {0} não pode ir (tipo, tamanho ou arquivo vazio). Tire o arquivo e tente de novo.':
    "The file {0} can't be sent (type, size or empty file). Remove it and try again.",
  'Escreva o pedido: a primeira linha vira o título.': 'Write the request: the first line becomes the title.',
  'Escreva uma mensagem ou anexe um arquivo.': 'Write a message or attach a file.',
  'O texto passou de 20.000 caracteres.': 'The text is over 20,000 characters.',
  'Não consegui preparar o envio. Recarregue a página.': "Couldn't prepare the send. Reload the page.",
  'Nova conversa iniciada.': 'New chat started.',
  'Mensagem enviada com {0}.': 'Message sent with {0}.',
  'Mensagem enviada.': 'Message sent.',
  'Escreva um pedido de até 20.000 caracteres.': 'Write a request of up to 20,000 characters.',
  'Tarefa nova é com o coordenador.': 'New tasks go to the coordinator.',
  'Esta tarefa deixou de estar aberta para este agente. Escolha outra tarefa.': 'This task is no longer open for this agent. Choose another task.',
  'Você comentou na {0}, com {1}.': 'You commented on {0}, with {1}.',
  'Você comentou na {0}.': 'You commented on {0}.',
  'Esta tarefa não está disponível aqui.': "This task isn't available here.",
  'O pedido aponta para um anexo inválido. Veja pelo Paperclip.': 'The request points to an invalid attachment. View it in Paperclip.',
  'O Paperclip não entregou a página (erro {0}). Veja pelo Paperclip.': "Paperclip didn't deliver the page (error {0}). View it in Paperclip.",
  'O anexo não é uma página (HTML). Veja pelo Paperclip.': "The attachment isn't a page (HTML). View it in Paperclip.",
  'A página tem mais de 5 MB. Veja pelo Paperclip.': 'The page is over 5 MB. View it in Paperclip.',
  'A página está vazia.': 'The page is empty.',
  'Não consegui ler a página no Paperclip. Tente de novo.': "Couldn't read the page in Paperclip. Try again.",

  // Barra de cima, avisos e vida social (ui.ts)
  'Partidas e apostas dos bonecos': "Characters' games and bets",
  'As partidas e as apostas dos bonecos aparecem aqui. É só enfeite: não gasta token.':
    "The characters' games and bets show up here. It's just decoration: it uses no tokens.",
  'Recolher a atividade e a vida social ( ] )': 'Collapse the activity and social life ( ] )',
  'Abrir a atividade e a vida social ( ] )': 'Open the activity and social life ( ] )',
  'Nova tarefa': 'New task',
  'Criar uma tarefa para o coordenador (N)': 'Create a task for the coordinator (N)',
  'com erro': 'failed',
  'resposta nova': 'new reply',
  'respostas novas': 'new replies',
  'Voltar ao Paperclip, na lista de tarefas': 'Back to Paperclip, to the task list',
  'Voltar à página do Paperclip de onde você veio': 'Back to the Paperclip page you came from',
  '1 agente com erro na última rodada. Clique para ir até ele.': '1 agent failed on its last run. Click to go to it.',
  '{0} agentes com erro na última rodada. Clique para ir até cada um.': '{0} agents failed on their last run. Click to go to each one.',
  '1 resposta nova numa conversa. Clique para abrir.': '1 new reply in a chat. Click to open it.',
  '{0} respostas novas nas conversas. Clique para abrir.': '{0} new replies in the chats. Click to open them.',
  '1 resposta nova numa tarefa que você pediu. Clique para abrir.': '1 new reply on a task you requested. Click to open it.',
  '{0} respostas novas nas tarefas que você pediu. Clique para abrir uma de cada vez.': '{0} new replies on tasks you requested. Click to open them one at a time.',
  '{0} respostas novas nas conversas e nas tarefas que você pediu. Clique para abrir uma de cada vez.': '{0} new replies in the chats and on tasks you requested. Click to open them one at a time.',
  'Nenhum coordenador está disponível neste escritório.': 'No coordinator is available in this office.',
  'Selecione um agente para conversar.': 'Select an agent to chat with.',
  'Ninguém espera a sua decisão agora.': 'Nobody is waiting for your decision right now.',

  // Ajuda (help.ts)
  'Cada sala é uma equipe do Paperclip e cada boneco é um agente. O que o boneco faz no mapa conta, na hora, o que o agente está fazendo no Paperclip.':
    'Each room is a Paperclip team and each character is an agent. What the character does on the map shows, in real time, what the agent is doing in Paperclip.',
  'O que cada estado quer dizer': 'What each state means',
  'Na mesa, digitando: tem uma rodada em andamento. A linha de baixo diz em qual tarefa.':
    'At the desk, typing: a run is in progress. The line below says which task.',
  'Mão levantada: fez uma pergunta ou pediu uma aprovação, e só continua depois da sua resposta. Você responde no painel dele.':
    "Hand raised: it asked a question or requested an approval, and only continues after your answer. You answer in the agent's panel.",
  'Sem rodada agora: passeia pelo escritório e se junta aos colegas.': 'No run right now: it walks around the office and joins its colleagues.',
  'A última rodada falhou. Aviso vermelho sobre o boneco, e o painel dele mostra o motivo. Não é pedido de decisão: é coisa para consertar.':
    "The last run failed. A red warning shows over the character, and its panel shows the reason. It's not a decision request: it's something to fix.",
  'Pausado no Paperclip: continua no mapa, com o aviso "Pausado" sobre o boneco e a linha apagada na lista. O Conversar fica desligado.':
    'Paused in Paperclip: it stays on the map, with the "Paused" notice over the character and its row dimmed in the list. Chat is turned off.',
  'Trabalhando numa tarefa': 'Working on a task',
  'Criou uma tarefa': 'Created a task',
  'A tarefa mudou de estado': 'The task changed status',
  'Escreveu um documento': 'Wrote a document',
  'Revisou um documento': 'Revised a document',
  'Anexou um arquivo': 'Attached a file',
  'Entregou um resultado': 'Delivered a result',
  'Perguntou algo para você': 'Asked you something',
  'Você respondeu a pergunta (⏭️ pulou)': 'You answered the question (⏭️ skipped)',
  'Você aprovou ou aceitou o pedido (👎 recusou)': 'You approved or accepted the request (👎 declined)',
  'Você pediu ajuste no pedido': 'You requested changes to the request',
  'Foi pausado (▶️ voltou)': 'Was paused (▶️ resumed)',
  'A rodada deu erro': 'The run failed',
  'Onde se responde': 'Where to answer',
  'O Clipville lê o Paperclip com o seu login. Quando você responde um cartão, o Paperclip registra a decisão em seu nome.':
    'Clipville reads Paperclip with your login. When you answer a card, Paperclip records the decision in your name.',
  'Pergunta, confirmação e pedido de aprovação se respondem no painel do agente, no cartão "Pergunta para você" ou "Pede a sua aprovação". A tecla P e o botão "Responder" dos avisos levam até o cartão.':
    'Questions, confirmations and approval requests are answered in the agent\'s panel, on the "Question for you" or "Asks for your approval" card. The P key and the "Reply" button on notices take you to the card.',
  'No pedido de aprovação com página, o "Aprovar" só acende depois que você abre a página em "Ver a página". Ela aparece do jeito que vai ao ar, com os botões dela desligados.':
    'On an approval request with a page, "Approve" only lights up after you open the page with "View the page". It shows exactly as it will go live, with its buttons turned off.',
  '"Pedir ajuste", "Recusar" e "Pular" escrevem a sua decisão como comentário na tarefa, em seu nome: é esse comentário que acorda o agente para ele refazer ou seguir.':
    '"Request changes", "Reject" and "Skip" write your decision as a comment on the task, in your name: that comment is what wakes the agent up to redo the work or move on.',
  'Agente pausado não recebe resposta: o cartão fica travado até você tirar a pausa no Paperclip, porque responder com ele pausado trava a tarefa dele.':
    "A paused agent doesn't get answers: the card stays locked until you unpause it in Paperclip, because answering while it's paused locks its task.",
  'Pedido que o Clipville ainda não sabe mostrar (sugestão de tarefas, lista de caixas, confirmação de um documento) fica com o link "Abrir no Paperclip para responder".':
    'Requests Clipville can\'t show yet (task suggestions, checkbox lists, document confirmations) get the "Open in Paperclip to answer" link.',
  'O botão Paperclip, no canto de cima, volta para a página de onde você veio.': 'The Paperclip button, at the top, goes back to the page you came from.',
  'A fileira de rostos, ao lado do botão Paperclip, mostra quem está com o Clipville aberto agora, você primeiro. Rosto acinzentado: o Clipville está aberto numa aba escondida. Quem fecha o Clipville sai da fileira em até 2 minutos. Quem está só na tela do Paperclip não aparece.':
    "The row of faces, next to the Paperclip button, shows who has Clipville open right now, you first. A grayed-out face: Clipville is open in a hidden tab. Whoever closes Clipville leaves the row within 2 minutes. Someone who is only on Paperclip's screen doesn't show up.",
  'Conversar e pedir trabalho': 'Chatting and asking for work',
  'Quer saber alguma coisa? Use Conversa. Quer pedir um trabalho? Use Nova tarefa para falar com o coordenador.':
    'Want to know something? Use Chat. Want to ask for work? Use New task to talk to the coordinator.',
  'Depois de criar a tarefa, a janela passa a mostrar a tarefa: o pedido, os comentários do agente e o estado dela. Os botões com o número (como STA-17) abrem as tarefas do agente na janela, e o que você escreve ali vira comentário na tarefa. Quando a tarefa termina, a resposta final fica na tela e a caixa de texto dá lugar ao aviso.':
    "After you create the task, the window shows it: the request, the agent's comments and its status. The buttons with the number (like STA-17) open the agent's tasks in the window, and what you write there becomes a comment on the task. When the task ends, the final answer stays on screen and the text box gives way to the notice.",
  'Enquanto o agente trabalha na conversa ou na tarefa que a janela mostra, três pontinhos se mexem embaixo da última mensagem, no lugar onde a resposta vai aparecer. Para rever uma tarefa que já terminou, escolha-a em Tarefas fechadas, ao lado de Tarefa nova: a lista traz as 5 mais recentes do agente.':
    "While the agent works on the chat or task the window shows, three dots move below the last message, where the answer will appear. To look at a task that has already ended, pick it in Closed tasks, next to New task: the list has the agent's 5 most recent ones.",
  'Para mandar arquivos, use Anexar, arraste os arquivos para a janela ou cole uma imagem na caixa de texto. Vão até 10 arquivos de até 10 MB por envio (PDF, imagem, áudio, vídeo, texto, planilha, documento e ZIP). O agente recebe os arquivos na mesma rodada.':
    'To send files, use Attach, drag the files into the window or paste an image into the text box. Each send takes up to 10 files of up to 10 MB each (PDF, image, audio, video, text, spreadsheet, document and ZIP). The agent gets the files in the same run.',
  'Cada mensagem em Conversa pede uma rodada do agente e usa a cota da conta dele. A bolinha no botão Conversar e o contador "respostas novas", na barra de cima, mostram as respostas que você ainda não leu; clicar no contador abre a conversa. O contador conta também a resposta numa tarefa que você pediu (pelo Tarefa nova ou no Paperclip), e aí o clique abre a tarefa. Nova conversa começa outro assunto e mantém o histórico na tela.':
    'Each message in Chat asks for one of the agent\'s runs and uses its account\'s quota. The dot on the Chat button and the "new replies" counter, in the top bar, show the replies you haven\'t read yet; clicking the counter opens the chat. The counter also counts a reply on a task you requested (through New task or in Paperclip), and then the click opens the task. New chat starts another topic and keeps the history on screen.',
  'A conversa aparece no seu chat. No Paperclip, quem tem acesso à tarefa da conversa pode ver o histórico pelo link dela. Use outro canal para informações privadas.':
    "The conversation shows up in your Paperclip chat. In Paperclip, anyone with access to the chat's task can see the history through its link. Use another channel for private information.",
  'A aprovação de uma publicação é feita no cartão de aprovação, depois de abrir a página do pedido.':
    'Approving a publication is done on the approval card, after opening the request page.',
  'Contas e tokens': 'Accounts and tokens',
  'O quadradinho colorido ao lado do nome diz de qual conta de IA o agente gasta. Passe o mouse para ver o nome da conta.':
    'The colored square next to the name says which AI account the agent uses. Hover over it to see the account name.',
  'No painel do agente, os tokens vêm em três períodos (hoje, 7 dias e desde o início) e três colunas: "Entrada nova" é o texto lido pela primeira vez, "Relida" é o que voltou do cache (quase sempre a maior parte, e a mais barata) e "Saída" é o que o modelo escreveu.':
    'In the agent\'s panel, tokens come in three periods (today, 7 days and all time) and three columns: "New input" is text read for the first time, "Cache read" is what came back from the cache (almost always the largest and cheapest part) and "Output" is what the model wrote.',
  '"Pela tabela da API" é quanto as rodadas custariam sem assinatura. "Cobrado de verdade" é só o que passou por chave de API.':
    '"At API prices" is what the runs would cost without a subscription. "Actually charged" is only what went through an API key.',
  'O cartão de cada conta de assinatura do Claude, na barra de cima, mostra o uso do plano: a janela de 5 horas e a da semana, com quando cada uma renova. O número é da conta inteira (inclui o que ela usou fora do escritório). Ele vem do medidor do escritório, quando a instalação tem um, ou da última rodada de um agente nessa conta; passe o mouse para ver de onde ele veio e de quando é.':
    "The card for each Claude subscription account, in the top bar, shows plan usage: the 5-hour window and the weekly one, with when each one resets. The number covers the whole account (including what it used outside the office). It comes from the office meter, when the installation has one, or from an agent's last run on that account; hover over it to see where it came from and how old it is.",
  'Quem está sem rodada se junta aos colegas. É só enfeite do mapa: não gasta token e não mexe no Paperclip. As partidas e as apostas aparecem na janela "Vida social", ao lado da atividade (em tela estreita, entram na própria lista de atividade).':
    'Agents without a run join their colleagues. It\'s just decoration on the map: it uses no tokens and doesn\'t touch Paperclip. The games and bets show up in the "Social life" window, next to the activity (on a narrow screen, they go into the activity list itself).',
  'TV no lounge, com pipoca.': 'TV in the lounge, with popcorn.',
  'Videogame no sofá ou duelo nos fliperamas, com torcida.': 'Video games on the couch or a duel at the arcade machines, with a cheering crowd.',
  'Pingue-pongue até 5 pontos.': 'Ping-pong to 5 points.',
  'Papo na copa.': 'Chat in the kitchen.',
  'Jokenpô valendo moedinhas.': 'Rock-paper-scissors for coins.',
  'Conversar com o agente selecionado': 'Chat with the selected agent',
  'Criar uma tarefa para o coordenador': 'Create a task for the coordinator',
  'Ir até o próximo pedido para responder': 'Go to the next request to answer',
  'Fechar a conversa ou o painel aberto': 'Close the chat or the open panel',
  'Mostrar ou ocultar a lista da esquerda': 'Show or hide the list on the left',
  'Mostrar ou ocultar a atividade e a vida social': 'Show or hide the activity and social life',
  'Clique em um boneco ou em uma sala para ver os detalhes; duplo clique aproxima a câmera.':
    'Click a character or a room to see the details; double-click zooms the camera in.',
  'Passe o mouse sobre um boneco para ver o que ele está fazendo.': "Hover over a character to see what it's doing.",
  // {0} é o link para o Habblaud; ele entra uma vez só, no lugar do {0}.
  'A tela do escritório é a do {0} 1.0.3, de Márcio Junior, e os dados vêm do Paperclip, da Paperclip AI. Os dois são distribuídos com a licença MIT, e os avisos de autoria deles acompanham o Clipville.':
    'The office screen comes from {0} 1.0.3, by Márcio Junior, and the data comes from Paperclip, by Paperclip AI. Both are distributed under the MIT license, and their copyright notices come with Clipville.',

  // Textos do Habblaud trocados pelo Clipville (texts.ts): o inglês do texto novo
  'Salas do escritório': 'Office rooms',
  'Agentes no escritório, contando os pausados': 'Agents in the office, including paused ones',
  'Agentes com uma rodada em andamento agora': 'Agents with a run in progress right now',
  'Agentes esperando a sua decisão: uma pergunta ou um pedido de aprovação': 'Agents waiting for your decision: a question or an approval request',
  'Lendo o Paperclip a cada 5 segundos': 'Reading Paperclip every 5 seconds',
  'Sem conexão com o Paperclip': 'No connection to Paperclip',
  'Atividade e vida social ( ] )': 'Activity and social life ( ] )',
  'O Paperclip não responde. Seguimos tentando.': "Paperclip isn't responding. We'll keep trying.",
  'Não foi possível ler o Paperclip. Tentando de novo…': "Couldn't read Paperclip. Retrying…",
  'Sem conexão com o Paperclip há algum tempo. O escritório mostra o último estado conhecido.':
    'No connection to Paperclip for a while. The office shows the last known state.',
  'O Paperclip não responde.': "Paperclip isn't responding.",
  'Nenhum agente para mostrar. Crie os agentes no Paperclip e eles aparecem aqui.': "No agents to show. Create the agents in Paperclip and they'll show up here.",
  'Clipville: precisa de você': 'Clipville: needs you',
  'Responder no Paperclip': 'Answer in Paperclip',
  // Completam "{0}. {1} answered here: click to go to {2} (P)." do Habblaud.
  '1 pedido (pergunta ou aprovação) dá': '1 request (question or approval) can be',
  '{0} pedidos (perguntas ou aprovações) dão': '{0} requests (questions or approvals) can be',
  'Nenhuma pergunta ou aprovação para responder agora.': 'No questions or approvals to answer right now.',
  'Responder pelo Clipville (responder a pergunta, aprovar, pedir ajuste ou recusar)':
    'Answer from Clipville (answer the question, approve, request changes or reject)',
  'Buscar agente, sala ou conta': 'Search for an agent, room or account',
  'Nenhum agente no escritório agora.': 'No agents in the office right now.',
  'Copiar o nome': 'Copy the name',
  'Os textos próprios do Clipville existem em português e em inglês. Em espanhol e em francês, eles ficam em português.':
    "Clipville's own texts exist in Portuguese and English. In Spanish and French, they stay in Portuguese.",

  // Dois textos do Habblaud que vinham fora de tr(), corrigidos no remendo: a dica de cada linha da atividade
  // ("Merovíngio em Diretoria") e um penteado do editor de boneco.
  '{0} em {1}': '{0} in {1}',
  'Maria-chiquinha': 'Pigtails',

  // Peças novas do boneco (0.7.1) e o balão de erro sobre o boneco (remendo do Habblaud)
  'Chapéu de mago': 'Wizard hat',
  Elmo: 'Helmet',
  Capuz: 'Hood',
  Coroa: 'Crown',
  'Barba comprida': 'Long beard',
  'Não combina com o acessório escolhido': "Doesn't go with the chosen accessory",
  'Deu erro': 'Failed',

  // "Meu dia" e linha do tempo (0.8.0): os destaques e os cartões de conta (day-extra.ts), os textos do Habblaud
  // trocados em texts.ts, os erros da ponte e a reprodução no painel do agente.
  Rodadas: 'Runs',
  '{0} com erro': '{0} failed',
  'Tarefas que uma pessoa pediu no dia, criando a tarefa ou numa conversa. As etapas que um agente cria para o time não contam.':
    'Tasks a person asked for on this day, by creating the task or in a chat. Steps an agent creates for the team do not count.',
  '{0} entrada nova · {1} relida · {2} saída': '{0} new input · {1} cache read · {2} output',
  'Seu login não lê os custos no Paperclip': "Your login can't read costs in Paperclip",
  '{0} pela tabela da API': '{0} at API prices',
  'Cobrado de verdade, das rodadas pela chave de API. Embaixo, quanto as rodadas custariam pela tabela da API.':
    'Actually charged, for the runs on the API key. Below, what the runs would cost at API prices.',
  '1 rodada': '1 run',
  '{0} rodadas': '{0} runs',
  'O histórico vai até {0}: as rodadas mais antigas ficaram fora das últimas 1.000.':
    'The history goes back to {0}: older runs fell outside the last 1,000.',
  '"Trabalhando" é o tempo das rodadas. "Esperando você" é o tempo em que uma pergunta, uma confirmação ou um pedido de aprovação de um agente ficou sem resposta. ':
    '"Working" is the time of the runs. "Waiting on you" is the time a question, confirmation or approval request from an agent went unanswered. ',
  'Os números vêm do histórico do Paperclip: contam também o que aconteceu com o Clipville fechado.':
    'The numbers come from the Paperclip history: they also count what happened while Clipville was closed.',
  'Ainda não houve rodada nem espera hoje.': 'No runs or waits yet today.',
  'Nenhuma rodada nem espera neste dia.': 'No runs or waits on this day.',
  'Por sala': 'By room',
  'Nenhuma sala com tempo neste dia.': 'No room with time on this day.',
  'Tempo de agentes por sala': 'Agent time by room',
  'Nada para reproduzir ainda: os dias aparecem aqui depois da primeira rodada.':
    'Nothing to play back yet: days show up here after the first run.',
  'Não foi possível ler a linha do tempo no Paperclip.': "Couldn't read the timeline from Paperclip.",
  'A rodada deu erro na {0}': 'The run failed on {0}',
  'não consegui ler as rodadas no Paperclip': "couldn't read the runs from Paperclip",
  'seu login venceu: recarregue a página': 'your login expired: reload the page',
  'o Clipville mostra só os últimos {0} dias': 'Clipville shows only the last {0} days',
  // "{0}" é um dos motivos de espera ("answer a question on STA-3").
  'Neste momento ele esperava você {0}.': 'At this moment it was waiting for you to {0}.',
  'Neste momento ele esperava uma resposta sua.': 'At this moment it was waiting for your answer.',
  'Reprodução: os pedidos e a conversa voltam quando você voltar ao vivo (L).':
    'Playback: requests and the chat come back when you go back to live (L).',

  // 0.9.0: cartões de uso do plano (remendo de ui/usage.ts e adapter.ts)
  'última rodada de um agente': "an agent's last run",
  'Medido {0}: o número muda quando um agente roda.': 'Measured {0}: the number changes when an agent runs.',
  'Ainda sem número: ele aparece depois da próxima rodada de um agente nesta conta.':
    'No number yet: it shows up after the next run of an agent on this account.',
  'Medido na última rodada de {0}, às {1}.': "Measured on {0}'s last run, at {1}.",
  'Medido na última rodada de {0}, em {1}.': "Measured on {0}'s last run, on {1}.",
  'um agente': 'an agent',
  'O número é da conta inteira: inclui o que ela usou fora do escritório, como o Claude Code no computador e o claude.ai.':
    'The number covers the whole account: it includes what it used outside the office, like Claude Code on a computer and claude.ai.',

  // 0.9.1: o medidor de uso (remendo de ui/usage.ts e adapter.ts) e as peças novas do editor de boneco
  'medidor do escritório': 'the office meter',
  'Medido {0} pelo medidor do escritório.': 'Measured {0} by the office meter.',
  'Medido pelo medidor do escritório, às {0}.': 'Measured by the office meter at {0}.',
  'Medido pelo medidor do escritório, em {0}.': 'Measured by the office meter on {0}.',
  'Penteado para trás': 'Swept back',
  'Barba grisalha': 'Greying beard',

  // 0.9.0: quem está no Clipville (ui.ts)
  Pessoa: 'Person',
  'Quem está com o Clipville aberto': 'Who has Clipville open',
  'Você ({0})': 'You ({0})',
  '{0}: Clipville aberto desde {1}': '{0}: Clipville open since {1}',
  '{0}: Clipville aberto numa aba escondida': '{0}: Clipville open in a hidden tab',
  'Também com o Clipville aberto: {0}': 'Also with Clipville open: {0}',

  // 0.9.0: aba "Pessoas" da janela "Configurar escritório"
  Pessoas: 'People',
  'A fileira de rostos da barra de cima mostra quem está com o Clipville aberto. Aqui você escolhe o nome que aparece embaixo do rosto de cada pessoa. Em branco, aparece o primeiro nome da conta do Paperclip.':
    "The row of faces in the top bar shows who has Clipville open. Here you choose the name shown under each person's face. Left blank, the first name of their Paperclip account is shown.",
  'A lista de pessoas da empresa ainda não chegou do Paperclip. Feche a janela e abra de novo daqui a pouco.':
    "The company's list of people hasn't arrived from Paperclip yet. Close the window and open it again in a moment.",
  '(sem nome no Paperclip)': '(no name in Paperclip)',
  dono: 'owner',
  administrador: 'admin',
  membro: 'member',
  você: 'you',
  'Nome no Clipville': 'Name in Clipville',
  'Nome no Clipville de {0}': 'Name in Clipville for {0}',

  // 0.9.0: erros do formato da configuração (office-format.js)
  'A lista de pessoas está num formato que o Clipville não entende.': "The list of people is in a format Clipville doesn't understand.",
  'São {0} pessoas; o limite é {1}.': 'There are {0} people; the limit is {1}.',
  'A pessoa {0} está num formato que o Clipville não entende.': "Person {0} is in a format Clipville doesn't understand.",
  'A pessoa {0} precisa dizer o código dela no Paperclip (match), com até {1} letras.':
    'Person {0} needs their Paperclip ID (match), with up to {1} characters.',
  'O nome da pessoa {0} precisa ter até {1} letras.': "Person {0}'s name needs to have up to {1} characters.",
};
