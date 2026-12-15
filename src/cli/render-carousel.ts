import { readFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';

const block = z.object({ label: z.string(), lines: z.array(z.string()).min(1) });
const fields = {
  label: z.string(),
  headline: z.array(z.string()).min(1).max(2),
};
const singleArt = z.tuple([z.string()]);
const doubleArt = z.tuple([z.string(), z.string()]);
const twoBlocks = z.tuple([block, block]);
const brandNewsSlide = z.object({
  ...fields,
  layout: z.literal('brand-news'),
  kind: z.enum(['cover', 'details', 'showcase']),
  headline: z.array(z.string()).min(1).max(4),
  art: z.array(z.string()).min(1).max(3),
  blocks: z.array(block).max(2),
  line: z.string(),
});
const spec = z.object({
  logo: z.string(),
  series: z.string(),
  slides: z.array(z.discriminatedUnion('layout', [
    brandNewsSlide,
    z.object({ ...fields, headline: z.array(z.string()).min(1).max(4), layout: z.literal('news'), art: singleArt, blocks: z.array(block).max(2), line: z.string() }),
    z.object({ ...fields, layout: z.literal('cover'), art: doubleArt, line: z.string(), note: z.string() }),
    z.object({ ...fields, layout: z.literal('feature'), art: singleArt, blocks: twoBlocks, line: z.string() }),
    z.object({ ...fields, layout: z.literal('compare'), art: doubleArt, blocks: twoBlocks }),
    z.object({ ...fields, layout: z.literal('release'), art: singleArt, blocks: twoBlocks, line: z.string() }),
  ])).min(2).max(10),
});

const { positionals } = parseArgs({ allowPositionals: true });
if (positionals.length !== 1) throw new Error('Usage: npm run render:carousel -- queue/<post-id>/carousel.json');
const manifest = resolve(positionals[0]!);
const content = spec.parse(JSON.parse(await readFile(manifest, 'utf8')));
const directory = join(dirname(manifest), 'media');

const cream = '#fff3d8';
const gold = '#ffc863';
const muted = '#d5e3ef';

function escapeXml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function text(value: string, x: number, y: number, size: number, fill = cream, weight = 700, spacing = 0): string {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}">${escapeXml(value)}</text>`;
}

const imageCache = new Map<string, string>();
async function image(path: string, trim = false): Promise<string> {
  const key = JSON.stringify([path, trim]);
  const cached = imageCache.get(key);
  if (cached) return cached;
  const input = sharp(path);
  if (trim) input.trim();
  const png = await input.resize({ width: 1000, withoutEnlargement: true }).png().toBuffer();
  const uri = `data:image/png;base64,${png.toString('base64')}`;
  imageCache.set(key, uri);
  return uri;
}

