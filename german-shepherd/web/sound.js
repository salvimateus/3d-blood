// Plays the sound events of the game with WebAudio. Everything is synthesized.
function createSound() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;
  let nextChirp = 0;

  const unlock = () => {
    // A controller button is often no user gesture: a context made then would only warn.
    if (!ctx && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      ambience();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  };

  const envelope = (at, peak, attack, release) => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
    gain.connect(master);
    return gain;
  };
  const filter = (type, frequency, q, to) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const hiss = (at, duration, peak, type, frequency, q = 0.8, sweep = 0) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const node = filter(type, frequency, q, envelope(at, peak, 0.006, duration));
    if (sweep) node.frequency.exponentialRampToValueAtTime(sweep, at + duration);
    source.connect(node);
    source.start(at, Math.random());
    source.stop(at + duration + 0.05);
  };
  const tone = (at, from, to, duration, peak, type = 'sine', out = null) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + duration);
    osc.connect(out ? out(envelope(at, peak, 0.008, duration)) : envelope(at, peak, 0.008, duration));
    osc.start(at);
    osc.stop(at + duration + 0.05);
  };

  function ambience() {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    gain.connect(master);
    source.connect(filter('lowpass', 420, 0.5, gain));
    source.start();
  }

  const step = (at, surface, speed) => {
    const peak = 0.05 + speed * 0.10;
    if (surface === 1 || surface === 3 || surface === 4) {
      hiss(at, 0.05, peak, 'bandpass', 900, 2);
      tone(at, 210, 120, 0.06, peak * 0.9);
    } else if (surface === 2) {
      hiss(at, 0.03, peak * 0.8, 'highpass', 2600);
      tone(at, 150, 90, 0.04, peak * 0.6);
    } else {
      hiss(at, 0.07, peak, 'lowpass', 1500);
    }
  };

  const players = {
    1: (t, v) => step(t, Math.floor(v), v % 1),
    2: (t) => { tone(t, 260, 520, 0.14, 0.12, 'triangle'); hiss(t, 0.12, 0.08, 'bandpass', 700, 1, 2200); },
    3: (t) => { tone(t, 420, 940, 0.18, 0.12, 'triangle'); tone(t + 0.04, 1300, 1900, 0.12, 0.05); hiss(t, 0.2, 0.09, 'bandpass', 1200, 1, 3600); },
    4: (t, v) => { tone(t, 130, 55, 0.16, 0.10 + v * 0.22); hiss(t, 0.12, 0.05 + v * 0.14, 'lowpass', 900); },
    5: (t) => hiss(t, 0.45, 0.16, 'bandpass', 1600, 0.7, 500),
    6: (t, v) => { const f = 660 * 2 ** (Math.min(v - 1, 14) / 12); tone(t, f, f, 0.09, 0.13); tone(t + 0.06, f * 1.5, f * 1.5, 0.16, 0.10); },
    7: (t) => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.06, f, f, 0.22, 0.11, 'triangle')),
    8: (t) => {
      // Two rough bursts through the formant of a muzzle.
      for (const [offset, pitch] of [[0, 310], [0.17, 270]]) {
        tone(t + offset, pitch * 1.35, pitch * 0.62, 0.13, 0.55, 'sawtooth', (to) => filter('bandpass', 820, 2.2, to));
        hiss(t + offset, 0.09, 0.14, 'bandpass', 1400, 1.4);
      }
    },
    9: (t) => { tone(t, 160, 620, 0.22, 0.25); tone(t + 0.02, 320, 1100, 0.18, 0.08, 'square'); },
    10: (t) => { tone(t, 784, 784, 0.18, 0.09); tone(t + 0.12, 1175, 1175, 0.35, 0.09); },
    11: (t) => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(t + i * 0.12, f, f, 0.3, 0.13, 'triangle')),
    12: (t) => { hiss(t, 0.11, 0.05, 'bandpass', 1100, 1.2); hiss(t + 0.16, 0.13, 0.035, 'bandpass', 750, 1.2); },
    13: (t) => tone(t, 500, 170, 0.45, 0.10, 'triangle'),
    14: (t) => hiss(t, 0.18, 0.14, 'highpass', 1400),
  };

  return {
    unlock,
    blocked: () => !ctx || ctx.state !== 'running',
    play(type, strength) {
      if (ctx && ctx.state === 'running' && !muted) players[type]?.(ctx.currentTime, strength);
    },
    // Now and then a bird.
    tick() {
      if (!ctx || ctx.state !== 'running' || muted || ctx.currentTime < nextChirp) return;
      const t = ctx.currentTime;
      nextChirp = t + 2.5 + Math.random() * 5;
      const base = 2400 + Math.random() * 1500;
      for (let i = 0; i < 2 + Math.random() * 3; i++) tone(t + i * 0.11, base, base * (1.1 + Math.random() * 0.3), 0.07, 0.018);
    },
    mute(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.7;
    },
    muted: () => muted,
    visible(shown) {
      if (ctx) (shown ? ctx.resume() : ctx.suspend()).catch(() => {});
    },
  };
}
