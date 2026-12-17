// ============================================================
// 城市：程序化建筑生成器（砖楼 / 玻璃幕墙 / 装饰艺术酒店 / 停车楼 / 商铺 / 仓库 / 民宅 / 工地塔吊…）
// ============================================================
const MG = 2;
const M = K.MATID;

function newBody(name, X0, Z0, X1, Z1, H, tag, type) {
  const nx = Math.ceil((X1 - X0) / VS) + MG * 2, nz = Math.ceil((Z1 - Z0) / VS) + MG * 2;
  const b = new K.Body({ name, type: type || 'building', ox: X0 - MG * VS, oy: 0, oz: Z0 - MG * VS, nx, ny: Math.ceil(H / VS) + 12, nz, tag: tag || '' });
  b.foot = [X0, Z0, X1, Z1];
  b.a = MG; b.c = MG; b.d = nx - MG - 1; b.e = nz - MG - 1;
  return b;
}

const STYLE = {
  brickRed: { wall: 'brick_red', pier: 'brick_red', spandrel: 'brick_red', corner: 'brick_brown', slab: 'slab', roof: 'roof_tar', trim: 'concrete_warm', bay: 3, pierW: 1, floorH: 4, winRows: 2, glass: ['glass_dark', 'glass_blue'], lit: ['lit_warm', 'lit_amber'], litChance: 0.34, base: 5 },
  brickTan: { wall: 'brick_tan', pier: 'brick_tan', spandrel: 'brick_tan', corner: 'brick_brown', slab: 'slab', roof: 'gravel', trim: 'brick_white', bay: 3, pierW: 1, floorH: 4, winRows: 2, glass: ['glass_dark', 'glass_teal'], lit: ['lit_warm'], litChance: 0.36, base: 5 },
  brickBrown: { wall: 'brick_brown', pier: 'brick_brown', spandrel: 'brick_brown', corner: 'brick_red', slab: 'slab', roof: 'roof_tar', trim: 'concrete_warm', bay: 3, pierW: 1, floorH: 4, winRows: 2, glass: ['glass_dark'], lit: ['lit_amber', 'lit_warm'], litChance: 0.38, base: 5 },
  brickWhite: { wall: 'brick_white', pier: 'brick_white', spandrel: 'brick_white', corner: 'concrete_warm', slab: 'slab', roof: 'gravel', trim: 'brick_tan', bay: 3, pierW: 1, floorH: 4, winRows: 2, glass: ['glass_teal', 'glass_dark'], lit: ['lit_warm'], litChance: 0.3, base: 5 },
  glassBlue: { wall: 'aluminum', pier: 'aluminum', spandrel: 'glass_dark', corner: 'steel', slab: 'slab_dark', roof: 'roof_tar', trim: 'steel_dark', bay: 3, pierW: 1, floorH: 4, winRows: 3, glass: ['glass_blue'], lit: ['lit_cool'], litChance: 0.3, base: 6 },
  glassTeal: { wall: 'aluminum', pier: 'steel', spandrel: 'glass_dark', corner: 'steel_dark', slab: 'slab_dark', roof: 'roof_tar', trim: 'steel_dark', bay: 3, pierW: 1, floorH: 4, winRows: 3, glass: ['glass_teal'], lit: ['lit_cool', 'lit_warm'], litChance: 0.27, base: 6 },
  glassBronze: { wall: 'steel_dark', pier: 'steel_dark', spandrel: 'glass_bronze', corner: 'steel_dark', slab: 'slab_dark', roof: 'roof_tar', trim: 'brass', bay: 3, pierW: 1, floorH: 4, winRows: 3, glass: ['glass_bronze'], lit: ['lit_warm', 'lit_amber'], litChance: 0.32, base: 6 },
  deco: { wall: 'stone', pier: 'stone', spandrel: 'stone', corner: 'marble', slab: 'slab', roof: 'gravel', trim: 'brass', bay: 4, pierW: 2, floorH: 4, winRows: 2, glass: ['glass_dark', 'glass_bronze'], lit: ['lit_warm'], litChance: 0.42, base: 7 },
  bank: { wall: 'marble', pier: 'marble', spandrel: 'marble', corner: 'marble', slab: 'slab', roof: 'gravel', trim: 'brass', bay: 4, pierW: 2, floorH: 5, winRows: 3, glass: ['glass_dark'], lit: ['lit_warm'], litChance: 0.25, base: 8 },
};
for (const k in STYLE) STYLE[k].litChance *= 0.22;     // 白天只有少数窗户亮灯
const NEON = ['neon_red', 'neon_cyan', 'neon_yellow', 'neon_pink'];
const AWN = ['awning_red', 'awning_green', 'awning_blue', 'awning_yellow'];

