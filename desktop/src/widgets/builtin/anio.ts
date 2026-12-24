import { registerWidget } from "../registry";

const DAY_MS = 86400000;

function yearProgress(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 1);
  const total = Math.round((new Date(date.getFullYear() + 1, 0, 1).getTime() - start.getTime()) / DAY_MS);
  const day = Math.floor((date.getTime() - start.getTime()) / DAY_MS) + 1;
  return { year: date.getFullYear(), day, total, left: total - day };
}

registerWidget({
  id: "anio",
  title: "Año",
  description: "Cuánto pasó del año, día por día.",
  icon: "year",
  window: { width: 300, height: 320 },
  mount(host) {
    function render() {
      const { year, day, total, left } = yearProgress();
      host.innerHTML = `
        <div class="w-year">
          <div class="year-head"><b>${year}</b><span>${Math.round((day / total) * 100)}%</span></div>
          <div class="year-dots" role="img" aria-label="Día ${day} de ${total}">${Array.from({ length: total }, (_, index) => `<i class="${index < day - 1 ? "is-past" : index === day - 1 ? "is-today" : ""}"></i>`).join("")}</div>
          <p class="w-kicker">Día ${day} · ${left === 0 ? "último día del año" : `quedan ${left}`}</p>
        </div>`;
    }
    render();
    const timer = window.setInterval(render, 3600000);
    return () => window.clearInterval(timer);
  },
});
