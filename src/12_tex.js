// ============================================================
// 程序化 PBR 贴图（反照率 / 法线 / 自发光-粗糙度-金属度），打包成纹理数组
// ============================================================
const TS = 256;
const TEX = (K.tex = { S: TS, names: [], id: {}, alb: null, nrm: null, orm: null });
function ph(x, y, per, seed) { return K.hash3(((x % per) + per) % per, ((y % per) + per) % per, seed); }
function pn(x, y, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = ph(xi, yi, per, seed), b = ph(xi + 1, yi, per, seed), c = ph(xi, yi + 1, per, seed), d = ph(xi + 1, yi + 1, per, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function pfbm(x, y, per, seed, oct) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < (oct || 4); o++) { s += a * pn(x * f, y * f, per * f, seed + o * 17); n += a; f *= 2; a *= 0.5; }
  return s / n;
}
function newCtx() { const c = document.createElement('canvas'); c.width = c.height = TS; return c.getContext('2d', { willReadFrequently: true }); }
const rgb = v => { v = Math.round(K.clamp(v, 0, 255)); return `rgb(${v},${v},${v})`; };
const orm = (em, ro, me) => `rgb(${Math.round(em * 255)},${Math.round(ro * 255)},${Math.round(me * 255)})`;
// 给画布加可平铺的噪声调制：fn(x,y) 返回亮度系数
function noisePass(ctx, fn) {
  const im = ctx.getImageData(0, 0, TS, TS), d = im.data;
  for (let y = 0, o = 0; y < TS; y++) for (let x = 0; x < TS; x++, o += 4) {
    const k = fn(x, y);
    d[o] *= k; d[o + 1] *= k; d[o + 2] *= k;
  }
  ctx.putImageData(im, 0, 0);
}
const AOB = K.clamp;
function layer(name, draw, nStrength) {
  const A = newCtx(), H = newCtx(), O = newCtx();
  A.fillStyle = '#fff'; A.fillRect(0, 0, TS, TS); H.fillStyle = '#808080'; H.fillRect(0, 0, TS, TS); O.fillStyle = orm(0, 0.8, 0); O.fillRect(0, 0, TS, TS);
  draw(A, H, O);
  TEX.id[name] = TEX.names.length; TEX.names.push(name);
  TEX.pending.push({ A, H, O, n: nStrength === undefined ? 2.2 : nStrength });
}
TEX.pending = [];
const R = (A, x, y, w, h, col) => { A.fillStyle = col; A.fillRect(x, y, w, h); };
const RH = (H, x, y, w, h, v) => { H.fillStyle = rgb(v); H.fillRect(x, y, w, h); };
const RO = (O, x, y, w, h, v) => { O.fillStyle = orm(v[0], v[1], v[2]); O.fillRect(x, y, w, h); };
const rc = (seed, a, b) => a + (b - a) * K.hash2(seed, 77);

