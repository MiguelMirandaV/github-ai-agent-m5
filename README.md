# GitHub AI Agent

Proyecto Integrador del Módulo 5 de Henry, especialización Backend.

GitHub AI Agent es un servidor MCP local que permite manejar tareas de GitHub desde Codex con lenguaje natural. Sirve para iniciar un repositorio, registrar y consultar trabajo en issues o guardar una nota en un commit sin salir del editor.

## Arquitectura

```mermaid
flowchart LR
    U[Persona] <-->|Prompt y respuesta| H
    subgraph H[Codex · Host]
        M[Modelo que elige la herramienta] <--> C[Cliente MCP integrado]
    end
    C <-->|JSON-RPC por stdin y stdout| S[Servidor MCP en Node.js]
    S <-->|Zod y Octokit| G[API REST de GitHub]
```

Codex administra la sesión y el cliente MCP descubre las herramientas y envía las invocaciones. El modelo usa sus nombres, descripciones y esquemas para decidir cuál llamar. Zod valida los argumentos antes de que el handler delegue en Octokit. La respuesta de GitHub vuelve por el mismo canal y el modelo puede comunicar el resultado. El servidor mantiene `stdout` para el protocolo y escribe diagnósticos en `stderr`.

- `src/utils/server.ts` registra las herramientas y conecta el transporte.
- `src/tools/` define qué puede invocar el modelo y conecta cada contrato con su operación.
- `src/schemas/index.ts` define los argumentos, sus descripciones y la validación. Los tipos compartidos se infieren de esos esquemas.
- `src/github/client.ts` configura Octokit con el token. `operations.ts` concentra las llamadas a GitHub.
- `src/errors/` traduce los fallos a mensajes que el modelo puede comunicar. `src/utils/retry.ts` aplica una política acotada para fallos transitorios y límites de solicitudes.

## Requisitos e instalación

Usa **Node.js 24 LTS** o una versión compatible con el campo `engines` del proyecto, npm, Git, una cuenta de GitHub y Codex local. Abre Terminal o la terminal integrada de VS Code.

```bash
git clone https://github.com/MiguelMirandaV/github-ai-agent-m5.git
cd github-ai-agent-m5
node --version
npm ci
npm run build
cp -n .env.example .env
```

Puedes abrir esta carpeta con `code .` si el comando de VS Code está habilitado. `npm run build` genera `dist/utils/server.js`. `npm run dev` ejecuta el servidor con recarga al cambiar archivos. Un servidor `stdio` espera a que se conecte un cliente.

### Token de GitHub

