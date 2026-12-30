// Procedural sound: running water from noise, and short voices for splashes and impacts.
function createSound() {
  let ctx = null;
  let nodes = null;
  let muted = false;
  const last = {};

  function start() {
    // A controller is not a user gesture for the browser: the sound waits for a click or a key.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.92 + white * 0.08;
      data[i] = white * 0.35 + low * 2.2;
    }
    const loop = (type, frequency, q) => {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(master);
      source.start();
      return { filter, gain };
    };
    nodes = { master, noise, flow: loop('bandpass', 420, 0.7), hiss: loop('highpass', 2600, 0.5), extra: loop('bandpass', 760, 2) };
  }

  const ready = () => ctx && ctx.state === 'running';

  // At most one voice of each name in the given interval.
  const due = (name, every) => {
    if (!ready() || ctx.currentTime - (last[name] ?? -9) < every) return false;
    last[name] = ctx.currentTime;
    return true;
  };

  return {
    start,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (nodes) nodes.master.gain.value = muted ? 0 : 0.8;
      return muted;
    },
    // A filtered burst of noise that falls in pitch.
    burst(name, pitch, volume, length = 0.3, q = 1, every = 0.09) {
      if (!due(name, every)) return;
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = nodes.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(pitch * 2, now);
      filter.frequency.exponentialRampToValueAtTime(pitch * 0.6, now + length);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.min(0.6, Math.max(volume, 0.001)), now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
      source.connect(filter).connect(gain).connect(nodes.master);
      source.start(now, Math.random() * 1.2, length);
    },
    tone(name, from, to, volume, length = 0.2, type = 'sine', every = 0.09) {
      if (!due(name, every)) return;
      const now = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from, now);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + length);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.001), now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
      o.connect(gain).connect(nodes.master);
      o.start(now);
      o.stop(now + length + 0.05);
    },
    // Continuous layers: flow, spray and one more that the game chooses.
    ambient(flow, spray, extra = 0, extraPitch = 760) {
      if (!ready()) return;
      const t = ctx.currentTime;
      nodes.flow.gain.gain.setTargetAtTime(Math.min(0.26, flow), t, 0.15);
      nodes.flow.filter.frequency.setTargetAtTime(280 + flow * 2200, t, 0.2);
      nodes.hiss.gain.gain.setTargetAtTime(Math.min(0.14, spray), t, 0.1);
      nodes.extra.gain.gain.setTargetAtTime(Math.min(0.3, extra), t, 0.08);
      nodes.extra.filter.frequency.setTargetAtTime(extraPitch, t, 0.1);
    },
  };
}
