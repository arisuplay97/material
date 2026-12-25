import { chromium } from 'playwright-core'; import fs from 'fs';
const exe = process.env.CHROME; const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
for (const a of process.argv.slice(2)) { const [nama, q] = a.split('::'); const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.on('console', m => ['error','warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(m.text().slice(0,900))); p.on('pageerror', e => console.log('ERR', e.stack.slice(0,600))); const t = Date.now();
 await p.goto('http://127.0.0.1:5188/?foto&' + q); try { await p.waitForFunction('window.__siap', null, { timeout: 230000 }); await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.HOME}/shots-3d/${nama}.png`, timeout: 200000 }); } catch (e) { console.log(e.message.slice(0,300)); } console.log(nama, (Date.now()-t)/1000); await p.close(); }
await b.close();
