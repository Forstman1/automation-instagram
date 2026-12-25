#!/usr/bin/env python3
"""Render a carousel in the OP TCG News art-first ("manga collage") style.

Usage: python3 scripts/render_brandkit.py queue/<folder>/carousel.json

The manifest lists slides; each slide has a layout (hero, grid, fan, panel,
price, tag, versions, cta, scan). Output goes to media/01.jpg, 02.jpg, ... next to the manifest.
Big art comes from assets/art/<card>.jpg (a sharpened copy) when it exists,
else from the card image itself.
It never touches queue/ or publishing.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 1080, 1350
INK, CREAM, WHITE = (20, 20, 22), (247, 245, 239), (255, 255, 255)
YELLOW, RED, MUTED = (255, 214, 64), (214, 48, 49), (225, 220, 230)
THEMES = {
    "RED": (184, 36, 38), "GREEN": (26, 122, 72), "BLUE": (28, 84, 176),
    "PURPLE": (112, 40, 150), "BLACK": (58, 56, 70), "YELLOW": (176, 118, 0),
}
FONTS = ROOT / "assets" / "fonts"
KIT = ROOT / "assets" / "brandkit"
CARDS = ROOT / "assets" / "cards"
ART = ROOT / "assets" / "art"
# Where the face sits in art whose subject is not in the usual place: left, top, right, bottom
FOCUS = {"OP16-041": (0.117, 0.26, 0.883, 0.575), "OP18-021_p1": (0.11, 0.22, 0.93, 0.73), "EB05-010_p1": (0.117, 0.216, 0.883, 0.575), "OP11-041_p4": (0.117, 0.33, 0.883, 0.575), "OP17-099": (0.117, 0.204, 0.883, 0.575), "OP16-080": (0.117, 0.204, 0.883, 0.575)}
PROBE = ImageDraw.Draw(Image.new("RGB", (1, 1)))


def anton(size):
    return ImageFont.truetype(str(FONTS / "Anton-Regular.ttf"), size)


def mont(size, weight="Bold"):
    font = ImageFont.truetype(str(FONTS / "Montserrat[wght].ttf"), size)
    font.set_variation_by_name(weight)
    return font


def load_card(card_id):
    return Image.open(CARDS / f"{card_id}.webp").convert("RGBA")


def fit(text, maker, max_w, start, minimum=14):
    size = start
    while size > minimum and PROBE.textlength(text, font=maker(size)) > max_w:
        size -= 2
    return maker(size)


def wrap(text, font, max_w):
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if PROBE.textlength(trial, font=font) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    return lines + [cur] if cur else lines


def balanced(text, font, max_w):
    """Wrap into as few lines as possible, then even them out so no word is left alone."""
    lines = wrap(text, font, max_w)
    width = max_w
    while len(lines) > 1 and width > 300 and len(wrap(text, font, width - 20)) == len(lines):
        width -= 20
    return wrap(text, font, width)


def art_crop(card_id, size):
    """Fill `size` with the illustration part of a card."""
    sharp = ART / f"{card_id}.jpg"
    img = Image.open(sharp).convert("RGBA") if sharp.exists() else load_card(card_id)
    left, top, right, low = FOCUS.get(card_id, (0.117, 0.115, 0.883, 0.575))
    x0, y0, x1, y1 = img.width * left, img.height * top, img.width * right, img.height * low
    scale = max(size[0] / (x1 - x0), size[1] / (y1 - y0))
    cw, ch = size[0] / scale, size[1] / scale
    cx = (x0 + x1) / 2
    out = img.crop((round(cx - cw / 2), round(y0), round(cx + cw / 2), round(y0 + ch))).resize(size, Image.LANCZOS)
    return out if sharp.exists() else out.filter(ImageFilter.UnsharpMask(2, 70, 2))


def backdrop(card_id):
    """Darkened, blurred art behind the inner slides."""
    blurred = art_crop(card_id, (W, H)).filter(ImageFilter.GaussianBlur(11))
    return ImageEnhance.Brightness(blurred).enhance(0.42)


def paste_card(img, card_id, x, y, w, angle=0):
    card = load_card(card_id)
    h = round(w * card.height / card.width)
    card = card.resize((w, h), Image.LANCZOS)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=max(6, w // 24), fill=255)
    card.putalpha(mask)
    if angle:
        card = card.rotate(angle, expand=True, resample=Image.BICUBIC)
    pad = 70
    shadow = Image.new("RGBA", (card.width + 2 * pad, card.height + 2 * pad), (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 160), (pad, pad), card.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    left, top = round(x + w / 2 - card.width / 2), round(y + h / 2 - card.height / 2)
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    over.paste(shadow, (left - pad, top - pad + 16))
    img.alpha_composite(over)
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    over.paste(card, (left, top))
    img.alpha_composite(over)
    return h


def text(img, x, y, value, font, fill, center=False, **kw):
    if center:
        x = (W - PROBE.textlength(value, font=font)) / 2
    ImageDraw.Draw(img).text((x, y), value, font=font, fill=fill, **kw)


def box(img, rect, fill, radius=20):
    ImageDraw.Draw(img).rounded_rectangle(rect, radius=radius, fill=fill)


def slant(img, value, size, fill, y, outline=INK, stroke=10, x=None, plate=None, max_w=1010):
    """Tilted headline with a thick outline, or on a paper plate."""
    font = fit(value, anton, max_w - 60, size, 30)
    size = font.size
    w, h = int(PROBE.textlength(value, font=font)) + 60, int(size * 1.5)
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if plate:
        d.rectangle((6, int(size * 0.12), w - 6, int(size * 1.36)), fill=plate)
    d.text((30, 0), value, font=font, fill=fill, stroke_width=stroke, stroke_fill=outline)
    layer = layer.transform((w, h), Image.AFFINE, (1, 0.10, -0.05 * h, 0, 1, 0), resample=Image.BICUBIC)
    layer = layer.rotate(2.5, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(layer, ((W - layer.width) // 2 if x is None else x, y))


def pill(img, x, y, value, fill, color):
    font = mont(22, "ExtraBold")
    box(img, (x, y, x + PROBE.textlength(value, font=font) + 56, y + 58), fill, 29)
    text(img, x + 28, y + 16, value, font, color)


def footer(img, theme, last, cover=False):
    if cover:  # the fanned cards sit at the bottom, so the credits move to the top
        pill(img, 36, 36, "@optcgdeckbuilder", CREAM, INK)
        text(img, 700, 52, "Fan page, not affiliated with Bandai", mont(17), WHITE, stroke_width=2, stroke_fill=INK)
        pill(img, 892, 1262, "SWIPE >", theme, WHITE)
        return
    pill(img, 36, 1262, "@optcgdeckbuilder", CREAM, INK)
    text(img, 680 if last else 400, 1282, "Fan page, not affiliated with Bandai", mont(17), MUTED)
    if not last:
        pill(img, 892, 1262, "SWIPE >", theme, WHITE)


def headline(img, lines, theme):
    lines = lines if isinstance(lines, list) else [lines]
    if len(lines) == 1:
        slant(img, lines[0], 160, WHITE, 60, theme, 11)
    else:
        slant(img, lines[0], 124, WHITE, 24, theme, 11)
        slant(img, lines[1], 96, YELLOW, 180, INK, 8)


def captions(img, lines, top=1128):
    """The slide's bottom lines: a bold one on a paper strip, a small one under it."""
    if not lines:
        return
    font = fit(lines[0], lambda s: mont(s, "ExtraBold"), 960, 36)
    w = PROBE.textlength(lines[0], font=font) + 56
    box(img, ((W - w) / 2, top, (W + w) / 2, top + 66), CREAM, 14)
    text(img, W / 2, top + 33, lines[0], font, INK, anchor="mm")
    if len(lines) > 1:
        text(img, W / 2, top + 98, lines[1], fit(lines[1], mont, 1000, 26), WHITE, anchor="mm")


