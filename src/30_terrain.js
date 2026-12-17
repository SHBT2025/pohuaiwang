// ============================================================
// 地图基础：布局常量、高度场、湿路面贴图、天空、水面
// ============================================================
const MAP = (K.MAP = {
  RZ: 135,            // 河道中线 z
  DAMX: 205,          // 大坝下游面 x
  BRX: -20,           // 悬索桥中线 x
  AV: [-260, -180, -100, -20, 60],   // 南北向大道中线
  ST: [-240, -160, -80, 0],          // 东西向街道中线
  ROADW: 20, BLOCK: 60,
  riverY: -2.5, resY: 32, flood: 0, breached: false, breachX: 205, breachZ: 135,
});
K.MAP = MAP;
const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
K.SUN_DIR = SUN_DIR;

function groundRaw(x, z) {
  const n = K.fbm2(x * 0.011 + 7.3, z * 0.011 + 1.7, 4);
  const n2 = K.fbm2(x * 0.035 + 3.1, z * 0.035 + 9.2, 3);
  const east = K.smooth(132, 200, x);
  const edge = Math.max(K.smooth(-262, -335, z), K.smooth(298, 352, z), K.smooth(-270, -340, x));
  let h = east * (44 + 46 * n + 8 * n2) + edge * (14 + 28 * n + 5 * n2);
  const d = Math.abs(z - MAP.RZ);
  // 两岸的防洪堤（滨河步道）
  h += (1 - K.smooth(52, 66, d)) * K.smooth(40, 46, d) * (1 - east) * 2.6;
  let ch, bed;
  if (x < 203) { ch = 1 - K.smooth(36, 46, d); bed = -10 - 2 * n2; }
  else { ch = 1 - K.smooth(52, 70, d); bed = K.lerp(-10, 2, K.smooth(203, 216, x)); }
  return K.lerp(h, bed, ch);
}
const GRID = { N: 281, S: 5, O: -700 };
const HG = new Float32Array(GRID.N * GRID.N);
for (let j = 0; j < GRID.N; j++) for (let i = 0; i < GRID.N; i++) HG[j * GRID.N + i] = groundRaw(GRID.O + i * GRID.S, GRID.O + j * GRID.S);
K.groundY = function (x, z) {
  let fx = (x - GRID.O) / GRID.S, fz = (z - GRID.O) / GRID.S;
  if (fx < 0) fx = 0; else if (fx > GRID.N - 1.001) fx = GRID.N - 1.001;
  if (fz < 0) fz = 0; else if (fz > GRID.N - 1.001) fz = GRID.N - 1.001;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * GRID.N + i;
  const a = HG[o], b = HG[o + 1], c = HG[o + GRID.N], d = HG[o + GRID.N + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
K.waterY = function (x, z) {
  const d = Math.abs(z - MAP.RZ);
  if (x < MAP.DAMX) return d < 52 ? MAP.riverY : -1e9;
  if (x > MAP.DAMX + 16) return d < 74 ? MAP.resY : -1e9;
  return -1e9;
};
K.inRiver = (x, z) => x < MAP.DAMX && Math.abs(z - MAP.RZ) < 44;

// ---------- 城市规划：街区、路灯、信号灯、行道树 ----------
function planCity() {
  const P = (K.plan = { blocks: [], lamps: [], signals: [], trees: [], hydrants: [], benches: [], boxes: [], shelters: [] });
  const BV = MAP.BLOCK, HW = MAP.ROADW / 2;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
    const x0 = -250 + 80 * i, z0 = -230 + 80 * j;
    P.blocks.push({ i, j, x0, z0, x1: x0 + BV, z1: z0 + BV, kind: '' });
  }
  // 路灯：沿街两侧
  for (const ax of MAP.AV) {
    for (let z = -246; z <= 4; z += 28) {
      P.lamps.push({ x: ax - HW + 1.2, z: z + 6, dir: 1, axis: 'z' });
      P.lamps.push({ x: ax + HW - 1.2, z: z - 6, dir: -1, axis: 'z' });
    }
  }
  for (const sz of MAP.ST) {
    for (let x = -250; x <= 66; x += 30) {
      if (MAP.AV.some(a => Math.abs(a - x) < HW + 1)) continue;
      P.lamps.push({ x: x + 5, z: sz - HW + 1.2, dir: 1, axis: 'x' });
      P.lamps.push({ x: x - 5, z: sz + HW - 1.2, dir: -1, axis: 'x' });
    }
  }
  // 信号灯：每个路口两盏
  for (const ax of MAP.AV) for (const sz of MAP.ST) {
    P.signals.push({ x: ax - HW - 1, z: sz - HW - 1, rot: 0, phase: (ax + sz) & 1 });
    P.signals.push({ x: ax + HW + 1, z: sz + HW + 1, rot: Math.PI, phase: (ax + sz) & 1 });
  }
  // 行道树与消防栓
  for (const b of P.blocks) {
    for (let t = 0; t < 4; t++) {
      P.trees.push({ x: b.x0 + 9 + t * 14, z: b.z0 - 2.2, s: 0.85 + K.R() * 0.5 });
      P.trees.push({ x: b.x0 + 9 + t * 14, z: b.z1 + 2.2, s: 0.85 + K.R() * 0.5 });
      P.trees.push({ x: b.x0 - 2.2, z: b.z0 + 9 + t * 14, s: 0.85 + K.R() * 0.5 });
      P.trees.push({ x: b.x1 + 2.2, z: b.z0 + 9 + t * 14, s: 0.85 + K.R() * 0.5 });
    }
    P.hydrants.push({ x: b.x0 + 4, z: b.z0 - 1.6 }, { x: b.x1 - 4, z: b.z1 + 1.6 });
    P.boxes.push({ x: b.x1 + 1.6, z: b.z0 + 5 }, { x: b.x0 - 1.6, z: b.z1 - 5 });
  }
  // 滨河公园
  for (let i = 0; i < 70; i++) {
    const x = -248 + K.R() * 316, z = 16 + K.R() * 50;
    if (Math.abs(x - MAP.BRX) < 16) continue;
    P.trees.push({ x, z, s: 1 + K.R() * 0.9 });
  }
  for (let i = 0; i < 22; i++) P.benches.push({ x: -245 + i * 14.5 + K.R() * 3, z: 67 + K.R() * 3, rot: Math.PI });
  // 南岸
  for (let i = 0; i < 46; i++) {
    const x = -250 + K.R() * 320, z = 196 + K.R() * 92;
    if (Math.abs(x - MAP.BRX) < 18 || (z > 200 && z < 224)) continue;
    P.trees.push({ x, z, s: 0.9 + K.R() * 0.8 });
  }
  for (let i = 0; i < 9; i++) P.lamps.push({ x: -250 + i * 34, z: 202.8, dir: 1, axis: 'x' });
  for (let i = 0; i < 8; i++) P.lamps.push({ x: -200 + i * 30, z: 285.5, dir: -1, axis: 'x' });
  P.shelters.push({ x: -128, z: 9.2, rot: Math.PI }, { x: 34, z: -9.2, rot: 0 }, { x: -70, z: 200.6, rot: 0 });
  return P;
}

// ---------- 地面贴图（颜色 / 粗糙度 / 路灯自发光） ----------
function makeGroundTextures(plan) {
  const S = 4096, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rc = document.createElement('canvas'); rc.width = rc.height = 2048;
  const r = rc.getContext('2d');
  const ec = document.createElement('canvas'); ec.width = ec.height = 2048;
  const e = ec.getContext('2d');
  const TP = S / 640, P = v => (v + 320) * TP, RP = v => (v + 320) * 3.2;
  const rect = (ctx, sc, x0, z0, x1, z1, col) => { ctx.fillStyle = col; ctx.fillRect(sc(x0), sc(z0), sc(x1) - sc(x0), sc(z1) - sc(z0)); };
  const HW = MAP.ROADW / 2;
  const grainCv = document.createElement('canvas'); grainCv.width = grainCv.height = 256;
  const gc = grainCv.getContext('2d'), id = gc.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = 90 + Math.random() * 110; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  gc.putImageData(id, 0, 0);
  const grain = (ctx, alpha, op) => { ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = op || 'overlay'; ctx.fillStyle = ctx.createPattern(grainCv, 'repeat'); ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); };

  // 1. 底色：草地 / 山体
  rect(c, P, -320, -320, 320, 320, '#56603c');
  for (let i = 0; i < 2600; i++) {
    const x = -320 + K.R() * 640, z = -320 + K.R() * 640;
    if (x > -272 && x < 72 && z > -252 && z < 12) continue;
    c.fillStyle = K.pick(['#4a5634', '#636b44', '#6e6a52', '#5b5a48', '#47503a']);
    c.globalAlpha = 0.35; c.beginPath(); c.ellipse(P(x), P(z), 4 + K.R() * 22, 3 + K.R() * 14, K.R() * 3, 0, 6.3); c.fill();
  }
  c.globalAlpha = 1;
  rect(r, RP, -320, -320, 320, 320, 'rgb(240,240,240)');
  // 2. 河床与水库
  rect(c, P, -320, 135 - 47, 205, 135 + 47, '#6a6156');
  rect(c, P, 205, 135 - 71, 320, 135 + 71, '#5f5a52');
  rect(r, RP, -320, 135 - 47, 320, 135 + 71, 'rgb(170,170,170)');
  // 3. 城市铺地
  rect(c, P, -272, -252, 72, 68, '#9d9b95');
  rect(r, RP, -272, -252, 72, 68, 'rgb(165,165,165)');
  // 4. 沥青路面
  const road = (x0, z0, x1, z1) => {
    rect(c, P, x0, z0, x1, z1, '#2c2e33'); rect(r, RP, x0, z0, x1, z1, 'rgb(74,74,74)');
  };
  for (const ax of MAP.AV) road(ax - HW, -252, ax + HW, 12);
  for (const sz of MAP.ST) road(-272, sz - HW, 72, sz + HW);
  road(MAP.BRX - HW, 12, MAP.BRX + HW, 46);        // 通往大桥
  road(MAP.BRX - HW, 224, MAP.BRX + HW, 290);      // 南岸
  road(-272, 202, 72, 222);                         // 南岸滨河路
  road(-272, 280, 72, 290);
  // 5. 街区地块
  for (const b of plan.blocks) {
    rect(c, P, b.x0, b.z0, b.x1, b.z1, '#a9a7a1');
    rect(c, P, b.x0 + 3, b.z0 + 3, b.x1 - 3, b.z1 - 3, '#8d8b86');
    c.strokeStyle = '#6f6e6a'; c.lineWidth = 2; c.strokeRect(P(b.x0 + 3), P(b.z0 + 3), P(b.x1 - 3) - P(b.x0 + 3), P(b.z1 - 3) - P(b.z0 + 3));
  }
  // 6. 滨河公园（草地 + 小径）
  rect(c, P, -272, 14, -32, 66, '#4f6a3a'); rect(c, P, -8, 14, 72, 66, '#4f6a3a');
  rect(r, RP, -272, 14, -32, 66, 'rgb(235,235,235)'); rect(r, RP, -8, 14, 72, 66, 'rgb(235,235,235)');
  c.strokeStyle = '#b9ae94'; c.lineWidth = 3.2 * TP; c.lineCap = 'round';
  c.beginPath(); c.moveTo(P(-268), P(40)); c.bezierCurveTo(P(-180), P(22), P(-120), P(62), P(-36), P(38)); c.stroke();
  c.beginPath(); c.moveTo(P(-4), P(40)); c.bezierCurveTo(P(20), P(24), P(40), P(58), P(70), P(34)); c.stroke();
  // 防洪堤步道
  rect(c, P, -272, 68, 132, 86, '#b3aea2'); rect(c, P, -272, 184, 132, 202, '#b3aea2');
  // 7. 南岸地块
  rect(c, P, -250, 226, -34, 278, '#6f7a4c'); rect(c, P, -6, 226, 70, 278, '#6f7a4c');
  rect(c, P, -150, 240, -70, 270, '#77756f'); rect(c, P, 10, 236, 62, 268, '#77756f');
  // 8. 车道标线
  const yellow = '#d8ae3a', white = '#dcdcd4';
  const line = (x0, z0, x1, z1, col, w) => { c.strokeStyle = col; c.lineWidth = Math.max(1.4, w * TP); c.beginPath(); c.moveTo(P(x0), P(z0)); c.lineTo(P(x1), P(z1)); c.stroke(); };
  const dash = (x0, z0, x1, z1, col) => { c.setLineDash([3.2 * TP, 6.2 * TP]); line(x0, z0, x1, z1, col, 0.16); c.setLineDash([]); };
  const cross = (ax, sz) => {
    // 四个方向的人行横道
    for (let q = -HW + 1.2; q < HW - 1; q += 1.5) {
      rect(c, P, ax + q, sz - HW - 3.6, ax + q + 0.7, sz - HW - 0.6, white);
      rect(c, P, ax + q, sz + HW + 0.6, ax + q + 0.7, sz + HW + 3.6, white);
      rect(c, P, ax - HW - 3.6, sz + q, ax - HW - 0.6, sz + q + 0.7, white);
      rect(c, P, ax + HW + 0.6, sz + q, ax + HW + 3.6, sz + q + 0.7, white);
    }
  };
  const AV = MAP.AV, ST = MAP.ST;
  const segsZ = [[-250, -240 - HW - 4], [-240 + HW + 4, -160 - HW - 4], [-160 + HW + 4, -80 - HW - 4], [-80 + HW + 4, 0 - HW - 4], [0 + HW + 4, 10]];
  for (const ax of AV) for (const [a, b] of segsZ) {
    line(ax - 0.22, a, ax - 0.22, b, yellow, 0.14); line(ax + 0.22, a, ax + 0.22, b, yellow, 0.14);
    dash(ax - 5, a, ax - 5, b, white); dash(ax + 5, a, ax + 5, b, white);
  }
  const segsX = [[-270, -260 - HW - 4], [-260 + HW + 4, -180 - HW - 4], [-180 + HW + 4, -100 - HW - 4], [-100 + HW + 4, -20 - HW - 4], [-20 + HW + 4, 60 - HW - 4], [60 + HW + 4, 70]];
  for (const sz of ST) for (const [a, b] of segsX) {
    line(a, sz - 0.22, b, sz - 0.22, yellow, 0.14); line(a, sz + 0.22, b, sz + 0.22, yellow, 0.14);
    dash(a, sz - 5, b, sz - 5, white); dash(a, sz + 5, b, sz + 5, white);
  }
  for (const ax of AV) for (const sz of ST) cross(ax, sz);
  // 大桥引道与南岸标线
  line(MAP.BRX - 0.22, 12, MAP.BRX - 0.22, 46, yellow, 0.14); line(MAP.BRX + 0.22, 12, MAP.BRX + 0.22, 46, yellow, 0.14);
  line(MAP.BRX - 0.22, 224, MAP.BRX - 0.22, 280, yellow, 0.14); line(MAP.BRX + 0.22, 224, MAP.BRX + 0.22, 280, yellow, 0.14);
  for (const [a, b] of [[-270, MAP.BRX - HW - 4], [MAP.BRX + HW + 4, 70]]) {
    line(a, 211.78, b, 211.78, yellow, 0.14); line(a, 212.22, b, 212.22, yellow, 0.14); dash(a, 207, b, 207, white); dash(a, 217, b, 217, white);
  }
  // 停车场车位线
  c.strokeStyle = white; c.lineWidth = 1.6;
  for (let x = -146; x < -72; x += 3) { c.beginPath(); c.moveTo(P(x), P(242)); c.lineTo(P(x), P(248)); c.stroke(); c.beginPath(); c.moveTo(P(x), P(262)); c.lineTo(P(x), P(268)); c.stroke(); }
  // 9. 颗粒感
  grain(c, 0.55, 'overlay');
  // 积水：粗糙度贴图上画低粗糙度斑块
  for (let i = 0; i < 900; i++) {
    const x = -272 + K.R() * 344, z = -252 + K.R() * 264;
    const g = r.createRadialGradient(RP(x), RP(z), 0, RP(x), RP(z), 3 + K.R() * 14);
    g.addColorStop(0, 'rgba(14,14,14,0.9)'); g.addColorStop(1, 'rgba(14,14,14,0)');
    r.fillStyle = g; r.fillRect(RP(x) - 18, RP(z) - 18, 36, 36);
  }
  grain(r, 0.25, 'overlay');
  // 路灯在湿路面上的光斑（烘焙进自发光贴图）
  e.fillStyle = '#000'; e.fillRect(0, 0, 2048, 2048);
  e.globalCompositeOperation = 'lighter';
  for (const l of plan.lamps) {
    const g = e.createRadialGradient(RP(l.x), RP(l.z), 0, RP(l.x), RP(l.z), 30);
    g.addColorStop(0, 'rgba(255,190,110,0.85)'); g.addColorStop(0.4, 'rgba(255,160,80,0.3)'); g.addColorStop(1, 'rgba(255,140,60,0)');
    e.fillStyle = g; e.beginPath(); e.arc(RP(l.x), RP(l.z), 30, 0, 6.3); e.fill();
  }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const rough = new THREE.CanvasTexture(rc); rough.colorSpace = THREE.NoColorSpace; rough.anisotropy = 4;
  const emis = new THREE.CanvasTexture(ec); emis.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, rough, emis]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  return { map, rough, emis };
}

