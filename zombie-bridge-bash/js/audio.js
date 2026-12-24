// Small synthesised sound effects, so there are no audio files to load.
const Sound = {
  ctx: null, muted: false, last: {},
  unlock() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) { /* no audio on this device */ }
  },
  tone(type, from, to, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur);
  },
  noise(dur, vol, freq) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f).connect(g).connect(c.destination); s.start();
  },
  play(name) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const gap = { shoot: 90, pop: 55, knock: 80, join: 50 }[name] || 0, now = performance.now();
    if (now - (this.last[name] || 0) < gap) return;
    this.last[name] = now;
    const r = 0.9 + Math.random() * 0.2;
    if (name === 'shoot') this.tone('triangle', 900 * r, 300, 0.07, 0.035);
    if (name === 'pop') this.tone('sine', 260 * r, 700 * r, 0.08, 0.09);
    if (name === 'knock') this.tone('square', 190 * r, 90, 0.05, 0.04);
    if (name === 'join') { this.tone('sine', 620, 940, 0.09, 0.11); this.tone('sine', 930, 1250, 0.1, 0.08, 0.06); }
    if (name === 'jackpot') [523, 659, 784, 1046].forEach((f, i) => this.tone('square', f, f, 0.14, 0.06, i * 0.07));
    if (name === 'bite') this.tone('sawtooth', 240 * r, 80, 0.15, 0.08);
    if (name === 'crash') { this.noise(0.35, 0.35, 1400); this.tone('square', 160, 50, 0.25, 0.1); }
    if (name === 'slam') { this.noise(0.6, 0.6, 500); this.tone('sine', 120, 35, 0.5, 0.4); }
    if (name === 'wave') { this.tone('sawtooth', 110, 175, 0.45, 0.1); this.tone('sawtooth', 165, 262, 0.45, 0.07, 0.12); }
    if (name === 'win') [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.14, i * 0.11));
    if (name === 'lose') [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.94, 0.35, 0.14, i * 0.18));
    if (name === 'buy') { this.tone('square', 990, 990, 0.06, 0.05); this.tone('square', 1320, 1320, 0.16, 0.05, 0.06); }
  },
};
