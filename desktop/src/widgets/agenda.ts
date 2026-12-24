import { api, type AgendaItem } from "../shared/api";
import { broadcast, onBroadcast } from "../shared/bridge";
import { escapeHtml, toast } from "../shared/dom";
import { subscribe } from "../shared/store";
import { clockTime } from "./dates";

const REFRESH_MS = 60000;
const TIME_PREFIX = /^([01]?\d|2[0-3])[:.]([0-5]\d)\s+(.+)$/;
const listeners = new Set<() => void>();

function notifyLocal() {
  listeners.forEach((listener) => listener());
}

onBroadcast((message) => { if (message.type === "agenda-changed") notifyLocal(); });
subscribe((current, previous) => {
  if (current.events === previous.events) return;
  const seen = new Set(previous.events.map((event) => event.id));
  if (current.events.some((event) => !seen.has(event.id) && event.tool.startsWith("agenda_"))) notifyLocal();
});
window.setInterval(notifyLocal, REFRESH_MS);

export function onAgendaChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function agendaChanged() {
  notifyLocal();
  broadcast({ type: "agenda-changed" });
}

export function parseEntry(text: string): { title: string; time: string | null } {
  const match = text.trim().match(TIME_PREFIX);
  if (!match) return { title: text.trim(), time: null };
  return { title: match[3], time: `${match[1].padStart(2, "0")}:${match[2]}` };
}

export function agendaItemsHtml(items: AgendaItem[] | null, emptyText: string): string {
  if (!items) return `<li class="agenda-empty">Sin conexión con la API</li>`;
  if (!items.length) return `<li class="agenda-empty">${escapeHtml(emptyText)}</li>`;
  const now = clockTime();
  return items.map((item) => `
    <li class="agenda-item ${item.done ? "is-done" : ""} ${item.time && item.time < now && !item.done ? "is-past" : ""}">
      <label>
        <input type="checkbox" data-agenda-done="${item.id}" ${item.done ? "checked" : ""}>
        ${item.time ? `<span class="agenda-time">${item.time}</span>` : ""}
        <span class="agenda-title">${escapeHtml(item.title)}</span>
      </label>
      ${item.created_by === "claude" ? `<span class="agenda-by" title="Lo agregó Claude">Claude</span>` : ""}
      <button class="agenda-delete" data-agenda-delete="${item.id}" aria-label="Borrar ${escapeHtml(item.title)}">×</button>
    </li>`).join("");
}

export function agendaFormHtml(placeholder: string): string {
  return `<form class="agenda-add"><input name="entry" autocomplete="off" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(placeholder)}"></form>`;
}

export function bindAgenda(root: HTMLElement, currentDay: () => string) {
  root.addEventListener("change", async (event) => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>("[data-agenda-done]");
    if (!input) return;
    const changed = await api.changeAgenda(Number(input.dataset.agendaDone), { done: input.checked }).catch(() => null);
    if (!changed) toast("No se pudo guardar");
    agendaChanged();
  });
  root.addEventListener("click", async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-agenda-delete]");
    if (!button) return;
    await api.deleteAgenda(Number(button.dataset.agendaDelete)).catch(() => toast("No se pudo borrar"));
    agendaChanged();
  });
  root.addEventListener("submit", async (event) => {
    const form = (event.target as HTMLElement).closest<HTMLFormElement>(".agenda-add");
    if (!form) return;
    event.preventDefault();
    const input = form.elements.namedItem("entry") as HTMLInputElement;
    const entry = parseEntry(input.value);
    if (!entry.title) return;
    const added = await api.addAgenda({ ...entry, day: currentDay() }).catch(() => null);
    if (!added) return toast("No se pudo agregar");
    input.value = "";
    agendaChanged();
  });
}
