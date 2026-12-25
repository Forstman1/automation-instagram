# OP TCG News Instagram Autopilot

The goal is to turn confirmed ONE PIECE CARD GAME news into branded Instagram carousels, review them in GitHub, and publish approved posts on schedule. The existing repository has a queue, a carousel publisher, a dry run, and an hourly publishing workflow. The Bandai workflow drafts verified product news with `approved: false`; it publishes only after the owner approves it. The local renderer can already export a carousel from a draft manifest.

## Brand references

The eight PNGs in `OP TCG News — Brand Kit Edition/` guide typography, colors, and slide hierarchy. `Untitled design (3).png` is the transparent OP TCG News logo used on the carousel.

The ST-38 draft is the first example. Its `carousel.json` records the layout, slide copy, artwork paths, and official sources. From the repo root, rerender its JPEGs with:

```sh
npm run render:carousel -- queue/2026-12-14-st38-baroque-works/carousel.json
```

## Automatic Bandai news

GitHub Actions checks the official English Bandai Topics page every two days at
09:43 UTC. It picks at most one recent product announcement and requires a
matching official product page with at least two labeled facts. It skips
products already present in the queue or publishing history. If no announcement
qualifies, nothing is queued. This version covers product announcements with
supported product-page details.

The workflow creates a short factual caption and renders two or three slides
using the existing OP TCG News carousel branding and Bandai images. The
draft waits in `queue/` until the owner sets `approved: true`; the publisher then picks it up
and saves the resulting Instagram link under `published/`.

A manual run of **Queue verified Bandai news** previews the current source
without writing to the live queue. For a local historical preview, use
`python3 scripts/bandai-autopost.py --as-of YYYY-MM-DD --preview /tmp/bandai-preview`.
The existing validation and publisher dry run can read the preview queue by
passing its parent directory via `--root`.

## Queue format

```text
queue/2026-12-14-st38-baroque-works/
  post.json
  media/
    01.jpg
    02.jpg
    03.jpg
    04.jpg
    05.jpg
```

The post JSON records the folder ID, caption, hashtags, scheduled time, approval flag, and ordered carousel media paths. Finished slide exports can go straight into the queue. An example manifest is shown below. Change the schedule and slide paths to match the finished post.

```json
{
  "id": "2026-12-14-st38-baroque-works",
  "scheduledAt": "2026-12-14T18:00:00+01:00",
  "approved": false,
  "media": {
    "type": "carousel",
    "files": ["media/01.jpg", "media/02.jpg", "media/03.jpg", "media/04.jpg", "media/05.jpg"]
  },
  "caption": "Add the reviewed caption here.",
  "hashtags": ["#OnePieceCardGame"]
}
```

Use the same ID in the folder name. Run `npm ci`, then `npm run validate` to check the queue and `npm run publish` for a dry run of due, approved posts. Set `MEDIA_BASE_URL` to the public URL prefix that serves files at their repository-relative paths, such as `queue/<post-id>/media/01.jpg`. Configure it as a GitHub Actions repository variable for scheduled runs.

## Rollout

- Add the production brand assets and require validation before live publishing. Add an expiry or reapproval policy for overdue posts and make interrupted publishes recoverable before running unattended.
- Start with the existing ST-38 slides and caption. Use them to verify the queue, validation, slide order, and dry run before automating design.
- Connect the account through Meta Unified Login with publishing permission. Configure the Instagram user ID and token as GitHub Actions secrets. Pass our own `MEDIA_BASE_URL` into the publish workflow and verify Meta can fetch each JPEG. Verify the account with `npm run ig:whoami` and preview the queue with `npm run publish`.
- Run one controlled live test, confirm the post and recorded result, then enable scheduled publishing. Set up failure notifications. The legacy Instagram Login refresh workflow is opt-in and is separate from Unified Login token management.
- Confirm the first scheduled Bandai post appears in Instagram and in the publishing history.

## Facebook Page

Feed posts, Reels and stories that just went live on Instagram (last 12 hours) are cross-posted to the Page. To turn it on:

1. Assign the Page to the same Meta system user that publishes to Instagram, then generate a new token with `pages_show_list`, `pages_read_engagement` and `pages_manage_posts`. The Meta app must be in Live mode.
2. Add the Actions secrets `FACEBOOK_PAGE_ID` and `FACEBOOK_ACCESS_TOKEN`.
3. Set the Actions variable `FACEBOOK_ENABLED` to `true`.

If an attempt ends with no answer from Meta, it is not retried: check the Page, then remove `facebook` from that post's `post.json`.

## YouTube Shorts

Reels that just went live on Instagram (last 12 hours) are uploaded to the channel as public Shorts. The first caption line becomes the title. Carousels, images and stories are not sent: the YouTube API only takes videos. To turn it on:

1. In a Google Cloud project, enable **YouTube Data API v3**. Set up the OAuth consent screen (External) and publish it **In production**: in Testing, the login expires after 7 days.
2. Create an OAuth client of type **Web application** with the redirect URI `https://developers.google.com/oauthplayground`.
3. In the [OAuth Playground](https://developers.google.com/oauthplayground), open the gear, tick **Use your own OAuth credentials**, authorize `https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly` with the channel's Google account, and exchange the code for a refresh token.
4. Add the Actions secrets `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN`.
5. Run the **Check YouTube login** workflow. It names the channel and uploads nothing.
6. Set the Actions variable `YOUTUBE_ENABLED` to `true`.

If an upload ends with no answer from YouTube, it is not retried: check the channel, then remove `youtube` from that post's `post.json`.

