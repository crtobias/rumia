import type { SetupStep } from "../shared/api";

const MEGABYTE = 1024 * 1024;

export function megabytes(amount: number | null): string {
  if (!amount) return "";
  return amount >= 1000 ? `${(amount / 1000).toFixed(1).replace(".", ",")} GB` : `${Math.round(amount)} MB`;
}

export function percent(step: SetupStep): number {
  return step.total ? Math.min(100, Math.floor((step.done / step.total) * 100)) : 0;
}

export function stepDetail(step: SetupStep): string {
  if (step.state === "done") return "Listo";
  if (step.state === "failed") return "Falló";
  if (step.state === "cancelled") return "Cancelado";
  if (step.state === "waiting") return "En espera";
  return step.total ? `${megabytes(step.done / MEGABYTE)} de ${megabytes(step.total / MEGABYTE)}` : "Preparando…";
}
