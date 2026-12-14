// Synthetischer Sound (keine Audiodateien noetig)
export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Motor
    this.engOsc = ctx.createOscillator();
    this.engOsc.type = 'sawtooth';
    this.engOsc2 = ctx.createOscillator();
    this.engOsc2.type = 'square';
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 600;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engOsc.connect(this.engFilter);
    this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.master);
    this.engOsc.start();
    this.engOsc2.start();
    // Wasserrauschen
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const n = ctx.createBufferSource();
    n.buffer = buf;
    n.loop = true;
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 900;
    this.waterFilter.Q.value = 0.6;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    n.connect(this.waterFilter).connect(this.waterGain).connect(this.master);
    n.start();
    // Regen/Wind
    const r = ctx.createBufferSource();
    r.buffer = buf;
    r.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'highpass';
    this.windFilter.frequency.value = 2500;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    r.connect(this.windFilter).connect(this.windGain).connect(this.master);
    r.start();
  }
  setMuted(m) {
    this.enabled = !m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }
  engine(speed, throttle, airborne, boost) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + speed * 4.2 + throttle * 25 + (airborne ? 60 : 0) + (boost ? 30 : 0);
    this.engOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engOsc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(400 + speed * 30 + (airborne ? 800 : 0), t, 0.1);
    this.engGain.gain.setTargetAtTime(0.07 + throttle * 0.08, t, 0.1);
    this.waterGain.gain.setTargetAtTime(airborne ? 0.02 : Math.min(0.25, speed * 0.008), t, 0.1);
  }
  stopEngine() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(0, t, 0.2);
    this.waterGain.gain.setTargetAtTime(0, t, 0.2);
  }
  wind(v) {
    if (this.ctx) this.windGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.5);
  }
  beep(freq = 880, dur = 0.12, type = 'sine', vol = 0.25, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  splash(strength = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35 * strength + 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + 0.65);
  }
  thunder() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + 2.6);
  }
  trick() { this.beep(660, 0.1, 'triangle', 0.2); setTimeout(() => this.beep(990, 0.18, 'triangle', 0.2), 90); }
  pickup() { this.beep(520, 0.25, 'square', 0.12, 700); }
  crash() { this.beep(220, 0.4, 'sawtooth', 0.2, -160); this.splash(1); }
  count(go) { this.beep(go ? 1046 : 523, go ? 0.5 : 0.2, 'square', 0.18); }
}
