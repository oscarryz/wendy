// Shows the albums. Nothing in this file can change them: that lives in editor.js, which only edit.html loads.
//
// An album is { name, music: [file], pages: [page] }, where name is its folder.
// A page is { title, body: [paragraph], photos: [file], side }. side says where a single photo goes:
// 'left' or 'right' of the words, or 'center' with the title above it and the text below.

const $ = s => document.querySelector(s);
const el = (tag, cls, props = {}) => Object.assign(document.createElement(tag), { className: cls || '' }, props);
const icon = (box, path) => `<svg viewBox="0 0 ${box} ${box}"><path d="${path}"/></svg>`;
const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
const FADE = 450;

const stacked = p => p.photos.length === 2 || (p.photos.length === 1 && p.side === 'center');
const isBlank = p => !p.title && !p.body.length && !p.photos.length;
const folderName = decodeURIComponent(location.pathname).split('/').at(-2);
const url = (a, file) => /^[a-z]+:/i.test(file) ? file : encodeURIComponent(a.name) + '/' + file;

// editor.js replaces these. Here they do nothing.
const hooks = {
  ask: () => null,            // which empty prompts to show on a page
  drawn: () => {},            // a page was drawn
  shown: () => {},            // a page faded in
  leaving: () => {},          // about to go somewhere else
  tidy: () => false,          // drop the current page if it was left empty
  past: () => leaveAlbum(),   // turning past the last page
  opening: () => {},          // an album is about to open
  photo: i => showFull(i),    // a photo was clicked
  thumb: () => {},            // a small page was added to the overview
  name: () => {},             // an album name was added to the cover
  arrows: () => true,         // may the arrow keys turn pages right now?
  escape: () => {},
};

let title = '', albums = [], album = null, at = 0, turning = 0;

document.body.insertAdjacentHTML('afterbegin', `
<main id="cover" class="cover"><div class="names"></div></main>
<main id="stage" class="stage" hidden></main>
<button class="ctl home" hidden title="Back to the albums">‹ Albums</button>
<button class="ctl sound" hidden></button>
<button class="ctl prev" hidden aria-label="Previous page">${icon(24, 'M15 5l-7 7 7 7')}</button>
<button class="ctl next" hidden aria-label="Next page">${icon(24, 'M9 5l7 7-7 7')}</button>
<button class="ctl grid" hidden aria-label="All pages" title="All pages">${icon(24, 'M4 5h7v5H4zM14 5h6v5h-6zM4 14h7v5H4zM14 14h6v5h-6z')}</button>
<audio></audio>`);

/* ---------- drawing a page ---------- */

// A quote is a paragraph, or several in a row, that opens and closes with quotation marks.
const OPEN = /^[“"«]/, CLOSE = /[”"»][.,!?…]?$/;
function quoted(body) {
  const q = body.map(() => false);
  for (let i = 0; i < body.length; i++) {
    if (!OPEN.test(body[i])) continue;
    const end = body.findIndex((t, j) => j >= i && t.length > 1 && CLOSE.test(t));
    if (end < 0) continue;
    q.fill(true, i, end + 1);
    i = end;
  }
  return q;
}
function markQuotes(body) {
  const ps = [...body.children], q = quoted(ps.map(p => p.textContent.trim()));
  ps.forEach((p, i) => p.className = q[i] ? (q[i + 1] ? 'q more' : 'q') : '');
}

