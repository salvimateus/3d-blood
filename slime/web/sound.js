// Every sound is made here from oscillators and noise: wet, low and close. Nothing starts before the first gesture.
function createSound() {
  let context = null;
  let master = null;
  let noise = null;
  let muted = false;
  const last = {};

  function start() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    // A controller press is not a gesture that unlocks audio: wait for a click or a key.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.65;
    master.connect(context.createDynamicsCompressor()).connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    ambience();
  }

  function envelope(gain, attack, decay, at) {
    const node = context.createGain();
    node.gain.setValueAtTime(0.0001, at);
    node.gain.exponentialRampToValueAtTime(gain, at + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    node.connect(master);
    return node;
  }

  function tone(type, from, to, gain, decay, delay = 0, attack = 0.008) {
    const at = context.currentTime + delay;
    const o = context.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + attack + decay);
    o.connect(envelope(gain, attack, decay, at));
    o.start(at);
    o.stop(at + attack + decay + 0.05);
  }

  function hiss(type, from, to, q, gain, decay, delay = 0, attack = 0.005) {
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + attack + decay);
    source.connect(filter).connect(envelope(gain, attack, decay, at));
    source.start(at, Math.random());
    source.stop(at + attack + decay + 0.05);
  }

  // A wet crackle: many tiny resonant clicks.
  function squelch(count, low, high, gain, spread) {
    for (let i = 0; i < count; i++) {
      const f = low + Math.random() * (high - low);
      hiss('bandpass', f, f * (0.4 + Math.random()), 9 + Math.random() * 8, gain * (0.5 + Math.random()), 0.025 + Math.random() * 0.05, Math.random() * spread);
    }
  }

  // A low hum of the night, and the slow breath of the creature.
  function ambience() {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 130;
    const gain = context.createGain();
    gain.gain.value = 0.07;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    let step = 0;
    setInterval(() => {
      if (context.state !== 'running' || muted || document.hidden) return;
      step++;
      hiss('bandpass', step % 2 ? 320 : 210, step % 2 ? 520 : 140, 1.6, 0.045, 1.5, 0, 0.6);
      if (step % 2) squelch(3, 500, 1500, 0.05, 1.2);
      if (step % 9 === 0) tone('sine', 58, 41, 0.09, 2.4, 0.3, 0.8);
    }, 1900);
  }

  const play = {
    step: () => squelch(4, 300, 1400, 0.09, 0.12),
    jump: () => {
      hiss('bandpass', 240, 1300, 5, 0.22, 0.2, 0, 0.04);
      squelch(7, 700, 2600, 0.09, 0.18);
    },
    land: (force) => {
      const k = Math.min(1, force / 8);
      hiss('lowpass', 1100, 90, 1, 0.2 + k * 0.4, 0.24);
      tone('sine', 95, 38, 0.16 + k * 0.3, 0.22);
      squelch(8, 250, 1500, 0.1, 0.2);
    },
    // Suction and a swallow.
    gulp: (size) => {
      const f = 150 / (0.35 + size);
      hiss('bandpass', 1900, 180, 7, 0.3, 0.28, 0, 0.07);
      tone('sine', f * 1.3, f * 0.4, 0.4, 0.2, 0.2);
      tone('sine', f * 0.5, f * 1.5, 0.2, 0.1, 0.42);
      squelch(6, 200, 900, 0.1, 0.4);
    },
    drip: () => tone('sine', 480 + Math.random() * 300, 1100, 0.07, 0.05),
    spit: (size) => {
      hiss('bandpass', 300, 1900, 3, 0.4, 0.13);
      tone('triangle', 260 / (0.5 + size), 60, 0.3, 0.16);
      squelch(5, 900, 2200, 0.1, 0.1);
    },
    switch: () => {
      hiss('highpass', 1600, 900, 1, 0.2, 0.05);
      tone('square', 92, 88, 0.12, 0.12, 0.04);
    },
    gate: () => {
      hiss('lowpass', 210, 300, 4, 0.35, 1.8, 0, 0.3);
      tone('sawtooth', 44, 52, 0.1, 1.8, 0, 0.3);
    },
    stick: () => {
      hiss('bandpass', 260, 800, 8, 0.22, 0.09);
      tone('sine', 210, 90, 0.14, 0.08);
    },
    win: () => {
      hiss('bandpass', 1400, 90, 4, 0.45, 2.6, 0, 0.3);
      squelch(30, 150, 900, 0.12, 2.4);
      tone('sine', 120, 30, 0.3, 2.6, 0, 0.4);
    },
    checkpoint: () => tone('sine', 70, 110, 0.12, 0.7, 0, 0.15),
    dash: () => {
      hiss('bandpass', 1300, 220, 2.5, 0.3, 0.3);
      squelch(6, 300, 1600, 0.1, 0.25);
    },
    bump: () => tone('triangle', 120, 55, 0.14, 0.12),
    burn: () => {
      hiss('highpass', 5200, 2400, 1, 0.3, 0.9, 0, 0.02);
      squelch(14, 2500, 6000, 0.07, 0.8);
    },
    respawn: () => hiss('bandpass', 150, 900, 6, 0.25, 0.4, 0, 0.1),
  };
  const names = [null, 'step', 'jump', 'land', 'gulp', 'drip', 'spit', 'switch', 'gate', 'stick', 'win', 'checkpoint', 'dash', 'bump', 'burn', 'respawn'];

  return {
    start,
    get muted() { return muted; },
    set muted(value) {
      muted = value;
      if (master) master.gain.value = value ? 0 : 0.65;
    },
    get state() { return context?.state ?? 'none'; },
    played: {},
    event(kind, value) {
      const name = names[kind];
      if (!name) return;
      this.played[name] = (this.played[name] ?? 0) + 1;
      if (!context || context.state !== 'running' || muted) return;
      const now = context.currentTime;
      if (now - (last[name] ?? -1) < 0.09) return;
      last[name] = now;
      play[name](value);
    },
  };
}