function buildLayers() {
  const S = TS;
  // 0 砖墙：6 块 × 16 皮，错缝
  layer('brick', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(176,174,170)'); RH(H, 0, 0, S, S, 70); RO(O, 0, 0, S, S, [0, 0.94, 0]);
    const bw = S / 6, bh = S / 16;
    for (let r = 0; r < 16; r++) for (let c = -1; c < 6; c++) {
      const x = c * bw + (r & 1 ? bw / 2 : 0), y = r * bh, g = rc(r * 31 + c, 190, 255), t = rc(r * 17 + c * 5, -10, 10);
      A.fillStyle = `rgb(${g + t},${g},${g - t})`; A.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      H.fillStyle = rgb(190 + K.hash2(r * 7 + c, 3) * 40); H.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
    noisePass(A, (x, y) => 0.88 + 0.24 * pfbm(x / 6, y / 6, S / 6, 11, 3));
    noisePass(H, (x, y) => 0.9 + 0.2 * pn(x / 2, y / 2, S / 2, 5));
  }, 2.6);
  // 1 混凝土
  layer('concrete', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(208,206,202)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.82, 0]);
    noisePass(A, (x, y) => 0.86 + 0.26 * pfbm(x / 16, y / 16, S / 16, 21, 4));
    noisePass(H, (x, y) => 0.92 + 0.16 * pfbm(x / 8, y / 8, S / 8, 23, 3));
    for (let i = 0; i < 260; i++) {
      const x = K.hash2(i, 1) * S, y = K.hash2(i, 2) * S, r = 0.6 + K.hash2(i, 3) * 1.6;
      A.fillStyle = 'rgba(70,68,66,0.55)'; A.beginPath(); A.arc(x, y, r, 0, 6.3); A.fill();
      H.fillStyle = 'rgba(40,40,40,0.8)'; H.beginPath(); H.arc(x, y, r, 0, 6.3); H.fill();
    }
    R(A, 0, 126, S, 3, 'rgba(90,88,86,0.5)'); RH(H, 0, 126, S, 3, 90);
    for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192]]) { A.fillStyle = 'rgba(60,58,56,0.8)'; A.beginPath(); A.arc(x, y, 3.2, 0, 6.3); A.fill(); H.fillStyle = '#202020'; H.beginPath(); H.arc(x, y, 3.6, 0, 6.3); H.fill(); }
  }, 1.6);
  // 2 方石 / 大理石
  layer('ashlar', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(150,148,144)'); RH(H, 0, 0, S, S, 90); RO(O, 0, 0, S, S, [0, 0.62, 0]);
    const bw = S / 2, bh = S / 4;
    for (let r = 0; r < 4; r++) for (let c = -1; c < 2; c++) {
      const x = c * bw + (r & 1 ? bw / 2 : 0), y = r * bh, g = rc(r * 13 + c, 218, 250);
      A.fillStyle = rgb(g); A.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      H.fillStyle = rgb(180 + K.hash2(r + c * 3, 9) * 30); H.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
    noisePass(A, (x, y) => 0.92 + 0.14 * pfbm(x / 20, y / 9, S / 20, 31, 4));
  }, 2.0);
  // 3 金属板（接缝 + 铆钉）
  layer('metal', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(206,206,206)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.4, 0.88]);
    noisePass(A, (x, y) => 0.9 + 0.16 * pfbm(x / 40, y / 3, S / 40, 41, 3));
    for (const p of [0, 128]) {
      R(A, p, 0, 3, S, 'rgba(40,40,40,0.75)'); RH(H, p, 0, 3, S, 50); R(A, 0, p, S, 3, 'rgba(40,40,40,0.75)'); RH(H, 0, p, S, 3, 50);
      for (let q = 16; q < S; q += 32) for (const [x, y] of [[p + 10, q], [q, p + 10], [p + 118, q], [q, p + 118]]) {
        A.fillStyle = 'rgba(250,250,250,0.9)'; A.beginPath(); A.arc(x, y, 3, 0, 6.3); A.fill();
        H.fillStyle = '#f0f0f0'; H.beginPath(); H.arc(x, y, 3.4, 0, 6.3); H.fill();
      }
    }
  }, 2.4);
  // 4 沥青
  layer('asphalt', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(200,200,200)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.78, 0]);
    noisePass(A, (x, y) => 0.62 + 0.5 * K.hash2(x * 3 + 1, y * 7 + 2) * (0.6 + 0.4 * pfbm(x / 30, y / 30, S / 30, 51, 3)));
    noisePass(H, (x, y) => 0.7 + 0.6 * K.hash2(x * 5 + 3, y * 3 + 9));
  }, 1.8);
  // 5 屋面
  layer('roof', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(190,190,190)'); RH(H, 0, 0, S, S, 120); RO(O, 0, 0, S, S, [0, 0.92, 0]);
    for (let i = 0; i < 900; i++) {
      const x = K.hash2(i, 11) * S, y = K.hash2(i, 12) * S, r = 0.8 + K.hash2(i, 13) * 1.8, g = 140 + K.hash2(i, 14) * 110;
      A.fillStyle = rgb(g); A.beginPath(); A.arc(x, y, r, 0, 6.3); A.fill();
      H.fillStyle = rgb(120 + K.hash2(i, 15) * 130); H.beginPath(); H.arc(x, y, r, 0, 6.3); H.fill();
    }
    noisePass(A, (x, y) => 0.8 + 0.4 * pfbm(x / 24, y / 24, S / 24, 61, 3));
  }, 2.0);
  // 6 木板
  layer('wood', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(205,200,194)'); RH(H, 0, 0, S, S, 150); RO(O, 0, 0, S, S, [0, 0.7, 0]);
    for (let p = 0; p < 5; p++) {
      const g = rc(p, 175, 245);
      A.fillStyle = rgb(g); A.fillRect(p * 51.2 + 1, 0, 49.2, S);
      H.fillStyle = rgb(140 + p * 6); H.fillRect(p * 51.2 + 1, 0, 49.2, S);
    }
    noisePass(A, (x, y) => 0.82 + 0.3 * pfbm(x / 3, y / 46, S / 3, 71, 4));
    noisePass(H, (x, y) => 0.9 + 0.2 * pfbm(x / 3, y / 46, S / 3, 73, 3));
  }, 2.2);
  // 7 窗（窗框 + 窗台 + 玻璃）
  layer('window', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgba(222,220,214,0.1)'); RH(H, 0, 0, S, S, 205); RO(O, 0, 0, S, S, [0, 0.55, 0]);
    R(A, 16, 14, S - 32, S - 40, 'rgba(34,44,56,0)'); RH(H, 16, 14, S - 32, S - 40, 50); RO(O, 16, 14, S - 32, S - 40, [0, 0.05, 0.86]);
    R(A, 0, S - 26, S, 26, 'rgba(236,234,228,0.06)'); RH(H, 0, S - 26, S, 26, 255);
    R(A, 0, 0, S, 10, 'rgba(200,198,192,0.1)'); RH(H, 0, 0, S, 10, 235);
    R(A, 16, 14, S - 32, 3, 'rgba(0,0,0,0.5)'); RH(H, 16, 14, S - 32, 5, 20);
    noisePass(A, (x, y) => (y > 14 && y < S - 26 && x > 16 && x < S - 16) ? 1 : 0.94 + 0.12 * pfbm(x / 12, y / 12, S / 12, 81, 3));
  }, 2.6);
  // 8 玻璃幕墙
  layer('curtain', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgba(40,52,66,0)'); RH(H, 0, 0, S, S, 70); RO(O, 0, 0, S, S, [0, 0.04, 0.88]);
    for (const [x, y, w, h] of [[0, 0, 5, S], [S - 5, 0, 5, S], [0, 0, S, 4]]) { R(A, x, y, w, h, 'rgb(196,200,206)'); RH(H, x, y, w, h, 230); RO(O, x, y, w, h, [0, 0.32, 0.92]); }
    noisePass(A, (x, y) => 0.94 + 0.12 * pfbm(x / 40, y / 40, S / 40, 91, 2));
  }, 2.0);
  // 9 层间墙（不透明深色玻璃）
  layer('spandrel', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgba(52,62,74,0)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.12, 0.72]);
    for (const [x, y, w, h] of [[0, 0, 4, S], [S - 4, 0, 4, S], [0, 0, S, 3], [0, S - 3, S, 3]]) { R(A, x, y, w, h, 'rgb(150,156,164)'); RH(H, x, y, w, h, 220); RO(O, x, y, w, h, [0, 0.32, 0.92]); }
    noisePass(A, (x, y) => 0.9 + 0.2 * pfbm(x / 30, y / 30, S / 30, 95, 3));
  }, 1.6);
  // 10 橱窗
  layer('shop', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(44,46,50)'); RH(H, 0, 0, S, S, 185); RO(O, 0, 0, S, S, [0, 0.4, 0.6]);
    R(A, 8, 8, S - 16, S - 52, 'rgb(30,40,52)'); RH(H, 8, 8, S - 16, S - 52, 50); RO(O, 8, 8, S - 16, S - 52, [0, 0.04, 0.86]);
    R(A, 0, S - 44, S, 44, 'rgb(170,168,162)'); RH(H, 0, S - 44, S, 44, 230); RO(O, 0, S - 44, S, 44, [0, 0.65, 0]);
    noisePass(A, (x, y) => (y > 8 && y < S - 44) ? 1 : 0.9 + 0.2 * pfbm(x / 10, y / 10, S / 10, 101, 3));
  }, 2.4);
  // 11 门
  layer('door', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(126,92,64)'); RH(H, 0, 0, S, S, 150); RO(O, 0, 0, S, S, [0, 0.5, 0]);
    for (const [x, y, w, h] of [[34, 26, 80, 88], [142, 26, 80, 88], [34, 136, 80, 96], [142, 136, 80, 96]]) { R(A, x, y, w, h, 'rgba(40,24,12,0.45)'); RH(H, x, y, w, h, 100); R(A, x + 4, y + 4, w - 8, h - 8, 'rgb(136,100,70)'); RH(H, x + 4, y + 4, w - 8, h - 8, 135); }
    A.fillStyle = '#d8c890'; A.beginPath(); A.arc(232, 132, 6, 0, 6.3); A.fill(); H.fillStyle = '#fff'; H.beginPath(); H.arc(232, 132, 6, 0, 6.3); H.fill();
    noisePass(A, (x, y) => 0.86 + 0.28 * pfbm(x / 3, y / 50, S / 3, 111, 3));
  }, 2.4);
  // 12 霓虹 / 灯
  layer('neon', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(120,120,120)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0.25, 0.35, 0]);
    const g = A.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S * 0.72); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgb(190,190,190)');
    A.fillStyle = g; A.fillRect(10, 10, S - 20, S - 20); O.fillStyle = orm(1, 0.3, 0); O.fillRect(10, 10, S - 20, S - 20);
  }, 1.0);
  // 13 碎混凝土（断口）
  layer('rubble_c', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(170,168,164)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.96, 0]);
    noisePass(A, (x, y) => { const n = pfbm(x / 22, y / 22, S / 22, 131, 5), c = Math.abs(pfbm(x / 30, y / 30, S / 30, 133, 3) - 0.5) * 2; return (0.45 + 0.9 * n) * (0.55 + 0.9 * Math.min(1, c * 3.2)); });
    noisePass(H, (x, y) => 0.25 + 1.5 * pfbm(x / 18, y / 18, S / 18, 135, 5));
    for (let i = 0; i < 240; i++) { const x = K.hash2(i, 21) * S, y = K.hash2(i, 22) * S, r = 1.5 + K.hash2(i, 23) * 3.5, g = 110 + K.hash2(i, 24) * 130; A.fillStyle = rgb(g); A.beginPath(); A.arc(x, y, r, 0, 6.3); A.fill(); }
  }, 4.0);
  // 14 碎砖（断口）
  layer('rubble_b', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(176,172,166)'); RH(H, 0, 0, S, S, 80); RO(O, 0, 0, S, S, [0, 0.96, 0]);
    for (let i = 0; i < 46; i++) {
      const w = 18 + K.hash2(i, 31) * 40, h = 9 + K.hash2(i, 32) * 14, x = K.hash2(i, 33) * S, y = K.hash2(i, 34) * S, g = 180 + K.hash2(i, 35) * 75;
      for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) { A.fillStyle = rgb(g); A.fillRect(x + ox, y + oy, w, h); H.fillStyle = rgb(150 + K.hash2(i, 36) * 100); H.fillRect(x + ox, y + oy, w, h); }
    }
    noisePass(A, (x, y) => 0.8 + 0.4 * pfbm(x / 8, y / 8, S / 8, 141, 3));
    noisePass(H, (x, y) => 0.8 + 0.4 * pfbm(x / 6, y / 6, S / 6, 143, 3));
  }, 3.4);
  // 15 锈蚀钢
  layer('rust', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(178,96,56)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.78, 0.3]);
    noisePass(A, (x, y) => { const n = pfbm(x / 20, y / 34, S / 20, 151, 4); return 0.55 + 0.8 * n; });
    for (let i = 0; i < 60; i++) { const x = K.hash2(i, 41) * S, y = K.hash2(i, 42) * S; A.fillStyle = `rgba(${90 + K.hash2(i, 43) * 60},${40 + K.hash2(i, 44) * 30},24,0.5)`; A.fillRect(x, y, 2 + K.hash2(i, 45) * 5, 20 + K.hash2(i, 46) * 70); }
    noisePass(H, (x, y) => 0.8 + 0.4 * pfbm(x / 6, y / 6, S / 6, 153, 3));
  }, 2.0);
  // 16 绿篱 / 树叶
  layer('hedge', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(40,70,34)'); RH(H, 0, 0, S, S, 60); RO(O, 0, 0, S, S, [0, 0.9, 0]);
    for (let i = 0; i < 520; i++) {
      const x = K.hash2(i, 51) * S, y = K.hash2(i, 52) * S, r = 4 + K.hash2(i, 53) * 7, g = K.hash2(i, 54);
      A.fillStyle = `rgb(${52 + g * 60},${96 + g * 80},${40 + g * 40})`;
      for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) { A.beginPath(); A.ellipse(x + ox, y + oy, r, r * 0.55, K.hash2(i, 55) * 3, 0, 6.3); A.fill(); H.fillStyle = rgb(90 + g * 160); H.beginPath(); H.ellipse(x + ox, y + oy, r, r * 0.55, K.hash2(i, 55) * 3, 0, 6.3); H.fill(); }
    }
  }, 3.0);
  // 17 涂料（纯色带磨损）
  layer('paint', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(244,244,244)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.48, 0]);
    noisePass(A, (x, y) => 0.86 + 0.2 * pfbm(x / 18, y / 18, S / 18, 161, 4));
    noisePass(H, (x, y) => 0.94 + 0.12 * pfbm(x / 8, y / 8, S / 8, 163, 3));
  }, 1.0);
  // 18 碎石 / 泥土
  layer('gravel', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(190,186,178)'); RH(H, 0, 0, S, S, 110); RO(O, 0, 0, S, S, [0, 0.95, 0]);
    for (let i = 0; i < 1500; i++) { const x = K.hash2(i, 61) * S, y = K.hash2(i, 62) * S, r = 1 + K.hash2(i, 63) * 2.6, g = 120 + K.hash2(i, 64) * 130; A.fillStyle = rgb(g); A.beginPath(); A.arc(x, y, r, 0, 6.3); A.fill(); H.fillStyle = rgb(90 + K.hash2(i, 65) * 160); H.beginPath(); H.arc(x, y, r, 0, 6.3); H.fill(); }
  }, 2.6);
  // 19 铜绿
  layer('copper', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(96,150,128)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.62, 0.35]);
    noisePass(A, (x, y) => 0.7 + 0.6 * pfbm(x / 6, y / 40, S / 6, 171, 4));
    noisePass(H, (x, y) => 0.85 + 0.3 * pfbm(x / 10, y / 10, S / 10, 173, 3));
  }, 1.6);
  // 20 瓦片
  layer('shingle', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(200,196,192)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.86, 0]);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 8; c++) {
      const x = c * 32 + (r & 1 ? 16 : 0), y = r * 32, g = rc(r * 9 + c, 170, 250);
      A.fillStyle = rgb(g); A.fillRect(x + 1, y, 30, 32); A.fillStyle = 'rgba(0,0,0,0.4)'; A.fillRect(x, y + 29, 32, 3);
      const gr = H.createLinearGradient(0, y, 0, y + 32); gr.addColorStop(0, rgb(80)); gr.addColorStop(1, rgb(220)); H.fillStyle = gr; H.fillRect(x + 1, y, 30, 32);
    }
    noisePass(A, (x, y) => 0.85 + 0.3 * pfbm(x / 5, y / 5, S / 5, 181, 3));
  }, 2.6);
  // 21 撕裂的钢（断口）
  layer('broken_metal', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(84,86,92)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.5, 0.8]);
    noisePass(A, (x, y) => 0.6 + 0.9 * pfbm(x / 14, y / 14, S / 14, 191, 4));
    for (let i = 0; i < 50; i++) { A.strokeStyle = `rgba(230,232,240,${0.3 + K.hash2(i, 71) * 0.5})`; A.lineWidth = 1; const x = K.hash2(i, 72) * S, y = K.hash2(i, 73) * S, a = K.hash2(i, 74) * 6.3, l = 10 + K.hash2(i, 75) * 40; A.beginPath(); A.moveTo(x, y); A.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); A.stroke(); }
    noisePass(H, (x, y) => 0.4 + 1.2 * pfbm(x / 10, y / 10, S / 10, 193, 4));
  }, 3.6);
  // 22 破窗洞
  layer('hole', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(12,13,15)'); RH(H, 0, 0, S, S, 40); RO(O, 0, 0, S, S, [0, 0.95, 0]);
    for (let i = 0; i < 26; i++) { const x = K.hash2(i, 81) * S, y = K.hash2(i, 82) * S, s = 6 + K.hash2(i, 83) * 18, a = K.hash2(i, 84) * 6.3; A.fillStyle = `rgba(170,200,215,${0.25 + K.hash2(i, 85) * 0.5})`; A.beginPath(); A.moveTo(x, y); A.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); A.lineTo(x + Math.cos(a + 0.5) * s * 0.7, y + Math.sin(a + 0.5) * s * 0.7); A.fill(); }
  }, 1.0);
  // 23 布 / 雨棚条纹
  layer('fabric', (A, H, O) => {
    R(A, 0, 0, S, S, 'rgb(244,244,244)'); RH(H, 0, 0, S, S, 128); RO(O, 0, 0, S, S, [0, 0.85, 0]);
    noisePass(A, (x, y) => 0.82 + 0.16 * pfbm(x / 2, y / 2, S / 2, 201, 2) + 0.08 * Math.sin(y / 4));
    noisePass(H, (x, y) => 0.9 + 0.2 * Math.sin(y / 4));
  }, 1.2);
}

