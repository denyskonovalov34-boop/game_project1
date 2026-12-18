/**
 * Знімок із будь-якої точки: node tools/look.mjs назва x y z поворот нахил світанок [кут] [назва x y z …]
 * Для роботи над виглядом: швидше, ніж проходити місію.
 */
import { open, serve, ROOT } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
const srv = await serve();
const size = (process.env.SIZE || '960x540').split('x').map(Number);
const { browser, page, errors } = await open(srv.url, { width: size[0], height: size[1] });
const a = process.argv.slice(2);
fs.mkdirSync(path.join(ROOT, 'photos'), { recursive: true });
for (let i = 0; i + 7 < a.length + 1; i += 8) {
  const [n, ...v] = a.slice(i, i + 8);
  const t = Date.now();
  await page.evaluate(
    ([x, y, z, yaw, pitch, dawn, fov, js]) => {
      G.state = 'look';
      document.getElementById('menu')?.setAttribute('hidden', '');
      document.querySelectorAll('body > :not(#stage)').forEach((e) => (e.style.display = 'none'));
      G.world.dawn.value = dawn;
      G.fade = 0;
      G.cine = (c) => {
        c.position.set(x, y, z);
        c.rotation.set(pitch, yaw, 0, 'YXZ');
        c.fov = fov || 60;
        c.updateProjectionMatrix();
      };
      if (js) new Function('G', js)(G);
      for (const s of [G.mis.bee, G.mis.ruta]) for (let k = 0; k < 20; k++) s.update(1 / 30);
      pic();
      G.cine = null;
    },
    [...v.map(Number), process.env.JS || ''],
  );
  await page.screenshot({ path: path.join(ROOT, 'photos', n + '.jpg'), type: 'jpeg', quality: 90 });
  console.log(n, Date.now() - t, 'мс');
}
console.log('помилок:', errors.length);
await browser.close();
srv.close();
