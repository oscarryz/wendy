// album.md, albums.md: what is written can be read back, whoever wrote it.
import assert from 'node:assert/strict';
import { browserTest } from './help/browser.mjs';

const page = (title, body = [], photos = [], side = 'center') => ({ title, body, photos, side });

browserTest('pages come back the same after writing them as Markdown', async p => {
  await p.open('edit.html');
  const thereAndBack = pages => p.run(pages => { const md = toMarkdown(pages), back = fromMarkdown(md); return { back, same: toMarkdown(back) === md }; }, pages);
  const kinds = {
    'every layout': [
      ...['left', 'right', 'center'].flatMap(s => [page('T', [], ['img/a.jpg'], s), page('', ['b'], ['img/a.jpg'], s), page('T', ['b', 'c'], ['img/a.jpg'], s)]),
      page('', [], ['img/a.jpg']), page('T', ['b'], ['img/a.jpg', 'img/b.jpg']),
    ],
    'text that looks like Markdown': [page('# odd', ['# not a title', '---', '- dash', '1. one', '2019. A year', '> arrow', '![x](y)', '\\ slash', '***', '===', '+ more'])],
    'quotes': [page('', ['before', '“one', 'two”', 'between', '“alone”', '"opens and never closes', 'end']), page('', ['“a”', '“b”'])],
    'odd file names': [page('T', [], ['img/My%20photo%20%281%29%20100%25.jpeg', 'img/Ni%C3%B1o.jpg'])],
  };
  for (const [name, pages] of Object.entries(kinds)) assert.deepEqual(await thereAndBack(pages), { back: pages, same: true }, name);
});

browserTest('thousands of random pages come back the same', async p => {
  await p.open('edit.html');
  const lost = await p.run(() => {
    const bits = ['a', 'ñ', '“', '”', '"', '#', '>', '-', '!', '[', ']', '(', ')', '*', '\\', '1.', '.', '---', ' ', '=', '+', '`', '|', '_'];
    const upTo = n => Math.floor(Math.random() * n), many = (n, f) => Array.from({ length: n }, f);
    const text = () => many(1 + upTo(7), () => bits[upTo(bits.length)]).join('').trim().replace(/\s+/g, ' ');
    const lost = [];
    for (let i = 0; i < 20000; i++) {
      const p = { title: upTo(2) ? text() : '', body: many(upTo(4), text).filter(Boolean), photos: many(upTo(3), (_, k) => `img/${k}.jpg`), side: 'center' };
      if (isBlank(p)) continue;
      if (p.photos.length === 1 && !wordless(p)) p.side = ['left', 'right', 'center'][upTo(3)];
      const pages = [p, { title: 'Next', body: ['after'], photos: [], side: 'center' }];
      if (JSON.stringify(fromMarkdown(toMarkdown(pages))) !== JSON.stringify(pages)) lost.push(p);
    }
    return lost.sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length).slice(0, 3);
  });
  assert.deepEqual(lost, []);
});

browserTest('Markdown typed by hand is understood', async p => {
  await p.open('edit.html');
  const read = md => p.run(md => fromMarkdown(md), md);
  assert.deepEqual(await read('# Beach\n![](img/my photo (2).jpg)\n---\n![](img/a.jpg)\nHello\nworld\n'),
    [page('Beach', [], ['img/my%20photo%20%282%29.jpg'], 'right'), page('', ['Hello world'], ['img/a.jpg'], 'left')], 'no blank lines, spaces in a name, the side from where the photo is written');
  assert.deepEqual(await read('# A\r\n\r\ntext\r\n\r\n---\r\n\r\n# B\r\n'), [page('A', ['text']), page('B')], 'Windows line ends');
  assert.deepEqual(await read('> one\n> line\n>\n> two\n'), [page('', ['“one line', 'two”'])], 'a quote without quotation marks');
  assert.deepEqual(await read('![](a.jpg) ![](b.jpg) ![](c.jpg)'), [page('', [], ['a.jpg', 'b.jpg']), page('', [], ['c.jpg'])], 'a third photo gets its own page');
  assert.deepEqual(await read('## A\n\n### B\n\nc'), [page('A', ['B', 'c'])], 'smaller headings');
  assert.deepEqual(await read(''), []);
});

browserTest('the cover keeps its title and the order of the albums', async p => {
  await p.open('edit.html');
  for (const title of ['', "Mom's trips", '# odd']) {
    const cover = { title, names: ['2019', 'First day', 'A (b)', 'x]y'] };
    assert.deepEqual(await p.run(c => coverFromMarkdown(coverToMarkdown(c)), cover), cover);
  }
});
