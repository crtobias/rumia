import { api } from "../../shared/api";
import { agendaFormHtml, agendaItemsHtml, bindAgenda, onAgendaChange } from "../agenda";
import { isoDay, longDate } from "../dates";
import { registerWidget } from "../registry";

registerWidget({
  id: "hoy",
  title: "Hoy",
  description: "Tus tareas y eventos de hoy. Claude también puede sumar cosas.",
  icon: "check",
  window: { width: 340, height: 420 },
  mount(host) {
    host.innerHTML = `
      <div class="w-agenda">
        <p class="w-kicker"></p>
        <ul class="agenda-list" aria-live="polite"></ul>
        ${agendaFormHtml("Agregar… (18:00 Llamar a Martín)")}
      </div>`;
    const kicker = host.querySelector<HTMLElement>(".w-kicker")!;
    const list = host.querySelector<HTMLUListElement>(".agenda-list")!;
    const today = () => isoDay(new Date());
    bindAgenda(host, today);

    async function load() {
      kicker.textContent = longDate(new Date());
      const items = await api.agenda(today()).catch(() => null);
      const pending = items?.filter((item) => !item.done).length ?? 0;
      kicker.textContent = `${longDate(new Date())}${items ? ` · ${pending ? `${pending} pendiente${pending === 1 ? "" : "s"}` : "todo hecho"}` : ""}`;
      list.innerHTML = agendaItemsHtml(items, "Nada para hoy. Escribí abajo o pedíselo a Claude.");
    }

    load();
    return onAgendaChange(load);
  },
});
