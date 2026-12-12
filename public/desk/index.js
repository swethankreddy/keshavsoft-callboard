// Doctor's desk: wiring only. Blueprint (JSON) + behaviour (actions.js) + KeshavSoft binders.

import { bindEvents } from "/vendor/dom-primitive-bindings/index.js";
import { connectLive, connectionText } from "/shared/live.js";
import { longDate } from "/shared/format.js";
import domBindings from "./bindings.json" with { type: "json" };
import keyBindings from "./keyboard.json" with { type: "json" };
import socketBindings from "./socket.json" with { type: "json" };
import { state, domActions, keyActions, socketActions, render } from "./actions.js";

document.getElementById("today").textContent = longDate();

bindEvents("desk", domBindings, domActions);
bindEvents(document, keyBindings, keyActions);

const live = connectLive({
  screen: "desk",
  bindings: socketBindings,
  actions: socketActions,
  onStatus(status) {
    const el = document.getElementById("conn");
    el.dataset.state = status;
    el.textContent = connectionText[status];
  }
});
state.live = live.isLive;

render();
setInterval(render, 30_000); // keep wait times current
