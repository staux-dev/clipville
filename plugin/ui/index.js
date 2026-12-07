// Clipville dentro do Paperclip. Duas peças, as duas levam à mesma tela cheia (office/index.html), que é um arquivo da
// extensão servido na mesma origem do Paperclip: por isso a tela lê o Paperclip com o login de quem está vendo.
//
// - ClipvillePage: a página /<prefixo>/clipville. É só a porta de entrada (o endereço curto, bom para o favorito):
//   troca a página pela tela cheia.
// - ClipvilleToolbarButton: o botão "Clipville" da barra de cima do Paperclip. Um link comum para a tela cheia, na
//   mesma aba; assim o navegador informa à tela de qual página a pessoa veio, e o botão "Paperclip" de lá volta para ela.
//
// O React vem do próprio Paperclip (ele troca o import "react" na hora de carregar).
import React from "react";

const h = React.createElement;

// O endereço dos arquivos precisa do id (UUID) da extensão: o Paperclip 2026.1117.0 devolve erro 500 quando recebe o
// nome "clipville" no lugar do id (a consulta por id quebra antes de ele tentar pelo nome). O id sai da lista de
// extensões com tela, que o Paperclip entrega a todo usuário logado. Uma busca só por página, dividida pelas duas peças.
let pluginIdPromise = null;
/** O id, depois de achado: quem é desenhado de novo já nasce com ele, sem um instante vazio (o botão piscava). */
let knownPluginId = null;
function findPluginId() {
  if (!pluginIdPromise) {
    pluginIdPromise = fetch("/api/plugins/ui-contributions", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const me = Array.isArray(list) ? list.find((p) => p && p.pluginKey === "clipville") : null;
        return me && me.pluginId ? String(me.pluginId) : "";
      })
      .catch(() => "");
    // Falhou (rede, login): a próxima tentativa busca de novo.
    pluginIdPromise.then((id) => {
      if (id) knownPluginId = id;
      else pluginIdPromise = null;
    });
  }
  return pluginIdPromise;
}

/** null = procurando; "" = não achou; senão, o id. */
function usePluginId() {
  const [id, setId] = React.useState(knownPluginId);
  React.useEffect(() => {
    if (id) return undefined;
    let alive = true;
    findPluginId().then((found) => {
      if (alive) setId(found);
    });
    return () => {
      alive = false;
    };
  }, []);
  return id;
}

function officeUrl(pluginId, companyId, prefix) {
  return (
    "/_plugins/" +
    encodeURIComponent(pluginId) +
    "/ui/office/index.html?company=" +
    encodeURIComponent(companyId) +
    (prefix ? "&prefix=" + encodeURIComponent(prefix) : "")
  );
}

// Idioma: o mesmo que a tela do escritório escolhe (a preferência salva nela, senão a do navegador). Aqui só português
// e inglês; em espanhol e francês fica o português, como o resto do Clipville.
function english() {
  try {
    const saved = String(window.localStorage.getItem("habblaud:locale") || "").toLowerCase();
    if (saved) return saved === "en" || saved.startsWith("en-");
  } catch (e) {
    // localStorage bloqueado: segue para os idiomas do navegador.
  }
  for (const l of navigator.languages || [navigator.language || ""]) {
    const s = String(l || "").toLowerCase().replace("_", "-");
    if (s === "en" || s.startsWith("en-")) return true;
    if (/^(pt|es|fr)(-|$)/.test(s)) return false;
  }
  return false;
}

const say = (pt, en) => (english() ? en : pt);

export function ClipvillePage(props) {
  const context = (props && props.context) || {};
  const companyId = context.companyId || "";
  const prefix = context.companyPrefix || "";
  const pluginId = usePluginId();
  const url = companyId && pluginId ? officeUrl(pluginId, companyId, prefix) : "";

  React.useEffect(() => {
    // replace, e não assign: o "voltar" do navegador pula esta porta de entrada e cai na página anterior.
    if (url) window.location.replace(url);
  }, [url]);

  const box = { padding: "16px" };
  if (!companyId) return h("p", { style: box }, say("Abra o Clipville de dentro de uma empresa.", "Open Clipville from inside a company."));
  if (pluginId === "") return h("p", { style: box }, say("Não consegui achar a extensão Clipville no Paperclip. Recarregue a página.", "Couldn't find the Clipville plugin in Paperclip. Reload the page."));
  if (!url) return h("p", { style: box }, say("Abrindo o escritório…", "Opening the office…"));
  return h(
    "p",
    { style: box },
    say("Abrindo o escritório… ", "Opening the office… "),
    h("a", { href: url, style: { textDecoration: "underline" } }, say("Se não abrir sozinho, clique aqui.", "If it doesn't open by itself, click here.")),
  );
}

// As classes são as do botão de contorno do próprio Paperclip (o mesmo que ele usa para atalho de extensão na barra):
// assim o botão acompanha o tema claro e o escuro. Como o Paperclip já usa essas classes, elas existem no CSS dele.
const TOOLBAR_CLASS =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium border bg-background shadow-xs " +
  "hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 h-8 px-3 shrink-0";

export function ClipvilleToolbarButton(props) {
  const context = (props && props.context) || {};
  const companyId = context.companyId || "";
  const prefix = context.companyPrefix || "";
  const pluginId = usePluginId();
  // Enquanto o id não chega, o botão já aparece, apontando para a porta de entrada (/<prefixo>/clipville), que leva à
  // mesma tela. Com o id, ele vai direto, sem passar pelo Paperclip de novo.
  const href = companyId && pluginId ? officeUrl(pluginId, companyId, prefix) : prefix ? "/" + encodeURIComponent(prefix) + "/clipville" : "";
  if (!href) return null;
  return h(
    "a",
    {
      href,
      title: say("Abrir o Clipville: o escritório dos agentes, em tela cheia", "Open Clipville: the agents' office, full screen"),
      className: TOOLBAR_CLASS,
      "data-clipville": "toolbar",
      style: { textDecoration: "none" },
    },
    // O prédio do Clipville em 9 x 9 pixels (as cores do ícone da tela).
    h(
      "svg",
      { width: 14, height: 14, viewBox: "0 0 9 9", "aria-hidden": "true", style: { imageRendering: "pixelated", flex: "none" } },
      h("rect", { x: 0, y: 0, width: 9, height: 1, fill: "#7cc8ff" }),
      h("rect", { x: 1, y: 1, width: 7, height: 8, fill: "#2b3550" }),
      h("rect", { x: 2, y: 2, width: 2, height: 2, fill: "#ffd36b" }),
      h("rect", { x: 5, y: 2, width: 2, height: 2, fill: "#ffd36b" }),
      h("rect", { x: 2, y: 5, width: 2, height: 2, fill: "#ffd36b" }),
      h("rect", { x: 5, y: 5, width: 2, height: 2, fill: "#7cc8ff" }),
      h("rect", { x: 0, y: 8, width: 9, height: 1, fill: "#ff8a5b" }),
    ),
    "Clipville",
  );
}

export default ClipvillePage;