function wallMat(st, u, uLen, bay, fl, row, tier, face) {
  const uu = u - 1; if (uu < 0 || uu >= uLen - 1) return M[st.corner];
  const bi = Math.floor(uu / bay), inBay = uu - bi * bay;
  if (inBay < st.pierW) return M[st.pier];
  if (row === 0) return M[st.spandrel];
  if (row <= st.winRows) {
    const h = K.hash3(fl * 31 + tier * 7, bi * 17 + face * 101, st.seed);
    if (h < st.litChance) return M[st.lit[((h * 977) | 0) % st.lit.length]];
    return M[st.glass[((h * 991) | 0) % st.glass.length]];
  }
  return M[st.wall];
}
function walls(b, a, c, d, e, j0, j1, st, tier) {
  const lenX = d - a + 1, lenZ = e - c + 1;
  const bayX = (lenX - 2) / Math.max(1, Math.round((lenX - 2) / st.bay)), bayZ = (lenZ - 2) / Math.max(1, Math.round((lenZ - 2) / st.bay));
  for (let j = j0; j <= j1; j++) {
    const rel = j - st.base, fl = Math.floor(rel / st.floorH), row = rel - fl * st.floorH;
    for (let k = c; k <= e; k++) {
      const onZ = k === c || k === e;
      for (let i = a; i <= d; i++) {
        const onX = i === a || i === d;
        if (!onX && !onZ) continue;
        let m;
        if (onX && onZ) m = M[st.corner];
        else if (onX) m = wallMat(st, k - c, lenZ, bayZ, fl, row, tier, i === a ? 0 : 1);
        else m = wallMat(st, i - a, lenX, bayX, fl, row, tier, k === c ? 2 : 3);
        b.set(i, j, k, m);
      }
    }
  }
}
// 底层商铺：橱窗、招牌带、雨棚
function storefront(b, a, c, d, e, j0, st, opt) {
  const base = st.base, lit = M.lit_warm, glass = M[opt.shopGlass || 'glass_dark'];
  for (let j = j0; j < j0 + base; j++) {
    const row = j - j0;
    for (let k = c; k <= e; k++) for (let i = a; i <= d; i++) {
      const onX = i === a || i === d, onZ = k === c || k === e;
      if (!onX && !onZ) continue;
      let m;
      if (onX && onZ) m = M[st.corner];
      else {
        const u = onX ? k - c : i - a, len = onX ? e - c + 1 : d - a + 1, bay = 5;
        const bi = Math.floor(u / bay), inBay = u - bi * bay, fid = onX ? (i === a ? 0 : 1) : (k === c ? 2 : 3);
        if (row === 0) m = M.concrete_dark;
        else if (row === base - 1) { const h = K.hash3(bi, fid, st.seed + 5); m = opt.signs && h < 0.32 ? M[NEON[((h * 911) | 0) % 4]] : M[st.trim]; }
        else if (inBay === 0 || u === 0 || u === len - 1) m = M[st.pier];
        else m = K.hash3(bi, fid, st.seed + 9) < 0.74 ? lit : glass;
      }
      b.set(i, j, k, m);
    }
  }
  if (opt.awnings) {
    const aw = M[AWN[(st.seed | 0) % 4]], wh = M.paint_white, ja = j0 + base - 2;
    for (let i = a + 1; i <= d - 1; i++) {
      const bi = Math.floor((i - a) / 5), s = K.hash3(bi, 2, st.seed + 21) < 0.62;
      if (s) { const m = (i & 1) ? aw : wh; b.set(i, ja, e + 1, m); if (opt.deepAwning) b.set(i, ja, e + 2, m); }
      const bi2 = Math.floor((i - a) / 5), s2 = K.hash3(bi2, 3, st.seed + 22) < 0.62;
      if (s2) { const m = (i & 1) ? aw : wh; b.set(i, ja, c - 1, m); }
    }
    for (let k = c + 1; k <= e - 1; k++) {
      if (K.hash3(Math.floor((k - c) / 5), 0, st.seed + 23) < 0.62) { const m = (k & 1) ? aw : wh; b.set(d + 1, ja, k, m); }
      if (K.hash3(Math.floor((k - c) / 5), 1, st.seed + 24) < 0.62) { const m = (k & 1) ? aw : wh; b.set(a - 1, ja, k, m); }
    }
  }
}
// 分层退台塔楼；返回顶层之上的第一层
function genTower(b, a, c, d, e, tiers, st, opt) {
  opt = opt || {};
  storefront(b, a, c, d, e, 0, st, opt);
  let j = st.base;
  for (let t = 0; t < tiers.length; t++) {
    const T = tiers[t], ia = a + T.in, ic = c + T.in, id = d - T.in, ie = e - T.in;
    const top = j + T.h * st.floorH;
    walls(b, ia, ic, id, ie, j, top - 1, st, t);
    for (let f = 0; f < T.h; f++) {
      if (opt.slabEvery && f % opt.slabEvery !== 0) continue;
      const jj = j + f * st.floorH;
      b.fill(ia + 1, jj, ic + 1, id - 1, jj, ie - 1, M[st.slab]);
    }
    b.fill(ia, top, ic, id, top, ie, M[st.roof]);
    b.shell(ia, top + 1, ic, id, top + 1, ie, M[st.wall]);
    if (T.band) b.shell(ia, top - 1, ic, id, top - 1, ie, M[T.band]);
    j = top + 2;
  }
  return j;
}
// ---------- 像素字体招牌 ----------
const FONT = {
  A: ['###', '# #', '###', '# #', '# #'], B: ['## ', '# #', '## ', '# #', '## '], C: ['###', '#  ', '#  ', '#  ', '###'],
  D: ['## ', '# #', '# #', '# #', '## '], E: ['###', '#  ', '## ', '#  ', '###'], F: ['###', '#  ', '## ', '#  ', '#  '],
  G: ['###', '#  ', '# #', '# #', '###'], H: ['# #', '# #', '###', '# #', '# #'], I: ['###', ' # ', ' # ', ' # ', '###'],
  J: ['  #', '  #', '  #', '# #', '###'], K: ['# #', '# #', '## ', '# #', '# #'], L: ['#  ', '#  ', '#  ', '#  ', '###'],
  M: ['# #', '###', '###', '# #', '# #'], N: ['## ', '# #', '# #', '# #', '# #'], O: ['###', '# #', '# #', '# #', '###'],
  P: ['###', '# #', '###', '#  ', '#  '], Q: ['###', '# #', '# #', '###', '  #'], R: ['###', '# #', '## ', '# #', '# #'],
  S: ['###', '#  ', '###', '  #', '###'], T: ['###', ' # ', ' # ', ' # ', ' # '], U: ['# #', '# #', '# #', '# #', '###'],
  V: ['# #', '# #', '# #', '# #', ' # '], W: ['# #', '# #', '###', '###', '# #'], X: ['# #', '# #', ' # ', '# #', '# #'],
  Y: ['# #', '# #', ' # ', ' # ', ' # '], Z: ['###', '  #', ' # ', '#  ', '###'],
  0: ['###', '# #', '# #', '# #', '###'], 1: [' # ', '## ', ' # ', ' # ', '###'], 2: ['###', '  #', '###', '#  ', '###'],
  3: ['###', '  #', ' ##', '  #', '###'], 4: ['# #', '# #', '###', '  #', '  #'], 5: ['###', '#  ', '###', '  #', '###'],
  6: ['###', '#  ', '###', '# #', '###'], 7: ['###', '  #', '  #', '  #', '  #'], 8: ['###', '# #', '###', '# #', '###'],
  9: ['###', '# #', '###', '  #', '###'], '-': ['   ', '   ', '###', '   ', '   '], '$': [' # ', '###', '## ', '###', ' # '],
};
// 横排招牌：dir 'x' 沿 +x（朝南面可读），'z' 沿 +z（朝西面可读），flip 反向
function textH(b, text, i0, j0, k0, dir, mat, rev) {
  let n = 0;
  for (const ch of text) {
    const g = FONT[ch];
    if (g) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '#') {
      const u = rev ? -(n * 4 + c) : n * 4 + c;
      if (dir === 'x') b.set(i0 + u, j0 + 4 - r, k0, mat); else b.set(i0, j0 + 4 - r, k0 + u, mat);
    }
    n++;
  }
}
// 竖排招牌：字母自上而下
function textV(b, text, i0, jTop, k0, dir, mat, rev) {
  let n = 0;
  for (const ch of text) {
    const g = FONT[ch];
    if (g) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '#') {
      const j = jTop - 5 - n * 6 + (4 - r), u = rev ? -c : c;
      if (dir === 'x') b.set(i0 + u, j, k0, mat); else b.set(i0, j, k0 + u, mat);
    }
    n++;
  }
}
// ---------- 屋顶杂物 ----------
function waterTank(b, i, k, j) {
  for (const [x, z] of [[0, 0], [3, 0], [0, 3], [3, 3]]) b.fill(i + x, j, k + z, i + x, j + 2, k + z, M.steel_dark);
  b.fill(i, j + 3, k, i + 3, j + 6, k + 3, M.wood);
  b.fill(i + 1, j + 7, k + 1, i + 2, j + 7, k + 2, M.wood_dark); b.set(i + 1, j + 8, k + 1, M.wood_dark);
}
function roofStuff(b, a, c, d, e, j, st, o) {
  o = o || {};
  const w = d - a, l = e - c; if (w < 6 || l < 6) return;
  if (o.tank) waterTank(b, a + 2 + ((K.R() * (w - 8)) | 0), c + 2 + ((K.R() * (l - 8)) | 0), j);
  if (o.bulkhead !== false) {
    const i = a + 1 + ((K.R() * (w - 6)) | 0), k = c + 1 + ((K.R() * (l - 6)) | 0);
    b.fill(i, j, k, i + 3, j + 3, k + 3, M[st.wall]);
    b.fill(i + 1, j + 4, k + 1, i + 2, j + 4, k + 2, M.roof_tar);
    b.set(i + 1, j, k + 4, M.wood_dark); b.set(i + 1, j + 1, k + 4, M.wood_dark);
  }
  const n = 1 + ((K.R() * 3) | 0);
  for (let q = 0; q < n; q++) {
    const i = a + 1 + ((K.R() * (w - 4)) | 0), k = c + 1 + ((K.R() * (l - 4)) | 0);
    b.fill(i, j, k, i + 1, j + (K.R() < 0.5 ? 0 : 1), k + 1, M.aluminum);
  }
  if (o.antenna) {
    const i = a + ((w / 2) | 0), k = c + ((l / 2) | 0);
    b.fill(i, j, k, i, j + 8, k, M.steel); b.set(i, j + 9, k, M.neon_red);
  }
  if (o.billboard && w >= 10) {
    const i0 = a + 2, k = e - 1, mat = M[K.pick(['awning_red', 'awning_blue', 'paint_yellow', 'paint_white'])];
    b.fill(i0, j, k, i0, j + 1, k, M.steel_dark); b.fill(i0 + 8, j, k, i0 + 8, j + 1, k, M.steel_dark);
    b.fill(i0 - 1, j + 2, k, i0 + 9, j + 6, k, mat);
    for (let i = i0; i < i0 + 9; i += 2) b.set(i, j + 4, k + 1, M[K.pick(NEON)]);
  }
}
function fireEscape(b, i0, i1, e, st, floors) {
  const dark = M.steel_dark;
  for (let f = 1; f < floors; f++) {
    const j = st.base + f * st.floorH;
    b.fill(i0, j, e + 1, i1, j, e + 1, dark);
    b.fill(i0, j + 1, e + 2, i1, j + 1, e + 2, dark);
    b.set(i0, j + 1, e + 1, dark); b.set(i1, j + 1, e + 1, dark);
    const li = f & 1 ? i0 : i1;
    for (let q = j + 1; q < j + st.floorH; q++) b.set(li, q, e + 1, dark);
  }
}

