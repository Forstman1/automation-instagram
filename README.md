# OP TCG News Instagram Autopilot

The goal is to turn confirmed ONE PIECE CARD GAME news into branded Instagram carousels, review them in GitHub, and publish approved posts on schedule. The existing repository has a queue, a carousel publisher, a dry run, and an hourly publishing workflow. The Bandai news workflow creates editorial draft PRs. The local renderer exports a carousel from a completed manifest.

## Brand references

The eight PNGs in `OP TCG News — Brand Kit Edition/` guide typography, colors, and slide hierarchy. `Untitled design (3).png` is the transparent OP TCG News logo used on the carousel.

The ST-38 draft is the first example. Its `carousel.json` records the layout, slide copy, artwork paths, and official sources. From the repo root, rerender its JPEGs with:

```sh
npm run render:carousel -- queue/2026-12-14-st38-baroque-works/carousel.json
```

## Editorial workflow

1. Check official Bandai news, product, event, and card-list pages for the regions we cover. Prefer official feeds or APIs where available and monitor selected pages for changes otherwise.
2. Store the source URL, region, announcement date, release date, and confirmed card or set IDs. Deduplicate by story across runs and across sources. Treat corrections and regional release dates explicitly. Include source links in the review PR.
3. Draft the hook, slide copy, caption, and hashtags from confirmed facts. Flag missing details for review. Render ordered JPEGs using the OP TCG News brand kit and approved assets. Use the existing five-slide ST-38 Baroque Works carousel as the first layout reference.
4. Validate the caption, schedule, slide dimensions and order, and media paths. Open a draft PR with the rendered files and source links. New posts start with `approved: false`.
5. Review the sources, card details, slide images, and caption. Set `approved: true` for finished posts and merge. The publisher sends due posts to Instagram and records the result in `published/`.

## Scheduled jobs

| Job | Initial cadence | Result |
| --- | --- | --- |
| Check Bandai English Topics | Every two days at 09:43 UTC | Open up to three draft PRs for new entries. Each contains a source, starter caption, and slide outline. |
| Publish approved posts | Hourly at minute 17 | Publish due carousels and record their Instagram result. |

Run both jobs in GitHub Actions so they can work with the production PC off. Put the templates and approved assets where the runner can access them. The publisher uses each post's timestamp with an explicit UTC offset. Choose posting windows for the account's audience. GitHub can delay scheduled runs.

## Bandai draft workflow

1. Under **Settings → Secrets and variables → Actions → Variables**, set
   `BANDAI_NEWS_SINCE` to the first announcement date you want to cover
   (`YYYY-MM-DD`, inclusive). Leave it unset to keep the job disabled. Pick a
   recent date to avoid opening drafts for the archive.
2. Under **Settings → Actions → General → Workflow permissions**, enable
   **Allow GitHub Actions to create and approve pull requests**. The workflow
   needs permission to open drafts.
3. From **Actions → Draft Bandai news**, run with **preview only** checked to
   see candidates in the log. To test PR creation, run again with preview
   unchecked and confirm the PR appears as a draft. A second run skips that
   entry, even if you closed its PR.
4. Review the files in `drafts/bandai/`. Finish the copy and artwork and add a
   complete post to `queue/` only when ready. Instagram publishing requires an
   approved, due post on the default branch.

The duplicate check uses the Bandai listing date and normalized destination
URL. A later update to the same page can qualify as a new item. Coverage of
the same announcement across different URLs still needs an editorial check.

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
- Verify that the Bandai pilot opens one draft per entry and skips it on repeat runs. Add branded carousel generation after the pilot.
