// ============================================================
// 城市生命：路灯/信号灯/行道树/消防栓、行驶的车辆、盘旋的直升机、鸟群
// ============================================================
function mergeGeo(parts) {
  let total = 0; const list = [];
  for (const p of parts) {
    const n = p[0].index ? p[0].toNonIndexed() : p[0].clone();
    if (p[2]) n.applyMatrix4(p[2]);
    list.push([n, p[1], p[3]]); total += n.attributes.position.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const [n, c, keep] of list) {
    const cnt = n.attributes.position.count;
    pos.set(n.attributes.position.array, o * 3); nor.set(n.attributes.normal.array, o * 3);
    if (n.attributes.uv) uv.set(n.attributes.uv.array, o * 2);
    if (keep && n.attributes.color) col.set(n.attributes.color.array, o * 3);
    else { const lc = K.srgb2lin(c); for (let i = 0; i < cnt; i++) { col[(o + i) * 3] = lc[0]; col[(o + i) * 3 + 1] = lc[1]; col[(o + i) * 3 + 2] = lc[2]; } }
    o += cnt;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const TM = (x, y, z, ry, rx, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1));
const BX_ = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const CY_ = (r1, r2, h, s) => new THREE.CylinderGeometry(r1, r2, h, s || 8);
const IC_ = (r, d) => new THREE.IcosahedronGeometry(r, d === undefined ? 1 : d);

const TMsc = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
function wheel(x, y, z, r) {
  r = r || 0.36;
  return [[CY_(r, r, 0.26, 14), 0x121214, TM(x, y, z, 0, 0, Math.PI / 2)], [CY_(r * 0.56, r * 0.56, 0.28, 10), 0xb8bcc2, TM(x, y, z, 0, 0, Math.PI / 2)]];
}
// 逐顶点上色：fn(x,y,z,nx,ny,nz) 返回 sRGB 颜色
function paintGeo(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = K.srgb2lin(fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)));
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// 把侧视轮廓（z,y）沿车宽方向拉伸成车身
function extrudeProfile(pts, width, bevel) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1, curveSegments: 4 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0);
  return g;
}
const SEDAN = [[-2.3, 0.3], [-2.3, 0.82], [-2.12, 1.0], [-1.34, 1.04], [1.04, 1.0], [2.02, 0.9], [2.3, 0.7], [2.3, 0.3]];
const GLASS = 0x0b1118;
// 车身 = 下半截（车漆）+ 略窄的玻璃座舱 + 车顶，颜色边界干净
function carGeo(body) {
  const lower = paintGeo(extrudeProfile(SEDAN, 1.82, 0.07), (x, y) => (y < 0.46 ? 0x1a1b1e : body));
  const cab = paintGeo(extrudeProfile([[-1.34, 1.0], [-0.86, 1.4], [0.36, 1.4], [1.06, 0.98]], 1.6, 0.05), () => GLASS);
  const roof = paintGeo(extrudeProfile([[-0.88, 1.37], [0.38, 1.37], [0.38, 1.46], [-0.88, 1.46]], 1.62, 0.03), () => body);
  return mergeGeo([[lower, 0xffffff, null, true], [cab, 0xffffff, null, true], [roof, 0xffffff, null, true],
    [BX_(1.86, 0.16, 0.14), 0x1c1d20, TM(0, 0.44, 2.3)], [BX_(1.86, 0.16, 0.14), 0x1c1d20, TM(0, 0.44, -2.3)],
    ...wheel(0.88, 0.36, 1.42), ...wheel(-0.88, 0.36, 1.42), ...wheel(0.88, 0.36, -1.4), ...wheel(-0.88, 0.36, -1.4)]);
}
function carGlow(taxi, police) {
  const p = [[BX_(0.36, 0.16, 0.08), 0xfff2d0, TM(0.66, 0.74, 2.31)], [BX_(0.36, 0.16, 0.08), 0xfff2d0, TM(-0.66, 0.74, 2.31)], [BX_(0.42, 0.14, 0.08), 0xff2a2a, TM(0.66, 0.84, -2.31)], [BX_(0.42, 0.14, 0.08), 0xff2a2a, TM(-0.66, 0.84, -2.31)]];
  if (taxi) p.push([BX_(0.7, 0.22, 0.3), 0xfff3a0, TM(0, 1.56, -0.2)]);
  if (police) p.push([BX_(0.5, 0.16, 0.32), 0xff2a3a, TM(0.4, 1.54, -0.2)], [BX_(0.5, 0.16, 0.32), 0x2a6bff, TM(-0.4, 1.54, -0.2)]);
  return mergeGeo(p);
}
// 树叶贴图：透明底上的一簇叶子
let LEAF_TEX = null;
function leafTex() {
  if (LEAF_TEX) return LEAF_TEX;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d'), R = K.rng(31);
  for (let i = 0; i < 150; i++) {
    const a = R() * 6.28, d = Math.pow(R(), 0.7) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, g = R();
    c.fillStyle = `rgb(${38 + g * 50},${88 + g * 70},${28 + g * 36})`;
    c.save(); c.translate(x, y); c.rotate(R() * 6.28); c.beginPath(); c.ellipse(0, 0, 9 + R() * 9, 4 + R() * 4.5, 0, 0, 6.3); c.fill(); c.restore();
  }
  LEAF_TEX = new THREE.CanvasTexture(cv); LEAF_TEX.colorSpace = THREE.SRGBColorSpace;
  return LEAF_TEX;
}
// 树：树干 + 枝 + 一圈朝向各异的叶片面片（法线统一朝外，受光均匀）
function treeGeo() {
  const R = K.rng(99), parts = [[CY_(0.2, 0.42, 4.8, 7), 0x4e3c2c, TM(0, 2.4, 0)]];
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + R(), t = 0.5 + R() * 0.35; parts.push([CY_(0.07, 0.15, 3.0, 5), 0x4e3c2c, TM(Math.cos(a) * 0.9, 5.2 + i * 0.3, Math.sin(a) * 0.9, -a, 0, -t)]); }
  const trunk = mergeGeo(parts);
  const N = 84, pos = new Float32Array(N * 24), nor = new Float32Array(N * 24), uv = new Float32Array(N * 16), col = new Float32Array(N * 24), idx = new Uint32Array(N * 12);
  const C = new THREE.Vector3(0, 6.9, 0), v = new THREE.Vector3(), n = new THREE.Vector3(), rt = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let i = 0; i < N; i++) {
    const a = R() * 6.28, y = 0.02 + R() * 0.98, rr = Math.sqrt(Math.max(0, 1 - y * y)), rad = 3.4 * (0.5 + 0.5 * Math.sqrt(R()));
    n.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
    const cx = C.x + n.x * rad, cy = C.y + n.y * rad * 0.85, cz = C.z + n.z * rad, sz = 2.3 + R() * 1.5;
    q.setFromEuler(new THREE.Euler(R() * 6.28, R() * 6.28, R() * 6.28));
    rt.set(1, 0, 0).applyQuaternion(q).multiplyScalar(sz * 0.5); up.set(0, 1, 0).applyQuaternion(q).multiplyScalar(sz * 0.5);
    const sh = (0.55 + 0.45 * K.clamp(y, 0, 1)) * (0.85 + R() * 0.25);
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? -1 : 1, sy = k < 2 ? -1 : 1, o = (i * 4 + k) * 3;
      v.set(cx + rt.x * sx + up.x * sy, cy + rt.y * sx + up.y * sy, cz + rt.z * sx + up.z * sy);
      pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
      v.sub(C).normalize(); nor[o] = v.x; nor[o + 1] = v.y; nor[o + 2] = v.z;
      col[o] = sh; col[o + 1] = sh; col[o + 2] = sh;
      uv[(i * 4 + k) * 2] = k === 0 || k === 3 ? 0 : 1; uv[(i * 4 + k) * 2 + 1] = k < 2 ? 0 : 1;
    }
    const b = i * 4, o = i * 12;
    idx[o] = b; idx[o + 1] = b + 1; idx[o + 2] = b + 2; idx[o + 3] = b; idx[o + 4] = b + 2; idx[o + 5] = b + 3;       // 正面
    idx[o + 6] = b; idx[o + 7] = b + 2; idx[o + 8] = b + 1; idx[o + 9] = b; idx[o + 10] = b + 3; idx[o + 11] = b + 2;   // 背面（法线仍朝外）
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return mergeGeo([[trunk, 0xffffff, null, true], [g, 0xffffff, null, true]]);
}
const lampArm = () => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 8.8, 0), new THREE.Vector3(0.5, 10.3, 0), new THREE.Vector3(2.8, 10.0, 0)), 10, 0.07, 6);

