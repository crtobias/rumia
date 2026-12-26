import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../shared/bridge";

export type ServerStatus = { state: "external" | "unpacking" | "running" | "failed"; detail?: string };

export async function serverStatus(): Promise<ServerStatus> {
  if (!isTauri()) return { state: "external" };
  return invoke<ServerStatus>("server_status").catch(() => ({ state: "external" as const }));
}
