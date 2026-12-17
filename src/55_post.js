// ============================================================
// 渲染管线：平面反射（湿路面）→ 主通道（MSAA + 深度）→ 特效通道 → 环境光遮蔽 → 泛光 → 调色输出
// ============================================================
const FS_VERT = `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COMMON_GLSL = `
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
const AO_FRAG = `
uniform sampler2D tDepth; uniform vec2 uInvRes; uniform mat4 uProj; uniform mat4 uProjInv; uniform float uRadius;
varying vec2 vUv;
${COMMON_GLSL}
vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
void main(){
  float d0 = texture2D(tDepth, vUv).x;
  if (d0 > 0.99995) { gl_FragColor = vec4(1.0); return; }
  vec3 p = vpos(vUv);
  vec2 t = uInvRes;
  vec3 pr = vpos(vUv + vec2(t.x, 0.0)), pl = vpos(vUv - vec2(t.x, 0.0)), pu = vpos(vUv + vec2(0.0, t.y)), pd = vpos(vUv - vec2(0.0, t.y));
  vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl;
  vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;
  vec3 n = normalize(cross(dx, dy));
  vec3 tx = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); vec3 ty = cross(n, tx);
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = (float(i) + 0.5) / 12.0;
    float r = uRadius * sqrt(fi);
    float a = ang + float(i) * 2.3999632;
    vec3 sp = p + (tx * cos(a) + ty * sin(a)) * r + n * (0.12 + 0.5 * r * (1.0 - fi));
    vec4 o = uProj * vec4(sp, 1.0);
    vec3 q = vpos(o.xy / o.w * 0.5 + 0.5);
    vec3 dv = q - p; float dl = length(dv);
    occ += max(0.0, dot(n, dv / max(dl, 1e-4)) - 0.15) * smoothstep(uRadius * 1.6, uRadius * 0.4, dl);
  }
  gl_FragColor = vec4(1.0 - clamp(occ / 12.0 * 1.9, 0.0, 1.0));
}`;
const BLUR_FRAG = `
uniform sampler2D tAO; uniform sampler2D tDepth; uniform vec2 uDir; uniform float uNear; uniform float uFar;
varying vec2 vUv;
float lin(float d){ return uNear * uFar / (uFar - d * (uFar - uNear)); }
void main(){
  float c = texture2D(tAO, vUv).r, z0 = lin(texture2D(tDepth, vUv).x), sum = c, w = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 o = uDir * float(i);
    float s = texture2D(tAO, vUv + o).r, z = lin(texture2D(tDepth, vUv + o).x);
    float ww = exp(-float(i * i) / 6.0) * max(0.0, 1.0 - abs(z - z0) / (0.06 * z0 + 0.3));
    sum += s * ww; w += ww;
  }
  gl_FragColor = vec4(sum / w);
}`;
const PRE_FRAG = `
uniform sampler2D tMain; uniform sampler2D tFx; uniform sampler2D tAO; uniform float uAO; uniform float uThresh;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tMain, vUv).rgb * mix(1.0, texture2D(tAO, vUv).r, uAO);
  vec4 fx = texture2D(tFx, vUv); c = c * (1.0 - fx.a) + fx.rgb;
  float l = max(c.r, max(c.g, c.b));
  c *= max(0.0, l - uThresh) / max(l, 1e-4);
  gl_FragColor = vec4(min(c, vec3(30.0)), 1.0);
}`;
const DOWN_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;
const UP_FRAG = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  gl_FragColor = vec4(c / 16.0 * uGain, 1.0);
}`;
const FINAL_FRAG = `
uniform sampler2D tMain; uniform sampler2D tFx; uniform sampler2D tAO; uniform sampler2D tBloom;
uniform float uExposure; uniform float uBloom; uniform float uAO; uniform float uTime; uniform float uVig; uniform float uFlash;
varying vec2 vUv;
${COMMON_GLSL}
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  return clamp(O * RRTAndODTFit(I * (c / 0.6)), 0.0, 1.0);
}
void main(){
  vec3 c = texture2D(tMain, vUv).rgb * mix(1.0, texture2D(tAO, vUv).r, uAO);
  vec4 fx = texture2D(tFx, vUv); c = c * (1.0 - fx.a) + fx.rgb;
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c = aces(c * uExposure + uFlash);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.1);
  c = pow(max(c, 0.0), vec3(0.95));
  vec2 q = vUv - 0.5; c *= 1.0 - uVig * dot(q, q);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (ign(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const POST = (K.post = {
  r: null, scene: null, cam: null, w: 1, h: 1,
  msaa: 2, ao: true, bloom: true, refl: true, reflScale: 0.5,
  exposure: 1.0, reflU: { tRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 } },
  vcam: new THREE.PerspectiveCamera(),

  init(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.cam = camera;
    renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.fsMesh = new THREE.Mesh(g, null); this.fsMesh.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.fsMesh);
    const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false }, extra || {}));
    this.mAO = mk(AO_FRAG, { tDepth: { value: null }, uInvRes: { value: new THREE.Vector2() }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uRadius: { value: 2.6 } });
    this.mBlur = mk(BLUR_FRAG, { tAO: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uNear: { value: 0.5 }, uFar: { value: 7000 } });
    this.mPre = mk(PRE_FRAG, { tMain: { value: null }, tFx: { value: null }, tAO: { value: null }, uAO: { value: 1 }, uThresh: { value: 2.6 } });
    this.mDown = mk(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mUp = mk(UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.mFinal = mk(FINAL_FRAG, { tMain: { value: null }, tFx: { value: null }, tAO: { value: null }, tBloom: { value: null }, uExposure: { value: 1 }, uBloom: { value: 0.1 }, uAO: { value: 1 }, uTime: { value: 0 }, uVig: { value: 0.55 }, uFlash: { value: 0 } });
    const px = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
    this.white = px(255, 255, 255); this.black = px(0, 0, 0);
    this.resize();
  },
  configure(o) { Object.assign(this, o); this.resize(); },
  resize() {
    const r = this.r, sz = r.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, sz.x), h = Math.max(2, sz.y);
    if (w === this.w && h === this.h && this.rtMain && this.rtMain.samples === this.msaa) return;
    this.w = w; this.h = h;
    for (const k in this.rt) { const t = this.rt[k]; if (Array.isArray(t)) t.forEach(x => x.dispose()); else if (t) t.dispose(); }
    const HF = THREE.HalfFloatType, rt = (this.rt = {});
    rt.main = new THREE.WebGLRenderTarget(w, h, { type: HF, samples: this.msaa, depthBuffer: true });
    rt.main.depthTexture = new THREE.DepthTexture(w, h);
    rt.fx = new THREE.WebGLRenderTarget(w, h, { type: HF, depthBuffer: false });
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    rt.ao0 = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); rt.ao1 = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false });
    rt.bloom = [];
    for (let i = 0, bw = hw, bh = hh; i < 5; i++, bw = Math.max(2, bw >> 1), bh = Math.max(2, bh >> 1)) rt.bloom.push(new THREE.WebGLRenderTarget(bw, bh, { type: HF, depthBuffer: false }));
    if (this.refl) {
      rt.refl = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w * this.reflScale)), Math.max(2, Math.round(h * this.reflScale)), { type: HF, depthBuffer: true });
      rt.refl.texture.generateMipmaps = true; rt.refl.texture.minFilter = THREE.LinearMipmapLinearFilter;
    }
    this.reflU.tRefl.value = rt.refl ? rt.refl.texture : this.black;
  },
  pass(mat, target) {
    this.fsMesh.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.fsScene, this.fsCam);
  },
  // 平面反射：把相机关于地面镜像，斜裁剪面裁掉地面以下的东西
  renderReflection() {
    const cam = this.cam, vc = this.vcam, py = 0.0;
    cam.updateMatrixWorld();
    const cp = _rp1.setFromMatrixPosition(cam.matrixWorld);
    if (cp.y <= py + 0.2) { this.reflU.uReflOn.value = 0; return; }
    this.reflU.uReflOn.value = 1;
    _rrot.extractRotation(cam.matrixWorld);
    _rlook.set(0, 0, -1).applyMatrix4(_rrot).add(cp);
    vc.position.set(cp.x, 2 * py - cp.y, cp.z);
    vc.up.set(0, 1, 0).applyMatrix4(_rrot); vc.up.y *= -1;
    vc.lookAt(_rtar.set(_rlook.x, 2 * py - _rlook.y, _rlook.z));
    vc.near = cam.near; vc.far = cam.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(cam.projectionMatrix);
    this.reflU.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    _rplane.setFromNormalAndCoplanarPoint(_rn.set(0, 1, 0), _rp2.set(0, py, 0)).applyMatrix4(vc.matrixWorldInverse);
    _rclip.set(_rplane.normal.x, _rplane.normal.y, _rplane.normal.z, _rplane.constant);
    const pm = vc.projectionMatrix.elements;
    _rq.x = (Math.sign(_rclip.x) + pm[8]) / pm[0]; _rq.y = (Math.sign(_rclip.y) + pm[9]) / pm[5]; _rq.z = -1; _rq.w = (1 + pm[10]) / pm[14];
    _rclip.multiplyScalar(2 / _rclip.dot(_rq));
    pm[2] = _rclip.x; pm[6] = _rclip.y; pm[10] = _rclip.z + 1 - 0.003; pm[14] = _rclip.w;
    const r = this.r, hid = K.reflHide || [];
    for (const o of hid) { o._v = o.visible; o.visible = false; }
    const seeR = K.SEE.uSeeR.value; K.SEE.uSeeR.value = 0; K.SEE.uRes2.value.set(this.w, this.h);
    r.shadowMap.autoUpdate = false;
    vc.layers.set(0);
    r.setRenderTarget(this.rt.refl); r.setClearColor(0x000000, 1); r.clear();
    r.render(this.scene, vc);
    r.shadowMap.autoUpdate = true;
    for (const o of hid) o.visible = o._v;
    K.SEE.uSeeR.value = seeR;
  },
  render(time) {
    const r = this.r, cam = this.cam, rt = this.rt;
    FXU.tDepth.value = rt.main.depthTexture; FXU.uRes.value.set(this.w, this.h); FXU.uNear.value = cam.near; FXU.uFar.value = cam.far;
    FXU.uSunV.value.copy(K.SUN_DIR).transformDirection(cam.matrixWorldInverse);
    K.SEE.uRes2.value.set(this.w, this.h);
    if (this.refl && rt.refl && K.terrain) this.renderReflection(); else this.reflU.uReflOn.value = 0;
    // 主通道
    cam.layers.set(0);
    r.setRenderTarget(rt.main); r.setClearColor(0x000000, 1); r.clear();
    r.render(this.scene, cam);
    // 特效通道
    cam.layers.set(1);
    r.setRenderTarget(rt.fx); r.setClearColor(0x000000, 0); r.clear();
    r.render(this.scene, cam);
    cam.layers.set(0);
    // 环境光遮蔽
    let aoTex = this.white;
    if (this.ao) {
      const u = this.mAO.uniforms;
      u.tDepth.value = rt.main.depthTexture; u.uInvRes.value.set(1 / this.w, 1 / this.h); u.uProj.value.copy(cam.projectionMatrix); u.uProjInv.value.copy(cam.projectionMatrixInverse);
      this.pass(this.mAO, rt.ao0);
      const b = this.mBlur.uniforms;
      b.tDepth.value = rt.main.depthTexture; b.uNear.value = cam.near; b.uFar.value = cam.far;
      b.tAO.value = rt.ao0.texture; b.uDir.value.set(1 / rt.ao0.width, 0); this.pass(this.mBlur, rt.ao1);
      b.tAO.value = rt.ao1.texture; b.uDir.value.set(0, 1 / rt.ao0.height); this.pass(this.mBlur, rt.ao0);
      aoTex = rt.ao0.texture;
    }
    // 泛光
    let bloomTex = this.black;
    if (this.bloom) {
      const B = rt.bloom, p = this.mPre.uniforms;
      p.tMain.value = rt.main.texture; p.tFx.value = rt.fx.texture; p.tAO.value = aoTex; p.uAO.value = this.ao ? 0.9 : 0;
      this.pass(this.mPre, B[0]);
      const d = this.mDown.uniforms;
      for (let i = 1; i < B.length; i++) { d.tSrc.value = B[i - 1].texture; d.uTexel.value.set(1 / B[i - 1].width, 1 / B[i - 1].height); this.pass(this.mDown, B[i]); }
      const up = this.mUp.uniforms;
      for (let i = B.length - 1; i > 0; i--) { up.tSrc.value = B[i].texture; up.uTexel.value.set(1 / B[i].width, 1 / B[i].height); up.uGain.value = 1; this.pass(this.mUp, B[i - 1]); }
      bloomTex = B[0].texture;
    }
    const f = this.mFinal.uniforms;
    f.tMain.value = rt.main.texture; f.tFx.value = rt.fx.texture; f.tAO.value = aoTex; f.tBloom.value = bloomTex;
    f.uAO.value = this.ao ? 0.9 : 0; f.uBloom.value = this.bloom ? 0.085 : 0; f.uExposure.value = this.exposure; f.uTime.value = time;
    this.pass(this.mFinal, null);
  },
});
const _rp1 = new THREE.Vector3(), _rp2 = new THREE.Vector3(), _rlook = new THREE.Vector3(), _rtar = new THREE.Vector3(), _rn = new THREE.Vector3();
const _rrot = new THREE.Matrix4(), _rplane = new THREE.Plane(), _rclip = new THREE.Vector4(), _rq = new THREE.Vector4();
