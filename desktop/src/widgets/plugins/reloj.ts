import { registerWidget } from "../registry";

registerWidget({
  id: "reloj",
  title: "Reloj",
  description: "Ejemplo de plugin: un reloj grande. Copialo para armar tu propio widget.",
  icon: "clock",
  window: { width: 280, height: 200 },
  mount(host) {
    host.innerHTML = `<div class="w-clock"><b></b><span></span></div>`;
    const time = host.querySelector("b")!;
    const date = host.querySelector("span")!;
    const render = () => {
      const now = new Date();
      time.textContent = now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
      date.textContent = now.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
    };
    render();
    const timer = window.setInterval(render, 1000);
    return () => window.clearInterval(timer);
  },
});
