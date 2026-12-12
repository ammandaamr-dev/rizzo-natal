// API do app do operador (notebook da Rizzo). Protegida por um token guardado no notebook.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-op-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function sha256(t: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const VARIANTES = ["thumb", "marca", "web", "full"];
const limpaCod = (c: unknown) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const limpaId = (c: unknown) => String(c || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = req.headers.get("x-op-token") || "";
  const { data: cfg } = await sb.from("natal_config").select("valor").eq("chave", "op_token_hash").maybeSingle();
  if (!cfg || !token || (await sha256(token)) !== cfg.valor) return json({ erro: "Acesso negado" }, 401);

  try {
    const b = await req.json();
    const codigo = limpaCod(b.codigo);

    if (b.acao === "ping") return json({ ok: true });

    if (b.acao === "lista_cartoes") {
      const { data } = await sb.from("natal_cartoes").select("numero, codigo, senha, cliente_nome").not("numero", "is", null).order("numero");
      return json({ cartoes: data || [] });
    }

    if (b.acao === "cartao") {
      const { data } = await sb.from("natal_cartoes").select("codigo, cliente_nome, finalizado_em").eq("codigo", codigo).maybeSingle();
      return json({ existe: !!data, cartao: data });
    }

    if (b.acao === "vincular") {
      const nome = String(b.nome || "").trim().slice(0, 120);
      const { data: c } = await sb.from("natal_cartoes").select("codigo, cliente_nome").eq("codigo", codigo).maybeSingle();
      if (!c) return json({ erro: `Cartão ${codigo} não existe.` }, 404);
      if (c.cliente_nome && c.cliente_nome !== nome && !b.forcar)
        return json({ erro: `O cartão ${codigo} já está com ${c.cliente_nome}.`, usado: c.cliente_nome }, 409);
      await sb.from("natal_cartoes").update({ cliente_nome: nome, vinculado_em: new Date().toISOString() }).eq("codigo", codigo);
      return json({ ok: true });
    }

    if (b.acao === "upload_url") {
      const id = limpaId(b.foto_id), v = String(b.variante);
      if (!id || !VARIANTES.includes(v)) return json({ erro: "Dados inválidos" }, 400);
      const path = `${codigo}/${id}/${v}.jpg`;
      const { data, error } = await sb.storage.from("natal").createSignedUploadUrl(path, { upsert: true });
      if (error) return json({ erro: error.message }, 500);
      return json({ url: data.signedUrl, path });
    }

    if (b.acao === "foto_ok") {
      const id = limpaId(b.foto_id), v = String(b.variante);
      if (!id || !VARIANTES.includes(v)) return json({ erro: "Dados inválidos" }, 400);
      const { data: f } = await sb.from("natal_fotos").select("variantes").eq("codigo", codigo).eq("foto_id", id).maybeSingle();
      const vs = Array.from(new Set([...(f?.variantes || []), v]));
      const { error } = await sb.from("natal_fotos").upsert({ codigo, foto_id: id, ordem: Number(b.ordem) || 0, variantes: vs });
      if (error) return json({ erro: error.message }, 500);
      return json({ ok: true });
    }

    if (b.acao === "escolher") {
      const ids: string[] = (b.escolhidas || []).map(limpaId);
      await sb.from("natal_fotos").update({ escolhida: false }).eq("codigo", codigo);
      if (ids.length) await sb.from("natal_fotos").update({ escolhida: true }).eq("codigo", codigo).in("foto_id", ids);
      await sb.from("natal_cartoes").update({ pacote: Number(b.pacote) || ids.length, finalizado_em: new Date().toISOString() }).eq("codigo", codigo);
      return json({ ok: true });
    }

    if (b.acao === "remover") {
      const id = limpaId(b.foto_id);
      await sb.storage.from("natal").remove(VARIANTES.map((v) => `${codigo}/${id}/${v}.jpg`));
      await sb.from("natal_fotos").delete().eq("codigo", codigo).eq("foto_id", id);
      return json({ ok: true });
    }

    return json({ erro: "Ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: String(e) }, 500);
  }
});
