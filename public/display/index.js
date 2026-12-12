// Waiting-room display: wiring only. Open this page on any number of screens;
// each one connects to the server and updates on its own.

import { bindEvents } from "/vendor/dom-primitive-bindings/index.js";
import { connectLive, connectionText } from "/shared/live.js";
import domBindings from "./bindings.json" with { type: "json" };
import socketBindings from "./socket.json" with { type: "json" };
import { socketActions, domActions, restoreSound, startClock } from "./actions.js";

startClock();
restoreSound();
bindEvents("tv", domBindings, domActions);

connectLive({
  screen: "display",
  bindings: socketBindings,
  actions: socketActions,
  onStatus(status) {
    const el = document.getElementById("conn");
    el.dataset.state = status;
    el.textContent = status === "live" ? "Live updates on" : connectionText[status];
  }
});
