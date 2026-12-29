// Everything that changes an album. Only edit.html loads this file.
//
// While editing, an album also carries what its album.md looked like when last read or written:
//   disk   the exact text of the file, to notice if another program changed it
//   saved  the same pages as this program would write them, to know if there is anything new to save

const RW = { mode: 'readwrite' };
const SONG = /\.(mp3|m4a|aac|ogg|wav)$/i;
const CROSS = icon(16, 'M3 3l10 10M13 3L3 13');
const blank = () => ({ title: '', body: [], photos: [], side: 'center' });
const wordless = p => !p.title && !p.body.length;
const same = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

document.body.insertAdjacentHTML('beforeend', `
<div class="zone"></div>
<button class="ctl plus">${icon(24, 'M12 4v16M4 12h16')}</button>
<div class="whisper" role="status"></div>
<input type="file" accept="image/*,video/*" multiple hidden>`);

/* ---------- the folder ---------- */
const here = decodeURIComponent(location.pathname.replace(/[^/]*$/, ''));
let root = null;

// The browser can remember the folder between visits. Chrome still decides when to ask permission again.
function memory(mode, act) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('photo-albums', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('folders');
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('folders', mode);
      let r;
      t.oncomplete = () => { o.result.close(); ok(r?.result); };
      t.onerror = t.onabort = () => { o.result.close(); no(t.error); };
      try { r = act(t.objectStore('folders')); } catch (e) { no(e); }
    };
  });
}
async function folder(parts, create = false) {
  let d = root;
  for (const p of parts) d = await d.getDirectoryHandle(p, { create });
  return d;
}
async function read(...path) {
  try {
    const d = await folder(path.slice(0, -1));
    return await (await (await d.getFileHandle(path.at(-1))).getFile()).text();
  } catch (e) {
    if (e.name === 'NotFoundError') return null;
    throw e;
  }
}
async function write(path, data) {
  const d = await folder(path.slice(0, -1), true);
  const w = await (await d.getFileHandle(path.at(-1), { create: true })).createWritable();
  try { await w.write(data); } catch (e) { await w.abort().catch(() => {}); throw e; }
  await w.close();                                       // the old file is only replaced here, once all of the new one is written
}

/* ---------- starting ---------- */
function welcome(text, label, act) {
  $('.welcome')?.remove();
  const w = el('div', 'welcome'), b = el('button', '', { textContent: label });
  b.onclick = act;
  w.append(el('p', '', { textContent: text }), b);
  document.body.append(w);
}
async function begin() {
  if (!window.showDirectoryPicker) return welcome('Editing needs Chrome or Edge. You can still look at the albums here.', 'Look at the albums', () => location.href = 'index.html');
  root = await memory('readonly', s => s.get(here)).catch(() => null);
  if (!root) return choose();
  if (await root.queryPermission(RW) === 'granted') return enter();
  welcome(`Chrome will ask if this page can save changes in the folder “${folderName}”.`, 'Start editing', async () => {
    if (await root.requestPermission(RW) === 'granted') enter();
  });
}
function choose(text = `Choose the folder “${folderName}”, where this page lives, so your changes can be saved in it.`) {
  welcome(text, 'Choose the folder', async () => {
    let picked;
    try { picked = await showDirectoryPicker(RW); } catch (e) { if (e.name === 'AbortError') return; throw e; }
    const right = same(picked.name, folderName) && await picked.getFileHandle('edit.html').then(() => true, () => false);
    if (!right) return choose(`That was “${picked.name}”. This page lives in the folder “${folderName}”. Please choose that one.`);
    if (await picked.requestPermission(RW) !== 'granted') return;
    root = picked;
    await memory('readwrite', s => s.put(root, here)).catch(() => {});
    enter();
  });
}
async function enter() {
  try { apply(await readAll()); } catch (e) {
    console.error(e);
    return choose(e.name === 'NotFoundError' ? `The folder “${folderName}” seems to have moved. Choose it again to keep editing.` : undefined);
  }
  $('.welcome')?.remove();
  start({ title, albums });
  save(true);                                            // new folders, new songs and hand-made changes reach index.html
  if (!albums.length) addAlbum();
}

/* ---------- reading ---------- */
let coverText = '', copyText = null;

// Every folder is an album, except assets and names starting with a dot or an underscore.
const isAlbum = name => !/^[._]/.test(name) && !same(name, 'assets');

