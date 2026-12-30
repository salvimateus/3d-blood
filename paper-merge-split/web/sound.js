// Procedural sound: the rustle follows the flow of the grains and the motor follows the load.
function createSound() {
  let context, master, rustle, rustleFilter, motor, motorGain, motorFilter, noiseBuffer;
  let muted = false;

  const start = () => {
    // A controller button may not count as a user gesture; wait for one that does.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(context.destination);

    noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    // Crackle: sparse clicks over soft noise sound like many grains.
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.012 ? 1 : 0.18);
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    rustleFilter = context.createBiquadFilter();
    rustleFilter.type = 'bandpass';
    rustleFilter.frequency.value = 2400;
    rustleFilter.Q.value = 0.6;
    rustle = context.createGain();
    rustle.gain.value = 0;
    noise.connect(rustleFilter).connect(rustle).connect(master);
    noise.start();

    motorFilter = context.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 260;
    motorGain = context.createGain();
    motorGain.gain.value = 0;
    motorFilter.connect(motorGain).connect(master);
    motor = [['sawtooth', 1], ['square', 0.502]].map(([type, ratio]) => {
      const o = context.createOscillator();
      o.type = type;
      o.frequency.value = 55 * ratio;
      o.connect(motorFilter);
      o.start();
      return [o, ratio];
    });
  };

  const tone = (frequency, length, volume, type = 'square', delay = 0, slide = 1) => {
    if (!context) return;
    const at = context.currentTime + delay;
    const o = context.createOscillator();
    const g = context.createGain();
    o.type = type;
    o.frequency.setValueAtTime(frequency, at);
    o.frequency.exponentialRampToValueAtTime(frequency * slide, at + length);
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + length);
  };

  return {
    start,
    get muted() { return muted; },
    get state() { return context?.state ?? 'off'; },
    mute(value) {
      muted = value;
      if (master) master.gain.value = value ? 0 : 0.7;
    },
    frame({ flow, speed, load, driving, horn, splashes, poured, won, lost }) {
      if (!context) return;
      const now = context.currentTime;
      const amount = Math.min(1, Math.sqrt(flow) / 26);
      rustle.gain.setTargetAtTime(amount * 0.55, now, 0.05);
      rustleFilter.frequency.setTargetAtTime(1500 + amount * 2000, now, 0.1);
      const pitch = 46 + speed * 42 - load * 12;
      for (const [o, ratio] of motor) o.frequency.setTargetAtTime(pitch * ratio, now, 0.08);
      motorFilter.frequency.setTargetAtTime(200 + speed * 260 + load * 320, now, 0.1);
      motorGain.gain.setTargetAtTime(driving ? 0.035 + speed * 0.05 + load * 0.07 : 0, now, 0.12);
      if (horn) {
        tone(392, 0.35, 0.16);
        tone(494, 0.35, 0.16);
        tone(90, 0.3, 0.4, 'sine', 0, 0.4);
      }
      if (splashes > 0) tone(300 + Math.random() * 500, 0.09, Math.min(0.2, 0.04 * splashes), 'sine', 0, 0.35);
      if (poured > 0 && Math.random() < 0.3) tone(800 + Math.random() * 900, 0.03, 0.05, 'triangle');
      if (won) [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 0.14, 'triangle', i * 0.13));
      if (lost) [392, 330, 262].forEach((f, i) => tone(f, 0.4, 0.14, 'triangle', i * 0.2));
    },
  };
}
