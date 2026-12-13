import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import { postSchema, type Post } from '../schemas/post.js';

export type Loaded<T> = { dir: string; folder: string; value?: T; errors: string[] };

export const PATHS = {
  queue: 'queue',
  published: 'published',
} as const;

function subfolders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

function loadJson<S extends z.ZodType>(dir: string, folder: string, file: string, schema: S): Loaded<z.infer<S>> {
  const path = join(dir, file);
  if (!existsSync(path)) return { dir, folder, errors: [`missing ${file}`] };

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    return { dir, folder, errors: [`${file} is not valid JSON: ${(err as Error).message}`] };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      dir,
      folder,
      errors: parsed.error.issues.map((i) => `${file} ${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  return { dir, folder, value: parsed.data, errors: [] };
}

export function loadPosts(root: string, area: 'queue' | 'published'): Loaded<Post>[] {
  const base = join(root, PATHS[area]);
  return subfolders(base).map((folder) => loadJson(join(base, folder), folder, 'post.json', postSchema));
}