// ---------- 各类建筑 ----------
function genBrick(name, X0, Z0, X1, Z1, floors, stName, o) {
  o = o || {};
  const st = Object.assign({}, STYLE[stName], { seed: (K.R() * 1e6) | 0 });
  const b = newBody(name, X0, Z0, X1, Z1, st.base + floors * st.floorH + 14, o.tag);
  const top = genTower(b, b.a, b.c, b.d, b.e, [{ h: floors, in: 0 }], st, { awnings: o.awnings !== false, signs: true, deepAwning: o.deepAwning, slabEvery: floors > 5 ? 2 : 1 });
  roofStuff(b, b.a, b.c, b.d, b.e, top, st, { tank: o.tank, billboard: o.billboard });
  if (o.fireEscape !== false) fireEscape(b, b.d - 4, b.d - 1, b.e, st, floors);
  return b;
}
function genGlass(name, X0, Z0, X1, Z1, floors, stName, o) {
  o = o || {};
  const st = Object.assign({}, STYLE[stName], { seed: (K.R() * 1e6) | 0 });
  const b = newBody(name, X0, Z0, X1, Z1, st.base + floors * st.floorH + 24, o.tag);
  const f1 = floors - 6;
  const top = genTower(b, b.a, b.c, b.d, b.e, [{ h: f1, in: 0, band: K.pick(NEON) }, { h: 4, in: 2 }, { h: 2, in: 4 }], st, { slabEvery: 3, signs: false });
  const cx = (b.a + b.d) >> 1, cz = (b.c + b.e) >> 1;
  b.fill(cx, top, cz, cx, top + 11, cz, M.steel); b.set(cx, top + 12, cz, M.neon_red); b.set(cx, top + 7, cz, M.neon_red);
  b.shell(b.a + 4, top - 1, b.c + 4, b.d - 4, top - 1, b.e - 4, M.bulb);
  return b;
}
function genHotel(X0, Z0, X1, Z1) {
  const st = Object.assign({}, STYLE.deco, { seed: 4242 });
  const floors = 22, b = newBody('子午线大酒店', X0, Z0, X1, Z1, st.base + floors * st.floorH + 42, 'hotel');
  b.major = true;
  const tiers = [{ h: 12, in: 0, band: 'bulb' }, { h: 5, in: 2, band: 'bulb' }, { h: 3, in: 5, band: 'bulb' }, { h: 2, in: 7, band: 'brass' }];
  const top = genTower(b, b.a, b.c, b.d, b.e, tiers, st, { slabEvery: 3, signs: false });
  const cx = (b.a + b.d) >> 1, cz = (b.c + b.e) >> 1;
  // 阶梯状塔冠 + 尖顶
  b.fill(cx - 3, top, cz - 3, cx + 3, top + 2, cz + 3, M.marble);
  b.fill(cx - 2, top + 3, cz - 2, cx + 2, top + 5, cz + 2, M.brass);
  b.fill(cx - 1, top + 6, cz - 1, cx + 1, top + 9, cz + 1, M.steel);
  b.fill(cx, top + 10, cz, cx, top + 17, cz, M.steel); b.set(cx, top + 18, cz, M.neon_red);
  // 南立面竖排霓虹 MERIDIAN
  textV(b, 'MERIDIAN', b.a + 1, st.base + 12 * st.floorH, b.e + 1, 'x', M.neon_red);
  // 入口雨棚与 HOTEL 横招
  const jc = st.base - 1;
  b.fill(cx - 7, jc, b.e + 1, cx + 7, jc, b.e + 2, M.paint_white);
  for (let i = cx - 7; i <= cx + 7; i += 2) b.set(i, jc - 1, b.e + 2, M.bulb);
  b.fill(cx - 7, 0, b.e + 2, cx - 7, jc - 1, b.e + 2, M.brass); b.fill(cx + 7, 0, b.e + 2, cx + 7, jc - 1, b.e + 2, M.brass);
  textH(b, 'HOTEL', cx - 9, st.base + 1, b.e, 'x', M.neon_yellow, false);
  return b;
}
function genParking(name, X0, Z0, X1, Z1, levels) {
  const b = newBody(name, X0, Z0, X1, Z1, levels * 4 + 12, 'parking');
  const { a, c, d, e } = b;
  for (let L = 0; L <= levels; L++) {
    const j = L * 4;
    b.fill(a, j, c, d, j, e, M.slab);
    if (L === levels) break;
    b.shell(a, j + 1, c, d, j + 1, e, M.concrete);
    for (let k = c; k <= e; k += 5) for (let i = a; i <= d; i += 5) b.fill(i, j + 1, k, i, j + 3, k, M.concrete_dark);
    b.fill(d, j + 1, c, d, j + 3, e, M.concrete);
  }
  // 楼梯间
  b.fill(a + 1, 0, c + 1, a + 5, levels * 4 + 4, c + 5, M.concrete_warm);
  for (let j = 2; j < levels * 4 + 2; j += 4) { b.set(a + 2, j, c + 6, M.lit_warm); b.set(a + 3, j, c + 6, M.lit_warm); b.set(a + 2, j + 1, c + 6, M.lit_warm); b.set(a + 3, j + 1, c + 6, M.lit_warm); }
  // 顶层停着的车
  const paints = [M.awning_red, M.paint_white, M.sign_blue, M.paint_yellow, M.steel_dark, M.awning_green];
  for (let k = c + 3; k <= e - 3; k += 3) for (let i = a + 8; i <= d - 4; i += 6) {
    if (K.R() < 0.35) continue;
    const p = K.pick(paints), j = levels * 4 + 1;
    b.fill(i, j, k, i + 3, j, k + 1, p); b.fill(i + 1, j + 1, k, i + 2, j + 1, k + 1, M.glass_dark);
  }
  textH(b, 'PARK', d + 1, 3, c + 20, 'z', M.neon_cyan, true);
  b.fill(d + 1, 0, c + 1, d + 1, 7, c + 1, M.steel_dark);
  return b;
}
function genShopRow(name, X0, Z0, X1, Z1, floors, words) {
  const st = Object.assign({}, STYLE.brickTan, { seed: (K.R() * 1e6) | 0 });
  const b = newBody(name, X0, Z0, X1, Z1, st.base + floors * st.floorH + 12, 'shops');
  const { a, c, d, e } = b;
  storefront(b, a, c, d, e, 0, st, { awnings: true, deepAwning: true, signs: true });
  const top = genTower(b, a, c, d, e, [{ h: floors, in: 0 }], st, {});
  // 每家店换一种墙面
  for (let i = a + 1; i < d; i++) {
    const seg = Math.floor((i - a) / 10), m = M[['brick_red', 'brick_tan', 'brick_white', 'brick_brown'][seg % 4]];
    for (let j = st.base; j < st.base + floors * st.floorH; j++) { if (K.MAT_KIND[b.get(i, j, e)] === 0) b.set(i, j, e, m); if (K.MAT_KIND[b.get(i, j, c)] === 0) b.set(i, j, c, m); }
  }
  let n = 0;
  for (let i = a + 2; i + 22 < d && n < words.length; i += 11, n++) {
    textH(b, words[n], i, st.base + 1, e + 1, 'x', M[NEON[n % 4]], false);
  }
  roofStuff(b, a, c, d, e, top, st, { billboard: true, bulkhead: K.R() < 0.5 });
  return b;
}
function genWarehouse(name, X0, Z0, X1, Z1, stName) {
  const st = Object.assign({}, STYLE[stName || 'brickBrown'], { seed: (K.R() * 1e6) | 0, bay: 6, pierW: 3, winRows: 1, litChance: 0.15 });
  const H = 14, b = newBody(name, X0, Z0, X1, Z1, H + 12, 'warehouse');
  const { a, c, d, e } = b;
  walls(b, a, c, d, e, 0, H, st, 0);
  for (let j = 0; j < H; j++) for (let k = c + 1; k < e; k++) for (let i = a + 1; i < d; i++) b.set(i, j, k, 0);
  b.fill(a + 1, 0, c + 1, d - 1, 0, e - 1, M.slab);
  // 卷帘门
  for (let i = a + 4; i + 4 < d; i += 9) { b.fill(i, 1, e, i + 3, 5, e, M.rust); b.fill(i, 1, e, i + 3, 1, e, M.steel_dark); }
  // 锯齿屋顶 + 天窗
  for (let i = a; i <= d; i++) {
    const t = (i - a) % 6, h = 5 - t;
    for (let k = c; k <= e; k++) {
      b.set(i, H + 1 + h, k, M.roof_tar);
      if (t === 0) for (let q = 1; q <= 5; q++) b.set(i, H + q, k, k === c || k === e ? M[st.wall] : M.glass_teal);
      else if (k === c || k === e) for (let q = 1; q <= h; q++) b.set(i, H + q, k, M[st.wall]);
    }
  }
  return b;
}
function genHouse(name, X0, Z0, wv, lv, o) {
  o = o || {};
  const wall = M[o.wall || 'brick_white'], b = newBody(name, X0, Z0, X0 + wv * VS, Z0 + lv * VS, 16, 'house');
  const { a, c, d, e } = b, H = 6;
  for (let j = 0; j < H; j++) for (let k = c; k <= e; k++) for (let i = a; i <= d; i++) {
    if (i === a || i === d || k === c || k === e) b.set(i, j, k, wall);
  }
  b.fill(a, 0, c, d, 0, e, M.slab);
  for (let i = a + 2; i + 1 < d; i += 3) { b.set(i, 3, e, M.lit_warm); b.set(i + 1, 3, e, M.lit_warm); b.set(i, 4, e, M.lit_warm); b.set(i + 1, 4, e, M.lit_warm); b.set(i, 3, c, M.glass_dark); b.set(i, 4, c, M.glass_dark); }
  const md = (a + d) >> 1; b.fill(md, 1, e, md, 4, e, M.wood_dark);
  // 门廊
  b.fill(md - 2, 4, e + 1, md + 2, 4, e + 2, M.wood); b.fill(md - 2, 0, e + 2, md - 2, 3, e + 2, M.wood_dark); b.fill(md + 2, 0, e + 2, md + 2, 3, e + 2, M.wood_dark);
  // 双坡屋顶
  for (let k = c - 1; k <= e + 1; k++) {
    const h = Math.min(k - (c - 1), e + 1 - k);
    for (let i = a - 1; i <= d + 1; i++) {
      b.set(i, H + h, k, M.shingle);
      if (i === a || i === d) for (let q = 0; q < h; q++) b.set(i, H + q, k, wall);
    }
  }
  b.fill(d - 2, H, c + 1, d - 2, H + 5, c + 1, M.brick_red);
  // 篱笆
  if (o.fence) for (let i = a - 1; i <= d + 1; i += 2) { b.set(i, 0, c - 2, M.hedge); b.set(i, 0, e + 2, M.hedge); }
  return b;
}
function genGas(X0, Z0, X1, Z1) {
  const b = newBody('加油站', X0, Z0, X1, Z1, 16, 'gas');
  const { a, c, d, e } = b;
  b.explosive = { r: 24, power: 900, done: false };
  // 罩棚
  const ca = a + 1, cc = c + 2, cd = a + 15, ce = c + 12;
  for (const [i, k] of [[ca + 1, cc + 1], [cd - 1, cc + 1], [ca + 1, ce - 1], [cd - 1, ce - 1]]) b.fill(i, 0, k, i, 4, k, M.steel);
  b.fill(ca, 5, cc, cd, 6, ce, M.tankw);
  b.shell(ca, 7, cc, cd, 7, ce, M.neon_red);
  for (let i = ca + 2; i < cd; i += 3) for (let k = cc + 2; k < ce; k += 3) b.set(i, 4, k, M.bulb);
  // 油泵
  for (const i of [ca + 4, ca + 8, ca + 12]) for (const k of [cc + 4, ce - 5]) { b.fill(i, 0, k, i, 2, k, M.fuel_red); b.set(i, 1, k + 1, M.paint_white); }
  // 便利店
  const ka = cd + 3, kd = d, kc = c + 2, ke = c + 11;
  for (let j = 0; j < 11; j++) for (let k = kc; k <= ke; k++) for (let i = ka; i <= kd; i++) {
    if (i === ka || i === kd || k === kc || k === ke || j === 10) b.set(i, j, k, j === 10 ? M.roof_tar : (j > 0 && j < 4 && (i === kd || k === kc || k === ke) ? M.lit_warm : M.brick_white));
  }
  textH(b, 'GAS', ca + 2, 4, ce + 1, 'x', M.neon_yellow, false);
  // 价格牌
  const pi = a + 1, pk = e - 2;
  b.fill(pi, 0, pk, pi, 9, pk, M.steel_dark);
  b.fill(pi, 6, pk, pi + 1, 11, pk + 2, M.sign_blue);
  b.set(pi + 2, 8, pk, M.neon_red); b.set(pi + 2, 10, pk, M.neon_red); b.set(pi + 2, 9, pk + 2, M.neon_yellow);
  return b;
}
function genWaterTower(X0, Z0) {
  const b = newBody('水塔', X0, Z0, X0 + 12.5, Z0 + 12.5, 44, 'tower');
  const { a, c, d, e } = b, h = 18, cx = (a + d) >> 1, cz = (c + e) >> 1;
  for (const [i, k] of [[a + 1, c + 1], [d - 1, c + 1], [a + 1, e - 1], [d - 1, e - 1]]) b.fill(i, 0, k, i, h - 1, k, M.steel);
  for (const j of [6, 12, h - 1]) b.shell(a + 1, j, c + 1, d - 1, j, e - 1, M.steel_dark);
  for (let q = 0; q < 6; q++) {
    for (let s = 0; s < 2; s++) {
      b.set(a + 1 + q, q + s, c + 1, M.steel_dark); b.set(d - 1 - q, 7 + q + s, c + 1, M.steel_dark);
      b.set(a + 1 + q, 7 + q + s, e - 1, M.steel_dark); b.set(d - 1 - q, q + s, e - 1, M.steel_dark);
    }
  }
  b.fill(cx, 0, cz, cx, h - 1, cz, M.steel);
  b.fill(a, h, c, d, h + 6, e, M.tankw);
  b.fill(a + 1, h + 7, c + 1, d - 1, h + 7, e - 1, M.rust); b.fill(a + 3, h + 8, c + 3, d - 3, h + 8, e - 3, M.rust);
  textH(b, 'H2O', a - 1, h + 1, e + 1, 'x', M.sign_blue, false);
  return b;
}
function genFrame(name, X0, Z0, X1, Z1, floors) {
  const b = newBody(name, X0, Z0, X1, Z1, floors * 4 + 14, 'construction');
  const { a, c, d, e } = b;
  for (let L = 0; L <= floors; L++) {
    const j = L * 4, lim = L > floors - 3 ? (a + d) >> 1 : d;
    b.fill(a, j, c, lim, j, e, M.slab);
    if (L === floors) break;
    for (let k = c; k <= e; k += 5) for (let i = a; i <= lim; i += 5) {
      b.fill(i, j + 1, k, i, j + 3, k, M.concrete);
      if (L === floors - 1 || (L > floors - 3 && i >= lim - 1)) b.set(i, j + 4, k, M.rust);
    }
  }
  // 脚手架
  for (let j = 0; j <= floors * 4; j++) for (let i = a; i <= d; i += 4) b.set(i, j, e + 2, M.steel_dark);
  for (let j = 0; j <= floors * 4; j += 4) for (let i = a; i <= d; i++) b.set(i, j, e + 2, M.wood);
  return b;
}
function genCrane(X0, Z0, h) {
  const nx = 50, nz = 8, ny = h + 12;
  const b = new K.Body({ name: '塔吊', type: 'special', ox: X0, oy: 0, oz: Z0, nx, ny, nz, tag: 'crane' });
  b.foot = [X0, Z0, X0 + 2.5, Z0 + 2.5];
  const mi = 14, mk = 3;
  b.fill(mi, 0, mk, mi + 1, h, mk + 1, M.truss);
  for (let j = 2; j < h; j += 4) { b.set(mi + 2, j, mk, M.steel_dark); b.set(mi - 1, j, mk, M.steel_dark); b.set(mi, j, mk + 2, M.steel_dark); b.set(mi, j, mk - 1, M.steel_dark); }
  // 驾驶室
  b.fill(mi - 1, h + 1, mk, mi + 2, h + 3, mk + 1, M.glass_dark); b.set(mi + 2, h + 2, mk, M.lit_cool);
  // 塔帽
  b.fill(mi, h + 4, mk, mi + 1, h + 8, mk + 1, M.truss);
  // 起重臂
  const jb = h + 3;
  b.fill(mi + 2, jb, mk, nx - 2, jb + 1, mk + 1, M.truss);
  for (let i = mi + 4; i < nx - 2; i += 3) { b.set(i, jb + 2, mk, M.truss); b.set(i, jb + 2, mk + 1, M.truss); }
  // 平衡臂与配重
  b.fill(mi - 11, jb, mk, mi - 2, jb + 1, mk + 1, M.truss);
  b.fill(mi - 11, jb - 2, mk, mi - 7, jb - 1, mk + 1, M.slab);
  // 吊钩
  const hi = nx - 8;
  b.fill(hi, jb - 12, mk, hi, jb - 1, mk, M.hanger); b.fill(hi, jb - 14, mk, hi + 1, jb - 13, mk + 1, M.hanger);
  return b;
}
function genStatue(X0, Z0) {
  const b = newBody('自由女神像', X0, Z0, X0 + 7.5, Z0 + 7.5, 26, 'statue');
  const { a, c, d, e } = b, cx = (a + d) >> 1, cz = (c + e) >> 1;
  b.fill(a, 0, c, d, 5, e, M.stone); b.fill(a + 1, 6, c + 1, d - 1, 7, e - 1, M.marble);
  b.fill(cx - 1, 8, cz - 1, cx + 1, 15, cz + 1, M.copper);
  b.fill(cx - 2, 13, cz, cx + 2, 16, cz, M.copper);
  b.fill(cx - 1, 16, cz - 1, cx, 18, cz, M.copper);
  b.fill(cx + 2, 14, cz, cx + 2, 22, cz, M.copper); b.set(cx + 2, 23, cz, M.neon_yellow);
  for (let q = 0; q < 5; q++) { b.set(cx - 1 + (q % 2), 19 + (q >> 1), cz, M.copper); }
  return b;
}
function genCinema(X0, Z0, X1, Z1) {
  const st = Object.assign({}, STYLE.deco, { seed: 777, base: 8, bay: 5, pierW: 2, winRows: 2 });
  const b = newBody('大都会影院', X0, Z0, X1, Z1, 64, 'cinema');
  const { a, c, d, e } = b;
  const top = genTower(b, a, c, d, e, [{ h: 3, in: 0, band: 'bulb' }], st, { signs: true });
  // 雨棚 + 灯泡
  const cx = (a + d) >> 1;
  b.fill(a + 1, 6, e + 1, d - 1, 7, e + 2, M.marble);
  for (let i = a + 1; i <= d - 1; i++) { b.set(i, 5, e + 2, M.bulb); if (i & 1) b.set(i, 8, e + 1, M.bulb); }
  textH(b, 'CINEMA', cx - 11, 9, e, 'x', M.neon_pink, false);
  b.fill(d + 1, top - 1, c + 2, d + 1, top + 38, c + 2, M.steel_dark);
  textV(b, 'CINEMA', d + 1, top + 38, c + 3, 'z', M.neon_cyan, true);
  roofStuff(b, a, c, d, e, top, st, {});
  return b;
}
function genMotel(X0, Z0, X1, Z1) {
  const st = Object.assign({}, STYLE.brickWhite, { seed: 31337, bay: 4, pierW: 1 });
  const b = newBody('汽车旅馆', X0, Z0, X1, Z1, 24, 'motel');
  const top = genTower(b, b.a, b.c, b.d, b.e, [{ h: 2, in: 0 }], st, { awnings: false, signs: false });
  // 外廊
  for (let j of [st.base - 1, st.base + st.floorH - 1]) b.fill(b.a, j, b.e + 1, b.d, j, b.e + 2, M.concrete_warm);
  for (let i = b.a; i <= b.d; i += 6) b.fill(i, 0, b.e + 2, i, st.base - 2, b.e + 2, M.steel);
  const cx = (b.a + b.d) >> 1;
  b.fill(cx - 1, 0, b.e + 2, cx - 1, 16, b.e + 2, M.steel_dark);
  b.fill(cx - 10, 11, b.e + 2, cx + 10, 16, b.e + 2, M.board);
  textH(b, 'MOTEL', cx - 9, 11, b.e + 2, 'x', M.neon_pink, false);
  roofStuff(b, b.a, b.c, b.d, b.e, top, st, { ac: true });
  return b;
}
function genDiner(X0, Z0, X1, Z1) {
  const b = newBody('银河餐厅', X0, Z0, X1, Z1, 14, 'diner');
  const { a, c, d, e } = b;
  for (let j = 0; j < 5; j++) for (let k = c; k <= e; k++) for (let i = a; i <= d; i++) {
    if (!(i === a || i === d || k === c || k === e)) continue;
    b.set(i, j, k, j === 0 ? M.brick_red : (j >= 2 && j <= 3 && (i + k) % 4 !== 0 ? M.lit_warm : M.aluminum));
  }
  b.fill(a, 5, c, d, 5, e, M.aluminum); b.shell(a, 6, c, d, 6, e, M.neon_pink);
  textH(b, 'EAT', a + 2, 6, e + 1, 'x', M.neon_cyan, false);
  b.fill(a + 3, 5, c + 1, d - 3, 5, e - 1, M.roof_tar);
  return b;
}