1. En GitHub abre **Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic)**. [Abrir la página de creación del PAT](https://github.com/settings/tokens/new).
2. Dale un nombre reconocible y elige una caducidad corta. Selecciona `repo` para el flujo con repositorios privados, que son la opción predeterminada al crear.
3. Guarda el token en el archivo local `.env` junto a `package.json`, con el formato `GITHUB_TOKEN=tu_token`. En macOS o Linux puedes ejecutar `chmod 600 .env` para restringir el archivo. Comprueba con `git check-ignore .env` que Git lo ignora.
4. Reinicia el proceso MCP después de cambiar el token. Si se expone, revócalo inmediatamente en GitHub y genera otro.

La consigna enumera además `user` para acceso ampliado al perfil y `admin:org` para administrar organizaciones. El flujo implementado crea repositorios personales y no usa esos permisos. Aplica el permiso mínimo para tu caso y usa un repositorio de prueba cuando ensayes operaciones de escritura. El PAT solo lo lee el proceso Node. Evita copiarlo a prompts, capturas, registros o al archivo de configuración de Codex. [Documentación de tokens y permisos](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).

### Conectar con Codex

En la raíz del proyecto, ejecuta lo siguiente desde macOS, Linux o WSL. El nombre `github-m5` identifica este servidor en Codex.

```bash
codex mcp add github-m5 -- "$(command -v node)" "--env-file-if-exists=$PWD/.env" "$PWD/dist/utils/server.js"
codex mcp list
```

Si prefieres la app, abre **Settings → MCP servers → Add server**, elige **STDIO** y añade el ejecutable Node y los dos argumentos del ejemplo. Usa rutas absolutas. Si el editor presenta un campo por argumento, introdúcelos por separado. Guarda, reinicia la sesión y comprueba que el servidor y sus cinco herramientas figuran en `/mcp`.

También puedes configurar Codex con este bloque TOML. Sustituye las rutas por las de tu equipo y escoge solo un método de registro.

```toml
[mcp_servers.github-m5]
command = "/ruta/absoluta/a/node"
args = ["--env-file-if-exists=/ruta/al/proyecto/.env", "/ruta/al/proyecto/dist/utils/server.js"]
default_tools_approval_mode = "writes"
```

[Guía de MCP en Codex](https://developers.openai.com/codex/mcp)

### Inspección directa

MCP Inspector permite ejecutar la herramienta de forma directa. En Terminal, con el proyecto compilado:

```bash
npx -y @modelcontextprotocol/inspector --cli node dist/utils/server.js --method tools/list
npx -y @modelcontextprotocol/inspector node --env-file-if-exists=.env dist/utils/server.js
```

Para el segundo comando, abre la URL local que imprime Inspector y usa **Connect → Tools**. Puedes listar las herramientas sin credenciales. Para invocar operaciones reales, configura el PAT.

## Herramientas y prompts

Los campos marcados con `?` son opcionales. Los nombres de repositorio aceptan de 3 a 100 letras, números o guiones, según la consigna. Las herramientas de escritura devuelven identificadores o enlaces para comprobar el cambio.

| Herramienta | Parámetros | Comportamiento y ejemplo de prompt |
| --- | --- | --- |
| `create_repository` | `name: string`, `description: string`, `private?: boolean` | Crea un repositorio personal con README inicial. Por defecto es privado. «Crea un repositorio privado llamado demo-m5-henry con descripción Ensayo de MCP para Henry». |
| `create_issue` | `owner: string`, `repo: string`, `title: string`, `body: string` | Abre un issue y devuelve su número y enlace. «Abre en MI_USUARIO/demo-m5-henry el issue Verificar la demo, con el cuerpo Comprobar el flujo desde Codex hasta GitHub». |
| `list_repositories` | Ninguno | Lista los repositorios propios visibles para el token. «Usa el servidor github-m5 para listar mis repositorios de GitHub». |
| `create_commit` | `owner: string`, `repo: string`, `path: string`, `content: string`, `message: string`, `branch?: string` | Agrega un archivo de texto o reemplaza su contenido completo. Usa UTF-8, hasta 1 MiB y la rama predeterminada al omitir `branch`. «Agrega docs/ensayo.md en MI_USUARIO/demo-m5-henry con el texto La demo está lista y el mensaje docs: documentar ensayo». |
| `list_issues` | `owner: string`, `repo: string` | Lista únicamente issues abiertos y excluye pull requests. «Lista los issues abiertos de MI_USUARIO/demo-m5-henry y muéstrame sus enlaces». |

Sustituye `MI_USUARIO` por tu usuario de GitHub. Para repetir la demo de creación usa un nombre de repositorio nuevo. Si un prompt es ambiguo, precisa el dueño, el repositorio, los datos y la operación. Antes de actualizar un archivo existente comprueba el contenido completo y la rama propuesta.

## Pruebas

```bash
npm run test
npm run build
git status --short
```

- `tools.test.ts` verifica contratos válidos, entradas inválidas y límites de los campos.
- `github.test.ts` sustituye Octokit con `vi.mock()` y verifica las operaciones, los argumentos enviados, la creación y la actualización de archivos, y los recursos ausentes.
- `errors.test.ts` prueba la traducción de fallos y usa temporizadores simulados para verificar el backoff y su límite.

Vitest no necesita token ni conexión a GitHub. Para un ensayo en vivo usa Codex o Inspector y verifica la respuesta también en GitHub.

## Solución de problemas

| Síntoma | Qué revisar |
| --- | --- |
| Codex no muestra el servidor | Ejecuta `npm run build`, verifica las rutas absolutas y reinicia la sesión. Usa Inspector para separar un fallo de arranque de uno en el host. |
| GitHub rechaza el token o deniega el acceso | Verifica que `.env` esté en la ruta indicada, que el token esté vigente y que la cuenta tenga acceso al repositorio. Reinicia el servidor tras cambiarlo. |
| Repositorio inaccesible o no encontrado | Confirma dueño y nombre. GitHub también puede devolver `404` para un repositorio privado al que el token no tiene acceso. |
| La rama o el archivo no se puede actualizar | Confirma la rama, el commit inicial, las reglas de protección y si hay cambios simultáneos. Si la ruta es un directorio, elige un archivo. |
| GitHub limitó las solicitudes | Espera el plazo indicado por GitHub. El servidor respeta `Retry-After` y `X-RateLimit-Reset` dentro de su presupuesto de espera. |
| Se perdió la conexión durante una escritura | Comprueba primero en GitHub si la operación llegó a aplicarse para evitar repetir un issue o un commit. |

## Licencia

MIT License

Copyright (c) 2026 Miguel Miranda

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
