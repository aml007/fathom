const MUTED_KEY = 'fathom:muted';

function wasMuted() {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false; // Storage can be blocked: sound simply starts on.
  }
}

/**
 * Synthesised sound: no audio files. The context is created on the first
 * user gesture (`wake`), as browsers require.
 */
export function createAudio({ wave = 'sine', volume = 0.09, noiseGain = 0.5, noiseCutoff = 700 } = {}) {
  let context;
  let enabled = !wasMuted();

  function wake() {
    try {
      context ??= new AudioContext();
      if (context.state !== 'running') {
        context.resume();
      }
    } catch {
      // Sound is optional: the game is fully playable without it.
    }
  }

  /** Plays a tone that slides from one frequency to another. */
  function tone(from, to, duration, type = wave, gain = volume, delay = 0) {
    if (!context || !enabled) {
      return;
    }
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  /** Filtered noise burst, used for explosions. */
  function noise(duration, cutoff = noiseCutoff) {
    if (!context || !enabled) {
      return;
    }
    const length = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2 * noiseGain;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    filter.frequency.value = cutoff;
    source.buffer = buffer;
    source.connect(filter).connect(context.destination);
    source.start();
  }

  function toggle() {
    enabled = !enabled;
    try {
      localStorage.setItem(MUTED_KEY, enabled ? '0' : '1');
    } catch {
      // The choice lasts for this visit only.
    }
    return enabled;
  }

  /** Clock of the audio context, or null before the first gesture. */
  const now = () => (context?.state === 'running' ? context.currentTime : null);

  return { wake, tone, noise, toggle, now, isOn: () => enabled };
}

export function vibrate(milliseconds) {
  try {
    navigator.vibrate?.(milliseconds);
  } catch {
    // Not available on every device.
  }
}