// ---------- 城市总装 ----------
K.buildCity = function () {
  const out = [];
  const add = b => { out.push(b); return b; };
  const blk = (i, j) => K.plan.blocks[j * 4 + i];
  const four = (bi, floors, styles, o) => {
    const b = blk(bi.i, bi.j);
    for (let q = 0; q < 4; q++) {
      const X0 = b.x0 + 3 + (q & 1) * 29, Z0 = b.z0 + 3 + (q >> 1) * 29;
      add(genBrick(K.pick(['公寓楼', '砖楼', '老式公寓', '联排楼']), X0, Z0, X0 + 25, Z0 + 25, floors[q], styles[q % styles.length], Object.assign({ tank: q === 0, billboard: q === 3 }, o)));
    }
  };
  // (0,0) 西北：四栋砖楼
  four({ i: 0, j: 0 }, [5, 7, 6, 4], ['brickRed', 'brickTan', 'brickBrown', 'brickRed']);
  // (1,0)
  { const b = blk(1, 0);
    add(genGlass('北岸中心', b.x0 + 4, b.z0 + 4, b.x0 + 54, b.z0 + 34, 18, 'glassBlue', { tag: 'tower' }));
    add(genBrick('公寓楼', b.x0 + 4, b.z0 + 38, b.x0 + 28, b.z0 + 56, 6, 'brickTan', { tank: true }));
    add(genBrick('公寓楼', b.x0 + 32, b.z0 + 38, b.x0 + 56, b.z0 + 56, 5, 'brickWhite', {}));
  }
  // (2,0)
  four({ i: 2, j: 0 }, [6, 8, 5, 7], ['brickTan', 'brickWhite', 'brickRed', 'brickBrown'], { tank: true });
  // (3,0) 停车楼 + 商铺
  { const b = blk(3, 0);
    add(genParking('市政停车楼', b.x0 + 4, b.z0 + 4, b.x0 + 56, b.z0 + 30, 6));
    add(genShopRow('东街商铺', b.x0 + 4, b.z0 + 38, b.x0 + 56, b.z0 + 56, 2, ['BAR', 'PIZZA', 'MARKET', 'LOANS']));
  }
  // (0,1) 影院 + 公寓 + 商铺
  { const b = blk(0, 1);
    add(genCinema(b.x0 + 4, b.z0 + 4, b.x0 + 32, b.z0 + 34));
    add(genBrick('河景公寓', b.x0 + 36, b.z0 + 4, b.x0 + 56, b.z0 + 34, 8, 'brickRed', { tank: true }));
    add(genShopRow('西街商铺', b.x0 + 4, b.z0 + 38, b.x0 + 56, b.z0 + 56, 1, ['PAWN', 'TAXI', 'BANK', 'DINER']));
  }
  // (1,1) 酒店
  { const b = blk(1, 1); add(genHotel(b.x0 + 13, b.z0 + 11, b.x0 + 47, b.z0 + 45)); }
  // (2,1) 玻璃塔 + 银行
  { const b = blk(2, 1);
    add(genGlass('海湾大厦', b.x0 + 4, b.z0 + 4, b.x0 + 36, b.z0 + 38, 26, 'glassTeal', { tag: 'tower' }));
    add(genBrick('第一国家银行', b.x0 + 40, b.z0 + 4, b.x0 + 56, b.z0 + 34, 6, 'bank', { fireEscape: false, awnings: false }));
    add(genShopRow('中街商铺', b.x0 + 4, b.z0 + 42, b.x0 + 36, b.z0 + 56, 2, ['BANK', 'MARKET', 'BAR']));
  }
  // (3,1) 工地 + 塔吊
  { const b = blk(3, 1);
    add(genFrame('在建大楼', b.x0 + 5, b.z0 + 6, b.x0 + 35, b.z0 + 36, 8));
    add(genCrane(b.x0 + 44, b.z0 + 30, 46));
  }
  // (0,2)
  { const b = blk(0, 2);
    add(genBrick('南岸公寓', b.x0 + 4, b.z0 + 4, b.x0 + 28, b.z0 + 34, 9, 'brickBrown', { tank: true }));
    add(genBrick('公寓楼', b.x0 + 32, b.z0 + 4, b.x0 + 56, b.z0 + 34, 7, 'brickRed', {}));
    add(genShopRow('滨河商铺', b.x0 + 4, b.z0 + 40, b.x0 + 56, b.z0 + 56, 2, ['BAR', 'PIZZA', 'LOANS']));
  }
  // (1,2)
  { const b = blk(1, 2);
    add(genGlass('铜镜大厦', b.x0 + 4, b.z0 + 4, b.x0 + 38, b.z0 + 36, 15, 'glassBronze', { tag: 'tower' }));
    add(genBrick('公寓楼', b.x0 + 42, b.z0 + 4, b.x0 + 56, b.z0 + 36, 6, 'brickTan', { tank: true }));
    add(genBrick('联排楼', b.x0 + 4, b.z0 + 42, b.x0 + 56, b.z0 + 56, 5, 'brickWhite', { billboard: true }));
  }
  // (2,2)
  four({ i: 2, j: 2 }, [7, 6, 8, 5], ['brickRed', 'brickBrown', 'brickTan', 'brickRed'], { deepAwning: true });
  // (3,2) 加油站 + 汽车旅馆 + 餐厅
  { const b = blk(3, 2);
    add(genGas(b.x0 + 4, b.z0 + 22, b.x0 + 34, b.z0 + 56));
    add(genMotel(b.x0 + 4, b.z0 + 4, b.x0 + 56, b.z0 + 18));
    add(genDiner(b.x0 + 38, b.z0 + 26, b.x0 + 56, b.z0 + 44));
  }
  // 公园雕像
  add(genStatue(-214, 38));
  // 南岸：仓库、民宅、水塔
  add(genWarehouse('码头仓库', -246, 232, -196, 266, 'brickBrown'));
  add(genWarehouse('铁路仓库', -100, 234, -40, 268, 'brickTan'));
  add(genWarehouse('东岸仓库', 34, 232, 68, 270, 'brickRed'));
  add(genWaterTower(-128, 246));
  const hn = ['民宅', '民宅', '民宅', '民宅', '民宅', '民宅'];
  for (let q = 0; q < 6; q++) add(genHouse(hn[q], -186 + q * 15, 232 + (q & 1) * 3, 8 + (q % 3), 6 + (q % 2), { wall: ['brick_white', 'wood', 'brick_tan'][q % 3], fence: true }));
  for (let q = 0; q < 3; q++) add(genHouse('民宅', 4 + q * 16, 250, 8 + (q % 2), 6, { wall: ['wood', 'brick_white', 'brick_tan'][q], fence: q === 1 }));
  add(genShopRow('南岸商铺', 4, 228, 30, 244, 1, ['BAR', 'MARKET']));
  for (const b of out) K.world.add(b);
  return out;
};
