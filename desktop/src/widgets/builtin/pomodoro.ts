import { toast } from "../../shared/dom";
import { registerWidget } from "../registry";

type Mode = "focus" | "break";
type Timer = { mode: Mode; endsAt: number | null; remaining: number; rounds: number };

const STORAGE_KEY = "rumia.pomodoro";
const MINUTES: Record<Mode, number> = { focus: 25, break: 5 };
const LABELS: Record<Mode, string> = { focus: "Foco", break: "Pausa" };
const RING = 2 * Math.PI * 52;

function fresh(mode: Mode, rounds = 0): Timer {
  return { mode, endsAt: null, remaining: MINUTES[mode] * 60000, rounds };
}

function load(): Timer {
  try {
    return { ...fresh("focus"), ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return fresh("focus");
  }
}

function save(timer: Timer) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
}

function left(timer: Timer): number {
  return Math.max(0, timer.endsAt ? timer.endsAt - Date.now() : timer.remaining);
}

function format(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function chime() {
  const audio = new AudioContext();
  [0, 0.25, 0.5].forEach((delay, index) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = [660, 880, 990][index];
    gain.gain.setValueAtTime(0.0001, audio.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.2, audio.currentTime + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + delay + 0.22);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(audio.currentTime + delay);
    oscillator.stop(audio.currentTime + delay + 0.25);
  });
}

registerWidget({
  id: "pomodoro",
  title: "Pomodoro",
  description: "25 minutos de foco y 5 de pausa, con aviso sonoro.",
  icon: "timer",
  window: { width: 280, height: 360 },
  mount(host) {
    host.innerHTML = `
      <div class="w-pomodoro">
        <div class="pomo-modes" role="radiogroup" aria-label="Modo">
          <button data-mode="focus" role="radio">Foco 25</button><button data-mode="break" role="radio">Pausa 5</button>
        </div>
        <div class="pomo-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="pomo-track"/><circle cx="60" cy="60" r="52" class="pomo-progress" stroke-dasharray="${RING}"/></svg>
          <div class="pomo-time" role="timer" aria-live="off"></div>
        </div>
        <p class="w-kicker pomo-rounds"></p>
        <div class="pomo-actions">
          <button class="pill-btn primary" data-action="toggle"></button>
          <button class="pill-btn" data-action="reset">Reiniciar</button>
        </div>
      </div>`;
    const time = host.querySelector<HTMLElement>(".pomo-time")!;
    const progress = host.querySelector<SVGCircleElement>(".pomo-progress")!;
    const toggle = host.querySelector<HTMLButtonElement>('[data-action="toggle"]')!;
    const rounds = host.querySelector<HTMLElement>(".pomo-rounds")!;
    let timer = load();

    function finish() {
      chime();
      const next: Mode = timer.mode === "focus" ? "break" : "focus";
      const doneRounds = timer.mode === "focus" ? timer.rounds + 1 : timer.rounds;
      toast(timer.mode === "focus" ? "¡Terminó el foco! Tomate 5 minutos." : "Fin de la pausa. A foco.");
      timer = fresh(next, doneRounds);
      save(timer);
    }

    function render() {
      if (timer.endsAt && left(timer) === 0) finish();
      const remaining = left(timer);
      time.textContent = format(remaining);
      progress.style.strokeDashoffset = String(RING * (1 - remaining / (MINUTES[timer.mode] * 60000)));
      host.querySelector(".w-pomodoro")!.classList.toggle("is-break", timer.mode === "break");
      toggle.textContent = timer.endsAt ? "Pausar" : remaining < MINUTES[timer.mode] * 60000 ? "Seguir" : "Empezar";
      rounds.textContent = `${LABELS[timer.mode]} · ${timer.rounds} ${timer.rounds === 1 ? "ronda hecha" : "rondas hechas"} hoy`;
      host.querySelectorAll<HTMLElement>("[data-mode]").forEach((button) => button.setAttribute("aria-checked", String(button.dataset.mode === timer.mode)));
    }

    toggle.addEventListener("click", () => {
      timer = timer.endsAt ? { ...timer, endsAt: null, remaining: left(timer) } : { ...timer, endsAt: Date.now() + timer.remaining };
      save(timer);
      render();
    });
    host.querySelector('[data-action="reset"]')!.addEventListener("click", () => {
      timer = fresh(timer.mode, timer.rounds);
      save(timer);
      render();
    });
    host.querySelectorAll<HTMLElement>("[data-mode]").forEach((button) => button.addEventListener("click", () => {
      timer = fresh(button.dataset.mode as Mode, timer.rounds);
      save(timer);
      render();
    }));
    const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) { timer = load(); render(); } };
    window.addEventListener("storage", onStorage);

    render();
    const tick = window.setInterval(render, 500);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("storage", onStorage);
    };
  },
});
