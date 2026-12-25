import { statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { loadPosts } from '../lib/library.js';
import { INSTAGRAM_LIMITS } from '../schemas/instagram-limits.js';
import { mediaFiles } from '../schemas/post.js';

const { values } = parseArgs({ options: { root: { type: 'string', default: '.' } } });
const posts = loadPosts(values.root, 'queue');
const published = loadPosts(values.root, 'published');
const errors = published.flatMap(({ folder, errors }) =>
  errors.map((error) => `published/${folder}: ${error}`),
);
const slots = new Map<number, string>();
const now = Date.now();

for (const { dir, folder, value: post, errors: loadErrors } of posts) {
  errors.push(...loadErrors.map((error) => `${folder}: ${error}`));
  if (!post) continue;

  if (post.id !== folder) errors.push(`${folder}: post ID "${post.id}" must match its folder name`);

  for (const file of mediaFiles(post)) {
    const path = resolve(dir, file);
    const fromPost = relative(resolve(dir), path);
    if (isAbsolute(file) || !fromPost || fromPost === '..' || fromPost.startsWith(`..${sep}`)) {
      errors.push(`${folder}: media path must point to a file within the post folder: ${file}`);
      continue;
    }

    const isVideo = post.media.type === 'reel' && file === post.media.video;
    const extensions: readonly string[] = isVideo
      ? INSTAGRAM_LIMITS.videoExtensions
      : post.media.type === 'story'
        ? [...INSTAGRAM_LIMITS.publishImageExtensions, ...INSTAGRAM_LIMITS.videoExtensions]
        : INSTAGRAM_LIMITS.publishImageExtensions;
    if (!extensions.includes(extname(file).toLowerCase())) {
      errors.push(`${folder}: ${file} must be one of ${extensions.join(', ')}`);
    }
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) {
      errors.push(`${folder}: media file not found: ${file}`);
    }
  }

  const scheduledAt = Date.parse(post.scheduledAt);
  const clash = slots.get(scheduledAt);
  // A teaser may share its post's time: the post goes out first
  if (post.media.type === 'story') {
    // stories don't take a feed slot
  } else if (clash) errors.push(`${folder}: same scheduledAt as ${clash}`);
  else slots.set(scheduledAt, folder);

  if (!post.approved) {
    console.log(`  note   ${folder}: awaiting approval`);
  } else if (scheduledAt < now) {
    console.log(`  note   ${folder}: due for publishing`);
  }
}

for (const error of errors) console.error(`  ✗ ${error}`);
if (errors.length) {
  console.error(`✗ Validation failed with ${errors.length} error(s)`);
  process.exitCode = 1;
} else {
  console.log(`✓ Validated ${posts.length} queued and ${published.length} published post(s)`);
}
