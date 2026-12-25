import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPosts } from '../lib/library.js';
import { FacebookClient, publishToFacebook, selectForFacebook } from '../publish/facebook.js';
import { UNIFIED_API_VERSION } from '../publish/instagram.js';

const { values } = parseArgs({
  options: { root: { type: 'string', default: '.' }, live: { type: 'boolean', default: false } },
});
const root = resolve(values.root);

if (existsSync('.env')) process.loadEnvFile('.env');
const env = (name: string) => process.env[name]?.trim() || undefined;

const posts = loadPosts(root, 'published').flatMap((p) => (p.value ? [{ ...p, value: p.value }] : []));
const due = selectForFacebook(
  posts.map((p) => p.value),
  new Date(),
);
console.log(`${values.live ? 'LIVE' : 'DRY RUN'} · Facebook · ${due.length} to cross-post`);

if (!values.live) {
  for (const post of due) console.log(`→ would post ${post.id} (${post.media.type})`);
} else if (due.length) {
  const missing = ['FACEBOOK_PAGE_ID', 'FACEBOOK_ACCESS_TOKEN', 'MEDIA_BASE_URL'].filter((n) => !env(n));
  if (missing.length) {
    console.error(`✗ missing ${missing.join(', ')} in .env / secrets`);
    process.exit(1);
  }
  const api = new FacebookClient({
    pageId: env('FACEBOOK_PAGE_ID')!,
    accessToken: env('FACEBOOK_ACCESS_TOKEN')!,
    apiVersion: env('FACEBOOK_API_VERSION') ?? UNIFIED_API_VERSION,
  });
  const mediaBase = env('MEDIA_BASE_URL')!.replace(/\/+$/, '');
  let failures = 0;
  for (const post of due) {
    const entry = posts.find((p) => p.value.id === post.id)!;
    const postPath = join(entry.dir, 'post.json');
    const rel = relative(root, entry.dir).split('\\').join('/');
    try {
      const id = await publishToFacebook(post, {
        api,
        mediaUrl: (file) => `${mediaBase}/${encodeURI(`${rel}/${file}`)}`,
        saveState: (state) => {
          const raw = JSON.parse(readFileSync(postPath, 'utf8')) as Record<string, unknown>;
          raw.facebook = state;
          writeFileSync(postPath, `${JSON.stringify(raw, null, 2)}\n`);
        },
        now: () => new Date(),
      });
      console.log(`  ✓ ${post.id} → ${id}`);
    } catch (err) {
      failures++;
      console.log(`  ✗ ${post.id}: ${(err as Error).message}`);
    }
  }
  if (failures) process.exit(1);
}
