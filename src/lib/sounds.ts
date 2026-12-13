/**
 * The app's sounds, made with Web Audio (no audio files needed):
 *  - alarm(): plan alerts — an alarm-clock "beep-beep-beep-beep", hard to miss;
 *  - chime(): finishing something in the plan — a short, bright "ta-da";
 *  - breakOver(): a break just ended — a "ding-dong, ding-dong" doorbell, time to get back to it;
 *  - switchOver(): time to move on to the next assignment in a block — a rising "bwoop, bwoop, bwoop".
 */

let audio: AudioContext | null = null;
/** One shared audio context (browsers limit how many a page may open). */
function audioCtx(): AudioContext | null {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  audio ??= new Ctx();
  if (audio.state === 'suspended') audio.resume().catch(() => {}); // may be refused until the page is clicked
  return audio;
}

/**
 * Alarm-clock style alert via Web Audio (no asset needed): three bursts of four
 * quick "beep-beep-beep-beep"s, about 2 seconds in all. Hard to miss, but the tone is
 * rounded off (filtered) and kept at a moderate volume so it isn't harsh.
 */
export function alarm() {
  try {
    const ctx = audioCtx();
    if (!ctx) return;

    // Square wave = the classic digital alarm-clock buzz; the low-pass takes the edge off.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    const volume = ctx.createGain();
    volume.gain.value = 0.12; // moderate (a bit under the old ping) — square waves sound louder than their gain
    filter.connect(volume);
    volume.connect(ctx.destination);

    const BEEP = 0.075, GAP = 0.055, BURSTS = 3, PER_BURST = 4, PAUSE = 0.4;
    let t = ctx.currentTime + 0.05;
    for (let burst = 0; burst < BURSTS; burst++) {
      for (let i = 0; i < PER_BURST; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.value = 1320;
        o.connect(g);
        g.connect(filter);
        // Short fades in and out so each beep is crisp but doesn't click.
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 0.005);
        g.gain.setValueAtTime(1, t + BEEP - 0.01);
        g.gain.linearRampToValueAtTime(0, t + BEEP);
        o.start(t);
        o.stop(t + BEEP + 0.01);
        t += BEEP + GAP;
      }
      t += PAUSE;
    }
    setTimeout(() => volume.disconnect(), (t - ctx.currentTime + 0.5) * 1000); // tidy up once it's played
  } catch {
    /* ignore */
  }
}

/**
 * Completion chime: three quick rising notes (C–E–G) with a soft bell-like fade,
 * about half a second. Warm sine tones, quieter than the alarm — a reward, not an alert.
 */
export function chime() {
  try {
    const ctx = audioCtx();
    if (!ctx) return;
    const volume = ctx.createGain();
    volume.gain.value = 0.1; // softer than the alarm
    volume.connect(ctx.destination);
    const notes = [1046.5, 1318.5, 1568]; // C6, E6, G6 — a major chord, played upward
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((freq, i) => {
      const t = t0 + i * 0.075;
      const ring = i === notes.length - 1 ? 0.5 : 0.25; // the last note rings out
      // A sine plus a quiet octave above gives a little "bell" shimmer.
      for (const [mult, level] of [[1, 1], [2, 0.25]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq * mult;
        o.connect(g);
        g.connect(volume);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
        o.start(t);
        o.stop(t + ring + 0.02);
      }
    });
    setTimeout(() => volume.disconnect(), 1200);
  } catch {
    /* ignore */
  }
}

/**
 * Break's over: a doorbell "ding-dong, ding-dong" (E6 down to C6, twice), about 2 seconds.
 * Clearly different from the alarm's buzz and the chime's quick rising "ta-da", and loud
 * enough to call you back from a break without being harsh (bell tones, no buzz).
 */
export function breakOver() {
  try {
    const ctx = audioCtx();
    if (!ctx) return;
    const volume = ctx.createGain();
    volume.gain.value = 0.18; // between the chime and the alarm in loudness — bells carry without buzzing
    volume.connect(ctx.destination);
    const DING = 1318.5, DONG = 1046.5; // E6, C6
    const t0 = ctx.currentTime + 0.03;
    const hits: [number, number][] = [
      [0, DING],
      [0.38, DONG],
      [1.0, DING],
      [1.38, DONG],
    ];
    for (const [at, freq] of hits) {
      const t = t0 + at;
      const ring = 0.9;
      // A sine with a soft upper partial: a struck-bell sound.
      for (const [mult, level] of [[1, 1], [2.76, 0.18]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq * mult;
        o.connect(g);
        g.connect(volume);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ring * (mult === 1 ? 1 : 0.4));
        o.start(t);
        o.stop(t + ring + 0.02);
      }
    }
    setTimeout(() => volume.disconnect(), 3000);
  } catch {
    /* ignore */
  }
}

/**
 * Next assignment: three rising "bwoop"s (a quick slide up an octave), about 1.3 seconds.
 * A slide sounds like nothing else here: not the alarm's buzz, the chime's three notes or
 * the doorbell's falling bells. Soft triangle tone, as loud as the doorbell.
 */
export function switchOver() {
  try {
    const ctx = audioCtx();
    if (!ctx) return;
    const volume = ctx.createGain();
    volume.gain.value = 0.22; // triangle waves are quiet for their gain
    volume.connect(ctx.destination);
    const SLIDE = 0.2, GAP = 0.22;
    const t0 = ctx.currentTime + 0.03;
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * (SLIDE + GAP);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(587, t); // D5 …
      o.frequency.exponentialRampToValueAtTime(1175, t + SLIDE); // … up to D6
      o.connect(g);
      g.connect(volume);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.02);
      g.gain.setValueAtTime(1, t + SLIDE - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + SLIDE + 0.08);
      o.start(t);
      o.stop(t + SLIDE + 0.1);
    }
    setTimeout(() => volume.disconnect(), 2000);
  } catch {
    /* ignore */
  }
}
