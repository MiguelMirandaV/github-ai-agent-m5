import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../errors/index.js';
import { listIssues } from '../github/operations.js';
import { listIssuesSchema } from '../schemas/index.js';

export function registerListIssues(server: McpServer): void {
  server.registerTool('list_issues', {
    description: 'Consulta los issues abiertos de un repositorio existente. Indica dueño y repositorio. Devuelve número, título y enlace de cada issue.',
    inputSchema: listIssuesSchema,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, (input) => runTool(
    { operation: 'list_issues', target: `${input.owner}/${input.repo}` },
    () => listIssues(input),
  ));
}
