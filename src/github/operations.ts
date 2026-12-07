import { GitHubAPIError, statusOf, ValidationError } from '../errors/index.js';
import { withRetry } from '../utils/retry.js';
import type {
  CreateCommitInput, CreateIssueInput, CreateRepositoryInput, RepositoryRef,
} from '../utils/types.js';
import { getGitHubClient } from './client.js';

export async function createRepository(input: CreateRepositoryInput) {
  const { repos } = getGitHubClient().rest;
  const { data } = await withRetry(() => repos.createForAuthenticatedUser({
    name: input.name,
    description: input.description,
    private: input.private ?? true,
    auto_init: true,
  }), 'write');
  return { repository: data.full_name, url: data.html_url, private: data.private, branch: data.default_branch };
}

export async function createIssue(input: CreateIssueInput) {
  const { issues } = getGitHubClient().rest;
  const { data } = await withRetry(() => issues.create(input), 'write');
  return { number: data.number, title: data.title, url: data.html_url, state: data.state };
}

export async function listRepositories() {
  const github = getGitHubClient();
  const repositories = await withRetry(() => github.paginate(github.rest.repos.listForAuthenticatedUser, {
    affiliation: 'owner',
    per_page: 100,
  }), 'read');
  return {
    count: repositories.length,
    repositories: repositories.map((repo) => ({
      name: repo.full_name, private: repo.private, url: repo.html_url,
    })),
  };
}

export async function listIssues(input: RepositoryRef) {
  const github = getGitHubClient();
  const results = await withRetry(() => github.paginate(github.rest.issues.listForRepo, {
    ...input,
    state: 'open',
    per_page: 100,
  }), 'read');
  // El endpoint de issues de GitHub también incluye pull requests.
  const issues = results.filter((issue) => !issue.pull_request).map((issue) => ({
    number: issue.number, title: issue.title, url: issue.html_url,
  }));
  return { count: issues.length, issues };
}

export async function createCommit(input: CreateCommitInput) {
  const { owner, repo, path, message, content } = input;
  const { repos } = getGitHubClient().rest;
  const target = { owner, repo };
  const { data: repository } = await withRetry(() => repos.get(target), 'read');
  const branch = input.branch ?? repository.default_branch;
  try {
    await withRetry(() => repos.getBranch({ ...target, branch }), 'read');
  } catch (error) {
    const status = statusOf(error);
    if (status === 404 || status === 409) {
      throw new GitHubAPIError(`No se pudo abrir la rama «${branch}». Verifica que exista y que el repositorio tenga un commit inicial.`, status);
    }
    throw error;
  }

  let sha: string | undefined;
  try {
    const { data } = await withRetry(() => repos.getContent({ ...target, path, ref: branch }), 'read');
    if (Array.isArray(data) || data.type !== 'file') {
      throw new ValidationError('La ruta debe apuntar a un archivo de texto.');
    }
    sha = data.sha;
  } catch (error) {
    // Solo interpretamos el 404 como archivo nuevo después de comprobar la rama.
    if (statusOf(error) !== 404) throw error;
  }

  const { data } = await withRetry(() => repos.createOrUpdateFileContents({
    ...target,
    path,
    branch,
    message,
    content: Buffer.from(content, 'utf8').toString('base64'),
    ...(sha ? { sha } : {}),
  }), 'write');
  return { branch, path, sha: data.commit.sha, url: data.commit.html_url, updated: Boolean(sha) };
}
