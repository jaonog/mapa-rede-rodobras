// Carga inicial: envia as plantas de seed/plantas e grava unidades, plantas e pontos de seed/data.json.
// Uso:  node --env-file=.env scripts/seed.mjs
// .env precisa de SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (opcional: ADMIN_EMAIL para virar admin).
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";

const { SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL } = process.env;
// aceita a URL com ou sem /rest/v1 ou barra no final
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/\/(rest|auth|storage)\/v1.*$/, "").replace(/\/+$/, "");
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env");
  process.exitCode = 1;
  throw new Error("Configuração incompleta");
}
// confere se a chave é mesmo a service_role/secret (a anon/publishable não ignora o RLS)
const chave = SUPABASE_SERVICE_ROLE_KEY.trim();
if (chave.startsWith("sb_publishable_") || (() => { try { return JSON.parse(Buffer.from(chave.split(".")[1], "base64url")).role === "anon"; } catch { return false; } })()) {
  process.exitCode = 1;
  throw new Error("SUPABASE_SERVICE_ROLE_KEY está com a chave pública (anon/publishable). Use a service_role (aba Legacy) ou a secret key (sb_secret_...).");
}
const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const data = JSON.parse(await readFile(new URL("../seed/data.json", import.meta.url), "utf8"));
class Falha extends Error {}
const ok = (r, o) => { if (r.error) { console.error(`✗ ${o}: ${r.error.message}`); throw new Falha(); } console.log(`✓ ${o}`); };
process.on("uncaughtException", (e) => { if (!(e instanceof Falha)) console.error(e); process.exitCode = 1; });

ok(await sb.from("unidades").upsert(data.unidades.map(({ id, nome, ordem }) => ({ id, nome, ordem }))), `${data.unidades.length} unidades`);

for (const p of data.plantas) {
  const caminho = `plantas/${p.unidadeId}/${p.id}.png`;
  const bytes = await readFile(new URL("../" + p.arquivo, import.meta.url));
  ok(await sb.storage.from("mapa").upload(caminho, bytes, { contentType: "image/png", upsert: true }), `imagem ${caminho}`);
  ok(await sb.from("plantas").upsert({ id: p.id, unidade_id: p.unidadeId, nome: p.nome, arquivo: caminho, largura: p.w, altura: p.h, ordem: p.ordem }), `planta ${p.nome}`);
}

ok(await sb.from("pontos").upsert(data.pontos.map((p) => ({
  id: p.id, planta_id: p.plantaId, titulo: p.titulo, categoria: p.categoria, local: p.local || "", descricao: p.descricao || "",
  x: p.x, y: p.y, equipamentos: p.equipamentos || [], fotos: p.fotos || [],
}))), `${data.pontos.length} pontos`);

if (ADMIN_EMAIL) {
  ok(await sb.from("perfis").update({ papel: "admin" }).eq("email", ADMIN_EMAIL), `${ADMIN_EMAIL} agora é admin`);
}
console.log("Carga concluída.");
