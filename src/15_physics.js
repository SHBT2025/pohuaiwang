// ============================================================
// 物理：碎片粒子池（不规则碎片）+ 失去支撑的刚体碎块（会倾斜、翻滚、级联碎裂）
// ============================================================
const ND = 14000, PQ = ND / 4;
const _c3 = new Float32Array(3);

function writeMat(M, o, x, y, z, qx, qy, qz, qw, sx, sy, sz) {
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  M[o] = (1 - (yy + zz)) * sx; M[o + 1] = (xy + wz) * sx; M[o + 2] = (xz - wy) * sx; M[o + 3] = 0;
  M[o + 4] = (xy - wz) * sy; M[o + 5] = (1 - (xx + zz)) * sy; M[o + 6] = (yz + wx) * sy; M[o + 7] = 0;
  M[o + 8] = (xz + wy) * sz; M[o + 9] = (yz - wx) * sz; M[o + 10] = (1 - (xx + yy)) * sz; M[o + 11] = 0;
  M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
}

// ---------- 碎片池：4 种不规则碎片形状轮换 ----------
const D = (K.debris = {
  cap: ND, head: 0, active: 0, frame: 0,
  px: new Float32Array(ND), py: new Float32Array(ND), pz: new Float32Array(ND),
  vx: new Float32Array(ND), vy: new Float32Array(ND), vz: new Float32Array(ND),
  qx: new Float32Array(ND), qy: new Float32Array(ND), qz: new Float32Array(ND), qw: new Float32Array(ND),
  wx: new Float32Array(ND), wy: new Float32Array(ND), wz: new Float32Array(ND),
  sx: new Float32Array(ND), sy: new Float32Array(ND), sz: new Float32Array(ND),
  sc: new Float32Array(ND), st: new Uint8Array(ND), wet: new Uint8Array(ND),
  meshes: [], moved: [false, false, false, false], lookDirty: [false, false, false, false],
  init() {
    const mat = makeVoxMaterial();
    for (let p = 0; p < 4; p++) {
      const g = shardGeo(p);
      const info = new THREE.InstancedBufferAttribute(new Uint8Array(PQ * 4), 4, false).setUsage(THREE.DynamicDrawUsage);
      const tint = new THREE.InstancedBufferAttribute(new Uint8Array(PQ * 3), 3, true).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aInfo', info); g.setAttribute('aTint', tint);
      const m = new THREE.InstancedMesh(g, mat, PQ);
      m.instanceMatrix.array.fill(0);
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      K.scene.add(m); this.meshes[p] = m;
    }
  },
  look(id, m, broken) {
    const p = id & 3, s = id >> 2, mesh = this.meshes[p], Df = K.MD[m], kind = K.MAT_KIND[m];
    const layer = broken ? (kind === 1 ? TEX.id.spandrel : kind === 2 ? TEX.id.paint : Df.LB) : Df.L;
    const I = mesh.geometry.attributes.aInfo.array, T = mesh.geometry.attributes.aTint.array, o = s * 4;
    I[o] = layer; I[o + 1] = 255; I[o + 2] = broken ? 255 : 0; I[o + 3] = 0;
    T[s * 3] = Df.r; T[s * 3 + 1] = Df.g; T[s * 3 + 2] = Df.b;
    this.lookDirty[p] = true;
  },
  spawn(x, y, z, vx, vy, vz, m, i, j, k, scale) {
    const i0 = this.head; this.head = (i0 + 1) % ND;
    this.px[i0] = x; this.py[i0] = y; this.pz[i0] = z; this.vx[i0] = vx; this.vy[i0] = vy; this.vz[i0] = vz;
    const u1 = K.R(), u2 = K.R() * 6.2832, u3 = K.R();
    const a = Math.sqrt(1 - u1), s = Math.sqrt(u1);
    this.qx[i0] = a * Math.sin(u2); this.qy[i0] = a * Math.cos(u2); this.qz[i0] = s * Math.sin(u3 * 6.2832); this.qw[i0] = s * Math.cos(u3 * 6.2832);
    this.wx[i0] = (K.R() - 0.5) * 12; this.wy[i0] = (K.R() - 0.5) * 12; this.wz[i0] = (K.R() - 0.5) * 12;
    const base = scale * VS * 0.9;
    this.sx[i0] = base * (0.7 + K.R() * 0.7); this.sy[i0] = base * (0.4 + K.R() * 0.6); this.sz[i0] = base * (0.7 + K.R() * 0.7);
    this.sc[i0] = (this.sx[i0] + this.sy[i0] + this.sz[i0]) * 0.2;
    this.st[i0] = 1; this.wet[i0] = 0;
    this.look(i0, m, true);
  },
  // 直接以静止姿态落位（碎块停稳后变成废墟堆）
  bake(x, y, z, qx, qy, qz, qw, m, i, j, k, scale) {
    const i0 = this.head; this.head = (i0 + 1) % ND;
    this.st[i0] = 2;
    const p = i0 & 3, s = i0 >> 2, sc = scale * VS;
    writeMat(this.meshes[p].instanceMatrix.array, s * 16, x, y, z, qx, qy, qz, qw, sc, sc, sc);
    this.moved[p] = true;
    this.look(i0, m, false);
  },
  clear() {
    this.st.fill(0); this.active = 0;
    for (const m of this.meshes) { m.instanceMatrix.array.fill(0); m.instanceMatrix.needsUpdate = true; }
  },
  update(dt) {
    const px = this.px, py = this.py, pz = this.pz, vx = this.vx, vy = this.vy, vz = this.vz;
    const qx = this.qx, qy = this.qy, qz = this.qz, qw = this.qw, wx = this.wx, wy = this.wy, wz = this.wz;
    const sc = this.sc, st = this.st, wet = this.wet, MS = this.meshes;
    const g = K.GRAV * dt, frame = this.frame++;
    let active = 0, dmgBudget = 12;
    for (let i = 0; i < ND; i++) {
      if (st[i] !== 1) continue;
      active++;
      let x = px[i], y = py[i], z = pz[i];
      let ux = vx[i], uy = vy[i] - g, uz = vz[i];
      x += ux * dt; y += uy * dt; z += uz * dt;
      const hs = sc[i];
      const gy = K.groundY(x, z);
      if (y < gy + hs) {
        if (!wet[i] && uy < -5) {
          const wy = K.waterY(x, z);
          if (wy > gy + 0.3 && y < wy + 0.6) { wet[i] = 1; if (K.R() < 0.5) K.fx.splash(x, wy, z, Math.min(2.6, -uy * 0.1)); if (K.R() < 0.05) K.audio.splash(Math.min(1, -uy * 0.04)); }
        }
        y = gy + hs;
        if (uy < 0) { uy = -uy * 0.28; if (uy < 1.7) uy = 0; }
        const fr = wet[i] ? 0.82 : 0.7; ux *= fr; uz *= fr;
        wx[i] *= 0.6; wy[i] *= 0.6; wz[i] *= 0.6;
        if (uy === 0 && ux * ux + uz * uz < 0.35) {
          st[i] = 2; px[i] = x; py[i] = y; pz[i] = z;
          const p = i & 3;
          writeMat(MS[p].instanceMatrix.array, (i >> 2) * 16, x, y, z, qx[i], qy[i], qz[i], qw[i], this.sx[i], this.sy[i], this.sz[i]);
          this.moved[p] = true;
          continue;
        }
      } else if (y > 1.5 && ((i + frame) & 1)) {
        const b = K.world.bodyAt(x, y, z);
        if (b) {
          x -= ux * dt * 2; z -= uz * dt * 2; ux *= -0.3; uz *= -0.3; uy = Math.abs(uy) * 0.15;
          const sp = ux * ux + uy * uy + uz * uz;
          if (dmgBudget > 0 && sp > 140 && K.R() < 0.3) { dmgBudget--; K.world.damageCell(b, K.world.hitIdx, 20 + K.R() * 40); }
        }
      }
      const h = 0.5 * dt, ax = wx[i], ay = wy[i], az = wz[i];
      let a = qx[i] + h * (ax * qw[i] + ay * qz[i] - az * qy[i]);
      let bb = qy[i] + h * (ay * qw[i] + az * qx[i] - ax * qz[i]);
      let c = qz[i] + h * (az * qw[i] + ax * qy[i] - ay * qx[i]);
      let d = qw[i] - h * (ax * qx[i] + ay * qy[i] + az * qz[i]);
      const il = 1 / Math.sqrt(a * a + bb * bb + c * c + d * d);
      qx[i] = a * il; qy[i] = bb * il; qz[i] = c * il; qw[i] = d * il;
      px[i] = x; py[i] = y; pz[i] = z; vx[i] = ux; vy[i] = uy; vz[i] = uz;
      const p = i & 3;
      writeMat(MS[p].instanceMatrix.array, (i >> 2) * 16, x, y, z, qx[i], qy[i], qz[i], qw[i], this.sx[i], this.sy[i], this.sz[i]);
      this.moved[p] = true;
    }
    this.active = active;
    for (let p = 0; p < 4; p++) {
      const m = MS[p];
      if (this.moved[p]) { m.instanceMatrix.needsUpdate = true; this.moved[p] = false; }
      if (this.lookDirty[p]) { m.geometry.attributes.aInfo.needsUpdate = true; m.geometry.attributes.aTint.needsUpdate = true; this.lookDirty[p] = false; }
    }
  },
});

