import { api } from "../../shared/api";
import { escapeHtml, plainText, toast } from "../../shared/dom";
import { clockTime, isoDay, longDate } from "../dates";
import { registerWidget } from "../registry";

const PREVIEW_LINES = 6;

function journalName(date = new Date()): string {
  return `Diario/${isoDay(date)}.md`;
}

registerWidget({
  id: "diario",
  title: "Diario",
  description: "Tu nota del día. Lo que anotás se indexa y Claude lo puede buscar.",
  icon: "journal",
  window: { width: 360, height: 380 },
  mount(host, context) {
    host.innerHTML = `
      <div class="w-journal">
        <p class="w-kicker"></p>
        <div class="journal-preview" aria-live="polite"></div>
        <form class="journal-add">
          <input name="entry" autocomplete="off" placeholder="Anotar algo y Enter…" aria-label="Anotar en el diario de hoy">
        </form>
        <button class="pill-btn journal-open" type="button" hidden>Abrir la nota completa</button>
      </div>`;
    const kicker = host.querySelector<HTMLElement>(".w-kicker")!;
    const preview = host.querySelector<HTMLElement>(".journal-preview")!;
    const form = host.querySelector<HTMLFormElement>(".journal-add")!;
    const openButton = host.querySelector<HTMLButtonElement>(".journal-open")!;
    let documentId: number | null = null;

    async function load() {
      kicker.textContent = longDate(new Date());
      const found = await api.findDocument(journalName()).catch(() => null);
      documentId = found?.id ?? null;
      openButton.hidden = documentId === null;
      if (documentId === null) {
        preview.innerHTML = `<p class="agenda-empty">Todavía no escribiste hoy.</p>`;
        return;
      }
      const raw = await api.rawText(documentId).catch(() => null);
      const lines = plainText(raw?.text ?? "").split("\n").filter((line) => line.trim()).slice(1).slice(-PREVIEW_LINES);
      preview.innerHTML = lines.length ? lines.map((line) => `<p>${escapeHtml(line.replace(/^- /, ""))}</p>`).join("") : `<p class="agenda-empty">Vacío.</p>`;
    }

    async function append(entry: string) {
      const line = `- ${clockTime()} ${entry}`;
      if (documentId === null) {
        const title = longDate(new Date());
        return api.addText(journalName(), `# ${title[0].toUpperCase()}${title.slice(1)}\n\n${line}\n`);
      }
      const raw = await api.rawText(documentId);
      return api.saveText(documentId, `${raw.text.replace(/\s*$/, "")}\n${line}\n`);
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = form.elements.namedItem("entry") as HTMLInputElement;
      const entry = input.value.trim();
      if (!entry) return;
      input.disabled = true;
      const saved = await append(entry).catch(() => null);
      input.disabled = false;
      if (!saved) return toast("No se pudo guardar en el diario");
      input.value = "";
      input.focus();
      await load();
    });
    openButton.addEventListener("click", () => { if (documentId !== null) context.openDocument(documentId); });

    load();
    const timer = window.setInterval(load, 60000);
    return () => window.clearInterval(timer);
  },
});
