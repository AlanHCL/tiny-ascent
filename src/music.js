// An original adventure theme in D minor, synthesised with Web Audio, so there are no audio files.

export const BEAT = 60 / 116;
const AHEAD = 0.4; // how far in advance notes are queued, in seconds
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Eight bars: Dm, Bb, F, C, then Dm, Bb, Gm, A.
const ROOTS = [38, 34, 41, 36, 38, 34, 43, 33];
const CHORDS = [
  [62, 65, 69], [62, 65, 70], [60, 65, 69], [60, 64, 67],
  [62, 65, 69], [62, 65, 70], [62, 67, 70], [61, 64, 69],
];
// The horn call, as [beat, note, length in beats] per bar.
const MELODY = [
  [[0, 69, 0.5], [0.5, 69, 0.5], [1, 74, 2], [3, 72, 1]],
  [[0, 70, 1.5], [1.5, 69, 0.5], [2, 65, 2]],
  [[0, 69, 0.5], [0.5, 72, 0.5], [1, 77, 2], [3, 76, 1]],
  [[0, 76, 1.5], [1.5, 74, 0.5], [2, 72, 2]],
  [[0, 74, 0.5], [0.5, 74, 0.5], [1, 81, 2], [3, 79, 1]],
  [[0, 77, 1.5], [1.5, 76, 0.5], [2, 74, 2]],
  [[0, 79, 1], [1, 77, 1], [2, 74, 1], [3, 70, 1]],
  [[0, 73, 1], [1, 76, 1], [2, 81, 2]],
];

const noiseFor = new WeakMap();
function noise(context) {
  if (!noiseFor.has(context)) {
    const buffer = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseFor.set(context, buffer);
  }
  return noiseFor.get(context);
}

export function scheduleBar(context, out, index, start) {
  const at = (beat) => start + beat * BEAT;

  function envelope(time, gain, attack, length) {
    const node = context.createGain();
    node.gain.setValueAtTime(0, time);
    node.gain.linearRampToValueAtTime(gain, time + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, time + length);
    node.connect(out);
    return node;
  }
  function filtered(type, frequency, target) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.connect(target);
    return node;
  }
  function tone(midi, time, length, type, gain, { attack = 0.01, cutoff = 0, detune = 0 } = {}) {
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = hz(midi);
    osc.detune.value = detune;
    const level = envelope(time, gain, attack, length);
    osc.connect(cutoff ? filtered('lowpass', cutoff, level) : level);
    osc.start(time);
    osc.stop(time + length);
  }
  /** A drum: a tone that falls in pitch. */
  function thump(time, from, to, gain, length) {
    const osc = context.createOscillator();
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(to, time + length * 0.7);
    osc.connect(envelope(time, gain, 0.004, length));
    osc.start(time);
    osc.stop(time + length);
  }
  function hiss(time, frequency, gain, length) {
    const source = context.createBufferSource();
    source.buffer = noise(context);
    source.connect(filtered('highpass', frequency, envelope(time, gain, 0.002, length)));
    source.start(time);
    source.stop(time + length);
  }

  const bar = index % ROOTS.length;
  const root = ROOTS[bar];

  // Beat: kick on 1 and 3 with a push, snare on 2 and 4, driving hats.
  for (const beat of [0, 1.5, 2]) thump(at(beat), 150, 45, 0.5, 0.28);
  for (const beat of [1, 3]) {
    hiss(at(beat), 1500, 0.2, 0.18);
    thump(at(beat), 240, 150, 0.16, 0.12);
  }
  for (let i = 0; i < 8; i++) hiss(at(i / 2), 7000, i % 2 ? 0.05 : 0.09, 0.06);
  // A tom fill to lead into each new phrase.
  if (bar % 4 === 3) [190, 160, 130, 100].forEach((f, i) => thump(at(3 + i / 4), f, f * 0.6, 0.3, 0.2));
  if (bar % 4 === 0) hiss(at(0), 4000, 0.09, 0.9);

  // Galloping bass, held strings, then the horn call.
  [0, 0, 12, 0, 0, 0, 12, 7].forEach((step, i) => tone(root + step, at(i / 2), BEAT * 0.48, 'sawtooth', 0.14, { cutoff: 520 }));
  for (const midi of CHORDS[bar]) {
    for (const detune of [-7, 7]) tone(midi - 12, at(0), BEAT * 4.1, 'sawtooth', 0.022, { attack: 0.12, cutoff: 1500, detune });
  }
  for (const [beat, midi, length] of MELODY[bar]) {
    for (const detune of [-5, 5]) {
      tone(midi - 12, at(beat), length * BEAT * 1.05, 'sawtooth', 0.065, { attack: 0.04, cutoff: 1800, detune });
    }
  }
}

export function createMusic() {
  let context = null;
  let master = null;
  let bar = 0;
  let nextBar = 0;
  let on = true;

  /** A rising brass flourish and a cymbal, over the theme. */
  function fanfare() {
    if (context?.state !== 'running') return;
    const start = context.currentTime + 0.05;
    const notes = [[0, 62, 0.16], [0.16, 66, 0.16], [0.32, 69, 0.16], [0.48, 74, 0.5], [1.0, 69, 0.18], [1.2, 74, 1.4],
      [1.2, 78, 1.4], [1.2, 81, 1.4]];
    for (const [at, midi, length] of notes) {
      for (const detune of [-6, 6]) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(midi);
        osc.detune.value = detune;
        gain.gain.setValueAtTime(0, start + at);
        gain.gain.linearRampToValueAtTime(0.1, start + at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
        osc.connect(gain).connect(master);
        osc.start(start + at);
        osc.stop(start + at + length);
      }
    }
    nextBar = start + 3; // let the theme wait for it
  }

  return {
    fanfare,
    get on() { return on; },
    /** Browsers only allow sound after a click or key press, so call this from one. */
    start() {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!context) {
        context = new Context();
        master = context.createGain();
        master.gain.value = on ? 0.55 : 0;
        const squash = context.createDynamicsCompressor();
        master.connect(squash).connect(context.destination);
      }
      context.resume();
    },
    toggle() {
      on = !on;
      master?.gain.setTargetAtTime(on ? 0.55 : 0, context.currentTime, 0.05);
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
