# OP TCG News Instagram Autopilot

The goal is to turn confirmed ONE PIECE CARD GAME news into branded Instagram carousels, review them in GitHub, and publish approved posts on schedule. The existing repository has a queue, a carousel publisher, a dry run, and an hourly publishing workflow. News intake and OP TCG carousel generation are planned work.

## Brand references

Use the eight reference images in the Desktop folder **OP TCG News — Brand Kit Edition** (1.png through 8.png) to guide carousel typography, colors, composition, and slide hierarchy. Use **Design sans titre (5).png** from the same brand kit folder as the supplied OP TCG News logo. The ST-38 carousel in the Desktop **Op Tcg** folder is the first editorial example for applying the kit to a news story.

These files are local design references. During template setup, add the production logo and any assets needed to render slides to a location the GitHub runner can access.

## Editorial workflow

1. Check official Bandai news, product, event, and card-list pages for the regions we cover. Prefer official feeds or APIs where available and monitor selected pages for changes otherwise.
2. Store the source URL, region, announcement date, release date, and confirmed card or set IDs. Deduplicate by story across runs and across sources. Treat corrections and regional release dates explicitly. Include source links in the review PR.
3. Draft the hook, slide copy, caption, and hashtags from confirmed facts. Flag missing details for review. Render ordered JPEGs using the OP TCG News brand kit and approved assets. Use the existing five-slide ST-38 Baroque Works carousel as the first layout reference.
4. Validate the caption, schedule, slide dimensions and order, and media paths. Open a draft PR with the rendered files and source links. New posts start with `approved: false`.
5. Review the sources, card details, slide images, and caption. Set `approved: true` for finished posts and merge. The publisher sends due posts to Instagram and records the result in `published/`.

## Scheduled jobs

| Job | Initial cadence | Result |
| --- | --- | --- |
| Collect news and generate drafts | Every three hours | Open or update a draft PR when a story qualifies. Exit quietly when nothing is new. |
| Publish approved posts | Hourly at minute 17 | Publish due carousels and record their Instagram result. |

Run both jobs in GitHub Actions so they can work with the production PC off. Put the templates and approved assets where the runner can access them. The publisher uses each post's timestamp with an explicit UTC offset. Choose posting windows for the account's audience. GitHub can delay scheduled runs.

## Queue format

```text
queue/YYYY-MM-DD-st38-baroque-works/
  post.json
  media/
    01.jpg
    02.jpg
    03.jpg
    04.jpg
    05.jpg
```

The post JSON records the folder ID, caption, hashtags, scheduled time, approval flag, and ordered carousel media paths. Finished slide exports can go straight into the queue. The existing schema and validator currently require an Etsy listing. Update both before queuing editorial posts.

## Rollout

- Archive the previous shop's queued posts, publishing history, and product assets outside the live repo. Keep the carousel example and shared code as migration references.
- Replace the old brand and editorial instructions. Update the schema and validation for editorial posts and require validation before live publishing. Add an expiry or reapproval policy for overdue posts and make interrupted publishes recoverable before running unattended.
- Start with the existing ST-38 slides and caption. Use them to verify the queue, validation, slide order, and dry run before automating design.
- Connect the account through Meta Instagram Login with publishing permission. Configure the Instagram user ID and token as GitHub Actions secrets. Pass our own `MEDIA_BASE_URL` into the publish workflow and verify Meta can fetch each JPEG. Verify the account with `npm run ig:whoami` and preview the queue with `npm run publish`.
- Run one controlled live test, confirm the post and recorded result, then enable scheduled publishing. Set up failure notifications and token refresh for our own account.
- Add one official news source and one branded layout. Verify that a new story produces one reviewable draft PR and that repeat runs skip duplicates. Expand sources and layouts after that pilot.
