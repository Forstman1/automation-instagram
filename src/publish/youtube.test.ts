import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postSchema, type Post } from '../schemas/post.js';
import {
  publishToYouTube,
  selectForYouTube,
  videoDetails,
  YouTubeApiError,
  YouTubeClient,
  type YouTubeApi,
  type YouTubeState,
} from './youtube.js';

const now = new Date('2026-12-26T23:05:00Z');

function reel(extra: Record<string, unknown> = {}): Post {
  return postSchema.parse({
    id: '2026-12-26-reel',
    scheduledAt: '2026-12-26T23:00:00Z',
    approved: true,
    media: { type: 'reel', video: 'media/reel.mp4' },
    caption: 'Guess the price 👀\nSave this.',
    instagram: { publishedAt: '2026-12-26T23:00:30Z' },
    ...extra,
  });
}

function fakeApi(finish: () => Promise<string> = async () => 'vid1'): YouTubeApi {
  return { startUpload: async () => 'https://www.googleapis.com/session', finishUpload: finish };
}

function run(post: Post, api: YouTubeApi) {
  const states: YouTubeState[] = [];
  const result = publishToYouTube(post, {
    api,
    readMedia: () => new Uint8Array([1, 2, 3]),
    saveState: (s) => states.push(s),
    now: () => now,
  });
  return { states, result };
}

test('picks only fresh, approved, not yet uploaded Reels', () => {
  const posts = [
    reel(),
    reel({ approved: false }),
    reel({ youtube: { videoId: 'x' } }),
    reel({ instagram: { publishedAt: '2026-12-25T01:00:00Z' } }),
    reel({ instagram: undefined }),
    reel({ media: { type: 'story', file: 'media/story.mp4' } }),
    reel({ media: { type: 'image', file: 'media/01.jpg' } }),
  ];
  assert.deepEqual(selectForYouTube(posts, now), [posts[0]]);
});

test('title is the first caption line, within YouTube limits', () => {
  assert.deepEqual(videoDetails(reel()), { title: 'Guess the price 👀', description: 'Guess the price 👀\nSave this.' });
  const long = videoDetails(reel({ caption: `<${'👀'.repeat(150)}` }));
  assert.equal(Array.from(long.title).length, 100);
  assert.ok(long.title.startsWith('‹') && long.title.endsWith('👀…'));
});

test('records the attempt before sending the file, then the video id', async () => {
  const { states, result } = run(reel(), fakeApi());
  assert.equal(await result, 'vid1');
  assert.deepEqual(states, [{ publishingAt: now.toISOString() }, { videoId: 'vid1', publishedAt: now.toISOString() }]);
});

test('a refusal clears the attempt, a lost answer keeps it', async () => {
  for (const [status, saved] of [[403, 2], [500, 1], [0, 1]] as const) {
    const { states, result } = run(reel(), fakeApi(async () => Promise.reject(new YouTubeApiError('nope', status))));
    await assert.rejects(result, /nope/);
    assert.equal(states.length, saved, `status ${status}`);
  }
});

test('does not retry an unfinished attempt', async () => {
  const { states, result } = run(reel({ youtube: { publishingAt: now.toISOString() } }), fakeApi());
  await assert.rejects(result, /may have gone through/);
  assert.equal(states.length, 0);
});

test('signs in, opens a session and uploads a public video', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('oauth2')) return Response.json({ access_token: 'at' });
    if (init.method === 'POST') return new Response(null, { headers: { location: 'https://www.googleapis.com/upload/s1' } });
    return Response.json({ id: 'vid1' });
  }) as typeof fetch;
  const client = new YouTubeClient({ clientId: 'i', clientSecret: 'sec', refreshToken: 'ref', fetch: fetcher });
  const session = await client.startUpload({ title: 't', description: 'd' }, 3);
  assert.equal(await client.finishUpload(session, new Uint8Array([1, 2, 3])), 'vid1');
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[1]!.init.body as string).status, { privacyStatus: 'public', selfDeclaredMadeForKids: false });
});

test('errors never carry the secrets', async () => {
  const fetcher = (async () => Response.json({ error: 'invalid_grant', error_description: 'bad ref sec' }, { status: 400 })) as typeof fetch;
  const client = new YouTubeClient({ clientId: 'i', clientSecret: 'sec', refreshToken: 'ref', fetch: fetcher });
  await assert.rejects(client.startUpload({ title: 't', description: 'd' }, 1), {
    message: 'sign in: invalid_grant: bad [redacted] [redacted]',
  });
});
