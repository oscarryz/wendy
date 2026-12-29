// Words can always be read: nothing covers them, and every page can be seen to its end.
import assert from 'node:assert/strict';
import { browserTest, sleep } from './help/browser.mjs';
import { PAGE } from './help/album.mjs';

const PHONE = [360, 618, true];                          // what a Galaxy S24 leaves free under the address bar
const sizes = { computer: [1440, 900], 'small window': [1024, 700], 'low window': [1474, 742], phone: PHONE, 'taller phone': [390, 844, true], 'phone on its side': [780, 300, true] };

browserTest('no photo covers words, and nothing is out of reach, at any size', async p => {
  await p.edit();
  for (const [name, size] of Object.entries(sizes)) {
    await p.size(...size); await p.open('index.html'); await p.album();
    const wrong = await p.run(async () => {
      const wrong = [];
      for (album of albums) for (at = 0; at < album.pages.length; at++) {
        draw();
        await Promise.all([...document.querySelectorAll('#stage img')].map(i => i.decode()));
        const page = document.querySelector('.page'), where = `${album.name}, page ${at + 1}`;
        const boxes = [...document.querySelectorAll('#stage .title, #stage .body p, #stage img')].map(n => {
          if (n.tagName === 'IMG') return n.getBoundingClientRect();
          const words = document.createRange();          // the words, not the empty space beside them
          words.selectNodeContents(n);
          return words.getBoundingClientRect();
        });
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) wrong.push(where + ': something is covered');
        }));
        if (boxes.some(b => b.width < 20 || b.height < 10)) wrong.push(where + ': something is too small to see');
        if (Math.min(...boxes.map(b => b.top)) < 0) wrong.push(where + ': the top is cut off');
        if (Math.max(...boxes.map(b => b.bottom)) > page.scrollHeight + 1) wrong.push(where + ': the end is cut off');
        if (page.scrollWidth > page.clientWidth + 1) wrong.push(where + ': too wide');
      }
      return wrong;
    });
    assert.deepEqual(wrong, [], name);
  }
});

browserTest('text keeps its size, however long it is', async p => {
  await p.edit(); await p.open('index.html'); await p.album();
  const sizes = await p.run(() => album.pages.map((_, i) => {
    at = i; draw();
    return ['.title', '.body p'].map(s => { const n = document.querySelector('#stage ' + s); return n && getComputedStyle(n).fontSize; });
  }));
  for (const k of [0, 1]) assert.equal(new Set(sizes.map(s => s[k]).filter(Boolean)).size, 1);
});

browserTest('on a phone, the arrows have their own bar below the page', async p => {
  await p.edit(); await p.size(...PHONE); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.open('index.html'); await p.album(); await p.go(PAGE.long);
  const bar = () => p.run(() => {
    const page = document.querySelector('.page').getBoundingClientRect();
    return ['.prev', '.next', '.grid'].map(s => document.querySelector(s).getBoundingClientRect()).every(b => b.top >= page.bottom && b.bottom <= innerHeight);
  });
  assert.ok(await bar());
  for (let i = 0; i < 12; i++) await p.swipe([180, 480], [180, 60]);
  await sleep(800);
  assert.ok(await p.run(() => {
    const page = document.querySelector('.page'), words = document.createRange();
    words.selectNodeContents(document.querySelector('#stage .body p:last-child'));
    return page.scrollTop > 0 && words.getBoundingClientRect().bottom <= page.getBoundingClientRect().bottom;
  }), 'a finger can scroll to the last line');
  assert.equal(await p.run(() => at), PAGE.long, 'without turning the page');
  await p.tap('.next'); await p.until(i => at === i, PAGE.long + 1); await p.turned();
  await p.until(() => getComputedStyle(document.querySelector('.home')).opacity === '0');
  assert.deepEqual(await p.run(() => ['.prev', '.next', '.grid'].map(s => getComputedStyle(document.querySelector(s)).opacity)), ['1', '1', '1'], 'the arrows stay when the rest fades');
});

browserTest('on a phone, a swipe turns the page', async p => {
  await p.edit(); await p.size(...PHONE); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.open('index.html'); await p.album();
  await p.swipe([300, 300], [60, 310]); await p.until(() => at === 1); await p.turned();
  await p.swipe([60, 300], [300, 310]); await p.until(() => at === 0);
});

browserTest('forty albums fit on the cover', async p => {
  await p.edit();
  const cover = n => p.run(n => {
    albums = Array.from({ length: n }, (_, i) => ({ name: 'Album ' + (i + 1), music: [], pages: [] }));
    drawCover();
    const b = [...document.querySelectorAll('.names button')].map(n => n.getBoundingClientRect()), count = k => new Set(b.map(r => Math.round(r[k]))).size;
    return { columns: count('left'), rows: count('top'), fits: b.every(r => r.top >= 0 && r.bottom <= innerHeight) };
  }, n);
  assert.deepEqual(await cover(3), { columns: 1, rows: 3, fits: true });
  assert.deepEqual(await cover(40), { columns: 5, rows: 8, fits: true });
});
