// Filtros de cor (LUT 3D): lê arquivos .cube e aplica nas fotos.
'use strict';

function lerCube(txt) {
  let n = 0; const vals = []; let dmin = [0, 0, 0], dmax = [1, 1, 1];
  for (const linha of txt.split(/\r?\n/)) {
    const l = linha.trim();
    if (!l || l[0] === '#') continue;
    if (/^LUT_3D_SIZE/i.test(l)) { n = parseInt(l.split(/\s+/)[1], 10); continue; }
    if (/^DOMAIN_MIN/i.test(l)) { dmin = l.split(/\s+/).slice(1).map(Number); continue; }
    if (/^DOMAIN_MAX/i.test(l)) { dmax = l.split(/\s+/).slice(1).map(Number); continue; }
    if (/^[A-Z_]/i.test(l)) continue; // TITLE, LUT_1D_SIZE etc.
    const p = l.split(/\s+/).map(Number);
    if (p.length >= 3 && p.every((x) => !isNaN(x))) vals.push(p[0], p[1], p[2]);
  }
  if (!n || vals.length !== n * n * n * 3) throw new Error('Arquivo .cube inválido (precisa ser LUT 3D)');
  const t = new Float32Array(vals.length);
  for (let i = 0; i < vals.length; i += 3) for (let c = 0; c < 3; c++) t[i + c] = (vals[i + c] - dmin[c]) / ((dmax[c] - dmin[c]) || 1);
  return { n, t };
}

function gerar(n, fn) {
  const t = new Float32Array(n * n * n * 3); let i = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const o = fn(r / (n - 1), g / (n - 1), b / (n - 1)); t[i++] = o[0]; t[i++] = o[1]; t[i++] = o[2];
  }
  return { n, t };
}

// Look provisório "Natal Rizzo": quente, vermelhos ricos, sombras cor de vinho, altas-luzes douradas.
function natalPadrao() {
  const curva = (x) => { const s = x * x * (3 - 2 * x); return x + (s - x) * 0.35; }; // contraste suave
  const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  return gerar(33, (r, g, b) => {
    // aquece
    r = r * 1.035 + 0.008; g = g * 1.0; b = b * 0.93;
    // pretos levemente levantados (filme)
    r = 0.025 + r * 0.975; g = 0.018 + g * 0.982; b = 0.02 + b * 0.98;
    r = curva(clamp(r)); g = curva(clamp(g)); b = curva(clamp(b));
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // tonaliza: sombras vinho, luzes douradas
    const sh = Math.max(0, 1 - y * 2.2), hi = Math.max(0, y * 1.8 - 0.9);
    r += sh * 0.025 + hi * 0.02; g += sh * -0.005 + hi * 0.01; b += sh * 0.005 - hi * 0.03;
    // vermelhos e dourados mais ricos, resto um pouco contido
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
    const quente = r >= g && g >= b ? 1 : 0;
    const k = quente ? 1.12 : 0.95;
    r = y + (r - y) * k; g = y + (g - y) * k; b = y + (b - y) * k;
    void sat;
    return [clamp(r), clamp(g), clamp(b)];
  });
}

// Aplica o LUT em pixels RGB(A) de 8 bits (no lugar), com interpolação trilinear.
function aplicar(px, canais, lut, forca = 1) {
  const { n, t } = lut, m = n - 1, n2 = n * n;
  const F = Math.max(0, Math.min(1, forca));
  // tabela de índices/pesos por valor 0..255
  const i0 = new Int32Array(256), fr = new Float32Array(256);
  for (let v = 0; v < 256; v++) { const x = (v / 255) * m; const a = Math.min(m - 1, Math.floor(x)); i0[v] = a; fr[v] = x - a; }
  for (let p = 0; p < px.length; p += canais) {
    const R = px[p], G = px[p + 1], B = px[p + 2];
    const r0 = i0[R], g0 = i0[G], b0 = i0[B], fx = fr[R], fy = fr[G], fz = fr[B];
    const base = (b0 * n2 + g0 * n + r0) * 3;
    const dX = 3, dY = n * 3, dZ = n2 * 3;
    for (let c = 0; c < 3; c++) {
      const q = base + c;
      const c00 = t[q] + (t[q + dX] - t[q]) * fx;
      const c10 = t[q + dY] + (t[q + dY + dX] - t[q + dY]) * fx;
      const c01 = t[q + dZ] + (t[q + dZ + dX] - t[q + dZ]) * fx;
      const c11 = t[q + dZ + dY] + (t[q + dZ + dY + dX] - t[q + dZ + dY]) * fx;
      const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
      let v = (c0 + (c1 - c0) * fz) * 255;
      if (F < 1) v = px[p + c] + (v - px[p + c]) * F;
      px[p + c] = v < 0 ? 0 : v > 255 ? 255 : v + 0.5;
    }
  }
}

module.exports = { lerCube, natalPadrao, aplicar, gerar };
