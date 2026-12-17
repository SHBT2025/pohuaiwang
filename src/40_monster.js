// ============================================================
// 怪兽：纯代码程序化建模 + 程序化动画 + 三种攻击（出拳 / 甩尾 / 嘴部超声波炸弹）
// ============================================================
function makeSkin() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'), R = K.rng(4242);
  c.fillStyle = '#b4b4b4'; c.fillRect(0, 0, S, S);
  const bc = document.createElement('canvas'); bc.width = bc.height = S;
  const b = bc.getContext('2d'); b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  // 鳞片：错位排列的圆角块
  const cs = 32;
  for (let row = 0; row < S / (cs * 0.8) + 1; row++) for (let col = -1; col < S / cs + 1; col++) {
    const x = col * cs + (row & 1 ? cs / 2 : 0), y = row * cs * 0.8, v = 150 + R() * 90;
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.beginPath(); c.ellipse(x + (R() - 0.5) * 4, y + (R() - 0.5) * 4, cs * 0.46, cs * 0.42, (R() - 0.5) * 0.4, 0, 6.3); c.fill();
    c.strokeStyle = 'rgba(30,30,30,0.55)'; c.lineWidth = 2.2; c.stroke();
    const g = b.createRadialGradient(x, y, 2, x, y, cs * 0.5);
    g.addColorStop(0, '#f0f0f0'); g.addColorStop(0.7, '#9a9a9a'); g.addColorStop(1, '#303030');
    b.fillStyle = g; b.beginPath(); b.ellipse(x, y, cs * 0.46, cs * 0.42, 0, 0, 6.3); b.fill();
  }
  // 斑纹
  for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(40,40,40,${0.08 + R() * 0.14})`; c.beginPath(); c.ellipse(R() * S, R() * S, 20 + R() * 60, 10 + R() * 30, R() * 3, 0, 6.3); c.fill(); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(3, 2);
  const bump = new THREE.CanvasTexture(bc); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(3, 2);
  return { map, bump };
}

const SPH = new THREE.SphereGeometry(1, 20, 14);
const CONE = new THREE.ConeGeometry(1, 1, 6);
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
function part(parent, geo, mat, sx, sy, sz, x, y, z, rx, ry, rz) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x || 0, y || 0, z || 0);
  if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

const MO = (K.monster = {
  root: null, pos: new THREE.Vector3(-70, 0, 36), hd: Math.PI / 2, vel: new THREE.Vector3(), speed: 0,
  phase: 0, aimPitch: 0, act: null, comboN: 0, glow: 0.3, tailLag: 0, stepSide: 0, inWater: false,
  bombs: [], parts: {},

  init() {
    const sk = makeSkin();
    const skin = new THREE.MeshStandardMaterial({ map: sk.map, bumpMap: sk.bump, bumpScale: 2.2, color: 0x44595a, roughness: 0.52, metalness: 0.18, envMapIntensity: 1.1 });
    const belly = new THREE.MeshStandardMaterial({ map: sk.map, bumpMap: sk.bump, bumpScale: 1.6, color: 0x9a9270, roughness: 0.6, metalness: 0.08 });
    const plate = this.plateMat = new THREE.MeshStandardMaterial({ color: 0x1c2d36, emissive: 0x22a6d8, emissiveIntensity: 0.12, roughness: 0.3, metalness: 0.5, flatShading: true });
    const eye = new THREE.MeshBasicMaterial({ color: 0xffb428, toneMapped: false });
    const mouth = new THREE.MeshStandardMaterial({ color: 0x5a1420, roughness: 0.5, emissive: 0x2a0408 });
    const teeth = new THREE.MeshStandardMaterial({ color: 0xece6d2, roughness: 0.35 });
    this.mats = { skin, belly, plate, eye, mouth, teeth };
    const P = this.parts;
    const root = this.root = new THREE.Group();
    K.scene.add(root);
    const hips = P.hips = new THREE.Group(); hips.position.y = 21; root.add(hips);
    part(hips, SPH, skin, 8.6, 7, 9.2, 0, 0, 0);
    part(hips, SPH, skin, 7.6, 8, 8, 0, 5, 2.4);
    // 躯干
    const spine = P.spine = new THREE.Group(); spine.position.set(0, 4, 0); hips.add(spine);
    part(spine, SPH, skin, 8.2, 10, 8, 0, 9, 1);
    const chest = P.chest = part(spine, SPH, skin, 9.6, 8, 8.6, 0, 17, 2.6);
    part(spine, SPH, belly, 6.2, 9.5, 4.2, 0, 10, 7.2);
    part(spine, SPH, belly, 6.8, 5.6, 3.8, 0, 17.6, 8.4);
    // 背鳍（发光）
    P.plates = [];
    const plateAt = (parent, y, z, s, tilt) => {
      const m = part(parent, CONE, plate, s * 0.3, s * 0.74, s * 0.62, 0, y, z, tilt, Math.PI / 4, 0);
      P.plates.push(m); return m;
    };
    for (let i = 0; i < 7; i++) plateAt(spine, 4 + i * 3.3, -7.2 + i * 0.1, 6.4 - i * 0.5, -1.15);
    // 颈与头
    const neck = P.neck = new THREE.Group(); neck.position.set(0, 23.5, 3.6); spine.add(neck);
    part(neck, SPH, skin, 4.9, 6, 5, 0, 2.5, 1);
    const head = P.head = new THREE.Group(); head.position.set(0, 6.4, 2.6); neck.add(head);
    part(head, SPH, skin, 4.5, 3.7, 5.6, 0, 1, 1.4);
    part(head, SPH, skin, 3.5, 2.5, 4.8, 0, 0.2, 6);
    part(head, SPH, skin, 1.7, 0.9, 2.4, 2.7, 3.0, 3.4, 0, 0, -0.3);
    part(head, SPH, skin, 1.7, 0.9, 2.4, -2.7, 3.0, 3.4, 0, 0, 0.3);
    part(head, SPH, eye, 0.6, 0.55, 0.6, 3.2, 2.1, 4.5);
    part(head, SPH, eye, 0.6, 0.55, 0.6, -3.2, 2.1, 4.5);
    part(head, CONE, teeth, 0.7, 3.2, 0.7, 2.6, 3.2, -2.4, -0.9, 0, -0.3);
    part(head, CONE, teeth, 0.7, 3.2, 0.7, -2.6, 3.2, -2.4, -0.9, 0, 0.3);
    part(head, SPH, mouth, 2.7, 0.6, 3.9, 0, -1.25, 5.4);
    for (let t = 0; t < 5; t++) {
      part(head, CONE, teeth, 0.36, 1.0, 0.36, 2.3, -1.9, 4.2 + t * 1.25, Math.PI, 0, 0);
      part(head, CONE, teeth, 0.36, 1.0, 0.36, -2.3, -1.9, 4.2 + t * 1.25, Math.PI, 0, 0);
    }
    for (let t = 0; t < 3; t++) part(head, CONE, teeth, 0.4, 1.1, 0.4, -1.2 + t * 1.2, -1.9, 9.6, Math.PI, 0, 0);
    const jaw = P.jaw = new THREE.Group(); jaw.position.set(0, -0.7, 0.6); head.add(jaw);
    part(jaw, SPH, skin, 3.6, 1.5, 5.7, 0, -1.3, 4.7);
    part(jaw, SPH, mouth, 2.7, 0.5, 4.3, 0, -0.35, 5);
    for (let t = 0; t < 5; t++) {
      part(jaw, CONE, teeth, 0.34, 0.95, 0.34, 2.2, 0.2, 4.0 + t * 1.25);
      part(jaw, CONE, teeth, 0.34, 0.95, 0.34, -2.2, 0.2, 4.0 + t * 1.25);
    }
    // 手臂
    const arm = (side) => {
      const sh = new THREE.Group(); sh.position.set(9.3 * side, 19, 3); spine.add(sh);
      part(sh, SPH, skin, 4.3, 4, 4.3, 0, 0, 0);
      part(sh, SPH, skin, 3.1, 6.4, 3.1, 0, -5.6, 0);
      const el = new THREE.Group(); el.position.set(0, -10, 0); sh.add(el);
      part(el, SPH, skin, 3.5, 6.2, 3.5, 0, -5.2, 0);
      const fist = new THREE.Group(); fist.position.set(0, -10.5, 0); el.add(fist);
      part(fist, SPH, skin, 3.9, 3.6, 4.3, 0, 0, 0);
      for (let t = -1; t <= 1; t++) part(fist, CONE, teeth, 0.6, 2.6, 0.6, t * 2.2, -2.6, 2.6, Math.PI * 0.8, 0, 0);
      return { sh, el, fist };
    };
    P.armL = arm(1); P.armR = arm(-1);
    // 腿
    const leg = (side) => {
      const hip = new THREE.Group(); hip.position.set(6.6 * side, -2.5, 0.5); hips.add(hip);
      part(hip, SPH, skin, 5.3, 7.4, 6.2, 0, -5, 0.6);
      const knee = new THREE.Group(); knee.position.set(0, -10, 1.2); hip.add(knee);
      part(knee, SPH, skin, 4.0, 6.6, 4.6, 0, -4.6, -0.4);
      const ankle = new THREE.Group(); ankle.position.set(0, -9, -1); knee.add(ankle);
      part(ankle, SPH, skin, 4.9, 2.5, 7.5, 0, -1.2, 2.6);
      for (let t = -1; t <= 1; t++) part(ankle, CONE, teeth, 0.8, 3.2, 0.8, t * 2.7, -1.9, 9.2, Math.PI / 2, 0, 0);
      return { hip, knee, ankle };
    };
    P.legL = leg(1); P.legR = leg(-1);
    // 尾巴：16 节链
    P.tail = [];
    let parent = hips;
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      g.position.set(0, i === 0 ? -3.5 : 0, i === 0 ? -7 : -P.tail[i - 1].len);
      const t0 = i / 15, r0 = K.lerp(7.2, 0.7, Math.pow(t0, 0.8)), r1 = K.lerp(7.2, 0.7, Math.pow((i + 1) / 15, 0.8));
      const len = K.lerp(4.6, 2.6, t0);
      const geo = new THREE.CylinderGeometry(r1, r0, len, 10, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -len / 2);
      const m = new THREE.Mesh(geo, skin); m.castShadow = true; m.receiveShadow = true; g.add(m);
      if (i < 9) plateAt(g, r0 * 0.9, -len * 0.5, 4.6 - i * 0.42, -0.5);
      parent.add(g); parent = g;
      P.tail.push({ g, len, r: r0 });
    }
    // 眼睛与背鳍光晕
    this.haloEye = [K.fx.sprites.add(0, 0, 0, 5, 1, 0.65, 0.15, 0.9), K.fx.sprites.add(0, 0, 0, 5, 1, 0.65, 0.15, 0.9)];
    this.haloMouth = K.fx.sprites.add(0, 0, 0, 1, 0.4, 0.9, 1, 0);
    this.haloBack = K.fx.sprites.add(0, 0, 0, 30, 0.2, 0.8, 1, 0);
    // 超声波炸弹
    const core = new THREE.MeshBasicMaterial({ color: 0xe8fdff, toneMapped: false });
    const shell = new THREE.MeshBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(SPH, core)); const s = new THREE.Mesh(SPH, shell); s.scale.setScalar(2.2); g.add(s);
      g.visible = false; K.scene.add(g);
      this.bombs.push({ g, s, mesh: g.children[0], active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, t: 0, halo: K.fx.sprites.add(0, 0, 0, 40, 0.35, 0.9, 1, 0) });
    }
    this.pos.y = K.groundY(this.pos.x, this.pos.z);
  },

  aimDir(out) {
    const cp = Math.cos(this.aimPitch);
    return out.set(Math.sin(this.hd) * cp, Math.sin(this.aimPitch), Math.cos(this.hd) * cp);
  },
  worldOf(obj, out) { obj.updateWorldMatrix(true, false); return out.setFromMatrixPosition(obj.matrixWorld); },
  mouthPos(out) { return this.worldOf(this.parts.jaw, out).add(_mv3.set(0, 0.5, 4).applyQuaternion(this.parts.head.getWorldQuaternion(_mq))); },
  chestPos(out) { return out.copy(this.pos).setY(this.pos.y + 33); },

  // 身体撞击建筑（行走时）
  smash(force) {
    const P = this.parts, fx = Math.sin(this.hd), fz = Math.cos(this.hd);
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    const pts = [[P.legL.ankle, 0, 6, 5.5], [P.legR.ankle, 0, 6, 5.5], [null, 0, 10, 6.5], [null, 2, 21, 10], [null, 5, 33, 9.5], [P.head, 0, 0, 5.5]];
    for (const [obj, f, h, r] of pts) {
      let x = px + fx * f, y = py + h, z = pz + fz * f;
      if (obj) { this.worldOf(obj, _mv); x = _mv.x; y = _mv.y + 1; z = _mv.z; }
      K.world.hitSphere(x, y, z, r, force, fx, 0.15, fz, 24, 36);
      K.props.blast(x, y, z, r + 4, force * 0.6, fx, 0, fz);
    }
  },

  start(type) {
    if (this.act && this.act.t < this.act.dur * 0.8) return false;
    const a = this.act = { type, t: 0, fired: false, dur: 0.46, side: 1 };
    if (type === 'punch') { a.dur = 0.46; a.side = this.comboN % 2 ? -1 : 1; a.heavy = this.comboN % 3 === 2; if (a.heavy) a.dur = 0.72; a.tHit = a.heavy ? 0.36 : 0.19; this.comboN++; }
    else if (type === 'whip') { a.dur = 0.86; a.tHit = 0.2; a.tEnd = 0.66; }
    else if (type === 'sonic') { a.dur = 1.35; a.tHit = 0.62; K.audio.charge(a.tHit); }
    else if (type === 'stomp') { a.dur = 0.8; a.tHit = 0.36; }
    else if (type === 'roar') { a.dur = 1.5; a.tHit = 0.22; }
    return true;
  },

  update(dt, inp) {
    const P = this.parts, t = K.time;
    // ---- 移动 ----
    const act = this.act;
    const busy = act && act.type !== 'punch' && act.type !== 'roar';
    let mx = inp.mx, mz = inp.mz;
    if (busy) { mx = 0; mz = 0; }
    const sprint = inp.sprint && !act;
    const maxS = sprint ? 31 : 18;
    const len = Math.hypot(mx, mz);
    const tvx = len > 0.01 ? mx / len * maxS : 0, tvz = len > 0.01 ? mz / len * maxS : 0;
    this.vel.x = K.damp(this.vel.x, tvx, len > 0.01 ? 4 : 6, dt); this.vel.z = K.damp(this.vel.z, tvz, len > 0.01 ? 4 : 6, dt);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    // 朝向：攻击时面向镜头方向，行走时面向移动方向
    if (act && act.type !== 'whip' && act.type !== 'stomp' && act.t < (act.tHit || 0) + 0.15) this.hd += K.angDiff(this.hd, inp.camYaw) * Math.min(1, 9 * dt);
    else if (sp > 1.5) this.hd += K.angDiff(this.hd, Math.atan2(this.vel.x, this.vel.z)) * Math.min(1, 4.5 * dt);
    const prevHd = this.hd;
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const gyN = K.groundY(nx, nz), gy = this.pos.y;
    let blocked = false;
    if (Math.abs(nx) > 305 || Math.abs(nz) > 305) blocked = true;
    if (gyN - gy > 4.5) blocked = true;        // 陡坡挡住
    if (!blocked) { this.pos.x = nx; this.pos.z = nz; }
    else { this.vel.x *= 0.3; this.vel.z *= 0.3; }
    this.pos.y = K.damp(this.pos.y, K.groundY(this.pos.x, this.pos.z), 10, dt);
    this.speed = sp;
    const wasWater = this.inWater;
    this.inWater = K.inRiver(this.pos.x, this.pos.z);
    if (this.inWater && !wasWater) K.fx.splash(this.pos.x, MAP.riverY, this.pos.z, 8);
    if (sp > 2) this.smash(260);
    this.aimPitch = K.damp(this.aimPitch, K.clamp(-inp.camPitch, -0.62, 0.55), 8, dt);

    // ---- 步态 ----
    const sn = K.clamp(sp / 18, 0, 1.5);
    const prevPh = this.phase;
    this.phase += sp * dt / 15;
    const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    if (sn > 0.15) {
      if (Math.floor((prevPh - Math.PI / 2) / Math.PI) !== Math.floor((ph - Math.PI / 2) / Math.PI)) this.step(sn);
    }
    const turn = K.clamp(K.angDiff(prevHd, this.hd) / Math.max(dt, 1e-3), -3, 3);
    this.tailLag = K.damp(this.tailLag, turn * 0.12 + (this.vel.x * Math.cos(this.hd) - this.vel.z * Math.sin(this.hd)) * 0.012, 3, dt);

    // ---- 姿态 ----
    let lean = 0.22 + 0.07 * sn - this.aimPitch * 0.28 + Math.sin(t * 1.4) * 0.012;
    let twist = -s * 0.1 * sn, hipRoll = s * 0.05 * sn;
    let aLx = -0.15 + s * 0.32 * sn, aRx = -0.15 - s * 0.32 * sn, eL = -0.55 - 0.15 * sn, eR = eL;
    let aLz = 0.12, aRz = -0.12;
    let tL = -0.6 + 0.6 * s * Math.min(1, sn), tR = -0.6 - 0.6 * s * Math.min(1, sn);
    let kL = 1.2 + 0.75 * Math.max(0, c) * Math.min(1, sn), kR = 1.2 + 0.75 * Math.max(0, -c) * Math.min(1, sn);
    let jaw = 0.05 + Math.max(0, Math.sin(t * 1.4)) * 0.03, neckX = 0.35, headX = -0.3 + this.aimPitch * 0.45;
    let tailX0 = -0.86, tailCurl = 0.14, tailYaw = 0, glowT = 0.12, spin = 0, crouch = 0;
    this.spinA = 0;

    if (act) {
      act.t += dt;
      const u = act.t / act.dur;
      if (act.type === 'punch') {
        const arm = act.side > 0 ? P.armR : P.armL, sgn = act.side;   // 侧向：+1 = 右手（-x）
        const th = act.tHit, pre = th * 0.5;
        let ax, el, tw, ln;
        if (act.t < pre) { const q = act.t / pre; ax = K.lerp(-0.15, 1.0, q); el = K.lerp(-0.55, -1.7, q); tw = K.lerp(0, 0.42 * sgn, q); ln = lean - 0.1 * q; }
        else if (act.t < th) { const q = (act.t - pre) / (th - pre); ax = K.lerp(1.0, -1.75, q * q); el = K.lerp(-1.7, -0.1, q); tw = K.lerp(0.42 * sgn, -0.45 * sgn, q); ln = lean + 0.26 * q; }
        else { const q = K.clamp((act.t - th) / (act.dur - th), 0, 1); ax = K.lerp(-1.75, -0.15, q); el = K.lerp(-0.1, -0.55, q); tw = K.lerp(-0.45 * sgn, 0, q); ln = lean + 0.26 * (1 - q); }
        if (act.side > 0) { aRx = ax; eR = el; } else { aLx = ax; eL = el; }
        if (act.heavy) {    // 双拳重锤
          const q = act.t < th ? act.t / th : 1 - K.clamp((act.t - th) / (act.dur - th), 0, 1);
          aLx = aRx = act.t < th ? K.lerp(-0.15, -2.9, Math.min(1, q * 1.3)) : K.lerp(-1.3, -2.9, q);
          eL = eR = -0.3; ln = act.t < th ? lean - 0.3 * q : lean + 0.5 * q;
          if (act.t >= th && act.t < th + 0.12) { aLx = aRx = K.lerp(-2.9, -1.3, (act.t - th) / 0.12); ln = lean + 0.5; }
        }
        twist += tw; lean = ln;
        if (!act.fired && act.t >= th) { act.fired = true; this.punchHit(act); }
      } else if (act.type === 'whip') {
        const a = act.t;
        if (a < act.tHit) { const q = a / act.tHit; crouch = q * 3; tailYaw = 0.11 * q; tailX0 = K.lerp(-0.86, -0.25, q); lean += 0.2 * q; }
        else if (a < act.tEnd) {
          const q = (a - act.tHit) / (act.tEnd - act.tHit), e = q * q * (3 - 2 * q);
          spin = e * Math.PI * 2 * 1.12; tailYaw = 0.11 * (1 - e); tailX0 = -0.22; tailCurl = 0.02; crouch = 3 * (1 - e); lean += 0.2;
          aLx = aRx = -0.9; aLz = 0.7; aRz = -0.7;
          this.whipHit(act, dt);
        } else { const q = (a - act.tEnd) / (act.dur - act.tEnd); tailX0 = K.lerp(-0.22, -0.86, q); tailCurl = K.lerp(0.02, 0.14, q); }
      } else if (act.type === 'sonic') {
        const a = act.t, th = act.tHit;
        if (a < th) {
          const q = a / th;
          lean = K.lerp(lean, -0.2, q); headX = K.lerp(headX, -0.75, q); jaw = 0.15 + 0.5 * q; glowT = 0.3 + 3.4 * q * q; neckX = 0.2;
          aLx = aRx = -0.5 * q; aLz = 0.5 * q; aRz = -0.5 * q;
          if (K.R() < 0.9) {
            this.mouthPos(_mv);
            const ang = K.R() * 6.28, el = K.R() * 2 - 1, rr = 9 + K.R() * 10, dx = Math.cos(ang) * Math.sqrt(1 - el * el), dy = el, dz = Math.sin(ang) * Math.sqrt(1 - el * el);
            K.fx.addSys.spawn(_mv.x + dx * rr, _mv.y + dy * rr, _mv.z + dz * rr, -dx * rr * 3.2, -dy * rr * 3.2, -dz * rr * 3.2, 0.3, 1.6, 0.4, 0.4, 0.9, 1, 0.9, 3, 0, 0, 0.4);
          }
        } else {
          const q = K.clamp((a - th) / (act.dur - th), 0, 1);
          lean = K.lerp(0.42, lean, q); headX = K.lerp(0.1, headX, q); jaw = K.lerp(0.95, 0.05, q); glowT = K.lerp(3.7, 0.3, q);
          if (!act.fired) { act.fired = true; this.fireBomb(); }
        }
      } else if (act.type === 'stomp') {
        const a = act.t, th = act.tHit;
        if (a < th) { const q = a / th; tR = K.lerp(-0.6, -1.45, q); kR = K.lerp(1.2, 1.9, q); aLx = aRx = K.lerp(-0.15, -1.2, q); lean -= 0.12 * q; }
        else { const q = K.clamp((a - th) / (act.dur - th), 0, 1); tR = K.lerp(-0.35, -0.6, q); kR = K.lerp(1.0, 1.2, q); aLx = aRx = K.lerp(-0.6, -0.15, q); lean += 0.3 * (1 - q); crouch = 2.5 * (1 - q); }
        if (!act.fired && a >= th) { act.fired = true; this.stompHit(); }
      } else if (act.type === 'roar') {
        const q = act.t < 0.2 ? act.t / 0.2 : 1 - K.clamp((act.t - 1.1) / 0.4, 0, 1);
        lean = K.lerp(lean, 0.42, q); headX = K.lerp(headX, -0.6, q); jaw = K.lerp(jaw, 0.9, q); aLz = K.lerp(0.12, 1.0, q); aRz = -aLz; aLx = aRx = K.lerp(-0.15, -0.5, q); glowT = 0.3 + 1.6 * q; neckX = 0.2;
        if (!act.fired && act.t >= act.tHit) { act.fired = true; this.roarHit(); }
      }
      if (act.t >= act.dur) { this.act = null; this.spinA = 0; }
    }

    // ---- 应用姿态 ----
    P.spine.rotation.set(lean, twist, 0);
    P.hips.rotation.z = hipRoll;
    P.legL.hip.rotation.x = tL; P.legL.knee.rotation.x = kL; P.legL.ankle.rotation.x = -(tL + kL);
    P.legR.hip.rotation.x = tR; P.legR.knee.rotation.x = kR; P.legR.ankle.rotation.x = -(tR + kR);
    // 髋部高度：让较低的那只脚踩在地上
    const hL = 10 * Math.cos(tL) + 9 * Math.cos(tL + kL) + 3.7, hR = 10 * Math.cos(tR) + 9 * Math.cos(tR + kR) + 3.7;
    P.hips.position.y = Math.max(hL, hR) + 2.5 - crouch + Math.sin(t * 1.4) * 0.12;
    P.armL.sh.rotation.set(aLx, 0, aLz); P.armL.el.rotation.x = eL;
    P.armR.sh.rotation.set(aRx, 0, aRz); P.armR.el.rotation.x = eR;
    P.neck.rotation.x = neckX; P.head.rotation.x = headX; P.jaw.rotation.x = jaw;
    P.chest.scale.set(9.6 * (1 + Math.sin(t * 1.4) * 0.012), 8, 8.6 * (1 + Math.sin(t * 1.4) * 0.02));
    for (let i = 0; i < 16; i++) {
      const g = P.tail[i].g;
      g.rotation.y = tailYaw + this.tailLag * (0.4 + i * 0.07) + 0.07 * Math.sin(t * 1.2 - i * 0.42) + 0.05 * Math.sin(ph - i * 0.3) * Math.min(1, sn);
      g.rotation.x = i === 0 ? tailX0 : tailCurl + (i > 9 ? 0.035 : 0);
    }
    this.glow = K.damp(this.glow, glowT, glowT > this.glow ? 14 : 2.2, dt);
    this.plateMat.emissiveIntensity = this.glow;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.hd + spin;
    this.spinA = spin;

    // ---- 光晕 ----
    this.worldOf(P.head, _mv);
    const hq = P.head.getWorldQuaternion(_mq);
    for (let i = 0; i < 2; i++) {
      _mv2.set(i ? -3.4 : 3.4, 2.1, 4.8).applyQuaternion(hq).add(_mv);
      K.fx.sprites.set(this.haloEye[i], _mv2.x, _mv2.y, _mv2.z, 5, 1, 0.65, 0.15, 0.85);
    }
    this.mouthPos(_mv);
    const mg = K.clamp((this.glow - 0.5) / 3, 0, 1);
    K.fx.sprites.set(this.haloMouth, _mv.x, _mv.y, _mv.z, 6 + mg * 34, 0.4, 0.92, 1, mg * 0.95);
    this.worldOf(P.spine, _mv);
    K.fx.sprites.set(this.haloBack, _mv.x - Math.sin(this.hd) * 9, _mv.y + 14, _mv.z - Math.cos(this.hd) * 9, 46, 0.2, 0.8, 1, K.clamp((this.glow - 0.3) * 0.22, 0, 0.7));

    this.updateBombs(dt);
  },

  step(sn) {
    const P = this.parts, side = Math.floor((this.phase - Math.PI / 2) / Math.PI) & 1 ? P.legR : P.legL;
    this.worldOf(side.ankle, _mv);
    const x = _mv.x, y = K.groundY(_mv.x, _mv.z), z = _mv.z;
    K.audio.step(0.7 + sn * 0.3);
    K.game.shake(0.16 + sn * 0.14);
    K.fx.dustRing(x, y, z, 9, 4, 8);
    K.fx.dustCloud(x, y + 1, z, 5, 4);
    if (K.inRiver(x, z)) { K.fx.splash(x, MAP.riverY, z, 7); K.audio.splash(0.8); }
    K.world.hitSphere(x, y + 2, z, 8, 230, 0, 1, 0, 16, 30);
    K.props.blast(x, y, z, 9, 200, 0, 1, 0);
    K.birds.scare(x, y, z, 60);
  },

  punchHit(a) {
    this.aimDir(_mv);
    const base = this.chestPos(_mv2);
    const cx = base.x + _mv.x * 25, cy = base.y - 2 + _mv.y * 25, cz = base.z + _mv.z * 25;
    const heavy = a.heavy;
    K.world.hitSphere(cx, cy, cz, heavy ? 16 : 11.5, heavy ? 800 : 580, _mv.x, _mv.y * 0.5 + 0.1, _mv.z, heavy ? 46 : 38, heavy ? 320 : 220);
    K.props.blast(cx, cy, cz, heavy ? 24 : 16, 600, _mv.x, 0.2, _mv.z);
    K.helis.blast(cx, cy, cz, heavy ? 22 : 15);
    K.birds.scare(cx, cy, cz, 120);
    K.audio.punch(); if (K.R() < 0.5) K.audio.glass();
    K.game.shake(heavy ? 0.75 : 0.5);
    K.fx.ring(cx, cy, cz, _mv.x, _mv.y, _mv.z, 3, heavy ? 34 : 22, 0.35, 1, 0.9, 0.75, 0.75, 0.2);
    K.fx.dustCloud(cx, cy, cz, heavy ? 12 : 8, 4);
    K.fx.addSys.spawn(cx, cy, cz, 0, 0, 0, 0.16, heavy ? 30 : 20, heavy ? 60 : 40, 1, 0.85, 0.6, 0.7, 3, 0, 0, 0.01);
    if (heavy) { K.fx.dustRing(this.pos.x, this.pos.y, this.pos.z, 26, 4, 18); K.game.slowmo(0.3, 0.25); }
  },
  whipHit(a, dt) {
    const P = this.parts, spin = this.spinA;
    for (let i = 2; i < 16; i += 2) {
      this.worldOf(P.tail[i].g, _mv);
      _mv2.set(-Math.cos(this.hd + spin), 0.12, Math.sin(this.hd + spin));   // 切向（甩动方向）
      if (a.f % 2 === 0) {
        K.world.hitSphere(_mv.x, _mv.y, _mv.z, 7, 400, _mv2.x, 0.15, _mv2.z, 50, 26);
        K.props.blast(_mv.x, _mv.y, _mv.z, 11, 520, _mv2.x, 0.3, _mv2.z);
      }
      K.helis.blast(_mv.x, _mv.y, _mv.z, 11);
    }
    a.f = (a.f || 0) + 1;
    this.worldOf(P.tail[10].g, _mv);
    if (K.R() < 0.5) K.fx.addSys.spawn(_mv.x, _mv.y, _mv.z, 0, 0, 0, 0.25, 9, 20, 1, 0.75, 0.45, 0.35, 3, 0, 0, 0.01);
    if (!a.fired) { a.fired = true; K.audio.punch(); K.game.shake(0.4); }
    K.game.shake(0.1);
  },
  stompHit() {
    this.worldOf(this.parts.legR.ankle, _mv);
    const x = _mv.x, y = K.groundY(x, _mv.z), z = _mv.z;
    K.world.hitSphere(x, y + 3, z, 22, 700, 0, 1, 0, 40, 260);
    K.props.blast(x, y, z, 40, 700, 0, 1, 0);
    K.birds.scare(x, y, z, 150);
    K.fx.ring(x, y + 0.6, z, 0, 1, 0, 6, 62, 0.6, 1, 0.85, 0.65, 0.8, 0.14);
    K.fx.dustRing(x, y, z, 30, 4, 26);
    K.audio.punch(); K.audio.boom(12);
    K.game.shake(0.9);
  },
  roarHit() {
    K.audio.roar();
    K.game.shake(0.55);
    const c = this.chestPos(_mv2);
    K.world.hitSphere(c.x, c.y, c.z, 78, 62, 0, 0, 0, 14, 60);
    K.fx.ring(c.x, c.y + 6, c.z, Math.sin(this.hd), 0.1, Math.cos(this.hd), 6, 90, 0.9, 0.6, 0.9, 1, 0.55, 0.1);
    K.fx.ring(c.x, c.y + 6, c.z, Math.sin(this.hd), 0.1, Math.cos(this.hd), 2, 60, 0.7, 0.6, 0.9, 1, 0.4, 0.1);
    K.audio.glass();
    K.birds.scare(c.x, c.y, c.z, 300); K.helis.scare();
  },
  fireBomb() {
    const b = this.bombs.find(q => !q.active); if (!b) return;
    this.aimDir(_mv);
    const m = this.mouthPos(_mv2);
    b.active = true; b.life = 3.2; b.t = 0; b.pos.copy(m); b.vel.copy(_mv).multiplyScalar(125);
    b.g.visible = true; b.g.position.copy(m);
    K.audio.sonic();
    K.game.shake(0.7);
    K.fx.ring(m.x, m.y, m.z, _mv.x, _mv.y, _mv.z, 3, 30, 0.45, 0.45, 0.92, 1, 0.9, 0.16);
    K.fx.ring(m.x, m.y, m.z, _mv.x, _mv.y, _mv.z, 2, 18, 0.35, 0.7, 0.97, 1, 0.9, 0.22);
    K.fx.addSys.spawn(m.x, m.y, m.z, 0, 0, 0, 0.2, 30, 80, 0.6, 0.95, 1, 0.9, 3, 0, 0, 0.01);
    for (let i = 0; i < 16; i++) K.fx.addSys.spawn(m.x, m.y, m.z, _mv.x * 40 + (K.R() - 0.5) * 40, _mv.y * 40 + (K.R() - 0.5) * 40, _mv.z * 40 + (K.R() - 0.5) * 40, 0.4 + K.R() * 0.4, 5, 12, 0.4, 0.9, 1, 0.8, 3, 0, 3, 0.05);
  },
  updateBombs(dt) {
    for (const b of this.bombs) {
      if (!b.active) continue;
      b.life -= dt; b.t += dt;
      const stepN = 3;
      let hit = false;
      for (let q = 0; q < stepN && !hit; q++) {
        b.pos.addScaledVector(b.vel, dt / stepN);
        if (b.pos.y < K.groundY(b.pos.x, b.pos.z) + 1 || (b.pos.y > 1 && K.world.bodyAt(b.pos.x, b.pos.y, b.pos.z))) hit = true;
      }
      const pulse = 1 + Math.sin(b.t * 40) * 0.18;
      b.g.position.copy(b.pos); b.mesh.scale.setScalar(4.2 * pulse); b.s.scale.setScalar(9 * pulse);
      K.fx.sprites.set(b.halo, b.pos.x, b.pos.y, b.pos.z, 60 * pulse, 0.35, 0.9, 1, 0.9);
      K.fx.addSys.spawn(b.pos.x, b.pos.y, b.pos.z, (K.R() - 0.5) * 10, (K.R() - 0.5) * 10, (K.R() - 0.5) * 10, 0.5 + K.R() * 0.4, 9, 2, 0.35, 0.85, 1, 0.7, 3, 0, 2, 0.05);
      K.fx.addSys.spawn(b.pos.x, b.pos.y, b.pos.z, 0, 0, 0, 0.1, 22, 8, 0.6, 0.95, 1, 0.6, 3, 0, 0, 0.01);
      b.rt = (b.rt || 0) - dt;
      if (b.rt <= 0) { b.rt = 0.07; const d = _mv.copy(b.vel).normalize(); K.fx.ring(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, 3, 15, 0.4, 0.45, 0.92, 1, 0.6, 0.14); }
      if (hit || b.life <= 0) {
        b.active = false; b.g.visible = false; K.fx.sprites.hide(b.halo);
        const p = b.pos;
        K.game.explode(p.x, p.y, p.z, 26, 920, 0, 0.6, 0, true);
        K.game.later(0.13, () => {
          K.world.hitSphere(p.x, p.y, p.z, 40, 72, 0, 0.5, 0, 40, 90);
          K.fx.ring(p.x, p.y, p.z, 0, 1, 0, 10, 95, 0.8, 0.45, 0.9, 1, 0.7, 0.08);
          K.fx.dustRing(p.x, K.groundY(p.x, p.z), p.z, 44, 4, 30);
        });
      }
    }
  },
  reset() {
    this.pos.set(-70, 0, 36); this.pos.y = K.groundY(-70, 36); this.hd = Math.PI / 2; this.vel.set(0, 0, 0); this.act = null; this.comboN = 0;
    for (const b of this.bombs) { b.active = false; b.g.visible = false; K.fx.sprites.hide(b.halo); }
  },
});
const _mv = new THREE.Vector3(), _mv2 = new THREE.Vector3(), _mv3 = new THREE.Vector3(), _mq = new THREE.Quaternion();