async function readAll() {
  const cover = await read('albums.md') ?? '', copy = await read('albums.js');
  const names = [];
  for await (const [name, h] of root.entries()) if (h.kind === 'directory' && isAlbum(name)) names.push(name);
  names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const { title, names: order } = coverFromMarkdown(cover), place = n => { const i = order.findIndex(o => same(o, n)); return i < 0 ? order.length : i; };
  names.sort((a, b) => place(a) - place(b));
  const list = [];
  for (const name of names) {
    const disk = await read(name, 'album.md'), pages = fromMarkdown(disk ?? ''), music = [];
    for await (const [f, h] of (await folder([name])).entries()) if (h.kind === 'file' && SONG.test(f) && !f.startsWith('.')) music.push(f);
    music.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    list.push({ name, music: music.map(fileUrl), pages, disk, saved: toMarkdown(pages) });
  }
  return { title, list, cover, copy };
}
function apply(now) {
  const { list, cover, copy } = now, open = album?.name;
  title = now.title; albums = list; showTitle(); coverText = cover; copyText = copy;
  if (!open) return;
  album = albums.find(a => same(a.name, open)) ?? null;
  if (album) { hooks.opening(album); at = Math.min(at, album.pages.length - 1); }
}
async function reload() {
  editing = false; failed = false;
  $('.all')?.remove(); $('.full')?.remove();
  apply(await readAll());
  if (album) fadeIn(); else toCover();
  save(true);
}
// Back from another program: pick up new folders, new songs, and files changed there.
let checking = false;
addEventListener('focus', async () => {
  if (!root || $('.welcome') || checking || !quiet()) return;
  checking = true;
  try {
    const v = version, now = await readAll();
    const print = (t, l) => JSON.stringify([t, l.map(a => [a.name, a.music, a.disk])]);
    if (quiet() && v === version && print(now.title, now.list) !== print(title, albums)) { apply(now); if (album) draw(); else toCover(); save(true); }
  } catch (e) { console.error(e); } finally { checking = false; }
});
const quiet = () => !editing && !saving && !failed && !busy && !$('.all') && !$('.full') && !$('.names .new') && !lifted;

/* ---------- saving ---------- */
let saving = null, again = false, failed = false, loud = false, busy = false, version = 0;

// Writes whatever changed. Calls that arrive while it is working are gathered into one more round.
function save(silent = false) {
  again = true; version++;
  loud ||= !silent;
  return saving ??= (async () => {
    try {
      while (again) { again = false; await writeChanges(); }
      if (loud || failed) whisper('Saved');
      failed = false;
    } catch (e) {
      failed = true;
      complain(e);
    } finally { saving = null; loud = false; }
  })();
}
async function writeChanges() {
  for (const a of [...albums]) {
    const text = toMarkdown(a.pages);
    if (text === a.saved) continue;
    if (await read(a.name, 'album.md') !== a.disk) throw Object.assign(new Error('changed elsewhere'), { album: a });
    await write([a.name, 'album.md'], text);
    a.disk = a.saved = text;
  }
  const cover = coverToMarkdown({ title, names: albums.map(a => a.name) });
  if (coverToMarkdown(coverFromMarkdown(coverText)) !== cover) { await write(['albums.md'], cover); coverText = cover; }
  const copy = toCopy(title, albums);
  if (copy !== copyText) { await write(['albums.js'], copy); copyText = copy; }
}
function complain(e) {
  console.error(e);
  if (e.album) {
    return whisper(`“${e.album.name}” was also changed in another program.`, {
      'Use that version': reload,
      'Keep mine': async () => { e.album.disk = await read(e.album.name, 'album.md'); save(); },
    }, true);
  }
  whisper('Not saved yet. Your changes are still here on the page.', {
    'Try again': async () => { if (await root.requestPermission(RW) === 'granted') save(); else complain(e); },
  }, true);
}
addEventListener('beforeunload', e => {
  if (editing && keepWords()) save(true);
  if (saving || failed || busy) e.preventDefault();      // Chrome asks before closing
});

/* ---------- short messages ---------- */
let hush;
function whisper(text, buttons = {}, stay = false) {
  const w = $('.whisper');
  w.textContent = text;
  for (const [label, act] of Object.entries(buttons)) {
    const b = el('button', '', { textContent: label });
    b.onclick = () => { w.classList.remove('on'); act(); };
    w.append(b);
  }
  w.classList.toggle('stay', stay);
  w.classList.add('on');
  clearTimeout(hush);
  if (!stay) hush = setTimeout(() => w.classList.remove('on'), Object.keys(buttons).length ? 7000 : 1500);
}
// An Undo no longer makes sense after leaving the album. A problem saving still does.
function dropUndo() { const w = $('.whisper'); if (w.querySelector('button') && !w.classList.contains('stay')) w.classList.remove('on'); }

