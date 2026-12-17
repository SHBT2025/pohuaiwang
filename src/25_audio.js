// ============================================================
// 程序化音效（WebAudio，无任何音频文件）
// ============================================================
const AU = (K.audio = {
  ctx: null, ok: false, master: null, noise: null, brown: null, rumbleGain: null, rumbleF: null, last: {},

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const ctx = (this.ctx = new AC());
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 7; comp.attack.value = 0.004; comp.release.value = 0.25;
      const master = (this.master = ctx.createGain()); master.gain.value = 0.62;
      master.connect(comp); comp.connect(ctx.destination);
      const len = ctx.sampleRate * 2, sr = ctx.sampleRate;
      const nb = ctx.createBuffer(1, len, sr), d = nb.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = nb;
      const bb = ctx.createBuffer(1, len, sr), b = bb.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
      this.brown = bb;
      // 持续的低频轰鸣（随坍塌强度变化）
      const src = ctx.createBufferSource(); src.buffer = bb; src.loop = true;
      const f = (this.rumbleF = ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = 120;
      const g = (this.rumbleGain = ctx.createGain()); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      // 环境风声
      const w = ctx.createBufferSource(); w.buffer = nb; w.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.5;
      const wg = ctx.createGain(); wg.gain.value = 0.018;
      w.connect(wf); wf.connect(wg); wg.connect(master); w.start();
      this.ok = true;
    } catch (e) { this.ok = false; }
  },
  mute(m) { if (this.master) this.master.gain.value = m ? 0 : 0.62; },
  gate(key, minGap) {
    if (!this.ok) return false;
    const t = this.ctx.currentTime;
    if (this.last[key] && t - this.last[key] < minGap) return false;
    this.last[key] = t; return true;
  },
  // 噪声脉冲
  burst(buf, type, f0, f1, q, attack, dur, peak, delay) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + (delay || 0);
    const s = ctx.createBufferSource(); s.buffer = buf || this.noise; s.loop = true;
    s.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q || 0.7;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  // 音调
  tone(type, f0, f1, attack, dur, peak, delay) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  step(v) { if (!this.gate('step', 0.12)) return; this.tone('sine', 62, 28, 0.01, 0.42, 0.55 * v); this.burst(this.brown, 'lowpass', 260, 60, 0.7, 0.01, 0.3, 0.5 * v); },
  punch() { if (!this.gate('punch', 0.08)) return; this.burst(this.noise, 'lowpass', 1400, 90, 0.8, 0.004, 0.55, 1.0); this.tone('sine', 95, 30, 0.004, 0.6, 0.9); this.burst(this.noise, 'highpass', 2500, 1500, 0.7, 0.002, 0.09, 0.5); },
  crash(v) { if (!this.gate('crash', 0.07)) return; this.burst(this.noise, 'bandpass', 500 + Math.random() * 500, 200, 0.8, 0.004, 0.4, 0.42 * v); this.burst(this.brown, 'lowpass', 300, 70, 0.7, 0.005, 0.5, 0.5 * v); },
  collapse(n) {
    if (!this.gate('collapse', 0.15)) return;
    const v = Math.min(1, 0.25 + n * 0.0006), d = 1.4 + Math.min(2.4, n * 0.0012);
    this.burst(this.brown, 'lowpass', 420, 60, 0.6, 0.03, d, 0.85 * v);
    this.burst(this.noise, 'bandpass', 900, 240, 0.6, 0.01, d * 0.6, 0.35 * v);
    for (let i = 0; i < 5; i++) this.burst(this.noise, 'highpass', 1800 + Math.random() * 2000, 900, 0.7, 0.002, 0.07, 0.22 * v, Math.random() * d * 0.7);
  },
  groan() { if (!this.gate('groan', 0.6)) return; this.tone('sawtooth', 58 + Math.random() * 16, 38, 0.2, 1.3, 0.16); this.tone('triangle', 91, 61, 0.3, 1.1, 0.1); },
  boom(size) {
    if (!this.gate('boom', 0.06)) return;
    const v = Math.min(1, 0.4 + size * 0.03);
    this.burst(this.noise, 'lowpass', 1800, 50, 0.7, 0.004, 1.3, 1.1 * v); this.tone('sine', 82, 24, 0.004, 1.0, 1.0 * v);
    this.burst(this.noise, 'bandpass', 2600, 500, 0.9, 0.002, 0.3, 0.4 * v);
  },
  glass() {
    if (!this.gate('glass', 0.09)) return;
    this.burst(this.noise, 'highpass', 5200, 3000, 0.8, 0.002, 0.22, 0.22);
    for (let i = 0; i < 3; i++) this.tone('sine', 2400 + Math.random() * 3200, 1800 + Math.random() * 1500, 0.002, 0.12 + Math.random() * 0.12, 0.05, Math.random() * 0.12);
  },
  crack() { if (!this.gate('crack', 0.05)) return; this.burst(this.noise, 'highpass', 1600 + Math.random() * 2500, 900, 0.8, 0.002, 0.05 + Math.random() * 0.06, 0.13); },
  charge(dur) {
    if (!this.ok) return;
    this.tone('sawtooth', 70, 460, dur * 0.9, dur + 0.05, 0.2); this.tone('sine', 140, 1300, dur * 0.95, dur + 0.05, 0.14);
    this.burst(this.noise, 'bandpass', 600, 5200, 3, dur * 0.95, dur + 0.05, 0.16);
  },
  sonic() {
    if (!this.ok) return;
    this.tone('sawtooth', 190, 36, 0.01, 1.5, 0.5); this.tone('sine', 70, 28, 0.01, 1.3, 0.9);
    this.burst(this.noise, 'bandpass', 3800, 260, 2.2, 0.01, 1.0, 0.7); this.burst(this.brown, 'lowpass', 500, 60, 0.7, 0.01, 1.4, 0.8);
  },
  roar() {
    if (!this.gate('roar', 0.8)) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 1.9;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(84, t + dur);
    const l = ctx.createOscillator(); l.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 26; l.connect(lg); lg.connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1100, t + 0.4); f.frequency.linearRampToValueAtTime(420, t + dur); f.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.85, t + 0.15); g.gain.setValueAtTime(0.85, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
    this.burst(this.noise, 'bandpass', 900, 500, 1.2, 0.12, dur, 0.5);
    this.tone('sine', 58, 40, 0.1, dur, 0.5);
  },
  splash(v) { if (!this.gate('splash', 0.1)) return; this.burst(this.noise, 'bandpass', 1500, 500, 0.6, 0.01, 0.7, 0.4 * v); },
  zap() { if (!this.gate('zap', 0.2)) return; this.tone('square', 900, 120, 0.002, 0.25, 0.08); },
  ui() { if (!this.gate('ui', 0.03)) return; this.tone('sine', 660, 880, 0.004, 0.07, 0.12); },
  good() { if (!this.gate('good', 0.2)) return; this.tone('triangle', 523, 523, 0.01, 0.16, 0.2); this.tone('triangle', 784, 784, 0.01, 0.3, 0.2, 0.13); },
  setRumble(level) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.rumbleGain.gain.setTargetAtTime(Math.min(0.95, level), t, 0.25);
    this.rumbleF.frequency.setTargetAtTime(90 + level * 260, t, 0.3);
  },
});
