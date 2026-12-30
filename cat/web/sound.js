// A soft purr and a small meow, synthesised. Browsers keep audio blocked until a click, tap or key.
function createSound(button, hint) {
  const KEY = 'cat-sound';
  let enabled = true;
  try {
    enabled = localStorage.getItem(KEY) !== 'off';
  } catch {
    // Storage can be unavailable for a file page.
  }
  let audio = null;
  let justUnblocked = false;

  const running = () => audio?.context.state === 'running';
  // A resume before the first activation (a touch press, a hover) only logs a warning.
  const resume = () => {
    if (navigator.userActivation?.hasBeenActive ?? true) audio.context.resume().then(refresh, () => {});
  };

  function refresh() {
    button.setAttribute('aria-pressed', String(enabled));
    hint.hidden = !enabled || running();
  }

  function purrLoop(context) {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, rate, rate);
    const data = buffer.getChannelData(0);
    let low = 0;
    let seed = 7;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      low += ((seed / 2147483647) * 2 - 1 - low) * 0.06;
      const t = i / rate;
      // Twenty-five soft pulses a second, with overtones that small speakers can play.
      const pulse = Math.pow(Math.sin(Math.PI * ((t * 25) % 1)), 2);
      data[i] = pulse * (low * 1.9 + 0.22 * Math.sin(2 * Math.PI * 100 * t) + 0.11 * Math.sin(2 * Math.PI * 175 * t));
    }
    return buffer;
  }

  function build() {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    master.connect(analyser).connect(context.destination);
    const purr = context.createGain();
    purr.gain.value = 0;
    const source = context.createBufferSource();
    source.buffer = purrLoop(context);
    source.loop = true;
    source.connect(purr).connect(master);
    let started = false;
    const begin = () => {
      if (context.state === 'running') {
        if (!started) source.start();
        started = true;
        master.gain.setTargetAtTime(enabled ? 0.8 : 0, context.currentTime, 0.35);
      }
      refresh();
    };
    context.onstatechange = begin;
    audio = { context, master, analyser, purr };
    begin();
  }

  function unlock(event) {
    if (!enabled || running()) return;
    // The press that unblocks the sound must not also mute it.
    if (button.contains(event.target)) justUnblocked = true;
    if (!audio) build();
    resume();
  }

  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
    addEventListener(type, unlock, { capture: true, passive: true });
  }
  button.addEventListener('click', () => {
    if (justUnblocked) {
      justUnblocked = false;
      return;
    }
    enabled = !enabled;
    try {
      localStorage.setItem(KEY, enabled ? 'on' : 'off');
    } catch {
      // The choice then lasts only for this visit.
    }
    if (enabled && !audio) build();
    if (audio) {
      if (enabled) resume();
      audio.master.gain.setTargetAtTime(enabled ? 0.8 : 0, audio.context.currentTime, 0.15);
    }
    refresh();
  });

  // Start at once where the browser permits it. A blocked context only waits, with no warning.
  if (enabled) build();
  refresh();

  function meow() {
    const { context, master } = audio;
    const now = context.currentTime;
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(590, now);
    voice.frequency.linearRampToValueAtTime(860, now + 0.14);
    voice.frequency.exponentialRampToValueAtTime(520, now + 0.48);
    const mouth = context.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.Q.value = 3.2;
    mouth.frequency.setValueAtTime(950, now);
    mouth.frequency.linearRampToValueAtTime(1900, now + 0.18);
    mouth.frequency.linearRampToValueAtTime(900, now + 0.48);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    voice.connect(mouth).connect(gain).connect(master);
    voice.start(now);
    voice.stop(now + 0.55);
  }

  let meows = 0;
  return {
    update(level, count, time) {
      const fresh = count > meows;
      meows = count;
      if (!running() || !enabled) return;
      audio.purr.gain.setTargetAtTime(level * (0.78 + 0.22 * Math.sin(time * 2.3)) * 0.9, audio.context.currentTime, 0.12);
      if (fresh) meow();
    },
    visible(shown) {
      if (!audio) return;
      if (shown && enabled) resume();
      else audio.context.suspend();
    },
    probe() {
      if (!audio) return { state: 'none', level: 0, enabled };
      const samples = new Float32Array(audio.analyser.fftSize);
      audio.analyser.getFloatTimeDomainData(samples);
      return { state: audio.context.state, level: Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length), enabled };
    },
  };
}
