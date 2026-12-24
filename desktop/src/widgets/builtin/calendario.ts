import { api, type AgendaItem } from "../../shared/api";
import { icon } from "../../shared/icons";
import { agendaFormHtml, agendaItemsHtml, bindAgenda, onAgendaChange } from "../agenda";
import { dateFromIso, isoDay, longDate, monthTitle } from "../dates";
import { registerWidget } from "../registry";

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

function monthDays(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
}

registerWidget({
  id: "calendario",
  title: "Calendario",
  description: "El mes con tus eventos. Tocá un día para ver o agregar cosas.",
  icon: "calendar",
  window: { width: 340, height: 560 },
  mount(host) {
    host.innerHTML = `
      <div class="w-calendar">
        <div class="cal-head">
          <b class="cal-title"></b>
          <button class="icon-btn small" data-move="-1" aria-label="Mes anterior">${icon("left")}</button>
          <button class="icon-btn small" data-move="1" aria-label="Mes siguiente">${icon("right")}</button>
        </div>
        <div class="cal-grid" role="grid"></div>
        <p class="w-kicker cal-day-title"></p>
        <ul class="agenda-list" aria-live="polite"></ul>
        ${agendaFormHtml("Agregar a este día…")}
      </div>`;
    const grid = host.querySelector<HTMLElement>(".cal-grid")!;
    const title = host.querySelector<HTMLElement>(".cal-title")!;
    const dayTitle = host.querySelector<HTMLElement>(".cal-day-title")!;
    const list = host.querySelector<HTMLUListElement>(".agenda-list")!;
    let month = new Date();
    let selected = isoDay(new Date());
    let items: AgendaItem[] | null = [];
    bindAgenda(host, () => selected);

    function render() {
      const today = isoDay(new Date());
      const busy = new Map<string, number>();
      items?.forEach((item) => busy.set(item.day, (busy.get(item.day) ?? 0) + 1));
      title.textContent = monthTitle(month);
      grid.innerHTML = WEEKDAYS.map((day) => `<span class="cal-weekday">${day}</span>`).join("") + monthDays(month).map((date) => {
        const day = isoDay(date);
        const classes = ["cal-day", date.getMonth() !== month.getMonth() ? "is-out" : "", day === today ? "is-today" : "", day === selected ? "is-selected" : ""].join(" ");
        return `<button class="${classes}" data-day="${day}" aria-label="${longDate(date)}${busy.get(day) ? `, ${busy.get(day)} cosas` : ""}" aria-pressed="${day === selected}">${date.getDate()}${busy.get(day) ? '<i class="cal-dot"></i>' : ""}</button>`;
      }).join("");
      dayTitle.textContent = selected === today ? `Hoy · ${longDate(dateFromIso(selected))}` : longDate(dateFromIso(selected));
      list.innerHTML = agendaItemsHtml(items && items.filter((item) => item.day === selected), "Nada este día.");
    }

    async function load() {
      const days = monthDays(month);
      items = await api.agenda(isoDay(days[0]), isoDay(days.at(-1)!)).catch(() => null);
      render();
    }

    grid.addEventListener("click", (event) => {
      const day = (event.target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day;
      if (!day) return;
      selected = day;
      const date = dateFromIso(day);
      if (date.getMonth() !== month.getMonth()) {
        month = date;
        load();
      } else render();
    });
    host.querySelectorAll<HTMLElement>("[data-move]").forEach((button) => button.addEventListener("click", () => {
      month = new Date(month.getFullYear(), month.getMonth() + Number(button.dataset.move), 1);
      load();
    }));

    load();
    return onAgendaChange(load);
  },
});
