import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../errors/index.js';
import { createIssue } from '../github/operations.js';
import { createIssueSchema } from '../schemas/index.js';

export function registerCreateIssue(server: McpServer): void {
  server.registerTool('create_issue', {
    description: 'Abre un issue nuevo con título y descripción en un repositorio existente. Indica dueño y repositorio. Devuelve el número y el enlace.',
    inputSchema: createIssueSchema,
    annotations: { readOnlyHint: false, openWorldHint: true },
  }, (input) => runTool(
    { operation: 'create_issue', target: `${input.owner}/${input.repo}`, write: true },
    () => createIssue(input),
  ));
}
