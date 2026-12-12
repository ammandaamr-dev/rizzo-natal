// App do operador — Ensaio de Natal Rizzo
// Vigia a pasta onde o Imaging Edge salva as fotos, separa por cliente, aplica a edição de Natal,
// coloca marca d'água e envia para a galeria online do cliente.
'use strict';
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const sharp = require('sharp');
const lut = require('./lut');

/* ---------- Configuração ---------- */
const AQUI = __dirname;
const CFG_ARQ = path.join(AQUI, 'config.json');
const cfg = Object.assign({
  porta: 4321,
  pastaBase: path.join(os.homedir(), 'Pictures', 'Rizzo Natal'),
  api: 'https://voqvgufnwpnymuonjrcc.supabase.co/functions/v1/natal-op',
  token: '',
  intensidadeFiltro: 1,
  ladoWeb: 2048,
  ladoMiniatura: 640,
  qualidade: 88,
  galeria: 'https://ammandaamr-dev.github.io/rizzo-natal/',
}, fs.existsSync(CFG_ARQ) ? JSON.parse(fs.readFileSync(CFG_ARQ, 'utf8')) : {});

const BASE = cfg.pastaBase;
const CAMERA = path.join(BASE, '_Camera');          // o Imaging Edge salva aqui
const CACHE = path.join(BASE, '.cache');
const ESTADO_ARQ = path.join(BASE, 'estado.json');
for (const p of [BASE, CAMERA, CACHE]) fs.mkdirSync(p, { recursive: true });

const log = (...a) => console.log(new Date().toLocaleTimeString('pt-BR'), ...a);

/* ---------- Estado (salvo em disco) ---------- */
let estado = { ativa: null, sessoes: [], espera: [], filaRemota: [] };
try { estado = Object.assign(estado, JSON.parse(fs.readFileSync(ESTADO_ARQ, 'utf8'))); } catch {}
let salvarT = null;
function salvar() {
  clearTimeout(salvarT);
  salvarT = setTimeout(() => fs.writeFile(ESTADO_ARQ + '.tmp', JSON.stringify(estado, null, 1), (e) => {
    if (!e) fs.rename(ESTADO_ARQ + '.tmp', ESTADO_ARQ, () => {});
  }), 300);
}
const sessao = (id) => estado.sessoes.find((s) => s.id === id);
const ativa = () => sessao(estado.ativa);
const novoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const limpaNome = (s) => String(s).replace(/[\/\\:*?"<>|]/g, '').trim().slice(0, 80) || 'Cliente';
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---------- Filtro de Natal ---------- */
let filtro = null, filtroNome = '';
function carregarFiltro() {
  const candidatos = [path.join(BASE, 'filtro-natal.cube'), path.join(AQUI, 'filtros', 'natal.cube')];
  for (const c of candidatos) {
    if (fs.existsSync(c)) {
      try { filtro = lut.lerCube(fs.readFileSync(c, 'utf8')); filtroNome = path.basename(c); log('Filtro carregado:', c); return; }
      catch (e) { log('Erro no filtro', c, e.message); }
    }
  }
  filtro = lut.natalPadrao(); filtroNome = 'Natal provisório';
}
carregarFiltro();
fs.watchFile(path.join(BASE, 'filtro-natal.cube'), { interval: 2000 }, carregarFiltro);

/* ---------- Logo para a marca d'água ---------- */
let LOGO = null; // { viewBox, inner }
const LOGO_ARQ = path.join(AQUI, 'logo.svg');
function lerLogo(svg) {
  const vb = /viewBox="([^"]+)"/.exec(svg); const i = svg.indexOf('>') + 1, f = svg.lastIndexOf('</svg>');
  if (!vb || f < 0) return null;
  return { viewBox: vb[1], inner: svg.slice(i, f).replace(/class="[^"]*"/g, '').replace(/style="[^"]*"/g, '') };
}
async function carregarLogo() {
  if (fs.existsSync(LOGO_ARQ)) LOGO = lerLogo(fs.readFileSync(LOGO_ARQ, 'utf8'));
  try {
    const js = await (await fetch('https://rizzo.rizzofotografia.workers.dev/marca.js?v=3')).text();
    const ctx = { window: {}, document: { createElementNS() { return {}; } } }; ctx.self = ctx.window;
    new Function('window', 'self', 'document', js)(ctx.window, ctx.window, ctx.document);
    const RZ = ctx.window.RZ || globalThis.RZ;
    if (RZ && RZ.logo) { const svg = RZ.logo(); fs.writeFileSync(LOGO_ARQ, svg); LOGO = lerLogo(svg); log('Logo atualizado do site'); }
  } catch (e) { if (!LOGO) log('Não consegui baixar o logo agora; usando texto.'); }
}
carregarLogo();

