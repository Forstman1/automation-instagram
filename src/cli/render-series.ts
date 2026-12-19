// Renders the recurring series carousels (Leader Spotlight, Beginner Basics, This or That).
// Output goes next to the manifest (media/). It never touches queue/ or publishing.
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';

const block = z.object({ label: z.string(), lines: z.array(z.string()).min(1) });
const base = {
  label: z.string(),
  headline: z.array(z.string()).min(1).max(3),
  line: z.string(),
};
const slideSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('hero'), art: z.array(z.string()).min(1).max(2), hint: z.string().default('SWIPE  →') }),
  z.object({ ...base, kind: z.literal('facts'), art: z.array(z.string()).length(1), tag: z.string().optional(), blocks: z.array(block).min(1).max(2) }),
  z.object({ ...base, kind: z.literal('steps'), steps: z.array(z.object({ title: z.string(), detail: z.string() })).min(2).max(5) }),
  z.object({ ...base, kind: z.literal('versus'), art: z.array(z.string()).length(2), names: z.tuple([z.string(), z.string()]), blocks: z.array(block).max(2).default([]) }),
  z.object({ ...base, kind: z.literal('cta'), body: z.array(z.string()).min(1).max(4), button: z.string(), art: z.array(z.string()).max(1).default([]), source: z.string().optional() }),
]);
const spec = z.object({
  logo: z.string(),
  series: z.string(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  handle: z.string(),
  slides: z.array(slideSchema).min(2).max(10),
});
type Slide = z.infer<typeof slideSchema>;

const { positionals } = parseArgs({ allowPositionals: true });
if (positionals.length !== 1) throw new Error('Usage: npm run render:series -- drafts/<series-id>/carousel.json');
const manifest = resolve(positionals[0]!);
const content = spec.parse(JSON.parse(await readFile(manifest, 'utf8')));
const directory = join(dirname(manifest), 'media');
const accent = content.accent;
const cream = '#fff3d8';
const light = '#f7f5ef';
const muted = '#aab5c4';

const esc = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function t(v: string, x: number, y: number, size: number, fill = light, weight = 700, extra = ''): string {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" ${extra}>${esc(v)}</text>`;
}
function wrap(v: string, size: number, width: number): string[] {
  const max = Math.max(8, Math.floor(width / (size * 0.6)));
  const out: string[] = []; let cur = '';
  for (const w of v.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length <= max) cur = (cur + ' ' + w).trim(); else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out;
}
function para(v: string, x: number, y: number, size: number, width: number, fill = light, weight = 700): string {
  return wrap(v, size, width).map((ln, i) => t(ln, x, y + i * Math.round(size * 1.3), size, fill, weight)).join('');
}
async function dataUri(path: string, w = 1000): Promise<string> {
  const png = await sharp(path).resize({ width: w, withoutEnlargement: true }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}
let n = 0;
function card(uri: string, x: number, y: number, w: number, angle = 0): string {
  const h = Math.round(w * 838 / 600); const id = `c${n++}`;
  return `<g transform="rotate(${angle} ${x + w / 2} ${y + h / 2})">
    <rect x="${x + 12}" y="${y + 18}" width="${w}" height="${h}" rx="${w * .05}" fill="#010711" opacity=".6"/>
    <rect x="${x - 8}" y="${y - 8}" width="${w + 16}" height="${h + 16}" rx="${w * .06}" fill="${accent}"/>
    <clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * .05}"/></clipPath>
    <image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>
  </g>`;
}
function panel(b: z.infer<typeof block>, x: number, y: number, w: number, h: number, size = 32): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="20" fill="#080e1c" opacity=".72"/>`
    + t(b.label, x + 28, y + 44, 22, accent, 800, 'letter-spacing="1.5"')
    + b.lines.map((ln, i) => para(ln, x + 28, y + 92 + i * 0, size, w - 56)).join('');
}
function headline(lines: string[], size: number): string {
  const fit = Math.min(size, Math.floor(970 / (Math.max(...lines.map((l) => l.length)) * 0.74)));
  return lines.map((l, i) => t(l.toUpperCase(), 55, 275 + i * (fit + 6), fit, cream, 900, 'letter-spacing="-1"')).join('');
}

async function render(slide: Slide, index: number, total: number, logo: string): Promise<Buffer> {
  const art = 'art' in slide ? await Promise.all(slide.art.map((p) => dataUri(resolve(dirname(manifest), p)))) : [];
  const hs = slide.headline.length === 1 ? 118 : slide.headline.length === 2 ? 104 : 86;
  const hEnd = 275 + (slide.headline.length - 1) * (hs + 6);
  let body = '';
  switch (slide.kind) {
    case 'hero':
      body = art.length === 1
        ? card(art[0]!, 300, 440, 460, -4)
        : card(art[0]!, 150, 460, 340, -8) + card(art[1]!, 580, 490, 340, 7);
      body += t(slide.hint, 1025, 1050, 26, accent, 800, 'text-anchor="end"');
      break;
    case 'facts':
      body = card(art[0]!, 60, 440, 410, -3)
        + (slide.tag ? `<rect x="520" y="400" width="${slide.tag.length * 15 + 44}" height="48" rx="24" fill="${accent}"/>` + t(slide.tag, 542, 433, 22, '#101827', 800) : '')
        + slide.blocks.map((b, i) => panel(b, 520, 470 + i * 290, 505, 260)).join('');
      break;
    case 'steps':
      body = slide.steps.map((s, i) => {
        const y = hEnd + 60 + i * 128;
        return `<rect x="55" y="${y}" width="970" height="112" rx="20" fill="#080e1c" opacity=".72"/>`
          + `<circle cx="118" cy="${y + 56}" r="38" fill="${accent}"/>` + t(String(i + 1), 118, y + 72, 46, '#101827', 900, 'text-anchor="middle"')
          + t(s.title.toUpperCase(), 180, y + 70, 48, light, 900)
          + t(s.detail, 1000, y + 66, 26, muted, 700, 'text-anchor="end"');
      }).join('');
      break;
    case 'versus':
      body = card(art[0]!, 80, 390, 400, -3) + card(art[1]!, 600, 390, 400, 3)
        + t('A', 280, 1010, 80, accent, 900, 'text-anchor="middle"') + t('B', 800, 1010, 80, accent, 900, 'text-anchor="middle"')
        + t(slide.names[0], 280, 1070, 26, light, 800, 'text-anchor="middle"') + t(slide.names[1], 800, 1070, 26, light, 800, 'text-anchor="middle"');
      if (slide.blocks.length) body = slide.blocks.map((b, i) => panel(b, 55, 470 + i * 290, 970, 250, 36)).join('');
      break;
    case 'cta':
      body = slide.body.map((ln, i) => t(ln, 55, hEnd + 90 + i * 56, 38, light, 700)).join('')
        + (art[0] ? card(art[0], 660, 430, 330, 5) : '')
        + `<rect x="180" y="950" width="720" height="110" rx="55" fill="${accent}"/>` + t(slide.button.toUpperCase(), 540, 1020, 52, '#101827', 900, 'text-anchor="middle"')
        + (slide.source ? t(slide.source, 55, 1092, 18, muted, 700) : '');
      break;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="ink" x2=".85" y2="1"><stop stop-color="#132548"/><stop offset=".55" stop-color="#0c1731"/><stop offset="1" stop-color="#090d19"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="${accent}" stop-opacity=".42"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#ink)"/>
  <ellipse cx="150" cy="200" rx="800" ry="520" fill="url(#glow)"/>
  <rect y="1110" width="1080" height="240" fill="#080e1c" opacity=".85"/>
  <path d="M0 1110H1080" stroke="${accent}" stroke-width="4"/>
  <path d="M55 128H1025" stroke="#fff" opacity=".22" stroke-width="2"/>
  <g font-family="DejaVu Sans, Arial, sans-serif">
    <image href="${logo}" x="55" y="38" width="72" height="72"/>
    ${t('OP TCG NEWS', 142, 86, 28, light, 800, 'letter-spacing="2"')}
    ${t(content.handle, 1025, 84, 22, muted, 700, 'text-anchor="end"')}
    ${t(slide.label, 55, 180, 24, accent, 800, 'letter-spacing="2.5"')}
    ${headline(slide.headline, hs)}
    ${body}
    ${wrap(slide.line, 38, 970).slice(0, 2).map((ln, i) => t(ln, 55, 1170 + i * 46, 38, light, 700)).join('')}
    ${t(`${content.series}  ·  Fan page, not affiliated with Bandai`, 55, 1306, 20, muted, 700)}
    ${t(`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, 1025, 1306, 22, muted, 700, 'text-anchor="end"')}
  </g></svg>`;
  return Buffer.from(svg);
}

const logo = await dataUri(resolve(dirname(manifest), content.logo), 300);
await mkdir(directory, { recursive: true });
for (const [i, slide] of content.slides.entries()) {
  const filename = `${String(i + 1).padStart(2, '0')}.jpg`;
  await sharp(await render(slide, i, content.slides.length, logo)).jpeg({ quality: 92, mozjpeg: true }).toFile(join(directory, filename));
  console.log(`Rendered ${filename}`);
}
