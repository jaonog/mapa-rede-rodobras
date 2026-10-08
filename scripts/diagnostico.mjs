// Diagnóstico de login. Uso: npm run diagnostico
// Mostra usuários, confirmação de e-mail e papéis, e testa um login com a chave do js/config.js.
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";

const base = (u) => (u || "").trim().replace(/\/(rest|auth|storage)\/v1.*$/, "").replace(/\/+$/, "");
const URL_ = base(process.env.SUPABASE_URL);
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY.trim(), { auth: { persistSession: false } });

console.log("\n== Usuários (Authentication) ==");
const { data: us, error: eu } = await admin.auth.admin.listUsers();
if (eu) console.log("✗", eu.message);
for (const u of us?.users || []) console.log(`- ${u.email} | confirmado: ${u.email_confirmed_at ? "sim" : "NÃO"} | último login: ${u.last_sign_in_at || "nunca"}`);

console.log("\n== Perfis (papéis) ==");
const { data: ps, error: ep } = await admin.from("perfis").select("email,papel");
if (ep) console.log("✗", ep.message); else if (!ps.length) console.log("(nenhum perfil — o usuário foi criado antes do schema.sql?)");
for (const p of ps || []) console.log(`- ${p.email} | ${p.papel}`);

const cfg = await readFile(new URL("../js/config.js", import.meta.url), "utf8");
const cUrl = base(cfg.match(/supabaseUrl:\s*"([^"]*)"/)?.[1]);
const cKey = cfg.match(/supabaseAnonKey:\s*"([^"]*)"/)?.[1] || "";
console.log("\n== js/config.js ==");
console.log("URL igual ao .env:", cUrl === URL_ ? "sim" : `NÃO (${cUrl})`);

const rl = createInterface({ input: process.stdin, output: process.stdout });
const email = (await rl.question("\nE-mail para testar login: ")).trim();
const senha = await rl.question("Senha: ");
rl.close();
const pub = createClient(cUrl, cKey, { auth: { persistSession: false } });
const { data, error } = await pub.auth.signInWithPassword({ email, password: senha });
if (error) console.log(`\n✗ Login falhou: ${error.message} (status ${error.status ?? "-"}, código ${error.code ?? "-"})`);
else {
  console.log("\n✓ Login OK");
  const { data: pf, error: e2 } = await pub.from("perfis").select("papel").eq("user_id", data.user.id).maybeSingle();
  console.log("Papel lido pelo app:", e2 ? "erro " + e2.message : pf?.papel || "(sem perfil)");
  const { count, error: e3 } = await pub.from("pontos").select("id", { count: "exact", head: true });
  console.log("Pontos visíveis:", e3 ? "erro " + e3.message : count);
}
