// Writing, photos, pages and albums, with a real mouse and keyboard.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { browserTest, sleep } from './help/browser.mjs';
import { PAGE, photo } from './help/album.mjs';

const open = async (p, page = 0) => { await p.edit(); await p.album(); if (page) await p.go(page); };
const photosOf = p => p.run(() => album.pages[at].photos);
const sideOf = p => p.run(() => album.pages[at].side);
const focused = p => p.run(() => document.activeElement.className);

browserTest('double-click writes where you click', async p => {
  await open(p);
  for (const [where, slot, written] of [
    ['left', 'title', '# Hi\n\n![right](img/hill.png)'],
    ['right', 'title', '![left](img/hill.png)\n\n# Hi'],
    ['above', 'title', '# Hi\n\n![center](img/hill.png)'],
    ['below', 'body', '![center](img/hill.png)\n\nHi'],
  ]) {
    await p.run(i => Object.assign(album.pages[i], { title: '', body: [], side: 'center' }), PAGE.alone);
    await p.go(PAGE.alone);
    const b = await p.box('#stage img');
    const spot = { left: [(87 + b.left) / 2, 450], right: [(b.right + 1353) / 2, 450], above: [720, b.top / 2], below: [720, (b.bottom + 900) / 2] }[where];
    await p.click(...spot, 2);
    assert.match(await focused(p), new RegExp(`^${slot}\\b`), where);
    await p.type('Hi'); await p.key('Escape'); await p.saved();
    assert.equal(p.pages()[PAGE.alone], written, where);
  }
});

browserTest('a title above two photos', async p => {
  await open(p, PAGE.two);
  const b = await p.box('#stage img');
  await p.click(720, b.top / 2, 2); await p.type('Remember this trip'); await p.key('Escape'); await p.saved();
  assert.equal(p.pages()[PAGE.two], '# Remember this trip\n\n![](img/beach.png) ![](img/hill.png)');
});

browserTest('dropped photos are copied into the album', async p => {
  await open(p, PAGE.end);
  const mine = join(p.temp, 'my photo (1).png'), images = () => readdirSync(join(p.dir, 'Summer/img')).sort();
  writeFileSync(mine, photo(600, 400, [200, 60, 60]));
  await p.drop([mine], 300, 400); await p.turned();
  assert.equal(p.pages()[PAGE.end], '![left](img/my%20photo%20%281%29.png)\n\n# The end');
  assert.ok(readFileSync(join(p.dir, 'Summer/img/my photo (1).png')).equals(readFileSync(mine)));
  assert.ok(await p.run(async () => { const i = document.querySelector('#stage img'); await i.decode(); return i.naturalWidth === 600; }), 'and shown from there');

  const before = images();
  await p.drop([mine], 1200, 400); await p.turned();
  assert.deepEqual([images(), (await photosOf(p)).length], [before, 2], 'the same photo is not copied twice');

  mkdirSync(join(p.temp, 'other'));
  const other = join(p.temp, 'other', 'my photo (1).png');
  writeFileSync(other, photo(600, 400, [60, 60, 200]));
  await p.drop([other], 1200, 400); await p.turned();
  assert.ok(images().includes('my photo (1)-2.png'), 'another photo with the same name keeps both files');
  assert.deepEqual(await photosOf(p), ['img/my%20photo%20%281%29-2.png'], 'and a third photo starts a page');
});

browserTest('a photo Chrome cannot show is refused', async p => {
  await open(p, PAGE.end);
  const heic = join(p.temp, 'phone.heic');
  writeFileSync(heic, 'not a photo');
  await p.drop([heic], 700, 400);
  assert.match(await p.text('.whisper'), /^Chrome can’t show phone\.heic\. Save it as JPEG/);
  assert.deepEqual([p.has('Summer/img/phone.heic'), await photosOf(p)], [false, []]);
});

browserTest('× takes a photo off the page, never out of the folder', async p => {
  await open(p, PAGE.beside);
  assert.equal(await p.run(() => document.querySelectorAll('.off').length), 0, 'there is no × until you write');
  await p.press('#stage img', { times: 2 }); await sleep(300);
  await p.press('.off'); await p.saved();
  assert.equal(p.pages()[PAGE.beside], '# Morning');
  assert.ok(p.has('Summer/img/beach.png'));
  await p.press('.whisper button'); await p.saved();
  assert.equal(p.pages()[PAGE.beside], '# Morning\n\n![right](img/beach.png)', 'Undo');
});

