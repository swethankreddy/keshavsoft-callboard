// Behaviour for the waiting-room display. Wired by:
//   socket.json   -> ws-primitive-bindings  (state + called messages)
//   bindings.json -> dom-primitive-bindings (sound and full-screen buttons)

import { token } from "/shared/format.js";
import * as sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const ROOM = "doctor's room 1";
const SEEN_KEY = "callboard:announced";

const INSTRUCTION = {
  Called: `Please go to ${ROOM}.`,
  Completed: "Consultation finished. The next token will be called shortly.",
  Waiting: "Please wait. Your token number will appear here."
};

export function render({ appointments, current, lastCalled }) {
  const shown = current ?? lastCalled;
  const disc = $("disc");
  const status = shown ? shown.status : "none";

  disc.dataset.state = current ? "called" : shown ? "past" : "idle";
  $("now-number").textContent = shown ? token(shown.number) : "—";
  $("now-status").dataset.status = status;
  $("now-status").textContent = shown ? shown.status : "Waiting";
  $("now-name").textContent = shown ? shown.name : "No token called yet";
  $("now-instruction").textContent = shown ? INSTRUCTION[shown.status] : INSTRUCTION.Waiting;

  const waiting = appointments.filter((r) => r.status === "Waiting");
  $("waiting-count").textContent = waiting.length === 1 ? "1 waiting" : `${waiting.length} waiting`;
  const items = waiting.slice(0, 5).map((row) => {
    const li = document.createElement("li");
    const num = document.createElement("span");
    num.className = "next-number";
    num.textContent = token(row.number);
    const name = document.createElement("span");
    name.className = "next-name";
    name.textContent = row.name;
    li.append(num, name);
    return li;
  });
  if (items.length === 0) {
    const li = document.createElement("li");
    li.className = "next-empty";
    li.textContent = "No one else is waiting.";
    items.push(li);
  }
  $("next-list").replaceChildren(...items);

  // Recently called: the last three before the one on screen.
  const recent = appointments
    .filter((r) => r.calledAt && r.id !== shown?.id)
    .sort((a, b) => b.calledAt.localeCompare(a.calledAt))
    .slice(0, 3);
  const recentEl = $("recent");
  recentEl.hidden = recent.length === 0;
  recentEl.replaceChildren(
    Object.assign(document.createElement("b"), { textContent: "Recently called" }),
    ...recent.map((r) => Object.assign(document.createElement("span"), { textContent: token(r.number) })));
}

function celebrate() {
  const disc = $("disc");
  disc.classList.remove("is-new");
  void disc.offsetWidth; // restart the CSS animation
  disc.classList.add("is-new");
}

let announceTimer;
function showAnnouncing(ms) {
  const el = $("announcing");
  el.hidden = false;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function renderSoundButton() {
  const button = $("sound");
  const on = sound.isOn();
  button.setAttribute("aria-pressed", String(on));
  button.textContent = on ? "Sound on" : sound.wantsSound() ? "Tap to turn sound back on" : "Turn on sound";
  button.dataset.attention = String(!on && sound.wantsSound());
}

export const socketActions = {
  onOpen() {},
  onState(message) {
    // Sent on connect and after every change: a refreshed or newly opened
    // display recovers the current call from this, without announcing it again.
    render(message);
  },
  onCalled({ appointment }) {
    const key = `${appointment.id}@${appointment.calledAt}`;
    if (sessionStorage.getItem(SEEN_KEY) === key) return;
    sessionStorage.setItem(SEEN_KEY, key);

    celebrate();
    if (!sound.isOn()) return; // the disc animation is the only signal when sound is off
    showAnnouncing(6000);
    const wait = sound.chime();
    setTimeout(() => sound.announce(`Token number ${appointment.number}. ${appointment.name}, please go to ${ROOM}.`), wait);
  },
  onClose() {}
};

export const domActions = {
  async onClick(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "sound") {
      if (sound.isOn()) sound.turnOff();
      else {
        await sound.turnOn();
        sound.chime();
      }
      renderSoundButton();
    }
    if (button.dataset.action === "fullscreen") {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
    }
  }
};

/** After a refresh the browser needs a fresh tap before it will play sound. */
export function restoreSound() {
  renderSoundButton();
  if (!sound.wantsSound()) return;
  const resume = async (event) => {
    if (event.target.closest?.("[data-action='sound']")) return; // the button handles itself
    await sound.turnOn();
    renderSoundButton();
  };
  document.addEventListener("pointerdown", resume, { once: true });
}

export function startClock() {
  const tick = () => {
    const now = new Date();
    $("clock-time").textContent = now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    $("clock-date").textContent = now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  };
  tick();
  setInterval(tick, 10_000);
}
