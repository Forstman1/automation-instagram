# OP TCG News Instagram Autopilot

Follow the editorial workflow in [README.md](README.md). Base editorial copy on confirmed official sources. Keep source links with the draft for review.

Use `npm run validate` to check the queue and `npm run publish` to preview due posts. New posts should have `approved: false`. Get the owner's explicit authorization before approving a post, publishing live, or triggering a live workflow. Scheduled runs can publish approved posts merged to `main`.

Keep credentials in local environment variables or GitHub Actions secrets.
