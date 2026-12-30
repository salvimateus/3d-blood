// Squash and wobble tones, synthesized. Silent until the first click.
// eslint-disable-next-line no-unused-vars
function createSound() {
  let context = null;
  let master = null;
  let noise = null;
  let muted = false;
  let voices = 0;
  const start = () => {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  };
  const voice = (node, level, duration) => {
    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    node.connect(gain).connect(master);
    node.start(now);
    node.stop(now + duration + 0.02);
    voices += 1;
    node.onended = () => {
      voices -= 1;
      gain.disconnect();
    };
  };
  return {
    start,
    squash(strength) {
      if (!context || muted || voices > 8) return;
      const amount = Math.min(strength / 9, 1);
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(500 + 1500 * amount, context.currentTime);
      filter.frequency.exponentialRampToValueAtTime(120, context.currentTime + 0.18);
      source.connect(filter);
      const gate = context.createGain();
      filter.connect(gate);
      const now = context.currentTime;
      gate.gain.value = 0.35 * amount + 0.05;
      gate.connect(master);
      source.start(now);
      source.stop(now + 0.2);
      const thump = context.createOscillator();
      thump.frequency.setValueAtTime(150 + 60 * amount, now);
      thump.frequency.exponentialRampToValueAtTime(55, now + 0.16);
      voice(thump, 0.3 * amount + 0.02, 0.18);
    },
    // Stiffer jellies ring higher.
    wobble(stiffness, strength) {
      if (!context || muted || voices > 8) return;
      const now = context.currentTime;
      const tone = context.createOscillator();
      const base = 90 + Math.sqrt(stiffness) * 14;
      tone.frequency.setValueAtTime(base, now);
      const shake = context.createOscillator();
      const depth = context.createGain();
      shake.frequency.value = 7 + Math.sqrt(stiffness) * 0.4;
      depth.gain.setValueAtTime(base * 0.28, now);
      depth.gain.exponentialRampToValueAtTime(1, now + 0.6);
      shake.connect(depth).connect(tone.frequency);
      shake.start(now);
      shake.stop(now + 0.65);
      voice(tone, Math.min(0.02 + strength * 0.05, 0.16), 0.6);
    },
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return !muted;
    },
  };
}
