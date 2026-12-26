import type { RagEvent, RagMap, Recall, SetupStatus, Vault } from "./api";

export type View = "home" | "note" | "graph" | "live" | "connection";
export type GraphMode = "graph" | "vector" | "both";

export type State = {
  map: RagMap;
  view: View;
  graphMode: GraphMode;
  openDocument: number | null;
  showChunkTints: boolean;
  graphPanelOpen: boolean;
  cubePanelOpen: boolean;
  events: RagEvent[];
  activeEvent: number | null;
  unseenLive: boolean;
  connected: boolean;
  pendingJobs: number;
  recall: Recall | null;
  settingsOpen: boolean;
  setup: SetupStatus | null;
  setupOpen: boolean;
  vault: Vault | null;
};

type Listener = (state: State, previous: State) => void;

const listeners = new Set<Listener>();

export let state: State = {
  map: { documents: [], chunks: [], links: [] },
  view: "home",
  graphMode: "both",
  openDocument: null,
  showChunkTints: true,
  graphPanelOpen: true,
  cubePanelOpen: true,
  events: [],
  activeEvent: null,
  unseenLive: false,
  connected: false,
  pendingJobs: 0,
  recall: null,
  settingsOpen: false,
  setup: null,
  setupOpen: false,
  vault: null,
};

export function setState(patch: Partial<State>) {
  const previous = state;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state, previous));
}

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function activeEvent(): RagEvent | undefined {
  return state.events.find((event) => event.id === state.activeEvent);
}