// 把画布打包成纹理数组（行翻转，使 v=1 对应画布顶部）
function packLayers() {
  const n = TEX.pending.length, N = TS * TS * 4;
  const alb = new Uint8Array(N * n), nrm = new Uint8Array(N * n), ormD = new Uint8Array(N * n);
  for (let l = 0; l < n; l++) {
    const { A, H, O, n: ns } = TEX.pending[l];
    const a = A.getImageData(0, 0, TS, TS).data, h = H.getImageData(0, 0, TS, TS).data, o = O.getImageData(0, 0, TS, TS).data;
    const base = l * N;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const src = (y * TS + x) * 4, dst = base + ((TS - 1 - y) * TS + x) * 4;
      alb[dst] = a[src]; alb[dst + 1] = a[src + 1]; alb[dst + 2] = a[src + 2]; alb[dst + 3] = a[src + 3];
      ormD[dst] = o[src]; ormD[dst + 1] = o[src + 1]; ormD[dst + 2] = o[src + 2]; ormD[dst + 3] = 255;
      const xl = (x + TS - 1) % TS, xr = (x + 1) % TS, yu = (y + TS - 1) % TS, yd = (y + 1) % TS;
      const gx = (h[(y * TS + xr) * 4] - h[(y * TS + xl) * 4]) / 255 * ns, gy = (h[(yd * TS + x) * 4] - h[(yu * TS + x) * 4]) / 255 * ns;
      const il = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      nrm[dst] = (-gx * il * 0.5 + 0.5) * 255; nrm[dst + 1] = (gy * il * 0.5 + 0.5) * 255; nrm[dst + 2] = (il * 0.5 + 0.5) * 255; nrm[dst + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, TS, TS, n);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  TEX.alb = mk(alb, true); TEX.nrm = mk(nrm, false); TEX.orm = mk(ormD, false);
  TEX.pending = null;
}

// ---------- 体素材质 → 贴图层 / 断口层 / 室内模式 ----------
K.MD = null;
function buildMatDefs() {
  const md = (K.MD = []);
  const set = (names, L, LB, mode, interior, tint) => {
    for (const nm of names) {
      const id = K.MATID[nm]; if (id === undefined) continue;
      const hex = tint === undefined ? K.MATS[id].hex : tint;
      md[id] = { L: TEX.id[L], LB: TEX.id[LB], mode: mode || 'w', interior: interior || 0, r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 };
    }
  };
  set(['brick_red', 'brick_brown', 'brick_tan', 'brick_white'], 'brick', 'rubble_b', 'w', 0);
  set(['concrete', 'concrete_dark', 'concrete_warm', 'slab', 'slab_dark', 'deck'], 'concrete', 'rubble_c', 'w', 0);
  set(['stone', 'marble'], 'ashlar', 'rubble_c', 'w', 0);
  set(['glass_blue', 'glass_teal', 'glass_dark', 'glass_bronze'], 'window', 'hole', 'f', 1);
  set(['lit_warm', 'lit_cool', 'lit_amber'], 'window', 'hole', 'f', 2);
  set(['steel', 'steel_dark', 'aluminum', 'tankw', 'brass', 'truss'], 'metal', 'broken_metal', 'w', 0);
  set(['steel_orange', 'cable', 'hanger'], 'metal', 'broken_metal', 'w', 0);
  set(['rust'], 'rust', 'broken_metal', 'w', 0);
  set(['copper'], 'copper', 'broken_metal', 'w', 0);
  set(['asphalt'], 'asphalt', 'rubble_c', 'w', 0);
  set(['roof_tar'], 'roof', 'rubble_c', 'w', 0);
  set(['gravel', 'dirt'], 'gravel', 'rubble_c', 'w', 0);
  set(['wood', 'wood_dark'], 'wood', 'wood', 'w', 0);
  set(['shingle'], 'shingle', 'wood', 'w', 0);
  set(['hedge'], 'hedge', 'hedge', 'w', 0);
  set(['paint_white', 'paint_yellow', 'sign_blue', 'board', 'fuel_red'], 'paint', 'paint', 'w', 0);
  set(['awning_red', 'awning_green', 'awning_blue', 'awning_yellow'], 'fabric', 'fabric', 'w', 0);
  set(['neon_red', 'neon_cyan', 'neon_yellow', 'neon_pink', 'bulb'], 'neon', 'neon', 'f', 0);
  for (let i = 0; i < K.MATS.length; i++) if (!md[i]) md[i] = { L: TEX.id.concrete, LB: TEX.id.rubble_c, mode: 'w', interior: 0, r: 200, g: 200, b: 200 };
}

// ---------- 体素表面材质：在标准 PBR 材质上注入纹理数组采样、室内映射（窗户里的假房间）----------
// 透视打洞：挡在镜头与怪兽之间的建筑，在怪兽周围按屏幕半径做抖动剔除
K.SEE = { uSee: { value: new THREE.Vector3() }, uSeeUV: { value: new THREE.Vector2(0.5, 0.5) }, uSeeR: { value: 0 }, uRes2: { value: new THREE.Vector2(1, 1) } };
function makeVoxMaterial() {
  if (K.VOXMAT) return K.VOXMAT;
  buildLayers(); packLayers(); buildMatDefs();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: 1.0 });
  mat.defines = { USE_UV: '' };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uAlb = { value: TEX.alb }; sh.uniforms.uNrm = { value: TEX.nrm }; sh.uniforms.uOrm = { value: TEX.orm };
    sh.uniforms.uEmis = { value: 2.6 }; sh.uniforms.uGlassMetal = { value: 0.82 };
    sh.uniforms.uSee = K.SEE.uSee; sh.uniforms.uSeeUV = K.SEE.uSeeUV; sh.uniforms.uSeeR = K.SEE.uSeeR; sh.uniforms.uRes2 = K.SEE.uRes2;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aInfo; attribute vec3 aTint; attribute vec2 aUv;\nvarying vec4 vInfo; varying vec3 vTint; varying vec2 vUv2; varying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vInfo = aInfo; vTint = pow(aTint, vec3(2.2)); vUv2 = aUv;
        #ifdef USE_INSTANCING
          mat4 wmx = modelMatrix * instanceMatrix;
        #else
          mat4 wmx = modelMatrix;
        #endif
        vWPos = (wmx * vec4(position, 1.0)).xyz;
        vWN = normalize(mat3(wmx) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform sampler2DArray uOrm; uniform float uEmis; uniform float uGlassMetal;
        uniform vec3 uSee; uniform vec2 uSeeUV; uniform float uSeeR; uniform vec2 uRes2;
        varying vec4 vInfo; varying vec3 vTint; varying vec2 vUv2; varying vec3 vWPos; varying vec3 vWN;
        float ign2(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        float h31(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <map_fragment>', `
        if (uSeeR > 0.0) {
          vec2 dv = (gl_FragCoord.xy / uRes2 - uSeeUV) * vec2(uRes2.x / uRes2.y, 1.0);
          float dl = length(dv);
          if (dl < uSeeR && distance(vWPos, cameraPosition) < distance(uSee, cameraPosition) - 5.0 && ign2(gl_FragCoord.xy) > smoothstep(uSeeR * 0.5, uSeeR, dl)) discard;
        }
        float layerI = floor(vInfo.x + 0.5);
        vec4 texA = texture(uAlb, vec3(vUv2, layerI));
        vec3 texO = texture(uOrm, vec3(vUv2, layerI)).rgb;
        float aoV = vInfo.y / 255.0, isBroken = vInfo.z / 255.0, interior = floor(vInfo.w / 255.0 + 0.5);
        vec3 albedo = texA.rgb * mix(vec3(1.0), vTint, texA.a);
        if (isBroken > 0.5) albedo *= 0.82;
        float roughV = texO.g, metalV = texO.b, emisV = texO.r;
        vec3 nGeo = normalize(vWN);
        vec3 Tan, Bit;
        if (abs(nGeo.y) > 0.5) { Tan = vec3(1.0, 0.0, 0.0); Bit = vec3(0.0, 0.0, nGeo.y > 0.0 ? -1.0 : 1.0); }
        else { Bit = vec3(0.0, 1.0, 0.0); Tan = cross(Bit, nGeo); }
        vec3 roomEmit = vec3(0.0);
        if (interior > 0.5 && texO.b > 0.5) {
          // 室内映射：把窗户当成通往一个盒形房间的开口
          vec3 Vd = normalize(vWPos - cameraPosition);
          vec3 d = vec3(dot(Vd, Tan), dot(Vd, Bit), max(0.02, dot(Vd, -nGeo)));
          vec2 o = fract(vUv2);
          vec3 cellId = floor((vWPos - nGeo * 0.6) / 1.25);
          float rid = h31(cellId + 3.7);
          const float D = 2.6;
          float tx = (d.x > 0.0 ? 1.0 - o.x : -o.x) / d.x, ty = (d.y > 0.0 ? 1.0 - o.y : -o.y) / d.y, tz = D / d.z;
          float tt = min(tx, min(ty, tz));
          vec3 hit = vec3(o, 0.0) + d * tt;
          vec3 wallC = mix(vec3(0.50, 0.46, 0.40), vec3(0.42, 0.47, 0.50), fract(rid * 7.3));
          vec3 rc = tz <= tx && tz <= ty ? wallC : (tx <= ty ? wallC * 0.8 : (d.y > 0.0 ? vec3(0.62, 0.62, 0.60) : vec3(0.26, 0.20, 0.15)));
          rc *= mix(1.0, 0.30, clamp(hit.z / D, 0.0, 1.0));
          float lit = interior > 1.5 ? 1.0 : step(0.93, fract(rid * 13.7));
          if (interior < 1.5 && rid < 0.34) {          // 窗帘
            rc = mix(vec3(0.70, 0.67, 0.60), vec3(0.45, 0.50, 0.58), fract(rid * 31.0)) * (0.8 + 0.2 * sin(o.x * 46.0));
            lit = 0.0; metalV = 0.0; roughV = 0.9;
          } else { metalV = uGlassMetal; roughV = 0.05; }
          albedo = rc; emisV = 0.0;
          roomEmit = rc * lit * 1.6 * (interior > 1.5 ? vTint : mix(vec3(1.0, 0.78, 0.5), vec3(0.8, 0.9, 1.0), fract(rid * 5.1)));
        }
        diffuseColor.rgb = albedo;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * roughV, 0.03, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(metalness * metalV, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', `
        vec3 nT = texture(uNrm, vec3(vUv2, layerI)).xyz * 2.0 - 1.0;
        vec3 nW = normalize(Tan * nT.x + Bit * nT.y + nGeo * nT.z);
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += albedo * emisV * uEmis + roomEmit;')
      .replace('#include <opaque_fragment>', `
        reflectedLight.indirectDiffuse *= aoV; reflectedLight.indirectSpecular *= mix(1.0, aoV, 0.75);
        reflectedLight.directDiffuse *= mix(1.0, aoV, 0.4); reflectedLight.directSpecular *= mix(1.0, aoV, 0.4);
        outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'voxmat1';
  return (K.VOXMAT = mat);
}
