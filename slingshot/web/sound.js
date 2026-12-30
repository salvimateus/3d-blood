// Procedural sound: every material has its own voice, and the impulse sets the pitch and the volume.
// eslint-disable-next-line no-unused-vars
function createSound() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;
  let voices = 0;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    ctx = new AudioContext();
    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(compressor);
    noise = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function output(pan, volume, duration, delay = 0) {
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan * 0.7;
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.001), t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    gain.connect(panner);
    panner.connect(master);
    voices++;
    setTimeout(() => {
      voices--;
      panner.disconnect();
    }, (delay + duration) * 1000 + 60);
    return [gain, t];
  }

  function tone(pan, volume, duration, from, to = from, type = 'sine', delay = 0) {
    const [gain, t] = output(pan, volume, duration, delay);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + duration);
    o.connect(gain);
    o.start(t);
    o.stop(t + duration);
    return o;
  }

  function hiss(pan, volume, duration, type, frequency, q = 1, delay = 0) {
    const [gain, t] = output(pan, volume, duration, delay);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter);
    filter.connect(gain);
    source.start(t, Math.random() * 0.5);
    source.stop(t + duration);
  }

  const vary = (x) => x * (0.88 + Math.random() * 0.24);

  // Materials by their number in world.blood.
  function hit(material, s, pan) {
    const v = 0.08 + s * 0.5;
    const low = 1.25 - s * 0.55;
    if (material === 0 || material === 1) {
      tone(pan, v, 0.16 + s * 0.2, vary(150 * low), 45);
      hiss(pan, v * 0.7, 0.12 + s * 0.18, 'lowpass', vary(material ? 1400 : 800));
    } else if (material === 2 || material === 7) {
      tone(pan, v * 0.8, 0.09, vary(330 * low), 180, 'triangle');
      hiss(pan, v * 0.6, 0.05, 'bandpass', vary(1900), 4);
    } else if (material === 3 || material === 4) {
      for (let i = 0; i < 3; i++) tone(pan, v * 0.18, 0.12 + Math.random() * 0.2, vary(material === 3 ? 2900 : 2100) * (1 + i * 0.37), undefined, 'sine', i * 0.012);
      hiss(pan, v * 0.3, 0.05, 'highpass', 4000);
    } else if (material === 5 || material === 9) {
      const base = vary(410 * low);
      for (const [k, ratio] of [1, 2.76, 5.4].entries()) tone(pan, v * 0.26 / (k + 1), 0.7 - k * 0.15, base * ratio);
    } else if (material === 6 || material === 13) {
      const o = tone(pan, v * 0.7, 0.35, vary(170), 90);
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 17;
      depth.gain.value = 35;
      lfo.connect(depth);
      depth.connect(o.frequency);
      lfo.start();
      lfo.stop(ctx.currentTime + 0.35);
    } else {
      tone(pan, v * 0.6, 0.1, vary(240 * low), 90);
      hiss(pan, v * 0.4, 0.09, 'lowpass', 1000);
    }
  }

  function shatter(material, s, pan) {
    if (material === 3 || material === 4) {
      hiss(pan, 0.4, 0.35, 'highpass', 2500);
      for (let i = 0; i < 9; i++) tone(pan, 0.07, 0.09 + Math.random() * 0.2, 1800 + Math.random() * 4200, undefined, 'sine', Math.random() * 0.16);
    } else if (material === 2) {
      for (let i = 0; i < 4; i++) hiss(pan, 0.45 - i * 0.07, 0.05, 'bandpass', vary(1500 - i * 180), 3, i * 0.028);
      tone(pan, 0.2, 0.18, vary(210), 70, 'sawtooth');
    } else {
      hiss(pan, 0.3 + s * 0.3, 0.5, 'lowpass', 700);
      tone(pan, 0.3 + s * 0.2, 0.3, vary(100), 34);
      for (let i = 0; i < 4; i++) hiss(pan, 0.14, 0.06, 'bandpass', vary(1100), 2, 0.05 + Math.random() * 0.25);
    }
  }

  return {
    start,
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.7;
    },
    muted: () => muted,
    // Events as [kind, strength, material, pan] from Blood.
    play(kind, s, material, pan) {
      if (!ctx || muted || (voices > 46 && kind < 3)) return;
      if (kind === 1) hit(material, s, pan);
      else if (kind === 2) shatter(material, s, pan);
      else if (kind === 3) {
        hiss(pan, 1, 1.3, 'lowpass', 420);
        tone(pan, 0.8, 0.9, 120, 28);
        hiss(pan, 0.4, 0.3, 'highpass', 1800);
      } else if (kind === 4) {
        tone(pan, 0.45, 0.25, 130, 420 + s * 300, 'triangle');
        hiss(pan, 0.25, 0.5, 'bandpass', 900, 1.5);
        // A grumpy squawk.
        tone(pan, 0.16, 0.28, 620, 340, 'sawtooth', 0.04);
      } else if (kind === 5) tone(pan, 0.05 + s * 0.08, 0.07, 90 + s * 260, 80 + s * 240, 'sawtooth');
      else if (kind === 6) {
        tone(pan, 0.35, 0.16, 500, 1400, 'square');
        hiss(pan, 0.35, 0.2, 'lowpass', 1500);
        tone(pan, 0.15, 0.2, 900, 240, 'triangle', 0.08);
      } else if (kind === 7) [523, 659, 784, 1047].forEach((f, i) => tone(0, 0.22, 0.45, f, f, 'triangle', i * 0.13));
      else if (kind === 8) [392, 330, 262].forEach((f, i) => tone(0, 0.2, 0.45, f, f * 0.97, 'triangle', i * 0.2));
      else if (kind === 9) tone(pan, 0.2, 0.2, 700, 1500, 'triangle');
      else if (kind === 10) {
        tone(pan, 0.7, 0.55, 420, 30);
        hiss(pan, 0.35, 0.5, 'bandpass', 500, 0.7);
      } else if (kind === 11) tone(pan, 0.25, 0.3, 110 + s * 80, 340, 'sine');
    },
  };
}