K.buildTerrain = function (plan) {
  const N = GRID.N, S = GRID.S, O = GRID.O;
  const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, x = O + i * S, z = O + j * S;
    pos[o * 3] = x; pos[o * 3 + 1] = HG[o]; pos[o * 3 + 2] = z;
    uv[o * 2] = (x + 320) / 640; uv[o * 2 + 1] = 1 - (z + 320) / 640;
  }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6); let q = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const tex = makeGroundTextures(plan);
  const mat = new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: tex.emis, emissiveIntensity: 0.3, envMapIntensity: 0.55 });
  // 湿路面：按粗糙度贴图里的积水区域叠加平面反射
  mat.onBeforeCompile = sh => {
    sh.uniforms.tRefl = K.post.reflU.tRefl; sh.uniforms.uReflMat = K.post.reflU.uReflMat; sh.uniforms.uReflOn = K.post.reflU.uReflOn;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uReflMat; varying vec4 vReflUv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvReflUv = uReflMat * (modelMatrix * vec4(transformed, 1.0));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float uReflOn; varying vec4 vReflUv;')
      .replace('#include <opaque_fragment>', `
        if (uReflOn > 0.5) {
          vec3 vdir = normalize(vViewPosition);
          float ndv = clamp(dot(normal, vdir), 0.0, 1.0);
          float wet = smoothstep(0.55, 0.1, roughnessFactor);
          float fres = mix(0.10, 1.0, pow(1.0 - ndv, 4.0));
          vec2 ruv = vReflUv.xy / vReflUv.w + normal.xy * 0.02;
          vec3 refl = textureLod(tRefl, ruv, roughnessFactor * 8.0).rgb;
          outgoingLight = outgoingLight * (1.0 - 0.3 * wet) + refl * fres * wet;
        }
        #include <opaque_fragment>`);
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true; mesh.castShadow = true;
  K.scene.add(mesh); K.terrain = mesh;
  // 远景地面
  const far = new THREE.Mesh(new THREE.CircleGeometry(9000, 48), new THREE.MeshStandardMaterial({ color: 0x3f4632, roughness: 1, metalness: 0 }));
  far.rotation.x = -Math.PI / 2; far.position.y = -4; K.scene.add(far);
  K.reflHide = [mesh, far];
};

