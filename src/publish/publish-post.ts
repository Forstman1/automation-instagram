import { fullCaption, type Post } from '../schemas/post.js';
import { InstagramApiError, type ContainerStatus, type InstagramApi } from './instagram.js';

export type InstagramState = NonNullable<Post['instagram']>;

export type PublishDeps = {
  api: InstagramApi;
  /** Public URL for a file path inside the post folder, e.g. "media/01.jpg" */
  mediaUrl: (file: string) => string;
  /** Persists publish progress into post.json so a crashed run can resume */
  saveState: (state: InstagramState) => void;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  // Meta suggests checking status about once a minute for up to 5 minutes; images are usually ready
  // on the first check, so we poll faster and keep the 5-minute ceiling
  poll?: { intervalMs: number; timeoutMs: number };
};

export type PublishResult = { mediaId?: string; permalink?: string; resumed: boolean };

/** A story this late is skipped: "new post" and "N days to go" would be wrong by then */
const STORY_LIFETIME_MS = 12 * 60 * 60_000;

const isStory = (p: Post) => p.media.type === 'story';

/**
 * Approved posts whose time has come, oldest first: at most `max` feed posts, then at most one story.
 * A story with `after` waits until that post is published or is going out in this same run.
 */
export function selectDue(posts: Post[], now: Date, max: number, published: ReadonlySet<string> = new Set()): Post[] {
  const due = posts
    .filter((p) => p.approved && Date.parse(p.scheduledAt) <= now.getTime())
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || a.id.localeCompare(b.id));
  const feed = due.filter((p) => !isStory(p)).slice(0, max);
  const going = new Set([...published, ...feed.map((p) => p.id)]);
  const story = due.find(
    (p) =>
      p.media.type === 'story' &&
      now.getTime() - Date.parse(p.scheduledAt) <= STORY_LIFETIME_MS &&
      (!p.media.after || going.has(p.media.after)),
  );
  return story ? [...feed, story] : feed;
}

/**
 * Seconds until the next approved post is due, or null if none is due within the window.
 * Overdue posts don't count: the publish step that follows the wait picks them up.
 */
export function secondsUntilNextDue(posts: Post[], now: Date, windowSeconds: number): number | null {
  const waits = posts
    .filter((p) => p.approved)
    .map((p) => Math.ceil((Date.parse(p.scheduledAt) - now.getTime()) / 1000))
    .filter((s) => s > 0 && s <= windowSeconds);
  return waits.length ? Math.min(...waits) : null;
}

export async function publishPost(post: Post, deps: PublishDeps): Promise<PublishResult> {
  const { api } = deps;
  let state: InstagramState = { ...post.instagram };

  // Already published by an earlier run that crashed before moving the folder
  if (state.mediaId) return { mediaId: state.mediaId, permalink: state.permalink, resumed: true };

  let containerId = state.containerId;
  if (containerId) {
    const { status } = await api.containerStatus(containerId);
    if (status === 'PUBLISHED') {
      // media_publish succeeded but we never got to record its ID; never publish again
      return { resumed: true };
    }
    if (status === 'IN_PROGRESS') await waitUntilFinished(api, containerId, deps);
    // EXPIRED or ERROR: the old container is unusable, start over
    if (status === 'EXPIRED' || status === 'ERROR') containerId = undefined;
  }

  if (!containerId) {
    containerId = await createContainer(post, deps);
    state = { containerId };
    deps.saveState(state);
    await waitUntilFinished(api, containerId, deps);
  }

  const mediaId = await api.publish(containerId);
  state = { containerId, mediaId, publishedAt: deps.now().toISOString() };
  deps.saveState(state);

  // The post is live at this point; a missing permalink is not worth failing the run over
  const permalink = await api.permalink(mediaId).catch(() => undefined);
  if (permalink) deps.saveState({ ...state, permalink });
  return { mediaId, permalink, resumed: false };
}

async function createContainer(post: Post, deps: PublishDeps): Promise<string> {
  const { api, mediaUrl } = deps;
  const caption = fullCaption(post);

  switch (post.media.type) {
    case 'story':
      return api.createStory(
        post.media.file.endsWith('.mp4') ? { videoUrl: mediaUrl(post.media.file) } : { imageUrl: mediaUrl(post.media.file) },
      );
    case 'image':
      return api.createImage({ imageUrl: mediaUrl(post.media.file), caption, altText: post.altText });
    case 'carousel': {
      const children: string[] = [];
      for (const file of post.media.files) {
        const child = await api.createImage({ imageUrl: mediaUrl(file), carouselItem: true });
        await waitUntilFinished(api, child, deps);
        children.push(child);
      }
      return api.createCarousel({ children, caption });
    }
    case 'reel':
      return api.createReel({
        videoUrl: mediaUrl(post.media.video),
        coverUrl: post.media.cover ? mediaUrl(post.media.cover) : undefined,
        caption,
        shareToFeed: post.media.shareToFeed,
      });
  }
}

export async function waitUntilFinished(api: InstagramApi, containerId: string, deps: PublishDeps): Promise<void> {
  const { intervalMs, timeoutMs } = deps.poll ?? { intervalMs: 15_000, timeoutMs: 5 * 60_000 };
  const deadline = deps.now().getTime() + timeoutMs;

  for (;;) {
    let status: ContainerStatus;
    let detail: string | undefined;
    try {
      ({ status, detail } = await api.containerStatus(containerId));
    } catch (err) {
      // A dropped connection while polling says nothing about the container; keep polling until the deadline
      if (!(err instanceof InstagramApiError) || err.status !== 0) throw err;
      status = 'IN_PROGRESS';
      detail = err.message;
    }
    if (status === 'FINISHED') return;
    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new Error(`container ${containerId} ${status}${detail ? `: ${detail}` : ''}`);
    }
    if (status === 'PUBLISHED') throw new Error(`container ${containerId} is already published`);
    if (deps.now().getTime() >= deadline) {
      throw new Error(`container ${containerId} still ${status} after ${Math.round(timeoutMs / 1000)}s`);
    }
    await deps.sleep(intervalMs);
  }
}
