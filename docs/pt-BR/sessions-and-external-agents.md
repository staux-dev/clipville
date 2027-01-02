# Sessões e agentes externos

[Documentação](README.md) &middot; [English](../sessions-and-external-agents.md)

O que um agente lembra de uma rodada para a outra, o que ele não leva de uma tarefa para outra e como trazer um agente que você já usa fora do Paperclip.

- [Rodada e sessão](#rodada-e-sessão)
- [Na mesma tarefa, ele continua de onde parou](#na-mesma-tarefa-ele-continua-de-onde-parou)
- [Em outra tarefa, a conversa é outra](#em-outra-tarefa-a-conversa-é-outra)
- [Agentes externos](#agentes-externos)
- [No escritório](#no-escritório)

## Rodada e sessão

- **Rodada** é cada vez que o agente acorda, trabalha e para.
- **Sessão** é a conversa dele com a IA: o que ele leu, tentou e respondeu até ali.

A rodada acaba, mas a sessão fica guardada. Com programas que sabem retomar uma conversa, como o Claude Code, o Codex e o Hermes, o Paperclip guarda uma sessão **para cada agente em cada tarefa**.

## Na mesma tarefa, ele continua de onde parou

Um exemplo. O redator escreve o texto da CAF-37 e para. Duas horas depois, você comenta: "deixe o segundo parágrafo mais curto". O Paperclip acorda o redator, encontra a sessão da CAF-37 e a retoma. Ele ainda sabe o que escreveu e por quê.

Às vezes o Paperclip abre uma sessão nova na mesma tarefa. Os casos mais comuns:

- a tarefa acabou de ser passada para o agente, mesmo que ele já tenha trabalhado nela antes;
- o agente foi chamado para dar uma aprovação;
- as instruções, o modelo ou outra configuração dele mudaram;
- a sessão ficou longa demais, em alguns programas;
- alguém usou **Reset Sessions**, no menu do agente no Paperclip.

Nem assim ele começa do zero. O Paperclip entrega um resumo do que está registrado na tarefa, com comentários recentes, decisões e documentos. O resumo tem limite de tamanho, e o agente pode abrir a tarefa para ler o resto. O que se perde é o que ficou só na conversa antiga e ninguém escreveu na tarefa.

## Em outra tarefa, a conversa é outra

A sessão da CAF-37 não vai para a CAF-52, mesmo que o agente seja o mesmo. Veja o que chega à tarefa nova:

| Chega | Não chega sozinho |
| --- | --- |
| As instruções e as habilidades do agente | O que ele leu e tentou na outra tarefa |
| O texto, os comentários e os anexos da tarefa nova | O que você explicou só nos comentários da outra |
| Um resumo da tarefa maior, quando a nova é uma etapa dela | O que você combinou com ele na janela de conversa |

O histórico da CAF-37 continua no Paperclip. O agente pode consultar, se tiver acesso e souber que precisa. Por isso, escreva cada coisa no lugar certo:

- **Vale sempre, para um agente:** nas [instruções dele](create-your-office.md#4-escreva-o-que-cada-um-faz).
- **Vale sempre, para todos:** numa habilidade que todos usam, como as [regras da casa](../../examples/cafeteria/skills/regras-da-casa/SKILL.md) da cafeteria.
- **Vale para este pedido:** no texto da tarefa. Se depender de outra, cite o número: "use o texto aprovado na CAF-37".

## Agentes externos

Um agente externo já existe fora do Paperclip, com as próprias ferramentas e a própria memória. O Paperclip passa a tarefa, acompanha e guarda o resultado. O trabalho acontece do lado de lá.

Para trazer um, abra no Paperclip **Agents**, **New agent**, **Invite external agent**. A lista muda conforme a versão e o que o administrador ligou.

| | Grok Bot | Hermes |
| --- | --- | --- |
| **Onde roda** | No Grok, com os aplicativos que o bot já usa | Na máquina do Paperclip ou em outro servidor |
| **O que precisa** | Um Paperclip com login e endereço público em HTTPS. O administrador liga a opção **Grok Bot** nas configurações, porque ela vem desligada | Na mesma máquina, o Hermes instalado. Em outro servidor, a API do Hermes ligada, com o endereço e a chave |
| **Como conecta** | O Paperclip mostra o passo a passo: autorizar o bot com um código, criar uma rotina no Grok e testar a conexão | Pelo convite, você manda ao Hermes o texto que o Paperclip gera e aprova a entrada. Na mesma máquina, também dá para criar um agente do tipo Hermes |
| **O que ele lembra** | O bot mantém o contexto dele no Grok, e quem cuida disso é o Grok | Por padrão, uma sessão por tarefa. A memória própria do Hermes continua valendo entre elas |

Três cuidados com o Grok Bot:

- **O gasto não aparece no Paperclip.** O orçamento do agente não segura esse uso, então acompanhe pelo Grok.
- **A conexão vale para a conta do Grok inteira.** Ela não separa um bot do outro dentro da mesma conta.
- **Parar no Paperclip corta o acesso dele à tarefa**, mas o bot pode continuar trabalhando do lado de lá. Confira no Grok.

Outro agente, feito por você ou por outra empresa, também pode entrar, desde que consiga receber um chamado e responder pela API do Paperclip. Nesse caso, a memória entre as rodadas fica por conta dele.

## No escritório

O agente externo ganha mesa e personagem como qualquer outro. O Clipville mostra o que passa pelo Paperclip. Se você pedir algo direto no Grok ou no Hermes e isso não virar tarefa, o personagem continua de folga.

## Próximos passos

- [Escrever boas instruções](create-your-office.md#4-escreva-o-que-cada-um-faz)
- Os guias do Paperclip, em inglês: [Grok Bot](https://github.com/paperclipai/paperclip/blob/master/doc/grok-bot-agent.md), [Hermes](https://github.com/paperclipai/paperclip/blob/master/packages/adapters/hermes/README.md) e [os outros tipos de agente](https://docs.paperclip.ing/reference/adapters/overview/)

Esta página foi conferida no código do Paperclip em janeiro de 2027. Numa versão mais antiga, alguma opção pode ter outro nome ou não existir.
