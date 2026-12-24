import { emit, listen } from "@tauri-apps/api/event";

export type BridgeMessage = { type: "open-document"; documentId: number } | { type: "open-view"; view: string } | { type: "agenda-changed" };

const EVENT_NAME = "rumia:bridge";
const channel = "BroadcastChannel" in window ? new BroadcastChannel(EVENT_NAME) : null;

export function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

export function broadcast(message: BridgeMessage) {
  if (isTauri()) emit(EVENT_NAME, message).catch(() => undefined);
  else channel?.postMessage(message);
}

export function onBroadcast(handler: (message: BridgeMessage) => void) {
  if (isTauri()) listen<BridgeMessage>(EVENT_NAME, (event) => handler(event.payload)).catch(() => undefined);
  else channel?.addEventListener("message", (event) => handler(event.data as BridgeMessage));
}
