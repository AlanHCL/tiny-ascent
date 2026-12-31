// An original looping mountain theme, synthesised with Web Audio, so there are no audio files.

const BEAT = 60 / 84;
const AHEAD = 0.4; // how far in advance notes are queued, in seconds
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Eight bars of four beats: D, Bm, G, A, then D, F#m, G, A.
const CHORDS = [
  [50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 59, 62], [45, 52, 57, 61],
  [50, 57, 62, 66], [42, 49, 57, 61], [43, 50, 59, 62], [45, 52, 61, 64],
];
// Lead line as [beat, note, length in beats] per bar.
const MELODY = [
  [[0, 74, 1.5], [2, 78, 1], [3, 76, 1]],
  [[0, 74, 3]],
  [[0, 71, 1], [1, 74, 1], [2, 79, 2]],
  [[0, 76, 3]],
  [[0, 78, 1.5], [2, 81, 1], [3, 78, 1]],
  [[0, 76, 2], [2, 73, 2]],
  [[0, 74, 1], [1, 71, 1], [2, 67, 2]],
  [[0, 69, 2], [2, 73, 2]],
];

export function scheduleBar(context, out, index, start) {
  const note = (midi, at, length, type, gain, attack) => {
    const osc = context.createOscillator();
    const envelope = context.createGain();
    osc.type = type;
    osc.frequency.value = hz(midi);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain, at + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(envelope).connect(out);
    osc.start(at);
    osc.stop(at + length);
  };
  const chord = CHORDS[index % CHORDS.length];
  // Soft pad, plucked arpeggio, then the melody.
  for (const midi of chord) note(midi, start, BEAT * 4.4, 'sine', 0.07, BEAT);
  for (let i = 0; i < 8; i++) note(chord[[0, 1, 2, 3, 2, 1, 2, 3][i]] + 12, start + (i * BEAT) / 2, BEAT, 'triangle', 0.055, 0.01);
  for (const [beat, midi, length] of MELODY[index % MELODY.length]) {
    note(midi, start + beat * BEAT, length * BEAT * 1.2, 'triangle', 0.12, 0.04);
  }
}

export function createMusic() {
  let context = null;
  let master = null;
  let bar = 0;
  let nextBar = 0;
  let on = true;

  return {
    get on() { return on; },
    /** Browsers only allow sound after a click or key press, so call this from one. */
    start() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!context) {
        context = new Context();
        master = context.createGain();
        master.gain.value = on ? 0.6 : 0;
        master.connect(context.destination);
      }
      context.resume();
    },
    toggle() {
      on = !on;
      master?.gain.setTargetAtTime(on ? 0.6 : 0, context.currentTime, 0.05);
      return on;
    },
    /** Call every frame. */
    update() {
      if (context?.state !== 'running') return;
      if (nextBar < context.currentTime) nextBar = context.currentTime + 0.05;
      if (nextBar < context.currentTime + AHEAD) {
        scheduleBar(context, master, bar++, nextBar);
        nextBar += BEAT * 4;
      }
    },
  };
}
