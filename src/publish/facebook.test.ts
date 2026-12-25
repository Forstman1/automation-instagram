import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { postSchema, type Post } from '../schemas/post.js';
import { FacebookApiError, FacebookClient, publishToFacebook, selectForFacebook, type FacebookState } from './facebook.js';

const now = new Date('2027-01-01T12:00:00Z');
const make = (over: Record<string, unknown> = {}): Post =>
  postSchema.parse({
    id: '2027-01-01-test',
    scheduledAt: '2027-01-01T09:00:00Z',
    approved: true,
    media: { type: 'carousel', files: ['media/01.jpg', 'media/02.jpg'] },
    caption: 'Hello',
    instagram: { mediaId: '1', publishedAt: '2027-01-01T09:00:00Z' },
    ...over,
  });

function run(post: Post, fetch: typeof globalThis.fetch) {
  const states: FacebookState[] = [];
  const result = publishToFacebook(post, {
    api: new FacebookClient({ pageId: '7', accessToken: 'secret', apiVersion: 'v27.0', fetch }),
    mediaUrl: (f) => `https://m.test/${f}`,
    saveState: (s) => states.push(s),
    now: () => now,
  });
  return { states, result };
}

const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const fake = (final: () => Promise<Response>): typeof fetch =>
  ((url: string) => {
    if (url.endsWith('fields=access_token')) return reply({ access_token: 'page' });
    if (url.endsWith('/photos')) return reply({ id: 'p' });
    return final();
  }) as typeof fetch;

describe('Facebook cross-post', () => {
  it('picks only fresh, unposted Instagram posts', () => {
    assert.equal(selectForFacebook([make()], now).length, 1);
    assert.equal(selectForFacebook([make({ instagram: { publishedAt: '2026-12-30T09:00:00Z' } })], now).length, 0);
    assert.equal(selectForFacebook([make({ instagram: undefined })], now).length, 0);
    assert.equal(selectForFacebook([make({ facebook: { postId: 'x' } })], now).length, 0);
    assert.equal(selectForFacebook([make({ media: { type: 'story', file: 'media/01.jpg' } })], now).length, 1);
  });

  it('records the post ID', async () => {
    const { states, result } = run(make(), fake(() => reply({ id: '7_9' })));
    assert.equal(await result, '7_9');
    assert.equal(states.at(-1)?.postId, '7_9');
  });

  it('posts photo and video stories through their own endpoints', async () => {
    for (const [file, edge] of [['media/01.jpg', '/photo_stories'], ['media/01.mp4', '/video_stories']] as const) {
      const seen: string[] = [];
      const fetch = ((url: string, init: RequestInit) => {
        seen.push(url);
        if (url.endsWith('fields=access_token')) return reply({ access_token: 'page' });
        if (url.endsWith('/photos')) return reply({ id: 'p' });
        if (String(init.body).includes('upload_phase=start')) return reply({ video_id: 'v', upload_url: 'https://rupload.facebook.com/v' });
        return reply({ success: true, post_id: 's1' });
      }) as typeof globalThis.fetch;
      assert.equal(await run(make({ media: { type: 'story', file }, caption: '' }), fetch).result, 's1');
      assert.ok(seen.at(-1)?.endsWith(edge));
    }
  });

  it('allows a retry after a clear refusal, without leaking tokens', async () => {
    const { states, result } = run(make(), fake(() => reply({ error: { message: 'no page secret' } }, 400)));
    await assert.rejects(result, (e: Error) => !/secret|page secret/.test(e.message));
    assert.deepEqual(states.at(-1), {});
  });

  it('never repeats when the outcome is unknown', async () => {
    const { states, result } = run(make(), fake(() => Promise.reject(new TypeError('reset'))));
    await assert.rejects(result, FacebookApiError);
    assert.ok(states.at(-1)?.publishingAt);
    const again = run(make({ facebook: states.at(-1) }), fake(() => reply({ id: 'dup' })));
    await assert.rejects(again.result, /earlier attempt/);
  });
});
