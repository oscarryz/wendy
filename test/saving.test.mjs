// Everything reaches the disk, nothing is overwritten without asking, and problems are said out loud.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { browserTest, sleep } from './help/browser.mjs';
import { PAGE, markdown, putProgram } from './help/album.mjs';

const shown = p => p.run(() => ALBUMS.albums.map(a => [a.name, a.pages.length]));
// Types at the end of the title on the page.
async function addToTitle(p, text) {
  await p.press('#stage .title', { times: 2 });
  await p.run(() => focusEnd(document.querySelector('#stage .title')));
  await p.type(text);
}

browserTest('asks for the folder by name, and refuses another one', async p => {
  await p.open('edit.html');
  await p.until(() => !!document.querySelector('.welcome'));
  assert.match(await p.text('.welcome p'), /^Choose the folder “Our álbum”/);
  mkdirSync(join(p.temp, 'Photos'));
  await p.lend(join(p.temp, 'Photos'));
  await p.press('.welcome button');
  await p.until(() => document.querySelector('.welcome p').textContent.startsWith('That was “Photos”.'));
  assert.deepEqual(readdirSync(join(p.temp, 'Photos')), []);
});

browserTest('opening edit.html makes the copy for index.html, and changes nothing else', async p => {
  await p.edit();
  assert.equal(p.file('Summer/album.md'), markdown);
  const copy = p.file('albums.js');
  await p.edit();
  assert.equal(p.file('albums.js'), copy);
  await p.open('index.html');
  assert.deepEqual(await shown(p), [['Summer', Object.keys(PAGE).length], ['The garden', 2]]);
  assert.equal(await p.run(() => document.title), 'Our trips');
});

browserTest('a changed title is saved in album.md and in the copy, and nowhere else', async p => {
  await p.edit(); await p.album(); await p.go(PAGE.beside);
  await addToTitle(p, ' at the beach'); await p.key('Escape'); await p.saved();
  assert.equal(p.file('Summer/album.md'), markdown.replace('# Morning', '# Morning at the beach'));
  assert.deepEqual([...new Set(p.disk.written)], [join('Summer', 'album.md'), 'albums.js']);
  await p.open('index.html');
  assert.equal(await p.run(i => ALBUMS.albums[0].pages[i].title, PAGE.beside), 'Morning at the beach');
});

browserTest('typing is saved after a pause, without leaving the text', async p => {
  await p.edit(); await p.album(); await p.press('.plus'); await p.turned();
  await p.type('Lunch'); await p.key('Enter'); await p.type('# Not a title'); await p.key('Enter'); await p.type('Soup');
  await sleep(1000); await p.saved();
  assert.equal(p.pages()[1], '# Lunch\n\n\\# Not a title\n\nSoup');
  assert.equal(await p.run(() => editing), true);
});

browserTest('folders, songs and pages made by hand show up', async p => {
  const byHand = '# By hand\n![](img/x.jpg)\n---\nhello\n';
  p.put('Winter/album.md', byHand); p.put('Winter/b.mp3', 'x'); p.put('Winter/a 1.mp3', 'x');
  await p.edit();
  assert.equal(p.file('Winter/album.md'), byHand);
  await p.open('index.html');
  assert.deepEqual(await p.run(() => ALBUMS.albums.at(-1)), {
    name: 'Winter', music: ['a%201.mp3', 'b.mp3'],
    pages: [{ title: 'By hand', body: [], photos: ['img/x.jpg'], side: 'right' }, { title: '', body: ['hello'], photos: [], side: 'center' }],
  });
});

browserTest('a change made in another program shows up on coming back', async p => {
  await p.edit(); await p.album();
  p.put('Summer/album.md', markdown.replace('# Summer', '# Long summer'));
  await p.run(() => { dispatchEvent(new Event('focus')); });
  await p.until(() => document.querySelector('#stage .title').textContent === 'Long summer');
  await p.saved();
  assert.match(p.file('albums.js'), /"title":"Long summer"/);
});

