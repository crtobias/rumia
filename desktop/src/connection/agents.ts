export type AgentSetup = { label: string; text: string };

export function mcpAgents(url: string): AgentSetup[] {
  return [
    { label: "Claude Code", text: `claude mcp add -s user -t http rumia ${url}` },
    { label: "Codex", text: `codex mcp add rumia --url ${url}` },
    { label: "Gemini CLI", text: `gemini mcp add -s user -t http rumia ${url}` },
    { label: "Cursor y otros", text: JSON.stringify({ mcpServers: { rumia: { type: "http", url } } }, null, 2) },
  ];
}

export function folderPrompt(path: string, guide: string): string {
  const separator = path.includes("\\") ? "\\" : "/";
  return `Usá mi Rumia como memoria: es la carpeta ${path}. Antes de empezar leé ${path}${separator}${guide}.`;
}
