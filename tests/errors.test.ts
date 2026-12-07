import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthenticationError, GitHubAPIError, NetworkError, normalizeError, runTool, ValidationError,
} from '../src/errors/index.js';
import { createRepositorySchema } from '../src/schemas/index.js';
import { withRetry } from '../src/utils/retry.js';

const context = { operation: 'list_issues', target: 'student/demo-m5' };
const failure = (status: number, headers: Record<string, string> = {}) =>
  Object.assign(new Error('Información privada de la API'), { status, response: { headers } });

afterEach(() => vi.useRealTimers());

describe('errores aptos para el usuario y el modelo', () => {
  it('explica dónde corregir un error de validación', () => {
    const result = createRepositorySchema.safeParse({ name: 'ab', description: 'Demo' });
    expect(result.success).toBe(false);
    if (result.success) return;
    const error = normalizeError(result.error, context);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toContain('al menos 3 caracteres');
  });

  it('distingue credenciales inválidas y falta de permisos', () => {
    const invalid = normalizeError(failure(401), context);
    const forbidden = normalizeError(failure(403), context);
    expect(invalid).toBeInstanceOf(AuthenticationError);
    expect(invalid.message).toContain('expirado');
    expect(forbidden.message).toContain('permisos');
  });

  it('muestra un 404 en idioma natural sin propagar el mensaje original', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await runTool(context, () => Promise.reject(failure(404)));
    expect(result).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('student/demo-m5') }],
    });
    expect(JSON.stringify(result)).not.toContain('Información privada');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('HTTP 404'));
    expect(stderr.mock.calls.flat().join(' ')).not.toContain('Información privada');
  });

  it('reconoce un 403 con señales de rate limit', () => {
    const error = normalizeError(failure(403, { 'x-ratelimit-remaining': '0' }), context);
    expect(error).toBeInstanceOf(GitHubAPIError);
    expect(error.message).toContain('limitó las solicitudes');
  });

  it('aconseja revisar una escritura si la red falló', () => {
    const error = normalizeError(new TypeError('fetch failed'), {
      operation: 'create_issue', write: true,
    });
    expect(error).toBeInstanceOf(NetworkError);
    expect(error.message).toContain('si el cambio se aplicó');
  });
});

describe('reintentos', () => {
  it('respeta Retry-After y luego ejecuta una lectura', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockRejectedValueOnce(failure(429, { 'retry-after': '2' })).mockResolvedValue('ok');
    const result = withRetry(request, 'read');
    await vi.advanceTimersByTimeAsync(1_999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('ok');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('aumenta la espera tras cada error transitorio y limita los intentos', async () => {
    vi.useFakeTimers();
    const upstream = failure(503);
    const request = vi.fn().mockRejectedValue(upstream);
    const result = expect(withRetry(request, 'read')).rejects.toBe(upstream);
    await vi.advanceTimersByTimeAsync(500);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('devuelve un rate limit largo sin bloquear una sesión interactiva', async () => {
    const upstream = failure(429, { 'retry-after': '60' });
    const request = vi.fn().mockRejectedValue(upstream);
    await expect(withRetry(request, 'read')).rejects.toBe(upstream);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('no repite una escritura de resultado incierto', async () => {
    const upstream = new TypeError('fetch failed');
    const request = vi.fn().mockRejectedValue(upstream);
    await expect(withRetry(request, 'write')).rejects.toBe(upstream);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
