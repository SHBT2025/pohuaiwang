// 无头浏览器冒烟测试：加载 index.html，收集报错，执行脚本，截图
// 用法: node test/shot.mjs [--eval "js"] [--wait 毫秒] [--out out/x.png] [--w 1280 --h 720]
import puppeteer from 'puppeteer-core';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
import fs from 'fs';
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
const out = path.resolve(root, arg('out', 'out/shot.png'));
const wait = +arg('wait', 4000);
const W = +arg('w', 1280), H = +arg('h', 720);
const evalJs = arg('eval', '');
const query = arg('q', 'test=1');

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--window-size=' + W + ',' + H, '--autoplay-policy=no-user-gesture-required',
    '--allow-file-access-from-files', '--mute-audio'],
  protocolTimeout: 600000,
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H });
const logs = [];
page.on('console', m => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', e => logs.push('[pageerror] ' + (e.stack || e.message)));

const url = pathToFileURL(path.join(root, 'index.html')).href + (query ? '?' + query : '');
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load', timeout: 180000 });
logs.push(`[load] ${Date.now() - t0}ms`);

const steps = arg('steps', '');
if (steps) {
  // 多步脚本：每行 "waitMs|js"
  for (const line of steps.split(';;')) {
    const pi = line.indexOf('|'), w = line.slice(0, pi), js = line.slice(pi + 1);
    await new Promise(r => setTimeout(r, +w || 0));
    if ((js || '').startsWith('SHOT:')) { await page.screenshot({ path: path.resolve(root, 'out', js.slice(5)), type: 'png' }); continue; }
    try { const r = await page.evaluate(js || '0'); if (r !== undefined && r !== null) logs.push('[step] ' + JSON.stringify(r)); }
    catch (e) { logs.push('[step-error] ' + e.message); }
  }
} else {
  await new Promise(r => setTimeout(r, wait));
  if (evalJs) {
    try { const r = await page.evaluate(evalJs); if (r !== undefined) logs.push('[eval] ' + JSON.stringify(r)); }
    catch (e) { logs.push('[eval-error] ' + e.message); }
    await new Promise(r => setTimeout(r, +arg('wait2', 1500)));
  }
}
await page.screenshot({ path: out, type: 'png' });
console.log(logs.slice(0, +arg('maxlog', 60)).join('\n'));
console.log('saved', out);
await browser.close();
