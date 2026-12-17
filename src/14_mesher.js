// ============================================================
// 体素网格化：只生成露在外面的面，带逐顶点环境光遮蔽、贴图坐标、断口材质
// ============================================================
const SS = 32;
const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
const FACE_C = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
];
const FACE_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_B = [115, 158, 209, 255];

class MB {
  constructor(cap) { this.cap = cap || 2048; this.nv = 0; this.ni = 0; this.alloc(); }
  alloc() {
    const c = this.cap;
    this.pos = new Float32Array(c * 3); this.nor = new Int8Array(c * 3); this.uv = new Float32Array(c * 2);
    this.info = new Uint8Array(c * 4); this.tint = new Uint8Array(c * 3); this.idx = new Uint32Array(c * 1.5);
  }
  reset() { this.nv = 0; this.ni = 0; }
  need(v) {
    if (this.nv + v <= this.cap) return;
    const old = { pos: this.pos, nor: this.nor, uv: this.uv, info: this.info, tint: this.tint, idx: this.idx };
    this.cap = Math.ceil(this.cap * 1.6);
    this.alloc();
    this.pos.set(old.pos); this.nor.set(old.nor); this.uv.set(old.uv); this.info.set(old.info); this.tint.set(old.tint); this.idx.set(old.idx);
  }
  // 输出一个面。corners：4 个角的位置；uvs：4 个角的贴图坐标；ao：4 个角的遮蔽等级 0..3
  quad(px, py, pz, nx, ny, nz, uvs, layer, broken, interior, tr, tg, tb, ao) {
    this.need(4);
    const v = this.nv, P = this.pos, N = this.nor, U = this.uv, I = this.info, T = this.tint, X = this.idx;
    for (let q = 0; q < 4; q++) {
      const o3 = (v + q) * 3, o2 = (v + q) * 2, o4 = (v + q) * 4;
      P[o3] = px[q]; P[o3 + 1] = py[q]; P[o3 + 2] = pz[q];
      N[o3] = nx * 127; N[o3 + 1] = ny * 127; N[o3 + 2] = nz * 127;
      U[o2] = uvs[q * 2]; U[o2 + 1] = uvs[q * 2 + 1];
      I[o4] = layer; I[o4 + 1] = AO_B[ao[q]]; I[o4 + 2] = broken ? 255 : 0; I[o4 + 3] = interior;
      T[o3] = tr; T[o3 + 1] = tg; T[o3 + 2] = tb;
    }
    const n = this.ni;
    if (ao[0] + ao[2] > ao[1] + ao[3]) { X[n] = v + 1; X[n + 1] = v + 2; X[n + 2] = v + 3; X[n + 3] = v + 1; X[n + 4] = v + 3; X[n + 5] = v; }
    else { X[n] = v; X[n + 1] = v + 1; X[n + 2] = v + 2; X[n + 3] = v; X[n + 4] = v + 2; X[n + 5] = v + 3; }
    this.nv += 4; this.ni += 6;
  }
  // 写入 / 更新几何体
  apply(holder, cx, cy, cz, rad) {
    let geo = holder.geo;
    if (!geo || holder.capUsed !== this.cap) {
      if (geo) geo.dispose();
      geo = holder.geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3, true));
      geo.setAttribute('aUv', new THREE.BufferAttribute(this.uv, 2));
      geo.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 4, false));
      geo.setAttribute('aTint', new THREE.BufferAttribute(this.tint, 3, true));
      geo.setIndex(new THREE.BufferAttribute(this.idx, 1));
      holder.capUsed = this.cap;
      if (holder.mesh) holder.mesh.geometry = geo;
    }
    const a = geo.attributes;
    for (const k in a) { const at = a[k]; at.clearUpdateRanges(); at.addUpdateRange(0, (k === 'position' || k === 'normal' || k === 'aTint' ? this.nv * 3 : k === 'aUv' ? this.nv * 2 : k === 'aInfo' ? this.nv * 4 : this.ni)); at.needsUpdate = true; }
    geo.setDrawRange(0, this.ni);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
  }
}
const _px = new Float32Array(4), _py = new Float32Array(4), _pz = new Float32Array(4), _uv = new Float32Array(8), _ao = [0, 0, 0, 0];

