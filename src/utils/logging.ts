export function logFailure(operation: string, category: string, status?: number): void {
  // stdout pertenece al transporte MCP. Registramos solo campos controlados.
  const statusText = status === undefined ? '' : ` (HTTP ${status})`;
  console.error(`[github-ai-agent-m5] ${operation}: ${category}${statusText}`);
}
