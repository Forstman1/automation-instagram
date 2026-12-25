// Uploads to YouTube, as Shorts, the Reels that already went live on Instagram.
// YouTube decides what is a Short: a vertical or square video of up to 3 minutes. There is no flag to set.
import { fullCaption, type Post } from '../schemas/post.js';

export type YouTubeState = NonNullable<Post['youtube']>;

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when no answer arrived and the outcome is unknown */
    readonly status: number,
  ) {
    super(message);
    this.name = 'YouTubeApiError';
  }
}

export interface VideoDetails {
  title: string;
  description: string;
}

export interface YouTubeApi {
  /** Opens an upload session; nothing exists on the channel yet */
  startUpload(details: VideoDetails, size: number): Promise<string>;
  /** Sends the file, which creates the public video */
  finishUpload(sessionUrl: string, video: Uint8Array<ArrayBuffer>): Promise<string>;
}

const UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GAMING_CATEGORY = '20';

export class YouTubeClient implements YouTubeApi {
  private accessToken?: string;

  constructor(private readonly opts: { clientId: string; clientSecret: string; refreshToken: string; fetch?: typeof fetch }) {}

  async startUpload(details: VideoDetails, size: number) {
    const res = await this.send('start upload', UPLOAD_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(size),
      },
      body: JSON.stringify({
        snippet: { ...details, categoryId: GAMING_CATEGORY },
        status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
      }),
    });
    const sessionUrl = res.headers.get('location');
    if (!sessionUrl || new URL(sessionUrl).host !== 'www.googleapis.com') throw new YouTubeApiError('unexpected upload session', 200);
    return sessionUrl;
  }

  async finishUpload(sessionUrl: string, video: Uint8Array<ArrayBuffer>) {
    const res = await this.send('upload', sessionUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'video/mp4' },
      body: video,
    });
    return this.field(res, 'id');
  }

  /** The channel this login posts to; needs the youtube.readonly scope */
  async channelName() {
    const res = await this.send('read channel', 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      headers: { Authorization: `Bearer ${await this.token()}` },
    });
    const body = (await res.json().catch(() => ({}))) as { items?: { snippet?: { title?: string } }[] };
    const title = body.items?.[0]?.snippet?.title;
    if (!title) throw new YouTubeApiError('this login has no channel', 200);
    return title;
  }

  /** The refresh token is the lasting login; each run trades it for an access token that lasts an hour */
  private async token() {
    if (this.accessToken) return this.accessToken;
    const res = await this.send('sign in', TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.opts.clientId,
        client_secret: this.opts.clientSecret,
        refresh_token: this.opts.refreshToken,
      }),
    });
    this.accessToken = await this.field(res, 'access_token');
    return this.accessToken;
  }

  // `name` (never the full URL, headers or body) goes into errors so secrets can't leak into logs
  private async send(name: string, url: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await (this.opts.fetch ?? fetch)(url, { ...init, redirect: 'error' });
    } catch (err) {
      throw new YouTubeApiError(`${name}: network error (${(err as Error).name})`, 0);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: unknown; error_description?: string };
      // The API answers { error: { message } }, the sign-in endpoint { error, error_description }
      let message =
        typeof body.error === 'string'
          ? [body.error, body.error_description].filter(Boolean).join(': ')
          : ((body.error as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`);
      for (const secret of [this.opts.clientSecret, this.opts.refreshToken, this.accessToken]) {
        if (secret) message = message.replaceAll(secret, '[redacted]');
      }
      throw new YouTubeApiError(`${name}: ${message}`, res.status);
    }
    return res;
  }

  private async field(res: Response, name: string): Promise<string> {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const value = body[name];
    if (typeof value !== 'string') throw new YouTubeApiError(`response had no ${name}`, 200);
    return value;
  }
}

// YouTube's limits; it also rejects < and > in both fields
const TITLE_MAX = 100;
const DESCRIPTION_MAX_BYTES = 5000;

/** The first line of the caption is the title, the whole caption the description */
export function videoDetails(post: Post): VideoDetails {
  const clean = (text: string) => text.replaceAll('<', '‹').replaceAll('>', '›').trim();
  const lines = clean(post.caption).split('\n');
  // By character, not UTF-16 unit, so an emoji is never cut in half
  let title = Array.from(lines[0] ?? '');
  if (title.length > TITLE_MAX) title = [...title.slice(0, TITLE_MAX - 1), '…'];

  let description = clean(fullCaption(post));
  while (Buffer.byteLength(description) > DESCRIPTION_MAX_BYTES) description = Array.from(description).slice(0, -50).join('');
  return { title: title.join(''), description };
}

/** Only fresh Instagram Reels, so switching YouTube on never dumps the back catalogue on the channel */
const WINDOW_MS = 12 * 60 * 60_000;

export function selectForYouTube(posts: Post[], now: Date): Post[] {
  return posts
    .filter((p) => {
      const at = Date.parse(p.instagram?.publishedAt ?? '');
      return p.approved && p.media.type === 'reel' && !p.youtube?.videoId && now.getTime() - at <= WINDOW_MS;
    })
    .sort((a, b) => Date.parse(a.instagram!.publishedAt!) - Date.parse(b.instagram!.publishedAt!));
}

export async function publishToYouTube(
  post: Post,
  deps: {
    api: YouTubeApi;
    readMedia: (file: string) => Uint8Array<ArrayBuffer>;
    saveState: (state: YouTubeState) => void;
    now: () => Date;
  },
): Promise<string> {
  const { api } = deps;
  if (post.media.type !== 'reel') throw new Error('only videos can go to YouTube');
  if (post.youtube?.publishingAt) {
    throw new Error('an earlier attempt may have gone through: check the channel, then remove "youtube" from post.json to retry');
  }
  const video = deps.readMedia(post.media.video);
  // Opening a session creates nothing, so it is safe to repeat; sending the file is what must not run twice
  const session = await api.startUpload(videoDetails(post), video.byteLength);

  deps.saveState({ publishingAt: deps.now().toISOString() });
  try {
    const videoId = await api.finishUpload(session, video);
    deps.saveState({ videoId, publishedAt: deps.now().toISOString() });
    return videoId;
  } catch (err) {
    // A clear refusal means nothing was uploaded, so the next run may try again
    if (err instanceof YouTubeApiError && err.status >= 400 && err.status < 500) deps.saveState({});
    throw err;
  }
}