// Web addresses become links, and so does [words](https://…).
const LINK = /\[([^[\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)|https?:\/\/[^\s<>"“”«»]+/g;
function withLinks(text, live) {
  const out = [];
  let from = 0;
  for (const m of text.matchAll(LINK)) {
    let [all, words, to] = m;
    if (!to) {                                           // the full stop after an address isn't part of it
      all = all.replace(/[.,;:!?…'’*\]]+$/, '');
      if (!all.includes('(')) all = all.replace(/\).*$/, '');
      words = to = all;
    }
    out.push(text.slice(from, m.index), live ? el('a', '', { href: to, textContent: words, target: '_blank', rel: 'noopener' }) : words);
    from = m.index + all.length;
  }
  return [...out, text.slice(from)];
}

// live: the page itself, not a small copy. ask: also draw the empty title and text, showing 'title', 'body' or 'both'.
function drawPage(p, { live = false, ask = null } = {}) {
  const stack = stacked(p), page = el('div', `page n${p.photos.length} ${stack ? 'stack' : p.side}`);
  let h, b;
  if (p.title || ask) h = el('h1', 'title' + (p.title ? '' : ' empty'), { textContent: p.title });
  if (p.body.length || ask) {
    b = el('div', 'body' + (p.body.length ? '' : ' empty'));
    b.append(...(p.body.length ? p.body : ['']).map(t => {
      const line = el('p', '', { textContent: t });
      if (!t) line.append(el('br'));
      return line;
    }));
    markQuotes(b);
    if (!ask) for (const line of b.children) line.replaceChildren(...withLinks(line.textContent, live));   // while writing, the text stays as typed
  }
  const photos = p.photos.map((file, i) => {
    const m = VIDEO.test(file)
      ? el('video', '', { src: url(album, file), controls: live, preload: 'metadata' })
      : el('img', '', { src: url(album, file), alt: '', loading: live ? 'eager' : 'lazy', decoding: 'async', draggable: false });
    m.dataset.i = i;
    const f = el('section', 'photo');
    f.append(m);
    return f;
  });
  if (stack) {
    if (h) h.hidden = !p.title && ask === 'body';
    if (b) b.hidden = !p.body.length && ask === 'title';
    page.classList.toggle('t', !!h && !h.hidden);
    page.classList.toggle('b', !!b && !b.hidden);
    page.append(...[h, ...photos, b].filter(Boolean));
  } else {
    if (h || b) {
      const words = el('div', 'words');
      words.append(...[h, b].filter(Boolean));
      page.classList.add('has-words');
      page.append(words);
    }
    page.append(...photos);
  }
  return page;
}

function draw() {
  const p = album.pages[at], page = drawPage(p, { live: true, ask: hooks.ask(p) });
  $('#stage').replaceChildren(page);
  hooks.drawn(page, p);
  $('.prev').hidden = at === 0;
  $('.next').style.setProperty('--bar', page.offsetWidth - page.clientWidth + 'px');   // leave the scrollbar free
}

/* ---------- moving around ---------- */
function show(s, on) { document.querySelectorAll(s).forEach(n => n.hidden = !on); }

function openAlbum(a) {
  album = a; at = 0;
  hooks.opening(a);
  show('#cover', false);
  show('#stage, .home, .next, .grid', true);
  stopMusic();
  show('.sound', a.music.length);
  fadeIn();
}
function toCover(soft = false) {
  hooks.leaving(); hooks.tidy(); stopMusic();
  turning++;
  album = null;
  show('#stage, .home, .sound, .prev, .next, .grid', false);
  $('#cover').classList.toggle('away', soft);            // still hidden here, so it starts out faded
  show('#cover', true);
  document.body.classList.remove('idle');
  drawCover();
  $('#cover').offsetWidth;
  $('#cover').classList.remove('away');
}
function fadeIn() {
  const s = $('#stage');
  s.classList.add('away');
  draw();
  s.offsetWidth;                                         // let the browser notice 'away' before removing it
  s.classList.remove('away');
  s.inert = false;
  hooks.shown();
}
function go(to) {
  hooks.leaving();
  if (to < 0) return;
  if (to >= album.pages.length) return hooks.past();
  if (hooks.tidy() && to > at) to--;
  at = to;
  playMusic();
  fadeOut(fadeIn);
}
function fadeOut(then) {
  const mine = ++turning;
  $('#stage').classList.add('away');
  $('#stage').inert = true;
  setTimeout(() => { if (mine === turning) then(); }, FADE);
}
// Back to the cover, as softly as a page turns.
function leaveAlbum() {
  hooks.leaving();
  fadeOut(() => toCover(true));
}

function showFull(i) {
  const file = album?.pages[at].photos[i];
  if (!file || $('.full')) return;
  const full = el('div', 'full');
  full.append(el('img', '', { src: url(album, file), alt: '' }));
  full.onclick = () => full.remove();
  document.body.append(full);
}
$('#stage').addEventListener('click', e => { if (e.target.matches('.photo img')) hooks.photo(+e.target.dataset.i); });

/* ---------- all pages ---------- */
function showAll() {
  hooks.leaving();
  if (hooks.tidy()) at = Math.max(0, at - 1);
  turning++;                                             // forget a page turn that is still on its way
  const all = el('div', 'all'), back = el('button', 'ctl home', { textContent: '‹ Back' });
  all.style.setProperty('--ratio', `${innerWidth} / ${innerHeight}`);
  back.onclick = closeAll;
  all.append(back, el('ol'));
  document.body.append(all);
  fillAll();
  $('.all .now')?.scrollIntoView({ block: 'center' });
}
function fillAll() {
  const list = $('.all ol');
  list.replaceChildren(...album.pages.map((p, i) => {
    const li = el('li', i === at ? 'now' : ''), t = el('button', 'thumb');
    t.setAttribute('aria-label', p.title || p.body[0] || `Page ${i + 1}`);
    t.append(drawPage(p));
    t.onclick = () => { at = i; closeAll(); };
    li.append(t);
    hooks.thumb(li, p, i);
    return li;
  }));
  const k = $('.thumb').clientWidth / innerWidth;
  list.querySelectorAll('.page').forEach(p => p.style.transform = `scale(${k})`);
}
function closeAll() { $('.all')?.remove(); fadeIn(); }

/* ---------- cover ---------- */

// One big line while it fits. After that, smaller names in columns of 8: 40 albums make 5 x 8.
function drawCover(extra = 0) {
  const names = $('.names'), n = albums.length + extra, room = innerHeight - 160;
  const big = n <= 8 && n * 90 <= room;
  const most = Math.min(5, Math.max(1, Math.floor(innerWidth / 180)));
  const cols = big ? 1 : Math.min(most, Math.ceil(n / 8));
  const rows = big ? n : Math.min(n, Math.max(8, Math.ceil(n / cols)));
  names.style.setProperty('--rows', Math.max(1, rows));
  names.style.setProperty('--cols', cols);
  names.style.setProperty('--row', (big ? 90 : Math.min(90, Math.max(60, room / 8))) + 'px');
  names.className = 'names ' + (big ? 'one' : 'many');
  names.replaceChildren(...albums.map(a => {
    const b = el('button', '', { textContent: a.name });
    b.onclick = () => openAlbum(a);
    hooks.name(b, a);
    return b;
  }));
}
addEventListener('resize', () => { if (!album && !$('.names .new')) drawCover(); });

/* ---------- music: every song in the album's folder, one after the other ---------- */
const audio = $('audio');
let song = 0, muted = false;
function playMusic() {
  if (!album.music.length || !audio.paused || muted) return;
  if (!audio.src) audio.src = url(album, album.music[song]);
  audio.play().catch(() => {});
}
function stopMusic() { audio.pause(); audio.removeAttribute('src'); song = 0; drawSound(); }
audio.onended = () => {
  song = (song + 1) % album.music.length;
  audio.src = url(album, album.music[song]);
  audio.play().catch(() => {});
};
function drawSound() {
  const b = $('.sound');
  b.innerHTML = icon(24, 'M4 10v4h4l5 4V6l-5 4z' + (muted ? 'M17 10l4 4M21 10l-4 4' : 'M16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11'));
  b.title = muted ? 'Music off' : 'Music on';
  b.setAttribute('aria-label', muted ? 'Turn music on' : 'Turn music off');
}
$('.sound').onclick = () => { muted = !muted; muted ? audio.pause() : playMusic(); drawSound(); };

/* ---------- controls ---------- */
const mouse = matchMedia('(hover: hover)');              // on a phone, the last thing touched would count as hovered
let sleep;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(sleep);
  sleep = setTimeout(() => { if (album && !$('.all') && !(mouse.matches && $('.ctl:hover'))) document.body.classList.add('idle'); }, 2200);
}
for (const ev of ['mousemove', 'mousedown', 'touchstart']) addEventListener(ev, wake, { passive: true });
addEventListener('mousedown', e => { if (e.target.closest('.ctl')) e.preventDefault(); });   // no outline after a mouse click
$('.home').onclick = leaveAlbum;
$('.prev').onclick = () => go(at - 1);
$('.next').onclick = () => go(at + 1);
$('.grid').onclick = showAll;

addEventListener('keydown', e => {
  if (e.key === 'Escape') return $('.full') ? $('.full').remove() : $('.all') ? closeAll() : hooks.escape();
  if (!album || $('.all') || !['ArrowLeft', 'ArrowRight'].includes(e.key) || e.metaKey || e.altKey || !hooks.arrows()) return;
  $('.full')?.remove();
  go(at + (e.key === 'ArrowRight' ? 1 : -1));
});

let touch = null;
addEventListener('touchstart', e => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
addEventListener('touchend', e => {
  if (!touch || !album || $('.all') || $('.full') || !hooks.arrows()) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(at + (dx < 0 ? 1 : -1));
}, { passive: true });

// A file dropped by accident would make the browser leave the album.
addEventListener('dragover', e => { e.preventDefault(); if (!hooks.drops) e.dataTransfer.dropEffect = 'none'; });
addEventListener('drop', e => e.preventDefault());

// The name in the browser tab: the title in albums.md, or else the folder's name.
function showTitle() { document.title = (title || folderName || 'Photo album') + (hooks.drops ? ' (editing)' : ''); }

function start(all = { title: '', albums: [] }) {
  ({ title, albums } = all);
  showTitle();
  toCover();
  wake();
  if (!albums.length && !hooks.drops) $('.names').replaceWith(el('p', 'note', { textContent: 'No albums yet. Open edit.html to add the first one.' }));
}
