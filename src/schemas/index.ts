import { z } from 'zod';

const text = (label: string, max: number) =>
  z.string({ error: `${label} debe ser texto.` })
    .trim()
    .min(1, `${label} es obligatorio.`)
    .max(max, `${label} admite hasta ${max} caracteres.`);

const repositoryName = text('El nombre del repositorio', 100)
  .min(3, 'El nombre del repositorio debe tener al menos 3 caracteres.')
  .regex(/^[A-Za-z0-9-]+$/, 'Usa solo letras, números y guiones en el nombre del repositorio.')
  .describe('Nombre del repositorio de 3 a 100 caracteres sin dueño ni URL.');

const owner = text('El dueño', 39)
  .regex(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/, 'Indica un usuario u organización de GitHub válido.')
  .describe('Usuario u organización de GitHub que posee el repositorio.');

const target = { owner, repo: repositoryName };

const filePath = text('La ruta', 1024)
  .refine((path) => path.split('/').every(
    (part) => part.length > 0 && part !== '.' && part !== '..' && part.toLowerCase() !== '.git',
  ) && !/[\\\x00-\x1f]/.test(path), 'Usa una ruta relativa dentro del repositorio, por ejemplo docs/notas.md.')
  .describe('Ruta relativa de un archivo dentro del repositorio, por ejemplo docs/notas.md.');

const branchName = text('La rama', 255)
  .refine((name) => name !== '@' && !name.startsWith('-') &&
    !name.includes('..') && !name.includes('@{') && !name.endsWith('.') &&
    !/[\s~^:?*\[\\\x00-\x1f\x7f]/.test(name) &&
    name.split('/').every((part) => part && !part.startsWith('.') && !part.endsWith('.lock')),
  'Indica el nombre de una rama válida, por ejemplo main.')
  .describe('Nombre de una rama existente. Si se omite, se usa la rama predeterminada.');

export const createRepositorySchema = z.strictObject({
  name: repositoryName,
  description: text('La descripción', 350).describe('Descripción breve del nuevo repositorio personal.'),
  private: z.boolean({ error: 'La visibilidad privada debe ser true o false.' })
    .optional()
    .describe('true crea un repositorio privado y false lo hace público. Por defecto es privado.'),
});

export const createIssueSchema = z.strictObject({
  ...target,
  title: text('El título', 256).describe('Título del nuevo issue.'),
  body: text('El cuerpo', 65536).describe('Descripción del issue, en texto o Markdown.'),
});

export const listRepositoriesSchema = z.strictObject({});

export const createCommitSchema = z.strictObject({
  ...target,
  path: filePath,
  content: z.string({ error: 'El contenido del archivo debe ser texto.' })
    .refine((content) => Buffer.byteLength(content, 'utf8') <= 1024 * 1024,
      'El contenido del archivo supera el límite de 1 MiB de esta herramienta.')
    .describe('Texto UTF-8 completo que quedará en el archivo, conservando espacios y saltos de línea.'),
  message: text('El mensaje de commit', 1000).describe('Mensaje del commit que describe el cambio.'),
  branch: branchName.optional(),
});

export const listIssuesSchema = z.strictObject(target);