const PROP_DEFS = {
  lamp: {
    geo: () => mergeGeo([[CY_(0.1, 0.17, 9, 8), 0x2a2d32, TM(0, 4.5, 0)], [lampArm(), 0x2a2d32], [BX_(0.5, 0.35, 0.5), 0x2a2d32, TM(0, 0.17, 0)], [SPH_, 0x3a3d42, TMsc(2.95, 9.98, 0, 0.55, 0.16, 0.3)]]),
    glow: () => mergeGeo([[BX_(0.7, 0.08, 0.34), 0xffe0a8, TM(2.95, 9.84, 0)]]),
    halo: [2.95, 9.8, 0, 10, 1.0, 0.76, 0.42, 0.7], rad: 0.4, hgt: 9, mass: 1.2, rough: 0.5, metal: 0.6,
  },
  signal: {
    geo: () => mergeGeo([[CY_(0.13, 0.18, 7.2, 8), 0x30333a, TM(0, 3.6, 0)], [BX_(5.6, 0.14, 0.14), 0x30333a, TM(2.8, 7.0, 0)], [BX_(0.5, 1.5, 0.42), 0xd6a21e, TM(5.0, 6.15, 0)], [BX_(0.7, 1.7, 0.06), 0x1c1d21, TM(5.0, 6.15, -0.2)], [BX_(0.6, 0.3, 0.6), 0x30333a, TM(0, 0.15, 0)]]),
    glow: () => mergeGeo([[CY_(0.15, 0.15, 0.08, 10), 0xffffff, TM(5.0, 6.15, 0.22, 0, Math.PI / 2, 0)]]),
    halo: [5.0, 6.15, 0.3, 3.2, 1, 1, 1, 0.6], rad: 0.4, hgt: 7.5, mass: 1.4, rough: 0.5, metal: 0.5, signal: true,
  },
  tree: {
    geo: treeGeo, glow: null, halo: null, rad: 1.6, hgt: 8, mass: 2.2, rough: 0.85, metal: 0, tint: true, leaf: true,
  },
  hydrant: {
    geo: () => mergeGeo([[CY_(0.26, 0.3, 0.9, 10), 0xb5322c, TM(0, 0.45, 0)], [SPH_, 0xb5322c, TMsc(0, 0.95, 0, 0.3, 0.3, 0.3)], [CY_(0.1, 0.1, 0.7, 8), 0xc8ccd0, TM(0, 0.6, 0, 0, 0, Math.PI / 2)], [CY_(0.13, 0.13, 0.1, 8), 0xc8ccd0, TM(0, 0.62, 0.3, 0, Math.PI / 2, 0)]]),
    glow: null, halo: null, rad: 0.4, hgt: 1, mass: 0.8, rough: 0.5, metal: 0.3, hydrant: true,
  },
  bench: {
    geo: () => mergeGeo([[BX_(2.0, 0.1, 0.6), 0x7a5a3c, TM(0, 0.5, 0)], [BX_(2.0, 0.5, 0.08), 0x7a5a3c, TM(0, 0.85, -0.28)], [BX_(0.1, 0.5, 0.5), 0x2a2d32, TM(0.8, 0.25, 0)], [BX_(0.1, 0.5, 0.5), 0x2a2d32, TM(-0.8, 0.25, 0)]]),
    glow: null, halo: null, rad: 0.6, hgt: 1, mass: 0.7, rough: 0.8, metal: 0.1,
  },
  mailbox: {
    geo: () => mergeGeo([[BX_(0.62, 0.9, 0.62), 0x2a52be, TM(0, 0.95, 0)], [BX_(0.66, 0.12, 0.66), 0x1d3c8f, TM(0, 1.44, 0)], [BX_(0.12, 0.5, 0.12), 0x2a2d32, TM(0.2, 0.25, 0.2)], [BX_(0.12, 0.5, 0.12), 0x2a2d32, TM(-0.2, 0.25, -0.2)]]),
    glow: null, halo: null, rad: 0.45, hgt: 1.5, mass: 0.6, rough: 0.5, metal: 0.3,
  },
  shelter: {
    geo: () => mergeGeo([[BX_(4.2, 0.14, 1.7), 0x3a3d42, TM(0, 2.7, 0)], [BX_(0.12, 2.7, 0.12), 0x3a3d42, TM(2.0, 1.35, -0.75)], [BX_(0.12, 2.7, 0.12), 0x3a3d42, TM(-2.0, 1.35, -0.75)], [BX_(4.0, 2.2, 0.08), 0x8fb0c8, TM(0, 1.5, -0.78)], [BX_(2.6, 0.1, 0.5), 0x7a5a3c, TM(0, 0.5, -0.4)]]),
    glow: () => mergeGeo([[BX_(1.3, 1.9, 0.12), 0xffe6c0, TM(1.3, 1.5, -0.7)]]),
    halo: [1.3, 1.5, -0.5, 6, 1, 0.85, 0.6, 0.5], rad: 1.4, hgt: 2.8, mass: 2.5, rough: 0.4, metal: 0.3,
  },
  taxi: { geo: () => carGeo(0xe6ae16), glow: () => carGlow(true, false), halo: [0, 0.8, 2.5, 5, 1, 0.9, 0.7, 0.45], rad: 1.3, hgt: 1.8, mass: 1.6, rough: 0.34, metal: 0.45, veh: true, paint: true },
  sedan1: { geo: () => carGeo(0xa32626), glow: () => carGlow(false, false), halo: [0, 0.8, 2.5, 5, 1, 0.9, 0.7, 0.45], rad: 1.3, hgt: 1.8, mass: 1.6, rough: 0.34, metal: 0.5, veh: true, paint: true },
  sedan2: { geo: () => carGeo(0xd9d9d5), glow: () => carGlow(false, false), halo: [0, 0.8, 2.5, 5, 1, 0.9, 0.7, 0.45], rad: 1.3, hgt: 1.8, mass: 1.6, rough: 0.34, metal: 0.5, veh: true, paint: true },
  sedan3: { geo: () => carGeo(0x284a8c), glow: () => carGlow(false, false), halo: [0, 0.8, 2.5, 5, 1, 0.9, 0.7, 0.45], rad: 1.3, hgt: 1.8, mass: 1.6, rough: 0.34, metal: 0.5, veh: true, paint: true },
  sedan4: { geo: () => carGeo(0x1b1d22), glow: () => carGlow(false, false), halo: [0, 0.8, 2.5, 5, 1, 0.9, 0.7, 0.45], rad: 1.3, hgt: 1.8, mass: 1.6, rough: 0.34, metal: 0.5, veh: true, paint: true },
  police: {
    geo: () => mergeGeo([[carGeo(0x16181d), 0xffffff, null, true], [BX_(1.85, 0.52, 2.3), 0xe8e8e4, TM(0, 0.76, 0)]]),
    glow: () => carGlow(false, true), halo: [0, 1.6, -0.2, 7, 1, 0.2, 0.25, 0.8], halo2: [0, 1.6, -0.2, 7, 0.2, 0.4, 1, 0.8], rad: 1.3, hgt: 1.9, mass: 1.7, rough: 0.34, metal: 0.5, veh: true, cop: true, paint: true,
  },
  bus: {
    geo: () => { const b = paintGeo(extrudeProfile([[-5.5, 0.42], [-5.5, 3.0], [5.25, 3.0], [5.5, 2.6], [5.5, 0.42]], 2.56, 0.1), (x, y) => (y < 0.5 ? 0x1c1d20 : 0xdad7cc));
      return mergeGeo([[b, 0xffffff, null, true], [BX_(2.6, 0.9, 10.3), GLASS, TM(0, 2.05, 0.1)], [BX_(2.3, 1.0, 0.08), GLASS, TM(0, 2.05, 5.52)], [BX_(2.6, 0.36, 11.06), 0x2a52be, TM(0, 1.15, 0)],
        ...wheel(1.18, 0.5, 3.9, 0.5), ...wheel(-1.18, 0.5, 3.9, 0.5), ...wheel(1.18, 0.5, -3.5, 0.5), ...wheel(-1.18, 0.5, -3.5, 0.5)]); },
    glow: () => mergeGeo([[BX_(0.4, 0.2, 0.08), 0xfff2d0, TM(0.9, 0.9, 5.53)], [BX_(0.4, 0.2, 0.08), 0xfff2d0, TM(-0.9, 0.9, 5.53)], [BX_(0.4, 0.2, 0.08), 0xff2a2a, TM(0.9, 1.0, -5.53)], [BX_(0.4, 0.2, 0.08), 0xff2a2a, TM(-0.9, 1.0, -5.53)]]),
    halo: [0, 0.9, 5.6, 6, 1, 0.9, 0.7, 0.45], rad: 2.2, hgt: 3.1, mass: 4, rough: 0.4, metal: 0.3, veh: true, paint: true,
  },
  truck: {
    geo: () => { const lo = paintGeo(extrudeProfile([[-0.9, 0.45], [-0.9, 1.55], [1.25, 1.55], [1.25, 0.45]], 2.4, 0.08), (x, y) => (y < 0.55 ? 0x1c1d20 : 0x8a2a2a)); lo.translate(0, 0, 3.5);
      const up = paintGeo(extrudeProfile([[-0.9, 1.55], [-0.9, 2.45], [0.75, 2.45], [1.2, 1.55]], 2.3, 0.06), () => GLASS); up.translate(0, 0, 3.5);
      const rf = paintGeo(extrudeProfile([[-0.92, 2.42], [0.78, 2.42], [0.78, 2.52], [-0.92, 2.52]], 2.32, 0.03), () => 0x8a2a2a); rf.translate(0, 0, 3.5);
      return mergeGeo([[lo, 0xffffff, null, true], [up, 0xffffff, null, true], [rf, 0xffffff, null, true], [BX_(2.5, 2.9, 7.6), 0xe2e0d8, TM(0, 2.05, -1.5)], [BX_(0.8, 0.5, 3.6), 0x2a2d32, TM(0, 0.6, -1.5)],
        ...wheel(1.15, 0.5, 3.5, 0.5), ...wheel(-1.15, 0.5, 3.5, 0.5), ...wheel(1.15, 0.5, -3.2, 0.5), ...wheel(-1.15, 0.5, -3.2, 0.5)]); },
    glow: () => mergeGeo([[BX_(0.4, 0.2, 0.08), 0xfff2d0, TM(0.8, 1.0, 4.77)], [BX_(0.4, 0.2, 0.08), 0xfff2d0, TM(-0.8, 1.0, 4.77)], [BX_(0.4, 0.2, 0.08), 0xff2a2a, TM(0.9, 1.0, -5.32)], [BX_(0.4, 0.2, 0.08), 0xff2a2a, TM(-0.9, 1.0, -5.32)]]),
    halo: [0, 1.0, 4.8, 6, 1, 0.9, 0.7, 0.45], rad: 2.0, hgt: 3.4, mass: 4.5, rough: 0.5, metal: 0.3, veh: true, paint: true,
  },
};
const SPH_ = new THREE.SphereGeometry(1, 12, 8);

