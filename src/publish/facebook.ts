// Cross-posts to the Facebook Page what already went live on Instagram.
import { fullCaption, type Post } from '../schemas/post.js';

export type FacebookState = NonNullable<Post['facebook']>;

export class FacebookApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when no answer arrived and the outcome is unknown */
    readonly status: number,
  ) {
    super(message);
    this.name = 'FacebookApiError';
  }
}

export interface FacebookApi {
  /** Uploads a photo that stays invisible until a post uses it */
  uploadPhoto(url: string): Promise<string>;
  publishPhotos(photoIds: string[], message: string): Promise<string>;
  uploadReel(videoUrl: string): Promise<string>;
  publishReel(videoId: string, description: string): Promise<string>;
  publishPhotoStory(photoId: string): Promise<string>;
  uploadVideoStory(videoUrl: string): Promise<string>;
  publishVideoStory(videoId: string): Promise<string>;
}

export class FacebookClient implements FacebookApi {
  private pageToken?: string;
  private readonly base: string;

  constructor(private readonly opts: { pageId: string; accessToken: string; apiVersion: string; fetch?: typeof fetch }) {
    this.base = `https://graph.facebook.com/${opts.apiVersion}`;
  }

  async uploadPhoto(url: string) {
    return this.field(await this.post(`/${this.opts.pageId}/photos`, { url, published: 'false' }), 'id');
  }

  async publishPhotos(photoIds: string[], message: string) {
    const media = Object.fromEntries(photoIds.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })]));
    return this.field(await this.post(`/${this.opts.pageId}/feed`, { message, ...media }), 'id');
  }

  uploadReel(videoUrl: string) {
    return this.uploadVideo('video_reels', videoUrl);
  }

  uploadVideoStory(videoUrl: string) {
    return this.uploadVideo('video_stories', videoUrl);
  }

  async publishPhotoStory(photoId: string) {
    return this.field(await this.post(`/${this.opts.pageId}/photo_stories`, { photo_id: photoId }), 'post_id');
  }

  async publishVideoStory(videoId: string) {
    const res = await this.post(`/${this.opts.pageId}/video_stories`, { upload_phase: 'finish', video_id: videoId });
    return this.field(res, 'post_id');
  }

  private async uploadVideo(edge: 'video_reels' | 'video_stories', videoUrl: string) {
    const start = await this.post(`/${this.opts.pageId}/${edge}`, { upload_phase: 'start' });
    const videoId = this.field(start, 'video_id');
    const uploadUrl = this.field(start, 'upload_url');
    // Meta downloads the file itself from `file_url`
    if (new URL(uploadUrl).host !== 'rupload.facebook.com') throw new FacebookApiError('unexpected video upload host', 200);
    await this.send('video upload', uploadUrl, {
      method: 'POST',
      headers: { Authorization: `OAuth ${await this.token()}`, file_url: videoUrl },
    });
    return videoId;
  }

  async publishReel(videoId: string, description: string) {
    await this.post(`/${this.opts.pageId}/video_reels`, {
      upload_phase: 'finish',
      video_id: videoId,
      video_state: 'PUBLISHED',
      description,
    });
    return videoId;
  }

  /** Publishing needs the Page's own token, which the account token can look up */
  private async token() {
    if (this.pageToken) return this.pageToken;
    const path = `/${this.opts.pageId}`;
    const res = await this.send(path, `${this.base}${path}?fields=access_token`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.opts.accessToken}` },
    });
    this.pageToken = this.field(res, 'access_token');
    return this.pageToken;
  }

  private async post(path: string, params: Record<string, string>) {
    return this.send(path, `${this.base}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.token()}` },
      body: new URLSearchParams(params),
    });
  }

  // `name` (never the full URL or headers) goes into errors so tokens can't leak into logs
  private async send(name: string, url: string, init: RequestInit): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await (this.opts.fetch ?? fetch)(url, { ...init, redirect: 'error' });
    } catch (err) {
      throw new FacebookApiError(`${init.method} ${name}: network error (${(err as Error).name})`, 0);
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || body.error) {
      let message = (body.error as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`;
      for (const secret of [this.opts.accessToken, this.pageToken]) {
        if (secret) message = message.replaceAll(secret, '[redacted]');
      }
      throw new FacebookApiError(`${init.method} ${name}: ${message}`, res.status);
    }
    return body;
  }

  private field(res: Record<string, unknown>, name: string): string {
    const value = res[name];
    if (typeof value !== 'string') throw new FacebookApiError(`response had no ${name}`, 200);
    return value;
  }
}

/** Only fresh Instagram posts, so switching Facebook on never dumps the back catalogue on the Page */
const WINDOW_MS = 12 * 60 * 60_000;

export function selectForFacebook(posts: Post[], now: Date): Post[] {
  return posts
    .filter((p) => {
      const at = Date.parse(p.instagram?.publishedAt ?? '');
      return p.approved && !p.facebook?.postId && now.getTime() - at <= WINDOW_MS;
    })
    .sort((a, b) => Date.parse(a.instagram!.publishedAt!) - Date.parse(b.instagram!.publishedAt!));
}

export async function publishToFacebook(
  post: Post,
  deps: {
    api: FacebookApi;
    mediaUrl: (file: string) => string;
    saveState: (state: FacebookState) => void;
    now: () => Date;
  },
): Promise<string> {
  const { api, mediaUrl } = deps;
  if (post.facebook?.publishingAt) {
    throw new Error('an earlier attempt may have gone through: check the Page, then remove "facebook" from post.json to retry');
  }
  const caption = fullCaption(post);

  // Uploads are invisible, so they are safe to repeat; the final call is the one that must not run twice
  let publish: () => Promise<string>;
  if (post.media.type === 'reel') {
    const videoId = await api.uploadReel(mediaUrl(post.media.video));
    publish = () => api.publishReel(videoId, caption);
  } else if (post.media.type === 'image' || post.media.type === 'carousel') {
    const files = post.media.type === 'image' ? [post.media.file] : post.media.files;
    const ids: string[] = [];
    for (const file of files) ids.push(await api.uploadPhoto(mediaUrl(file)));
    publish = () => api.publishPhotos(ids, caption);
  } else if (post.media.file.endsWith('.mp4')) {
    const videoId = await api.uploadVideoStory(mediaUrl(post.media.file));
    publish = () => api.publishVideoStory(videoId);
  } else {
    const photoId = await api.uploadPhoto(mediaUrl(post.media.file));
    publish = () => api.publishPhotoStory(photoId);
  }

  const publishingAt = deps.now().toISOString();
  deps.saveState({ publishingAt });
  try {
    const postId = await publish();
    deps.saveState({ postId, publishedAt: deps.now().toISOString() });
    return postId;
  } catch (err) {
    // A clear refusal means nothing was posted, so the next run may try again
    if (err instanceof FacebookApiError && err.status >= 400 && err.status < 500) deps.saveState({});
    throw err;
  }
}
