"""Generate review briefs from the official English Bandai Topics index."""

import argparse
from dataclasses import asdict, dataclass
from datetime import date, datetime
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import urlopen


TOPICS = "https://en.onepiece-cardgame.com/topics/"
FIELDS = {"topicTit": "title", "topicCategory": "category", "topicDate": "date"}


@dataclass(frozen=True)
class Story:
    title: str
    category: str
    date: str
    source: str

    @property
    def key(self):
        digest = sha256(f"{self.date}\n{self.source}".encode()).hexdigest()[:16]
        return f"{self.date}-{digest}"


class TopicsParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.row = None
        self.field = None

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = attributes.get("class", "").split()
        if tag == "li" and "topicDetail" in classes:
            self.row = {}
            self.field = None
        if self.row is None:
            return
        if tag == "a" and "href" in attributes:
            self.row.setdefault("href", attributes["href"])
        if tag in {"dt", "dd"}:
            self.field = next((FIELDS[name] for name in classes if name in FIELDS), None)

    def handle_data(self, data):
        if self.row is not None and self.field:
            self.row[self.field] = self.row.get(self.field, "") + data

    def handle_endtag(self, tag):
        if tag in {"dt", "dd"}:
            self.field = None
        if tag == "li" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def parse_stories(html):
    parser = TopicsParser()
    parser.feed(html)
    if not parser.rows:
        raise ValueError("No Bandai topic rows found. Check whether the page layout changed.")
    stories = {}
    for row in parser.rows:
        title = " ".join(row["title"].split())
        category = " ".join(row["category"].split())
        announced = datetime.strptime(row["date"].strip(), "%B %d, %Y").date().isoformat()
        url = urlsplit(urljoin(TOPICS, row["href"]))
        if (url.scheme, url.netloc) != ("https", urlsplit(TOPICS).netloc):
            continue
        query = sorted((key, value) for key, value in parse_qsl(url.query, keep_blank_values=True)
                       if not key.lower().startswith("utm_"))
        source = urlunsplit((url.scheme, url.netloc, url.path, urlencode(query), ""))
        story = Story(title, category, announced, source)
        stories.setdefault(story.key, story)
    return list(stories.values())


def markdown_text(value):
    specials = set("\\`*_{}[]<>()#+-.!|&")
    return "".join(f"\\{char}" if char in specials else char for char in value)


def write_brief(directory, story):
    directory.mkdir(parents=True)
    (directory / "source.json").write_text(json.dumps(asdict(story), ensure_ascii=False, indent=2) + "\n",
                                           encoding="utf-8")
    title = markdown_text(story.title)
    category = markdown_text(story.category)
    (directory / "README.md").write_text(f"""# {title}

[Official Bandai listing]({TOPICS}) · [Linked source](<{story.source}>) · {story.date} · {category}

## Starter caption

OP TCG news update. {title}

#OnePieceCardGame #OPTCG

## Carousel outline

1. Cover — {title}
2. Details — Summarize the change after checking the linked source. Verify dates and regions before adding them.
3. What to watch — Add any confirmed release or event details and a relevant question for readers.

## Review before queuing

- Verify the linked source and check whether we already covered the story under another URL.
- Edit the caption, confirm the slide copy, and render the carousel with approved artwork.
- Add the finished post to `queue/` with the intended schedule and explicit approval.
""", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--since", type=date.fromisoformat, required=True,
                        help="Earliest Bandai listing date to include, YYYY-MM-DD")
    parser.add_argument("--html", type=Path, help="Use a saved Topics page instead of fetching it")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    if args.html:
        html = args.html.read_text(encoding="utf-8")
    else:
        with urlopen(TOPICS, timeout=25) as response:
            if response.geturl() != TOPICS:
                raise ValueError("Bandai redirected the Topics page")
            html = response.read().decode("utf-8")
    stories = parse_stories(html)
    for story in stories:
        if story.date >= args.since.isoformat():
            write_brief(args.output / story.key, story)
    print(f"Parsed {len(stories)} distinct Bandai news entries.")


if __name__ == "__main__":
    main()
