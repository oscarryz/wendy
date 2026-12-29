// index.html: what the family sees.
import assert from 'node:assert/strict';
import { browserTest, sleep } from './help/browser.mjs';
import { PAGE, markdown } from './help/album.mjs';

// edit.html writes what index.html shows, so it goes first.
const look = async p => { await p.edit(); await p.open('index.html'); await p.turned(); };
const LAST = Object.keys(PAGE).length - 1;

browserTest('index.html cannot change anything', async p => {
  await look(p);
  await p.album(); await p.go(PAGE.beside);
  assert.deepEqual(await p.run(() => [typeof save, typeof begin, document.querySelectorAll('.plus, .off, input, [contenteditable]').length]), ['undefined', 'undefined', 0]);
  await p.press('#stage .title', { times: 2 }); await p.type('x');
  assert.equal(await p.text('#stage .title'), 'Morning');
  assert.equal(await p.run(() => document.querySelector('#stage img').draggable), false);
  assert.equal(p.file('Summer/album.md'), markdown);
});

browserTest('every photo of every album loads', async p => {
  await look(p); await p.album();
  assert.deepEqual(await p.run(async () => {
    const broken = [];
    for (album of albums) for (at = 0; at < album.pages.length; at++) {
      draw();
      for (const i of document.querySelectorAll('#stage img')) await i.decode().catch(() => broken.push(i.src));
    }
    return broken;
  }), []);
});

browserTest('turning pages with keys, buttons and the edges of the window', async p => {
  await look(p); await p.album();
  const now = async () => { await p.turned(); return p.run(() => at); };
  assert.equal(await p.run(() => document.querySelector('.prev').hidden), true, 'nothing before the first page');
  await p.key('ArrowRight'); assert.equal(await now(), 1);
  await p.press('.next'); assert.equal(await now(), 2);
  await p.click(1436, 150); assert.equal(await now(), 3);
  await p.click(4, 760); assert.equal(await now(), 2);
  for (let i = 0; i < 3; i++) await p.key('ArrowRight');
  assert.equal(await now(), 5, 'three quick presses turn three pages');
});

browserTest('the music of an album starts with the first page turn, and stops on the cover', async p => {
  await look(p);
  const playing = () => p.run(() => audio.paused ? null : decodeURIComponent(audio.src).split('/').at(-1));
  await p.album(); assert.equal(await playing(), null);
  await p.key('ArrowRight'); await p.turned(); assert.equal(await playing(), 'a 1.wav');
  await p.run(() => { audio.onended(); }); await p.until(() => !audio.paused); assert.equal(await playing(), 'b.wav');
  await p.run(() => { audio.onended(); }); await p.until(() => !audio.paused); assert.equal(await playing(), 'a 1.wav', 'after the last song, the first');
  await p.press('.sound'); assert.equal(await playing(), null);
  await p.press('.sound'); assert.equal(await playing(), 'a 1.wav');
  await p.press('.home'); await p.until(() => !album); assert.equal(await playing(), null);
  await p.turned(); await p.album(1);
  assert.equal(await p.run(() => document.querySelector('.sound').hidden), true, 'no button without music');
});

browserTest('going back to the cover is as soft as turning a page', async p => {
  await look(p);
  for (const [how, act] of Object.entries({
    'next on the last page': () => document.querySelector('.next').click(),
    'the arrow key': () => dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })),
    '‹ Albums': () => document.querySelector('.home').click(),
  })) {
    await p.album(); await p.go(LAST);
    await p.run(`() => { (${act})(); }`);
    // How visible things are, frame by frame.
    const film = await p.run(async () => {
      const frames = [], end = performance.now() + 1300;
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        frames.push([album ? 'page' : 'cover', +getComputedStyle(document.querySelector(album ? '#stage' : '#cover')).opacity]);
      }
      return frames;
    });
    const change = film.findIndex(([what]) => what === 'cover');
    assert.ok(change > 0, how);
    assert.ok(film[change - 1][1] < 0.2, `${how}: the page has faded out`);
    assert.ok(film[change][1] < 0.3, `${how}: the cover starts faded`);
    assert.ok(new Set(film.slice(change).map(f => f[1])).size > 4, `${how}: and comes in little by little`);
    assert.equal(film.at(-1)[1], 1, how);
  }
});

browserTest('web addresses become links, and nothing else does', async p => {
  await p.open('index.html');
  const links = text => p.run(text => withLinks(text, true).filter(n => n !== '').map(n => typeof n === 'string' ? n : [n.textContent, n.getAttribute('href')]), text);
  const same = a => [a, a];
  for (const [text, want] of [
    ['see https://a.com/b/ today', ['see ', same('https://a.com/b/'), ' today']],
    ['Look at https://a.com.', ['Look at ', same('https://a.com'), '.']],
    ['(https://a.com/b).', ['(', same('https://a.com/b'), ').']],
    ['https://en.wikipedia.org/wiki/Mercury_(planet)', [same('https://en.wikipedia.org/wiki/Mercury_(planet)')]],
    ['[our trip](https://a.com/x), last year', [['our trip', 'https://a.com/x'], ', last year']],
    ['[a](https://a.com) and [b](https://b.com/c_(d))', [['a', 'https://a.com'], ' and ', ['b', 'https://b.com/c_(d)']]],
    ['[no](javascript:alert(1)) [no](img/a.jpg) a [b] (c)', ['[no](javascript:alert(1)) [no](img/a.jpg) a [b] (c)']],
  ]) assert.deepEqual(await links(text), want, text);
  assert.deepEqual(await p.run(() => { const n = el('p'); n.append(...withLinks('<img src=x> [<b>x</b>](https://a.com)', true)); return [n.children.length, n.textContent]; }), [1, '<img src=x> <b>x</b>'], 'HTML in the text stays text');
});

browserTest('links show as typed while writing', async p => {
  const typed = 'Here: [our trip](https://a.com/x) or https://b.com.';
  await p.edit(); await p.album(); await p.press('.plus'); await p.turned();
  await p.type('Links'); await p.key('Enter'); await p.type(typed); await p.key('Escape'); await p.saved();
  assert.deepEqual(await p.run(() => [...document.querySelectorAll('#stage a')].map(a => [a.textContent, a.href, a.target])), [['our trip', 'https://a.com/x', '_blank'], ['https://b.com', 'https://b.com/', '_blank']]);
  await p.press('#stage .title', { times: 2 });
  assert.deepEqual([await p.text('#stage .body'), await p.run(() => document.querySelectorAll('#stage a').length)], [typed, 0]);
  await p.type('!'); await p.key('Escape'); await p.saved();
  assert.ok(p.pages()[1].endsWith('\n\n' + typed));
  await p.press('.grid'); await p.until(() => !!document.querySelector('.all .now .body'));
  assert.deepEqual([await p.text('.all .now .body'), await p.run(() => document.querySelectorAll('.all a').length)], ['Here: our trip or https://b.com.', 0], 'only the words in "All pages"');
});
