// Runs a test in a real Chrome without a window, on a real folder.
//
// Only one thing is pretended: a test can't press "Allow" in Chrome's own question, so the folder that
// edit.html asks for is a stand-in. Everything written to it goes to the disk.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { makeAlbum } from './album.mjs';

const CHROME = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find(p => p && existsSync(p));
const KEYS = { ArrowRight: 39, ArrowLeft: 37, Enter: 13, Escape: 27 };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// A test with its own album folder and its own Chrome. It also fails if the page reports an error it didn't expect.
export function browserTest(name, run) {
  test(name, { timeout: 90_000 }, async t => {
    const temp = mkdtempSync(join(tmpdir(), 'wendy-')), dir = join(temp, 'Our álbum'), chrome = {};
    t.after(async () => {
      await chrome.close?.();                            // first, or it would write its files again
      rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    });
    makeAlbum(dir);
    const p = await start(chrome, temp, dir);
    await run(p);
    assert.deepEqual(p.errors, [], 'the page reported errors');
  });
}

async function start(chrome, temp, dir) {
  if (!CHROME) throw new Error('Chrome was not found. Say where it is with CHROME=/path/to/chrome');
  const profile = join(temp, 'chrome'), portFile = join(profile, 'DevToolsActivePort');
  const program = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const closed = new Promise(r => program.on('exit', r));
  chrome.close = () => { program.kill(); return closed; };
  const tab = await until(async () => {
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
  });
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });

  /* ---------- talking to Chrome ---------- */
  const waiting = new Map(), events = {};
  let last = 0;
  const send = (method, params = {}) => new Promise((ok, no) => {
    waiting.set(++last, { ok, no, method });
    ws.send(JSON.stringify({ id: last, method, params }));
  });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (!d.id) return events[d.method]?.(d.params);
    const w = waiting.get(d.id);
    waiting.delete(d.id);
    d.error ? w.no(new Error(`${w.method}: ${d.error.message}`)) : w.ok(d.result);
  };

  const p = { dir, temp, send, sleep, errors: [], questions: 0, stay: false, disk: { fail: null, slow: 0, written: [] } };
  events['Runtime.exceptionThrown'] = e => p.errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text);
  events['Runtime.consoleAPICalled'] = e => { if (e.type === 'error') p.errors.push(e.args.map(a => a.description ?? a.value).join(' ')); };
  events['Page.javascriptDialogOpening'] = () => { p.questions++; send('Page.handleJavaScriptDialog', { accept: !p.stay }); };
  let loaded, dragged;
  events['Page.loadEventFired'] = () => loaded?.();
  events['Input.dragIntercepted'] = e => { dragged = e.data; };
  events['Runtime.bindingCalled'] = e => answer(JSON.parse(e.payload));
  await send('Page.enable'); await send('Runtime.enable'); await send('Runtime.addBinding', { name: 'askDisk' });

  /* ---------- the page ---------- */
  // Runs a function inside the page, where it can use the program's own names, such as album and at.
  p.run = async (f, ...args) => {
    const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  p.until = (f, ...args) => until(() => p.run(f, ...args), f);
  p.size = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
  p.open = async (page, folder = dir) => {
    const done = new Promise(r => { loaded = r; });
    await send('Page.navigate', { url: pathToFileURL(join(folder, page)).href });
    await done;
    await p.run(() => document.fonts.ready.then(() => 0));
  };
  p.edit = async (folder = dir) => {
    await p.open('edit.html', folder);
    await p.until(() => !!document.querySelector('.welcome button'));
    await p.lend(folder);
    await p.press('.welcome button');
    await p.until(() => !document.querySelector('.welcome'));
    await p.saved();
    p.disk.written.length = 0;
  };
  p.saved = () => p.until(() => !saving && !again && !busy);
  // Waits until a page, or the cover, has finished fading in.
  p.turned = () => p.until(() => {
    const s = document.querySelector('#stage'), n = album ? s : document.querySelector('#cover');
    return !(album && s.inert) && getComputedStyle(n).opacity === '1';
  });
  p.album = async (i = 0) => { await p.press('.names button', { nth: i }); await p.until(() => !!album); await p.turned(); };
  p.go = async i => { await p.run(i => { hooks.leaving(); at = i; fadeIn(); }, i); await p.turned(); };
  p.text = s => p.run(s => document.querySelector(s)?.textContent ?? null, s);
  p.file = name => readFileSync(join(dir, name), 'utf8');
  p.has = name => existsSync(join(dir, name));
  p.put = (name, data) => { mkdirSync(join(dir, name, '..'), { recursive: true }); writeFileSync(join(dir, name), data); };
  p.pages = (name = 'Summer') => p.file(name + '/album.md').trimEnd().split('\n\n---\n\n');

  /* ---------- mouse, keys and fingers ---------- */
  const mouse = (type, x, y, more) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...more });
  const drag = (type, x, y, data) => send('Input.dispatchDragEvent', { type, x, y, data });
  p.box = (s, nth = 0) => p.run((s, nth) => { const { left, top, right, bottom } = [...document.querySelectorAll(s)].at(nth).getBoundingClientRect(); return { left, top, right, bottom }; }, s, nth);
  p.middle = async (s, nth) => { const b = await p.box(s, nth); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; };
  p.click = async (x, y, times = 1) => {
    await mouse('mouseMoved', x, y, { button: 'none' });
    for (let clickCount = 1; clickCount <= times; clickCount++) { await mouse('mousePressed', x, y, { clickCount }); await mouse('mouseReleased', x, y, { clickCount }); }
    await sleep(100);
  };
  p.press = async (s, { nth = 0, times = 1 } = {}) => p.click(...await p.middle(s, nth), times);
  p.type = async text => { await send('Input.insertText', { text }); await sleep(50); };
  p.key = async key => {
    const k = { key, code: key, windowsVirtualKeyCode: KEYS[key] };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, ...(key === 'Enter' ? { text: '\r' } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    await sleep(50);
  };
  p.drop = async (files, x, y) => {
    for (const type of ['dragEnter', 'dragOver', 'drop']) await drag(type, x, y, { items: [], files, dragOperationsMask: 1 });
    await sleep(300);
    await p.saved();
  };
  p.drag = async ([x, y], [toX, toY]) => {
    dragged = null;
    await send('Input.setInterceptDrags', { enabled: true });
    await mouse('mousePressed', x, y, { clickCount: 1 });
    for (const d of [15, 40]) await mouse('mouseMoved', x + d, y + d / 4, { buttons: 1 });
    await until(() => dragged);
    for (const type of ['dragEnter', 'dragOver', 'drop']) await drag(type, toX, toY, dragged);
    await mouse('mouseReleased', 5, 5);
    await send('Input.setInterceptDrags', { enabled: false });
    await sleep(200);
    await p.saved();
  };
  p.swipe = async ([x, y], [toX, toY]) => {
    const touch = (type, ...touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', { x, y });
    if (x !== toX || y !== toY) for (let k = 1; k <= 12; k++) { await touch('touchMove', { x: x + (toX - x) * k / 12, y: y + (toY - y) * k / 12 }); await sleep(16); }
    await touch('touchEnd');
    await sleep(100);
  };
  p.tap = async s => { const at = await p.middle(s); await p.swipe(at, at); };

  /* ---------- the folder edit.html asks for ---------- */
  p.lend = folder => p.run((path, name) => {
    let n = 0;
    const waiting = new Map();
    window.diskAnswer = (id, r) => { const { ok, no } = waiting.get(id); waiting.delete(id); r.error ? no(new DOMException(r.error, r.error)) : ok(r.value); };
    const ask = (op, path, data) => new Promise((ok, no) => { waiting.set(++n, { ok, no }); askDisk(JSON.stringify({ id: n, op, path, data })); });
    const base64 = async blob => { let s = ''; for (const b of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(b); return btoa(s); };
    const file = (path, name) => ({
      kind: 'file', name,
      getFile: async () => new File([Uint8Array.from(atob(await ask('read', path)), c => c.charCodeAt(0))], name),
      createWritable: async () => { const parts = []; return { write: async d => { parts.push(d); }, abort: async () => {}, close: async () => ask('write', path, await base64(new Blob(parts))) }; },
    });
    const folder = (path, name) => ({
      kind: 'directory', name,
      queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      getDirectoryHandle: async (x, { create = false } = {}) => { await ask('folder', path + '/' + x, create); return folder(path + '/' + x, x); },
      getFileHandle: async (x, { create = false } = {}) => { await ask('file', path + '/' + x, create); return file(path + '/' + x, x); },
      entries: async function* () { for (const [x, isFolder] of await ask('list', path)) yield [x, (isFolder ? folder : file)(path + '/' + x, x)]; },
    });
    window.showDirectoryPicker = async () => folder(path, name);
  }, folder, folder.split(/[\\/]/).at(-1));

  const isFolder = f => statSync(f).isDirectory();
  const missing = f => { if (!existsSync(f)) throw 'NotFoundError'; };
  const ops = {
    list: f => { missing(f); return readdirSync(f).map(x => [x, isFolder(join(f, x))]); },
    folder: (f, create) => { if (create) mkdirSync(f, { recursive: true }); missing(f); if (!isFolder(f)) throw 'TypeMismatchError'; },
    file: (f, create) => { if (create && !existsSync(f)) writeFileSync(f, ''); missing(f); if (isFolder(f)) throw 'TypeMismatchError'; },
    read: f => readFileSync(f).toString('base64'),
    write: (f, data) => { if (p.disk.fail) throw p.disk.fail; writeFileSync(f, Buffer.from(data, 'base64')); p.disk.written.push(f.slice(dir.length + 1)); },
  };
  async function answer({ id, op, path, data }) {
    let r;
    try { r = { value: ops[op](path, data) ?? null }; } catch (e) { r = { error: typeof e === 'string' ? e : 'UnknownError' }; }
    if (op === 'write') await sleep(p.disk.slow);
    await send('Runtime.evaluate', { expression: `diskAnswer(${id}, ${JSON.stringify(r)})` }).catch(() => {});
  }

  await p.size(1440, 900);
  return p;
}

async function until(ready, what = ready) {
  let problem;
  for (const end = Date.now() + 15_000; Date.now() < end; await sleep(40)) {
    try { const r = await ready(); if (r) return r; problem = null; } catch (e) { problem = e; }
  }
  throw new Error(`Waited 15 seconds for: ${what}`, { cause: problem });
}