const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pv = new THREE.Vector3(), _ps = new THREE.Vector3(1, 1, 1), _pc = new THREE.Color();
const PR = (K.props = {
  list: [], meshes: {}, counts: {}, sigT: 0,
  add(type, x, z, rot, extra) {
    const def = PROP_DEFS[type], slot = this.counts[type] = (this.counts[type] || 0) + 1;
    const y = K.groundY(x, z);
    const p = Object.assign({
      type, slot, def, x, y, z, hd: rot || 0, qx: 0, qy: Math.sin((rot || 0) / 2), qz: 0, qw: Math.cos((rot || 0) / 2),
      vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, state: 0, hp: 100, halos: [], tint: null, scared: 0, speed: 0,
    }, extra || {});
    p.x0 = x; p.y0 = y; p.z0 = z;
    if (def.halo) {
      const h = def.halo, cy = Math.cos(p.hd), sy = Math.sin(p.hd);
      p.halos.push(K.fx.sprites.add(x + h[0] * cy + h[2] * sy, y + h[1], z - h[0] * sy + h[2] * cy, h[3], h[4], h[5], h[6], h[7]));
      if (def.halo2) { const g = def.halo2; p.halos.push(K.fx.sprites.add(x + g[0] * cy + g[2] * sy, y + g[1], z - g[0] * sy + g[2] * cy, g[3], g[4], g[5], g[6], 0)); }
    }
    this.list.push(p);
    return p;
  },
  init() {
    const plan = K.plan;
    for (const l of plan.lamps) this.add('lamp', l.x, l.z, l.axis === 'z' ? (l.dir > 0 ? 0 : Math.PI) : (l.dir > 0 ? -Math.PI / 2 : Math.PI / 2));
    for (const s of plan.signals) this.add('signal', s.x, s.z, s.rot, { phase: s.phase });
    for (const t of plan.trees) this.add('tree', t.x, t.z, K.R() * 6.28, { scale: t.s, tint: [0.8 + K.R() * 0.4, 0.85 + K.R() * 0.35, 0.75 + K.R() * 0.4] });
    for (const h of plan.hydrants) this.add('hydrant', h.x, h.z, 0);
    for (const b of plan.benches) this.add('bench', b.x, b.z, b.rot);
    for (const b of plan.boxes) this.add('mailbox', b.x, b.z, 0);
    for (const s of plan.shelters) this.add('shelter', s.x, s.z, s.rot);
    // 车辆：绕街区行驶（靠右行驶）
    const types = ['taxi', 'taxi', 'sedan1', 'sedan2', 'sedan3', 'sedan4', 'police', 'bus', 'truck', 'taxi'];
    for (const b of plan.blocks) {
      const route = [[b.x0 - 5, b.z0 - 5], [b.x1 + 5, b.z0 - 5], [b.x1 + 5, b.z1 + 5], [b.x0 - 5, b.z1 + 5]];
      for (let q = 0; q < 3; q++) {
        const seg = (K.R() * 4) | 0, t = K.R(), a = route[seg], c = route[(seg + 1) % 4];
        const x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t, hd = Math.atan2(c[0] - a[0], c[1] - a[1]);
        this.add(K.pick(types), x, z, hd, { route, wp: (seg + 1) % 4, cruise: 9 + K.R() * 5, veh: true, speed: 8 });
      }
    }
    const br = [[MAP.BRX - 4.5, -232], [MAP.BRX - 4.5, 284], [MAP.BRX + 4.5, 284], [MAP.BRX + 4.5, -232]];
    for (let q = 0; q < 9; q++) {
      const seg = q % 2 === 0 ? 0 : 2, t = (q + 0.5) / 9, a = br[seg], c = br[seg + 1];
      const x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t;
      this.add(K.pick(types), x, z, seg === 0 ? 0 : Math.PI, { route: br, wp: seg + 1, cruise: 11 + K.R() * 4, veh: true, speed: 9 });
    }
    // 实例化网格
    for (const type in this.counts) {
      const def = PROP_DEFS[type], n = this.counts[type];
      const mat = def.leaf ? new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: 0.42, vertexColors: true, roughness: def.rough, metalness: 0 })
        : def.paint ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: def.rough, metalness: def.metal, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 })
          : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: def.rough, metalness: def.metal, envMapIntensity: 1.1 });
      const mesh = new THREE.InstancedMesh(def.geo(), mat, n);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      const col = new Float32Array(n * 3).fill(1);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
      let glow = null;
      if (def.glow) { glow = new THREE.InstancedMesh(def.glow(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), n); glow.frustumCulled = false; glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); K.scene.add(glow); }
      K.scene.add(mesh);
      this.meshes[type] = { mesh, glow, col };
    }
    this.refresh();
  },
  refresh() {
    for (const p of this.list) this.write(p);
    for (const type in this.meshes) { const m = this.meshes[type]; m.mesh.instanceMatrix.needsUpdate = true; m.mesh.instanceColor.needsUpdate = true; if (m.glow) { m.glow.instanceMatrix.needsUpdate = true; m.glow.instanceColor.needsUpdate = true; } }
  },
  write(p) {
    const m = this.meshes[p.type]; if (!m) return;
    const s = p.scale || 1;
    _pm.compose(_pv.set(p.x, p.y, p.z), _pq.set(p.qx, p.qy, p.qz, p.qw), _ps.set(s, s, s));
    m.mesh.setMatrixAt(p.slot, _pm); m.mesh.instanceMatrix.needsUpdate = true;
    if (m.glow) { m.glow.setMatrixAt(p.slot, _pm); m.glow.instanceMatrix.needsUpdate = true; }
    if (p.state === 2) { m.col[p.slot * 3] = 0.2; m.col[p.slot * 3 + 1] = 0.18; m.col[p.slot * 3 + 2] = 0.17; m.mesh.instanceColor.needsUpdate = true; if (m.glow) { m.glow.instanceColor.array.fill(0.05, p.slot * 3, p.slot * 3 + 3); m.glow.instanceColor.needsUpdate = true; } }
    else if (p.tint) { m.col[p.slot * 3] = p.tint[0]; m.col[p.slot * 3 + 1] = p.tint[1]; m.col[p.slot * 3 + 2] = p.tint[2]; m.mesh.instanceColor.needsUpdate = true; }
    // 光晕跟随
    const def = p.def;
    if (p.halos.length) {
      const h = def.halo, cy = Math.cos(p.hd), sy = Math.sin(p.hd);
      if (p.state === 0) {
        if (def.cop) {
          const on = (K.time * 3 + p.slot) % 2 < 1;
          K.fx.sprites.set(p.halos[0], p.x, p.y + h[1], p.z, h[3], h[4], h[5], h[6], on ? 0.9 : 0);
          K.fx.sprites.set(p.halos[1], p.x, p.y + h[1], p.z, h[3], h[4], h[5], h[6], on ? 0 : 0.9);
        } else K.fx.sprites.set(p.halos[0], p.x + h[0] * cy + h[2] * sy, p.y + h[1], p.z - h[0] * sy + h[2] * cy, h[3], h[4], h[5], h[6], h[7] * (p.type === 'lamp' || p.type === 'shelter' ? K.DAYK : 1));
      }
    }
  },
  blast(x, y, z, r, power, ix, iy, iz) {
    for (const p of this.list) {
      if (p.state !== 0 && p.state !== 1) continue;
      const dx = p.x - x, dy = p.y + p.def.hgt * 0.4 - y, dz = p.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.def.rad;
      if (d > r) continue;
      const f = 1 - Math.max(0, d) / r, dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const sp = (power * 0.085 + 14) * (0.35 + f) / Math.sqrt(p.def.mass);
      p.vx += (dx / dl * 0.8 + (ix || 0) * 0.5) * sp; p.vy += (Math.abs(dy / dl) * 0.5 + 0.55) * sp; p.vz += (dz / dl * 0.8 + (iz || 0) * 0.5) * sp;
      p.wx = (K.R() - 0.5) * sp * 0.5; p.wy = (K.R() - 0.5) * sp * 0.3; p.wz = (K.R() - 0.5) * sp * 0.5;
      p.hp -= power * f * 0.25;
      if (p.state === 0) {
        p.state = 1;
        if (p.def.hydrant && p.hp < 60) K.game.addEmitter('water', p.x, p.y0 + 0.5, p.z, 26);
        for (const h of p.halos) K.fx.sprites.hide(h);
      }
      p.scared = 25;
    }
  },
  update(dt) {
    const mon = K.monster, t = K.time;
    const mx = mon ? mon.pos.x : 0, mz = mon ? mon.pos.z : 0;
    for (const p of this.list) {
      if (p.state === 0) {
        if (p.veh && p.route) {
          const tgt = p.route[p.wp], dx = tgt[0] - p.x, dz = tgt[1] - p.z;
          if (dx * dx + dz * dz < 9) p.wp = (p.wp + 1) % p.route.length;
          const dm = (p.x - mx) * (p.x - mx) + (p.z - mz) * (p.z - mz);
          if (dm < 85 * 85) p.scared = Math.max(p.scared, 5);
          if (p.scared > 0) p.scared -= dt;
          p.speed = K.damp(p.speed, p.scared > 0 ? 0 : p.cruise, 2.2, dt);
          if (p.speed > 0.3) {
            p.hd += K.angDiff(p.hd, Math.atan2(dx, dz)) * Math.min(1, 4 * dt);
            const nx = p.x + Math.sin(p.hd) * p.speed * dt, nz = p.z + Math.cos(p.hd) * p.speed * dt;
            const by = K.bridgeY(nz);
            let y;
            if (by > -1e8 && Math.abs(nx - MAP.BRX) < 9) { y = by; if (!K.world.bodyAt(nx, y - 0.5, nz)) { p.speed = 0; p.scared = 1e9; } }
            else y = K.groundY(nx, nz);
            p.x = nx; p.z = nz; p.y = y;
            p.qy = Math.sin(p.hd / 2); p.qw = Math.cos(p.hd / 2);
            this.write(p);
          }
        } else if (p.def.signal) {
          const c = Math.floor((t * 0.12 + p.phase * 0.5) % 1 * 4), m = this.meshes.signal;
          const cc = c === 0 ? [0.2, 1, 0.4] : c === 1 ? [1, 0.8, 0.1] : c === 2 ? [1, 0.15, 0.1] : [1, 0.15, 0.1];
          m.glow.instanceColor.array[p.slot * 3] = cc[0]; m.glow.instanceColor.array[p.slot * 3 + 1] = cc[1]; m.glow.instanceColor.array[p.slot * 3 + 2] = cc[2];
          m.glow.instanceColor.needsUpdate = true;
          const h = p.def.halo;
          K.fx.sprites.set(p.halos[0], p.x + h[0] * Math.cos(p.hd), p.y + h[1], p.z - h[0] * Math.sin(p.hd), h[3], cc[0], cc[1], cc[2], 0.6);
        }
        continue;
      }
      if (p.state !== 1) continue;
      p.vy -= K.GRAV * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const h = 0.5 * dt;
      const ax = p.wx, ay = p.wy, az = p.wz, qx = p.qx, qy = p.qy, qz = p.qz, qw = p.qw;
      p.qx += h * (ax * qw + ay * qz - az * qy); p.qy += h * (ay * qw + az * qx - ax * qz); p.qz += h * (az * qw + ax * qy - ay * qx); p.qw += h * (-ax * qx - ay * qy - az * qz);
      const il = 1 / Math.sqrt(p.qx * p.qx + p.qy * p.qy + p.qz * p.qz + p.qw * p.qw); p.qx *= il; p.qy *= il; p.qz *= il; p.qw *= il;
      const gy = K.groundY(p.x, p.z) + p.def.rad * 0.6;
      const wy = K.waterY(p.x, p.z);
      if (wy > -1e8 && p.y < wy && !p.wet) { p.wet = true; K.fx.splash(p.x, wy, p.z, 3); K.audio.splash(0.6); }
      if (p.y < gy) {
        p.y = gy;
        if (p.vy < -9) {
          p.hp -= -p.vy * 2.2;
          K.fx.dust(p.x, p.y, p.z, 4, 2.2, 0.8);
          if (p.veh && p.hp <= 0 && !p.blown) { p.blown = true; K.game.explode(p.x, p.y + 1, p.z, 7, 260, 0, 1, 0); }
          K.audio.crash(Math.min(1, -p.vy * 0.03));
        }
        p.vy = -p.vy * 0.3; p.vx *= 0.62; p.vz *= 0.62; p.wx *= 0.55; p.wy *= 0.55; p.wz *= 0.55;
        if (p.vy < 1.5) p.vy = 0;
        if (p.vy === 0 && p.vx * p.vx + p.vz * p.vz < 4 && p.wx * p.wx + p.wy * p.wy + p.wz * p.wz < 1.5) { p.state = 2; p.vx = p.vy = p.vz = 0; }
      }
      this.write(p);
    }
  },
  reset() {
    for (const p of this.list) {
      p.state = 0; p.hp = 100; p.x = p.x0; p.z = p.z0; p.y = K.groundY(p.x0, p.z0); p.vx = p.vy = p.vz = 0; p.wx = p.wy = p.wz = 0;
      p.qx = 0; p.qy = Math.sin(p.hd / 2); p.qz = 0; p.qw = Math.cos(p.hd / 2); p.scared = 0; p.wet = false; p.blown = false; p.speed = 0;
      const m = this.meshes[p.type];
      m.col[p.slot * 3] = p.tint ? p.tint[0] : 1; m.col[p.slot * 3 + 1] = p.tint ? p.tint[1] : 1; m.col[p.slot * 3 + 2] = p.tint ? p.tint[2] : 1;
      if (m.glow) { m.glow.instanceColor.array.fill(1, p.slot * 3, p.slot * 3 + 3); }
      this.write(p);
    }
    this.refresh();
  },
});

