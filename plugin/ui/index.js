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
    // O símbolo do Clipville, a casa que conversa, em 16 x 16 pixels.
    h(
      "svg",
      { width: 16, height: 16, viewBox: "0 0 16 16", shapeRendering: "crispEdges", "aria-hidden": "true", style: { flex: "none" } },
      h("path", { fill: "#171b26", d: "M7 0h2v1h-2zM6 1h1v1h-1zM9 1h1v1h-1zM5 2h1v1h-1zM10 2h1v1h-1zM4 3h1v1h-1zM11 3h1v1h-1zM3 4h1v1h-1zM12 4h1v1h-1zM2 5h1v1h-1zM13 5h1v1h-1zM1 6h1v1h-1zM14 6h1v1h-1zM2 7h1v1h-1zM13 7h1v1h-1zM2 8h1v1h-1zM5 8h2v1h-2zM9 8h2v1h-2zM13 8h1v1h-1zM2 9h1v1h-1zM5 9h2v1h-2zM9 9h2v1h-2zM13 9h1v1h-1zM2 10h1v1h-1zM13 10h1v1h-1zM2 11h1v1h-1zM13 11h1v1h-1zM2 12h1v1h-1zM8 12h1v1h-1zM13 12h1v1h-1zM3 13h3v1h-3zM8 13h5v1h-5zM5 14h1v1h-1zM7 14h1v1h-1zM5 15h2v1h-2z" }),
      h("path", { fill: "#f4f1ea", d: "M3 7h10v1h-10zM3 8h2v1h-2zM7 8h2v1h-2zM11 8h2v1h-2zM3 9h2v1h-2zM7 9h2v1h-2zM11 9h2v1h-2zM3 10h10v1h-10zM3 11h10v1h-10zM6 12h2v1h-2zM6 13h2v1h-2zM6 14h1v1h-1z" }),
      h("path", { fill: "#fac665", d: "M7 1h2v1h-2zM6 2h4v1h-4zM5 3h6v1h-6zM4 4h8v1h-8zM3 5h10v1h-10z" }),
      h("path", { fill: "#d98b2b", d: "M2 6h12v1h-12z" }),
      h("path", { fill: "#b9b3a6", d: "M3 12h3v1h-3zM9 12h4v1h-4z" }),
    ),
    "Clipville",
  );
}

export default ClipvillePage;
