// Procedural sound: the dryer, the comb, the shake and the clicks.
function createAudio() {
  let ctx = null;
  let muted = false;
  let dryer;
  let comb;
  let noise;

  const source = (loop) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = loop;
    return s;
  };
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  const filter = (type, frequency, q) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  };
  const gain = (value) => {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  };
  const loop = (type, frequency, q) => {
    const s = source(true);
    const g = gain(0);
    chain(s, filter(type, frequency, q), g, ctx.destination);
    s.start();
    return g;
  };

  return {
    start() {
      if (ctx) return ctx.resume();
      ctx = new AudioContext();
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      dryer = loop('bandpass', 900, 0.5);
      comb = loop('highpass', 3200, 0.7);
      return undefined;
    },
    mute(value) {
      muted = value;
    },
    update(dryerOn, combSpeed, wind) {
      if (!ctx) return;
      const now = ctx.currentTime;
      dryer.gain.setTargetAtTime(muted ? 0 : (dryerOn ? 0.16 : 0) + wind * 0.05, now, 0.08);
      comb.gain.setTargetAtTime(muted ? 0 : Math.min(combSpeed, 1) * 0.07, now, 0.05);
    },
    shake() {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      const s = source(true);
      const f = filter('bandpass', 500, 0.8);
      const g = gain(0);
      chain(s, f, g, ctx.destination);
      for (let i = 0; i < 6; i++) {
        const t = now + i * 0.29;
        g.gain.setTargetAtTime(0.11, t, 0.05);
        g.gain.setTargetAtTime(0.01, t + 0.15, 0.05);
        f.frequency.setTargetAtTime(i % 2 ? 1400 : 600, t, 0.1);
      }
      g.gain.setTargetAtTime(0, now + 1.8, 0.1);
      s.start();
      s.stop(now + 2.4);
    },
    click() {
      if (!ctx || muted) return;
      const o = ctx.createOscillator();
      const g = gain(0.06);
      o.frequency.value = 660;
      g.gain.setTargetAtTime(0, ctx.currentTime + 0.02, 0.025);
      chain(o, g, ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.15);
    },
  };
}
