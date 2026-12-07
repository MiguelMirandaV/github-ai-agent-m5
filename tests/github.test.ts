import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCommit, createIssue, createRepository, listIssues, listRepositories,
} from '../src/github/operations.js';

const mocks = vi.hoisted(() => ({
  paginate: vi.fn(),
  repos: {
    createForAuthenticatedUser: vi.fn(),
    listForAuthenticatedUser: vi.fn(),
    get: vi.fn(),
    getBranch: vi.fn(),
    getContent: vi.fn(),
    createOrUpdateFileContents: vi.fn(),
  },
  issues: { create: vi.fn(), listForRepo: vi.fn() },
  Octokit: vi.fn(),
}));

vi.mock('@octokit/rest', () => ({
  Octokit: class {
    rest = { repos: mocks.repos, issues: mocks.issues };
    paginate = mocks.paginate;
    constructor(options: unknown) { mocks.Octokit(options); }
  },
}));

const target = { owner: 'student', repo: 'demo-m5' };
const commit = { ...target, path: 'notes.txt', content: 'Módulo 5\n', message: 'docs: add notes' };
const statusError = (status: number) => Object.assign(new Error('Respuesta interna de GitHub'), { status });

beforeEach(() => {
  vi.stubEnv('GITHUB_TOKEN', 'test-token-local');
  vi.resetAllMocks();
  mocks.repos.get.mockResolvedValue({ data: { default_branch: 'main' } });
  mocks.repos.getBranch.mockResolvedValue({ data: { name: 'main' } });
  mocks.repos.createOrUpdateFileContents.mockResolvedValue({
    data: { commit: { sha: 'commit-sha', html_url: 'https://github.com/student/demo-m5/commit/commit-sha' } },
  });
});

describe('operaciones de GitHub con Octokit simulado', () => {
  it('crea un repositorio privado con un commit inicial', async () => {
    mocks.repos.createForAuthenticatedUser.mockResolvedValue({
      data: { full_name: 'student/demo-m5', private: true, default_branch: 'main' },
    });
    expect(await createRepository({ name: 'demo-m5', description: 'Demo' })).toMatchObject({
      repository: 'student/demo-m5', private: true, branch: 'main',
    });
    expect(mocks.repos.createForAuthenticatedUser).toHaveBeenCalledWith({
      name: 'demo-m5', description: 'Demo', private: true, auto_init: true,
    });
  });

  it('abre un issue y devuelve su número y URL', async () => {
    const input = { ...target, title: 'Probar flujo', body: 'Verificar el resultado' };
    const url = 'https://github.com/student/demo-m5/issues/3';
    mocks.issues.create.mockResolvedValue({ data: { ...input, number: 3, html_url: url, state: 'open' } });
    expect(await createIssue(input)).toEqual({ number: 3, title: input.title, url, state: 'open' });
    expect(mocks.issues.create).toHaveBeenCalledWith(input);
  });

  it('pide todos los repositorios propios mediante la paginación de Octokit', async () => {
    mocks.paginate.mockResolvedValue([
      { full_name: 'student/demo-m5', private: true, html_url: 'https://github.com/student/demo-m5' },
    ]);
    expect(await listRepositories()).toMatchObject({
      count: 1, repositories: [{ name: 'student/demo-m5', private: true }],
    });
    expect(mocks.paginate).toHaveBeenCalledWith(mocks.repos.listForAuthenticatedUser, {
      affiliation: 'owner', per_page: 100,
    });
  });

  it('lista solo issues abiertos y excluye pull requests', async () => {
    mocks.paginate.mockResolvedValue([
      { number: 3, title: 'Issue', html_url: 'https://github.com/student/demo-m5/issues/3' },
      { number: 4, title: 'Un PR', pull_request: { url: '/pulls/4' } },
    ]);
    expect(await listIssues(target)).toMatchObject({ count: 1, issues: [{ number: 3 }] });
    expect(mocks.paginate).toHaveBeenCalledWith(mocks.issues.listForRepo, {
      ...target, state: 'open', per_page: 100,
    });
  });

  it('crea un archivo nuevo en la rama predeterminada y codifica UTF-8', async () => {
    mocks.repos.getContent.mockRejectedValueOnce(statusError(404));
    expect(await createCommit(commit)).toMatchObject({ branch: 'main', updated: false });
    expect(mocks.repos.getContent).toHaveBeenCalledWith({ ...target, path: commit.path, ref: 'main' });
    const request = mocks.repos.createOrUpdateFileContents.mock.calls[0]?.[0];
    expect(Buffer.from(request.content, 'base64').toString('utf8')).toBe(commit.content);
    expect(request).not.toHaveProperty('sha');
  });

  it('actualiza un archivo con su SHA en la rama indicada', async () => {
    mocks.repos.getContent.mockResolvedValueOnce({ data: { type: 'file', sha: 'file-sha' } });
    expect(await createCommit({ ...commit, branch: 'develop' })).toMatchObject({ branch: 'develop', updated: true });
    expect(mocks.repos.createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({ branch: 'develop', sha: 'file-sha', path: commit.path }),
    );
  });

  it('evita escribir cuando la ruta corresponde a un directorio', async () => {
    mocks.repos.getContent.mockResolvedValueOnce({ data: [] });
    await expect(createCommit(commit)).rejects.toThrow('archivo de texto');
    expect(mocks.repos.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('distingue un repositorio ausente de un archivo ausente', async () => {
    mocks.repos.get.mockRejectedValueOnce(statusError(404));
    await expect(createCommit(commit)).rejects.toHaveProperty('status', 404);
    expect(mocks.repos.getContent).not.toHaveBeenCalled();
    expect(mocks.repos.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('explica cómo resolver una rama inexistente o un repositorio vacío', async () => {
    mocks.repos.getBranch.mockRejectedValueOnce(statusError(404));
    await expect(createCommit(commit)).rejects.toThrow('commit inicial');
    expect(mocks.repos.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('propaga el rechazo de credenciales para que se pueda clasificar', async () => {
    mocks.paginate.mockRejectedValueOnce(statusError(401));
    await expect(listRepositories()).rejects.toHaveProperty('status', 401);
    expect(mocks.paginate).toHaveBeenCalledTimes(1);
  });
});
