# Como funciona

[Documentação](README.md) &middot; [English](../how-it-works.md)

O Paperclip é a empresa. O Clipville é o escritório onde você enxerga essa empresa. Esta página explica os dois, do zero.

## Em poucas palavras

- **Paperclip** é um aplicativo de código aberto que você instala no computador ou num servidor. Nele você cria agentes de IA, dá uma função a cada um e passa tarefas. Ele acorda o agente certo na hora certa, guarda o histórico, controla o gasto e pede a sua aprovação.
- **Clipville** é uma extensão do Paperclip. Ele desenha essa mesma empresa como um escritório e deixa você trabalhar pelo mapa: responder, aprovar, conversar, pedir algo novo.
- **Os agentes** são programas como o Claude Code e o Codex. Eles usam a sua assinatura ou a sua chave de API.

## A mesma empresa em duas telas

<table>
  <tr>
    <td width="50%" valign="top"><img src="../images/pt-BR/paperclip-org.png" alt="O organograma no Paperclip, com dez agentes"><br><strong>No Paperclip:</strong> quem responde a quem, e o modelo que cada agente usa.</td>
    <td width="50%" valign="top"><img src="../images/pt-BR/office.png" alt="Os mesmos dez agentes no escritório do Clipville"><br><strong>No Clipville:</strong> os mesmos dez agentes, cada um na sua mesa.</td>
  </tr>
</table>

## Peça por peça

| Peça | O que é no Paperclip | Como aparece no escritório |
| --- | --- | --- |
| **Organização** | A empresa: o objetivo, os agentes e as tarefas. Um Paperclip pode ter várias | O prédio |
| **Agente** | Um trabalhador de IA: função, instruções, modelo e chefe | Um personagem com mesa |
| **Tarefa** | Um trabalho com número, como CAF-37, e um responsável por vez | A placa em cima do personagem: "Trabalhando na CAF-37" |
| **Etapa** | Uma tarefa que um agente cria para outro, dentro da sua | `CAF-38 [@CAF-37]`: a CAF-38 é uma etapa do seu pedido, a CAF-37 |
| **Rodada** | Um período curto de trabalho. O agente acorda, trabalha, escreve o resultado e para | O personagem senta e digita |
| **Pergunta ou aprovação** | O agente precisa de uma pessoa e para ali | A mão levantada |
| **Orçamento** | Um limite de dinheiro por mês para cada agente. Quando chega nele, o Paperclip pausa o agente. Trabalho pago pela assinatura conta como zero | O aviso "Pausado" |
| **Rotina** | Uma tarefa que o Paperclip cria sozinho, com dia e hora marcados | Mais uma tarefa no mapa |
| **Conexão de IA** | A conta que paga o trabalho do agente: uma assinatura ou uma chave de API | O quadradinho colorido ao lado do nome |

## O que acontece quando você pede algo

1. Você escreve o pedido no Clipville. Ele vira uma **tarefa** no Paperclip, no nome do coordenador.
2. O Paperclip **acorda o coordenador**, que lê a tarefa e vê o que falta.
3. Se faltar algo que só você sabe, ele **faz uma pergunta** e para. A mão sobe.
4. Você responde. Isso acorda o coordenador, que **divide o trabalho** em etapas: uma para quem escreve, uma para quem desenha, uma para quem revisa.
5. Cada etapa espera a anterior. Quando uma termina, o Paperclip **acorda o próximo agente sozinho**.
6. Quando quem revisa aprova, o coordenador **pede a sua aprovação**, com a página anexada.
7. Você abre a página e aprova. O coordenador termina, escreve a resposta e **fecha a tarefa**.

Resumindo: o Paperclip acorda cada um e registra tudo, os agentes fazem o trabalho, e as decisões ficam com você.

## Os agentes não trabalham o dia todo

Um agente não é um programa que fica ligado. Ele dorme até alguma coisa acordar, trabalha uns minutos e volta a dormir. O que acorda um agente:

- uma tarefa no nome dele;
- um comentário ou uma mensagem sua;
- a resposta a uma pergunta ou a uma aprovação;
- o fim da etapa que ele esperava;
- um horário marcado, se você quiser.

Por isso é normal ver quase todo o escritório de folga. Personagem que passeia, joga pingue-pongue ou toma café está sem trabalho naquela hora, e isso não custa nada.

## No que o Clipville mexe

- Ele abre dentro do Paperclip e usa o **login de quem está olhando**. O que você não pode fazer no Paperclip, também não pode no Clipville.
- Ele **guarda duas coisas**: a arrumação do escritório e os personagens. As duas ficam no Paperclip, e só o dono e os administradores da empresa podem mudar.
- O resto (tarefas, conversas, aprovações e custos) é **lido do Paperclip** quando você abre a página. Se um dia você tirar o Clipville, a empresa continua igual.

Criar agentes, escrever as instruções, definir orçamentos, permissões e conexões continua no Paperclip. O Clipville tem um botão que leva até lá.

## Próximos passos

- [Instalar os dois](install.md)
- [Criar o seu escritório](create-your-office.md)
- [O que um agente lembra entre as tarefas](sessions-and-external-agents.md)
- Mais sobre o Paperclip na [documentação dele](https://docs.paperclip.ing), em inglês: os [agentes que ele roda](https://docs.paperclip.ing/reference/adapters/overview/), [custos e orçamentos](https://docs.paperclip.ing/guides/day-to-day/costs/) e [aprovações](https://docs.paperclip.ing/guides/day-to-day/approvals/)
