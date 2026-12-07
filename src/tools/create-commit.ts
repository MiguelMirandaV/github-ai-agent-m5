import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../errors/index.js';
import { createCommit } from '../github/operations.js';
import { createCommitSchema } from '../schemas/index.js';

export function registerCreateCommit(server: McpServer): void {
  server.registerTool('create_commit', {
    description: 'Crea un commit remoto que agrega o reemplaza el contenido completo de un archivo de texto. Indica dueño, repositorio, ruta, contenido y mensaje. Usa la rama predeterminada si no se indica otra.',
    inputSchema: createCommitSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, (input) => runTool(
    { operation: 'create_commit', target: `${input.owner}/${input.repo}`, write: true },
    () => createCommit(input),
  ));
}
