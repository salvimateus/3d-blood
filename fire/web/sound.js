// Procedural sound: the roar and crackle of the fire, steam, the hose, wind and bangs.
function createSound() {
  let ctx = null;
  let nodes = null;
  let muted = false;
  let level = 0;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.97 + white * 0.03;
      data[i] = white * 0.25 + low * 2.6;
    }
    const loop = (type, frequency, q, rate = 1) => {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(master);
      source.start(0, Math.random() * 4);
      return gain;
    };
    nodes = {
      master, noise,
      roar: loop('lowpass', 240, 0.8, 0.6), flutter: loop('bandpass', 520, 0.9, 0.8), hiss: loop('highpass', 3200, 0.5, 1.3),
      hose: loop('bandpass', 1500, 0.5, 1.1), wind: loop('bandpass', 310, 0.5, 0.4),
    };
  }

  function burst(strength, from, to, length, type = 'bandpass', q = 1) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = nodes.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, strength), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(filter).connect(gain).connect(nodes.master);
    source.start(now, Math.random() * 3, length + 0.02);
  }

  return {
    start,
    get running() { return ctx?.state === 'running'; },
    get muted() { return muted; },
    mute(value) { muted = value; if (nodes) nodes.master.gain.value = value ? 0 : 0.85; },
    pause(value) { if (ctx) (value ? ctx.suspend() : ctx.resume()); },
    bang(strength) { burst(1.6 * strength, 900, 50, 1.3, 'lowpass'); burst(0.5 * strength, 3000, 400, 0.4); },
    throwWater() { burst(0.6, 1900, 300, 0.7); },
    thud() { burst(0.3, 500, 80, 0.25, 'lowpass'); },
    update({ heat, steam, hose, wind, distance, dt }) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const near = 1 / (1 + (distance / 9) ** 2);
      level += (Math.min(1, Math.sqrt(heat) / 5) - level) * 0.08;
      const set = (node, value) => node.gain.setTargetAtTime(value, now, 0.08);
      set(nodes.roar, level * 1.1 * near);
      set(nodes.flutter, level * 0.16 * near * (0.5 + Math.random()));
      set(nodes.hiss, Math.min(1, steam * 1.6) * 0.4 * near);
      set(nodes.hose, hose ? 0.3 : 0);
      set(nodes.wind, 0.03 + wind * 0.05);
      // Crackles come at random, more often when more wood burns.
      if (Math.random() < dt * level * 26) {
        const sharp = Math.random();
        burst((0.05 + sharp * sharp * 0.5) * near, 1200 + Math.random() * 5000, 600 + Math.random() * 900, 0.008 + sharp * 0.035, 'bandpass', 2.5);
      }
    },
  };
}
