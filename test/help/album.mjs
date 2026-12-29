// A small made-up album, with the program copied from src, as in a real one.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../src', import.meta.url));

// A PNG of one color, fading to dark at the bottom.
export function photo(width, height, [r, g, b]) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const light = 1 - 0.6 * y / height, start = y * (width * 3 + 1) + 1;
    for (let x = 0; x < width; x++) rows.set([r * light, g * light, b * light], start + x * 3);
  }
  const part = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
}
// Ten seconds of silence.
function song() {
  const rate = 8000, data = Buffer.alloc(rate * 10, 128), head = Buffer.alloc(44);
  head.write('RIFF'); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const long = Array(7).fill('It rained the whole morning, so we stayed in, made pancakes, and told the same three stories we always tell when it rains.').join('\n\n');

// One page of every kind. PAGE says which is which.
const summer = {
  title: '# Summer',
  beside: '# Morning\n\n![right](img/beach.png)',
  left: '![left](img/hill.png)\n\nWe walked all the way up, and nobody complained.',
  quote: '> “Are we there yet?”\n\n![right](img/tree.png)',
  two: '![](img/beach.png) ![](img/hill.png)',
  twoWords: '# Before and after\n\n![](img/beach.png) ![](img/tree.png)\n\nThe same place, ten years later.',
  middle: '# The lake\n\n![center](img/wide.png)\n\nNobody else was there.',
  alone: '![](img/hill.png)',
  long,
  longBeside: `![left](img/tree.png)\n\n${long}`,
  longMiddle: `# Rain\n\n![center](img/beach.png)\n\n${long}`,
  end: '# The end',
};
export const PAGE = Object.fromEntries(Object.keys(summer).map((k, i) => [k, i]));
export const markdown = Object.values(summer).join('\n\n---\n\n') + '\n';

export function putProgram(dir) {
  mkdirSync(dir, { recursive: true });
  for (const f of ['index.html', 'edit.html', 'assets']) cpSync(join(src, f), join(dir, f), { recursive: true });
}
export function makeAlbum(dir) {
  putProgram(dir);
  for (const d of ['Summer/img', 'The garden/img']) mkdirSync(join(dir, d), { recursive: true });
  const files = {
    'albums.md': '# Our trips\n\n- [Summer](Summer/album.md)\n- [The garden](The%20garden/album.md)\n',
    'Summer/album.md': markdown,
    'Summer/b.wav': song(), 'Summer/a 1.wav': song(),
    'Summer/img/beach.png': photo(1200, 800, [240, 190, 120]),
    'Summer/img/hill.png': photo(1200, 900, [110, 170, 110]),
    'Summer/img/tree.png': photo(800, 1200, [80, 130, 160]),
    'Summer/img/wide.png': photo(2400, 600, [120, 160, 220]),
    'The garden/album.md': '# The garden\n\n---\n\n![left](img/rose.png)\n\nThe first rose.\n',
    'The garden/img/rose.png': photo(900, 900, [220, 90, 110]),
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
}
