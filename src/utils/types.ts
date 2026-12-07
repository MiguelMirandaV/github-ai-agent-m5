import type { z } from 'zod';
import type {
  createCommitSchema, createIssueSchema, createRepositorySchema, listIssuesSchema,
} from '../schemas/index.js';

export type CreateRepositoryInput = z.infer<typeof createRepositorySchema>;
export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type CreateCommitInput = z.infer<typeof createCommitSchema>;
export type RepositoryRef = z.infer<typeof listIssuesSchema>;

export type OperationContext = {
  operation: string;
  target?: string;
  write?: boolean;
};
