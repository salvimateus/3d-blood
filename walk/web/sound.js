// Procedural sound: a step sounds like the ground that it lands on.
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
    master.gain.value = muted ? 0 : 0.8;
    master.connect(compressor);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function output(pan, volume, duration, delay = 0) {
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan * 0.7;
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.001), t + 0.005);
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

  function tone(pan, volume, duration, from, to, type = 'sine', delay = 0) {
    const [gain, t] = output(pan, volume, duration, delay);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + duration);
    o.connect(gain);
    o.start(t);
    o.stop(t + duration);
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

  const vary = (x) => x * (0.85 + Math.random() * 0.3);

  // Materials by their number in terrain.blood: sand, rock, wood, wet stone and cliff.
  function step(material, s, pan) {
    const v = 0.04 + s * 0.22;
    const low = 1.3 - s * 0.6;
    if (material === 0) {
      hiss(pan, v, 0.13, 'bandpass', vary(1500 * low), 0.7);
      hiss(pan, v * 0.6, 0.07, 'lowpass', 500);
    } else if (material === 2) {
      tone(pan, v * 1.3, 0.11, vary(230 * low), 120, 'triangle');
      hiss(pan, v * 0.4, 0.035, 'bandpass', vary(1600), 4);
    } else {
      hiss(pan, v, 0.045, 'bandpass', vary(2600 * low), 2.5);
      tone(pan, v * 0.9, 0.05, vary(170 * low), 80);
    }
  }

  return {
    start,
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.8;
    },
    muted: () => muted,
    // Events as [kind, strength, material, pan] from Blood.
    play(kind, s, material, pan) {
      if (!ctx || muted || (voices > 40 && kind === 1)) return;
      if (kind === 1) step(material, s, pan);
      else if (kind === 2) {
        tone(pan, 0.4 * s + 0.1, 0.18, vary(190), 60);
        hiss(pan, 0.25 * s, 0.1, 'lowpass', 900);
      } else if (kind === 3) {
        tone(pan, 0.35, 0.4, 120, 40);
        hiss(pan, 0.3, 0.35, 'lowpass', 700);
      } else if (kind === 4) hiss(pan, 0.3 * s + 0.03, 0.16, 'bandpass', vary(600), 1.2);
      else if (kind === 5) {
        hiss(pan, 0.14 + s * 0.2, 0.25, 'highpass', vary(1800));
        tone(pan, 0.08, 0.12, vary(500), 180, 'sine', 0.02);
      } else if (kind === 6) hiss(pan, 0.2, 0.22, 'bandpass', 900, 1.5);
    },
  };
}