function artwork(uri: string, x: number, y: number, w: number, h: number): string {
  return `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
}

function card(uri: string, x: number, y: number, w: number, h: number, angle = 0): string {
  return `<g transform="rotate(${angle} ${x+w/2} ${y+h/2})">
    <rect x="${x+10}" y="${y+16}" width="${w}" height="${h}" rx="15" fill="#010711" opacity=".66"/>
    <rect x="${x-3}" y="${y-3}" width="${w+6}" height="${h+6}" rx="15" fill="${gold}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="13" fill="#101522"/>
    ${artwork(uri,x,y,w,h)}
  </g>`;
}

function copyBlock(value: z.infer<typeof block>, x: number, y: number, size = 32): string {
  return text(value.label, x, y, 23, gold, 800, 1.35) +
    value.lines.map((line, index) => text(line, x, y + 53 + index * (size + 12), size, cream, 700)).join('');
}

function brandText(value: string, x: number, y: number, size: number, width: number, options = ''): string {
  const fittedSize = Math.min(size, Math.floor(width / (Math.max(value.length, 1) * .74)));
  return `<text x="${x}" y="${y}" font-size="${fittedSize}" ${options}>${escapeXml(value)}</text>`;
}

async function renderBrandNews(slide: z.infer<typeof brandNewsSlide>, logo: string, number: number, total: number) {
  const paths = slide.art.map((path) => resolve(dirname(manifest), path));
  const [art, blurred] = await Promise.all([
    Promise.all(paths.map((path) => image(path))),
    sharp(paths[1] ?? paths[0]!).resize(1080, 1350, { fit: 'cover' })
      .flatten({ background: '#7f261e' }).blur(24).jpeg().toBuffer(),
  ]);
  const background = `data:image/jpeg;base64,${blurred.toString('base64')}`;
  const primary = art[0]!;
  const frame = (uri: string, x: number, y: number, width: number, height: number, rotation: number) =>
    `<g transform="rotate(${rotation} ${x + width / 2} ${y + height / 2})">
      <rect x="${x + 11}" y="${y + 15}" width="${width}" height="${height}" rx="22" fill="#2c0700" opacity=".48"/>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="22" fill="#fff0ca"/>
      <clipPath id="frame-${x}"><rect x="${x + 10}" y="${y + 10}" width="${width - 20}" height="${height - 20}" rx="13"/></clipPath>
      <image href="${uri}" x="${x + 10}" y="${y + 10}" width="${width - 20}" height="${height - 20}"
        preserveAspectRatio="xMidYMid slice" clip-path="url(#frame-${x})"/>
    </g>`;
  const titleSize = slide.headline.length === 1 ? 103 : Math.floor(156 / slide.headline.length);
  const title = slide.headline.map((line, index) => brandText(
    line.toUpperCase(), 540, 246 + (index - (slide.headline.length - 1) / 2) * (titleSize + 3),
    titleSize, 1000, 'text-anchor="middle" font-weight="900" letter-spacing="-1"',
  )).join('');
  const facts = (x: number, y: number, width: number, size: number, step: number) =>
    slide.blocks.map(({ label, lines }, index) =>
      brandText(label, x, y + index * step, 26, width, 'font-weight="800" letter-spacing="1"')
      + lines.map((line, row) => brandText(line, x, y + index * step + 62 + row * 43, size, width, 'font-weight="900"')).join(''),
    ).join('');
  const hint = number === total ? 'SOURCE · BANDAI PRODUCT PAGE'
    : slide.kind === 'cover' ? 'SWIPE FOR DETAILS  →' : 'SWIPE FOR MORE  →';
  let body: string;
  let footer = slide.line;
  switch (slide.kind) {
    case 'cover':
      body = `<g clip-path="url(#hero)">
        <image href="${primary}" x="365" y="248" width="805" height="1080" preserveAspectRatio="xMidYMid slice"/>
        <rect y="330" width="1080" height="756" fill="url(#shade)"/>
      </g>${frame(primary, 125, 409, 415, 586, -10)}`;
      break;
    case 'details':
      body = frame(primary, 65, 389, 428, 620, -3)
        + '<rect x="545" y="385" width="478" height="642" rx="16" fill="#ffedbc" stroke="#fff6da" stroke-width="5"/>'
        + `<g fill="#421813">${facts(583, 461, 404, 59, 306)}</g>`;
      break;
    case 'showcase': {
      const [product, left, right] = art;
      body = left && right
        ? frame(left, 124, 432, 337, 483, -11) + frame(right, 619, 430, 337, 483, 11)
          + artwork(product!, 340, 385, 400, 561)
        : frame(left ?? product!, 265, 382, 550, 590, -4);
      footer = slide.blocks.map(({ lines }) => lines.join('  ·  ')).join('  ·  ') || footer;
      break;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350">
  <defs>
    <linearGradient id="gold" x2="1" y2="1"><stop stop-color="#69351c"/><stop offset=".52" stop-color="#bd792f"/><stop offset="1" stop-color="#864719"/></linearGradient>
    <linearGradient id="shade"><stop stop-color="#6c291d" stop-opacity=".68"/><stop offset="1" stop-color="#611809" stop-opacity=".06"/></linearGradient>
    <radialGradient id="fire"><stop stop-color="#ffd498" stop-opacity=".27"/><stop offset="1" stop-color="#581a15" stop-opacity=".47"/></radialGradient>
    <clipPath id="hero"><rect y="330" width="1080" height="756"/></clipPath>
  </defs>
  <image href="${background}" width="1080" height="1350"/>
  <rect width="1080" height="1350" fill="url(#fire)"/>
  <rect width="1080" height="330" fill="url(#gold)" opacity=".94"/>
  <path d="M0 111H1080 M0 329H1080 M0 1086H1080" stroke="#ffe5a2" stroke-width="8" opacity=".83"/>
  <g fill="#fff9ed" font-family="DejaVu Sans, Arial, sans-serif">
    ${artwork(logo, 309, 15, 77, 77)}
    ${brandText('OP TCG NEWS', 405, 68, 45, 490, 'font-weight="700" letter-spacing="2"')}
    ${brandText(slide.label, 540, 150, 25, 940, 'text-anchor="middle" font-weight="800" letter-spacing="3"')}
    ${title}
    ${body}
    <rect y="1090" width="1080" height="260" fill="url(#gold)" opacity=".96"/>
    ${brandText(footer, 55, 1187, 40, 970, 'font-weight="800"')}
    ${brandText(hint, 55, 1282, 29, 800, 'font-weight="800" letter-spacing="2"')}
    ${brandText(`${String(number).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, 1023, 1282, 25, 140, 'text-anchor="end" font-weight="800"')}
  </g></svg>`;
  return Buffer.from(svg);
}

const logo = await image(content.logo);
await mkdir(directory, { recursive: true });
for (const [index, slide] of content.slides.entries()) {
  const filename = `${String(index + 1).padStart(2, '0')}.jpg`;
  if (slide.layout === 'brand-news') {
    const svg = await renderBrandNews(slide, logo, index + 1, content.slides.length);
    await sharp(svg).jpeg({ quality: 92, mozjpeg: true }).toFile(join(directory, filename));
    console.log(`Rendered ${filename}`);
    continue;
  }
  const [first, second] = await Promise.all(slide.art.map((path) => image(slide.layout === 'news' ? resolve(dirname(manifest), path) : path, slide.layout === 'release')));
  const isCover = slide.layout === 'cover';
  const headlineSize = isCover ? 137 : Math.min(77, Math.floor(1520 / Math.max(...slide.headline.map((line) => line.length))));
  const headlineStep = slide.layout === 'news' ? 58 : 133;
  const headlines = slide.headline.map((line, row) =>
    text(line, 67, (isCover ? 306 : 274) + row * headlineStep, headlineSize, cream, 900, isCover ? -5 : -2),
  ).join('');
  let body: string;
  switch (slide.layout) {
    case 'news': {
      const hasDetails = slide.blocks.length > 0;
      body = artwork(first!, hasDetails ? 68 : 145, hasDetails ? 390 : 500,
        hasDetails ? 433 : 790, hasDetails ? 535 : 525)
        + slide.blocks.map((value, index) => copyBlock(value, 554, 448 + 265 * index, 26)).join('')
        + text(slide.line, 67, 1164, 37);
      break;
    }
    case 'cover':
      body = card(first!, 145, 529, 350, 490, -12) +
        card(second!, 491, 473, 410, 574, 10) +
        text(slide.line, 67, 1164, 52) + text(slide.note, 69, 1227, 25, gold, 800, 2);
      break;
    case 'feature':
      body = card(first!, 69, 381, 410, 574, -3) +
        copyBlock(slide.blocks[0], 539, 456, 34) +
        '<path d="M539 640H1003" stroke="#456582"/>' +
        copyBlock(slide.blocks[1], 539, 717, 34) +
        text(slide.line, 67, 1158, 44);
      break;
    case 'compare':
      body = card(first!, 124, 349, 345, 483, -4) +
        card(second!, 611, 349, 345, 483, 4) +
        copyBlock(slide.blocks[0], 78, 955, 32) +
        copyBlock(slide.blocks[1], 551, 955, 31);
      break;
    case 'release':
      body = artwork(first!, 67, 324, 434, 691) +
        text(slide.blocks[0].label, 543, 453, 23, gold, 800, 1.35) +
        text(slide.blocks[0].lines[0]!, 543, 556, 77) +
        '<path d="M543 663H1003" stroke="#456582"/>' +
        copyBlock(slide.blocks[1], 543, 728, 34) +
        text(slide.line, 67, 1158, 49);
      break;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="ink" x2=".85" y2="1"><stop stop-color="#132548"/><stop offset=".55" stop-color="#0c1731"/><stop offset="1" stop-color="#090d19"/></linearGradient>
    <radialGradient id="warm"><stop stop-color="#c76a29" stop-opacity=".85"/><stop offset="1" stop-color="#9c3d19" stop-opacity="0"/></radialGradient>
    <radialGradient id="cold"><stop stop-color="#226db1" stop-opacity=".7"/><stop offset="1" stop-color="#173d80" stop-opacity="0"/></radialGradient>
    <pattern id="hatch" width="14" height="14" patternTransform="rotate(42)" patternUnits="userSpaceOnUse"><path d="M0 0V14" stroke="#ffe6b1" opacity=".09" stroke-width="3"/></pattern>
  </defs>
  <rect width="1080" height="1350" fill="url(#ink)"/>
  <ellipse cx="180" cy="358" rx="850" ry="588" fill="url(#warm)"/>
  <ellipse cx="850" cy="732" rx="640" ry="770" fill="url(#cold)"/>
  <path d="M1080 28V1350H130Z" fill="url(#hatch)"/>
  <g fill="none" stroke="#ffce72" opacity=".26">
    <circle cx="783" cy="669" r="435"/><circle cx="783" cy="669" r="470"/>
    <path d="M-30 896L1080 241M-30 928L1080 274M634 0L1080 236"/>
  </g>
  <rect x="0" y="1080" width="1080" height="270" fill="#0a1122" opacity=".8"/>
  <path d="M67 117H1013 M67 1277H1013" stroke="#ffc863" opacity=".66"/>
  <path d="M0 1079H1080" stroke="#ffc863" opacity=".63"/>
  <g font-family="DejaVu Sans, Arial, sans-serif">
    ${artwork(logo, 65, 29, 61, 61)}
    ${text('OP TCG NEWS', 141, 70, 30, cream, 800, 2)}
    ${text(slide.label, 69, 174, 25, gold, 800, 2.5)}
    ${headlines}
    ${body}
    ${text(content.series, 69, 1318, 21, muted, 700, 2)}
    ${text(`${String(index + 1).padStart(2, '0')} / ${String(content.slides.length).padStart(2, '0')}`, 914, 1318, 20, muted, 700, 1)}
  </g>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 92, mozjpeg: true }).toFile(join(directory, filename));
  console.log(`Rendered ${filename}`);
}