// ---------- 刚体碎块 ----------
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();

class Chunk {
  // lx/ly/lz：相对重心的米制坐标；ci/cj/ck：体素在原建筑里的格坐标；mm：材质 id
  constructor(lx, ly, lz, ci, cj, ck, mm, body, pos, quat, vel, ang, gen) {
    this.n = lx.length; this.lx = lx; this.ly = ly; this.lz = lz; this.ci = ci; this.cj = cj; this.ck = ck; this.mm = mm; this.body = body;
    this.pos = pos.clone(); this.quat = quat.clone(); this.vel = vel.clone(); this.ang = ang.clone();
    this.gen = gen; this.hits = 0; this.rest = 0; this.age = 0; this.wet = false; this.dead = false;
    let r2 = 0;
    for (let q = 0; q < this.n; q++) { const d = lx[q] * lx[q] + ly[q] * ly[q] + lz[q] * lz[q]; if (d > r2) r2 = d; }
    this.radius = Math.sqrt(r2);
    this.mb = new MB(512);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), K.VOXMAT);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    K.scene.add(this.mesh);
    this.buildMesh();
  }
  buildMesh() { meshChunk(this); }
  update(dt) {
    this.age += dt;
    const v = this.vel, w = this.ang;
    v.y -= K.GRAV * dt;
    const wy = K.waterY(this.pos.x, this.pos.z);
    if (wy > -1e8 && this.pos.y - this.radius * 0.45 < wy) {
      if (!this.wet) {
        this.wet = true;
        if (v.y < -4) { K.fx.splash(this.pos.x, wy, this.pos.z, Math.min(9, 2 + this.n * 0.004)); K.audio.splash(Math.min(1, 0.25 + this.n * 0.0006)); }
      }
      const dr = Math.max(0, 1 - 1.6 * dt); v.multiplyScalar(dr); w.multiplyScalar(dr);
    }
    this.pos.addScaledVector(v, dt);
    const wl = w.length();
    if (wl > 1e-4) { _q.setFromAxisAngle(_v.copy(w).multiplyScalar(1 / wl), wl * dt); this.quat.premultiply(_q); }
    // 碰撞采样点：8 个极值体素 + 均匀抽样
    const n = this.n;
    let hit = false, solid = false, hx = 0, hy = 0, hz = 0;
    const test = q => {
      _v.set(this.lx[q], this.ly[q], this.lz[q]).applyQuaternion(this.quat).add(this.pos);
      const gy = K.groundY(_v.x, _v.z);
      if (_v.y < gy) { hit = true; hx = _v.x; hy = gy; hz = _v.z; return true; }
      if (K.world.bodyAt(_v.x, _v.y, _v.z)) { hit = true; solid = true; hx = _v.x; hy = _v.y; hz = _v.z; return true; }
      return false;
    };
    for (let sg = 0; sg < 8 && !hit; sg++) {
      const sx = sg & 1 ? 1 : -1, sy = sg & 2 ? 1 : -1, sz = sg & 4 ? 1 : -1;
      let best = 0, bv = -1e9;
      for (let q = 0; q < n; q++) { const val = this.lx[q] * sx + this.ly[q] * sy + this.lz[q] * sz; if (val > bv) { bv = val; best = q; } }
      test(best);
    }
    if (!hit) { const step = Math.max(1, Math.floor(n / 26)); for (let q = (this.gen * 3 + 1) % step; q < n && !hit; q += step) test(q); }
    if (hit) this.impact(hx, hy, hz, solid, dt);
    if (this.dead) return;
    if (this.pos.y < -120) { this.kill(); return; }
    this.mesh.position.copy(this.pos); this.mesh.quaternion.copy(this.quat);
  }
  impact(px, py, pz, solid, dt) {
    const rx = px - this.pos.x, ry = py - this.pos.y, rz = pz - this.pos.z;
    const vx = this.vel.x + this.ang.y * rz - this.ang.z * ry;
    const vy = this.vel.y + this.ang.z * rx - this.ang.x * rz;
    const vz = this.vel.z + this.ang.x * ry - this.ang.y * rx;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (speed < 1.3) {
      this.vel.multiplyScalar(0.55); this.ang.multiplyScalar(0.55); this.rest += dt;
      if (this.rest > 0.3) this.settle();
      return;
    }
    this.rest = 0;
    // 撞击点附近先崩掉一圈
    _qi.copy(this.quat).invert();
    _v.set(rx, ry, rz).applyQuaternion(_qi);
    const rb = K.clamp(speed * 0.22, 1.2, 5.5) * VS, rb2 = rb * rb;
    const n = this.n; let keep = 0;
    for (let q = 0; q < n; q++) {
      const dx = this.lx[q] - _v.x, dy = this.ly[q] - _v.y, dz = this.lz[q] - _v.z;
      if (dx * dx + dy * dy + dz * dz < rb2) { this.toDebris(q, vx, vy, vz, 0.5); this.lx[q] = 1e9; } else keep++;
    }
    this.compact();
    if (solid && this.n > 30) {
      // 大块碎块砸在建筑上：有限的二次破坏（控制连锁反应）
      const pw = Math.min(300, speed * (4 + this.n * 0.012));
      K.world.hitSphere(px, py, pz, (rb / VS + 1.0) * VS, pw, 0, -1, 0, speed * 0.4, 24);
    }
    K.fx.dust(px, py + 1, pz, this.mm.length ? this.mm[0] : 4, 2.5 + rb, 1);
    K.audio.crash(Math.min(1, speed * 0.03 + this.n * 0.0004));
    K.game && K.game.shake(Math.min(0.5, speed * 0.012 * Math.min(1, this.n / 600)));
    if (this.dead) return;
    if (this.n <= 3) { this.shatter(); return; }
    this.hits++;
    if (speed > 15 || this.hits >= 3) {
      if (this.n > 160 && this.gen < 2) this.split(); else this.shatter();
      return;
    }
    // 弹开并继续翻滚
    if (solid) { this.vel.multiplyScalar(-0.25); this.vel.y = Math.abs(this.vel.y) * 0.4; this.pos.addScaledVector(_v2.set(vx, vy, vz).normalize(), -0.6); }
    else { this.pos.y += 0.25; if (this.vel.y < 0) this.vel.y *= -0.25; }
    this.vel.x *= 0.62; this.vel.z *= 0.62; this.vel.y *= 0.8;
    this.ang.multiplyScalar(0.6);
    this.ang.x += (K.R() - 0.5) * speed * 0.05; this.ang.z += (K.R() - 0.5) * speed * 0.05;
  }
  toDebris(q, vx, vy, vz, spread) {
    _v2.set(this.lx[q], this.ly[q], this.lz[q]).applyQuaternion(this.quat);
    const x = this.pos.x + _v2.x, y = this.pos.y + _v2.y, z = this.pos.z + _v2.z;
    const s = spread * (4 + Math.hypot(vx, vy, vz) * 0.35);
    K.debris.spawn(x, y, z,
      vx * 0.7 + (K.R() - 0.5) * s, Math.abs(vy) * 0.35 + K.R() * s * 0.6, vz * 0.7 + (K.R() - 0.5) * s,
      this.mm[q], this.ci[q], this.cj[q], this.ck[q], 0.55 + K.R() * 0.4);
    if (K.R() < 0.12) K.fx.dust(x, y, z, this.mm[q], 1.8, 0.7);
  }
  compact() {
    let w = 0;
    const n = this.n;
    for (let q = 0; q < n; q++) {
      if (this.lx[q] === 1e9) continue;
      if (w !== q) {
        this.lx[w] = this.lx[q]; this.ly[w] = this.ly[q]; this.lz[w] = this.lz[q]; this.mm[w] = this.mm[q];
        this.ci[w] = this.ci[q]; this.cj[w] = this.cj[q]; this.ck[w] = this.ck[q];
      }
      w++;
    }
    this.n = w;
    if (!w) { this.kill(); return; }
    this.buildMesh();
  }
  shatter() {
    const n = this.n, p = Math.min(1, 280 / n);
    for (let q = 0; q < n; q++) if (K.R() < p) this.toDebris(q, this.vel.x, this.vel.y, this.vel.z, 0.8);
    K.audio.collapse(n);
    K.fx.dustCloud(this.pos.x, this.pos.y, this.pos.z, this.radius, this.mm[0]);
    K.game && K.game.shake(Math.min(0.6, 0.08 + n * 0.0004));
    this.kill();
  }
  // 沿最长轴对半劈开：形成"楼体从中段弯折"的观感
  split() {
    const n = this.n;
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9;
    for (let q = 0; q < n; q++) {
      const x = this.lx[q], y = this.ly[q], z = this.lz[q];
      if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    const ex = mxx - mnx, ey = mxy - mny, ez = mxz - mnz;
    const axis = ex > ey && ex > ez ? 0 : ey > ez ? 1 : 2;
    const A = axis === 0 ? this.lx : axis === 1 ? this.ly : this.lz, mid = axis === 0 ? (mnx + mxx) / 2 : axis === 1 ? (mny + mxy) / 2 : (mnz + mxz) / 2;
    const parts = [[], []];
    for (let q = 0; q < n; q++) parts[A[q] < mid ? 0 : 1].push(q);
    for (let s = 0; s < 2; s++) {
      const idx = parts[s]; if (idx.length < 4) { for (const q of idx) this.toDebris(q, this.vel.x, this.vel.y, this.vel.z, 0.6); continue; }
      const m = idx.length, lx = new Float32Array(m), ly = new Float32Array(m), lz = new Float32Array(m), mm = new Uint8Array(m);
      const ci = new Int16Array(m), cj = new Int16Array(m), ck = new Int16Array(m);
      let sx = 0, sy = 0, sz = 0;
      for (let a = 0; a < m; a++) {
        const q = idx[a]; lx[a] = this.lx[q]; ly[a] = this.ly[q]; lz[a] = this.lz[q]; sx += lx[a]; sy += ly[a]; sz += lz[a];
        mm[a] = this.mm[q]; ci[a] = this.ci[q]; cj[a] = this.cj[q]; ck[a] = this.ck[q];
      }
      const cx = sx / m, cy = sy / m, cz = sz / m;
      for (let a = 0; a < m; a++) { lx[a] -= cx; ly[a] -= cy; lz[a] -= cz; }
      _v.set(cx, cy, cz).applyQuaternion(this.quat).add(this.pos);
      const vel = this.vel.clone();
      const sep = axis === 0 ? _v2.set(1, 0, 0) : axis === 1 ? _v2.set(0, 1, 0) : _v2.set(0, 0, 1);
      sep.applyQuaternion(this.quat).multiplyScalar((s ? 1 : -1) * (1.5 + K.R() * 2.5));
      vel.add(sep);
      const ang = this.ang.clone();
      ang.x += (K.R() - 0.5) * 1.2; ang.y += (K.R() - 0.5) * 0.6; ang.z += (K.R() - 0.5) * 1.2;
      CH.list.push(new Chunk(lx, ly, lz, ci, cj, ck, mm, this.body, _v, this.quat, vel, ang, this.gen + 1));
    }
    this.kill();
  }
  // 停稳：整块化为静止废墟
  settle() {
    const n = this.n, p = Math.min(1, 2400 / n);
    for (let q = 0; q < n; q++) {
      if (K.R() > p) continue;
      _v2.set(this.lx[q], this.ly[q], this.lz[q]).applyQuaternion(this.quat);
      K.debris.bake(this.pos.x + _v2.x, this.pos.y + _v2.y, this.pos.z + _v2.z, this.quat.x, this.quat.y, this.quat.z, this.quat.w,
        this.mm[q], this.ci[q], this.cj[q], this.ck[q], 0.96);
    }
    K.fx.dustCloud(this.pos.x, this.pos.y, this.pos.z, this.radius * 0.7, this.mm[0]);
    this.kill();
  }
  kill() {
    if (this.dead) return;
    this.dead = true;
    K.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
  }
}

