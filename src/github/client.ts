import { Octokit } from '@octokit/rest';
import { AuthenticationError } from '../errors/index.js';

let client: Octokit | undefined;

export function getGitHubClient(): Octokit {
  if (client) return client;
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) throw new AuthenticationError('Configura GITHUB_TOKEN en .env y reinicia el servidor MCP.');

  client = new Octokit({ auth: token, userAgent: 'github-ai-agent-m5/1.0.0' });
  return client;
}
