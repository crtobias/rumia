import { escapeHtml, h } from "../shared/dom";

type AskOptions = { title: string; label: string; value: string; confirm: string; selectUntil?: number };

export function askText(options: AskOptions): Promise<string | null> {
  const dialog = h("dialog", "ask-dialog");
  dialog.innerHTML = `
    <form method="dialog">
      <h2>${escapeHtml(options.title)}</h2>
      <label><span>${escapeHtml(options.label)}</span><input name="value" spellcheck="false" autocomplete="off"></label>
      <footer><button class="pill-btn" value="cancel" formnovalidate>Cancelar</button><button class="pill-btn primary" value="ok">${escapeHtml(options.confirm)}</button></footer>
    </form>`;
  document.body.append(dialog);
  const input = dialog.querySelector<HTMLInputElement>("input")!;
  input.value = options.value;
  dialog.showModal();
  input.focus();
  input.setSelectionRange(0, options.selectUntil ?? options.value.length);
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      const value = dialog.returnValue === "ok" ? input.value.trim() : "";
      dialog.remove();
      resolve(value || null);
    });
  });
}

export function confirmAction(title: string, message: string, confirm: string): Promise<boolean> {
  const dialog = h("dialog", "ask-dialog");
  dialog.innerHTML = `
    <form method="dialog">
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml(message)}</p>
      <footer><button class="pill-btn" value="cancel">Cancelar</button><button class="pill-btn danger" value="ok">${escapeHtml(confirm)}</button></footer>
    </form>`;
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector<HTMLButtonElement>('[value="cancel"]')!.focus();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      const confirmed = dialog.returnValue === "ok";
      dialog.remove();
      resolve(confirmed);
    });
  });
}

export type MenuItem = { label: string; run: () => void; danger?: boolean } | "separator";

export function openContextMenu(x: number, y: number, items: MenuItem[]) {
  document.querySelector(".context-menu")?.remove();
  const menu = h("div", "context-menu");
  menu.setAttribute("role", "menu");
  items.forEach((item) => {
    if (item === "separator") {
      menu.append(h("hr"));
      return;
    }
    const button = h("button", item.danger ? "danger" : "", escapeHtml(item.label));
    button.setAttribute("role", "menuitem");
    button.addEventListener("click", () => {
      close();
      item.run();
    });
    menu.append(button);
  });
  document.body.append(menu);
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, window.innerWidth - box.width - 8)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - box.height - 8)}px`;
  menu.querySelector("button")?.focus();
  const onOutside = (event: Event) => {
    if (!menu.contains(event.target as Node)) close();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };
  function close() {
    menu.remove();
    window.removeEventListener("pointerdown", onOutside, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", close);
  }
  window.addEventListener("pointerdown", onOutside, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", close);
}
