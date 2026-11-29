// Fully procedural audio — no sound files, everything synthesised with WebAudio.
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuf = null;
    this.lastXp = 0;
    this.ready = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    // white noise buffer
    const len = Math.floor(this.ctx.sampleRate * 1.0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.ready = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  _noise(dur, freq, q, gain, type = 'bandpass', slideTo = null) {
    if (!this.ready || this.muted) return;
    const t = this._now();
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, slideTo), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  _tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ready || this.muted) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  swing(heavy = false) {
    this._noise(heavy ? 0.22 : 0.13, heavy ? 900 : 1500, 1.2, heavy ? 0.18 : 0.1, 'bandpass', 260);
  }

  hit(crit = false) {
    this._noise(0.07, crit ? 2400 : 1100, 1.6, crit ? 0.16 : 0.1, 'bandpass', 300);
    this._tone(crit ? 320 : 190, 0.1, crit ? 0.14 : 0.07, 'triangle', 60);
  }

  kill() {
    this._tone(180, 0.16, 0.08, 'sawtooth', 55);
    this._noise(0.14, 700, 0.9, 0.06, 'lowpass', 180);
  }

  hurt() {
    this._tone(140, 0.22, 0.16, 'sine', 45);
    this._noise(0.16, 500, 0.7, 0.12, 'lowpass', 120);
  }

  xp() {
    const now = performance.now();
    if (now - this.lastXp < 55) return;
    this.lastXp = now;
    this._tone(1180 + Math.random() * 260, 0.06, 0.035, 'sine', 1500);
  }

  pickup(rarityIdx = 0) {
    const scale = [392, 440, 523, 659, 784, 1047];
    const base = scale[Math.min(rarityIdx, scale.length - 1)];
    this._tone(base, 0.12, 0.09, 'triangle');
    this._tone(base * 1.5, 0.16, 0.07, 'triangle', null, 0.06);
    if (rarityIdx >= 3) this._tone(base * 2, 0.3, 0.06, 'sine', null, 0.13);
  }

  levelup() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.5, 0.09, 'sine', null, i * 0.07));
  }

  dash() {
    this._noise(0.24, 400, 0.8, 0.12, 'bandpass', 2600);
  }

  ui() {
    this._tone(660, 0.05, 0.05, 'square');
  }

  death() {
    [220, 175, 138, 110].forEach((f, i) => this._tone(f, 0.6, 0.11, 'sawtooth', f * 0.7, i * 0.12));
    this._noise(1.0, 300, 0.6, 0.1, 'lowpass', 80);
  }

  /* ---------------- ambience: low detuned drone ---------------- */
  startAmbience() {
    if (!this.ready || this.amb) return;
    const t = this._now();
    const bus = this.ctx.createGain();
    bus.gain.value = 0.0;
    bus.gain.setTargetAtTime(0.055, t, 2.5);
    bus.connect(this.master);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 3.2;
    filter.connect(bus);

    const oscs = [];
    [55, 82.41, 110, 164.81].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = i % 2 === 0 ? 'sawtooth' : 'sine';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 7;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.5 : 0.22;
      o.connect(g); g.connect(filter);
      o.start(t);
      oscs.push(o);
    });

    // slow filter sweep for a breathing feel
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(t);

    this.amb = { bus, oscs, lfo };
  }

  stopAmbience() {
    if (!this.amb) return;
    const t = this._now();
    const { bus, oscs, lfo } = this.amb;
    this.amb = null;
    bus.gain.setTargetAtTime(0.0001, t, 0.6);
    setTimeout(() => {
      try {
        oscs.forEach((o) => o.stop());
        lfo.stop();
        bus.disconnect();
      } catch (e) { /* already stopped */ }
    }, 1800);
  }
}
