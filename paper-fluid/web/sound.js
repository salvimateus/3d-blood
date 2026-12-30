// Procedural sound: water flow, splashes, impacts and the tug engine.
function createSound() {
  let ctx = null;
  let nodes = null;
  let muted = false;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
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
    const engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 46;
    const chug = ctx.createOscillator();
    chug.frequency.value = 9;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    const body = ctx.createGain();
    body.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 240;
    chug.connect(depth).connect(body.gain);
    engine.connect(tone).connect(body).connect(master);
    engine.start();
    chug.start();
    nodes = { master, noise, flow: loop('bandpass', 420, 0.7), hiss: loop('highpass', 2600, 0.5), cannon: loop('bandpass', 1500, 1.2), drain: loop('bandpass', 760, 0.9), engine, chug, depth, body };
  }

  function splash(strength, pitch) {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = nodes.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(pitch * 2, now);
    filter.frequency.exponentialRampToValueAtTime(pitch * 0.6, now + 0.25);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.5, strength), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    source.connect(filter).connect(gain).connect(nodes.master);
    source.start(now, Math.random() * 1.4, 0.5);
  }

  let lastSplash = 0;
  let lastEnergy = 0;
  return {
    start,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (nodes) nodes.master.gain.value = muted ? 0 : 0.8;
      return muted;
    },
    update({ kinetic, splash: foam, impact, throttle, speed, cannon, drain }) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const flow = Math.min(0.22, Math.sqrt(Math.max(kinetic, 0)) * 0.0035);
      nodes.flow.gain.gain.setTargetAtTime(flow, t, 0.15);
      nodes.flow.filter.frequency.setTargetAtTime(280 + Math.min(700, kinetic * 0.8), t, 0.2);
      nodes.hiss.gain.gain.setTargetAtTime(Math.min(0.14, foam * 0.00018), t, 0.1);
      nodes.cannon.gain.gain.setTargetAtTime(cannon * 0.2, t, 0.05);
      nodes.drain.gain.gain.setTargetAtTime(Math.min(0.24, drain * 2.5), t, 0.1);
      const power = Math.min(1, Math.abs(throttle) + speed * 0.3);
      nodes.engine.frequency.setTargetAtTime(44 + power * 42, t, 0.12);
      nodes.chug.frequency.setTargetAtTime(7 + power * 12, t, 0.12);
      nodes.body.gain.setTargetAtTime(0.025 + power * 0.07, t, 0.1);
      nodes.depth.gain.setTargetAtTime(0.015 + power * 0.03, t, 0.1);
      const surge = foam - lastEnergy;
      lastEnergy = foam;
      if ((impact > 0.8 || surge > 90) && t - lastSplash > 0.09) {
        lastSplash = t;
        splash(Math.max(impact * 0.12, surge * 0.0012), impact > 0.8 ? 500 : 900);
      }
    },
  };
}
