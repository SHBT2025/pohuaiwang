// ============================================================
// 体素世界：建筑网格、材质/血量、爆炸伤害、结构支撑传播
// 核心思路（与原版一致）：不预制动画，而是实时计算"哪些体素失去支撑"
// ============================================================
const VS = K.VS;

class Body {
  constructor(o) {
    this.name = o.name || 'body';
    this.type = o.type || 'building';       // building / bridge / dam / special
    this.ox = o.ox; this.oy = o.oy; this.oz = o.oz;
    this.nx = o.nx; this.ny = o.ny; this.nz = o.nz;
    this.n = this.nx * this.ny * this.nz;
    this.mx = this.ox + this.nx * VS; this.my = this.oy + this.ny * VS; this.mz = this.oz + this.nz * VS;
    this.mat = new Uint8Array(this.n);
    this.hp = new Uint8Array(this.n);
    this.count = 0;
    this.dirty = false; this.queued = false;
    this.hasTension = false;
    this.integrity = 1;
    this.tag = o.tag || '';
    this.foot = o.foot || null;             // 占地矩形 [x0,z0,x1,z1]，小地图用
    this.secs = null; this.sx = 0; this.sy = 0; this.sz = 0;
  }
  idx(i, j, k) { return (j * this.nz + k) * this.nx + i; }
  inside(i, j, k) { return i >= 0 && j >= 0 && k >= 0 && i < this.nx && j < this.ny && k < this.nz; }
  get(i, j, k) { return this.inside(i, j, k) ? this.mat[(j * this.nz + k) * this.nx + i] : 0; }
  set(i, j, k, m) {
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return;
    const id = (j * this.nz + k) * this.nx + i;
    if (this.mat[id]) this.count--;
    this.mat[id] = m;
    if (m) {
      this.hp[id] = K.MAT_HP[m]; this.count++;
      if (K.MAT_TENSION[m]) this.hasTension = true;
    }
  }
  // 含端点的实心盒
  fill(i0, j0, k0, i1, j1, k1, m) {
    const a0 = Math.max(0, Math.min(i0, i1)), a1 = Math.min(this.nx - 1, Math.max(i0, i1));
    const b0 = Math.max(0, Math.min(j0, j1)), b1 = Math.min(this.ny - 1, Math.max(j0, j1));
    const c0 = Math.max(0, Math.min(k0, k1)), c1 = Math.min(this.nz - 1, Math.max(k0, k1));
    for (let j = b0; j <= b1; j++) for (let k = c0; k <= c1; k++) for (let i = a0; i <= a1; i++) this.set(i, j, k, m);
  }
  // 空心盒（墙厚 t）
  shell(i0, j0, k0, i1, j1, k1, m, t) {
    t = t || 1;
    for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (i - i0 < t || i1 - i < t || k - k0 < t || k1 - k < t || j - j0 < t || j1 - j < t) this.set(i, j, k, m);
    }
  }
  finalize() {
    this.orig = this.mat.slice();
    this.initCount = this.count;
    // 每层初始的"立柱支撑"数量：用于判断某层是否因失去过多支撑而被压垮
    const layer = this.nx * this.nz, g = this.ground;
    this.sup0 = new Uint16Array(this.ny);
    const col = new Uint8Array(layer);
    for (let j = 0; j < this.ny; j++) {
      const base = j * layer; let n = 0;
      for (let c = 0; c < layer; c++) {
        const m = this.mat[base + c];
        col[c] = m && (j === 0 || (g && g[j]) || col[c]) ? 1 : 0;
        if (m && K.MAT_STRUCT[m]) n++;              // 压垮判定只数承重材料（玻璃、亮窗不算）
      }
      this.sup0[j] = n;
    }
    makeVoxMaterial();
    this.sx = Math.ceil(this.nx / SS); this.sy = Math.ceil(this.ny / SS); this.sz = Math.ceil(this.nz / SS);
    this.secs = new Array(this.sx * this.sy * this.sz);
    for (let a = 0; a < this.sy; a++) for (let c = 0; c < this.sz; c++) for (let d = 0; d < this.sx; d++)
      this.secs[(a * this.sz + c) * this.sx + d] = { i0: d * SS, j0: a * SS, k0: c * SS, mb: new MB(2048), mesh: null, geo: null, dirty: true, capUsed: 0 };
    this.rebuildMesh();
  }
  markSec(a, b, c) {
    if (a < 0 || b < 0 || c < 0 || a >= this.sx || b >= this.sy || c >= this.sz) return;
    this.secs[(b * this.sz + c) * this.sx + a].dirty = true;
  }
  // 体素变动：标记它所在及相邻的分区需要重建网格
  touch(i, j, k) {
    this.dirty = true;
    if (!this.secs) return;
    const a = Math.floor(i / SS), b = Math.floor(j / SS), c = Math.floor(k / SS);
    const lx = i % SS, ly = j % SS, lz = k % SS;
    const a0 = lx === 0 ? a - 1 : a, a1 = lx === SS - 1 ? a + 1 : a;
    const b0 = ly === 0 ? b - 1 : b, b1 = ly === SS - 1 ? b + 1 : b;
    const c0 = lz === 0 ? c - 1 : c, c1 = lz === SS - 1 ? c + 1 : c;
    for (let y = b0; y <= b1; y++) for (let z = c0; z <= c1; z++) for (let x = a0; x <= a1; x++) this.markSec(x, y, z);
  }
  remove(id) {
    if (!this.mat[id]) return;
    this.mat[id] = 0; this.count--;
    const layer = this.nx * this.nz, j = (id / layer) | 0, r = id - j * layer, k = (r / this.nx) | 0;
    this.touch(r - k * this.nx, j, k);
  }
  rebuildMesh() {
    this.dirty = false;
    const S = this.secs;
    for (let q = 0; q < S.length; q++) { const s = S[q]; if (s.dirty) { s.dirty = false; meshSection(this, s); } }
  }
}
K.Body = Body;

