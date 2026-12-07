import { describe, expect, it } from 'vitest';
import {
  createCommitSchema, createIssueSchema, createRepositorySchema,
  listIssuesSchema, listRepositoriesSchema,
} from '../src/schemas/index.js';

const target = { owner: 'student', repo: 'demo-m5' };
const commit = { ...target, path: 'docs/notas.md', content: '  Módulo 5\n', message: 'docs: add notes' };

describe('contratos de entrada de las herramientas', () => {
  it('valida un repositorio con nombre, descripción y visibilidad', () => {
    const input = { name: 'demo-m5', description: 'Proyecto de prueba', private: false };
    expect(createRepositorySchema.parse(input)).toEqual(input);
  });

  it.each(['ab', 'a'.repeat(101), 'repo con espacios', 'demo_repo'])(
    'rechaza el nombre de repositorio %s con un mensaje útil',
    (name) => {
      const result = createRepositorySchema.safeParse({ name, description: 'Demo' });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.path).toEqual(['name']);
    },
  );

  it('acepta un issue con título y cuerpo, y rechaza un título vacío', () => {
    const issue = { ...target, title: 'Revisar demo', body: 'Confirmar la llamada MCP.' };
    expect(createIssueSchema.parse(issue)).toEqual(issue);
    const result = createIssueSchema.safeParse({ ...issue, title: ' ' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain('título');
  });

  it('lista los repositorios del token sin aceptar campos inesperados', () => {
    expect(listRepositoriesSchema.parse({})).toEqual({});
    expect(listRepositoriesSchema.safeParse({ token: 'no-es-un-parametro' }).success).toBe(false);
  });

  it('exige dueño y repositorio al listar issues', () => {
    expect(listIssuesSchema.parse(target)).toEqual(target);
    expect(listIssuesSchema.safeParse({ repo: target.repo }).success).toBe(false);
  });

  it('preserva el texto exacto del commit, incluido el archivo vacío', () => {
    expect(createCommitSchema.parse(commit).content).toBe(commit.content);
    expect(createCommitSchema.parse({ ...commit, content: '' }).content).toBe('');
  });

  it.each(['../notas.md', '/docs/notas.md', '.git/config', 'docs//notas.md'])(
    'rechaza la ruta inválida %s',
    (path) => expect(createCommitSchema.safeParse({ ...commit, path }).success).toBe(false),
  );

  it('rechaza una referencia de rama inválida', () => {
    expect(createCommitSchema.safeParse({ ...commit, branch: 'refs..main' }).success).toBe(false);
    expect(createCommitSchema.safeParse({ ...commit, branch: 'demo/segunda' }).success).toBe(true);
  });

  it('mide el límite del archivo en bytes de UTF-8', () => {
    const content = 'ñ'.repeat(524_289);
    expect(createCommitSchema.safeParse({ ...commit, content }).success).toBe(false);
  });
});
