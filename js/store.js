/*
 * Camada de dados do Mapa de Rede sobre o Supabase.
 *
 * Expõe a mesma interface usada pelo app (estilo "documentos"):
 *   Store.db.collection("pontos").orderBy("ordem").onSnapshot(cb, onErr)
 *   Store.db.collection("pontos").doc()            -> referência com id novo
 *   Store.db.doc("pontos/<id>").set(obj) | update(obj) | delete()
 *   Store.assets.upload(blob, {pasta}) -> {id}      (id = caminho no bucket)
 *   Store.assets.delete(id)
 *   Store.url(id)                                   -> URL assinada (síncrona, já em cache)
 *
 * Os nomes de campo do app (camelCase) são convertidos para as colunas do banco.
 */
(function () {
  const cfg = window.MAPA_CONFIG || {};
  const baseUrl = (cfg.supabaseUrl || "").trim().replace(/\/(rest|auth|storage)\/v1.*$/, "").replace(/\/+$/, "");
  const sb = window.supabase.createClient(baseUrl, cfg.supabaseAnonKey);
  const BUCKET = "mapa";
  const URL_TTL = 60 * 60 * 24; // 24 h

  // --- Mapeamento app <-> banco -------------------------------------------
  const MAP = {
    unidades: { id: "id", nome: "nome", ordem: "ordem" },
    plantas:  { id: "id", unidadeId: "unidade_id", nome: "nome", assetId: "arquivo", w: "largura", h: "altura", ordem: "ordem" },
    pontos:   { id: "id", plantaId: "planta_id", titulo: "titulo", categoria: "categoria", local: "local", descricao: "descricao",
                x: "x", y: "y", equipamentos: "equipamentos", fotos: "fotos", atualizadoEm: "atualizado_em" },
  };
  const toRow = (t, o) => { const r = {}; for (const [k, c] of Object.entries(MAP[t])) if (o[k] !== undefined && k !== "atualizadoEm") r[c] = o[k]; return r; };
  const fromRow = (t, r) => { const o = {}; for (const [k, c] of Object.entries(MAP[t])) if (r[c] !== undefined) o[k] = r[c]; return o; };

  const err = (e) => {
    const code = e?.code === "42501" || /row-level security|permission/i.test(e?.message || "") ? "invalid_argument"
      : /quota|exceed|too large|payload/i.test(e?.message || "") ? "quota_exceeded" : "unavailable";
    return { code, message: e?.message || String(e) };
  };

  // --- URLs assinadas (bucket privado) ------------------------------------
  const urls = new Map(); // caminho -> {url, exp}
  async function signAll(paths) {
    const now = Date.now();
    const falta = [...new Set(paths.filter(Boolean))].filter((p) => !(urls.get(p)?.exp > now + 60000));
    if (!falta.length) return;
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(falta, URL_TTL);
    if (error) { console.warn("Falha ao assinar URLs", error); return; }
    for (const d of data || []) if (d.signedUrl) urls.set(d.path, { url: d.signedUrl, exp: now + URL_TTL * 1000 });
  }
  const pathsOf = (t, rows) => t === "plantas" ? rows.map((r) => r.arquivo)
    : t === "pontos" ? rows.flatMap((r) => [
        ...(r.fotos || []),
        ...(r.equipamentos || []).flatMap((e) => [...(e.fotos || []), ...(e.itens || []).flatMap((x) => x.fotos || [])]),
      ].map((f) => f.id)) : [];
  const TRANSP = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

  // --- Consultas com tempo real ------------------------------------------
  function collection(t) {
    let order = null;
    const q = {
      orderBy(f) { order = MAP[t][f] || f; return q; },
      doc(id) { return docRef(t, id || novoId()); },
      onSnapshot(cb, onErr) {
        let vivo = true, timer = null;
        const carregar = async () => {
          let req = sb.from(t).select("*");
          if (order) req = req.order(order, { ascending: true });
          const { data, error } = await req;
          if (!vivo) return;
          if (error) { onErr && onErr(err(error)); return; }
          await signAll(pathsOf(t, data));
          cb({ docs: data.map((r) => { const o = fromRow(t, r); const { id, ...rest } = o; return { id, data: () => rest }; }) });
        };
        const ch = sb.channel("rt-" + t + "-" + Math.random().toString(36).slice(2))
          .on("postgres_changes", { event: "*", schema: "public", table: t }, () => { clearTimeout(timer); timer = setTimeout(carregar, 150); })
          .subscribe();
        carregar();
        // renova as URLs assinadas antes de expirarem
        const renov = setInterval(carregar, (URL_TTL - 3600) * 1000);
        return () => { vivo = false; clearInterval(renov); sb.removeChannel(ch); };
      },
    };
    return q;
  }

  function docRef(t, id) {
    return {
      id,
      async set(o) {
        const { error } = await sb.from(t).upsert({ ...toRow(t, o), id });
        if (error) throw err(error);
      },
      async update(o) {
        const { data, error } = await sb.from(t).update(toRow(t, o)).eq("id", id).select("id");
        if (error) throw err(error);
        if (!data?.length) throw { code: "invalid_argument", message: "Registro não encontrado ou sem permissão." };
      },
      async delete() {
        const { error } = await sb.from(t).delete().eq("id", id);
        if (error) throw err(error);
      },
    };
  }

  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, "").slice(0, 20);

  const db = {
    collection,
    doc(path) { const [t, id] = path.split("/"); return docRef(t, id); },
  };

  const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const assets = {
    async upload(blob, opts = {}) {
      const type = blob.type || opts.type || "image/jpeg";
      if (!EXT[type]) throw { code: "unsupported_type", message: type };
      if (blob.size > 20 * 1024 * 1024) throw { code: "too_large", message: "" };
      const path = `${opts.pasta || "fotos"}/${novoId()}.${EXT[type]}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false });
      if (error) throw { code: /policy|row-level/i.test(error.message) ? "not_granted" : "upstream_error", message: error.message };
      await signAll([path]);
      return { id: path, url: urls.get(path)?.url };
    },
    async delete(path) {
      const { error } = await sb.storage.from(BUCKET).remove([path]);
      if (error) throw { code: "upstream_error", message: error.message };
      urls.delete(path);
      return { deleted: true };
    },
  };

  // --- Autenticação -------------------------------------------------------
  const auth = {
    async sessao() { const { data } = await sb.auth.getSession(); return data.session; },
    async entrar(email, senha) { const { data, error } = await sb.auth.signInWithPassword({ email, password: senha }); if (error) throw error; return data.session; },
    async sair() { await sb.auth.signOut(); },
    async papel() {
      const { data: u } = await sb.auth.getUser();
      if (!u?.user) return null;
      const { data } = await sb.from("perfis").select("papel").eq("user_id", u.user.id).maybeSingle();
      return data?.papel || "leitor";
    },
    aoMudar(fn) { sb.auth.onAuthStateChange((ev, s) => fn(ev, s)); },
  };

  window.Store = { db, assets, auth, url: (id) => urls.get(id)?.url || TRANSP, client: sb };
})();
