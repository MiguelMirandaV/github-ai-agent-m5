import { headerOf, isNetworkFailure, isRateLimited, statusOf } from '../errors/index.js';

const MAX_ATTEMPTS = 3;
const MAX_WAIT_MS = 10_000;

function rateLimitDelay(error: unknown): number {
  const retryAfter = headerOf(error, 'retry-after');
  if (retryAfter !== undefined && retryAfter.trim()) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }

  if (headerOf(error, 'x-ratelimit-remaining') === '0') {
    const reset = Number(headerOf(error, 'x-ratelimit-reset'));
    if (Number.isFinite(reset)) return Math.max(0, reset * 1_000 - Date.now());
  }

  // GitHub indica esperar al menos un minuto si el límite no trae una espera.
  // Supera el presupuesto interactivo y se comunica al usuario inmediatamente.
  return 60_000;
}

export async function withRetry<T>(request: () => Promise<T>, kind: 'read' | 'write'): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS) throw error;

      const rateLimited = isRateLimited(error);
      const status = statusOf(error);
      const transientRead = kind === 'read' && (
        isNetworkFailure(error) || status === 502 || status === 503 || status === 504
      );
      // Una escritura solo se repite si GitHub confirmó que la rechazó por rate limit.
      if (!rateLimited && !transientRead) throw error;

      const backoff = 500 * 2 ** (attempt - 1);
      const delay = rateLimited ? Math.max(backoff, rateLimitDelay(error)) : backoff;
      if (delay > MAX_WAIT_MS) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
}
