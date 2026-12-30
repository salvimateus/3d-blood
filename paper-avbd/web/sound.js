// Procedural sound: impacts by material and mass, break, magnet, tool, goal and the engine.
function createSound() {
  let audio = null;
  let out = null;
  let noise = null;
  let engine = null;
  let muted = false;

  const start = () => {
    if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
    // A context made before a gesture only logs a warning.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    audio = new AudioContext();
    out = audio.createGain();
    out.gain.value = muted ? 0 : 0.6;
    const limiter = audio.createDynamicsCompressor();
    out.connect(limiter).connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    engine = { osc: audio.createOscillator(), gain: audio.createGain(), filter: audio.createBiquadFilter() };
    engine.osc.type = 'sawtooth';
    engine.filter.type = 'lowpass';
    engine.filter.frequency.value = 220;
    engine.gain.gain.value = 0;
    engine.osc.connect(engine.filter).connect(engine.gain).connect(out);
    engine.osc.start();
  };

  const envelope = (level, decay, pan) => {
    const gain = audio.createGain();
    const place = audio.createStereoPanner();
    place.pan.value = pan;
    gain.gain.setValueAtTime(level, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + decay);
    gain.connect(place).connect(out);
    return gain;
  };

  const tone = (type, from, to, level, decay, pan = 0, delay = 0) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const place = audio.createStereoPanner();
    const at = audio.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + decay);
    place.pan.value = pan;
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, at + decay);
    osc.connect(gain).connect(place).connect(out);
    osc.start(at);
    osc.stop(at + decay + 0.05);
  };

  const hiss = (type, frequency, level, decay, pan) => {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    source.buffer = noise;
    filter.type = type;
    filter.frequency.value = frequency;
    source.connect(filter).connect(envelope(level, decay, pan));
    source.start(0, Math.random() * 0.5);
    source.stop(audio.currentTime + decay + 0.05);
  };

  // A heavier impact is louder, lower and longer.
  const impact = (impulse, material, pan) => {
    const weight = Math.min(impulse / 2500, 1);
    const level = 0.08 + 0.5 * Math.sqrt(weight);
    const low = 1 - 0.55 * weight;
    const jitter = 0.9 + Math.random() * 0.2;
    if (material === 2 || material === 6) {
      for (const [ratio, part] of [[1, 1], [2.76, 0.5], [5.4, 0.25]]) tone('sine', 300 * low * ratio * jitter, 290 * low * ratio * jitter, level * 0.35 * part, 0.25 + 0.5 * weight, pan);
      hiss('highpass', 2500, level * 0.3, 0.05, pan);
    } else if (material === 1 || material === 5) {
      hiss('lowpass', 700 * low * jitter, level, 0.14 + 0.3 * weight, pan);
      tone('sine', 110 * low, 50 * low, level * 0.7, 0.2 + 0.2 * weight, pan);
    } else {
      hiss('bandpass', 850 * low * jitter, level * 0.8, 0.07 + 0.1 * weight, pan);
      tone('triangle', 240 * low * jitter, 110 * low, level * 0.6, 0.1 + 0.15 * weight, pan);
    }
  };

  return {
    start,
    get muted() { return muted; },
    mute(value) {
      muted = value;
      if (out) out.gain.value = value ? 0 : 0.6;
    },
    play(kind, strength, material, pan) {
      if (!audio || audio.state !== 'running' || muted) return;
      if (kind === 1) impact(strength, material, pan);
      else if (kind === 2) { hiss('bandpass', 1400, 0.45, 0.3, pan); hiss('lowpass', 300, 0.5, 0.5, pan); }
      else if (kind === 3) { tone('square', 900, 180, 0.12, 0.12, pan); hiss('highpass', 3000, 0.12, 0.05, pan); }
      else if (kind === 4) { tone('square', 420, 420, 0.1, 0.08); tone('square', 630, 630, 0.1, 0.1, 0, 0.09); }
      else if (kind === 5) [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.3, 0.5, 0, i * 0.14));
      else if (kind === 6) { tone('sine', 1320, 1320, 0.25, 0.35, pan); tone('sine', 1760, 1760, 0.2, 0.45, pan, 0.07); }
      // Outriggers: a hydraulic hiss, then the pads meet the ground when they go down.
      else if (kind === 8) {
        hiss('bandpass', strength === 1 ? 1900 : 2600, 0.16, 0.38, pan);
        tone('sawtooth', strength === 1 ? 190 : 140, strength === 1 ? 110 : 230, 0.08, 0.36, pan);
        if (strength === 1) tone('square', 90, 45, 0.2, 0.14, pan, 0.38);
      }
    },
    motor(speed, throttle, on) {
      if (!engine) return;
      const t = audio.currentTime;
      engine.osc.frequency.setTargetAtTime(38 + speed * 3 + Math.abs(throttle) * 18, t, 0.1);
      engine.gain.gain.setTargetAtTime(on ? 0.035 + Math.abs(throttle) * 0.05 : 0, t, 0.1);
    },
  };
}