/* ---------- writing ---------- */
let editing = false, wanted = null, typing = 0, started = '', opening = 0;
const wordsOf = p => JSON.stringify([p.title, p.body]);

function edit(show = 'both') {
  wanted = show;
  draw();
  wanted = null;
  editing = true;
}
function focusEnd(node) {
  if (!node) return;
  node.focus();
  const s = getSelection();
  s.selectAllChildren(node.lastElementChild || node);
  s.collapseToEnd();
}
function makeWritable(page, p) {
  document.execCommand('defaultParagraphSeparator', false, 'p');
  started = wordsOf(p);
  const h = page.querySelector('.title'), b = page.querySelector('.body');
  for (const [n, ghost, label] of [[h, 'Title', 'Title'], [b, 'Write something', 'Text']]) {
    n.contentEditable = 'true';
    n.dataset.ghost = ghost;
    n.setAttribute('role', 'textbox');
    n.setAttribute('aria-label', label);
  }
  const reveal = (n, cls) => { if (n.hidden) { n.hidden = false; page.classList.add(cls); } };
  const changed = () => {
    h.classList.toggle('empty', !h.textContent.trim());
    b.classList.toggle('empty', !b.textContent.trim());
    if (![...b.children].some(c => c.tagName === 'P')) {
      const text = b.textContent;
      b.replaceChildren(el('p', '', { textContent: text }));
      if (!text) b.firstChild.append(el('br'));
      if (document.activeElement === b) focusEnd(b);
    }
    markQuotes(b);
    page.querySelector('.ghost-photo')?.toggleAttribute('hidden', !!(h.textContent.trim() || b.textContent.trim()));
    clearTimeout(typing);                                // save after a pause, without leaving the text
    typing = setTimeout(() => { if (editing && page.isConnected && keepWords()) save(true); }, 700);
  };
  for (const n of [h, b]) {
    n.addEventListener('input', changed);
    n.addEventListener('focus', () => { editing = true; n.classList.add('on'); });
    n.addEventListener('blur', () => n.classList.remove('on'));
    n.addEventListener('beforeinput', e => { if (e.inputType.startsWith('format')) e.preventDefault(); });
    n.addEventListener('paste', e => {
      e.preventDefault();
      const t = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, n === h ? t.replace(/\s+/g, ' ') : t);
    });
  }
  h.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); reveal(b, 'b'); focusEnd(b); }
  });
  b.addEventListener('keydown', e => {
    if (e.key === 'Backspace' && !b.textContent.trim()) { e.preventDefault(); reveal(h, 't'); focusEnd(h); }
  });
  page.addEventListener('focusout', () => setTimeout(() => {
    if (page.isConnected && !page.contains(document.activeElement) && document.hasFocus()) leaveEditing();
  }));
}
// Copies the words on screen into the page. True if they are different from before.
function keepWords() {
  const p = album.pages[at], h = $('#stage .title'), b = $('#stage .body'), before = wordsOf(p);
  p.title = h.textContent.trim().replace(/\s+/g, ' ');
  p.body = [...b.children].flatMap(c => c.textContent.split('\n')).map(t => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
  return before !== wordsOf(p);
}
function leaveEditing() {
  if (!album || !editing) return;
  editing = false;
  clearTimeout(typing);
  keepWords();
  const news = wordsOf(album.pages[at]) !== started;
  draw();
  if (news) save();
}
$('#stage').addEventListener('mousedown', e => {
  if (e.target.closest('.off, .ghost-photo')) return e.preventDefault();     // keep writing while pressing these
  if (!editing || e.target.closest('.title, .body, video')) return;
  if (!e.target.closest('.photo')) e.preventDefault();
  document.activeElement.blur();
  leaveEditing();
});
// Double-click anywhere writes. Where you click, relative to the photo, is where the words go.
$('#stage').addEventListener('dblclick', e => {
  clearTimeout(opening);
  if (editing || busy || e.target.closest('.ghost-photo, video')) return;
  const p = album.pages[at], x = e.clientX, y = e.clientY;
  let focus = e.target.closest('.body') ? 'body' : e.target.closest('.title') ? 'title' : '', ask = focus || 'both';
  if (p.photos.length && !focus) {
    const rs = [...document.querySelectorAll('#stage .photo > :first-child')].map(m => m.getBoundingClientRect());
    const l = Math.min(...rs.map(r => r.left)), r = Math.max(...rs.map(r => r.right));
    const t = Math.min(...rs.map(r => r.top)), b = Math.max(...rs.map(r => r.bottom));
    const dx = Math.max(l - x, x - r, 0), dy = Math.max(t - y, y - b, 0);
    if (p.photos.length === 1 && wordless(p)) p.side = dx > dy ? (x < l ? 'right' : 'left') : 'center';
    if (stacked(p) && dy > 0) ask = focus = y < t ? 'title' : 'body';
  }
  edit(ask);
  const h = $('#stage .title'), b = $('#stage .body');
  if (!focus) focus = !wordless(p) && !stacked(p) && y >= b.getBoundingClientRect().top ? 'body' : 'title';
  const node = focus === 'body' ? b : h;
  focusEnd(node);
  const spot = document.caretRangeFromPoint?.(x, y);     // keep the caret where they clicked
  if (spot && node.contains(spot.startContainer)) { getSelection().removeAllRanges(); getSelection().addRange(spot); }
});

/* ---------- photos ---------- */

// Copies the file into the album's img folder and says where it is. The same photo twice is stored once.
async function store(a, file) {
  const img = await folder([a.name, 'img'], true), dot = file.name.lastIndexOf('.');
  const base = dot > 0 ? file.name.slice(0, dot) : file.name, ext = dot > 0 ? file.name.slice(dot) : '';
  for (let n = 1; ; n++) {
    const name = n === 1 ? file.name : `${base}-${n}${ext}`;
    const old = await img.getFileHandle(name).then(h => h.getFile(), e => { if (e.name !== 'NotFoundError') throw e; });
    if (old && !await sameBytes(old, file)) continue;
    if (!old) await write([a.name, 'img', name], file);
    return 'img/' + fileUrl(name);
  }
}
async function sameBytes(a, b) {
  if (a.size !== b.size) return false;
  const STEP = 8 << 20;
  for (let i = 0; i < a.size; i += STEP) {
    const [x, y] = await Promise.all([a, b].map(async f => new Uint8Array(await f.slice(i, i + STEP).arrayBuffer())));
    if (x.some((v, k) => v !== y[k])) return false;
  }
  return true;
}
const showable = file => VIDEO.test(file.name) ? true : createImageBitmap(file).then(b => { b.close(); return true; }, () => false);

async function addPhotos(files, side) {
  if (busy) return;
  const media = [...files].filter(f => /^(image|video)\//.test(f.type) || VIDEO.test(f.name) || /\.hei[cf]$/i.test(f.name));
  if (!media.length) return whisper('Only photos and videos can go on a page.');
  leaveEditing();
  busy = document.body.inert = true;
  whisper('Adding…', {}, true);
  const a = album, ready = [], odd = [];
  let trouble = null;
  try {
    for (const f of media) if (await showable(f)) ready.push(await store(a, f)); else odd.push(f.name);
  } catch (e) { trouble = e; }
  let p = a.pages[at], where = at;
  ready.forEach((file, k) => {
    if (p.photos.length === 2) { p = blank(); a.pages.splice(++where, 0, p); }
    if (!p.photos.length) { p.photos.push(file); p.side = side; }
    else if (k === 0 && side === 'left') p.photos.unshift(file);
    else p.photos.push(file);
  });
  busy = document.body.inert = false;
  $('.whisper').classList.remove('on');
  if (ready.length) { if (where !== at) go(where); else fadeIn(); await save(trouble || odd.length); }
  if (trouble) { console.error(trouble); whisper('A photo could not be copied into the album. Please try it again.', { OK: () => {} }, true); }
  else if (odd.length) whisper(`Chrome can’t show ${odd.join(', ')}. Save it as JPEG and try again.`, { OK: () => {} }, true);
}
$('input[type=file]').addEventListener('change', e => { addPhotos([...e.target.files], 'center'); e.target.value = ''; });
$('#stage').addEventListener('click', e => { if (e.target.closest('.ghost-photo')) $('input[type=file]').click(); });

// Takes a photo off the page. The file stays in the folder.
function removePhoto(i) {
  keepWords();
  const a = album, p = a.pages[at], was = at, side = p.side, [gone] = p.photos.splice(i, 1);
  if (p.photos.length === 1) p.side = 'center';          // the one that stays keeps its words above and below
  edit();
  focusEnd($('#stage .title'));
  save(true);
  whisper('Photo removed', { Undo: () => {
    leaveEditing();
    p.photos.splice(i, 0, gone); p.side = side;
    if (!a.pages.includes(p)) a.pages.splice(Math.min(was, a.pages.length), 0, p);
    at = a.pages.indexOf(p);
    fadeIn();
    save();
  } });
}

let held = null;                                         // photo being dragged across the page

// Left, middle or right third. With two photos to arrange, just left or right half.
const pair = () => album.pages[at].photos.length === (held === null ? 1 : 2);
function sideOf(e) {
  const f = e.clientX / innerWidth;
  return pair() ? (f < .5 ? 'left' : 'right') : f < 1 / 3 ? 'left' : f < 2 / 3 ? 'center' : 'right';
}
function tint(e) {
  const z = $('.zone');
  z.classList.toggle('on', !!e);
  if (!e) return;
  const w = pair() ? 50 : 100 / 3;
  z.style.width = w + '%';
  z.style.left = { left: 0, center: 100 / 3, right: 100 - w }[sideOf(e)] + '%';
}
const landable = e => album && !busy && !$('#stage').inert && !$('.all') && !$('.full') && !$('.welcome') && (held !== null || e.dataTransfer.types.includes('Files'));
$('#stage').addEventListener('dragstart', e => { held = e.target.dataset?.i ?? null; });
addEventListener('dragend', () => { held = null; tint(); });
addEventListener('dragover', e => { if (landable(e)) tint(e); });
addEventListener('dragleave', e => { if (!e.relatedTarget) tint(); });
addEventListener('drop', e => {
  tint();
  if (!landable(e)) return;
  const side = sideOf(e), p = album.pages[at];
  if (held === null) return addPhotos([...e.dataTransfer.files], side);
  leaveEditing();
  if (p.photos.length === 2) { if ((held === '0') !== (side === 'left')) p.photos.reverse(); }
  else p.side = side;
  held = null;
  fadeIn();
  save();
});

/* ---------- pages ---------- */
function newPage() {
  if (busy) return;
  leaveEditing();
  if (isBlank(album.pages[at])) return focusEnd($('.title'));
  album.pages.splice(at + 1, 0, blank());
  go(at + 1);
}
function removePage(p, i) {
  const a = album, old = at;
  a.pages.splice(i, 1);
  if (!a.pages.length) a.pages.push(blank());
  if (at > i || at >= a.pages.length) at = Math.max(0, at - 1);
  fillAll();
  save(true);
  whisper('Page removed', { Undo: () => {
    a.pages.splice(i, 0, p);
    a.pages = a.pages.filter(q => q === p || !isBlank(q));
    at = Math.min(old, a.pages.length - 1);
    if ($('.all')) fillAll(); else fadeIn();
    save();
  } });
}

/* ---------- rearranging: pages in the overview, albums on the cover ---------- */
let lifted = null;                                       // { list, item } being dragged
const unmark = (...cls) => document.querySelectorAll('.all li, .names > *').forEach(n => n.classList.remove(...cls));

function draggable(handle, node, list, item, after, done) {
  handle.draggable = true;
  handle.addEventListener('dragstart', e => {
    lifted = { list, item };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    node.classList.add('dragging');
  });
  handle.addEventListener('dragend', () => { lifted = null; unmark('before', 'after', 'dragging'); });
  node.addEventListener('dragover', e => {
    if (lifted?.list !== list) return;
    unmark('before', 'after');
    node.classList.add(after(e, node.getBoundingClientRect()) ? 'after' : 'before');
    e.stopPropagation(); e.preventDefault();
  });
  node.addEventListener('drop', e => {
    if (lifted?.list !== list) return;
    e.stopPropagation(); e.preventDefault();
    place(list.indexOf(item) + (after(e, node.getBoundingClientRect()) ? 1 : 0), done);
  });
}
function place(to, done) {
  const { list, item } = lifted, from = list.indexOf(item);
  lifted = null;
  unmark('before', 'after', 'dragging');
  if (to > from) to--;
  if (to === from) return;
  list.splice(from, 1);
  list.splice(to, 0, item);
  done();
  save();
}
// Dropping past the last name means the end.
$('#cover').addEventListener('dragover', () => {
  if (lifted?.list !== albums) return;
  unmark('before', 'after');
  [...document.querySelectorAll('.names > button')].at(-1).classList.add('after');
});
$('#cover').addEventListener('drop', () => { if (lifted?.list === albums) place(albums.length, drawCover); });

/* ---------- a new album ---------- */
function addAlbum() {
  drawCover(1);
  const add = el('div', 'new empty', { contentEditable: 'true' });
  add.dataset.ghost = 'Name';
  add.setAttribute('role', 'textbox');
  add.setAttribute('aria-label', 'Album name');
  let done = false;
  const finish = async keep => {
    if (done) return;
    done = true;
    // The name becomes a folder, so it can't have the characters folders don't allow.
    const name = add.textContent.trim().replace(/\s+/g, ' ').replace(/[\/\\:*?"<>|]/g, '-').replace(/^[._]+|\.+$/g, '').trim();
    add.remove();
    drawCover();
    if (!keep || !name) return;
    const old = albums.find(a => same(a.name, name));
    if (old) return openAlbum(old);
    if (!isAlbum(name)) return whisper(`“${name}” is used by the program. Please choose another name.`, { OK: () => {} }, true);
    try { await folder([name], true); } catch (e) {
      console.error(e);
      return whisper(`The folder “${name}” could not be made.`, { OK: () => {} }, true);
    }
    const a = { name, music: [], pages: [], disk: null, saved: '' };
    albums.push(a);
    openAlbum(a);
    save(true);
  };
  add.oninput = () => add.classList.toggle('empty', !add.textContent.trim());
  add.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') finish(false);
  };
  add.onpaste = e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); };
  add.onblur = () => { if (document.hasFocus()) finish(false); };
  $('.names').append(add);
  add.scrollIntoView({ block: 'nearest' });
  add.focus();
}
$('.plus').onclick = () => album ? newPage() : $('.names .new') ? $('.names .new').focus() : addAlbum();
function labelPlus(text) { $('.plus').title = text; $('.plus').setAttribute('aria-label', text); }
labelPlus('New album');

/* ---------- joining the viewer ---------- */
Object.assign(hooks, {
  drops: true,
  ask: p => wanted ?? (isBlank(p) ? 'both' : null),
  drawn(page, p) {
    const writing = wanted !== null;
    editing = false;
    if (writing || isBlank(p)) makeWritable(page, p);
    if (isBlank(p)) page.append(el('button', 'ghost-photo', { textContent: 'Drop a photo, or click to choose one' }));
    page.classList.toggle('writing', writing);
    page.querySelectorAll('.photo').forEach((f, i) => {
      if (f.firstChild.tagName === 'IMG') f.firstChild.draggable = true;
      if (!writing) return;
      const x = el('button', 'off', { innerHTML: CROSS, title: 'Remove photo', onclick: () => removePhoto(i) });
      x.setAttribute('aria-label', 'Remove photo');
      f.append(x);
    });
  },
  shown() { if (isBlank(album.pages[at])) focusEnd($('.title')); },
  leaving() { clearTimeout(opening); if (!busy) leaveEditing(); },
  tidy() {                                               // a page left empty goes away on its own
    if (!album) return false;
    if (album.pages.length < 2 || !isBlank(album.pages[at])) return false;
    album.pages.splice(at, 1);
    return true;
  },
  past: newPage,
  opening(a) { if (!a.pages.length) a.pages.push(blank()); labelPlus('New page'); },
  photo(i) {                                             // wait a beat: a second click means write, not zoom
    clearTimeout(opening);
    if (!editing) opening = setTimeout(() => showFull(i), 240);
  },
  thumb(li, p, i) {
    const x = el('button', 'drop', { innerHTML: CROSS, title: 'Remove page', onclick: () => removePage(p, i) });
    x.setAttribute('aria-label', 'Remove page');
    li.append(x);
    const current = album.pages[at];
    draggable(li.firstChild, li, album.pages, p, (e, r) => e.clientX > r.left + r.width / 2, () => { at = album.pages.indexOf(current); fillAll(); });
  },
  name(button, a) {
    labelPlus('New album');
    dropUndo();
    draggable(button, button, albums, a, (e, r) => e.clientY > r.top + r.height / 2, drawCover);
  },
  arrows: () => !busy && !$('.welcome') && !(document.activeElement?.isContentEditable && document.activeElement.textContent.trim()),
  escape() { if (editing) { document.activeElement.blur(); leaveEditing(); } },
});
