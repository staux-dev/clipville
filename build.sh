#!/usr/bin/env bash
# Monta a extensão Clipville e publica a pasta que o Paperclip instala (padrão: /opt/clipville).
# Uso, como root no servidor do Paperclip:  bash build.sh
# Só montar, sem publicar (para conferir antes, com o pacote em $CV_WORKDIR/out):  CV_SO_MONTAR=1 bash build.sh
#
# Caminhos, todos com padrão (os do servidor da Staux) e trocáveis por variável de ambiente:
#   CV_WORKDIR            pasta de trabalho (padrão /root/clipville)
#   CV_SRC                este repositório (padrão: a pasta deste arquivo)
#   CV_HABBLAUD_REPO      de onde clonar o Habblaud (padrão /opt/habblaud se existir, senão o GitHub do Habblaud)
#   CV_IMAGE              imagem Docker com Node 24 para compilar (padrão habblaud:local, a imagem do próprio Habblaud)
#   CV_PAPERCLIP_MODULES  node_modules do Paperclip instalado, com o @paperclipai/plugin-sdk
#                         (padrão /home/paperclip/.paperclip/cli/current/node_modules)
#   CV_DEST               onde publicar (padrão /opt/clipville; a versão anterior fica em $CV_DEST.anterior)
# A compilação roda num contêiner, sem scripts de instalação dos pacotes.
set -euo pipefail
W=${CV_WORKDIR:-/root/clipville}
SRC=${CV_SRC:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}
HB=$W/habblaud
OUT=$W/out
DEST=${CV_DEST:-/opt/clipville}
TAG=v1.0.3
PATCH=$SRC/patches/habblaud-1.0.3.patch
PC_MODULES=${CV_PAPERCLIP_MODULES:-/home/paperclip/.paperclip/cli/current/node_modules}
IMAGE=${CV_IMAGE:-habblaud:local}
if [ -n "${CV_HABBLAUD_REPO:-}" ]; then HB_REPO=$CV_HABBLAUD_REPO
elif [ -d /opt/habblaud/.git ]; then HB_REPO=/opt/habblaud
else HB_REPO=https://github.com/marmottajr/habblaud.git; fi
[ -d "$PC_MODULES/@paperclipai/plugin-sdk" ] || { echo "ERRO: não achei o @paperclipai/plugin-sdk em $PC_MODULES (CV_PAPERCLIP_MODULES)" >&2; exit 1; }
mkdir -p "$W"

# 1. Habblaud fixo na versão 1.0.3, sem sobra de montagem anterior
if [ ! -d "$HB/.git" ]; then git clone -q "$HB_REPO" "$HB"; fi
cd "$HB"
git checkout -q -f "$TAG"
git clean -fdq -e node_modules

# 2. O que o Clipville muda na tela do Habblaud
# 2a. O remendo: os pontos de encaixe nos arquivos do Habblaud (nome e logo, textos, balão de erro, botão "Conversar",
#     tokens, janela "Vida social"; desde a 0.6.0, o grupo "Escritório" das Configurações, o botão "Novo agente", o
#     renomear sala e os textos em inglês; desde a 0.7.0, o editor do boneco sem o campo de nome, com "Feminino" e
#     "Masculino" e o lápis para quem pode mudar o escritório; desde a 0.7.1, as peças novas do boneco e o tr() que passa
#     também os textos trocados pelo dicionário; desde a 0.8.0, o painel "Meu dia" com os números do Clipville; desde a
#     0.9.0, os cartões de uso do plano com a origem "clipville", preenchidos pela ponte; desde a 0.9.1, a origem "medidor
#     do escritório" na dica do cartão e as peças "penteado para trás" e "barba grisalha") e os caminhos de arquivos
#     relativos, porque a tela mora em /_plugins/<id>/ui/office/ e não na raiz do site. Se o
#     remendo não encaixar, a montagem para aqui.
git apply --whitespace=nowarn "$PATCH"
# 2b. Os arquivos próprios do Clipville
mkdir -p client/src/clipville
for f in adapter.ts ui.ts help.ts agent-extra.ts answer-card.ts attachment-view.ts md-lite.ts paperclip-link.ts chat-model.ts chat-parts.ts chat-window.ts inbox.ts \
  office-config.ts office-format.js office-format.d.ts character-format.js character-format.d.ts locale-en.ts clipville.css \
  staux-credito.html history.ts history.test.ts day-extra.ts usage-log.ts usage-log.test.ts engines.ts engines.test.ts \
  form-format.js form-format.d.ts request-form.ts; do
  cp "$SRC/habblaud/$f" "client/src/clipville/$f"
