// Processo de fundo da extensão Clipville. Desde a versão 0.6.0 (etapa 5) ele guarda a configuração do escritório
// (salas, quem fica em cada uma, nomes das contas de IA) no próprio Paperclip, separada por empresa, e é quem decide
// se um pedido de gravação passa. Desde a 0.7.0 (etapa 4) guarda também o boneco de cada agente, numa gaveta própria
// ao lado da configuração. Desde a 0.9.0 sabe também quem está com o Clipville aberto (a presença), só na memória.
// Desde a 0.9.1 lê os números do medidor de uso (meter/meter.mjs), um arquivo por conta numa pasta, e os manda junto
// com a presença, só para quem é da empresa da leitura.
// O resto da tela continua lendo o Paperclip pelo navegador de quem abre a página.
// O build empacota o SDK do Paperclip e os formatos (../habblaud/office-format.js, character-format.js e
// meter-format.js) junto (worker.js).
//
// Travas:
// - só pessoa grava: o Paperclip entrega quem pede (actor.type "user", "agent" ou "system"), montado por ele, e tudo o
//   que não for "user" é recusado. A rota de ações aceita chave de agente; por isso a trava fica aqui (e no filtro dos
//   agentes do servidor);
// - só o dono e o administrador da empresa gravam (05/12/2026, e para os bonecos, 06/12/2026): o papel
//   é conferido na lista de membros a cada gravação;
// - a empresa é a que o Paperclip conferiu e mandou junto (params.companyId), nunca a do corpo do pedido;
// - a configuração e os bonecos são conferidos inteiros antes de gravar, e o log não leva o conteúdo.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";
import { cleanConfig } from "../habblaud/office-format.js";
import { CHARACTER_LIMITS, cleanAgentKey, cleanCharacter, cleanCharacters } from "../habblaud/character-format.js";
import { METER_LIMITS, cleanMeterReading } from "../habblaud/meter-format.js";

const KEY = "config";
const PREV = "config.prev";
/** Os bonecos (etapa 4): { rev, updatedAt, updatedBy, items: { <código do agente>: { seed?, look?, parts? } } }. */
const CHARS = "characters";
/** O valor de antes da última troca de todos (o Importar). Sem botão na tela: serve para recuperar pelo terminal. */
const CHARS_PREV = "characters.prev";
const EDIT_ROLES = new Set(["owner", "admin"]);