const CH = (K.chunks = {
  list: [], max: 130, maxSize: 3600,
  // 从建筑里取出一组失去支撑的体素；过大的整块按空间切成几瓣，各自倾倒（"楼体从中段弯折"）
  create(b, comp, tlx, tlz, maxSize) {
    const n = comp.length;
    if (n > maxSize) {
      const nx = b.nx, layer = nx * b.nz;
      let mi = 1e9, ma = -1e9, mk = 1e9, mka = -1e9;
      for (let q = 0; q < n; q++) {
        const id = comp[q], j = (id / layer) | 0, r = id - j * layer, k = (r / nx) | 0, i = r - k * nx;
        if (i < mi) mi = i; if (i > ma) ma = i; if (k < mk) mk = k; if (k > mka) mka = k;
      }
      const useI = ma - mi >= mka - mk, lo = useI ? mi : mk, span = (useI ? ma - mi : mka - mk) + 1;
      const parts = Math.ceil(n / (maxSize * 0.55)), buckets = [];
      for (let q = 0; q < parts; q++) buckets.push([]);
      for (let q = 0; q < n; q++) {
        const id = comp[q], j = (id / layer) | 0, r = id - j * layer, k = (r / nx) | 0, i = r - k * nx;
        buckets[Math.min(parts - 1, Math.floor(((useI ? i : k) - lo) / span * parts))].push(id);
      }
      for (const bk of buckets) {
        if (bk.length < 4) { if (bk.length) this.loose(b, bk); continue; }
        this.create(b, bk, tlx * (0.7 + K.R() * 0.6), tlz * (0.7 + K.R() * 0.6), maxSize);
      }
      return null;
    }
    const nx = b.nx, layer = nx * b.nz, mat = b.mat;
    const lx = new Float32Array(n), ly = new Float32Array(n), lz = new Float32Array(n), mm = new Uint8Array(n);
    const ci = new Int16Array(n), cj = new Int16Array(n), ck = new Int16Array(n);
    let si = 0, sj = 0, sk = 0;
    for (let q = 0; q < n; q++) {
      const id = comp[q], j = (id / layer) | 0, r = id - j * layer, k = (r / nx) | 0, i = r - k * nx, m = mat[id];
      lx[q] = i; ly[q] = j; lz[q] = k; ci[q] = i; cj[q] = j; ck[q] = k; mm[q] = m; si += i; sj += j; sk += k;
      K.world.blast.value += K.MAT_VAL[m]; K.world.blast.count++;
      b.remove(id);
    }
    const cx = si / n, cy = sj / n, cz = sk / n;
    for (let q = 0; q < n; q++) { lx[q] = (lx[q] - cx) * VS; ly[q] = (ly[q] - cy) * VS; lz[q] = (lz[q] - cz) * VS; }
    const pos = new THREE.Vector3(b.ox + (cx + 0.5) * VS, b.oy + (cy + 0.5) * VS, b.oz + (cz + 0.5) * VS);
    const vel = new THREE.Vector3((K.R() - 0.5) * 1.5, 0, (K.R() - 0.5) * 1.5);
    const ang = new THREE.Vector3((tlx || 0) + (K.R() - 0.5) * 0.3, (K.R() - 0.5) * 0.1, (tlz || 0) + (K.R() - 0.5) * 0.3);
    const c = new Chunk(lx, ly, lz, ci, cj, ck, mm, b, pos, new THREE.Quaternion(), vel, ang, 0);
    this.list.push(c);
    if (n > 40 && K.R() < 0.5) K.audio.groan();
    return c;
  },
  // 太小的组直接变成散落碎片
  loose(b, comp) {
    const n = comp.length, nx = b.nx, layer = nx * b.nz, mat = b.mat, p = Math.min(1, 90 / n);
    for (let q = 0; q < n; q++) {
      const id = comp[q], m = mat[id]; if (!m) continue;
      const j = (id / layer) | 0, r = id - j * layer, k = (r / nx) | 0, i = r - k * nx;
      K.world.blast.value += K.MAT_VAL[m]; K.world.blast.count++;
      b.remove(id);
      if (K.R() < p) K.debris.spawn(b.ox + (i + 0.5) * VS, b.oy + (j + 0.5) * VS, b.oz + (k + 0.5) * VS, (K.R() - 0.5) * 6, K.R() * 3, (K.R() - 0.5) * 6, m, i, j, k, 0.5 + K.R() * 0.45);
    }
  },
  update(dt) {
    const L = this.list;
    for (let q = 0; q < L.length; q++) L[q].update(dt);
    for (let q = L.length - 1; q >= 0; q--) if (L[q].dead) { L[q] = L[L.length - 1]; L.pop(); }
  },
  clear() { for (const c of this.list) c.kill(); this.list.length = 0; },
});
