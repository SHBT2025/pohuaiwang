// ============================================================
// 地标：悬索桥（受拉构件：主缆 / 吊杆 / 桥面）与混凝土重力坝
// ============================================================
K.bridgeY = function (z) {
  if (z < 40 || z > 225) return -1e9;
  if (z < 93) return 16.25 * (z - 40) / 53;
  if (z > 177) return 16.25 * (225 - z) / 48;
  return 16.25;
};

K.buildBridge = function () {
  const BX = MAP.BRX, oy = -10, oz = 40 - 2 * VS, ox = BX - 9 * VS;
  const nx = 18, nz = 152, ny = 80;
  const b = new K.Body({ name: '金门大桥', type: 'bridge', ox, oy, oz, nx, ny, nz, tag: 'bridge' });
  b.ground = new Uint8Array(ny); b.ground[8] = 1;
  b.major = true;
  const I0 = 2, I1 = 15, topJ = y => Math.ceil((y - oy) / VS) - 1;
  const zOf = k => oz + (k + 0.5) * VS, yOf = z => (z < 93 ? 16.25 * (z - 40) / 53 : z > 177 ? 16.25 * (225 - z) / 48 : 16.25);
  const kFlat0 = Math.ceil((93 - oz) / VS), kFlat1 = Math.floor((177 - oz) / VS);
  const kEnd = Math.floor((225 - oz) / VS);
  // 引桥（实心路堤）与主桥面
  for (let k = 2; k <= kEnd; k++) {
    const jt = topJ(yOf(zOf(k)));
    for (let i = I0; i <= I1; i++) {
      const edge = i === I0 || i === I1, jb = edge ? 8 : Math.max(8, jt - 1);
      for (let j = jb; j <= jt; j++) b.set(i, j, k, j === jt ? M.asphalt : j === jt - 1 ? M.slab : M.concrete_warm);
      if (jt >= 8) { b.set(i, jt, k, i === 8 ? M.paint_yellow : (k % 6 < 3 && (i === 5 || i === 12)) ? M.paint_white : M.asphalt); }
      if (jt >= 8 && (i === I0 || i === I1)) b.set(i, jt + 1, k, M.steel_dark);
    }
  }
  // 桥面结构层（可受拉）
  for (let k = kFlat0; k <= kFlat1; k++) for (let i = I0; i <= I1; i++) b.set(i, 19, k, M.deck);
  // 桥塔
  const towers = [Math.floor((112 - oz) / VS), Math.floor((160 - oz) / VS)];
  const orange = M.steel_orange;
  for (const kt of towers) {
    for (const [a, d] of [[I0, I0 + 2], [I1 - 2, I1]]) {
      b.fill(a, 0, kt, d, 61, kt + 2, orange);
      for (let j = 6; j < 60; j += 8) b.fill(a, j, kt, d, j, kt + 2, M.steel_dark);
    }
    b.fill(I0 + 3, 60, kt, I1 - 3, 61, kt + 2, orange);
    b.fill(I0 + 3, 40, kt, I1 - 3, 41, kt + 2, orange);
    b.fill(I0 + 3, 17, kt, I1 - 3, 18, kt + 2, orange);
    // 塔间 X 形斜撑（阶梯状，保证 6 邻接）
    for (const [ja, jb] of [[22, 39], [42, 59]]) {
      const n = I1 - 3 - (I0 + 3);
      for (let q = 0; q <= n; q++) {
        const i = I0 + 3 + q, s = q / n;
        b.fill(i, Math.round(ja + s * (jb - ja - 2)), kt, i, Math.round(ja + s * (jb - ja - 2)) + 2, kt + 2, orange);
        b.fill(i, Math.round(jb - 2 - s * (jb - ja - 2)), kt, i, Math.round(jb - s * (jb - ja - 2)), kt + 2, orange);
      }
    }
    b.fill(I0 + 3, 62, kt, I1 - 3, 62, kt + 2, M.bulb);
  }
  // 主缆
  const cabJ = k => {
    const kA = towers[0], kB = towers[1];
    if (k <= kA) return k < kFlat0 ? 21 : 21 + (k - kFlat0) / (kA - kFlat0) * 40;
    if (k <= kB) { const t = (k - kA) / (kB - kA); return 61 - 31 * 4 * t * (1 - t); }
    return 61 - (k - kB) / (kFlat1 - kB) * 40;
  };
  for (const i of [I0 + 1, I1 - 1]) {
    for (let k = kFlat0; k < kFlat1; k++) {
      const a = Math.round(cabJ(k)), c = Math.round(cabJ(k + 1));
      b.fill(i, Math.min(a, c), k, i, Math.max(a, c), k, M.cable);
    }
    for (let k = kFlat0 + 4; k < kFlat1; k += 4) {
      const jc = Math.round(cabJ(k));
      if (jc > 23) b.fill(i, 21, k, i, jc - 1, k, M.hanger);
    }
  }
  // 桥灯
  for (let k = 6; k <= kEnd; k += 11) {
    const jt = topJ(yOf(zOf(k)));
    if (jt < 8) continue;
    for (const i of [I0, I1]) { b.fill(i, jt + 2, k, i, jt + 5, k, M.steel_dark); b.set(i, jt + 6, k, M.bulb); }
  }
  b.foot = [BX - 9, 40, BX + 9, 225];
  K.world.add(b);
  return b;
};