const plugin = definePlugin({
  async setup(ctx) {
    const at = (companyId, stateKey) => ({ scopeKind: "company", scopeId: companyId, stateKey });

    /** Fila por empresa: ler, comparar e gravar não é atômico entre dois pedidos, então um espera o outro. */
    const queues = new Map();
    function queued(companyId, work) {
      const before = queues.get(companyId) ?? Promise.resolve();
      const next = before.catch(() => undefined).then(work);
      const tail = next.catch(() => undefined);
      queues.set(companyId, tail);
      void tail.then(() => {
        if (queues.get(companyId) === tail) queues.delete(companyId);
      });
      return next;
    }

    /** Quem pede: pessoa logada, na empresa conferida pelo Paperclip. Senão, { ok: false, code: "forbidden" }. */
    function person(params, context) {
      const companyId = typeof params?.companyId === "string" ? params.companyId : "";
      const actor = context?.actor;
      if (!companyId || actor?.type !== "user" || !actor.userId) return { ok: false, code: "forbidden" };
      if (context.companyId && context.companyId !== companyId) return { ok: false, code: "forbidden" };
      return { ok: true, companyId, userId: actor.userId };
    }

    async function roleOf(companyId, userId) {
      const members = await ctx.access.members.list({ companyId });
      const m = (Array.isArray(members) ? members : []).find((x) => x?.principalType === "user" && x.principalId === userId && x.status === "active");
      return typeof m?.membershipRole === "string" ? m.membershipRole : null;
    }

    const baseOf = (params) => (Number.isInteger(params?.baseRev) && params.baseRev >= 0 ? params.baseRev : null);
    const revOf = (v) => (v && Number.isInteger(v.rev) ? v.rev : 0);
    const stored = (v) => (v && typeof v === "object" && v.config && typeof v.config === "object" ? v : null);

    /** Ações que gravam: pessoa, papel, versão de partida igual à guardada; tudo dentro da fila da empresa. */
    function writer(work) {
      return async (params, context) => {
        const who = person(params, context);
        if (!who.ok) return who;
        const baseRev = baseOf(params);
        if (baseRev === null) return { ok: false, code: "invalid", msg: "Pedido sem a versão de partida.", args: [] };
        return queued(who.companyId, async () => {
          const role = await roleOf(who.companyId, who.userId);
          if (!EDIT_ROLES.has(role)) return { ok: false, code: "forbidden" };
          const cur = stored(await ctx.state.get(at(who.companyId, KEY)));
          if (revOf(cur) !== baseRev) return { ok: false, code: "conflict", rev: revOf(cur) };
          const prev = stored(await ctx.state.get(at(who.companyId, PREV)));
          return work({ ...who, params, cur, prev });
        });
      };
    }

    /** A versão nova é sempre maior que a atual e que a anterior (depois de "voltar ao padrão", a atual volta a 0). */
    const nextRev = (cur, prev) => Math.max(revOf(cur), revOf(prev)) + 1;

    // ---------------------------------------------------------------- bonecos (etapa 4)
    const storedChars = (v) => (v && typeof v === "object" && v.items && typeof v.items === "object" && !Array.isArray(v.items) ? v : null);
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    /** Grava a chave como propriedade própria, mesmo um código "__proto__" (a atribuição comum trocaria o protótipo). */
    const put = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });

    /**
     * Ações que gravam bonecos: pessoa, papel, tudo dentro da fila da empresa. Sem versão de partida: dentro da fila,
     * cada ação lê o valor atual, muda só o que lhe cabe e grava com rev + 1. Duas pessoas em bonecos diferentes não se
     * atrapalham; no mesmo boneco vale o último.
     */
    function characterWriter(work) {
      return async (params, context) => {
        const who = person(params, context);
        if (!who.ok) return who;
        return queued(who.companyId, async () => {
          const role = await roleOf(who.companyId, who.userId);
          if (!EDIT_ROLES.has(role)) return { ok: false, code: "forbidden" };
          const cur = storedChars(await ctx.state.get(at(who.companyId, CHARS)));
          return work({ ...who, params, cur });
        });
      };
    }

    async function writeChars(companyId, userId, cur, items) {
      const value = { rev: revOf(cur) + 1, updatedAt: new Date().toISOString(), updatedBy: userId, items };
      await ctx.state.set(at(companyId, CHARS), value);
      return value;
    }

    const badAgent = () => ({ ok: false, code: "invalid", msg: "Um boneco é de um agente com código fora do tamanho (1 a {0} letras).", args: [CHARACTER_LIMITS.agentKey] });

    ctx.data.register("config", async (params) => {
      const companyId = typeof params?.companyId === "string" ? params.companyId : "";
      if (!companyId) throw new Error("company required");
      const [cur, prev, chars] = await Promise.all([ctx.state.get(at(companyId, KEY)), ctx.state.get(at(companyId, PREV)), ctx.state.get(at(companyId, CHARS))]);
      const c = stored(cur);
      const ch = storedChars(chars);
      // Os bonecos vão junto, para a tela continuar fazendo um pedido só a cada 30 segundos.
      const characters = ch ? { rev: revOf(ch), items: ch.items } : { rev: 0, items: {} };
      // Sem `updatedBy`: é o id de uma pessoa, e a tela não precisa dele.
      return c
        ? { rev: revOf(c), updatedAt: c.updatedAt ?? null, config: c.config, hasPrevious: !!stored(prev), characters }
        : { rev: 0, config: null, hasPrevious: !!stored(prev), characters };
    });

    ctx.actions.register("can-edit", async (params, context) => {
      const who = person(params, context);
      if (!who.ok) return { ok: true, canEdit: false, role: null };
      const role = await roleOf(who.companyId, who.userId);
      return { ok: true, canEdit: EDIT_ROLES.has(role), role };
    });

    ctx.actions.register(
      "save-config",
      writer(async ({ companyId, userId, params, cur, prev }) => {
        const clean = cleanConfig(params.config);
        if (!clean.ok) return clean;
        const value = { rev: nextRev(cur, prev), updatedAt: new Date().toISOString(), updatedBy: userId, config: clean.config };
        if (cur) await ctx.state.set(at(companyId, PREV), cur);
        await ctx.state.set(at(companyId, KEY), value);
        ctx.logger.info("Clipville: configuração do escritório gravada", { companyId, rev: value.rev, by: userId });
        return { ok: true, rev: value.rev, updatedAt: value.updatedAt, config: value.config, hasPrevious: !!(cur ?? prev) };
      }),
    );

    ctx.actions.register(
      "restore-previous",
      writer(async ({ companyId, userId, cur, prev }) => {
        if (!prev) return { ok: false, code: "nothing_to_restore" };
        // Confere de novo: o formato pode ter ficado mais exigente desde que a anterior foi gravada.
        const clean = cleanConfig(prev.config);
        if (!clean.ok) return { ok: false, code: "nothing_to_restore" };
        const value = { rev: nextRev(cur, prev), updatedAt: new Date().toISOString(), updatedBy: userId, config: clean.config };
        if (cur) await ctx.state.set(at(companyId, PREV), cur);
        else await ctx.state.delete(at(companyId, PREV));
        await ctx.state.set(at(companyId, KEY), value);
        ctx.logger.info("Clipville: configuração anterior do escritório restaurada", { companyId, rev: value.rev, by: userId });
        return { ok: true, rev: value.rev, updatedAt: value.updatedAt, config: value.config, hasPrevious: !!cur };
      }),
    );

    ctx.actions.register(
      "reset-config",
      writer(async ({ companyId, userId, cur, prev }) => {
        if (!cur) return { ok: true, rev: 0, config: null, hasPrevious: !!prev };
        await ctx.state.set(at(companyId, PREV), cur);
        await ctx.state.delete(at(companyId, KEY));
        ctx.logger.info("Clipville: configuração do escritório voltou ao padrão", { companyId, rev: 0, by: userId });
        return { ok: true, rev: 0, config: null, hasPrevious: true };
      }),
    );

    // O boneco de um agente, pelo editor. Boneco vazio volta ao sorteio. O agente não precisa existir: o código é só a
    // chave do mapa, e o boneco de um agente apagado fica guardado sem fazer mal.
    ctx.actions.register(
      "save-character",
      characterWriter(async ({ companyId, userId, params, cur }) => {
        const agentId = cleanAgentKey(params.agentId);
        if (!agentId) return badAgent();
        const clean = cleanCharacter(params.character, agentId);
        if (!clean.ok) return clean;
        const items = { ...(cur?.items ?? {}) };
        if (clean.empty) {
          if (!has(items, agentId)) return { ok: true, rev: revOf(cur), items };
          delete items[agentId];
        } else {
          if (!has(items, agentId) && Object.keys(items).length >= CHARACTER_LIMITS.items) return { ok: false, code: "too_many", args: [CHARACTER_LIMITS.items] };
          put(items, agentId, clean.character);
        }
        const value = await writeChars(companyId, userId, cur, items);
        ctx.logger.info(clean.empty ? "Clipville: boneco voltou ao sorteio" : "Clipville: boneco gravado", { companyId, rev: value.rev, by: userId, agentId });
        return { ok: true, rev: value.rev, items };
      }),
    );

    // "Voltar ao sorteio". Sem boneco guardado, responde ok do mesmo jeito (o pedido repetido não é erro) e não grava.
    ctx.actions.register(
      "reset-character",
      characterWriter(async ({ companyId, userId, params, cur }) => {
        const agentId = cleanAgentKey(params.agentId);
        if (!agentId) return badAgent();
        const items = { ...(cur?.items ?? {}) };
        if (!has(items, agentId)) return { ok: true, rev: revOf(cur), items };
        delete items[agentId];
        const value = await writeChars(companyId, userId, cur, items);
        ctx.logger.info("Clipville: boneco voltou ao sorteio", { companyId, rev: value.rev, by: userId, agentId });
        return { ok: true, rev: value.rev, items };
      }),
    );

    // Troca todos os bonecos de uma vez (o Importar da janela "Configurar escritório"). O valor de antes fica em
    // "characters.prev", para recuperar pelo terminal um Importar feito por engano.
    ctx.actions.register(
      "replace-characters",
      characterWriter(async ({ companyId, userId, params, cur }) => {
        const clean = cleanCharacters(params.items);
        if (!clean.ok) return clean;
        if (cur) await ctx.state.set(at(companyId, CHARS_PREV), cur);
        const value = await writeChars(companyId, userId, cur, clean.items);
        ctx.logger.info("Clipville: bonecos trocados pelo Importar", { companyId, rev: value.rev, by: userId, count: Object.keys(clean.items).length });
        return { ok: true, rev: value.rev, items: clean.items };
      }),
    );

    // ---------------------------------------------------------------- quem está no Clipville (0.9.0)
    // Cada tela aberta avisa "estou aqui" a cada 30 segundos e na hora em que a aba muda de visibilidade; a resposta é
    // quem mais está com o Clipville aberto na mesma empresa. Tudo só na memória deste processo: nada vai para o banco
    // nem para arquivo, e depois de um reinício a lista se refaz no próximo aviso de cada tela. Quem é a pessoa e a
    // empresa vêm do Paperclip (person()); do pedido, só se aceita "aba à vista ou não" e o código da aba. Desde a
    // 0.9.1, cada aba conta separada: a pessoa aparece à vista se qualquer aba dela estiver à vista (antes valia o último
    // aviso, e a aba de trás deixava o rosto cinza com a da frente aberta).
    const PRESENCE_TTL_MS = 90_000;
    const MEMBERS_TTL_MS = 60_000;
    /** Abas guardadas por pessoa: a mais antiga sai quando passa disso. */
    const TABS_MAX = 10;
    const TAB_ID = /^[A-Za-z0-9-]{1,64}$/;
    /** Por empresa: código da pessoa -> { since, tabs: Map<código da aba, { at, visible }> } (horas em ms). */
    const presence = new Map();
    /**
     * Os membros ativos de cada empresa, guardados por 60 segundos só para a presença (dois avisos por minuto por tela).
     * As gravações continuam conferindo o papel na lista do Paperclip a cada pedido.
     */
    const activeMembers = new Map();

    async function membersOf(companyId, now) {
      const hit = activeMembers.get(companyId);
      if (hit && now - hit.at < MEMBERS_TTL_MS) return hit.ids;
      const members = await ctx.access.members.list({ companyId });
      const ids = new Set(
        (Array.isArray(members) ? members : [])
          .filter((x) => x?.principalType === "user" && x.status === "active" && typeof x.principalId === "string")
          .map((x) => x.principalId),
      );
      activeMembers.set(companyId, { at: now, ids });
      return ids;
    }

    // ---------------------------------------------------------------- o medidor de uso (0.9.1)
    // O medidor (meter/meter.mjs, um programa sem IA fora do Paperclip) grava um arquivo por conta numa pasta. Aqui a
    // pasta é só lida, no máximo a cada 10 segundos, cada arquivo é conferido (meter-format.js) e os números vão junto
    // com a resposta da presença, só para quem é da empresa da leitura. Sem a pasta, a instalação não tem medidor, e o
    // cartão de uso continua vindo só das rodadas dos agentes.
    const METER_SCAN_MS = 10_000;
    let meterScanAt = 0;
    let meterReadings = [];

    async function meterFor(companyId, now) {
      if (now - meterScanAt >= METER_SCAN_MS) {
        meterScanAt = now;
        const dir = process.env.CLIPVILLE_USAGE_DIR || "/var/lib/clipville-usage";
        const found = [];
        try {
          const names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort().slice(0, METER_LIMITS.files);
          for (const name of names) {
            try {
              const path = join(dir, name);
              const info = await stat(path);
              if (!info.isFile() || info.size > METER_LIMITS.bytes) continue;
              const reading = cleanMeterReading(JSON.parse(await readFile(path, "utf8")));
              if (reading) found.push(reading);
            } catch {
              // Arquivo fora do formato ou trocado no meio da leitura: fica de fora desta vez.
            }
          }
        } catch {
          // Sem a pasta: esta instalação não tem medidor.
        }
        meterReadings = found;
      }
      return meterReadings.filter((r) => r.companyId === companyId).map(({ companyId: _company, ...r }) => r);
    }

    ctx.actions.register("presence", async (params, context) => {
      const who = person(params, context);
      if (!who.ok) return who;
      const now = Date.now();
      const members = await membersOf(who.companyId, now);
      if (!members.has(who.userId)) return { ok: false, code: "forbidden" };
      let company = presence.get(who.companyId);
      if (!company) presence.set(who.companyId, (company = new Map()));
      for (const [userId, p] of company) {
        if (!members.has(userId)) {
          company.delete(userId);
          continue;
        }
        for (const [tab, t] of p.tabs) if (now - t.at > PRESENCE_TTL_MS) p.tabs.delete(tab);
        if (!p.tabs.size) company.delete(userId);
      }
      let mine = company.get(who.userId);
      if (!mine) company.set(who.userId, (mine = { since: now, tabs: new Map() }));
      // Tela de antes da 0.9.1 (sem código de aba): conta como uma aba só.
      const tab = typeof params?.tab === "string" && TAB_ID.test(params.tab) ? params.tab : "-";
      if (!mine.tabs.has(tab) && mine.tabs.size >= TABS_MAX) {
        const oldest = [...mine.tabs].sort((a, b) => a[1].at - b[1].at)[0];
        if (oldest) mine.tabs.delete(oldest[0]);
      }
      mine.tabs.set(tab, { at: now, visible: params?.visible === true });
      // Por ordem de chegada; sem a hora do último aviso nem as abas, que a tela não precisa.
      const people = [...company]
        .sort((a, b) => a[1].since - b[1].since)
        .map(([userId, p]) => ({ userId, visible: [...p.tabs.values()].some((t) => t.visible), since: new Date(p.since).toISOString() }));
      return { ok: true, people, usage: await meterFor(who.companyId, now) };
    });

    ctx.logger.info("Clipville 0.9.2 pronto: guarda a configuração do escritório e os bonecos, sabe quem está com o Clipville aberto e repassa os números do medidor de uso; a tela lê o Paperclip pelo navegador de quem abre a página.");
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
