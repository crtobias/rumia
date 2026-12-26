import { API_URL, LOCAL_API_URL, LOCAL_MCP_URL } from "./api";

export const MCP_URL = API_URL === LOCAL_API_URL && LOCAL_MCP_URL ? LOCAL_MCP_URL : mcpUrlFor(API_URL);

function mcpUrlFor(apiUrl: string) {
  const url = new URL(apiUrl);
  url.port = "8001";
  url.pathname = "/mcp";
  return url.toString();
}