K.buildDam = function () {
  const X0 = MAP.DAMX, Z0 = 62, Z1 = 208, oy = -10;
  const nx = Math.ceil(16 / VS) + 4, nz = Math.ceil((Z1 - Z0) / VS) + 4, ny = Math.ceil(48 / VS) + 14;
  const b = new K.Body({ name: '泰坦大坝', type: 'dam', ox: X0 - 2 * VS, oy, oz: Z0 - 2 * VS, nx, ny, nz, tag: 'dam' });
  b.major = true;
  const iUp = nx - 3, H = 38, kA = 2, kB = nz - 3;
  const thick = j => Math.round(K.lerp(8, 3.2, j / H));
  const iDown = j => iUp - thick(j);
  for (let j = 0; j <= H; j++) {
    const id = iDown(j);
    for (let k = kA; k <= kB; k++) {
      const joint = k % 12 === 0, lift = j % 5 === 4;
      for (let i = id; i <= iUp; i++) {
        let m = M.concrete;
        const h = K.hash3(i * 3 + 1, j * 7, k * 11);
        if (j < H) {
          if (lift) m = M.concrete_dark;
          else if (i === id && (joint || h < 0.05)) m = M.concrete_dark;
          else if (i === id && h > 0.955) m = M.concrete_warm;
          else if (i > id && i < iUp) m = M.concrete_dark;
        } else m = (i === id + 1 || i === id + 2) ? M.asphalt : M.concrete;
        b.set(i, j, k, m);
      }
      if (j === H) { b.set(id, H + 1, k, M.steel_dark); b.set(iUp, H + 1, k, M.steel_dark); if (k % 5 < 2) b.set(id + 1, H, k, M.paint_yellow); }
    }
  }
  // 溢洪道闸门
  const kc = (kA + kB) >> 1;
  for (const dk of [-16, 0, 16]) for (let j = H - 7; j <= H - 1; j++) for (let k = kc + dk - 3; k <= kc + dk + 3; k++) {
    const id = iDown(j);
    b.set(id, j, k, 0); b.set(id + 1, j, k, 0);
    b.set(iUp, j, k, M.steel_dark);
    if (j === H - 7) for (let i = id; i <= iUp; i++) b.set(i, j, k, M.steel);
  }
  // 坝顶路灯
  for (let k = kA + 4; k <= kB - 4; k += 10) for (const i of [iDown(H), iUp]) { b.fill(i, H + 2, k, i, H + 5, k, M.steel_dark); b.set(i, H + 6, k, M.bulb); }
  // 上游进水塔
  for (const k0 of [kA + 14, kB - 18]) {
    b.fill(iUp + 1, H - 14, k0, iUp + 3, H + 9, k0 + 3, M.concrete_warm);
    for (let j = H - 2; j <= H + 7; j += 3) { b.set(iUp + 4, j, k0 + 1, M.lit_warm); b.set(iUp + 4, j, k0 + 2, M.lit_warm); }
    b.fill(iUp, H + 10, k0, iUp + 4, H + 10, k0 + 3, M.roof_tar); b.set(iUp + 2, H + 11, k0 + 1, M.neon_red);
  }
  // 坝面大字
  const txt = 'TITAN DAM', kStart = kc - 31, jTop = 30;
  let n = 0;
  for (const ch of txt) {
    const g = FONT[ch];
    if (g) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '#') {
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const j = jTop - r * 2 - dy; b.set(iDown(j) - 1, j, kStart + n * 7 + c * 2 + dx, M.paint_white);
      }
    }
    n++;
  }
  // 压力钢管与坝脚厂房
  for (const kp of [kA + 22, kB - 22]) {
    for (let j = 5; j <= 24; j++) b.fill(iDown(j) - 1, j, kp, iDown(j) - 1, j, kp + 1, M.steel);
    const i0 = iDown(4) - 7;
    b.fill(i0, 0, kp - 3, iDown(4) - 2, 6, kp + 4, M.concrete_warm);
    for (let i = i0; i <= iDown(4) - 2; i += 2) { b.set(i, 3, kp - 4, M.lit_warm); b.set(i, 4, kp - 4, M.lit_warm); b.set(i, 3, kp + 5, M.lit_warm); b.set(i, 4, kp + 5, M.lit_warm); }
    b.fill(i0, 7, kp - 3, iDown(4) - 2, 7, kp + 4, M.roof_tar);
  }
  b.foot = [X0, Z0, X0 + 16, Z1];
  b.env = { iUp, H, iDown, kA, kB };
  K.world.add(b);
  K.dam = b;
  return b;
};

// 大坝溃决检测：找到坝体缺口位置
K.damBreach = function () {
  const b = K.dam; if (!b || !b.count) return null;
  const e = b.env; let sx = 0, sz = 0, n = 0;
  for (let j = 3; j < e.H - 8; j++) {
    const id = e.iDown(j);
    for (let k = e.kA + 12; k < e.kB - 12; k += 2) {
      if (!b.mat[(j * b.nz + k) * b.nx + id]) { sx += b.ox + (id + 0.5) * VS; sz += b.oz + (k + 0.5) * VS; n++; }
    }
  }
  return n ? { x: sx / n, z: sz / n, n } : null;
};
