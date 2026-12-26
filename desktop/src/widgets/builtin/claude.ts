import type { RagEvent } from "../../shared/api";
import { escapeHtml } from "../../shared/dom";
import { state, subscribe } from "../../shared/store";
import { TOOL_NAMES } from "../../shared/tools";
import { registerWidget } from "../registry";

const SHOWN = 6;

function ago(event: RagEvent): string {
  const seconds = Math.max(0, (Date.now() - new Date(event.created_at).getTime()) / 1000);
  if (seconds < 60) return "recién";
  if (seconds < 3600) return `hace ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `hace ${Math.floor(seconds / 3600)} h`;
  return `hace ${Math.floor(seconds / 86400)} d`;
}

function detail(event: RagEvent): string {
  const args = event.args as Record<string, unknown>;
  return String(args.query ?? args.title ?? args.pattern ?? args.path ?? args.source ?? (args.document_id ? `documento ${args.document_id}` : ""));
}

registerWidget({
  id: "claude",
  title: "Claude",
  description: "Lo último que hizo tu agente en Rumia: búsquedas, notas y agenda.",
  icon: "spark",
  window: { width: 340, height: 360 },
  mount(host, context) {
    host.innerHTML = `<div class="w-claude"><ul class="claude-list" aria-live="polite"></ul><button class="pill-btn" type="button" data-action="live">Ver en vivo</button></div>`;
    const list = host.querySelector<HTMLUListElement>(".claude-list")!;
    host.querySelector('[data-action="live"]')!.addEventListener("click", () => context.openView("live"));

    function render() {
      const recent = state.events.filter((event) => event.source !== "app").slice(-SHOWN).reverse();
      list.innerHTML = recent.length ? recent.map((event, index) => `
        <li class="claude-row ${index === 0 && Date.now() - new Date(event.created_at).getTime() < 15000 ? "is-new" : ""}">
          <span class="claude-dot"></span>
          <span class="claude-text"><b>${escapeHtml(TOOL_NAMES[event.tool] ?? event.tool)}</b> ${escapeHtml(detail(event))}</span>
          <span class="claude-ago">${ago(event)}</span>
        </li>`).join("") : `<li class="agenda-empty">Cuando Claude use Rumia por MCP, aparece acá.</li>`;
    }

    render();
    const off = subscribe((current, previous) => { if (current.events !== previous.events) render(); });
    const timer = window.setInterval(render, 30000);
    return () => { off(); window.clearInterval(timer); };
  },
});