// ---------- 体素世界管理器 ----------
const W = (K.world = {
  bodies: [], queue: [], grid: null, gs: 48, gn: 25, go: -600,
  sup: null, col: null, mark: null, vis: null, stack: null, tmpL: null,
  hitBody: null, hitIdx: -1,
  blast: { value: 0, count: 0 },
  initCount: 0, destroyed: 0,

  add(body) {
    this.bodies.push(body);
    body.finalize();
    this.initCount += body.initCount;
    return body;
  },
  // 所有建筑加完后调用：建空间索引与草稿缓冲
  build() {
    let maxN = 0;
    for (const b of this.bodies) maxN = Math.max(maxN, b.n);
    this.sup = new Uint8Array(maxN); this.col = new Uint8Array(maxN); this.mark = new Uint8Array(maxN);
    this.vis = new Uint8Array(maxN); this.stack = new Int32Array(maxN);
    this.tmpL = new Uint8Array(4096); this.cntL = new Uint32Array(512);
    const gn = this.gn, gs = this.gs, lists = new Array(gn * gn).fill(null);
    for (const b of this.bodies) {
      const c0 = Math.max(0, Math.floor((b.ox - this.go) / gs)), c1 = Math.min(gn - 1, Math.floor((b.mx - this.go) / gs));
      const d0 = Math.max(0, Math.floor((b.oz - this.go) / gs)), d1 = Math.min(gn - 1, Math.floor((b.mz - this.go) / gs));
      for (let d = d0; d <= d1; d++) for (let c = c0; c <= c1; c++) (lists[d * gn + c] = lists[d * gn + c] || []).push(b);
    }
    this.grid = lists;
  },
  // 该点是否有实体体素；命中时 hitBody / hitIdx 可取
  bodyAt(x, y, z) {
    const g = this.grid; if (!g) return null;
    const cx = Math.floor((x - this.go) / this.gs), cz = Math.floor((z - this.go) / this.gs);
    if (cx < 0 || cz < 0 || cx >= this.gn || cz >= this.gn) return null;
    const list = g[cz * this.gn + cx]; if (!list) return null;
    for (let q = 0; q < list.length; q++) {
      const b = list[q];
      if (x < b.ox || x >= b.mx || y < b.oy || y >= b.my || z < b.oz || z >= b.mz || !b.count) continue;
      const i = ((x - b.ox) / VS) | 0, j = ((y - b.oy) / VS) | 0, k = ((z - b.oz) / VS) | 0;
      const id = (j * b.nz + k) * b.nx + i;
      if (b.mat[id]) { this.hitBody = b; this.hitIdx = id; return b; }
    }
    return null;
  },
  queueAnalyze(b) {
    b.dirty = true; b.integrity = b.count / b.initCount;
    if (!b.queued) { b.queued = true; this.queue.push(b); }
  },

  // 球形伤害：power 为中心处伤害，ix/iy/iz 为碎片飞散方向，speed 为飞散速度
  hitSphere(cx, cy, cz, r, power, ix, iy, iz, speed, cap) {
    let destroyed = 0; const r2 = r * r, bodies = this.bodies;
    let budget = cap === undefined ? 110 : cap;
    for (let bi = 0; bi < bodies.length; bi++) {
      const b = bodies[bi]; if (!b.count) continue;
      if (cx + r < b.ox || cx - r > b.mx || cy + r < b.oy || cy - r > b.my || cz + r < b.oz || cz - r > b.mz) continue;
      const nx = b.nx, ny = b.ny, nz = b.nz, mat = b.mat, hp = b.hp;
      const i0 = Math.max(0, Math.floor((cx - r - b.ox) / VS)), i1 = Math.min(nx - 1, Math.floor((cx + r - b.ox) / VS));
      const j0 = Math.max(0, Math.floor((cy - r - b.oy) / VS)), j1 = Math.min(ny - 1, Math.floor((cy + r - b.oy) / VS));
      const k0 = Math.max(0, Math.floor((cz - r - b.oz) / VS)), k1 = Math.min(nz - 1, Math.floor((cz + r - b.oz) / VS));
      let touched = false;
      for (let j = j0; j <= j1; j++) {
        const dy = b.oy + (j + 0.5) * VS - cy, dy2 = dy * dy;
        for (let k = k0; k <= k1; k++) {
          const dz = b.oz + (k + 0.5) * VS - cz, dz2 = dz * dz;
          let id = (j * nz + k) * nx + i0;
          for (let i = i0; i <= i1; i++, id++) {
            const m = mat[id]; if (!m) continue;
            const dx = b.ox + (i + 0.5) * VS - cx, d2 = dx * dx + dy2 + dz2;
            if (d2 >= r2) continue;
            const f = 1 - Math.sqrt(d2) / r, dmg = power * (0.3 + 0.7 * f);
            if (dmg >= hp[id]) {
              mat[id] = 0; b.count--; destroyed++; touched = true; b.touch(i, j, k);
              this.blast.value += K.MAT_VAL[m]; this.blast.count++;
              const x = b.ox + (i + 0.5) * VS, y = b.oy + (j + 0.5) * VS, z = b.oz + (k + 0.5) * VS;
              let ux = dx, uy = dy, uz = dz; const dl = Math.sqrt(d2) || 1; ux /= dl; uy /= dl; uz /= dl;
              if (budget > 0 && K.R() < 0.5) {
                budget--;
                const sp = speed * (0.45 + K.R() * 0.9);
                K.debris.spawn(x, y, z,
                  (ix * 0.85 + ux * 0.65) * sp + (K.R() - 0.5) * 6,
                  (iy * 0.85 + uy * 0.65) * sp + 3 + K.R() * 7,
                  (iz * 0.85 + uz * 0.65) * sp + (K.R() - 0.5) * 6, m, i, j, k, 0.55 + K.R() * 0.4);
              } else if (K.R() < 0.07) {
                K.fx.dust(x, y, z, m, 1.6, 0.6);
              }
            } else { hp[id] -= dmg; }
          }
        }
      }
      if (touched) this.queueAnalyze(b);
    }
    if (destroyed && K.game) K.game.onDestroy(this.blast.value, this.blast.count, cx, cy, cz);
    this.blast.value = 0; this.blast.count = 0;
    return destroyed;
  },

  // 单个体素受击（落石砸击等）
  damageCell(b, id, dmg) {
    const m = b.mat[id]; if (!m) return;
    if (dmg >= b.hp[id]) {
      const layer = b.nx * b.nz, j = (id / layer) | 0, r = id - j * layer, k = (r / b.nx) | 0, i = r - k * b.nx;
      this.blast.value += K.MAT_VAL[m]; this.blast.count++;
      b.remove(id);
      if (K.R() < 0.5) K.debris.spawn(b.ox + (i + 0.5) * VS, b.oy + (j + 0.5) * VS, b.oz + (k + 0.5) * VS, (K.R() - 0.5) * 8, K.R() * 5, (K.R() - 0.5) * 8, m, i, j, k, 0.5 + K.R() * 0.4);
      if (K.game) K.game.onDestroy(this.blast.value, this.blast.count, 0, 0, 0);
      this.blast.value = 0; this.blast.count = 0;
      this.queueAnalyze(b);
    } else b.hp[id] -= dmg;
  },

  // ---------- 结构分析 ----------
  // 一层内做水平悬挑传播：每轮只传一格，保证各向同性
  relaxLayer(b, j) {
    const nx = b.nx, nz = b.nz, layer = nx * nz, base = j * layer, mat = b.mat, sup = this.sup, mark = this.mark;
    for (let it = 1; it <= 40; it++) {
      let changed = 0;
      for (let k = 0; k < nz; k++) {
        let id = base + k * nx;
        for (let i = 0; i < nx; i++, id++) {
          if (sup[id]) continue;
          const m = mat[id]; if (!m || K.MAT_SPAN[m] < it) continue;
          if ((i > 0 && sup[id - 1]) || (i < nx - 1 && sup[id + 1]) || (k > 0 && sup[id - nx]) || (k < nz - 1 && sup[id + nx])) { mark[id] = 1; changed = 1; }
        }
      }
      if (!changed) break;
      for (let c = 0; c < layer; c++) { const id = base + c; if (mark[id]) { sup[id] = 1; mark[id] = 0; } }
    }
  },
  analyze(b) {
    b.queued = false;
    if (!b.count) return 0;
    const nx = b.nx, ny = b.ny, nz = b.nz, layer = nx * nz, mat = b.mat, sup = this.sup, col = this.col;
    const cnt = this.cntL, sup0 = b.sup0, g = b.ground;
    let above = 0;
    for (let j = 0; j < ny; j++) { let n = 0; const base = j * layer; for (let c = 0; c < layer; c++) if (mat[base + c]) n++; cnt[j] = n; above += n; }
    // A：自下而上 —— 立柱支撑 + 悬挑 + 由下承托
    let cut = -1, tiltX = 0, tiltZ = 0;
    const st = K.MAT_STRUCT;
    for (let j = 0; j < ny; j++) {
      const base = j * layer; let need = 0;
      above -= cnt[j];
      if (cut >= 0) { for (let c = 0; c < layer; c++) { col[base + c] = 0; sup[base + c] = 0; } continue; }
      if (j === 0 || (g && g[j])) { for (let c = 0; c < layer; c++) col[base + c] = mat[base + c] ? 1 : 0; }
      else {
        const pb = base - layer;
        for (let c = 0; c < layer; c++) { const id = base + c; col[id] = mat[id] && col[pb + c] ? 1 : 0; }
      }
      for (let c = 0; c < layer; c++) {
        const id = base + c;
        if (!mat[id]) { sup[id] = 0; continue; }
        const s = col[id] || (j > 0 && sup[id - layer]) ? 1 : 0;
        sup[id] = s; if (!s) need++;
      }
      if (need) this.relaxLayer(b, j);
      // 压垮判定：这一层有三分之一以上的承重材料失去支撑，且上方还有相当多的楼体
      if (sup0[j] > 3 && above > b.initCount * 0.25) {
        let cc = 0;
        for (let c = 0; c < layer; c++) { const m = mat[base + c]; if (m && st[m] && sup[base + c]) cc++; }
        if (cc < sup0[j] * 0.68) {
          if (K.onCut) K.onCut(b, j, cc, sup0[j], above);
          cut = j;
          let sx = 0, sz = 0, n = 0;
          for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const id = base + k * nx + i; if (b.orig[id] && !mat[id]) { sx += i; sz += k; n++; } }
          const dx = n ? sx / n - (nx - 1) / 2 : 0, dz = n ? sz / n - (nz - 1) / 2 : 0, dl = Math.hypot(dx, dz) || 1;
          tiltX = dz / dl * 0.26; tiltZ = -dx / dl * 0.26;       // 上部楼体朝受损一侧倾倒
          for (let c = 0; c < layer; c++) { col[base + c] = 0; sup[base + c] = 0; }
          this.tiltX = tiltX; this.tiltZ = tiltZ;
          if (K.audio) { K.audio.groan(); K.audio.collapse(above); }
          if (K.game) K.game.shake(0.5);
        }
      }
    }
    // B：自上而下 —— 受拉构件（悬索、吊杆、桥面）
    if (b.hasTension) {
      const tmp = this.tmpL, tens = K.MAT_TENSION;
      for (let j = ny - 2; j >= 0; j--) {
        const base = j * layer, ab = base + layer; let any = 0;
        for (let c = 0; c < layer; c++) { const id = base + c; const t = mat[id] && tens[mat[id]] && !sup[id] && sup[ab + c] ? 1 : 0; tmp[c] = t; any |= t; }
        if (any) { for (let c = 0; c < layer; c++) if (tmp[c]) sup[base + c] = 1; this.relaxLayer(b, j); }
      }
    }
    // 收集失去支撑的体素并分组
    const vis = this.vis, stack = this.stack; let found = 0, total = 0;
    for (let j = 0; j < ny; j++) {
      const base = j * layer;
      for (let c = 0; c < layer; c++) { const id = base + c; if (mat[id] && !sup[id]) { vis[id] = 1; found++; } else vis[id] = 0; }
    }
    if (!found) return 0;
    const tlx = cut >= 0 ? this.tiltX : 0, tlz = cut >= 0 ? this.tiltZ : 0;
    for (let j = 0; j < ny; j++) {
      const base = j * layer;
      for (let c = 0; c < layer; c++) {
        const id0 = base + c; if (vis[id0] !== 1) continue;
        const comp = [id0]; vis[id0] = 2; let sp = 0; stack[sp++] = id0;
        while (sp > 0) {
          const id = stack[--sp];
          const jj = (id / layer) | 0, rr = id - jj * layer, kk = (rr / nx) | 0, ii = rr - kk * nx;
          if (ii > 0 && vis[id - 1] === 1) { vis[id - 1] = 2; stack[sp++] = id - 1; comp.push(id - 1); }
          if (ii < nx - 1 && vis[id + 1] === 1) { vis[id + 1] = 2; stack[sp++] = id + 1; comp.push(id + 1); }
          if (kk > 0 && vis[id - nx] === 1) { vis[id - nx] = 2; stack[sp++] = id - nx; comp.push(id - nx); }
          if (kk < nz - 1 && vis[id + nx] === 1) { vis[id + nx] = 2; stack[sp++] = id + nx; comp.push(id + nx); }
          if (jj > 0 && vis[id - layer] === 1) { vis[id - layer] = 2; stack[sp++] = id - layer; comp.push(id - layer); }
          if (jj < ny - 1 && vis[id + layer] === 1) { vis[id + layer] = 2; stack[sp++] = id + layer; comp.push(id + layer); }
        }
        total += comp.length;
        // 边缘先随机剥落一些碎屑，避免整块"切下来"的机械感
        if (comp.length > 24) {
          for (let q = comp.length - 1; q >= 0; q--) {
            if (K.R() < 0.1) {
              const id = comp[q], m = mat[id]; if (!m) continue;
              const jj = (id / layer) | 0, rr = id - jj * layer, kk = (rr / nx) | 0, ii = rr - kk * nx;
              K.debris.spawn(b.ox + (ii + 0.5) * VS, b.oy + (jj + 0.5) * VS, b.oz + (kk + 0.5) * VS, (K.R() - 0.5) * 5, K.R() * 2, (K.R() - 0.5) * 5, m, ii, jj, kk, 0.5 + K.R() * 0.4);
              this.blast.value += K.MAT_VAL[m]; this.blast.count++;
              b.remove(id);
              comp[q] = comp[comp.length - 1]; comp.pop();
            }
          }
        }
        if (comp.length >= 4 && K.chunks.list.length < K.chunks.max) K.chunks.create(b, comp, tlx, tlz, K.chunks.maxSize);
        else K.chunks.loose(b, comp);
      }
    }
    if (K.game && this.blast.count) K.game.onDestroy(this.blast.value, this.blast.count, 0, 0, 0);
    this.blast.value = 0; this.blast.count = 0;
    b.dirty = true;
    b.integrity = b.count / b.initCount;
    return total;
  },

  update() {
    let n = 0;
    while (this.queue.length && n < 2) {
      const b = this.queue.shift(); n++;
      if (b.count) this.analyze(b);
    }
    for (const b of this.bodies) if (b.dirty) b.rebuildMesh();
  },
  restore() {
    this.queue.length = 0;
    for (const b of this.bodies) {
      b.mat.set(b.orig); b.count = b.initCount; b.queued = false; b.integrity = 1;
      for (let id = 0; id < b.n; id++) { const m = b.mat[id]; if (m) b.hp[id] = K.MAT_HP[m]; }
      for (const s of b.secs) s.dirty = true;
      b.rebuildMesh();
    }
  },
  // 全城摧毁比例
  destroyedRatio() {
    let now = 0;
    for (const b of this.bodies) now += b.count;
    return 1 - now / this.initCount;
  },
});
