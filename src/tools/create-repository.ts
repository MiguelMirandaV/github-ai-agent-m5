import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../errors/index.js';
import { createRepository } from '../github/operations.js';
import { createRepositorySchema } from '../schemas/index.js';

export function registerCreateRepository(server: McpServer): void {
  server.registerTool('create_repository', {
    description: 'Crea un repositorio personal nuevo para la cuenta autenticada. Inicializa un README para que exista la rama principal. Usa privado salvo que se pida público.',
    inputSchema: createRepositorySchema,
    annotations: { readOnlyHint: false, openWorldHint: true },
  }, (input) => runTool(
    { operation: 'create_repository', write: true },
    () => createRepository(input),
  ));
}
