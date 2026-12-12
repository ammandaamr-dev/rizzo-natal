// Galeria do cliente: recebe código do cartão + senha, devolve as fotos com links temporários.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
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
const VALIDADE = 60 * 60 * 6; // links valem 6 horas

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { codigo: c0, senha: s0 } = await req.json();
    const codigo = String(c0 || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const senha = String(s0 || "").replace(/\D/g, "");
    if (!codigo) return json({ erro: "Informe o código do cartão." }, 400);

    const { data: c } = await sb.from("natal_cartoes").select("*").eq("codigo", codigo).maybeSingle();
    if (!c) return json({ erro: "Código não encontrado. Confira o código do seu cartão." }, 404);
    if (c.bloqueado_ate && new Date(c.bloqueado_ate) > new Date())
      return json({ erro: "Muitas tentativas. Tente de novo em alguns minutos." }, 429);

    const certa = c.senha ? c.senha === senha : (await sha256(c.salt + senha)) === c.senha_hash;
    if (!certa) {
      const t = (c.tentativas || 0) + 1;
      await sb.from("natal_cartoes").update({
        tentativas: t >= 8 ? 0 : t,
        bloqueado_ate: t >= 8 ? new Date(Date.now() + 15 * 60e3).toISOString() : null,
      }).eq("codigo", codigo);
      return json({ erro: "Senha incorreta." }, 401);
    }
    if (c.tentativas) await sb.from("natal_cartoes").update({ tentativas: 0 }).eq("codigo", codigo);

    if (!c.cliente_nome) return json({ vazio: true });

    const { data: fotos } = await sb.from("natal_fotos").select("*").eq("codigo", codigo).order("ordem");
    const lista = (fotos || []).filter((f) => f.variantes.includes("thumb"));
    const paths: string[] = [];
    for (const f of lista) {
      const base = `${codigo}/${f.foto_id}/`;
      if (f.escolhida && f.variantes.includes("web")) {
        paths.push(base + "web.jpg");
      } else {
        paths.push(base + "thumb.jpg", base + "marca.jpg");
      }
    }
    const assinados: Record<string, string> = {};
    if (paths.length) {
      const { data } = await sb.storage.from("natal").createSignedUrls(paths, VALIDADE);
      for (const d of data || []) if (d.signedUrl && d.path) assinados[d.path] = d.signedUrl;
    }
    const out = [];
    for (const f of lista) {
      const base = `${codigo}/${f.foto_id}/`;
      if (f.escolhida && f.variantes.includes("web")) {
        let download = assinados[base + "web.jpg"];
        if (f.variantes.includes("full")) {
          const nome = `Rizzo-Natal-${codigo}-${f.ordem}.jpg`;
          const { data } = await sb.storage.from("natal").createSignedUrl(base + "full.jpg", VALIDADE, { download: nome });
          if (data?.signedUrl) download = data.signedUrl;
        }
        out.push({ id: f.foto_id, escolhida: true, thumb: assinados[base + "web.jpg"], grande: assinados[base + "web.jpg"], download });
      } else {
        out.push({ id: f.foto_id, escolhida: false, thumb: assinados[base + "thumb.jpg"], grande: assinados[base + "marca.jpg"] });
      }
    }
    return json({
      nome: c.cliente_nome,
      pacote: c.pacote,
      finalizado: !!c.finalizado_em,
      fotos: out,
    });
  } catch (e) {
    return json({ erro: "Algo deu errado. Tente de novo." }, 500);
  }
});