function svgMarca(w, h) {
  const curto = Math.min(w, h);
  let vbW = 1485.1, vbH = 477.8, inner = '';
  if (LOGO) { [, , vbW, vbH] = LOGO.viewBox.split(/\s+/).map(Number); inner = LOGO.inner; }
  const lw = Math.round(w * 0.62), lh = Math.round(lw * vbH / vbW);
  const tw = Math.round(curto * 0.26), th = Math.round(tw * vbH / vbW);
  const logo = (x, y, ww, hh, op) => LOGO
    ? `<svg x="${x}" y="${y}" width="${ww}" height="${hh}" viewBox="${LOGO.viewBox}" fill="#ffffff" fill-opacity="${op}">${inner}</svg>`
    : `<text x="${x + ww / 2}" y="${y + hh * 0.8}" font-family="Georgia,serif" font-size="${hh}" text-anchor="middle" fill="#ffffff" fill-opacity="${op}" letter-spacing="${hh * 0.15}">RIZZO</text>`;
  let ladrilhos = '';
  const passoX = tw * 1.9, passoY = th * 4.2;
  for (let y = -h * 0.5, l = 0; y < h * 1.5; y += passoY, l++)
    for (let x = -w * 0.5 + (l % 2) * passoX / 2; x < w * 1.5; x += passoX) ladrilhos += logo(Math.round(x), Math.round(y), tw, th, 0.16);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <g transform="rotate(-28 ${w / 2} ${h / 2})">${ladrilhos}</g>
    <rect x="0" y="${(h - lh) / 2 - lh * 0.35}" width="${w}" height="${lh * 1.7}" fill="#000" fill-opacity="0.06"/>
    ${logo(Math.round((w - lw) / 2), Math.round((h - lh) / 2), lw, lh, 0.62)}
  </svg>`);
}

/* ---------- Processamento ---------- */
async function editar(entrada, lado) {
  let img = sharp(entrada, { failOn: 'none' }).rotate();
  if (lado) img = img.resize(lado, lado, { fit: 'inside', withoutEnlargement: true });
  const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (cfg.intensidadeFiltro > 0) lut.aplicar(data, info.channels, filtro, cfg.intensidadeFiltro);
  return sharp(data, { raw: info });
}
async function comMarca(bufJpeg) {
  const m = await sharp(bufJpeg).metadata();
  return sharp(bufJpeg).composite([{ input: svgMarca(m.width, m.height) }]).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}
const pastaCache = (s, f) => path.join(CACHE, s.id, f.id);

async function prepararPrevias(s, f) {
  const dir = pastaCache(s, f); await fsp.mkdir(dir, { recursive: true });
  const web = await (await editar(f.original, cfg.ladoWeb)).jpeg({ quality: cfg.qualidade, mozjpeg: true }).toBuffer();
  const mini = await sharp(web).resize(cfg.ladoMiniatura, cfg.ladoMiniatura, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
  await fsp.writeFile(path.join(dir, 'web.jpg'), web);
  await fsp.writeFile(path.join(dir, 'mini.jpg'), mini);
  await fsp.writeFile(path.join(dir, 'marca.jpg'), await comMarca(web));
  await fsp.writeFile(path.join(dir, 'thumb.jpg'), await comMarca(mini));
  f.pronta = true; salvar();
}
async function prepararFinal(s, f) {
  const dest = path.join(s.pasta, 'editadas', path.parse(f.nome).name + '.jpg');
  if (!fs.existsSync(dest)) {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await (await editar(f.original, 0)).withMetadata({ orientation: 1 }).jpeg({ quality: 95, mozjpeg: true }).toFile(dest);
  }
  f.editada = dest; salvar(); return dest;
}

/* ---------- Filas ---------- */
const filaLocal = []; let processando = false;
function enfileirarLocal(tarefa) { filaLocal.push(tarefa); rodarLocal(); }
async function rodarLocal() {
  if (processando) return; processando = true;
  while (filaLocal.length) {
    const t = filaLocal.shift();
    try { await t(); } catch (e) { log('Erro processando:', e.message); }
  }
  processando = false;
}

let online = false, ultimoErro = '';
async function api(corpo) {
  const r = await fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-op-token': cfg.token }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || ('HTTP ' + r.status)); e.status = r.status; e.dados = j; throw e; }
  return j;
}
async function subir(s, f, variante) {
  if (!s.codigo) return;
  const arq = variante === 'full' ? f.editada : path.join(pastaCache(s, f), variante + '.jpg');
  const { url } = await api({ acao: 'upload_url', codigo: s.codigo, foto_id: f.id, variante });
  const corpo = await fsp.readFile(arq);
  const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: corpo });
  if (!r.ok) throw new Error('Upload ' + r.status + ' ' + (await r.text()).slice(0, 120));
  await api({ acao: 'foto_ok', codigo: s.codigo, foto_id: f.id, variante, ordem: f.ordem });
  f.enviado = f.enviado || {}; f.enviado[variante] = true; salvar();
}
// fila remota: itens {tipo, sessao, foto?, variante?}
function enfileirarRemoto(item) {
  const chave = JSON.stringify(item);
  if (!estado.filaRemota.some((i) => JSON.stringify(i) === chave)) estado.filaRemota.push(item);
  salvar(); rodarRemoto();
}
let enviando = false;
async function rodarRemoto() {
  if (enviando || !cfg.token) return; enviando = true;
  try {
    while (estado.filaRemota.length) {
      const it = estado.filaRemota[0];
      const s = sessao(it.sessao);
      const f = s && it.foto ? s.fotos.find((x) => x.id === it.foto) : null;
      try {
        if (!s || (it.foto && !f)) { /* sumiu */ }
        else if (it.tipo === 'vincular') await api({ acao: 'vincular', codigo: s.codigo, nome: s.nome, forcar: true });
        else if (it.tipo === 'foto') {
          if (!f.pronta) { estado.filaRemota.push(estado.filaRemota.shift()); await esperar(500); continue; }
          if (it.variante === 'full' && !f.editada) await new Promise((ok, err) => enfileirarLocal(() => prepararFinal(s, f).then(ok, err)));
          await subir(s, f, it.variante);
        }
        else if (it.tipo === 'escolher') await api({ acao: 'escolher', codigo: s.codigo, escolhidas: s.escolhidas, pacote: s.pacote });
        else if (it.tipo === 'remover') await api({ acao: 'remover', codigo: s.codigo, foto_id: it.foto });
        estado.filaRemota.shift(); salvar(); online = true; ultimoErro = '';
      } catch (e) {
        ultimoErro = e.message; online = false;
        if (e.status === 401) { log('Token inválido. Confira o config.json.'); await esperar(15000); }
        else if (e.status === 404 || e.status === 400) { log('Descartando item:', e.message); estado.filaRemota.shift(); salvar(); }
        else { log('Sem internet? Tentando de novo...', e.message); await esperar(4000); }
      }
    }
  } finally { enviando = false; }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
setInterval(() => { if (!enviando && estado.filaRemota.length) rodarRemoto(); }, 5000);
setInterval(async () => { if (!cfg.token || estado.filaRemota.length) return; try { await api({ acao: 'ping' }); online = true; } catch { online = false; } }, 15000);

/* ---------- Chegada de fotos ---------- */
const EXT_FOTO = /\.(jpe?g|heic|heif|png|tiff?)$/i;
const EXT_RAW = /\.(arw|dng)$/i;
const vistos = new Map(); // nome -> tamanho na última olhada

async function receberFoto(arquivo) {
  const s = ativa();
  if (!s) { estado.espera.push(arquivo); salvar(); return; }
  await colocarNaSessao(s, arquivo);
}
async function colocarNaSessao(s, arquivo) {
  const nome = path.basename(arquivo);
  const destDir = path.join(s.pasta, 'originais'); await fsp.mkdir(destDir, { recursive: true });
  let dest = path.join(destDir, nome);
  if (fs.existsSync(dest)) dest = path.join(destDir, Date.now() + '-' + nome);
  await mover(arquivo, dest);
  if (EXT_RAW.test(nome)) return; // RAW só é guardado
  const f = { id: novoId('f'), nome: path.basename(dest), original: dest, ordem: s.fotos.length + 1, chegou: Date.now(), enviado: {} };
  s.fotos.push(f); salvar();
  log(`Foto ${f.ordem} → ${s.nome}`);
  enfileirarLocal(() => prepararPrevias(s, f));
  enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: f.id, variante: 'thumb' });
  enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: f.id, variante: 'marca' });
}
async function mover(de, para) {
  try { await fsp.rename(de, para); } catch { await fsp.copyFile(de, para); await fsp.unlink(de); }
}
async function olharCamera() {
  let nomes; try { nomes = await fsp.readdir(CAMERA); } catch { return; }
  for (const n of nomes) {
    if (n.startsWith('.') || !(EXT_FOTO.test(n) || EXT_RAW.test(n))) continue;
    const p = path.join(CAMERA, n);
    let st; try { st = await fsp.stat(p); } catch { continue; }
    if (!st.isFile() || st.size === 0) continue;
    if (vistos.get(n) === st.size) { vistos.delete(n); await receberFoto(p).catch((e) => log('Erro ao receber', n, e.message)); }
    else vistos.set(n, st.size);
  }
}
setInterval(olharCamera, 600);

/* reabre trabalho pendente depois de fechar o app */
for (const s of estado.sessoes) for (const f of s.fotos) if (!f.pronta && fs.existsSync(f.original)) enfileirarLocal(() => prepararPrevias(s, f));
rodarRemoto();

/* ---------- Ações ---------- */
async function novoEnsaio({ nome, codigo }) {
  nome = limpaNome(nome || ''); codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!nome) throw new Error('Digite o nome do cliente.');
  if (codigo && cfg.token) {
    try {
      const r = await api({ acao: 'cartao', codigo });
      online = true;
      if (!r.existe) throw Object.assign(new Error(`O cartão ${codigo} não existe. Confira o código.`), { status: 404 });
      if (r.cartao.cliente_nome && r.cartao.cliente_nome !== nome && !estado.sessoes.some((s) => s.codigo === codigo && s.nome === nome))
        throw Object.assign(new Error(`O cartão ${codigo} já foi usado por ${r.cartao.cliente_nome}. Use outro cartão.`), { status: 409 });
    } catch (e) { if (e.status) throw e; online = false; /* sem internet: segue e envia depois */ }
  }
  const num = estado.sessoes.filter((s) => s.dia === hoje()).length + 1;
  const pasta = path.join(BASE, hoje(), `${String(num).padStart(3, '0')} - ${nome}${codigo ? ' (' + codigo + ')' : ''}`);
  await fsp.mkdir(path.join(pasta, 'originais'), { recursive: true });
  const s = { id: novoId('s'), nome, codigo, dia: hoje(), criado: Date.now(), pasta, fotos: [], escolhidas: [], pacote: null, finalizado: false };
  estado.sessoes.push(s); estado.ativa = s.id; salvar();
  if (codigo) enfileirarRemoto({ tipo: 'vincular', sessao: s.id });
  log('Novo ensaio:', nome, codigo);
  return s;
}
async function definirCodigo(s, codigo) {
  codigo = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!codigo) throw new Error('Digite o código do cartão.');
  if (cfg.token) {
    const r = await api({ acao: 'cartao', codigo });
    if (!r.existe) throw new Error(`O cartão ${codigo} não existe.`);
    if (r.cartao.cliente_nome && r.cartao.cliente_nome !== s.nome) throw new Error(`O cartão ${codigo} já foi usado por ${r.cartao.cliente_nome}.`);
  }
  s.codigo = codigo; salvar();
  enfileirarRemoto({ tipo: 'vincular', sessao: s.id });
  for (const f of s.fotos) { f.enviado = {}; enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: f.id, variante: 'thumb' }); enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: f.id, variante: 'marca' }); }
  if (s.finalizado) escolher(s, { escolhidas: s.escolhidas, pacote: s.pacote });
}
function escolher(s, { escolhidas, pacote }) {
  s.escolhidas = (escolhidas || []).filter((id) => s.fotos.some((f) => f.id === id));
  s.pacote = Number(pacote) || s.escolhidas.length; s.finalizado = true; salvar();
  for (const id of s.escolhidas) {
    const f = s.fotos.find((x) => x.id === id);
    enfileirarLocal(() => prepararFinal(s, f));
    enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: id, variante: 'web' });
    enfileirarRemoto({ tipo: 'foto', sessao: s.id, foto: id, variante: 'full' });
  }
  enfileirarRemoto({ tipo: 'escolher', sessao: s.id });
}
async function removerFoto(s, fid) {
  const i = s.fotos.findIndex((f) => f.id === fid); if (i < 0) return;
  const [f] = s.fotos.splice(i, 1);
  s.escolhidas = s.escolhidas.filter((x) => x !== fid);
  const lixo = path.join(s.pasta, 'descartadas'); await fsp.mkdir(lixo, { recursive: true });
  if (fs.existsSync(f.original)) await mover(f.original, path.join(lixo, path.basename(f.original)));
  estado.filaRemota = estado.filaRemota.filter((it) => it.foto !== fid);
  if (s.codigo) enfileirarRemoto({ tipo: 'remover', sessao: s.id, foto: fid });
  salvar();
}

/* ---------- Cartões com QR Code para imprimir ---------- */
async function paginaCartoes(q) {
  const QR = require('qrcode');
  const { cartoes } = await api({ acao: 'lista_cartoes' });
  const de = Number(q.get('de')) || 1, ate = Number(q.get('ate')) || cartoes.length;
  const lista = cartoes.filter((c) => c.numero >= de && c.numero <= ate);
  const logo = fs.existsSync(LOGO_ARQ) ? fs.readFileSync(LOGO_ARQ, 'utf8') : '<div class="lt">RIZZO</div>';
  const cards = [];
  for (const c of lista) {
    const url = cfg.galeria + '#' + c.codigo;
    const svg = await QR.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#2a0d12', light: '#0000' } });
    cards.push(`<div class="c"><div class="esq"><div class="logo">${logo}</div><div class="t">Seu ensaio<br><em>de Natal</em></div>
      <div class="dados"><span>Código</span><b>${c.codigo}</b><span>Senha</span><b>${c.senha}</b></div></div>
      <div class="dir"><div class="qr">${svg}</div><div class="inst">Aponte a câmera<br>do celular</div></div><div class="num">${c.numero}</div></div>`);
  }
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cartões Natal Rizzo ${de}-${ate}</title>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Geist:wght@400;500&family=Geist+Mono:wght@500&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:10mm 15mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Geist,-apple-system,sans-serif;background:#eee}
.barra{padding:14px 20px;background:#110809;color:#fbf3ea;font-size:14px;display:flex;gap:16px;align-items:center}
.barra button{padding:8px 16px;border-radius:10px;border:0;background:#a81c2a;color:#fff;font:inherit;cursor:pointer}
.folha{display:grid;grid-template-columns:repeat(2,85mm);grid-auto-rows:55mm;gap:0;justify-content:center;padding:10mm 0}
.c{position:relative;width:85mm;height:55mm;background:radial-gradient(60mm 40mm at 0 0,#5a0f1c,transparent 70%),radial-gradient(50mm 40mm at 100% 100%,#4a2a10,transparent 70%),#170a0c;color:#fbf3ea;display:flex;padding:5mm;gap:4mm;overflow:hidden;outline:.2mm dashed #999;break-inside:avoid}
.c::after{content:"";position:absolute;inset:2mm;border:.3mm solid rgba(230,192,122,.55);border-radius:2.5mm;pointer-events:none}
.esq{flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0}
.logo{color:#fff;width:34mm}.logo svg{width:100%;height:auto;display:block}
.lt{font-family:'Instrument Serif',serif;font-size:7mm;letter-spacing:1mm}
.t{font-family:'Instrument Serif',serif;font-size:5.2mm;line-height:1}
.t em{color:#e6c07a}
.dados{display:grid;grid-template-columns:auto 1fr;column-gap:2mm;align-items:baseline}
.dados span{font-size:2.2mm;text-transform:uppercase;letter-spacing:.3mm;color:rgba(246,232,220,.7)}
.dados b{font-family:'Geist Mono',monospace;font-weight:500;font-size:4mm;letter-spacing:.6mm;color:#f3dca6}
.dir{width:32mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5mm}
.qr{width:31mm;height:31mm;background:#fbf3ea;border-radius:2mm;padding:2.2mm}.qr svg{width:100%;height:100%;display:block}
.inst{font-size:2.1mm;text-align:center;color:rgba(246,232,220,.75);line-height:1.2}
.num{position:absolute;right:3.2mm;bottom:2.6mm;font-size:1.8mm;color:rgba(246,232,220,.35)}
@media print{.barra{display:none}body{background:#fff}.folha{padding:0}}
</style></head><body>
<div class="barra"><b>${lista.length} cartões</b> (nº ${de} a ${ate}) · 10 por folha A4 · tamanho cartão de visita (8,5 × 5,5 cm)
<button onclick="print()">Imprimir / Salvar PDF</button></div>
<div class="folha">${cards.join('')}</div></body></html>`;
}

