import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../errors/index.js';
import { listRepositories } from '../github/operations.js';
import { listRepositoriesSchema } from '../schemas/index.js';

export function registerListRepositories(server: McpServer): void {
  server.registerTool('list_repositories', {
    description: 'Consulta los repositorios que pertenecen a la cuenta autenticada, incluidos los privados a los que tiene acceso el token. Devuelve nombres y enlaces.',
    inputSchema: listRepositoriesSchema,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, () => runTool(
    { operation: 'list_repositories' },
    listRepositories,
  ));
}