// ---------- 直升机与导弹 ----------
const HL = (K.helis = {
  list: [], missiles: [], body: null, rotor: null, mmesh: [],
  init() {
    const body = mergeGeo([[BX_(2.2, 2.2, 6), 0x4a5340, TM(0, 0, 0)], [IC_(1.5, 1), 0x56604a, TM(0, 0.1, 2.6)], [BX_(1.9, 1.2, 0.1), 0x1a2430, TM(0, 0.3, 3.3)], [BX_(0.6, 0.6, 6.5), 0x4a5340, TM(0, 0.5, -5.5)], [BX_(0.14, 2.2, 1.0), 0x4a5340, TM(0, 1.4, -8.2)], [BX_(3.6, 0.14, 0.14), 0x2a2d32, TM(0, 0.2, -8.0)], [BX_(0.14, 0.14, 5), 0x2a2d32, TM(1.2, -1.6, 0.4)], [BX_(0.14, 0.14, 5), 0x2a2d32, TM(-1.2, -1.6, 0.4)], [BX_(0.14, 0.6, 0.14), 0x2a2d32, TM(1.2, -1.3, 2)], [BX_(0.14, 0.6, 0.14), 0x2a2d32, TM(-1.2, -1.3, 2)], [BX_(0.5, 0.5, 1.6), 0x2a2d32, TM(0.9, -0.9, 0)], [BX_(0.5, 0.5, 1.6), 0x2a2d32, TM(-0.9, -0.9, 0)]]);
    const rotor = mergeGeo([[BX_(11.5, 0.08, 0.4), 0x1c1d20, TM(0, 0, 0)], [BX_(0.4, 0.08, 11.5), 0x1c1d20, TM(0, 0, 0)], [CY_(0.3, 0.3, 0.6, 8), 0x2a2d32, TM(0, -0.2, 0)]]);
    this.body = body; this.rotor = rotor;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const bm = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 }));
      const rm = new THREE.Mesh(rotor, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4, transparent: true, opacity: 0.8 }));
      rm.position.y = 1.5; g.add(bm); g.add(rm); g.visible = false;
      K.scene.add(g);
      this.list.push({ g, rm, x: 0, y: 90, z: 0, state: 0, ang: i * 2.1, dir: i & 1 ? 1 : -1, rad: 120 + i * 22, alt: 78 + i * 9, fire: 3 + i * 2, vx: 0, vy: 0, vz: 0, spin: 0, halo: K.fx.sprites.add(0, 0, 0, 6, 1, 0.2, 0.15, 0) });
    }
    const mg = mergeGeo([[BX_(0.3, 0.3, 2.2), 0xd8d8d4, TM(0, 0, 0)], [BX_(0.9, 0.06, 0.5), 0x2a2d32, TM(0, 0, -0.9)], [BX_(0.06, 0.9, 0.5), 0x2a2d32, TM(0, 0, -0.9)]]);
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0xffe0b0, toneMapped: false })); m.visible = false; K.scene.add(m); this.mmesh.push(m); }
  },
  reset() {
    for (const h of this.list) { h.state = 0; h.g.visible = false; K.fx.sprites.hide(h.halo); h.fire = 2 + K.R() * 4; }
    for (const m of this.missiles) { m.mesh.visible = false; K.fx.sprites.hide(m.halo); }
    this.missiles.length = 0;
  },
  update(dt) {
    const mon = K.monster, t = K.time;
    for (const h of this.list) {
      if (h.state === 2) continue;
      if (h.state === 0) {
        if (!h.g.visible) { h.g.visible = true; h.x = mon.pos.x + Math.cos(h.ang) * h.rad * 1.6; h.z = mon.pos.z + Math.sin(h.ang) * h.rad * 1.6; h.y = h.alt; }
        h.ang += h.dir * dt * 0.22;
        const rr = h.rad * (1 + (h.scared || 0) * 0.8);
        const tx = mon.pos.x + Math.cos(h.ang) * rr, tz = mon.pos.z + Math.sin(h.ang) * rr, ty = h.alt + Math.sin(t * 0.7 + h.ang) * 3;
        const px = h.x, pz = h.z;
        h.x = K.damp(h.x, tx, 0.7, dt); h.z = K.damp(h.z, tz, 0.7, dt); h.y = K.damp(h.y, ty, 1.2, dt);
        const sp = Math.hypot(h.x - px, h.z - pz) / Math.max(dt, 1e-3);
        const hx = mon.pos.x - h.x, hz = mon.pos.z - h.z, yaw = Math.atan2(hx, hz);
        h.g.position.set(h.x, h.y, h.z);
        h.g.rotation.set(0.12 + sp * 0.004, yaw, Math.sin(t * 1.3 + h.ang) * 0.05, 'YXZ');
        h.rm.rotation.y += dt * 38;
        K.fx.sprites.set(h.halo, h.x, h.y - 1.7, h.z, 5, 1, 0.15, 0.1, (t * 2) % 1 < 0.2 ? 1 : 0.15);
        if (h.scared > 0) h.scared -= dt;
        h.fire -= dt;
        if (h.fire <= 0 && !(h.scared > 0)) {
          h.fire = 3.2 + K.R() * 3.2;
          const tx2 = mon.pos.x + (K.R() - 0.5) * 24, ty2 = mon.pos.y + 22 + K.R() * 22, tz2 = mon.pos.z + (K.R() - 0.5) * 24;
          const dx = tx2 - h.x, dy = ty2 - (h.y - 1), dz = tz2 - h.z, dl = Math.hypot(dx, dy, dz) || 1;
          this.launch(h.x, h.y - 1.2, h.z, dx / dl * 95, dy / dl * 95, dz / dl * 95);
        }
      } else if (h.state === 1) {
        h.vy -= K.GRAV * 0.7 * dt;
        h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
        h.g.position.set(h.x, h.y, h.z);
        h.g.rotation.y += h.spin * dt; h.g.rotation.z += h.spin * 0.4 * dt;
        if (K.R() < 0.7) K.fx.smoke(h.x, h.y, h.z, 3, true, 2.2);
        if (K.R() < 0.4) K.fx.fire(h.x, h.y, h.z, 2.6);
        const gy = K.groundY(h.x, h.z);
        if (h.y < gy + 2 || K.world.bodyAt(h.x, h.y, h.z)) {
          K.game.explode(h.x, Math.max(h.y, gy + 2), h.z, 15, 560, 0, 1, 0);
          h.state = 2; h.g.visible = false; K.fx.sprites.hide(h.halo);
        }
      }
    }
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      m.mesh.position.set(m.x, m.y, m.z); m.mesh.lookAt(m.x + m.vx, m.y + m.vy, m.z + m.vz);
      K.fx.sprites.set(m.halo, m.x, m.y, m.z, 6, 1, 0.75, 0.4, 0.95);
      K.fx.addSys.spawn(m.x, m.y, m.z, (K.R() - 0.5) * 2, (K.R() - 0.5) * 2, (K.R() - 0.5) * 2, 0.8 + K.R() * 0.5, 1.4, 3.6, 0.75, 0.75, 0.78, 0.4, 1, -0.5, 0.5, 0.1);
      K.fx.addSys.spawn(m.x, m.y, m.z, 0, 0, 0, 0.12, 3.5, 1, 1, 0.8, 0.5, 0.9, 3, 0, 0, 0.01);
      const cx = mon.pos.x - m.x, cy = mon.pos.y + 28 - m.y, cz = mon.pos.z - m.z;
      const hitMon = cx * cx + cy * cy * 0.4 + cz * cz < 12 * 12;
      if (hitMon || m.life <= 0 || m.y < K.groundY(m.x, m.z) + 0.5 || (m.y > 1 && K.world.bodyAt(m.x, m.y, m.z))) {
        K.game.explode(m.x, m.y, m.z, 8, 330, 0, 1, 0);
        m.mesh.visible = false; K.fx.sprites.hide(m.halo);
        this.missiles[i] = this.missiles[this.missiles.length - 1]; this.missiles.pop();
      }
    }
  },
  launch(x, y, z, vx, vy, vz) {
    const mesh = this.mmesh.find(m => !m.visible); if (!mesh) return;
    mesh.visible = true;
    this.missiles.push({ x, y, z, vx, vy, vz, life: 4, mesh, halo: K.fx.sprites.add(x, y, z, 6, 1, 0.75, 0.4, 0.95) });
    K.audio.zap();
  },
  // 攻击波及直升机
  blast(x, y, z, r) {
    for (const h of this.list) {
      if (h.state !== 0) continue;
      const dx = h.x - x, dy = h.y - y, dz = h.z - z;
      if (dx * dx + dy * dy + dz * dz > r * r) continue;
      h.state = 1; h.vx = dx * 0.5 + (K.R() - 0.5) * 14; h.vz = dz * 0.5 + (K.R() - 0.5) * 14; h.vy = 6 + K.R() * 6; h.spin = (K.R() < 0.5 ? -1 : 1) * (3 + K.R() * 3);
      K.fx.explosion(h.x, h.y, h.z, 9); K.audio.boom(9); K.game.addScore(2500000, '击落直升机');
      K.fx.sprites.hide(h.halo);
    }
  },
  scare() { for (const h of this.list) if (h.state === 0) h.scared = 7; },
});

