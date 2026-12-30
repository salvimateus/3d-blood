// Procedural sound: impacts by material, breaks, blasts, squishes, and loops that the theme drives.

// eslint-disable-next-line no-unused-vars
function createSound() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;
  const loops = new Map();
  let voices = 0;

  function start() {
    // A gamepad press is not a gesture: the browser would refuse and warn on each try.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (ctx) { ctx.resume(); return; }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function chain(gainValue, duration, pan) {
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(gainValue, 0.0002), t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    gain.connect(panner).connect(master);
    return gain;
  }

  function done(node, duration) {
    voices += 1;
    node.onended = () => { voices -= 1; };
    node.start();
    node.stop(ctx.currentTime + duration + 0.05);
  }

  function noise(freq, q, volume, duration, pan, type = 'bandpass') {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    source.connect(filter).connect(chain(volume, duration, pan));
    done(source, duration);
  }

  function tone(freq, end, volume, duration, pan, type = 'sine') {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(end, 20), ctx.currentTime + duration);
    osc.connect(chain(volume, duration, pan));
    done(osc, duration);
  }

  const MATERIAL = {
    0: (v, p) => { noise(380, 0.8, v, 0.18, p, 'lowpass'); tone(120, 55, v * 0.8, 0.16, p); },
    1: (v, p) => { noise(900, 1.2, v * 0.8, 0.12, p); tone(170, 80, v * 0.6, 0.12, p); },
    2: (v, p) => { tone(240 + Math.random() * 120, 150, v, 0.11, p, 'triangle'); noise(1400, 3, v * 0.4, 0.06, p); },
    3: (v, p) => { for (let i = 0; i < 3; i++) tone(2200 + Math.random() * 3200, 1800, v * 0.22, 0.14 + i * 0.05, p); },
    4: (v, p) => { for (const f of [410, 683, 1147]) tone(f * (0.96 + Math.random() * 0.08), f * 0.98, v * 0.28, 0.45, p, 'triangle'); },
    5: (v, p) => { noise(520, 1.0, v, 0.16, p, 'lowpass'); tone(140, 70, v * 0.6, 0.14, p); },
    6: (v, p) => tone(180, 90, v, 0.16, p),
    12: (v, p) => tone(260 + Math.random() * 90, 90, v * 0.8, 0.2, p),
  };

  return {
    start,
    get muted() { return muted; },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.7; return muted; },
    // Events: kind, strength, pan, material. At most a few of them in one frame.
    play(events) {
      if (!ctx || muted) return;
      let hits = 0;
      for (let i = 0; i < events.length; i += 4) {
        const kind = events[i], strength = events[i + 1], pan = events[i + 2], material = events[i + 3];
        if (voices > 28 && kind !== 3) continue;
        if (kind === 1) {
          if (++hits > 4) continue;
          (MATERIAL[material] ?? MATERIAL[0])(Math.min(0.5, strength * 0.035), pan);
        } else if (kind === 2) {
          (MATERIAL[material] ?? MATERIAL[0])(0.4, pan);
          noise(material === 3 ? 5200 : 1100, 0.7, 0.28, material === 3 ? 0.35 : 0.22, pan);
        } else if (kind === 3) {
          noise(240, 0.5, 0.9, 0.9, pan, 'lowpass');
          tone(90, 28, 0.9, 0.7, pan);
          noise(2600, 0.6, 0.35, 0.25, pan);
        } else if (kind === 4) {
          tone(150 + Math.random() * 100, 420, Math.min(0.3, strength * 0.05), 0.16, pan);
          noise(700, 4, 0.1, 0.1, pan);
        } else if (kind === 5) {
          noise(3200, 2, 0.3, 0.07, pan);
          tone(900, 160, 0.25, 0.1, pan, 'square');
        }
      }
    },
    blip(freq, volume = 0.2, duration = 0.12, type = 'triangle') { if (ctx && !muted) tone(freq, freq * 0.8, volume, duration, 0, type); },
    // A held sound: an oscillator or filtered noise whose pitch and volume the theme sets each frame.
    loop(name, { type = 'noise', freq = 400, q = 1, volume = 0 }) {
      if (!ctx) return;
      let l = loops.get(name);
      if (!l) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const filter = ctx.createBiquadFilter();
        filter.type = type === 'noise' ? 'bandpass' : 'lowpass';
        let source;
        if (type === 'noise') {
          source = ctx.createBufferSource();
          source.buffer = noiseBuffer;
          source.loop = true;
        } else {
          source = ctx.createOscillator();
          source.type = type;
        }
        source.connect(filter).connect(gain).connect(master);
        source.start();
        l = { source, filter, gain };
        loops.set(name, l);
      }
      const t = ctx.currentTime;
      l.gain.gain.setTargetAtTime(volume, t, 0.08);
      l.filter.Q.value = q;
      if (type === 'noise') l.filter.frequency.setTargetAtTime(freq, t, 0.08);
      else { l.source.frequency.setTargetAtTime(freq, t, 0.08); l.filter.frequency.value = freq * 5; }
    },
  };
}
