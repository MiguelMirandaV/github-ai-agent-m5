import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';
import { logFailure } from '../utils/logging.js';
import type { OperationContext } from '../utils/types.js';

export class ValidationError extends Error {
  override name = 'ValidationError';
}

export class AuthenticationError extends Error {
  override name = 'AuthenticationError';
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class GitHubAPIError extends Error {
  override name = 'GitHubAPIError';
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class NetworkError extends Error {
  override name = 'NetworkError';
}

type Failure = ValidationError | AuthenticationError | GitHubAPIError | NetworkError;

export function statusOf(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
    return error.status;
  }
  return undefined;
}

export function headerOf(error: unknown, name: string): string | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined;
  const response = error.response;
  if (typeof response !== 'object' || response === null || !('headers' in response)) return undefined;
  const headers = response.headers;
  if (typeof headers !== 'object' || headers === null) return undefined;
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return typeof entry?.[1] === 'string' ? entry[1] : undefined;
}

export function isRateLimited(error: unknown): boolean {
  const status = statusOf(error);
  return status === 429 || (status === 403 && (
    headerOf(error, 'x-ratelimit-remaining') === '0' ||
    headerOf(error, 'retry-after') !== undefined ||
    (error instanceof Error && /rate limit|abuse detection/i.test(error.message))
  ));
}

export function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return true;
  if (/fetch failed|network error|failed to fetch/i.test(error.message)) return true;
  const cause = error.cause ?? error;
  return typeof cause === 'object' && cause !== null && 'code' in cause &&
    /^(EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|UND_ERR_\w+)$/.test(String(cause.code));
}

export function normalizeError(error: unknown, context: OperationContext): Failure {
  if (error instanceof ValidationError || error instanceof AuthenticationError ||
    error instanceof GitHubAPIError || error instanceof NetworkError) return error;

  if (error instanceof ZodError) {
    const problems = error.issues.map((issue) => [issue.path.join('.'), issue.message].filter(Boolean).join(': '));
    return new ValidationError(problems.join(' '));
  }

  const status = statusOf(error);
  const target = context.target ? ` «${context.target}»` : '';
  if (isRateLimited(error)) {
    return new GitHubAPIError('GitHub limitó las solicitudes. Espera antes de intentarlo de nuevo.', status);
  }
  if (status === 401) {
    return new AuthenticationError('GitHub rechazó el token. Comprueba que sea válido y que no haya expirado.', status);
  }
  if (status === 403) {
    return new AuthenticationError('GitHub denegó el acceso. Revisa los permisos del token y del repositorio.', status);
  }
  if (status === 404) {
    return new GitHubAPIError(`No se encontró el repositorio${target} o la cuenta no tiene acceso. Verifica el nombre y el acceso.`, status);
  }
  if (status === 409) {
    return new GitHubAPIError('GitHub detectó un conflicto. Revisa el estado de la rama y del archivo antes de volver a intentar.', status);
  }
  if (status === 410) {
    return new GitHubAPIError(`Los issues están desactivados en el repositorio${target}. Habilítalos en GitHub para continuar.`, status);
  }
  if (status === 422) {
    const message = context.operation === 'create_repository'
      ? 'GitHub no pudo crear el repositorio. Comprueba si ya existe un repositorio con ese nombre.'
      : 'GitHub rechazó los datos. Revisa los campos y el estado del repositorio.';
    return new GitHubAPIError(message, status);
  }
  if (isNetworkFailure(error)) {
    return new NetworkError(context.write
      ? 'Se perdió la conexión. Comprueba en GitHub si el cambio se aplicó antes de reintentar.'
      : 'No se pudo conectar con GitHub. Verifica tu conexión e inténtalo de nuevo.');
  }
  return new GitHubAPIError(context.write
    ? 'No se pudo confirmar el cambio. Comprueba su estado en GitHub antes de reintentar.'
    : 'GitHub no pudo completar la consulta. Inténtalo de nuevo en unos minutos.', status);
}

export async function runTool<T>(context: OperationContext, action: () => Promise<T>): Promise<CallToolResult> {
  try {
    const result = await action();
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    const failure = normalizeError(error, context);
    logFailure(context.operation, failure.name, statusOf(failure));
    return { isError: true, content: [{ type: 'text', text: failure.message }] };
  }
}