def hero(img, s, ctx):
    top = art_crop(ctx["art"], (W, 960))
    fade = Image.new("L", top.size, 255)
    d = ImageDraw.Draw(fade)
    for y in range(260):
        d.line((0, 700 + y, W, 700 + y), fill=255 - int(255 * y / 259))
    top.putalpha(fade)
    img.alpha_composite(top)

    lines = s["headline"] if isinstance(s["headline"], list) else [s["headline"]]
    bottom = s.get("bottom", [])
    kicker = bottom[0] if bottom else ""
    if ctx["new"]:
        kicker = "NEW " + kicker
    sub = bottom[1].upper() if len(bottom) > 1 else ""
    y = 610
    if kicker:
        slant(img, kicker, 52, INK, y, CREAM, 0, x=50, plate=CREAM, max_w=940)
    y += 74
    if len(lines) == 1:
        slant(img, lines[0], 190, WHITE, y, ctx["theme"], 12)
        for i, part in enumerate(balanced(sub, anton(60), 900)[:2]):
            slant(img, part, 60, YELLOW, y + 216 + i * 76, INK, 7)
    else:
        slant(img, lines[0], 134, WHITE, y - 6, ctx["theme"], 11)
        slant(img, lines[1], 134, WHITE, y + 128, ctx["theme"], 11)
        if sub:
            slant(img, sub, 52, YELLOW, y + 280, INK, 7)

    ids = [c for c in ctx["keys"] if c != s["card"]][:2]
    if len(ids) == 2:
        paste_card(img, ids[0], 262, 1118, 160, 9)
        paste_card(img, ids[1], 658, 1118, 160, -9)
    paste_card(img, s["card"], 450, 1102, 180)


