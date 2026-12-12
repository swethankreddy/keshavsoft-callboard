// Live connection to /ws using KeshavSoft's ws-primitive-bindings.
//
// Each screen declares its socket wiring in a JSON file (event + message type
// -> action name) and its behaviour in actions.js. bindWs() connects the two.
// This file only adds what a waiting-room screen needs on top: reconnecting
// with back-off and reporting the connection state.

import { bindWs } from "/vendor/ws-primitive-bindings/index.js";

const socketUrl = (screen) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?screen=${screen}`;

export function connectLive({ screen, bindings, actions, onStatus = () => {} }) {
  let delay = 500;
  let socket = null;

  // Wrap the page's open/close actions so reconnecting is handled here once.
  const wired = {
    ...actions,
    onOpen: (event, ws) => { delay = 500; onStatus("live"); actions.onOpen?.(event, ws); },
    onClose: (event, ws) => {
      onStatus("reconnecting");
      actions.onClose?.(event, ws);
      setTimeout(open, delay);
      delay = Math.min(delay * 2, 8000);
    }
  };

  function open() {
    socket = new WebSocket(socketUrl(screen));
    bindWs(socket, bindings, wired);
  }

  onStatus("connecting");
  open();

  return { isLive: () => socket?.readyState === WebSocket.OPEN };
}

export const connectionText = {
  connecting: "Connecting…",
  live: "Live",
  reconnecting: "Connection lost. Reconnecting…"
};
