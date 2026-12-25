import { z } from 'zod';
import { INSTAGRAM_LIMITS } from './instagram-limits.js';

const mediaPath = z.string().min(1);

const imageMedia = z.object({
  type: z.literal('image'),
  file: mediaPath,
});

const carouselMedia = z.object({
  type: z.literal('carousel'),
  files: z.array(mediaPath).min(INSTAGRAM_LIMITS.carouselMinItems).max(INSTAGRAM_LIMITS.carouselMaxItems),
});

const reelMedia = z.object({
  type: z.literal('reel'),
  video: mediaPath,
  cover: mediaPath.optional(),
  shareToFeed: z.boolean().default(true),
});

// A story has no caption. `after` holds it back until that post is really live (for "new post" teasers).
const storyMedia = z.object({
  type: z.literal('story'),
  file: mediaPath,
  after: z.string().min(1).optional(),
});

export const postSchema = z
  .object({
    id: z.string().regex(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/, 'id is <YYYY-MM-DD>-<slug>, same as its folder name'),
    // Offset is required so a post time can't shift with the runner's timezone or DST
    scheduledAt: z.iso.datetime({ offset: true }),
    // Merged posts publish only when approved.
    approved: z.boolean().default(false),
    media: z.discriminatedUnion('type', [imageMedia, carouselMedia, reelMedia, storyMedia]),
    caption: z.string().default(''),
    hashtags: z
      .array(z.string().regex(/^#[\p{L}\p{N}_]+$/u, 'hashtag must start with # and contain no spaces'))
      .max(INSTAGRAM_LIMITS.hashtagsMax)
      .default([]),
    altText: z.string().max(1000).optional(),
    // Written by the publisher, never by hand: lets a re-run finish a post instead of publishing it twice
    instagram: z
      .object({
        containerId: z.string().optional(),
        mediaId: z.string().optional(),
        permalink: z.url().optional(),
        publishedAt: z.iso.datetime({ offset: true }).optional(),
      })
      .optional(),
    // Written by the Facebook cross-poster, never by hand
    facebook: z
      .object({
        publishingAt: z.iso.datetime({ offset: true }).optional(),
        postId: z.string().optional(),
        publishedAt: z.iso.datetime({ offset: true }).optional(),
      })
      .optional(),
    // Written by the YouTube uploader, never by hand
    youtube: z
      .object({
        publishingAt: z.iso.datetime({ offset: true }).optional(),
        videoId: z.string().optional(),
        publishedAt: z.iso.datetime({ offset: true }).optional(),
      })
      .optional(),
  })
  .refine((p) => p.media.type === 'story' || p.caption.length > 0, { message: 'caption is required', path: ['caption'] })
  .refine((p) => fullCaption(p).length <= INSTAGRAM_LIMITS.captionMaxChars, {
    message: `caption + hashtags exceed ${INSTAGRAM_LIMITS.captionMaxChars} characters`,
    path: ['caption'],
  });

export type Post = z.infer<typeof postSchema>;

export function fullCaption(post: { caption: string; hashtags: string[] }): string {
  return post.hashtags.length ? `${post.caption}\n\n${post.hashtags.join(' ')}` : post.caption;
}

export function mediaFiles(post: Post): string[] {
  switch (post.media.type) {
    case 'image':
    case 'story':
      return [post.media.file];
    case 'carousel':
      return post.media.files;
    case 'reel':
      return post.media.cover ? [post.media.video, post.media.cover] : [post.media.video];
  }
}