browserTest('photos are dragged to the left, middle or right', async p => {
  await open(p, PAGE.left);
  for (const [x, side] of [[1240, 'right'], [720, 'center'], [200, 'left']]) {
    await p.drag(await p.middle('#stage img'), [x, 400]); await p.turned();
    assert.equal(await sideOf(p), side);
  }
  await p.go(PAGE.two);
  await p.drag(await p.middle('#stage img'), [1240, 400]); await p.turned();
  assert.equal(p.pages()[PAGE.two], '![](img/hill.png) ![](img/beach.png)');
});

browserTest('one click shows a photo in full, two clicks write', async p => {
  await open(p, PAGE.beside);
  await p.press('#stage img'); await sleep(400);
  assert.deepEqual(await p.run(() => [!!document.querySelector('.full'), document.querySelectorAll('.full button').length]), [true, 0]);
  await p.key('Escape');
  await p.press('#stage img', { times: 2 }); await sleep(400);
  assert.deepEqual(await p.run(() => [!!document.querySelector('.full'), editing]), [false, true]);
});

browserTest('next on the last page adds one', async p => {
  await open(p, PAGE.end);
  const count = () => p.run(() => [album.pages.length, at]), n = Object.keys(PAGE).length;
  await p.key('ArrowRight'); await p.turned();
  assert.deepEqual(await count(), [n + 1, n]);
  assert.match(await focused(p), /^title/, 'ready to write');
  await p.press('.next'); await p.turned();
  assert.deepEqual(await count(), [n + 1, n], 'an empty page is not followed by another');
  await p.type('One'); await p.press('.next'); await p.turned();
  await p.type('Two'); await p.press('.next'); await p.turned();
  await p.press('.home'); await p.until(() => !album); await p.turned(); await p.saved();
  assert.deepEqual(p.pages().slice(n), ['# One', '# Two'], 'the page left empty goes away');
  await p.album(); await p.go(n + 1);
  await p.run(() => { for (let i = 0; i < 3; i++) document.querySelector('.next').click(); }); await p.turned();
  assert.deepEqual(await count(), [n + 3, n + 2], 'three fast clicks add only one');
});

browserTest('+ adds a page after this one, which goes away if left empty', async p => {
  await open(p, PAGE.left);
  await p.press('.plus'); await p.turned();
  assert.deepEqual(await p.run(() => at), PAGE.left + 1);
  await p.key('ArrowRight'); await p.turned();
  assert.deepEqual(await p.run(() => [album.pages.length, at]), [Object.keys(PAGE).length, PAGE.left + 1]);
});

browserTest('pages are moved and removed in "All pages"', async p => {
  await open(p);
  const was = p.pages();
  await p.press('.grid'); await p.until(() => document.querySelectorAll('.thumb').length > 4);
  const to = await p.box('.thumb', 3);
  await p.drag(await p.middle('.thumb', 1), [to.right - 15, (to.top + to.bottom) / 2]);
  assert.deepEqual(p.pages().slice(0, 5), [was[0], was[2], was[3], was[1], was[4]]);
  await p.run(() => document.querySelector('.drop').click()); await p.saved();
  assert.equal(p.pages()[0], was[2]);
  await p.press('.whisper button'); await p.saved();
  assert.equal(p.pages()[0], was[0], 'Undo');
});

browserTest('albums are added and moved on the cover', async p => {
  await p.edit();
  const order = () => p.file('albums.md').match(/(?<=\[).*?(?=\])/g);
  const add = async name => { await p.press('.plus'); await p.type(name); await p.key('Enter'); await sleep(300); };
  await add('Greece: sea/sun'); await p.until(() => !!album); await p.saved();
  assert.deepEqual([p.has('Greece- sea-sun'), order()], [true, ['Summer', 'The garden', 'Greece- sea-sun']], 'the folder gets a name every computer allows');
  assert.doesNotMatch(p.file('albums.js'), /Greece/, 'an empty album is not shown to others');
  await p.turned(); await p.type('Greece'); await p.press('.home'); await p.until(() => !album); await p.turned(); await p.saved();
  assert.match(p.file('albums.js'), /Greece/);

  const first = await p.box('.names button');
  await p.drag(await p.middle('.names button', 2), [(first.left + first.right) / 2, first.bottom - 8]);
  assert.deepEqual(order(), ['Summer', 'Greece- sea-sun', 'The garden']);

  await add('SUMMER');
  assert.deepEqual(await p.run(() => [album.name, albums.length]), ['Summer', 3], 'a name that exists opens that album');
  await p.turned(); await p.press('.home'); await p.until(() => !album); await p.turned();
  await add('assets');
  assert.match(await p.text('.whisper'), /^“assets” is used by the program/);
  assert.equal(await p.run(() => albums.length), 3);
});
