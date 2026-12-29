// Turns an album's pages into album.md and back.
//
//   # Title                    one title per page
//   Paragraphs of text         a blank line between them; quotes are written with >
//   ![right](img/photo.jpg)    left, right or center; two on the same line sit side by side
//   ---                        starts the next page

const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
// The same file always gets the same spelling, however it was typed: "img/my photo.jpg" -> "img/my%20photo.jpg".
const fileUrl = s => /^[a-z]+:/i.test(s) ? s
  : s.split('/').map(x => encodeURIComponent(decode(x)).replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))).join('/');

// Text that would mean something in Markdown gets a backslash, and loses it when read back.
const escapeText = t => t.replace(/^([#>!\-+*\\=]|\d+[.)])/, m => m.length > 1 ? m.slice(0, -1) + '\\' + m.slice(-1) : '\\' + m);
const unescapeText = t => t.replace(/^(\d+)\\([.)])/, '$1$2').replace(/^\\(?=[#>!\-+*\\=])/, '');

function toMarkdown(pages) {
  const parts = pages.filter(p => !isBlank(p)).map(p => {
    const words = p.title || p.body.length, q = quoted(p.body), body = [];
    p.body.forEach((t, i) => {
      if (q[i] && q[i - 1]) body[body.length - 1] += `\n>\n> ${t}`;
      else body.push(q[i] ? `> ${t}` : escapeText(t));
    });
    const side = p.photos.length === 1 && words ? p.side : '';
    const title = p.title ? [`# ${p.title}`] : [];
    const photos = p.photos.length ? [p.photos.map(f => `![${side}](${f})`).join(' ')] : [];
    // Written in the order you see it.
    return (stacked(p) ? [title, photos, body] : p.side === 'left' ? [photos, title, body] : [title, body, photos]).flat().join('\n\n');
  });
  return parts.length ? parts.join('\n\n---\n\n') + '\n' : '';
}

const PHOTO = /!\[([^\]]*)\]\(((?:[^()]|\([^()]*\))*)\)/g;

function fromMarkdown(md) {
  const pages = [];
  for (const chunk of md.replace(/\r\n?/g, '\n').split(/^[ \t]*-{3,}[ \t]*$/m)) {
    const p = { title: '', body: [], photos: [], side: 'center' };
    let word = '', wordsFirst = false, line = '', quote = [];
    const endLine = into => { if (line) into.push(line); line = ''; };
    const endQuote = () => {
      endLine(quote);
      if (quote.length) {                                // a quote without its marks gets them, so it still looks like one
        if (!quoted(quote).every(Boolean)) { quote[0] = '“' + quote[0]; quote[quote.length - 1] += '”'; }
        p.body.push(...quote);
      }
      quote = [];
    };
    let inQuote = false;
    for (const raw of [...chunk.split('\n'), '']) {
      const t = raw.trim(), isQuote = /^>/.test(t);
      if (inQuote && !isQuote) endQuote();
      if (!inQuote && isQuote) endLine(p.body);
      inQuote = isQuote;
      if (isQuote) {
        const s = t.slice(1).trim();
        if (s) line += (line ? ' ' : '') + s; else endLine(quote);
      } else if (!t) endLine(p.body);
      else if (/^!\[/.test(t) && !t.replace(PHOTO, '').trim()) {
        endLine(p.body);
        if (!p.photos.length) wordsFirst = !!(p.title || p.body.length);
        for (const [, w, f] of t.matchAll(PHOTO)) { p.photos.push(fileUrl(f.trim())); word ||= w.trim().toLowerCase(); }
      } else if (/^#{1,6}\s/.test(t)) {
        endLine(p.body);
        const s = t.replace(/^#+\s+/, '');
        if (p.title) p.body.push(s); else p.title = s;
      } else line += (line ? ' ' : '') + (line ? t : unescapeText(t));
    }
    // No word in the brackets? The photo goes on the side where it's written.
    if (p.photos.length === 1 && (p.title || p.body.length)) p.side = ['left', 'center', 'right'].includes(word) ? word : wordsFirst ? 'right' : 'left';
    const more = p.photos.splice(2);                     // a page holds two photos; any others get their own
    if (!isBlank(p)) pages.push(p);
    for (const f of more) pages.push({ title: '', body: [], photos: [f], side: 'center' });
  }
  return pages;
}

// albums.md: a title, if there is one, and the order of the albums on the cover.
const coverToMarkdown = ({ title, names }) => (title ? `# ${title}\n\n` : '') + names.map(n => `- [${n}](${fileUrl(n)}/album.md)\n`).join('');
const coverFromMarkdown = md => ({
  title: md.match(/^#[ \t]+(.*\S)/m)?.[1] ?? '',
  names: [...md.matchAll(/^\s*[-*+]\s+\[.*\]\((.*?)\/album\.md\)\s*$/gm)].map(m => decode(m[1])),
});

// albums.js: everything index.html shows, one page per line. A page opened from a folder can't read album.md by itself.
function toCopy(title, albums) {
  const shown = albums.map(a => ({ ...a, pages: a.pages.filter(p => !isBlank(p)) })).filter(a => a.pages.length);
  return '// Made by edit.html from the album.md files, so that index.html can show them. Changes made here are lost.\n'
    + `window.ALBUMS = { "title": ${JSON.stringify(title)}, "albums": [\n`
    + shown.map(a => `{ "name": ${JSON.stringify(a.name)}, "music": ${JSON.stringify(a.music)}, "pages": [\n`
      + a.pages.map(({ title, body, photos, side }) => '  ' + JSON.stringify({ title, body, photos, side })).join(',\n') + '\n] }').join(',\n')
    + '\n] };\n';
}