// 发出体素 (i,j,k) 的第 f 个面。solid(x,y,z) 判定邻居是否实心；pos(i,j,k,c) 给出角点坐标
function emitFace(mb, f, i, j, k, D, broken, solid, lx, ly, lz, s) {
  const C = FACE_C[f], N = FACE_N[f];
  const world = D.mode === 'w';
  for (let q = 0; q < 4; q++) {
    const c = C[q], cx = c[0], cy = c[1], cz = c[2];
    _px[q] = lx + cx * s; _py[q] = ly + cy * s; _pz[q] = lz + cz * s;
    let u, v;
    if (world) {
      if (f === 0) { u = -(k + cz); v = j + cy; } else if (f === 1) { u = k + cz; v = j + cy; }
      else if (f === 2) { u = i + cx; v = j + cy; } else if (f === 3) { u = -(i + cx); v = j + cy; }
      else if (f === 4) { u = i + cx; v = -(k + cz); } else { u = i + cx; v = k + cz; }
      if (broken) { u += K.hash3(i, j, k) * 5; v += K.hash3(k, i, j) * 5; }
    } else { u = FACE_UV[q][0]; v = FACE_UV[q][1]; }
    _uv[q * 2] = u; _uv[q * 2 + 1] = v;
    // 逐顶点遮蔽：看面外侧相邻的三个体素
    const bi = i + N[0], bj = j + N[1], bk = k + N[2];
    let s1, s2, s3;
    if (f < 2) { const dy = cy ? 1 : -1, dz = cz ? 1 : -1; s1 = solid(bi, bj + dy, bk) ? 1 : 0; s2 = solid(bi, bj, bk + dz) ? 1 : 0; s3 = solid(bi, bj + dy, bk + dz) ? 1 : 0; }
    else if (f < 4) { const dx = cx ? 1 : -1, dy = cy ? 1 : -1; s1 = solid(bi + dx, bj, bk) ? 1 : 0; s2 = solid(bi, bj + dy, bk) ? 1 : 0; s3 = solid(bi + dx, bj + dy, bk) ? 1 : 0; }
    else { const dx = cx ? 1 : -1, dz = cz ? 1 : -1; s1 = solid(bi + dx, bj, bk) ? 1 : 0; s2 = solid(bi, bj, bk + dz) ? 1 : 0; s3 = solid(bi + dx, bj, bk + dz) ? 1 : 0; }
    _ao[q] = s1 && s2 ? 0 : 3 - (s1 + s2 + s3);
  }
  const dk = broken ? 0.8 : 1;
  mb.quad(_px, _py, _pz, N[0], N[1], N[2], _uv, broken ? D.LB : D.L, broken, broken ? 0 : D.interior, D.r * dk, D.g * dk, D.b * dk, _ao);
}

// 建筑：按 32³ 的分区网格化，只有被改动的分区才重建
function meshSection(b, sec) {
  const nx = b.nx, ny = b.ny, nz = b.nz, mat = b.mat, orig = b.orig, ox = b.ox, oy = b.oy, oz = b.oz, md = K.MD;
  const i0 = sec.i0, j0 = sec.j0, k0 = sec.k0, i1 = Math.min(nx, i0 + SS), j1 = Math.min(ny, j0 + SS), k1 = Math.min(nz, k0 + SS);
  const mb = sec.mb; mb.reset();
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && mat[(y * nz + z) * nx + x] !== 0;
  let any = false;
  for (let j = j0; j < j1; j++) for (let k = k0; k < k1; k++) {
    let id = (j * nz + k) * nx + i0;
    for (let i = i0; i < i1; i++, id++) {
      const m = mat[id]; if (!m) continue;
      any = true;
      const D = md[m], x = ox + i * VS, y = oy + j * VS, z = oz + k * VS;
      for (let f = 0; f < 6; f++) {
        const N = FACE_N[f], ni = i + N[0], nj = j + N[1], nk = k + N[2];
        let nid = -1;
        if (ni >= 0 && nj >= 0 && nk >= 0 && ni < nx && nj < ny && nk < nz) { nid = (nj * nz + nk) * nx + ni; if (mat[nid]) continue; }
        emitFace(mb, f, i, j, k, D, nid >= 0 && orig[nid] !== 0, solid, x, y, z, VS);
      }
    }
  }
  if (!sec.mesh) {
    if (!any) return;
    sec.mesh = new THREE.Mesh(new THREE.BufferGeometry(), K.VOXMAT);
    sec.mesh.castShadow = true; sec.mesh.receiveShadow = true; sec.mesh.matrixAutoUpdate = false;
    K.scene.add(sec.mesh);
  }
  const cx = ox + (i0 + i1) * 0.5 * VS, cy = oy + (j0 + j1) * 0.5 * VS, cz = oz + (k0 + k1) * 0.5 * VS;
  mb.apply(sec, cx, cy, cz, 0.5 * Math.hypot((i1 - i0) * VS, (j1 - j0) * VS, (k1 - k0) * VS) + 1);
  sec.mesh.visible = any;
}

