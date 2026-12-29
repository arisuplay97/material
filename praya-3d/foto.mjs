import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const folder = process.env.SHOTS || join(homedir(), 'shots-3d');
const viewport = { width: Number(process.env.WIDTH || 1920), height: Number(process.env.HEIGHT || 1080) };
const daftar = process.argv.slice(2);
if (!daftar.length) daftar.push('Masjid-Agung-Praya-HD::ke=masjid&mode=kota&bersih',
  'Muhajirin-Praya-HD::ke=lap&mode=kota&bersih');
await mkdir(folder, {recursive:true});
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
});
try {
  for(const item of daftar){
    const [nama, query=''] = item.split('::');
    if (!/^[\w-]+$/.test(nama)) throw new Error('Gunakan huruf, angka, tanda hubung atau garis bawah untuk nama gambar.');
    const p = await browser.newPage({viewport});
    const masalah = [];
    p.on('console', m => {
      if (m.type()==='error' && !m.text().includes('404')) masalah.push(m.text().slice(0,900));
    });
    p.on('pageerror', e => masalah.push(e.message));
    try {
      await p.goto('http://127.0.0.1:5188/?foto&'+query, {timeout:120000});
      await p.waitForFunction(()=>window.__siap===1, null,{timeout:300000});
      await p.evaluate(()=>document.fonts.ready);
      const path = join(folder,nama+'.png');
      await p.screenshot({path,timeout:420000});
      if(masalah.length) throw new Error(masalah.join('\n'));
      console.log(path);
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
