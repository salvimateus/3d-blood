// Procedural sound. The context starts at the first click or key, as browsers require.
function createSound() {
  let context = null;
  let noise = null;
  let muted = false;

  const start = () => {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    context = new AudioContext();
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  };

  const envelope = (gain, level, seconds) => {
    const now = context.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  };

  const hiss = (level, seconds, type, from, to) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, context.currentTime + seconds);
    const gain = context.createGain();
    envelope(gain, level, seconds);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start(0, Math.random() * 0.5, seconds + 0.02);
  };

  const tone = (level, seconds, from, to) => {
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(from, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(to, context.currentTime + seconds);
    const gain = context.createGain();
    envelope(gain, level, seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + seconds + 0.02);
  };

  return {
    start,
    toggle() {
      muted = !muted;
      return muted;
    },
    // Footstep, hit on the body, bounce, fall, throw, rise.
    play([step, hit, bounce, fall, throwing, rise]) {
      if (!context || muted || context.state !== 'running') return;
      if (step > 0) {
        hiss(0.14 * step, 0.11, 'lowpass', 700, 150);
        tone(0.08 * step, 0.09, 110, 60);
      }
      if (hit > 0) {
        tone(0.45 * hit, 0.18, 210, 70);
        hiss(0.22 * hit, 0.09, 'bandpass', 1300, 600);
      }
      if (bounce > 0) tone(0.22 * bounce, 0.14, 330, 150);
      if (fall > 0) {
        hiss(0.3, 0.3, 'lowpass', 500, 90);
        tone(0.25, 0.25, 90, 45);
      }
      if (throwing > 0) hiss(0.12, 0.22, 'bandpass', 500, 2400);
      if (rise > 0) tone(0.08, 0.35, 220, 440);
    },
  };
}
