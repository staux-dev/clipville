# Use o escritório

[Documentação](README.md) &middot; [English](../use-the-office.md)

Tudo o que tem na tela, na ordem em que você vai precisar. Dentro do Clipville, a tecla `?` abre uma versão resumida desta página.

- [O que cada personagem está fazendo](#o-que-cada-personagem-está-fazendo)
- [A barra de cima](#a-barra-de-cima)
- [Responder e aprovar](#responder-e-aprovar)
- [Conversar e passar trabalho](#conversar-e-passar-trabalho)
- [A central de mensagens](#a-central-de-mensagens)
- [Meu dia e o timelapse](#meu-dia-e-o-timelapse)
- [Mudar o escritório](#mudar-o-escritório)
- [No celular](#no-celular)
- [Atalhos](#atalhos)

## O que cada personagem está fazendo

| No mapa | O que quer dizer | O que você faz |
| --- | --- | --- |
| Sentado, digitando | Está numa tarefa. A placa diz qual | Nada |
| Mão levantada | Fez uma pergunta ou precisa de uma aprovação, e parou | Clica nele e responde |
| Andando, jogando, tomando café | Está sem trabalho agora. Não custa nada | Nada, ou passa uma tarefa |
| Aviso vermelho | A última rodada deu erro | Clica para ler o motivo |
| "Pausado" | Alguém pausou no Paperclip, o orçamento acabou ou a conta dele ainda não foi testada | Resolve no Paperclip |

Uma placa como `CAF-38 [@CAF-37]` quer dizer "tarefa 38, que é uma etapa do seu pedido 37".

O quadradinho colorido ao lado do nome diz qual conta de IA o agente usa.

## A barra de cima

<p align="center"><img src="../images/pt-BR/topbar.png" alt="A barra de cima, com os itens numerados de 1 a 16" width="750"></p>

| Nº | O que é | Nº | O que é |
| --- | --- | --- | --- |
| **1** | Lista de salas e agentes | **9** | Meu dia |
| **2** | Agentes no escritório | **10** | Novo agente (abre o Paperclip) |
| **3** | Trabalhando agora | **11** | Timelapse |
| **4** | Respostas novas: abre a central de mensagens | **12** | Atividade e vida social |
| **5** | Esperando você: leva até a próxima mão levantada | **13** | Configurações e Configurar escritório |
| **6** | Uso do plano: a janela de 5 horas e a semana | **14** | Ajuda |
| **7** | Nova tarefa | **15** | Quem está com o Clipville aberto |
| **8** | Ver o prédio todo, afastar, aproximar | **16** | Voltar ao Paperclip |

## Responder e aprovar

Clique no personagem de mão levantada, ou aperte `P`. O cartão abre no painel da direita.

<p align="center"><img src="../images/pt-BR/story-4-page.png" alt="A página do pedido, aberta numa janela por cima do escritório" width="720"></p>

- **Pergunta.** Escolha uma opção ou escreva a sua resposta. O "Pular" diz ao agente para seguir sem ela.
- **Aprovação.** Se o pedido vem com uma página, clique primeiro em **Ver a página**. Ela abre numa janela lacrada, do jeito que vai ao ar, só que com os botões desligados. Depois disso o **Aprovar** acende.
- **Pedir ajuste.** Escreva o que falta. O seu texto vira um comentário na tarefa, e o agente refaz.

A decisão fica registrada no Paperclip, no seu nome. Você só recebe os cartões do que pediu: quando o pedido é de outra pessoa, aparece "Esperando" e o nome dela.

## Conversar e passar trabalho

<p align="center"><img src="../images/pt-BR/chat.png" alt="A janela de conversa com o coordenador" width="720"></p>

Abra um agente e clique em **Conversar**, ou aperte `T`. A janela tem dois usos, e a diferença importa:

- **Conversa** é para perguntar. "O que cada um está fazendo?", "Por que você escolheu essa foto?"
- **Tarefa nova** é para mandar fazer. Ela cria uma tarefa no Paperclip, com número, situação e resultado.

Dá para anexar até 10 arquivos de 10 MB cada, arrastar para a janela ou colar um print. Enquanto o agente trabalha, três pontinhos se mexem no lugar em que a resposta vai aparecer. Em cima das mensagens, a janela lista os seus pedidos abertos com aquele agente e quem está em cada etapa.

Cada mensagem acorda o agente e gasta da conta dele. E um aviso: no Paperclip, quem pode abrir a tarefa da conversa pode ler a conversa. Assunto particular fica melhor fora dela.

## A central de mensagens

<p align="center"><img src="../images/pt-BR/step-5.png" alt="A central de mensagens, com as respostas novas à esquerda e a conversa à direita" width="720"></p>

O número do item 4 conta as respostas que você ainda não leu. Clique nele e cada uma mostra quem respondeu, como a resposta começa e a situação do pedido: concluída, trabalhando agora, espera você. Abrir uma resposta marca como lida. O **Marcar como lida** faz isso sem abrir. Nada é apagado.

## Meu dia e o timelapse

<p align="center"><img src="../images/pt-BR/my-day-full.png" alt="O painel Meu dia, com as horas de trabalho e o tempo de espera por uma pessoa" width="720"></p>

O **Meu dia** (`M`) mostra para onde foi o tempo: quanto os agentes trabalharam, quanto esperaram por uma pessoa, as rodadas, os erros, os tokens e o custo, por hora, por sala e por conta. "Cobrado de verdade" é dinheiro mesmo. "Pela tabela da API" é quanto o mesmo trabalho custaria sem assinatura.

O **Timelapse** (`L`) repete no mapa qualquer um dos últimos dias, de 60 a 600 vezes mais rápido. Enquanto ele passa, responder e enviar ficam desligados, porque o escritório da tela é de outra hora.

Os dois saem do histórico do Paperclip, que entrega as últimas 1.000 rodadas, até 30 dias.

## Mudar o escritório

Em Configurações, o **Configurar escritório** abre as salas, os agentes, as contas de IA, as pessoas e uma aba para exportar e importar tudo. Para mudar o nome de uma sala, clique nela com o botão direito, no mapa. Para mudar um personagem, clique no lápis ao lado do nome do agente.

Só o dono e os administradores da empresa mudam essas coisas, e a mudança aparece para todo mundo. O passo a passo está em [Crie o seu escritório](create-your-office.md#7-arrume-as-salas).

Em Configurações, cada pessoa escolhe o próprio idioma (português ou inglês), os sons, as notificações e o tema. De fábrica, o escritório segue o relógio, e se enfeita sozinho para o Halloween, em outubro, e para o Natal, a partir de novembro.

<p align="center"><img src="../images/pt-BR/christmas.png" alt="O escritório à noite, enfeitado para o Natal" width="720"></p>

## No celular

<p align="center">
  <img src="../images/pt-BR/phone-map.png" alt="O escritório no celular" width="240">
  <img src="../images/pt-BR/phone-list.png" alt="A lista de agentes no celular" width="240">
  <img src="../images/pt-BR/phone-approval.png" alt="Uma aprovação no celular" width="240">
</p>

Abra o mesmo endereço no navegador do celular. Responder, aprovar, conversar e criar tarefa funcionam por lá. O celular precisa alcançar o seu Paperclip, então ele tem de estar num servidor ou na mesma rede.

## Atalhos

| Tecla | O que faz | Tecla | O que faz |
| --- | --- | --- | --- |
| `N` | Nova tarefa | `/` | Buscar agente, sala ou conta |
| `P` | Próximo pedido para responder | `F` | Seguir o agente selecionado |
| `T` | Conversar com o agente selecionado | `[` | Mostrar ou esconder a lista |
| `M` | Meu dia | `]` | Mostrar ou esconder a atividade |
| `L` | Timelapse | `O` ou `0` | Ver o prédio todo |
| `Esc` | Fechar o que está aberto | `?` | Ajuda |

As setas (ou `W` `A` `S` `D`) movem a câmera, e `+` e `-` aproximam e afastam.
