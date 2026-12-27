import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPosts } from '../lib/library.js';
import { publishToYouTube, selectForYouTube, videoDetails, YouTubeClient } from '../publish/youtube.js';

const { values } = parseArgs({
  options: { root: { type: 'string', default: '.' }, live: { type: 'boolean', default: false }, post: { type: 'string' } },
});
const root = resolve(values.root);

if (existsSync('.env')) process.loadEnvFile('.env');
const env = (name: string) => process.env[name]?.trim() || undefined;

const posts = loadPosts(root, 'published').flatMap((p) => (p.value ? [{ ...p, value: p.value }] : []));
// --post sends one published Reel by hand, however old and even if it was uploaded before
const due = values.post
  ? posts.map((p) => p.value).filter((p) => p.id === values.post && p.approved && p.media.type === 'reel')
  : selectForYouTube(
      posts.map((p) => p.value),
      new Date(),
    );
if (values.post && !due.length) {
  console.error(`✗ no approved, published Reel called ${values.post}`);
  process.exit(1);
}
console.log(`${values.live ? 'LIVE' : 'DRY RUN'} · YouTube · ${due.length} to upload`);

if (!values.live) {
  for (const post of due) console.log(`→ would upload ${post.id}: "${videoDetails(post).title}"`);
} else if (due.length) {
  const missing = ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'].filter((n) => !env(n));
  if (missing.length) {
    console.error(`✗ missing ${missing.join(', ')} in .env / secrets`);
    process.exit(1);
  }
  const api = new YouTubeClient({
    clientId: env('YOUTUBE_CLIENT_ID')!,
    clientSecret: env('YOUTUBE_CLIENT_SECRET')!,
    refreshToken: env('YOUTUBE_REFRESH_TOKEN')!,
  });
  let failures = 0;
  for (const post of due) {
    const entry = posts.find((p) => p.value.id === post.id)!;
    const postPath = join(entry.dir, 'post.json');
    try {
      const id = await publishToYouTube(post, {
        api,
        readMedia: (file) => new Uint8Array(readFileSync(join(entry.dir, file))),
        saveState: (state) => {
          const raw = JSON.parse(readFileSync(postPath, 'utf8')) as Record<string, unknown>;
          raw.youtube = state;
          writeFileSync(postPath, `${JSON.stringify(raw, null, 2)}\n`);
        },
        now: () => new Date(),
      });
      console.log(`  ✓ ${post.id} → https://youtube.com/shorts/${id}`);
    } catch (err) {
      failures++;
      console.log(`  ✗ ${post.id}: ${(err as Error).message}`);
    }
  }
  if (failures) process.exit(1);
}
