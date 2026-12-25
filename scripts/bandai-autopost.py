"""Generate one carousel from verifiable fields on an official Bandai product page."""

import argparse
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
import re
import shutil
import subprocess
import tempfile
from textwrap import wrap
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
    image: str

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
        if tag == "img" and "src" in attributes:
            self.row.setdefault("image", attributes["src"])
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
        story = Story(title, category, announced, source, urljoin(TOPICS, row.get("image", "")))
        stories.setdefault(story.key, story)
    return list(stories.values())


class ProductParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""
        self.facts = {}
        self.images = []
        self.label = ""
        self.buffer = None

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "meta" and attributes.get("property") == "og:title":
            self.title = attributes.get("content", "").split(" | ", 1)[0].strip()
        if tag == "img" and attributes.get("alt", "").startswith(("Product image of ", "Card image of ")):
            image = attributes.get("data-src") or attributes.get("src")
            if image and image not in self.images:
                self.images.append(image)
        if tag in {"dt", "dd"}:
            self.buffer = []
        elif tag == "br" and self.buffer is not None:
            self.buffer.append("\n")

    def handle_data(self, data):
        if self.buffer is not None:
            self.buffer.append(data)

    def handle_endtag(self, tag):
        if tag not in {"dt", "dd"} or self.buffer is None:
            return
        value = "".join(self.buffer)
        self.buffer = None
        if tag == "dt":
            self.label = " ".join(value.split())
        elif self.label in {"Release Date", "Delivery Month", "MSRP", "Contents"}:
            lines = [" ".join(line.split()).lstrip("・•").strip() for line in value.splitlines()]
            self.facts[self.label] = [line for line in lines if line]


def download(url, limit):
    target = urlsplit(url)
    if (target.scheme, target.netloc) != ("https", urlsplit(TOPICS).netloc):
        raise ValueError("Expected an official Bandai URL")
    with urlopen(url, timeout=20) as response:
        final = urlsplit(response.geturl())
        if (final.scheme, final.netloc) != (target.scheme, target.netloc):
            raise ValueError("Bandai redirected to a different site")
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Bandai response exceeds size limit")
    return data


def product_identity(url):
    return urlsplit(url).path.rstrip("/").removesuffix(".html").removesuffix(".php").lower()


def covered_products():
    covered = set()
    for folder in ("queue", "published"):
        for manifest in Path(folder).glob("*/carousel.json"):
            content = json.loads(manifest.read_text(encoding="utf-8"))
            covered.update(product_identity(url) for url in content.get("sources", [])
                           if urlsplit(url).path.startswith("/products/"))
    return covered