// ---------- 天空 ----------
const SKY_VERT = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = `
uniform vec3 uSunDir; uniform float uTime; varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 zen = vec3(0.13, 0.30, 0.66), mid = vec3(0.36, 0.56, 0.88), hor = vec3(0.76, 0.86, 0.96);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.26, h));
  col = mix(col, zen, smoothstep(0.2, 0.92, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.94, 0.82) * pow(sd, 8.0) * 0.22;
  col += vec3(1.0, 0.96, 0.88) * pow(sd, 220.0) * 1.0;
  col += vec3(1.0, 0.98, 0.92) * smoothstep(0.99935, 0.99975, sd) * 5.0;
  if (h > 0.008) {
    vec2 uv = d.xz / (h + 0.24) * 1.1 + vec2(uTime * 0.003, 0.0);
    float c = fbm(uv * 1.3), c2 = fbm(uv * 3.3 + 7.0);
    float cov = smoothstep(0.50, 0.72, c + c2 * 0.14);
    float lit = fbm(uv * 1.3 + uSunDir.xz * 0.2);
    float shade = clamp(0.55 + (c - lit) * 4.2, 0.0, 1.0);
    vec3 cc = mix(vec3(0.56, 0.63, 0.74), vec3(1.0, 1.0, 1.0), shade);
    cc = mix(cc, vec3(1.0, 0.97, 0.9), pow(sd, 3.0) * 0.5);
    col = mix(col, cc, cov * smoothstep(0.008, 0.17, h) * 0.93);
  }
  col = mix(col, vec3(0.74, 0.82, 0.92), smoothstep(0.0, -0.08, h));
  gl_FragColor = vec4(col, 1.0);
}`;
function makeSky() {
  const mat = new THREE.ShaderMaterial({ uniforms: { uSunDir: { value: SUN_DIR }, uTime: { value: 0 } }, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  sky.frustumCulled = false; sky.renderOrder = -100;
  K.scene.add(sky);
  // 环境反射贴图
  const pm = new THREE.PMREMGenerator(K.renderer);
  const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  K.scene.environment = pm.fromScene(es, 0.02, 0.1, 200).texture;
  K.scene.environmentIntensity = 0.75;
  pm.dispose();
  return sky;
}

// ---------- 水面 ----------
const W_VERT = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const W_FRAG = `
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uHorizon; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uFlow;
varying vec3 vW;
void main(){
  float d = length(cameraPosition - vW);
  float t = uTime;
  vec2 p = vW.xz; p.x += uTime * uFlow;
  vec2 q = p + 2.2 * vec2(sin(p.y * 0.13 + t * 0.4), cos(p.x * 0.11 - t * 0.3));
  float f1 = 1.0 / (1.0 + d * 0.004), f2 = 1.0 / (1.0 + d * 0.02);
  vec2 g = 0.055 * f1 * vec2(cos(q.x * 0.19 + t * 0.9), sin(q.y * 0.23 - t * 0.8));
  g += 0.045 * f1 * vec2(cos(q.x * 0.47 + q.y * 0.29 + t * 1.5), sin(q.y * 0.41 - q.x * 0.33 - t * 1.2));
  g += 0.03 * f2 * vec2(cos(q.x * 1.13 + q.y * 0.71 + t * 2.2), sin(q.y * 0.97 - q.x * 0.83 + t * 1.9));
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vW);
  float fres = 0.08 + 0.92 * pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  vec3 sky = mix(uHorizon, uSky, smoothstep(0.0, 0.55, r.y));
  float sd = max(dot(r, uSunDir), 0.0);
  float spec = pow(sd, 260.0) * 2.2 + pow(sd, 36.0) * 0.22;
  vec3 col = mix(uDeep, uShallow, 0.3 + 0.7 * clamp(0.5 + g.x * 7.0, 0.0, 1.0));
  col = mix(col, sky, fres) + vec3(1.0, 0.82, 0.58) * spec;
  float f = 1.0 - exp(-uFogDensity*uFogDensity*d*d);
  gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
}`;
K.buildWater = function () {
  const mk = (x0, x1, z0, z1, y, deep, flow) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1); g.rotateX(-Math.PI / 2);
    const V = (r, gg, b2) => new THREE.Vector3(r, gg, b2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSunDir: { value: SUN_DIR }, uDeep: { value: V(deep[0], deep[1], deep[2]) }, uShallow: { value: V(0.17, 0.38, 0.44) },
        uSky: { value: V(0.24, 0.44, 0.80) }, uHorizon: { value: V(0.76, 0.86, 0.96) }, uFogColor: { value: V(K.FOGC[0], K.FOGC[1], K.FOGC[2]) },
        uFogDensity: { value: K.FOG_D }, uFlow: { value: flow },
      }, vertexShader: W_VERT, fragmentShader: W_FRAG,
    }));
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    K.scene.add(m); return m;
  };
  K.waterRiver = mk(-1400, MAP.DAMX, MAP.RZ - 56, MAP.RZ + 56, MAP.riverY, [0.08, 0.19, 0.25], 2.5);
  K.waterRes = mk(MAP.DAMX + 16, 1400, MAP.RZ - 78, MAP.RZ + 78, MAP.resY, [0.05, 0.15, 0.21], 0.3);
};
