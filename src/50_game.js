// ============================================================
// 游戏主控：渲染、输入、镜头、HUD、玩法（计时赛 / 自由破坏 / 重建）
// ============================================================
K.FOG_D = 0.0010; K.FOGC = [0.74, 0.82, 0.92];
const QUALITY = {
  high: { pr: 2, shadow: 4096, shadows: true, msaa: 4, ao: true, bloom: true, refl: 0.75 },
  mid: { pr: 1.25, shadow: 2048, shadows: true, msaa: 2, ao: true, bloom: true, refl: 0.5 },
  low: { pr: 1, shadow: 1024, shadows: false, msaa: 0, ao: false, bloom: false, refl: 0 },
};
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');

const G = (K.game = {
  state: 'boot', mode: 'timed', timeLeft: 300, score: 0, shown: 0, heat: 0, combo: 1,
  slowT: 0, slowK: 1, slowToggle: false, shakeAmt: 0, emitters: [], timers: [], rebuildHold: 0,
  stats: { voxels: 0, biggest: 0, helis: 0, leveled: 0 }, objectives: [], marks: [], muted: false,
  cam: { yaw: Math.PI / 2, pitch: 0.24, dist: 104, cur: 104, kick: 0 }, camOverride: null,
  inp: { mx: 0, mz: 0, sprint: false, camYaw: 0, camPitch: 0 },
  keys: {}, mouseL: false, mouseR: false, locked: false, test: false, hudT: 0, miniT: 0, fps: 60, slowFrames: 0, quality: 'mid',

  // ---------- 启动 ----------
  boot() {
    const canvas = $('gl');
    const r = (K.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    K.scene = new THREE.Scene();
    K.scene.fog = new THREE.FogExp2(0xbdd1eb, K.FOG_D);
    K.camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.5, 7000);
    K.post.init(r, K.scene, K.camera);
    this.applyQuality('mid', true);
    addEventListener('resize', () => this.resize());
    // 灯光
    const sun = (K.sun = new THREE.DirectionalLight(0xfff2de, 3.9));
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -180; sc.right = 180; sc.top = 180; sc.bottom = -180; sc.near = 20; sc.far = 760;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.55;
    K.scene.add(sun); K.scene.add(sun.target);
    K.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x8a8272, 1.05));
    // 世界
    const plan = planCity();
    this.applyQuality(this.quality, true);
    K.fx.init(K.FOGC, K.FOG_D);
    K.buildTerrain(plan);
    K.sky = makeSky();
    K.buildWater();
    K.debris.init();
    this.city = K.buildCity();
    K.bridge = K.buildBridge();
    K.buildDam();
    K.world.build();
    K.props.init();
    K.helis.init();
    K.birds.init();
    K.monster.init();
    this.initMini();
    this.bind();
    $('load').style.display = 'none';
    this.last = performance.now();
    this._frame = t => this.frame(t);
    const q = new URLSearchParams(location.search);
    if (q.get('q')) this.applyQuality(q.get('q'), true);
    if (q.get('test')) { this.test = true; this.start('free', true); }
    else { this.state = 'menu'; $('menu').classList.add('on'); }
    requestAnimationFrame(this._frame);
  },
  resize() {
    const r = K.renderer;
    r.setSize(innerWidth, innerHeight, false);
    K.camera.aspect = innerWidth / innerHeight; K.camera.updateProjectionMatrix();
  },
  applyQuality(name, silent) {
    this.quality = name; const q = QUALITY[name];
    K.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.pr));
    if (K.sun) { K.sun.castShadow = q.shadows; K.sun.shadow.mapSize.set(q.shadow, q.shadow); if (K.sun.shadow.map) { K.sun.shadow.map.dispose(); K.sun.shadow.map = null; } }
    K.renderer.setSize(innerWidth, innerHeight, false);
    if (K.post && K.post.r) K.post.configure({ msaa: q.msaa, ao: q.ao, bloom: q.bloom, refl: q.refl > 0, reflScale: q.refl || 0.5 });
    if (!silent) { for (const id of ['qSel', 'qSel2']) $(id).value = name; this.toast('画质：' + { high: '高', mid: '中', low: '低' }[name]); }
  },

  // ---------- 流程 ----------
  resetWorld() {
    K.world.restore(); K.chunks.clear(); K.debris.clear(); K.fx.clear(); K.props.reset(); K.helis.reset(); K.monster.reset();
    this.emitters.length = 0; this.timers.length = 0; this.marks.length = 0; this.bridgeDown = false;
    MAP.breached = false; MAP.flood = 0; MAP.riverY = -2.5; MAP.resY = 32;
    K.waterRiver.position.y = MAP.riverY; K.waterRes.position.y = MAP.resY;
    for (const b of K.world.bodies) { b.leveled = false; if (b.explosive) b.explosive.done = false; }
    this.score = 0; this.shown = 0; this.heat = 0; this.combo = 1; this.shakeAmt = 0; this.rebuildHold = 0;
    this.stats = { voxels: 0, biggest: 0, helis: 0, leveled: 0 };
    this.cam.yaw = Math.PI / 2; this.cam.pitch = 0.24; this.cam.cur = this.cam.dist;
  },
  start(mode, noLock) {
    K.audio.init();
    this.mode = mode; this.timeLeft = 300; this.slowToggle = false;
    this.resetWorld();
    this.initObjectives();
    this.drawMini();
    this.state = 'play';
    for (const id of ['menu', 'pause', 'res']) $(id).classList.remove('on');
    $('hud').classList.add('on');
    $('mode').textContent = mode === 'timed' ? '限时破坏赛' : '自由破坏';
    $('a6').style.display = mode === 'timed' ? 'none' : '';
    $('hint').innerHTML = '<b>WASD</b> 移动 · <b>Shift</b> 冲刺 · <b>鼠标</b> 视角 · <b>滚轮</b> 远近<br><b>左键</b> 出拳 · <b>右键</b> 甩尾 · <b>空格</b> 超声波炸弹<br>' + (mode === 'timed' ? '<b>T</b> 慢动作 · <b>Esc</b> 暂停' : '<b>按住 X</b> 重建城市 · <b>T</b> 慢动作 · <b>Esc</b> 暂停');
    if (!noLock) this.lock();
    this.toast(mode === 'timed' ? '5 分钟内造成尽可能大的破坏！' : '自由破坏：没有时间限制，按住 X 可重建城市', true);
  },
  lock() { const c = $('gl'); if (c.requestPointerLock) { try { const p = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { } } },
  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause'; $('pause').classList.add('on'); this.mouseL = this.mouseR = false;
    if (document.exitPointerLock) document.exitPointerLock();
    K.audio.setRumble(0);
  },
  resume(lock) {
    if (this.state !== 'pause') return;
    this.state = 'play'; $('pause').classList.remove('on'); this.last = performance.now();
    // 浏览器在按 Esc 退出锁定后的一小段时间内会拒绝重新锁定：此时交给下一次点击去锁定
    if (lock === false) this.toast('点击画面以锁定鼠标'); else this.lock();
  },
  toMenu() {
    this.state = 'menu'; for (const id of ['pause', 'res']) $(id).classList.remove('on');
    $('hud').classList.remove('on'); $('menu').classList.add('on');
    if (document.exitPointerLock) document.exitPointerLock();
    K.audio.setRumble(0);
  },
  finish() {
    this.state = 'result'; this.mouseL = this.mouseR = false;
    if (document.exitPointerLock) document.exitPointerLock();
    const pct = K.world.destroyedRatio() * 100;
    $('rScore').textContent = '$' + fmt(this.score); $('rPct').textContent = pct.toFixed(1) + '%';
    $('rBld').textContent = this.stats.leveled + ' 栋'; $('rBig').textContent = fmt(this.stats.biggest) + ' 块'; $('rHeli').textContent = this.stats.helis + ' 架';
    const land = [];
    if (K.bridge.integrity < 0.6) land.push('大桥');
    if (MAP.breached) land.push('大坝');
    if (this.city.find(b => b.tag === 'hotel').integrity < 0.5) land.push('酒店');
    $('rLand').textContent = land.length ? '已摧毁：' + land.join(' / ') : '均完好';
    const s = this.score;
    $('rank').textContent = s > 6e8 ? '灭 世 巨 兽' : s > 3.5e8 ? '破 坏 王' : s > 1.5e8 ? '城 市 终 结 者' : s > 5e7 ? '街 区 霸 主' : '迷 路 的 怪 兽';
    $('res').classList.add('on');
    K.audio.good();
  },

  // ---------- 事件 ----------
  shake(a) { this.shakeAmt = Math.min(1.4, Math.max(this.shakeAmt, a)); },
  slowmo(k, dur) { this.slowK = k; this.slowT = dur; },
  later(delay, fn) { this.timers.push({ t: delay, fn }); },
  addEmitter(type, x, y, z, life) { if (this.emitters.length < 70) this.emitters.push({ type, x, y, z, life }); },
  toast(html, big) {
    const box = $('toasts'), el = document.createElement('div');
    el.className = 'toast' + (big ? ' big' : ''); el.innerHTML = html;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3400);
  },
  addScore(v, label) { this.score += v * this.combo; if (label) this.toast(label + '<b>+$' + fmt(v * this.combo) + '</b>'); },
  onDestroy(value, count, x, y, z) {
    this.score += value * this.combo; this.heat += value; this.stats.voxels += count;
    if (count > this.stats.biggest) this.stats.biggest = count;
    if (x !== 0 && this.marks.length < 24) this.marks.push({ x, z, t: 1.2 });
  },
  explode(x, y, z, r, power, ix, iy, iz, sonic) {
    K.fx.explosion(x, y, z, r);
    if (sonic) {
      K.fx.addSys.spawn(x, y, z, 0, 0, 0, 0.28, r * 4, r * 9, 0.7, 0.97, 1, 1, 3, 0, 0, 0.01);
      K.fx.ring(x, y, z, 0, 1, 0, r * 0.4, r * 3.2, 0.6, 0.5, 0.92, 1, 0.9, 0.12);
      K.fx.ring(x, y, z, 0, 1, 0, r * 0.2, r * 2.0, 0.45, 0.8, 0.98, 1, 0.9, 0.2);
      $('flash').style.transition = 'none'; $('flash').style.opacity = 0.5;
      requestAnimationFrame(() => { $('flash').style.transition = 'opacity .6s'; $('flash').style.opacity = 0; });
    }
    K.world.hitSphere(x, y, z, r, power, ix, iy, iz, r * 2.6, 280);
    K.props.blast(x, y, z, r * 1.5, power, ix, iy, iz);
    K.helis.blast(x, y, z, r * 0.9);
    K.birds.scare(x, y, z, r * 4.5);
    K.audio.boom(r); if (K.R() < 0.7) K.audio.glass();
    this.shake(Math.min(1.3, 0.25 + r * 0.03));
    this.marks.push({ x, z, t: 1.2 });
    if (this.emitters.length < 50 && K.world.bodyAt(x, y, z) === null && K.R() < 0.5) this.addEmitter('fire', x, Math.max(y, K.groundY(x, z) + 1), z, 14 + K.R() * 14);
    if (sonic) this.slowmo(0.3, 0.35);
  },

  // ---------- 目标 ----------
  initObjectives() {
    const hotel = this.city.find(b => b.tag === 'hotel');
    this.objectives = [
      { text: '夷平 <b>3</b> 栋建筑', check: () => this.stats.leveled >= 3, prog: () => this.stats.leveled + '/3', reward: 5e6 },
      { text: '击垮 <b>金门大桥</b>', check: () => K.bridge.integrity < 0.62, prog: () => Math.round(K.bridge.integrity * 100) + '%', reward: 1.2e7 },
      { text: '炸开 <b>泰坦大坝</b>', check: () => MAP.breached, prog: () => '', reward: 2e7 },
      { text: '摧毁 <b>子午线大酒店</b>', check: () => hotel.integrity < 0.45, prog: () => Math.round(hotel.integrity * 100) + '%', reward: 1.5e7 },
      { text: '摧毁全城 <b>85%</b>', check: () => K.world.destroyedRatio() > 0.85, prog: () => (K.world.destroyedRatio() * 100).toFixed(0) + '%', reward: 5e7 },
    ];
    for (const o of this.objectives) o.done = false;
    this.refreshObjectives();
  },
  refreshObjectives() {
    $('objs').innerHTML = this.objectives.map(o => `<li class="${o.done ? 'done' : ''}"><span>${o.text}${o.done ? '' : '　' + o.prog()}</span></li>`).join('');
  },

  // ---------- 输入 ----------
  bind() {
    const cv = $('gl');
    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (this.state === 'play') {
        if (e.code === 'KeyT') { this.slowToggle = !this.slowToggle; this.toast(this.slowToggle ? '慢动作：开' : '慢动作：关'); $('a5').classList.toggle('act', this.slowToggle); }
        if (e.code === 'KeyM') { this.muted = !this.muted; K.audio.mute(this.muted); this.toast(this.muted ? '静音' : '音效：开'); }
        if (e.code === 'Escape' || e.code === 'KeyP') this.pause();
        if (e.code === 'Space' || e.code === 'KeyL') K.monster.start('sonic');
        if (e.code === 'KeyQ') K.monster.start('stomp');
        if (e.code === 'KeyF') K.monster.start('roar');
        if (e.code === 'KeyK') K.monster.start('whip');
        if (e.code === 'KeyJ') K.monster.start('punch');
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      } else if (this.state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) this.resume(false);
      else if (this.state === 'menu' && e.code === 'Enter') this.start('timed');
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    cv.addEventListener('mousedown', e => {
      if (this.state !== 'play') return;
      if (!this.locked && !this.test && !this.noLock) { this.lock(); return; }
      if (e.button === 0) this.mouseL = true; else if (e.button === 2) this.mouseR = true;
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseL = false; else if (e.button === 2) this.mouseR = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => {
      if (this.state !== 'play' || !(this.locked || this.noLock || this.mouseL || this.mouseR)) return;
      const s = 0.0024;
      this.cam.yaw -= e.movementX * s;
      this.cam.pitch = K.clamp(this.cam.pitch + e.movementY * s, -0.35, 1.1);
    });
    addEventListener('wheel', e => { if (this.state === 'play') this.cam.dist = K.clamp(this.cam.dist * (e.deltaY > 0 ? 1.1 : 0.9), 40, 190); }, { passive: true });
    document.addEventListener('pointerlockerror', () => { this.noLock = true; this.toast('未能锁定鼠标：直接移动鼠标即可转动视角'); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === cv;
      if (!this.locked && this.state === 'play' && !this.test) this.pause();
    });
    addEventListener('blur', () => { this.keys = {}; this.mouseL = this.mouseR = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    const click = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); K.audio.init(); K.audio.ui(); fn(); });
    click('bTimed', () => this.start('timed')); click('bFree', () => this.start('free'));
    click('bResume', () => this.resume()); click('bRestart', () => this.start(this.mode)); click('bMenu', () => this.toMenu());
    click('bAgain', () => this.start('timed')); click('bCont', () => { $('res').classList.remove('on'); this.mode = 'free'; this.state = 'play'; $('mode').textContent = '自由破坏'; $('a6').style.display = ''; this.lock(); });
    click('bMenu2', () => this.toMenu());
    $('qSel').addEventListener('change', e => this.applyQuality(e.target.value));
    $('qSel2').addEventListener('change', e => this.applyQuality(e.target.value));
    $('sSel').addEventListener('change', e => { this.muted = e.target.value === 'off'; K.audio.mute(this.muted); });
    // 触屏
    if ('ontouchstart' in window) this.bindTouch();
  },
  bindTouch() {
    const stick = $('stick'), knob = $('knob'); let sid = null, lx = 0, ly = 0, lid = null; this.touchV = { x: 0, y: 0 };
    $('touch').classList.add('on');
    stick.addEventListener('touchstart', e => { const t = e.changedTouches[0]; sid = t.identifier; e.preventDefault(); }, { passive: false });
    stick.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) if (t.identifier === sid) {
        const r = stick.getBoundingClientRect(); let dx = (t.clientX - r.left - r.width / 2) / 55, dy = (t.clientY - r.top - r.height / 2) / 55;
        const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
        this.touchV.x = dx; this.touchV.y = dy; knob.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => { for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; this.touchV.x = this.touchV.y = 0; knob.style.transform = ''; } };
    stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);
    $('gl').addEventListener('touchstart', e => { const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; if (this.state === 'play') this.lock(); }, { passive: true });
    $('gl').addEventListener('touchmove', e => {
      for (const t of e.changedTouches) if (t.identifier === lid) { this.cam.yaw -= (t.clientX - lx) * 0.006; this.cam.pitch = K.clamp(this.cam.pitch + (t.clientY - ly) * 0.006, -0.35, 1.1); lx = t.clientX; ly = t.clientY; }
    }, { passive: true });
    const tb = (id, fn) => $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); if (this.state === 'play') fn(); }, { passive: false });
    tb('t0', () => { this.mouseL = true; }); tb('t1', () => K.monster.start('whip')); tb('t2', () => K.monster.start('sonic')); tb('t3', () => K.monster.start('stomp'));
    $('t0').addEventListener('touchend', () => { this.mouseL = false; });
  },

  // ---------- 逻辑 ----------
  handleInput() {
    const k = this.keys, yaw = this.cam.yaw;
    let f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    if (this.touchV) { f -= this.touchV.y; r += this.touchV.x; }
    const inp = this.inp;
    inp.mx = Math.sin(yaw) * f - Math.cos(yaw) * r; inp.mz = Math.cos(yaw) * f + Math.sin(yaw) * r;
    inp.sprint = !!(k.ShiftLeft || k.ShiftRight); inp.camYaw = yaw; inp.camPitch = this.cam.pitch;
    if (this.mouseL || k.KeyJ) K.monster.start('punch');
    if (this.mouseR) K.monster.start('whip');
  },
  logic(dt, rdt) {
    if (this.mode === 'timed') { this.timeLeft -= dt; if (this.timeLeft <= 0) { this.timeLeft = 0; this.finish(); return; } }
    this.heat *= Math.exp(-dt / 2.4);
    const c = 1 + Math.min(4, Math.floor(this.heat / 1.2e7));
    if (c !== this.combo) {
      if (c > this.combo) { const el = $('combo'); el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 160); }
      this.combo = c;
    }
    for (const b of K.world.bodies) {
      if (!b.leveled && b.type === 'building' && b.initCount > 400 && b.integrity < 0.5) {
        b.leveled = true; this.stats.leveled++;
        const bonus = b.initCount * 500;
        this.score += bonus; this.toast((b.major ? '地标倒塌：' : '') + b.name + '<b>+$' + fmt(bonus) + '</b>', !!b.major);
        if (b.major) K.audio.good();
      }
      if (b.explosive && !b.explosive.done && b.integrity < 0.82) {
        b.explosive.done = true;
        const cx = (b.ox + b.mx) / 2, cz = (b.oz + b.mz) / 2;
        this.toast('加油站连环爆炸！', true);
        for (let i = 0; i < 6; i++) this.later(i * 0.16, () => this.explode(cx + (K.R() - 0.5) * 24, 3 + K.R() * 6, cz + (K.R() - 0.5) * 20, 17 + K.R() * 6, 760, 0, 1, 0));
      }
    }
    if (!this.bridgeDown && K.bridge.integrity < 0.62) { this.bridgeDown = true; this.toast('金门大桥断裂！', true); K.audio.good(); this.score += 1.2e7; }
    if (!MAP.breached && K.dam.integrity < 0.955) {
      const br = K.damBreach();
      if (br && br.n > 40) {
        MAP.breached = true; MAP.breachX = br.x; MAP.breachZ = br.z;
        this.toast('泰坦大坝溃决！洪水来袭', true); K.audio.boom(20); K.audio.good(); this.shake(1.2); this.score += 2e7;
        this.addEmitter('fire', br.x, 4, br.z, 20);
      }
    }
    let changed = false;
    for (const o of this.objectives) if (!o.done && o.check()) { o.done = true; changed = true; this.score += o.reward; this.toast('目标达成：' + o.text.replace(/<[^>]+>/g, '') + '<b>+$' + fmt(o.reward) + '</b>', true); K.audio.good(); }
    this.objT = (this.objT || 0) + rdt; if (changed || this.objT > 0.5) { this.objT = 0; this.refreshObjectives(); }
    // 定时器
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); } }
    // 重建
    if (this.keys.KeyX && this.mode === 'free') {
      this.rebuildHold += rdt;
      $('rebuild').style.display = 'block'; $('rbI').style.width = Math.min(100, this.rebuildHold / 1.1 * 100) + '%';
      if (this.rebuildHold >= 1.1) this.rebuild();
    } else if (this.rebuildHold > 0) { this.rebuildHold = 0; $('rebuild').style.display = 'none'; }
  },
  rebuild() {
    this.rebuildHold = 0; $('rebuild').style.display = 'none'; this.keys.KeyX = false;
    K.world.restore(); K.chunks.clear(); K.debris.clear(); K.fx.clear(); K.props.reset(); K.helis.reset();
    this.emitters.length = 0; this.timers.length = 0; this.bridgeDown = false;
    MAP.breached = false; MAP.flood = 0; MAP.riverY = -2.5; MAP.resY = 32; K.waterRiver.position.y = MAP.riverY; K.waterRes.position.y = MAP.resY;
    for (const b of K.world.bodies) { b.leveled = false; if (b.explosive) b.explosive.done = false; }
    this.toast('城市已重建', true); K.audio.good();
    K.fx.ring(K.monster.pos.x, 30, K.monster.pos.z, 0, 1, 0, 10, 420, 1.1, 0.5, 0.9, 1, 0.5, 0.05);
  },
  updateEmitters(dt) {
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.life -= dt;
      if (e.life <= 0) { this.emitters[i] = this.emitters[this.emitters.length - 1]; this.emitters.pop(); continue; }
      if (e.type === 'fire') {
        if (K.R() < dt * 16) K.fx.fire(e.x + (K.R() - 0.5) * 4, e.y, e.z + (K.R() - 0.5) * 4, 3 + K.R() * 4);
        if (K.R() < dt * 8) K.fx.smoke(e.x + (K.R() - 0.5) * 3, e.y + 3, e.z + (K.R() - 0.5) * 3, 4 + K.R() * 4, true, 4.5);
      } else {
        if (K.R() < dt * 34) K.fx.dustSys.spawn(e.x, e.y, e.z, (K.R() - 0.5) * 3, 17 + K.R() * 9, (K.R() - 0.5) * 3, 1.4, 1.6, 5.5, 0.8, 0.9, 1, 0.5, 1, 24, 0.3, 0.05);
      }
    }
  },
  updateWater(dt) {
    if (!MAP.breached) return;
    MAP.flood = Math.min(1, MAP.flood + dt / 55);
    const f = MAP.flood;
    MAP.riverY = K.lerp(-2.5, 1.5, Math.pow(f, 1.4)); MAP.resY = K.lerp(32, 19, f);
    K.waterRiver.position.y = MAP.riverY; K.waterRes.position.y = MAP.resY;
    const bx = MAP.breachX, bz = MAP.breachZ, D = K.fx.dustSys;
    for (let i = 0; i < 4; i++) D.spawn(bx + (K.R() - 0.5) * 6, MAP.resY - K.R() * 5, bz + (K.R() - 0.5) * 14, -12 - K.R() * 18, K.R() * 3, (K.R() - 0.5) * 6, 1.4 + K.R(), 5, 15, 0.82, 0.92, 0.98, 0.55, 1, 30, 0.1, 0.05);
    if (K.R() < 0.7) D.spawn(bx - 16 - K.R() * 16, MAP.riverY + 1, bz + (K.R() - 0.5) * 18, -6 - K.R() * 6, 4 + K.R() * 6, (K.R() - 0.5) * 8, 2 + K.R() * 2, 8, 32, 0.85, 0.9, 0.95, 0.3, 1, -0.5, 0.6);
    if (K.R() < 0.3) D.spawn(-40 - K.R() * 200, MAP.riverY + 0.5, MAP.RZ + (K.R() - 0.5) * 80, -8 - K.R() * 6, 1 + K.R() * 2, 0, 1.5, 6, 16, 0.8, 0.88, 0.95, 0.3, 1, 0, 0.2);
  },

  // ---------- 镜头 ----------
  updateCamera(dt) {
    const cam = K.camera, c = this.cam;
    let tx, ty, tz, px, py, pz;
    if (this.camOverride) {
      const o = this.camOverride; cam.position.set(o[0], o[1], o[2]); cam.lookAt(o[3], o[4], o[5]); cam.fov = o[6] || 58; cam.updateProjectionMatrix();
    } else if (this.state === 'menu' || this.state === 'boot') {
      const a = K.time * 0.05 + 0.6;
      px = -60 + Math.cos(a) * 250; pz = -30 + Math.sin(a) * 250; py = 105;
      cam.position.set(px, py, pz); cam.lookAt(-70, 38, -30);
      if (cam.fov !== 52) { cam.fov = 52; cam.updateProjectionMatrix(); }
    } else {
      const m = K.monster.pos, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      tx = m.x; ty = m.y + 34; tz = m.z;
      // 镜头不因建筑而缩短或抬高：遮挡交给材质里的"透视打洞"处理，保证怪兽始终看得见
      tx = m.x; ty = m.y + 34; tz = m.z;
      const dx = -Math.sin(c.yaw) * cp, dy = sp, dz = -Math.cos(c.yaw) * cp;
      c.cur = K.damp(c.cur, c.dist, 6, dt);
      px = tx + dx * c.cur; pz = tz + dz * c.cur; py = Math.max(ty + dy * c.cur, K.groundY(px, pz) + 3);
      const sh = this.shakeAmt * this.shakeAmt;
      cam.position.set(px + (Math.random() - 0.5) * sh * 3.4, py + (Math.random() - 0.5) * sh * 3.4, pz + (Math.random() - 0.5) * sh * 3.4);
      cam.lookAt(tx + (Math.random() - 0.5) * sh * 2.2, ty + (Math.random() - 0.5) * sh * 2.2, tz + (Math.random() - 0.5) * sh * 2.2);
      const fov = 58 + (K.monster.speed > 22 ? 5 : 0) + c.kick;
      c.kick = K.damp(c.kick, 0, 5, dt);
      if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = K.damp(cam.fov, fov, 6, dt); cam.updateProjectionMatrix(); }
    }
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.9);
    // 透视打洞参数
    const mm = K.monster.pos, see = this.state !== 'menu' && this.state !== 'boot' && !this.camOverride;
    K.SEE.uSee.value.set(mm.x, mm.y + 30, mm.z); K.SEE.uSeeR.value = see ? 0.3 : 0;
    if (see) { _v.set(mm.x, mm.y + 30, mm.z).project(cam); K.SEE.uSeeUV.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5); }
    // 阴影跟随
    const s = K.sun, m = K.monster.pos;
    s.target.position.set(m.x, 0, m.z); s.position.set(m.x + SUN_DIR.x * 360, SUN_DIR.y * 360, m.z + SUN_DIR.z * 360); s.target.updateMatrixWorld();
  },

  // ---------- HUD ----------
  updateHUD(rdt) {
    if (this.state !== 'play') return;
    const t = this.mode === 'timed' ? Math.max(0, Math.ceil(this.timeLeft)) : Math.floor(K.time);
    const ts = this.mode === 'timed' ? Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') : '∞';
    if (ts !== this._ts) { this._ts = ts; $('timer').textContent = ts; $('timer').classList.toggle('low', this.mode === 'timed' && t <= 30); }
    this.shown = K.damp(this.shown, this.score, 9, rdt); if (Math.abs(this.shown - this.score) < 1) this.shown = this.score;
    const ss = fmt(this.shown); if (ss !== this._ss) { this._ss = ss; $('scoreN').textContent = ss; }
    const cb = 'x' + this.combo; if (cb !== this._cb) { this._cb = cb; $('combo').textContent = this.combo > 1 ? cb + ' 连击' : 'x1'; }
    this.hudT += rdt;
    if (this.hudT > 0.25) {
      this.hudT = 0;
      const pct = K.world.destroyedRatio() * 100;
      $('pct').textContent = pct.toFixed(1) + '%'; $('barI').style.width = pct + '%';
      const a = K.monster.act;
      for (let i = 0; i < 3; i++) $('a' + i).classList.toggle('act', !!a && a.type === ['punch', 'whip', 'sonic'][i]);
      $('a3').classList.toggle('act', !!a && a.type === 'stomp'); $('a4').classList.toggle('act', !!a && a.type === 'roar');
      const cd = $('a2').firstElementChild.nextElementSibling.nextElementSibling;
      cd.style.width = a && a.type === 'sonic' ? Math.min(100, a.t / a.tHit * 100) + '%' : '0';
    }
    this.miniT += rdt; if (this.miniT > 0.12) { this.miniT = 0; this.drawMini(); }
  },
  initMini() {
    const S = 380, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const c = cv.getContext('2d'), P = v => (v + 320) / 640 * S, L = v => v / 640 * S;
    c.fillStyle = '#2a3322'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#3d4a30'; c.fillRect(P(150), 0, S - P(150), S);
    c.fillStyle = '#5b7f8c'; c.fillRect(P(132), P(MAP.RZ - 46), P(205) - P(132), L(92)); c.fillRect(P(221), P(MAP.RZ - 70), S - P(221), L(140));
    c.fillStyle = '#4b4e55'; c.fillRect(P(-272), P(-252), L(344), L(320));
    for (const a of MAP.AV) c.fillRect(P(a - 10), P(-252), L(20), L(264));
    for (const s of MAP.ST) c.fillRect(P(-272), P(s - 10), L(344), L(20));
    c.fillStyle = '#3f5a34'; c.fillRect(P(-272), P(14), L(344), L(52));
    c.fillStyle = '#4b4e55'; c.fillRect(P(-272), P(202), L(344), L(88));
    this.miniBg = cv; this.miniP = P;
  },
  drawMini() {
    const cv = $('mini'), c = cv.getContext('2d'), P = this.miniP, L = v => v / 640 * 380;
    c.drawImage(this.miniBg, 0, 0);
    for (const b of K.world.bodies) {
      if (!b.foot || b.integrity <= 0.02) continue;
      const f = b.foot, a = b.integrity;
      if (b.type === 'dam') c.fillStyle = `rgba(200,${120 + a * 100},${90 + a * 90},${0.5 + a * 0.5})`;
      else if (b.type === 'bridge') c.fillStyle = `rgba(255,${90 + a * 110},${60 + a * 80},${0.5 + a * 0.5})`;
      else if (b.type === 'special') c.fillStyle = `rgba(255,210,80,${a})`;
      else c.fillStyle = `rgba(${255 - a * 90},${120 + a * 110},${90 + a * 110},${0.35 + a * 0.6})`;
      c.fillRect(P(f[0]), P(f[1]), Math.max(2, L(f[2] - f[0])), Math.max(2, L(f[3] - f[1])));
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]; m.t -= 0.12;
      if (m.t <= 0) { this.marks.splice(i, 1); continue; }
      c.strokeStyle = `rgba(255,220,150,${m.t / 1.2})`; c.lineWidth = 2; c.beginPath(); c.arc(P(m.x), P(m.z), (1.3 - m.t) * 16 + 3, 0, 6.3); c.stroke();
    }
    for (const h of K.helis.list) if (h.state === 0) { c.fillStyle = '#ff4040'; c.fillRect(P(h.x) - 2.5, P(h.z) - 2.5, 5, 5); }
    const m = K.monster, x = P(m.pos.x), z = P(m.pos.z), hd = m.hd + (m.spinA || 0);
    c.save(); c.translate(x, z); c.rotate(-hd + Math.PI); c.fillStyle = '#5ef0ff'; c.strokeStyle = '#06222a'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 8); c.lineTo(0, 4); c.lineTo(-8, 8); c.closePath(); c.fill(); c.stroke(); c.restore();
  },

  // ---------- 主循环 ----------
  step(rdt) {
    let dt = 0;
    if (this.state === 'play') {
      if (this.slowT > 0) this.slowT -= rdt;
      dt = rdt * (this.slowT > 0 ? this.slowK : 1) * (this.slowToggle ? 0.3 : 1);
      K.time += dt;
      this.handleInput();
      K.monster.update(dt, this.inp);
      K.props.update(dt); K.helis.update(dt); K.birds.update(dt);
      K.chunks.update(dt); K.debris.update(dt); K.world.update(dt);
      this.updateEmitters(dt); K.fx.update(dt); this.updateWater(dt);
      this.logic(dt, rdt);
      const act = K.debris.active / 1500 + K.chunks.list.length * 0.07 + (MAP.breached ? 0.25 : 0);
      K.audio.setRumble(K.clamp(act, 0, 1));
      if (K.debris.active > 300 && K.R() < dt * 9) K.audio.crack();
      // 自动降画质
      if (this.fps < 26 && K.time > 4 && this.quality !== 'low') { if (++this.slowFrames > 150) { this.slowFrames = 0; this.applyQuality(this.quality === 'high' ? 'mid' : 'low'); this.toast('帧率偏低，已自动降低画质'); } } else this.slowFrames = 0;
    } else if (this.state === 'menu' || this.state === 'boot') {
      dt = rdt; K.time += dt;
      K.monster.update(dt, this.idleInp || (this.idleInp = { mx: 0, mz: 0, sprint: false, camYaw: K.monster.hd, camPitch: 0.15 }));
      K.props.update(dt); K.helis.update(dt); K.birds.update(dt); K.fx.update(dt);
    } else if (this.state === 'result') {
      dt = rdt * 0.35; K.time += dt;
      K.props.update(dt); K.helis.update(dt); K.birds.update(dt);
      K.chunks.update(dt); K.debris.update(dt); K.world.update(dt); K.fx.update(dt);
    }
    this.updateCamera(rdt);
  },
  // 不渲染直接推进模拟（自动化测试用）
  simulate(sec, h) {
    const n = Math.round(sec / (h || 1 / 30));
    for (let i = 0; i < n; i++) this.step(h || 1 / 30);
  },
  frame(now) {
    requestAnimationFrame(this._frame);
    const rdt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    this.fps = K.damp(this.fps, 1 / rdt, 2, rdt);
    this.step(rdt);
    K.fx.sprites.commit(K.FOG_D, K.FOGC);
    K.sky.material.uniforms.uTime.value = K.time;
    K.waterRiver.material.uniforms.uTime.value = K.time; K.waterRes.material.uniforms.uTime.value = K.time;
    K.post.render(K.time);
    this.updateHUD(rdt);
  },
});

K.time = 0;
addEventListener('error', e => { const el = $('err'); if (el) el.textContent += (e.message || e) + '\n'; });
setTimeout(() => {
  try { G.boot(); }
  catch (e) { console.error(e); $('err').textContent += (e && e.stack || e) + '\n'; $('load').style.display = 'none'; }
}, 30);