done
cp "$SRC/habblaud/texts.ts" shared/clipville-texts.ts
cp "$SRC/habblaud/types.ts" shared/clipville-types.ts
# 2c. A placa da recepção com o nome "Clipville" (gerada por placa.mjs) e, desde a 0.13.2, o símbolo do Clipville (a casa
#     que conversa) no lugar do prédio do Habblaud: barra de cima, tela de abertura, ícone da aba e ícone de aplicativo
cp "$SRC"/habblaud/assets/*.png client/public/assets/brand/
if grep -rn -E "['\"\`]/assets/" client/src client/index.html | grep -v '\.test\.ts'; then
  echo "ERRO: sobrou caminho absoluto de arquivo na tela" >&2; exit 1
fi

# 3. Compila a tela (Vite) e empacota o processo de fundo com o SDK do Paperclip (esbuild)
# Antes, desde a 0.7.0: as listas de peças do boneco (character-format.js) têm de ser as mesmas do Habblaud desta
# versão; se uma versão nova do Habblaud mudar uma lista, a montagem para aqui. Desde a 0.8.0, também os testes do
# histórico do "Meu dia" e da linha do tempo (history.test.ts) têm de passar; desde a 0.9.0, também os da leitura do uso
# do plano no registro da rodada (usage-log.test.ts); desde a 0.9.1, também os do medidor de uso (meter.test.mjs) e os do
# processo de fundo (worker.test.mjs: configuração, bonecos, presença por aba e a leitura da pasta do medidor). Desde a
# 0.11.0, também os dos formulários de pedido (form-format.test.mjs) e os da conferência da configuração
# (office-format.test.mjs), que passa a conferir os formulários.
rm -rf "$OUT"; mkdir -p "$OUT/dist/ui"
docker run --rm --user 0:0 \
  -v "$HB":/app -v "$SRC":/src:ro -v "$OUT":/out -v "$PC_MODULES":/pc:ro -w /app \
  -e NODE_PATH=/pc -e npm_config_update_notifier=false "$IMAGE" sh -ec '
    CV_HABBLAUD=/app node --test --test-reporter=dot /src/habblaud/character-format.test.mjs
    node --test --test-reporter=dot /src/meter/meter.test.mjs /src/plugin/worker.test.mjs
    node --test --test-reporter=dot /src/habblaud/form-format.test.mjs /src/habblaud/office-format.test.mjs
    npm ci --include=dev --ignore-scripts --no-audit --no-fund --loglevel=error
    ./node_modules/.bin/vitest run client/src/clipville/history.test.ts client/src/clipville/usage-log.test.ts client/src/clipville/engines.test.ts
    ./node_modules/.bin/tsc --noEmit -p tsconfig.json
    ./node_modules/.bin/vite build --config vite.config.ts --base ./ --logLevel warn
    ./node_modules/.bin/esbuild /src/plugin/worker.src.js --bundle --platform=node --format=esm --target=node24 \
      --outfile=/out/dist/worker.js --log-level=warning \
      "--banner:js=import { createRequire as __cvRequire } from \"module\"; const require = __cvRequire(import.meta.url);"
  '

# 4. Monta o pacote da extensão
cp -a "$HB/dist/client" "$OUT/dist/ui/office"
# A configuração padrão do produto, neutra (desde a 0.6.0 a configuração da empresa fica guardada no Paperclip).
cp "$SRC/habblaud/clipville.default.json" "$OUT/dist/ui/office/clipville.default.json"
cp "$SRC/plugin/package.json" "$OUT/package.json"
cp "$SRC/plugin/manifest.js" "$OUT/dist/manifest.js"
cp "$SRC/plugin/ui/index.js" "$OUT/dist/ui/index.js"
cp "$SRC/NOTICE.md" "$OUT/NOTICE.md"
cp "$HB/LICENSE" "$OUT/dist/ui/office/LICENSE-habblaud.txt"
cp "$PC_MODULES/@paperclipai/plugin-sdk/LICENSE" "$OUT/dist/LICENSE-paperclip-plugin-sdk.txt"

# Conferências: nenhum endereço absoluto de arquivo no HTML e no CSS gerados; o nome novo está na página
if grep -rn -E '(src|href|content)="/(assets|manifest)' "$OUT/dist/ui/office/index.html"; then
  echo "ERRO: endereço absoluto no index.html" >&2; exit 1
fi
if grep -rln 'url(/' "$OUT/dist/ui/office/bundle" --include='*.css'; then
  echo "ERRO: endereço absoluto no CSS" >&2; exit 1
fi
grep -q '<title>Clipville</title>' "$OUT/dist/ui/office/index.html" || { echo "ERRO: a página não saiu com o nome Clipville" >&2; exit 1; }
node --check "$OUT/dist/worker.js"
node --check "$OUT/dist/ui/index.js"

if [ "${CV_SO_MONTAR:-}" = 1 ]; then echo "montado em $OUT (não publicado)"; exit 0; fi

# 5. Publica em /opt/clipville (dono root, ninguém mais escreve), guardando a anterior
if [ -d "$DEST" ]; then rm -rf "$DEST.anterior"; cp -a "$DEST" "$DEST.anterior"; fi
rm -rf "$DEST.novo"; cp -a "$OUT" "$DEST.novo"
chown -R root:root "$DEST.novo"; chmod -R u=rwX,go=rX "$DEST.novo"
rm -rf "$DEST"; mv "$DEST.novo" "$DEST"
du -sh "$DEST"
echo "pronto: $DEST"
