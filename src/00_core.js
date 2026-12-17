// ============================================================
// 破坏王 KAIJU BREAKER — 基础库：随机数、噪声、数学、材质表
// ============================================================
const K = (window.K = {});
K.VS = 1.25;        // 体素边长（米）
K.DAYK = 0.1;       // 白天：路灯等常驻光晕的亮度系数
K.GRAV = 24;        // 重力（比真实略大，坍塌更爽快）

// ---------- 随机 ----------
K.rng = function (seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
K.R = K.rng(0x5eed2026);
K.rr = (a, b) => a + (b - a) * K.R();
K.ri = (a, b) => Math.floor(a + (b - a + 1) * K.R());
K.pick = arr => arr[Math.min(arr.length - 1, Math.floor(K.R() * arr.length))];
K.chance = p => K.R() < p;
K.hash3 = function (i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
K.hash2 = (x, y) => K.hash3(x, y, 7919);

// ---------- 数学 ----------
K.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
K.lerp = (a, b, t) => a + (b - a) * t;
K.smooth = function (a, b, x) { const t = K.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
K.damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
K.angDiff = function (a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
K.noise2 = function (x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = K.hash2(xi, yi), b = K.hash2(xi + 1, yi), c = K.hash2(xi, yi + 1), d = K.hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
K.fbm2 = function (x, y, oct) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < (oct || 4); i++) { s += a * K.noise2(x * f, y * f); n += a; f *= 2.03; a *= 0.5; }
  return s / n;
};
K.srgb2lin = function (hex) {
  const f = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
};
K.hexCss = function (hex) { return '#' + hex.toString(16).padStart(6, '0'); };

// ---------- 材质表 ----------
// kind: 0 不透明实体 / 1 玻璃（高反射）/ 2 自发光（窗户、霓虹）
// span: 悬挑极限（体素）；tension: 可被上方吊挂（悬索桥）
const MATS = (K.MATS = [null]);        // 0 号保留为"空"，真实材质从 1 开始
const MATID = (K.MATID = { empty: 0 });
function defMat(name, hex, o) {
  o = o || {};
  const c = K.srgb2lin(hex);
  o.name = name; o.hex = hex; o.r = c[0]; o.g = c[1]; o.b = c[2];
  o.kind = o.kind || 0; o.hp = o.hp || 100; o.span = o.span || 2; o.val = o.val || 2500;
  o.v = o.v === undefined ? 0.09 : o.v; o.tension = !!o.tension;
  o.dust = o.dust === undefined ? hex : o.dust;
  MATID[name] = MATS.length; MATS.push(o);
}
defMat('brick_red', 0x9c4b3a, { hp: 90, val: 2600, dust: 0xb48a78 });
defMat('brick_brown', 0x6f4b3d, { hp: 90, val: 2600, dust: 0xa48a78 });
defMat('brick_tan', 0xb99b79, { span: 30, hp: 85, val: 2500, dust: 0xc4ac8e });
defMat('brick_white', 0xd6cfc2, { span: 30, hp: 85, val: 2500, dust: 0xd2cabe });
defMat('concrete', 0x9b9b96, { hp: 150, val: 2200, v: 0.06, dust: 0xb7b4ac });
defMat('concrete_dark', 0x6c6f73, { span: 30, hp: 150, val: 2200, v: 0.06, dust: 0xa5a4a0 });
defMat('concrete_warm', 0xb3a590, { span: 30, hp: 140, val: 2300, v: 0.06, dust: 0xc2b8a8 });
defMat('stone', 0xcbbfA6, { hp: 140, val: 3000, v: 0.05, dust: 0xd0c8b8 });
defMat('marble', 0xe6e2d8, { hp: 120, val: 3600, v: 0.03, dust: 0xe2ded4 });
defMat('glass_blue', 0x5f86b0, { kind: 1, hp: 18, val: 3200, v: 0.05 });
defMat('glass_teal', 0x5a9c98, { kind: 1, hp: 18, val: 3200, v: 0.05 });
defMat('glass_dark', 0x414c5a, { kind: 1, hp: 18, val: 3200, v: 0.05 });
defMat('glass_bronze', 0x8a6a4a, { kind: 1, hp: 18, val: 3200, v: 0.05 });
defMat('lit_warm', 0xffcf8a, { kind: 2, hp: 18, val: 4200, v: 0.06 });
defMat('lit_cool', 0xcfe8ff, { kind: 2, hp: 18, val: 4200, v: 0.06 });
defMat('lit_amber', 0xffa94a, { kind: 2, hp: 18, val: 4200, v: 0.06 });
defMat('steel', 0x7c828a, { hp: 260, span: 3, val: 5200, v: 0.05, dust: 0x9a9a9a });
defMat('steel_dark', 0x3a3e44, { hp: 240, span: 30, val: 5000, v: 0.05, dust: 0x8a8a8a });
defMat('steel_orange', 0xc9482c, { hp: 230, span: 3, val: 5600, v: 0.05, dust: 0xb08a80 });
defMat('cable', 0xd0502f, { hp: 200, span: 6, tension: true, val: 6000, v: 0.04, dust: 0xb08a80 });
defMat('hanger', 0xb9442a, { hp: 110, span: 2, tension: true, val: 4500, v: 0.04, dust: 0xb08a80 });
defMat('deck', 0x8f8d88, { hp: 170, span: 6, tension: true, val: 3000, v: 0.05, dust: 0xb0aea8 });
defMat('aluminum', 0xb8c0c8, { hp: 120, span: 3, val: 4200, v: 0.04, dust: 0xc0c4c8 });
defMat('wood', 0x7b5b3d, { hp: 60, val: 1800, dust: 0xa88c6c });
defMat('wood_dark', 0x4e3a2a, { hp: 60, val: 1800, dust: 0x9a8268 });
defMat('roof_tar', 0x3c3d41, { hp: 80, span: 30, val: 1600, dust: 0x8c8c8c });
defMat('gravel', 0x8b8883, { hp: 80, span: 30, val: 1500, dust: 0xa8a6a0 });
defMat('neon_red', 0xff4a5c, { kind: 2, hp: 30, val: 9000, v: 0.02 });
defMat('neon_cyan', 0x5cf0ff, { kind: 2, hp: 30, val: 9000, v: 0.02 });
defMat('neon_yellow', 0xffd84a, { kind: 2, hp: 30, val: 9000, v: 0.02 });
defMat('neon_pink', 0xff6ad5, { kind: 2, hp: 30, val: 9000, v: 0.02 });
defMat('bulb', 0xfff0c2, { kind: 2, hp: 30, val: 6000, v: 0.02 });
defMat('awning_red', 0xb23b3b, { hp: 50, val: 2000 });
defMat('awning_green', 0x2f6d51, { hp: 50, val: 2000 });
defMat('awning_blue', 0x2f5194, { hp: 50, val: 2000 });
defMat('awning_yellow', 0xd6a83a, { hp: 50, val: 2000 });
defMat('hedge', 0x4b7b3b, { hp: 30, val: 1200, v: 0.14 });
defMat('brass', 0xc9a44c, { span: 30, hp: 150, val: 6500, v: 0.05 });
defMat('asphalt', 0x33353a, { hp: 150, val: 1500, v: 0.05, dust: 0x8c8c8c });
defMat('paint_white', 0xe8e8e2, { hp: 100, val: 1500, v: 0.03 });
defMat('paint_yellow', 0xe3ba3c, { hp: 100, val: 1500, v: 0.03 });
defMat('sign_blue', 0x2a52be, { hp: 80, val: 2000 });
defMat('dirt', 0x6c5b49, { hp: 60, val: 800, dust: 0x9a8a74 });
defMat('rust', 0x7b4b33, { hp: 160, span: 3, val: 2400, dust: 0xa08a7c });
defMat('copper', 0x5f9a84, { hp: 140, val: 5000, v: 0.08 });
defMat('tank_white', 0xdcdcd6, { hp: 110, val: 3200, v: 0.03 });
defMat('slab', 0x8d8d89, { hp: 130, span: 30, val: 2000, v: 0.05, dust: 0xb7b4ac });
defMat('slab_dark', 0x66696d, { hp: 130, span: 30, val: 2000, v: 0.05, dust: 0xa5a4a0 });
defMat('truss', 0xd6a326, { hp: 150, span: 40, val: 3800, v: 0.05, dust: 0xb8a070 });
defMat('tankw', 0xdadad4, { hp: 110, span: 30, val: 3200, v: 0.03, dust: 0xcfcfca });
defMat('shingle', 0x5a3b34, { hp: 60, span: 30, val: 1600, dust: 0x9a8070 });
defMat('board', 0x24427a, { hp: 60, span: 30, val: 2600, v: 0.03 });
defMat('fuel_red', 0xb5322c, { hp: 70, val: 4000, v: 0.04 });
const NM = MATS.length;
K.MAT_KIND = new Uint8Array(NM);
K.MAT_HP = new Uint8Array(NM);
K.MAT_SPAN = new Uint8Array(NM);
K.MAT_TENSION = new Uint8Array(NM);
K.MAT_VAL = new Float32Array(NM);
K.MAT_VAR = new Float32Array(NM);
K.MAT_RGB = new Float32Array(NM * 3);
for (let i = 1; i < NM; i++) {
  const m = MATS[i];
  // 血量存在 Uint8 里，不能超过 255
  K.MAT_KIND[i] = m.kind; K.MAT_HP[i] = Math.min(250, m.hp); K.MAT_SPAN[i] = m.span; K.MAT_TENSION[i] = m.tension ? 1 : 0;
  K.MAT_VAL[i] = m.val; K.MAT_VAR[i] = m.v; K.MAT_RGB[i * 3] = m.r; K.MAT_RGB[i * 3 + 1] = m.g; K.MAT_RGB[i * 3 + 2] = m.b;
}
K.MAT_STRUCT = new Uint8Array(NM);      // 承重材质（玻璃、亮窗不算承重：震碎玻璃不会让楼变脆）
// 装饰性材料（雨棚、涂料、招牌、绿篱等）不参与承重统计
const DECOR = new Set(['awning_red', 'awning_green', 'awning_blue', 'awning_yellow', 'paint_white', 'paint_yellow', 'sign_blue', 'board', 'hedge', 'fuel_red', 'brass', 'dirt', 'fabric']);
K.MAT_STRUCT[0] = 1;
for (let i = 1; i < NM; i++) K.MAT_STRUCT[i] = MATS[i].kind === 0 && !DECOR.has(MATS[i].name) ? 1 : 0;
K.MAT_DUST = MATS.map(m => {
  if (!m) return [0.6, 0.6, 0.6];
  const c = K.srgb2lin(m.dust);
  return [Math.pow(c[0], 0.45), Math.pow(c[1], 0.45), Math.pow(c[2], 0.45)]; // 粒子用近似显示色
});