def verified_product(story, html):
    parser = ProductParser()
    parser.feed(html)
    # Match the linked product to the announcement before reusing any facts.
    normalize = lambda value: re.sub(r"[^\w]+", "", value.casefold())
    if len(parser.title) < 5 or normalize(parser.title) not in normalize(story.title):
        return None
    facts = [(label, lines) for label, lines in parser.facts.items()
             if lines and sum(map(len, lines)) <= 150]
    if len(facts) < 2:
        return None
    return parser.title, facts, [urljoin(story.source, image) for image in parser.images[:3]]


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def make_post(story, product, target, now):
    title, facts, images = product
    title_lines = wrap(title, 27, break_long_words=False)
    if len(title_lines) > 4 or any(len(line) > 30 for line in title_lines):
        return False
    detail_groups = [(label, [line for value in lines for line in wrap(value, 24)])
                     for label, lines in facts]
    detail_groups = [(label, lines) for label, lines in detail_groups if 0 < len(lines) <= 4]
    if len(detail_groups) < 2:
        return False

    with tempfile.TemporaryDirectory(prefix="bandai-carousel-") as temp:
        directory = Path(temp) / "queue" / target.name
        directory.mkdir(parents=True)
        artwork = []
        for index, url in enumerate(images or [story.image], start=1):
            filename = f"bandai-art-{index:02}"
            (directory / filename).write_bytes(download(url, 5_000_000))
            artwork.append(filename)

        # Use the official subtitle as the cover headline when it fits the brand layout.
        subtitle = re.search(r"edition vol\.\s*\d+\s+(.+?)\s*-?$", title, flags=re.IGNORECASE)
        cover_lines = [subtitle[1]] if subtitle and len(subtitle[1]) <= 28 else title_lines
        featured = artwork[1] if len(artwork) > 1 else artwork[0]
        has_showcase = len(detail_groups) > 2
        shared = {"layout": "brand-news"}
        slides = [
            {**shared, "kind": "cover", "label": "BANDAI PRODUCT ANNOUNCEMENT",
             "headline": cover_lines, "art": [featured], "blocks": [],
             "line": title[:subtitle.start(1)].strip(" -") if subtitle and cover_lines != title_lines
             else "Official Bandai product news"},
            {**shared, "kind": "details", "label": "OFFICIAL BANDAI NEWS", "headline": ["Product details"],
             "art": [featured], "blocks": [{"label": label.upper(), "lines": lines}
                                          for label, lines in detail_groups[:2]],
             "line": title},
        ]
        if has_showcase:
            remaining = detail_groups[2:]
            slides.append({**shared, "kind": "showcase", "label": "OFFICIAL BANDAI NEWS",
                           "headline": ["What’s inside" if remaining[0][0] == "Contents" else "More details"],
                           "art": artwork,
                           "blocks": [{"label": label.upper(), "lines": lines} for label, lines in remaining],
                           "line": "Source · Bandai product page"})
        manifest = {"logo": "Untitled design (3).png", "series": "OFFICIAL BANDAI NEWS",
                    "sources": [story.source, TOPICS], "slides": slides}
        write_json(directory / "carousel.json", manifest)
        subprocess.run(["npm", "run", "render:carousel", "--", str(directory / "carousel.json")], check=True)
        details = "\n".join(f"{label} — {', '.join(lines)}" for label, lines in facts)
        post = {
            "id": target.name, "scheduledAt": now.isoformat(timespec="seconds"), "approved": False,
            "media": {"type": "carousel", "files": [f"media/{i:02}.jpg" for i in range(1, len(slides) + 1)]},
            "caption": f"Bandai announced {title}.\n\n{details}\n\nOfficial product page: {story.source}",
            "hashtags": ["#OnePieceCardGame", "#OPTCG"],
        }
        write_json(directory / "post.json", post)
        write_json(directory / "source.json", {**asdict(story), "autopostWindow": int(now.timestamp()) // 172800})
        subprocess.run(["npm", "run", "validate", "--", "--root", temp], check=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(directory, target)
    print(f"Validated {len(slides)} slides for {title} → {target}")
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--topics-html", type=Path)
    parser.add_argument("--product-html", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, help="Historical preview date")
    parser.add_argument("--preview", type=Path, help="Write to a separate preview directory")
    args = parser.parse_args()
    if any((args.as_of, args.topics_html, args.product_html)) and not args.preview:
        parser.error("Historical inputs require --preview")
    if args.preview and args.preview.resolve().is_relative_to(Path.cwd() / "queue"):
        parser.error("The preview must be outside the live queue")

    now = datetime.now(timezone.utc)
    if not args.preview:
        window = int(now.timestamp()) // 172800
        pending = list(Path("queue").glob("*/source.json"))
        history = Path("published").glob("*/source.json")
        if any("autopostWindow" in json.loads(path.read_text(encoding="utf-8")) for path in pending):
            print("An automatic post is still queued. Waiting for the publisher.")
            return
        if any(json.loads(path.read_text(encoding="utf-8")).get("autopostWindow") == window
               for path in history):
            print("An automatic post already published in this two-day window.")
            return
    today = args.as_of or now.date()
    html = (args.topics_html.read_text(encoding="utf-8") if args.topics_html
            else download(TOPICS, 8_000_000).decode("utf-8"))
    covered = covered_products()
    for story in sorted(parse_stories(html), key=lambda entry: entry.date, reverse=True):
        if not (today - timedelta(days=3)).isoformat() <= story.date <= today.isoformat():
            continue
        product_path = product_identity(story.source)
        if (story.category != "PRODUCTS" or not product_path.startswith("/products/")
                or not story.title.endswith(" has been announced.") or product_path in covered):
            continue
        product_html = (args.product_html.read_text(encoding="utf-8") if args.product_html
                        else download(story.source, 3_000_000).decode("utf-8"))
        product = verified_product(story, product_html)
        if product and make_post(story, product, (args.preview or Path("queue")) / story.key, now):
            return
    print("No fresh, verified Bandai product announcement. Nothing queued.")


if __name__ == "__main__":
    main()
