# Exemplo: a cafeteria

Uma primeira equipe, pronta para importar. É a mesma da história da [página principal](../../README.pt-BR.md): uma coordenadora, três especialistas e uma revisora, que lançam um café novo com uma página, um e-mail e um banner.

| Agente | Trabalho | Entrega |
| --- | --- | --- |
| **Ada** | Coordenação: recebe o pedido, divide o trabalho, pede a sua aprovação | O resultado |
| **Theo** | Redação | `textos.md` |
| **Mia** | Design | `banner.svg` |
| **Leo** | Site | `pagina.html` |
| **Nina** | Revisão | APROVADO ou VOLTA, com a lista do que corrigir |

A equipe entrega arquivos e não publica nada. Quem decide o que fazer com eles é você.

[In English](../coffee-shop)

## Como importar

Você precisa do Paperclip e do Clipville [instalados](../../docs/pt-BR/install.md).

**1. A empresa e os agentes.** Este comando cria uma empresa nova, chamada Café Pixel, e não mexe nas outras:

```bash
paperclipai company import staux-dev/clipville/examples/cafeteria --target new
```

**2. A conta de IA.** No Paperclip, abra cada agente, em **Harness / Runtime**, escolha a conta e o modelo e clique em **Run test**. De fábrica, o Paperclip dá um modelo grande para todos. O Theo, a Mia e o Leo seguem receita, então comece com um menor para eles, que custa menos.

**3. As salas e o formulário.** Baixe o [`office.json`](office.json). No Clipville, abra Configurações, **Configurar escritório**, **Avançado**, clique em **Importar**, escolha o arquivo e clique em **Salvar**.

Cada um ganha um personagem sorteado. Para escolher os rostos, use o lápis ao lado do nome.

## Experimente

Clique na Ada e depois em **Nova campanha**. Preencha o formulário com um produto seu e envie. O Theo vai ser o primeiro a sentar para trabalhar, e a mão da Ada sobe quando a página estiver pronta para você.

## Deixe com a sua cara

- [`skills/regras-da-casa/SKILL.md`](skills/regras-da-casa/SKILL.md) é a página que todos leem. Comece por ela: escreva como a sua empresa fala e o que ela nunca promete.
- [`agents/`](agents) tem uma página de instruções para cada agente, todas com as mesmas seis partes.
- Depois de importar, mude tudo isso dentro do Paperclip. Mexer nos arquivos daqui não muda a sua empresa.

Os motivos por trás desse desenho estão em [Crie o seu escritório](../../docs/pt-BR/create-your-office.md).
