// Notification sound + spoken announcement, using only browser APIs:
// Web Audio for the chime, speechSynthesis for the voice.
//
// Browsers block sound until someone interacts with the page, so the display
// shows a "Turn on sound" button. The choice is remembered; after a refresh the
// first tap anywhere turns sound back on.

const KEY = "callboard:sound";
let ctx = null;

export const wantsSound = () => localStorage.getItem(KEY) === "on";
export const isOn = () => Boolean(ctx && ctx.state === "running");

export async function turnOn() {
  ctx ??= new AudioContext();
  await ctx.resume();
  localStorage.setItem(KEY, "on");
  // Wake the speech engine inside the user gesture (Safari needs this once).
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  return isOn();
}

export function turnOff() {
  localStorage.setItem(KEY, "off");
  ctx?.suspend();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}

/** Two soft bell notes, like a clinic call bell. */
export function chime() {
  if (!isOn()) return 0;
  const start = ctx.currentTime + 0.02;
  const notes = [[659.25, 0], [523.25, 0.32]]; // E5 then C5
  for (const [freq, offset] of notes) {
    for (const [mult, level] of [[1, 0.28], [2.01, 0.06]]) { // fundamental + a faint overtone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      const t = start + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.15);
    }
  }
  return 1100; // ms until the chime has mostly faded
}

export function announce(text) {
  if (!isOn() || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-IN";
  utterance.rate = 0.9;
  const voice = speechSynthesis.getVoices().find((v) => v.lang === "en-IN") ?? null;
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}
