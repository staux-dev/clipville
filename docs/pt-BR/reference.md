# Referência

[Documentação](README.md) &middot; [English](../reference.md)

Os detalhes, para quando você precisar deles.

- [O arquivo de configuração](#o-arquivo-de-configuração)
- [Formulários de pedido](#formulários-de-pedido)
- [Aprovação com página](#aprovação-com-página)
- [Uso do plano](#uso-do-plano)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Bom saber](#bom-saber)
- [Desenvolvimento](#desenvolvimento)

## O arquivo de configuração

Salas, lugares, nomes das contas e pessoas se mudam pela tela, em Configurações, **Configurar escritório**. A aba **Avançado** exporta tudo isso para um arquivo e importa de volta. Serve para guardar uma cópia, levar um escritório para outra empresa ou chegar às poucas opções que não têm botão.

```json
{
  "version": 1,
  "rooms": [
    { "id": "coordenacao", "name": "Coordenação", "agents": ["Ada"] },
    { "id": "conteudo", "name": "Conteúdo", "agents": ["Theo", "Mia", "Nina"] }
  ],
  "fallbackRoom": "Sala geral",
  "accounts": [
    { "match": "My Claude", "name": "Claude Max", "short": "M", "color": "#d97757" }
  ],
  "orders": { "to": ["Ada"] }
}
```

O agente pode entrar pelo nome ou pelo código (id) dele no Paperclip. O arquivo exportado usa o código, que continua valendo se o nome mudar.

| Campo | O que faz |
| --- | --- |
| `rooms` | As salas, na ordem do prédio. O `id` usa letras minúsculas sem acento, números e hífen. Até 30 salas, com nomes de até 40 letras |
| `fallbackRoom` | O nome da sala geral, onde fica o agente sem sala |
| `titles` | O cargo que aparece para um agente, quando você quer um diferente do que está no Paperclip |
| `hide` | Agentes que não aparecem no mapa |
| `hideProcessAgents` | Com `true`, esconde os agentes que são programas comuns, sem IA (o tipo `process` do Paperclip) |
| `accounts` | Para cada conexão de IA (`match` é o código ou o nome dela): nome, uma ou duas letras e a cor. O `sameAs` diz que ela é a mesma assinatura de outra conexão, e as duas dividem um cartão |
| `people` | O nome embaixo do rosto de cada pessoa. `match` é o código da pessoa no Paperclip |
| `orders` * | Quem pode receber tarefa nova: `to` é uma lista de agentes, ou `"any"`. Sem ele, quem não tem chefe. O `byUser` escolhe o coordenador padrão de cada pessoa |
| `forms` * | Os [formulários de pedido](#formulários-de-pedido) |
| `publish` * | Diz quais aprovações [publicam uma página](#aprovação-com-página), e onde |
| `looks` * | `"f"` ou `"m"`: que tipo de personagem o sorteio dá ao agente que ainda não tem um salvo |
| `createAgent` * | Com `false`, esconde o botão Novo agente |

\* Só no arquivo. O limite é de 64 KB. Se houver algo errado, a importação diz o que é e não muda nada.

O arquivo exportado leva também os personagens. Para dar um rosto a uma pessoa, use a chave `user:` seguida do código dela.

## Formulários de pedido

<p align="center"><img src="../images/pt-BR/form.png" alt="Um formulário de pedido para uma campanha nova" width="640"></p>

Um formulário é um botão no painel do coordenador. Ele pergunta o que aquele trabalho sempre exige, para o agente não precisar voltar com perguntas. Ao enviar, ele vira uma tarefa, com as respostas por extenso e também num bloco JSON, que o agente lê sem adivinhar.

```json
"forms": [
  {
    "id": "campanha",
    "agent": "Ada",
    "label": "Nova campanha",
    "intro": "Quanto mais você preencher, menos perguntas voltam.",
    "title": "Campanha: {produto}",
    "fields": [
      { "id": "produto", "type": "text", "label": "Produto", "required": true },
      { "id": "data", "type": "date", "label": "Data do lançamento", "required": true },
      { "id": "oferta", "type": "select", "label": "Oferta de lançamento", "default": "nenhuma",
        "options": [
          { "value": "nenhuma", "label": "Sem oferta" },
          { "value": "desconto", "label": "Desconto" }
        ] },
      { "id": "percentual", "type": "number", "label": "Desconto (%)", "min": 1, "max": 90,
        "when": { "field": "oferta", "is": ["desconto"] } },
      { "id": "links", "type": "urls", "label": "Páginas para olhar" }
    ]
  }
]
```

- **Tipos:** `section` (um título), `text`, `textarea`, `number`, `money`, `date`, `url`, `urls`, `select`, `multi` e `list` (uma tabela pequena, com os próprios campos).
- **`id`** de um campo: letras minúsculas sem acento, números e `_`, começando por letra. O `value` de uma opção também aceita hífen.
- **`when`** só mostra o campo depois de uma certa escolha num `select` ou `multi` anterior.
- **`title`** pode usar as respostas dos campos de texto e de escolha, entre chaves.
- **`files: false`** tira os anexos.
- **`sites`** (`{ "agent": "Iris", "fields": ["links"] }`) põe os endereços digitados no formulário na lista de rede daquele agente, para ele poder abrir. Isso é feito com a permissão de quem envia.

Até 5 formulários, com 90 campos cada.

## Aprovação com página

Quando um agente pede uma aprovação no Paperclip, o Clipville mostra o título, o resumo, os riscos e a recomendação. Para mostrar também a página, o agente anexa o arquivo HTML na tarefa e põe o código do anexo no pedido, no campo `anexo_id`. Cole isto nas instruções do coordenador:

````markdown
Quando o trabalho for uma página, anexe o arquivo HTML na tarefa e peça a
aprovação assim:

```json
POST /api/companies/{companyId}/approvals
{
  "type": "request_board_approval",
  "requestedByAgentId": "{seu código de agente}",
  "issueIds": ["{código da tarefa}"],
  "payload": {
    "title": "Publicar a página do café de inverno?",
    "summary": "A página, o e-mail e o banner estão prontos.",
    "risks": ["O frete grátis acima de R$ 150 passa a valer junto com a página."],
    "recommendedAction": "Publicar agora.",
    "anexo_id": "{código do anexo}"
  }
}
```
````

A página tem de ser um arquivo HTML só, de até 5 MB. Ela abre numa janela com scripts, formulários e links desligados, então nada dentro dela alcança o seu Paperclip.

Se um programa seu publica a página depois da aprovação, diga ao Clipville para onde ela vai. O botão vira **Aprovar e publicar**, com o endereço final no cartão:

```json
"publish": { "action": "publish_page", "url": "https://example.com/{pasta}/{nome}" }
```

Nesse caso, o pedido leva também `"acao": "publish_page"`, `"pasta"` e `"nome"` (o nome da página). O Clipville só mostra o endereço. Quem publica é o seu programa.

## Uso do plano

Cada assinatura do Claude ou do ChatGPT usada pelos seus agentes ganha um cartão na barra de cima, com a janela de 5 horas, a semana e quando cada uma renova. O número é da conta inteira, e inclui o que você usa fora do escritório. Conta que paga por chave de API não tem essas janelas, então não tem cartão.

De onde vem o número:

- **Das rodadas.** O Claude Code informa o uso no registro de cada rodada, e o cartão mostra o mais recente. Testamos com agentes no motor **Claude CLI** do Paperclip. Se o seu cartão ficar vazio, use o medidor.
- **Do Paperclip**, para as contas do Codex. Até agora, isto só foi testado com dados simulados.
- **Do medidor de uso**, que é opcional.

### Medidor de uso

O medidor mantém o cartão do Claude em dia mesmo sem nenhum agente rodando. A cada 5 minutos, e só enquanto alguém está com o Clipville na tela, ele faz ao Haiku a menor pergunta possível e lê o uso que vem junto com a resposta. Isso gasta um pouquinho do plano.

1. No seu computador, rode `claude setup-token`, entre com a conta da assinatura e copie a chave que começa com `sk-ant-`. Ela vale um ano, só serve para falar com o modelo e pode ser cancelada nas configurações da sua conta do Claude.
2. No Clipville, abra **Configurar escritório**, **Contas de IA**. Embaixo da conta, clique em **Ligar o medidor**, cole a chave e salve.

O Claude Code tem de estar instalado na máquina que roda o Paperclip, e só um administrador da instalação pode ligar o medidor. A chave vai para o cofre do Paperclip, criptografada, e nunca volta para a tela. **Desligar** apaga a chave. Se uma medição falha, a dica do cartão diz o motivo.

<details>
<summary><strong>Um medidor que roda o dia todo, fora do Paperclip</strong></summary>
<br>

O [`meter/meter.mjs`](../../meter/meter.mjs) faz a mesma medição como um relógio do systemd, com alguém olhando ou não. Você só precisa dele se quiser isso. Com os dois ligados, vale o número mais novo.

Na máquina do Paperclip, como root:

1. Crie um usuário para o medidor, sem login, e a pasta dele. Os arquivos de serviço usam `medidor` e `/var/lib/medidor`.
2. Com esse usuário, rode `claude setup-token` e salve a chave em `/var/lib/medidor/chave`, com permissão 600.
3. Crie `/var/lib/clipville-usage`, no nome desse usuário, com permissão 755.
4. Copie `meter/meter.mjs` para `/usr/local/lib/clipville-meter/meter.mjs`.
5. Copie `meter/clipville-meter.env.example` para `/etc/clipville-meter.env` e preencha os códigos da empresa e da conexão de IA.
6. Copie os arquivos `.service` e `.timer` para `/etc/systemd/system/` e rode `systemctl daemon-reload && systemctl enable --now clipville-meter.timer`.

Para conferir: `journalctl -u clipville-meter.service -n 5 -o cat`. Para desligar: `systemctl disable --now clipville-meter.timer`, e apague o arquivo em `/var/lib/clipville-usage`.
</details>

## Segurança e privacidade

- **Seu login, suas permissões.** A tela fala com o Paperclip na sessão de quem está olhando. Respostas, mensagens e tarefas saem no nome dessa pessoa.
- **O que fica guardado.** Só a configuração do escritório e os personagens, no espaço da própria extensão, dentro do Paperclip. O servidor só aceita mudança de uma pessoa que seja dona ou administradora da empresa, nunca de um agente.
- **O que não fica.** Quem está com o Clipville aberto é só memória, e some em até 2 minutos. O Meu dia e o timelapse são remontados do histórico do Paperclip toda vez.
- **Página feita por agente** abre numa moldura lacrada: sem script, sem formulário, sem acesso à sua sessão.
- **Chaves.** A única chave que o Clipville usa é a do medidor. Ela fica no cofre do Paperclip e só é lida na hora de medir.
- **Extensões e agentes.** As rotas de extensão do Paperclip também aceitam chave de agente. O Clipville recusa. Se você instala outras extensões e os seus agentes alcançam a API do Paperclip, pense em bloquear a escrita deles em `/api/plugins`.
- **Conversa não é segredo.** No Paperclip, quem pode abrir a tarefa da conversa pode ler a conversa.

Achou uma falha de segurança? Abra uma issue sem os detalhes e peça um canal reservado.

## Bom saber

- A tela mais nova do Paperclip não mostra as páginas das extensões no menu lateral. Por isso o Clipville abre pelo botão do alto. O endereço direto é `/<SIGLA DA EMPRESA>/clipville`.
- Agente novo aparece na sala geral, com um aviso para quem pode configurar o escritório.
- No Paperclip, a conexão de IA pessoal só aparece para o dono dela. As outras pessoas veem o cartão de uso assim mesmo, com o nome que você deu à conta.
- No Windows, a janela do navegador minimizada ou toda coberta conta como escondida, e o rosto daquela pessoa fica cinza.
- Algumas coisas do Habblaud original não valem aqui e ficam escondidas: o terminal, o histórico de sessões do Claude Code e o modo de demonstração.
- Toda chamada ao Paperclip tem limite de tempo, para nenhum botão ficar preso: 25 segundos para ler, 45 para enviar, 5 minutos para mandar um arquivo.

## Desenvolvimento

| Pasta | O que tem nela |
| --- | --- |
| `habblaud/` | Os nossos arquivos da tela. O `adapter.ts` é a ponte entre o escritório e o Paperclip |
| `patches/` | O que mudamos no Habblaud 1.0.3 |
| `plugin/` | A extensão do Paperclip: manifesto, programa de fundo e o botão do alto |
| `meter/` | O medidor externo, opcional |
| `build.sh` | Baixa o Habblaud, aplica as mudanças, roda os testes e monta tudo num contêiner |

A montagem aceita estas variáveis:

| Variável | Valor padrão | O que é |
| --- | --- | --- |
| `CV_WORKDIR` | `/root/clipville` | Pasta de trabalho. O resultado vai para `out`, dentro dela |
| `CV_PAPERCLIP_MODULES` | `/home/paperclip/.paperclip/cli/current/node_modules` | A pasta `node_modules` do Paperclip, que tem o SDK de extensões |
| `CV_IMAGE` | `habblaud:local` | Imagem do Docker com Node 24. A `node:24-alpine` serve |
| `CV_HABBLAUD_REPO` | GitHub, ou `/opt/habblaud`, se existir | De onde vem o Habblaud |
| `CV_DEST` | `/opt/clipville` | Onde a extensão é publicada |
| `CV_SO_MONTAR` | vazio | Com `1`, só monta, sem publicar |

Os scripts de instalação dos pacotes não rodam na montagem. Os comentários do código estão em português, e issues e pull requests podem vir em português ou em inglês.