// ---------- 鸟群 ----------
const BD = (K.birds = {
  n: 0, flocks: [], x: null, y: null, z: null, vx: null, vy: null, vz: null, ph: null, sc: null, mesh: null,
  init() {
    const N = 150; this.n = N;
    this.x = new Float32Array(N); this.y = new Float32Array(N); this.z = new Float32Array(N);
    this.vx = new Float32Array(N); this.vy = new Float32Array(N); this.vz = new Float32Array(N);
    this.ph = new Float32Array(N); this.sc = new Float32Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.22, -0.8, 1, -0.06, 0, 0, 0.3, 0, 0, -0.22, 0.8, 1, -0.06], 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x14141a, side: THREE.DoubleSide }), N);
    this.mesh.frustumCulled = false; K.scene.add(this.mesh);
    const homes = [[-120, 38, 45], [60, -140, 55], [-150, 150, 30], [20, 250, 40]];
    for (let f = 0; f < 4; f++) {
      const fl = { hx: homes[f][0], hy: homes[f][1], hz: homes[f][2], a: K.R() * 6, r: 30 + K.R() * 30, i0: f * 38 };
      for (let i = 0; i < 38; i++) {
        const q = fl.i0 + i, a = K.R() * 6.28, d = K.R() * 14;
        this.x[q] = fl.hx + Math.cos(a) * d; this.y[q] = fl.hy + (K.R() - 0.5) * 8; this.z[q] = fl.hz + Math.sin(a) * d;
        this.ph[q] = K.R() * 6.28; this.sc[q] = 0;
      }
      this.flocks.push(fl);
    }
  },
  scare(x, y, z, r) {
    for (const f of this.flocks) {
      if ((f.hx - x) ** 2 + (f.hz - z) ** 2 > r * r) continue;
      for (let i = f.i0; i < f.i0 + 38; i++) {
        const dx = this.x[i] - x, dz = this.z[i] - z, dl = Math.hypot(dx, dz) || 1, sp = 18 + K.R() * 22;
        this.vx[i] = dx / dl * sp; this.vz[i] = dz / dl * sp; this.vy[i] = 6 + K.R() * 14; this.sc[i] = 3 + K.R() * 3;
      }
    }
  },
  update(dt) {
    const t = K.time, N = this.n;
    for (const f of this.flocks) {
      f.a += dt * 0.12;
      const cx = f.hx + Math.cos(f.a) * f.r, cz = f.hz + Math.sin(f.a) * f.r;
      for (let i = f.i0; i < f.i0 + 38; i++) {
        let x = this.x[i], y = this.y[i], z = this.z[i];
        const ph = this.ph[i];
        if (this.sc[i] > 0) {
          this.sc[i] -= dt;
          this.vx[i] *= 1 - 0.8 * dt; this.vz[i] *= 1 - 0.8 * dt; this.vy[i] *= 1 - 0.8 * dt;
        } else {
          const tx = cx + Math.cos(ph + t * 0.3) * 10, tz = cz + Math.sin(ph + t * 0.3) * 10, ty = f.hy + Math.sin(ph * 3 + t * 0.5) * 4;
          this.vx[i] = K.damp(this.vx[i], (tx - x) * 0.6, 2, dt); this.vz[i] = K.damp(this.vz[i], (tz - z) * 0.6, 2, dt); this.vy[i] = K.damp(this.vy[i], (ty - y) * 0.6, 2, dt);
        }
        x += this.vx[i] * dt; y += this.vy[i] * dt; z += this.vz[i] * dt;
        this.x[i] = x; this.y[i] = y; this.z[i] = z;
        const hd = Math.atan2(this.vx[i], this.vz[i]);
        _pq.setFromAxisAngle(_pv.set(0, 1, 0), hd);
        _pm.compose(_pv.set(x, y, z), _pq, _ps.set(1, Math.sin(t * 14 + ph) * 0.9, 1));
        this.mesh.setMatrixAt(i, _pm);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  },
});
