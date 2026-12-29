# Instalação

[Documentação](README.md) &middot; [English](../install.md)

O Clipville é uma pasta que o Paperclip carrega como extensão. Você monta a pasta uma vez, diz ao Paperclip onde ela está, e um botão **Clipville** aparece no alto de todas as páginas do Paperclip.

- [O que você precisa](#o-que-você-precisa)
- [No seu computador](#no-seu-computador)
- [Num servidor, para a equipe](#num-servidor-para-a-equipe)
- [Atualizar](#atualizar)
- [Remover](#remover)
- [Se algo der errado](#se-algo-der-errado)

## O que você precisa

| Você precisa de | Para quê |
| --- | --- |
| **Linux, macOS ou Windows com WSL2** | É onde o Paperclip roda. Estes passos foram testados no Linux |
| **Node.js 24.11 ou mais novo** | Roda o Paperclip |
| **Git e Docker** | Baixam e montam o Clipville. Depois da montagem, o Docker não é mais usado |
| **Uma ferramenta de IA para os agentes** | Assinatura do Claude ou do ChatGPT, ou uma chave de API. O Paperclip pede isso nas primeiras telas |
| **Uns 5 GB livres no disco** | Só o Paperclip ocupa mais de 3 GB |

O Clipville 0.13.0 foi testado com o Paperclip 2026.1117.0 e 2026.1221.0.

## No seu computador

**1. Instale e ligue o Paperclip.** Se ele já está rodando, pule este passo.

```bash
umask 022
npx --yes paperclipai@latest install --yes
paperclipai onboard --yes
```

A primeira linha faz diferença no Ubuntu. Sem ela, o instalador do Paperclip para e não diz o motivo.

Se o terminal responder `paperclipai: command not found`, procure na saída do instalador uma linha que começa com `export PATH=`. Rode essa linha e tente de novo.

Deixe esse terminal aberto, porque é nele que o Paperclip roda. No navegador, abra `http://localhost:3100`. As primeiras telas pedem o nome da sua organização, a conta de IA e o primeiro agente. Se a porta 3100 estiver ocupada, o Paperclip usa a seguinte e avisa no terminal.

**2. Monte o Clipville.** Abra outro terminal:

```bash
git clone https://github.com/staux-dev/clipville.git
cd clipville
CV_SO_MONTAR=1 CV_IMAGE=node:24-alpine CV_WORKDIR="$HOME/.clipville" \
  CV_PAPERCLIP_MODULES="$HOME/.paperclip/cli/current/node_modules" bash build.sh
```

A montagem baixa o Habblaud, aplica as nossas mudanças, roda os testes e deixa a extensão em `~/.clipville/out`. Não apague essa pasta: é dela que o Paperclip carrega o escritório.

**3. Instale a extensão.**

```bash
paperclipai plugin install "$HOME/.clipville/out" --local
```

A resposta deve ser `Installed clipville v0.13.0 (ready)`. Pode ignorar a linha sobre `pnpm dev`: ela é para quem escreve extensões.

**4. Abra o escritório.** Recarregue o Paperclip e clique em **Clipville**, no alto da página:

<p align="center"><img src="../images/pt-BR/paperclip-button.png" alt="O alto da página do Paperclip, com o botão Clipville à direita" width="720"></p>

Seus agentes já estão lá, todos na mesma sala. O próximo passo é [criar o seu escritório](create-your-office.md).

## Num servidor, para a equipe

Os passos são os mesmos, com três diferenças.

**Ligue o Paperclip com login**, para cada pessoa ter a própria conta:

```bash
paperclipai onboard --yes --bind lan --install-service
```

O `--bind lan` faz o Paperclip responder na rede e liga o login (com `--bind tailnet`, ele fica só dentro do Tailscale). O `--install-service` mantém o Paperclip rodando depois que você fecha o terminal. O comando mostra um link de convite que só funciona uma vez: abra esse link para criar a primeira conta de administrador. Antes de abrir o servidor para a internet, leia o que a [documentação do Paperclip](https://docs.paperclip.ing) diz sobre HTTPS.

**Entre com a sua conta antes de instalar a extensão**, porque só um administrador pode instalar:

```bash
paperclipai auth login --instance-admin
paperclipai plugin install "$HOME/.clipville/out" --local
```

O primeiro comando mostra um link para você aprovar no navegador.

**Convide as outras pessoas** no Paperclip, em Settings, Members, Invites. Quem pode abrir a empresa pode abrir o escritório dela. Só o dono e os administradores mudam as salas e os personagens.

<details>
<summary><strong>Publicar numa pasta que só o root pode mudar</strong></summary>
<br>

Num servidor, talvez você não queira que o usuário dos agentes possa mexer na extensão. Rode a montagem como root, sem o `CV_SO_MONTAR`:

```bash
sudo CV_IMAGE=node:24-alpine CV_PAPERCLIP_MODULES=/caminho/do/paperclip/node_modules bash build.sh
paperclipai plugin install /opt/clipville --local
```

Ela vai para `/opt/clipville`, e a montagem anterior fica em `/opt/clipville.anterior`. Dá para mudar todos os caminhos: veja o começo do [`build.sh`](../../build.sh).
</details>

## Atualizar

Com nenhum agente rodando:

```bash
cd clipville && git pull
CV_SO_MONTAR=1 CV_IMAGE=node:24-alpine CV_WORKDIR="$HOME/.clipville" \
  CV_PAPERCLIP_MODULES="$HOME/.paperclip/cli/current/node_modules" bash build.sh
paperclipai plugin uninstall clipville
paperclipai plugin install "$HOME/.clipville/out" --local
```

As salas e os personagens continuam lá: o comando de desinstalar só apaga os dois com `--force`. Não use o `plugin upgrade`, porque o Paperclip 2026.1117.0 recusa a atualização que pede uma permissão nova e desliga a extensão.

## Remover

```bash
paperclipai plugin uninstall clipville
```

O Paperclip, os agentes e as tarefas ficam como estavam. Com `--force`, as salas e os personagens também são apagados. Depois disso, pode apagar as pastas `clipville` e `~/.clipville`.

## Se algo der errado

| O que aparece | Por quê | O que fazer |
| --- | --- | --- |
| Não tem botão **Clipville** | A página é antiga, ou a extensão não ligou | Recarregue a página. Depois rode `paperclipai plugin list`: o Clipville tem de estar `ready` |
| `API error 403: User access required` | O seu Paperclip tem login, e o terminal não entrou | `paperclipai auth login --instance-admin` |
| A montagem para em `@paperclipai/plugin-sdk` | Ela não achou a pasta do Paperclip | Aponte o `CV_PAPERCLIP_MODULES` para a pasta `node_modules` do seu Paperclip |
| `permission denied` quando o Docker começa | O seu usuário não pode usar o Docker | Entre no grupo `docker` e abra a sessão de novo |
| O instalador do Paperclip para sem dizer nada | No Ubuntu, os arquivos novos podem ser mudados pelo grupo, e o Paperclip não aceita isso | Rode `umask 022` e instale de novo |
| A extensão foi parar no Paperclip errado | Tem mais de um na máquina | Acrescente `--api-base http://localhost:3101`, com a porta do certo |
| O agente novo aparece como **Pausado** | O Paperclip ainda está conferindo a conta de IA dele | Abra o agente no Paperclip, em **Harness / Runtime**, e clique em **Run test** |
| O cartão de uso do plano está sem números | Nenhum agente rodou nessa conta ainda | Espere a primeira rodada, ou ligue o [medidor de uso](reference.md#medidor-de-uso) |
| Um colega fala de uma pergunta que você não vê | A pergunta é de quem pediu a tarefa | Está tudo certo. Para você, o agente aparece esperando essa pessoa |

Não resolveu? O `paperclipai doctor` confere o Paperclip, e o `paperclipai plugin logs clipville` mostra o que a extensão registrou. Se ainda assim não der, [abra uma issue](https://github.com/staux-dev/clipville/issues) com as duas respostas. Antes, tire nomes, chaves e endereços.
