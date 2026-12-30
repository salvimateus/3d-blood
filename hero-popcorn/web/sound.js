// Procedural sound of the fair: every effect is synthesized when its event arrives.
function createSound() {
  let audio = null;
  let master = null;
  let noise = null;
  let charge = null;
  let muted = false;
  let nextNote = 0;
  let note = 0;

  function unlock() {
    if (!audio) {
      const Context = window.AudioContext;
      if (!Context) return;
      audio = new Context();
      master = audio.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(audio.createDynamicsCompressor()).connect(audio.destination);
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      // Far crowd: a low, filtered hiss under the organ.
      const bed = audio.createBufferSource();
      bed.buffer = noise;
      bed.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.6;
      const level = audio.createGain();
      level.gain.value = 0.018;
      bed.connect(filter).connect(level).connect(master);
      bed.start();
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }

  function tone(type, from, to, length, volume, delay = 0) {
    const start = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(to, 20), start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }

  function hiss(frequency, length, volume, delay = 0, type = 'bandpass') {
    const start = audio.currentTime + delay;
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(master);
    source.start(start, Math.random() * 0.5, length + 0.02);
  }

  // A kernel popping: a click of noise over a falling tone.
  const pop = (pitch, volume, delay = 0) => {
    tone('triangle', 620 * pitch, 140 * pitch, 0.09, volume, delay);
    hiss(2400 * pitch, 0.04, volume * 0.7, delay, 'highpass');
  };
  const chime = (notes, volume, step = 0.07) => notes.forEach((f, i) => tone('triangle', f, f, 0.22, volume, i * step));

  const effects = {
    1: (power) => {
      pop(1 - power * 0.35, 0.45);
      tone('sine', 190, 45, 0.16 + power * 0.2, 0.3 + power * 0.4);
      for (let i = 0; i < 2 + power * 6; i++) pop(0.9 + Math.random() * 0.8, 0.12, 0.02 + i * 0.025);
    },
    3: (speed) => hiss(300 + speed * 260, 0.07, 0.10 + speed * 0.08, 0, 'lowpass'),
    4: () => tone('square', 230, 520, 0.14, 0.08),
    5: () => { pop(0.6, 0.5); hiss(700, 0.3, 0.2); tone('square', 320, 800, 0.2, 0.07); },
    6: (force) => { hiss(220, 0.14, 0.2 + force * 0.4, 0, 'lowpass'); tone('sine', 130, 50, 0.14, 0.15 + force * 0.3); },
    7: (pitch) => chime([880 * pitch, 1320 * pitch], 0.16, 0.05),
    8: (pitch) => { pop(pitch, 0.4); tone('square', 420 * pitch, 840 * pitch, 0.12, 0.09); hiss(3000, 0.12, 0.2); },
    9: (pitch) => { hiss(600 * pitch, 0.25, 0.4); tone('sawtooth', 160 * pitch, 60, 0.2, 0.15); pop(pitch, 0.3, 0.02); },
    10: () => { tone('sine', 160, 680, 0.3, 0.35); tone('triangle', 320, 1360, 0.3, 0.1); },
    11: () => { tone('sawtooth', 300, 70, 0.8, 0.12); hiss(180, 0.3, 0.6, 0.75, 'lowpass'); chime([523, 659, 784], 0.14); },
    12: () => chime([523, 659, 784, 1047, 1319], 0.18, 0.09),
    13: () => tone('sine', 600, 90, 0.45, 0.2),
    14: (pitch) => { tone('sine', 90 * pitch, 40, 0.3, 0.25); for (let i = 0; i < 9; i++) pop(pitch * (1 + Math.random()), 0.09, 0.05 + Math.random() * 0.4); },
    15: () => chime([659, 988], 0.16, 0.1),
    16: (pitch) => tone('square', 440 * pitch, 440 * pitch, 0.06, 0.06),
    19: () => hiss(1400, 0.5, 0.14),
    20: (power) => hiss(1200, 0.08 + power * 0.1, 0.14),
  };

  function setCharge(level) {
    if (!audio) return;
    if (level > 0 && !charge) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sawtooth';
      gain.gain.value = 0.0001;
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      osc.connect(filter).connect(gain).connect(master);
      osc.start();
      charge = { osc, gain };
    }
    if (!charge) return;
    if (level > 0) {
      charge.osc.frequency.setTargetAtTime(90 + level * 260, audio.currentTime, 0.02);
      charge.gain.gain.setTargetAtTime(0.03 + level * 0.07, audio.currentTime, 0.02);
    } else {
      charge.gain.gain.setTargetAtTime(0.0001, audio.currentTime, 0.02);
      charge.osc.stop(audio.currentTime + 0.1);
      charge = null;
    }
  }

  // A small waltz of a street organ, scheduled a little ahead.
  const tune = [392, 494, 587, 440, 523, 659, 349, 440, 523, 392, 494, 587, 330, 392, 494, 349, 440, 523];
  function music() {
    if (!audio || audio.state !== 'running') return;
    if (nextNote < audio.currentTime) nextNote = audio.currentTime + 0.05;
    while (nextNote < audio.currentTime + 0.2) {
      const delay = nextNote - audio.currentTime;
      const f = tune[note % tune.length];
      tone('triangle', f, f, 0.3, 0.035, delay);
      if (note % 3 === 0) tone('sine', f / 4, f / 4, 0.5, 0.07, delay);
      note++;
      nextNote += 0.3;
    }
  }

  return {
    unlock,
    music,
    setCharge,
    blocked: () => !audio || audio.state !== 'running',
    muted: () => muted,
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    play(id, a) {
      if (audio && audio.state === 'running' && effects[id]) effects[id](a);
    },
  };
}