browserTest('changed in two places: asks which one to keep', async p => {
  await p.edit(); await p.album();
  const theirs = markdown.replace('# Summer', '# Theirs');
  const both = async () => {
    await addToTitle(p, ' mine'); p.put('Summer/album.md', theirs); await p.key('Escape');
    await p.until(() => document.querySelector('.whisper.on')?.textContent.startsWith('“Summer” was also changed in another program.'));
    assert.equal(p.file('Summer/album.md'), theirs, 'nothing is overwritten while asking');
  };
  await both();
  await p.press('.whisper button', { nth: 1 }); await sleep(200); await p.saved();
  assert.equal(p.pages()[0], '# Summer mine', 'Keep mine');
  await both();
  await p.press('.whisper button', { nth: 0 });
  await p.until(() => document.querySelector('#stage .title').textContent === 'Theirs');
  assert.equal(p.file('Summer/album.md'), theirs, 'Use that version');
  assert.ok(p.errors.length && p.errors.every(e => /changed elsewhere/.test(e)), p.errors.join('\n'));
  p.errors.length = 0;
});

browserTest('when saving fails it says so, keeps the words, and can try again', async p => {
  await p.edit(); await p.album();
  p.disk.fail = 'NotAllowedError';
  await addToTitle(p, ' days'); await p.key('Escape');
  await p.until(() => document.querySelector('.whisper.on')?.textContent.startsWith('Not saved yet.'));
  assert.equal(await p.text('#stage .title'), 'Summer days');
  assert.equal(p.file('Summer/album.md'), markdown);
  p.disk.fail = null;
  await p.press('.whisper button');
  await p.until(() => document.querySelector('.whisper').textContent === 'Saved');
  assert.equal(p.pages()[0], '# Summer days');
  assert.ok(p.errors.length && p.errors.every(e => /NotAllowedError/.test(e)), p.errors.join('\n'));
  p.errors.length = 0;
});

browserTest('leaving asks first only while something is not saved', async p => {
  await p.edit(); await p.album();
  p.disk.slow = 1500; p.stay = true;
  await addToTitle(p, ' nights');
  await p.run(() => { location.href = 'index.html'; });
  await sleep(500);
  assert.equal(p.questions, 1);
  p.disk.slow = 0; p.stay = false;
  await sleep(1500); await p.saved();
  assert.equal(p.pages()[0], '# Summer nights');
  await p.key('Escape'); await p.saved();
  await p.open('index.html');
  assert.equal(p.questions, 1);
});

browserTest("the program's files are never changed, and custom.css is used", async p => {
  const program = () => ['index.html', 'edit.html', ...readdirSync(join(p.dir, 'assets'), { recursive: true }).map(f => join('assets', f))]
    .filter(f => statSync(join(p.dir, f)).isFile()).map(f => [f, readFileSync(join(p.dir, f), 'base64')]);
  const before = program(), css = ':root { --title-font: Georgia; }';
  p.put('custom.css', css);
  await p.edit(); await p.album(); await addToTitle(p, '!'); await p.key('Escape'); await p.saved();
  for (const file of ['edit.html', 'index.html']) {
    await p.open(file);
    assert.equal(await p.run(() => getComputedStyle(document.documentElement).getPropertyValue('--title-font').trim()), 'Georgia', file);
  }
  assert.deepEqual(program(), before);
  assert.equal(p.file('custom.css'), css);
});

browserTest('a new, empty folder', async p => {
  const dir = join(p.temp, 'New one');
  putProgram(dir);
  await p.open('index.html', dir);
  assert.equal(await p.text('.note'), 'No albums yet. Open edit.html to add the first one.');
  await p.edit(dir);
  await p.type('First day'); await p.key('Enter');
  await p.until(() => !!album); await p.turned();
  await p.type('Hello'); await p.key('Escape'); await p.saved();
  assert.equal(readFileSync(join(dir, 'First day/album.md'), 'utf8'), '# Hello\n');
  await p.open('index.html', dir); await p.album();
  assert.equal(await p.text('#stage .title'), 'Hello');
});