def grid(img, s, ctx):
    cards = s["cards"]
    cols = 7 if len(cards) > 18 else 6 if len(cards) > 15 else 5 if len(cards) > 8 else 4
    rows = (len(cards) + cols - 1) // cols
    cw = min((1020 - 14 * (cols - 1)) // cols, int((760 - 20 * (rows - 1)) / rows / 1.397))
    ch = round(cw * 1.397)
    x0 = (W - cols * cw - (cols - 1) * 14) // 2
    y0 = 330 + max(0, (770 - rows * ch - (rows - 1) * 20) // 2)
    for i, (cid, n) in enumerate(cards):
        r, c = divmod(i, cols)
        x, y = x0 + c * (cw + 14), y0 + r * (ch + 20)
        paste_card(img, cid, x, y, cw)
        bw, bh = int(cw * 0.42), int(cw * 0.29)
        box(img, (x + cw - bw, y + ch - bh, x + cw + 4, y + ch + 4), YELLOW if i == 0 else CREAM, bh // 2)
        text(img, x + cw - bw / 2 + 2, y + ch - bh / 2 + 2, f"x{n}", anton(int(cw * 0.2)), INK, anchor="mm")
    captions(img, s.get("bottom", []))


def fan(img, s, ctx):
    ids = s["cards"]
    if len(ids) == 2:
        paste_card(img, ids[0], 80, 400, 430, 6)
        paste_card(img, ids[1], 570, 400, 430, -6)
    else:
        paste_card(img, ids[0], 40, 470, 370, 8)
        paste_card(img, ids[2], 670, 470, 370, -8)
        paste_card(img, ids[1], 325, 390, 430)
    captions(img, s.get("bottom", []))


def panel(img, s, ctx):
    rows = s["rows"]
    keys = ctx["keys"] or [s["card"]]
    # Set "thumbs" in the manifest when the default cards do not match the rows' text
    named = [ctx["names"].get(label.upper()) for label, _ in rows]
    thumbs = s.get("thumbs") or (named if all(named) else [s["card"], keys[0], keys[-1]])
    rh = min(290, 885 // len(rows))
    for i, (label, body) in enumerate(rows):
        y = 335 + i * rh
        box(img, (150, y + 8, 1044, y + rh - 12), CREAM, 24)
        paste_card(img, thumbs[i % len(thumbs)], 40, y + (rh - 279) // 2, 200, -4)
        text(img, 276, y + 16, label, anton(64), ctx["theme"])
        size = 30
        while size > 18 and len(wrap(body, mont(size), 740)) * (size + 8) > rh - 132:
            size -= 1
        for j, line in enumerate(wrap(body, mont(size), 740)):
            text(img, 276, y + 108 + j * (size + 8), line, mont(size), INK)
    captions(img, s.get("bottom", []))


def price(img, s, ctx):
    rows = s["rows"]
    rh = min(164, 770 // len(rows))
    for i, row in enumerate(rows):
        y = 340 + i * rh
        box(img, (40, y, 1040, y + rh - 14), CREAM, 22)
        tw = int((rh - 28) / 1.397)
        paste_card(img, row["card"], 60, y + 7, tw)
        x = 84 + tw
        price_font = fit(row["price"], anton, 290, 76, 40)
        room = 1010 - PROBE.textlength(row["price"], font=price_font) - x - 24
        text(img, x, y + rh * 0.3, row["name"], fit(row["name"], lambda z: mont(z, "Black"), room, 36), INK, anchor="lm")
        sub = row.get("sub", "")
        text(img, x, y + rh * 0.62, sub, fit(sub, mont, room, 23), (95, 90, 100), anchor="lm")
        text(img, 1012, y + (rh - 14) / 2, row["price"], price_font, RED if i == 0 else ctx["theme"], anchor="rm")
    bottom = s.get("bottom", [])
    if bottom and not bottom[0].startswith("FULL DECK"):
        captions(img, bottom, 1122)
        return
    if bottom:
        font = fit(bottom[0], anton, 940, 68)
        w = PROBE.textlength(bottom[0], font=font) + 70
        box(img, ((W - w) / 2, 1118, (W + w) / 2, 1210), RED, 24)
        text(img, W / 2, 1164, bottom[0], font, WHITE, anchor="mm")
    if len(bottom) > 1:
        text(img, W / 2, 1234, bottom[1], fit(bottom[1], mont, 1000, 22), WHITE, anchor="mm")


def tag(img, s, ctx):
    paste_card(img, s["card"], 46, 360, 500, -3)
    x = 590
    if s.get("kicker"):
        text(img, x, 392, s["kicker"], fit(s["kicker"], lambda z: mont(z, "ExtraBold"), 450, 34), WHITE)
    box(img, (x - 14, 452, 1044, 630), RED, 20)
    text(img, (x - 14 + 1044) / 2, 541, s["price"], fit(s["price"], anton, 430, 130, 50), WHITE, anchor="mm")
    lines = [part for line in s.get("lines", []) for part in wrap(line, mont(29), 410) + [""]][:-1]
    if lines:
        box(img, (x - 14, 660, 1044, 692 + 40 * len(lines)), CREAM, 20)
        for i, line in enumerate(lines):
            text(img, x + 6, 674 + i * 40, line, mont(29), INK)
    captions(img, s.get("bottom", []))


def versions(img, s, ctx):
    items = s["cards"]
    n = len(items)
    w = 310 if n == 3 else 390
    gap = (W - n * w) // (n + 1)
    for i, (cid, label, cost) in enumerate(items):
        x = gap + i * (w + gap)
        h = paste_card(img, cid, x, 370, w)
        y = 370 + h + 24
        box(img, (x, y, x + w, y + 146), CREAM, 20)
        text(img, x + w / 2, y + 36, label, fit(label, lambda z: mont(z, "ExtraBold"), w - 30, 30), INK, anchor="mm")
        text(img, x + w / 2, y + 98, cost, fit(cost, anton, w - 30, 76, 36), ctx["theme"], anchor="mm")
    captions(img, s.get("bottom", []), 1132)


def cta(img, s, ctx):
    paste_card(img, s["card"], 310, 390, 460, -4)
    if s.get("bottom"):
        slant(img, s["bottom"][0].upper(), 56, INK, 1128, CREAM, 0, plate=CREAM)


def scan(img, s, ctx):
    """App call to action: the post's card in a scanner frame with the app logo."""
    paste_card(img, s["card"], 310, 390, 460)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = 270, 355, 810, 1074
    for x, y, sx, sy in [(x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1)]:
        d.line((x, y, x + sx * 90, y), fill=WHITE, width=12)
        d.line((x, y, x, y + sy * 90), fill=WHITE, width=12)
    d.rectangle((258, 660, 822, 668), fill=YELLOW)
    logo = Image.open(KIT / "app-logo.png").convert("RGBA")
    logo.thumbnail((200, 200))
    img.alpha_composite(logo, (800, 930))
    bottom = s.get("bottom", [])
    if bottom:
        text(img, 0, 1092, bottom[0], fit(bottom[0], anton, 1000, 50), WHITE, center=True)
    if len(bottom) > 1:
        text(img, 0, 1160, bottom[1], mont(26), MUTED, center=True)
    badge = Image.open(KIT / "google-play-badge.png").convert("RGBA")
    badge.thumbnail((240, 58))
    img.alpha_composite(badge, ((W - badge.width) // 2, 1200))


LAYOUTS = {"hero": hero, "grid": grid, "fan": fan, "panel": panel, "price": price, "cta": cta, "tag": tag,
           "versions": versions, "scan": scan}


def context(spec):
    """What the whole carousel shares: theme colour, big art and key cards."""
    slides = spec["slides"]
    first = slides[0]
    bottom = first.get("bottom", [])
    colour = bottom[0].rsplit("·", 1)[-1].strip().split("/")[0] if bottom else ""
    keys = []
    names = {row["name"].upper(): row["card"] for s in slides if s["layout"] == "price" for row in s["rows"]}
    for s in slides:
        if s["layout"] == "fan":
            keys = s["cards"]
            break
        if s["layout"] == "price":
            keys = [row["card"] for row in s["rows"]]
    card = spec.get("art") or first.get("card") or spec["background"]
    alt = f"{card.split('_')[0]}_p1"
    if not spec.get("art") and (ART / f"{alt}.jpg").exists():
        card = alt
    # Only the OP-18 recommended decks are still "new"
    deck = bool(bottom) and bottom[0].startswith("OFFICIAL DECK")
    return {"theme": THEMES.get(colour, RED), "art": card, "keys": keys, "names": names,
            "new": deck and first.get("card", "").startswith("OP18-")}


def render(manifest_path):
    manifest_path = Path(manifest_path).resolve()
    spec = json.loads(manifest_path.read_text())
    out = manifest_path.parent / "media"
    out.mkdir(exist_ok=True)
    ctx = context(spec)
    back = backdrop(ctx["art"])
    total = len(spec["slides"])
    for i, s in enumerate(spec["slides"], 1):
        img = back.copy()
        if s["layout"] != "hero":
            headline(img, s["headline"], ctx["theme"])
        LAYOUTS[s["layout"]](img, s, ctx)
        footer(img, ctx["theme"], i == total, s["layout"] == "hero")
        img.convert("RGB").save(out / f"{i:02d}.jpg", quality=92, optimize=True)
    print(f"Rendered {total} slides to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/render_brandkit.py queue/<folder>/carousel.json")
    render(sys.argv[1])
