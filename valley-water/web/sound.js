// Procedural sound: the stream, the fall, the water through the gate, the wheel and splashes.
function createSound() {
  let ctx = null;
  let nodes = null;
  let muted = false;
  let creakAt = 0;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    // Four seconds of noise, white and brown mixed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.96 + white * 0.04;
      data[i] = white * 0.28 + low * 2.4;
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
      return { filter, gain };
    };
    nodes = {
      master, noise,
      stream: loop('bandpass', 520, 0.6),
      babble: loop('bandpass', 1300, 2.2, 0.7),
      fall: loop('lowpass', 1400, 0.3, 0.9),
      rumble: loop('lowpass', 160, 0.7, 0.5),
      gate: loop('highpass', 1700, 0.4, 1.1),
      wind: loop('bandpass', 260, 0.4, 0.35),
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
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, strength), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(filter).connect(gain).connect(nodes.master);
    source.start(now, Math.random() * 3, length + 0.05);
  }

  // A wooden creak: a rough, low buzz through a narrow resonance that slides.
  function creak() {
    const now = ctx.currentTime;
    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    const pitch = 38 + Math.random() * 30;
    tone.frequency.setValueAtTime(pitch, now);
    tone.frequency.linearRampToValueAtTime(pitch * (1.2 + Math.random() * 0.5), now + 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 9;
    filter.frequency.setValueAtTime(420 + Math.random() * 500, now);
    filter.frequency.linearRampToValueAtTime(380 + Math.random() * 700, now + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    tone.connect(filter).connect(gain).connect(nodes.master);
    tone.start(now);
    tone.stop(now + 0.3);
    burst(0.05, 2600, 1800, 0.05, 'bandpass', 6);
  }

  return {
    start,
    get running() { return ctx?.state === 'running'; },
    get muted() { return muted; },
    mute(value) {
      muted = value;
      if (nodes) nodes.master.gain.value = value ? 0 : 0.85;
    },
    pause(value) { if (ctx) (value ? ctx.suspend() : ctx.resume()); },
    // Flows in cubic metres per second, distances in metres from the eye.
    update({ gateFlow, fallFlow, energy, gateDistance, fallDistance, height, moving }) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const near = (d, reach) => 1 / (1 + (d / reach) ** 2);
      const set = (node, value) => node.gain.gain.setTargetAtTime(value, now, 0.15);
      const flowing = Math.min(1, Math.max(gateFlow, fallFlow) / 30);
      const stream = Math.min(1, energy * 2.2) * near(height, 60);
      set(nodes.stream, 0.34 * stream);
      set(nodes.babble, 0.09 * stream * (0.6 + 0.4 * Math.sin(now * 2.7) * Math.sin(now * 1.3)));
      set(nodes.fall, 0.75 * Math.min(1, fallFlow / 25) * near(fallDistance, 32));
      set(nodes.rumble, 0.9 * Math.min(1, fallFlow / 25) * near(fallDistance, 40));
      set(nodes.gate, 0.33 * Math.min(1, gateFlow / 30) * near(gateDistance, 22));
      set(nodes.wind, 0.06 + 0.02 * Math.sin(now * 0.23));
      nodes.stream.filter.frequency.setTargetAtTime(420 + 380 * flowing, now, 0.5);
      if (moving && now > creakAt) {
        creak();
        creakAt = now + 0.17 + Math.random() * 0.16;
      }
    },
    splash(strength) { burst(0.4 * strength, 1800, 260, 0.6); },
    stone() { burst(0.45, 700, 90, 0.3, 'lowpass'); },
  };
}
