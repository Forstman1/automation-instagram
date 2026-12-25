// Prints how many seconds the publish workflow should still wait for the next post, or 0 to stop waiting.
// Posts already overdue stop the wait, so the publish step runs right away. With --future they don't, so a post
// that keeps failing can't stop later legs of a run from waiting for the next one.
import { loadPosts } from '../lib/library.js';
import { secondsUntilNextDue, selectDue } from '../publish/publish-post.js';

const posts = loadPosts('.', 'queue').flatMap((p) => (p.value ? [p.value] : []));
const now = new Date();
const window = Number(process.argv[2]);
if (!Number.isFinite(window) || window < 0) throw new Error('usage: next-due <window-seconds> [--future]');
const futureOnly = process.argv.includes('--future');

console.log(!futureOnly && selectDue(posts, now, 1, new Set(loadPosts('.', 'published').map((p) => p.folder))).length ? 0 : (secondsUntilNextDue(posts, now, window) ?? 0));
