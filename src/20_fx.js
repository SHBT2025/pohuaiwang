// ============================================================
// 特效：软粒子（尘土/烟/火/水花）、冲击波环、常驻光晕
// 粒子画在独立通道里：着色器里手动与场景深度比较（遮挡 + 贴地柔化），输出预乘 alpha
// ============================================================
function makeAtlas() {
  const S = 512, T = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const R = K.rng(77);
  const blob = (ox, oy, x, y, r, a, dark) => {
    const g = c.createRadialGradient(ox + x, oy + y, 0, ox + x, oy + y, r);
    g.addColorStop(0, dark ? `rgba(40,36,34,${a})` : `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, dark ? `rgba(60,56,54,${a * 0.45})` : `rgba(255,255,255,${a * 0.42})`);
    g.addColorStop(1, dark ? 'rgba(60,56,54,0)' : 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(ox + x, oy + y, r, 0, 6.2832); c.fill();
  };
  // 0 尘土（画布下半左）
  let ox = 0, oy = T;
  for (let i = 0; i < 30; i++) { const a = R() * 6.28, d = R() * 56; blob(ox, oy, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 30 + R() * 46, 0.15 + R() * 0.16, false); }
  for (let i = 0; i < 12; i++) { const a = R() * 6.28, d = R() * 62; blob(ox, oy, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 18 + R() * 30, 0.12, true); }
  // 1 烟团（画布下半右）
  ox = T;
  for (let i = 0; i < 40; i++) { const a = R() * 6.28, d = R() * 62; blob(ox, oy, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 24 + R() * 40, 0.13 + R() * 0.2, false); }
  for (let i = 0; i < 22; i++) { const a = R() * 6.28, d = 18 + R() * 64; blob(ox, oy, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 14 + R() * 30, 0.18, true); }
  // 2 火焰（画布上半左）
  ox = 0; oy = 0;
  for (let i = 0; i < 18; i++) { const a = R() * 6.28, d = R() * 40; blob(ox, oy, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 30 + R() * 46, 0.2 + R() * 0.25, false); }
  blob(ox, oy, 128, 128, 70, 0.55, false);
  // 3 光核（画布上半右）
  ox = T;
  blob(ox, oy, 128, 128, 126, 0.35, false);
  blob(ox, oy, 128, 128, 60, 0.7, false);
  blob(ox, oy, 128, 128, 22, 1, false);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// 所有特效材质共享的 uniform（场景深度、分辨率、相机裁剪面、太阳方向）
const FXU = {
  tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.5 }, uFar: { value: 7000 },
  uSunV: { value: new THREE.Vector3(0, 1, 0) },
};
K.FXU = FXU;
const DEPTH_GLSL = `
uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar;
float sceneFade(float soft){
  float sd = texture2D(tDepth, gl_FragCoord.xy / uRes).r;
  float zs = uNear * uFar / (uFar - sd * (uFar - uNear)), zf = uNear * uFar / (uFar - gl_FragCoord.z * (uFar - uNear));
  if (zf > zs + 0.03) discard;
  return soft > 0.0 ? clamp((zs - zf) / soft, 0.0, 1.0) : 1.0;
}`;
const PREMUL = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

const PVERT = `
attribute vec3 iPos; attribute vec4 iCol; attribute vec3 iSRT;
uniform float uFogDensity;
varying vec2 vUv; varying vec2 vUvL; varying vec4 vCol; varying float vFog;
void main(){
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  float cs = cos(iSRT.y), sn = sin(iSRT.y);
  vec2 p = position.xy;
  mv.xy += vec2(p.x*cs - p.y*sn, p.x*sn + p.y*cs) * iSRT.x;
  gl_Position = projectionMatrix * mv;
  float t = floor(iSRT.z + 0.5);
  vUvL = uv;
  vUv = (uv + vec2(mod(t, 2.0), floor(t*0.5))) * 0.5;
  vCol = iCol;
  float d = length(mv.xyz);
  vFog = 1.0 - exp(-uFogDensity*uFogDensity*d*d);
}`;
const PFRAG = `
uniform sampler2D map; uniform vec3 uFogColor; uniform vec3 uSunV; uniform float uSoft;
varying vec2 vUv; varying vec2 vUvL; varying vec4 vCol; varying float vFog;
${DEPTH_GLSL}
void main(){
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a * sceneFade(uSoft);
  if (a < 0.003) discard;
  vec3 c = vCol.rgb * t.rgb;
#ifdef ADDITIVE
  gl_FragColor = vec4(c * a * (1.0 - vFog), 0.0);
#else
  // 用贴图自身的明暗当法线，给尘土一个受光面
  vec3 nrm = normalize(vec3(vUvL * 2.0 - 1.0, 0.8));
  float lit = 0.58 + 0.55 * clamp(dot(nrm, uSunV) * 0.5 + 0.5, 0.0, 1.0);
  c = mix(c * lit, uFogColor, vFog);
  gl_FragColor = vec4(c * a, a);
#endif
}`;
function particleMaterial(atlas, additive) {
  return new THREE.ShaderMaterial(Object.assign({
    uniforms: { map: { value: atlas }, uFogColor: { value: new THREE.Vector3(0.8, 0.6, 0.5) }, uFogDensity: { value: 0.0016 }, uSoft: { value: additive ? 0 : 7 }, tDepth: FXU.tDepth, uRes: FXU.uRes, uNear: FXU.uNear, uFar: FXU.uFar, uSunV: FXU.uSunV },
    vertexShader: PVERT, fragmentShader: PFRAG, defines: additive ? { ADDITIVE: 1 } : {},
  }, PREMUL));
}
function quadGeometry(max) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aSRT = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', aPos); g.setAttribute('iCol', aCol); g.setAttribute('iSRT', aSRT);
  g.instanceCount = 0;
  return { g, aPos, aCol, aSRT };
}

class Particles {
  constructor(max, additive, atlas) {
    this.max = max; this.head = 0;
    this.px = new Float32Array(max); this.py = new Float32Array(max); this.pz = new Float32Array(max);
    this.vx = new Float32Array(max); this.vy = new Float32Array(max); this.vz = new Float32Array(max);
    this.life = new Float32Array(max); this.ml = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.cr = new Float32Array(max); this.cg = new Float32Array(max); this.cb = new Float32Array(max); this.ca = new Float32Array(max);
    this.rot = new Float32Array(max); this.rv = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    this.tex = new Float32Array(max); this.fin = new Float32Array(max);
    const q = quadGeometry(max); this.geo = q.g; this.aPos = q.aPos; this.aCol = q.aCol; this.aSRT = q.aSRT;
    this.mat = particleMaterial(atlas, additive);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.layers.set(1);
    K.scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, tex, grav, drag, fin) {
    const i = this.head; this.head = (i + 1) % this.max;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.ml[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.cr[i] = r; this.cg[i] = g; this.cb[i] = b; this.ca[i] = a; this.tex[i] = tex;
    this.grav[i] = grav || 0; this.drag[i] = drag || 0; this.fin[i] = fin === undefined ? 0.12 : fin;
    this.rot[i] = K.R() * 6.28; this.rv[i] = (K.R() - 0.5) * 1.2;
  }
  update(dt) {
    const max = this.max, P = this.aPos.array, C = this.aCol.array, S = this.aSRT.array;
    let n = 0;
    for (let i = 0; i < max; i++) {
      let l = this.life[i]; if (l <= 0) continue;
      l -= dt; this.life[i] = l; if (l <= 0) continue;
      const t = 1 - l / this.ml[i], dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vx[i] *= dr; this.vy[i] = this.vy[i] * dr - this.grav[i] * dt; this.vz[i] *= dr;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      this.rot[i] += this.rv[i] * dt;
      const e = 1 - (1 - t) * (1 - t);
      const fade = t < this.fin[i] ? t / this.fin[i] : 1 - (t - this.fin[i]) / (1 - this.fin[i]);
      const o = n * 3, c = n * 4;
      P[o] = this.px[i]; P[o + 1] = this.py[i]; P[o + 2] = this.pz[i];
      C[c] = this.cr[i]; C[c + 1] = this.cg[i]; C[c + 2] = this.cb[i]; C[c + 3] = this.ca[i] * fade;
      S[o] = this.s0[i] + (this.s1[i] - this.s0[i]) * e; S[o + 1] = this.rot[i]; S[o + 2] = this.tex[i];
      n++;
    }
    this.geo.instanceCount = n;
    if (n) { this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSRT.needsUpdate = true; }
  }
  clear() { this.life.fill(0); this.geo.instanceCount = 0; }
}

// 常驻光晕（路灯、霓虹、怪兽背鳍等），按索引增删改
class SpriteBatch {
  constructor(max, atlas) {
    this.max = max; this.n = 0;
    this.x = new Float32Array(max); this.y = new Float32Array(max); this.z = new Float32Array(max);
    this.s = new Float32Array(max); this.r = new Float32Array(max); this.g = new Float32Array(max); this.b = new Float32Array(max); this.a = new Float32Array(max);
    const q = quadGeometry(max); this.geo = q.g; this.aPos = q.aPos; this.aCol = q.aCol; this.aSRT = q.aSRT;
    this.mesh = new THREE.Mesh(this.geo, particleMaterial(atlas, true));
    this.mesh.frustumCulled = false; this.mesh.layers.set(1);
    K.scene.add(this.mesh);
  }
  add(x, y, z, s, r, g, b, a) {
    const i = this.n++; if (i >= this.max) { this.n = this.max; return this.max - 1; }
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.s[i] = s; this.r[i] = r; this.g[i] = g; this.b[i] = b; this.a[i] = a;
    return i;
  }
  set(i, x, y, z, s, r, g, b, a) { this.x[i] = x; this.y[i] = y; this.z[i] = z; this.s[i] = s; this.r[i] = r; this.g[i] = g; this.b[i] = b; this.a[i] = a; }
  move(i, x, y, z) { this.x[i] = x; this.y[i] = y; this.z[i] = z; }
  hide(i) { this.a[i] = 0; }
  commit(fogD, fogC) {
    const P = this.aPos.array, C = this.aCol.array, S = this.aSRT.array, n = this.n;
    for (let i = 0; i < n; i++) {
      const o = i * 3, c = i * 4;
      P[o] = this.x[i]; P[o + 1] = this.y[i]; P[o + 2] = this.z[i];
      C[c] = this.r[i]; C[c + 1] = this.g[i]; C[c + 2] = this.b[i]; C[c + 3] = this.a[i];
      S[o] = this.s[i]; S[o + 1] = 0; S[o + 2] = 3;
    }
    this.geo.instanceCount = n;
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSRT.needsUpdate = true;
    this.mesh.material.uniforms.uFogDensity.value = fogD;
    this.mesh.material.uniforms.uFogColor.value.set(fogC[0], fogC[1], fogC[2]);
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

// 冲击波环
const RVERT = `varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const RFRAG = `uniform vec3 uColor; uniform float uAlpha; uniform float uInner; varying vec2 vUv;
${DEPTH_GLSL}
void main(){ float r = length(vUv); if (r > 1.0) discard;
  float a = smoothstep(uInner - 0.03, uInner + 0.03, r) * (1.0 - smoothstep(0.9, 1.0, r));
  a += 0.10 * (1.0 - smoothstep(0.0, uInner, r)) * step(r, uInner);
  a *= uAlpha * sceneFade(0.0);
  gl_FragColor = vec4(uColor * a, 0.0); }`;

const FX = (K.fx = {
  dustSys: null, addSys: null, sprites: null, rings: [], ringI: 0,
  init(fogColorSrgb, fogDensity) {
    const atlas = makeAtlas();
    this.dustSys = new Particles(5200, false, atlas);
    this.addSys = new Particles(2600, true, atlas);
    for (const s of [this.dustSys, this.addSys]) { s.mat.uniforms.uFogDensity.value = fogDensity; s.mat.uniforms.uFogColor.value.set(fogColorSrgb[0], fogColorSrgb[1], fogColorSrgb[2]); }
    this.sprites = new SpriteBatch(900, atlas);
    this.fogC = fogColorSrgb; this.fogD = fogDensity;
    const plane = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(plane, new THREE.ShaderMaterial(Object.assign({
        uniforms: { uColor: { value: new THREE.Vector3(1, 1, 1) }, uAlpha: { value: 0 }, uInner: { value: 0.8 }, tDepth: FXU.tDepth, uRes: FXU.uRes, uNear: FXU.uNear, uFar: FXU.uFar },
        vertexShader: RVERT, fragmentShader: RFRAG, side: THREE.DoubleSide,
      }, PREMUL)));
      m.visible = false; m.frustumCulled = false; m.layers.set(1);
      K.scene.add(m);
      this.rings.push({ mesh: m, life: 0, ml: 1, r0: 1, r1: 2, a: 1, w: 0.2 });
    }
  },
  // 单团尘土
  dust(x, y, z, m, size, alpha) {
    const c = K.MAT_DUST[m] || K.MAT_DUST[4];
    this.dustSys.spawn(x, y, z, (K.R() - 0.5) * 5, 0.6 + K.R() * 2.4, (K.R() - 0.5) * 5,
      1.6 + K.R() * 2.0, size * 2.4, size * (5.5 + K.R() * 3.5), c[0] * 0.86, c[1] * 0.84, c[2] * 0.82, 0.36 * alpha, 0, -0.4, 1.6);
  },
  dustCloud(x, y, z, radius, m) {
    const c = K.MAT_DUST[m] || K.MAT_DUST[4];
    const n = Math.round(K.clamp(radius * 1.5, 6, 34));
    for (let i = 0; i < n; i++) {
      const a = K.R() * 6.28, d = K.R() * radius * 0.8, s = 3 + radius * 0.55;
      this.dustSys.spawn(x + Math.cos(a) * d, y + K.R() * radius * 0.4, z + Math.sin(a) * d,
        Math.cos(a) * (1 + K.R() * 3), 1 + K.R() * 3, Math.sin(a) * (1 + K.R() * 3),
        2.6 + K.R() * 3.2, s, s * (2.4 + K.R()), c[0] * 0.84, c[1] * 0.82, c[2] * 0.8, 0.32 + K.R() * 0.18, 1, -0.3, 1.3);
    }
  },
  // 贴地扩散的尘环
  dustRing(x, y, z, radius, m, n) {
    const c = K.MAT_DUST[m] || K.MAT_DUST[4];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + K.R() * 0.3, sp = radius * (0.9 + K.R() * 0.5);
      this.dustSys.spawn(x + Math.cos(a) * 2, y + 1 + K.R() * 2, z + Math.sin(a) * 2, Math.cos(a) * sp, 1 + K.R() * 3, Math.sin(a) * sp,
        1.8 + K.R() * 1.8, radius * 0.25, radius * 0.9, c[0] * 0.82, c[1] * 0.8, c[2] * 0.78, 0.36, 1, -0.2, 2.2);
    }
  },
  splash(x, y, z, size) {
    const n = Math.round(5 + size * 3);
    for (let i = 0; i < n; i++) {
      const a = K.R() * 6.28, sp = (3 + K.R() * 8) * Math.sqrt(size);
      this.dustSys.spawn(x, y + 0.3, z, Math.cos(a) * sp, (7 + K.R() * 12) * Math.sqrt(size * 0.6), Math.sin(a) * sp,
        0.9 + K.R() * 0.9, 1.2 + size * 0.5, 2.5 + size * 1.4, 0.92, 0.96, 1.0, 0.6, 1, 22, 0.6, 0.05);
    }
  },
  smoke(x, y, z, size, dark, life) {
    const d = dark ? 0.1 : 0.36;
    this.dustSys.spawn(x, y, z, (K.R() - 0.5) * 2, 3 + K.R() * 4, (K.R() - 0.5) * 2,
      life || 3 + K.R() * 2, size, size * 3.4, d, d * 0.96, d * 0.94, dark ? 0.55 : 0.32, 1, -0.6, 0.5);
  },
  fire(x, y, z, size) {
    this.addSys.spawn(x, y, z, (K.R() - 0.5) * 3, 3 + K.R() * 5, (K.R() - 0.5) * 3, 0.45 + K.R() * 0.5, size, size * 0.4,
      1, 0.5 + K.R() * 0.3, 0.12, 0.75, 2, -2, 1.2, 0.1);
  },
  explosion(x, y, z, r) {
    const A = this.addSys, S = this.dustSys;
    A.spawn(x, y, z, 0, 0, 0, 0.22, r * 3.5, r * 7, 1, 0.93, 0.75, 0.9, 3, 0, 0, 0.01);
    for (let i = 0; i < 14; i++) {
      const a = K.R() * 6.28, e = K.R() * 1.4 - 0.2, sp = r * (0.5 + K.R());
      A.spawn(x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 2, Math.sin(a) * Math.cos(e) * sp,
        0.5 + K.R() * 0.5, r * 0.7, r * (1.8 + K.R()), 1, 0.45 + K.R() * 0.3, 0.1, 0.85, 2, -3, 2.2, 0.06);
    }
    for (let i = 0; i < 18; i++) {
      const a = K.R() * 6.28, e = K.R() * 1.5, sp = r * (1.4 + K.R() * 2.2);
      A.spawn(x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp,
        0.6 + K.R() * 0.9, 1.2 + r * 0.06, 0.3, 1, 0.8, 0.4, 1, 3, 16, 0.4, 0.02);
    }
    for (let i = 0; i < 14; i++) {
      const a = K.R() * 6.28, d = K.R() * r * 0.6, dk = 0.07 + K.R() * 0.1;
      S.spawn(x + Math.cos(a) * d, y + K.R() * r * 0.4, z + Math.sin(a) * d, Math.cos(a) * 4, 3 + K.R() * 6, Math.sin(a) * 4,
        2.8 + K.R() * 3, r * 0.8, r * 2.8, dk, dk, dk, 0.6, 1, -0.5, 1.0, 0.15);
    }
    this.ring(x, y, z, 0, 1, 0, r * 0.5, r * 3.4, 0.55, 1, 0.85, 0.6, 0.7, 0.18);
  },
  ring(x, y, z, nx, ny, nz, r0, r1, life, r, g, b, a, width) {
    const o = this.rings[this.ringI]; this.ringI = (this.ringI + 1) % this.rings.length;
    o.life = life; o.ml = life; o.r0 = r0; o.r1 = r1; o.a = a; o.w = width === undefined ? 0.16 : width;
    o.mesh.position.set(x, y, z);
    o.mesh.quaternion.setFromUnitVectors(_v.set(0, 0, 1), _v2.set(nx, ny, nz).normalize());
    o.mesh.material.uniforms.uColor.value.set(r, g, b);
    o.mesh.visible = true;
    return o;
  },
  update(dt) {
    this.dustSys.update(dt); this.addSys.update(dt);
    for (const o of this.rings) {
      if (o.life <= 0) continue;
      o.life -= dt;
      if (o.life <= 0) { o.mesh.visible = false; continue; }
      const t = 1 - o.life / o.ml, e = 1 - (1 - t) * (1 - t);
      const s = o.r0 + (o.r1 - o.r0) * e;
      o.mesh.scale.set(s, s, s);
      o.mesh.material.uniforms.uAlpha.value = o.a * (1 - t);
      o.mesh.material.uniforms.uInner.value = 1 - o.w * (1.3 - t * 0.5);
    }
  },
  clear() {
    this.dustSys.clear(); this.addSys.clear();
    for (const o of this.rings) { o.life = 0; o.mesh.visible = false; }
  },
});
