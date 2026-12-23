// Short arcade sounds, made on the spot.

export class Sound {
  constructor() {
    try { this.muted = localStorage.getItem('muted') === '1'; } catch { this.muted = false; }
  }

  /** Browsers only allow sound after the first key press or touch. */
  wake() {
    if (this.audio) return;
    const Audio = window.AudioContext;
    if (!Audio) return;
    this.audio = new Audio();
    this.audio.resume?.();
    this.out = this.audio.createGain();
    this.out.gain.value = this.muted ? 0 : 0.22;
    this.out.connect(this.audio.destination);
    const noise = this.audio.createBuffer(1, this.audio.sampleRate / 2, this.audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = noise;
  }

  toggle() {
    this.muted = !this.muted;
    if (this.out) this.out.gain.value = this.muted ? 0 : 0.22;
    try { localStorage.setItem('muted', this.muted ? '1' : '0'); } catch { /* private window */ }
  }

  #envelope(volume, seconds) {
    const g = this.audio.createGain();
    g.gain.setValueAtTime(volume, this.audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.audio.currentTime + seconds);
    g.connect(this.out);
    return g;
  }

  tone(from, to, seconds, volume = 0.5, type = 'square') {
    if (!this.audio || this.muted || volume < 0.02) return;
    const o = this.audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, this.audio.currentTime);
    o.frequency.exponentialRampToValueAtTime(to, this.audio.currentTime + seconds);
    o.connect(this.#envelope(volume, seconds));
    o.start();
    o.stop(this.audio.currentTime + seconds);
  }

  boom(size, volume = 1) {
    if (!this.audio || this.muted || volume < 0.02) return;
    const s = this.audio.createBufferSource();
    s.buffer = this.noise;
    const f = this.audio.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2400 / size;
    s.connect(f).connect(this.#envelope(volume, 0.15 + size * 0.09));
    s.start();
  }

  close() { this.audio?.close(); }
}