// 刚体碎块：局部占据栅格 + 同样的面生成
function meshChunk(ch) {
  const n = ch.n; if (!n) return;
  const b = ch.body, nx = b.nx, nz = b.nz, md = K.MD;
  let mi = 1e9, mj = 1e9, mk = 1e9, xi = -1e9, xj = -1e9, xk = -1e9;
  for (let q = 0; q < n; q++) { const i = ch.ci[q], j = ch.cj[q], k = ch.ck[q]; if (i < mi) mi = i; if (i > xi) xi = i; if (j < mj) mj = j; if (j > xj) xj = j; if (k < mk) mk = k; if (k > xk) xk = k; }
  const gx = xi - mi + 3, gy = xj - mj + 3, gz = xk - mk + 3;
  const occ = new Uint8Array(gx * gy * gz);
  const O = (i, j, k) => ((j - mj + 1) * gz + (k - mk + 1)) * gx + (i - mi + 1);
  for (let q = 0; q < n; q++) occ[O(ch.ci[q], ch.cj[q], ch.ck[q])] = 1;
  const solid = (i, j, k) => i >= mi - 1 && j >= mj - 1 && k >= mk - 1 && i <= xi + 1 && j <= xj + 1 && k <= xk + 1 && occ[O(i, j, k)] === 1;
  const mb = ch.mb; mb.reset();
  for (let q = 0; q < n; q++) {
    const i = ch.ci[q], j = ch.cj[q], k = ch.ck[q], D = md[ch.mm[q]], lx = ch.lx[q], ly = ch.ly[q], lz = ch.lz[q];
    for (let f = 0; f < 6; f++) {
      const N = FACE_N[f], ni = i + N[0], nj = j + N[1], nk = k + N[2];
      if (solid(ni, nj, nk)) continue;
      const inB = ni >= 0 && nj >= 0 && nk >= 0 && ni < nx && nj < b.ny && nk < nz;
      emitFace(mb, f, i, j, k, D, inB && b.orig[(nj * nz + nk) * nx + ni] !== 0, solid, lx, ly, lz, VS);
    }
  }
  mb.apply(ch, 0, 0, 0, ch.radius + 2);
}

// 不规则碎片几何体（碎石块 / 碎板）
function shardGeo(type) {
  let g;
  if (type === 0) g = new THREE.BoxGeometry(1, 1, 1);
  else if (type === 1) g = new THREE.BoxGeometry(1.1, 0.55, 1.35);
  else if (type === 2) g = new THREE.OctahedronGeometry(0.72, 0);
  else g = new THREE.DodecahedronGeometry(0.66, 0);
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, amt = type < 2 ? 0.24 : 0.16;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 50), ky = Math.round(y * 50), kz = Math.round(z * 50);
    p.setXYZ(i, x + (K.hash3(kx, ky, kz + type * 9) - 0.5) * 2 * amt, y + (K.hash3(ky, kz, kx + 7 + type) - 0.5) * 2 * amt, z + (K.hash3(kz, kx, ky + 13 + type) - 0.5) * 2 * amt);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    const ax = Math.abs(nrm.getX(t)), ay = Math.abs(nrm.getY(t)), az = Math.abs(nrm.getZ(t));
    for (let q = 0; q < 3; q++) {
      const x = p.getX(t + q), y = p.getY(t + q), z = p.getZ(t + q), o = (t + q) * 2;
      if (ax >= ay && ax >= az) { uv[o] = z * 0.8 + 0.5; uv[o + 1] = y * 0.8 + 0.5; }
      else if (ay >= az) { uv[o] = x * 0.8 + 0.5; uv[o + 1] = z * 0.8 + 0.5; }
      else { uv[o] = x * 0.8 + 0.5; uv[o + 1] = y * 0.8 + 0.5; }
    }
  }
  g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  return g;
}
