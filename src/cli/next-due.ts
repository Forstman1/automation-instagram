// Prints how many seconds the publish workflow should still wait for the next post, or 0 to stop waiting.
// Posts already overdue stop the wait, so the publish step runs right away. With --future only posts that
// fell due in the last 10 minutes do: one that came due during this wait still goes out on time, while one
// that keeps failing can't stop later legs of a run from waiting for the next post.
import { loadPosts } from '../lib/library.js';
import { secondsUntilNextDue, selectDue } from '../publish/publish-post.js';

const posts = loadPosts('.', 'queue').flatMap((p) => (p.value ? [p.value] : []));
const now = new Date();
const window = Number(process.argv[2]);
if (!Number.isFinite(window) || window < 0) throw new Error('usage: next-due <window-seconds> [--future]');
const futureOnly = process.argv.includes('--future');

// The wait loop checks at least every 5 minutes, so 10 minutes cannot miss a post coming due
const overdue = futureOnly ? posts.filter((p) => now.getTime() - Date.parse(p.scheduledAt) <= 10 * 60_000) : posts;
console.log(selectDue(overdue, now, 1, new Set(loadPosts('.', 'published').map((p) => p.folder))).length ? 0 : (secondsUntilNextDue(posts, now, window) ?? 0));
