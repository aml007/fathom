const LOOK_AHEAD = 0.25;
const TENSE_PACE = 1.22;

const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

/**
 * Two-voice loop in eighth notes. Notes are MIDI numbers and 0 is a rest.
 * The bass may be shorter than the melody: it simply comes round sooner.
 */
export function createMusic(audio, { bpm, lead, bass, wave = 'square', volume = 0.022 }) {
  let timer = null;
  let next = 0;
  let step = 0;
  let pace = 1;

  function schedule() {
    const now = audio.now();
    if (now === null) {
      return;
    }
    if (next < now) {
      next = now + 0.05;
    }
    while (next < now + LOOK_AHEAD) {
      const [high, low] = [lead[step % lead.length], bass[step % bass.length]];
      if (high) {
        audio.tone(pitch(high), pitch(high), 0.17, wave, volume, next - now);
      }
      if (low) {
        audio.tone(pitch(low), pitch(low), 0.2, 'triangle', volume * 2.6, next - now);
      }
      step++;
      next += 30 / (bpm * pace);
    }
  }

  return {
    start() {
      timer ??= setInterval(schedule, 90);
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    rewind: () => (step = 0),
    /** Bosses play faster. */
    setTense: (isTense) => (pace = isTense ? TENSE_PACE : 1),
  };
}