/* ---------- Servidor web local ---------- */
function resumo(s) {
  if (!s) return null;
  return { id: s.id, nome: s.nome, codigo: s.codigo, dia: s.dia, pasta: s.pasta, escolhidas: s.escolhidas, pacote: s.pacote, finalizado: s.finalizado,
    fotos: s.fotos.map((f) => ({ id: f.id, ordem: f.ordem, nome: f.nome, pronta: !!f.pronta, enviada: !!(f.enviado && f.enviado.marca) })) };
}
function json(res, obj, st = 200) { res.writeHead(st, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
async function corpo(req) { let b = ''; for await (const c of req) b += c; return b ? JSON.parse(b) : {}; }

const servidor = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/' || u.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return fs.createReadStream(path.join(AQUI, 'public', 'index.html')).pipe(res);
    }
    if (u.pathname === '/logo.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(fs.existsSync(LOGO_ARQ) ? fs.readFileSync(LOGO_ARQ) : '<svg xmlns="http://www.w3.org/2000/svg"/>'); }
    const mImg = /^\/img\/([\w]+)\/([\w]+)\/(mini|web|marca)\.jpg$/.exec(u.pathname);
    if (mImg) {
      const p = path.join(CACHE, mImg[1], mImg[2], mImg[3] + '.jpg');
      if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=86400' }); return fs.createReadStream(p).pipe(res);
    }
    if (u.pathname === '/cartoes') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(await paginaCartoes(u.searchParams));
    }
    if (u.pathname === '/api/estado') {
      return json(res, {
        ativa: resumo(ativa()),
        sessoes: estado.sessoes.slice(-60).reverse().map((s) => ({ id: s.id, nome: s.nome, codigo: s.codigo, dia: s.dia, n: s.fotos.length, finalizado: s.finalizado, escolhidas: s.escolhidas.length })),
        espera: estado.espera.length, fila: estado.filaRemota.length, processando: filaLocal.length + (processando ? 1 : 0),
        online, ultimoErro, temToken: !!cfg.token, filtro: filtroNome, pastaCamera: CAMERA, pastaBase: BASE,
      });
    }
    if (req.method === 'POST') {
      const b = await corpo(req);
      if (u.pathname === '/api/novo') { const s = await novoEnsaio(b); return json(res, { ok: true, id: s.id }); }
      if (u.pathname === '/api/proximo') { estado.ativa = null; salvar(); return json(res, { ok: true }); }
      if (u.pathname === '/api/abrir') { if (sessao(b.id)) { estado.ativa = b.id; salvar(); } return json(res, { ok: true }); }
      const s = sessao(b.id || estado.ativa);
      if (u.pathname === '/api/codigo') { await definirCodigo(s, b.codigo); return json(res, { ok: true }); }
      if (u.pathname === '/api/escolher') { escolher(s, b); return json(res, { ok: true }); }
      if (u.pathname === '/api/remover') { await removerFoto(s, b.foto); return json(res, { ok: true }); }
      if (u.pathname === '/api/espera') {
        const lista = estado.espera.splice(0);
        salvar();
        for (const a of lista) if (fs.existsSync(a)) { if (b.acao === 'usar' && s) await colocarNaSessao(s, a); }
        if (b.acao !== 'usar') estado.espera = lista.filter((a) => fs.existsSync(a));
        if (b.acao === 'descartar') {
          const lixo = path.join(BASE, hoje(), '_sem cliente'); await fsp.mkdir(lixo, { recursive: true });
          for (const a of estado.espera) await mover(a, path.join(lixo, path.basename(a)));
          estado.espera = [];
        }
        salvar(); return json(res, { ok: true });
      }
      if (u.pathname === '/api/abrir-pasta') { require('child_process').spawn('open', [b.camera ? CAMERA : (s ? s.pasta : BASE)]); return json(res, { ok: true }); }
    }
    res.writeHead(404); res.end();
  } catch (e) { json(res, { erro: e.message }, e.status || 400); }
});
servidor.listen(cfg.porta, '127.0.0.1', () => {
  const url = `http://localhost:${cfg.porta}`;
  log('App do operador aberto em', url);
  log('Pasta da câmera (configure no Imaging Edge):', CAMERA);
  if (!cfg.token) log('ATENÇÃO: sem token no config.json — fotos ficam só no notebook.');
  if (process.platform === 'darwin' && !process.env.NAO_ABRIR) require('child_process').spawn('open', [url]);
});
