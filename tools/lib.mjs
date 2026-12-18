/**
 * Спільне для перевірок: малий сервер для dist/, запуск Chrome і ручне керування часом гри.
 * Потрібна тестова збірка (npm run build:test): лише вона відкриває window.__t.
 */
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
};

/** Сервер на вільному порту. headers: додаткові заголовки, наприклад суворі правила сторінки. */
export async function serve(headers = {}) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('Немає dist/. Спершу: npm run build:test');
  const server = http.createServer((req, res) => {
    const name = req.url.split('?')[0];
    const file = path.join(DIST, name === '/' ? 'index.html' : name);
    if (!file.startsWith(DIST) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', ...headers });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

/** Chrome з комп'ютера. Інший шлях можна дати змінною CHROME. SOFT=1 вмикає малювання без відеокарти. */
async function launch() {
  const known = ['/opt/pw-browsers/chromium/chrome-linux/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const executablePath = process.env.CHROME || known.find((f) => fs.existsSync(f));
  const soft = process.env.SOFT === '1' || process.platform === 'linux';
  const args = ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'];
  if (soft) args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox');
  return chromium.launch({ ...(executablePath ? { executablePath } : { channel: 'chrome' }), args });
}

/** Відкриває гру. Помилки сторінки друкує і складає в errors. */
export async function open(url, { width = 1120, height = 630, manual = true } = {}) {
  const browser = await launch();
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const errors = [];
  page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('[помилка сторінки]', e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) console.log('[консоль]', m.text().slice(0, 400));
  });
  if (manual)
    await page.addInitScript(() => {
      window.__manual = 1; // гра не крутить кадри сама
      window.__noaa = 1; // без згладжування, щоб швидше
    });
  await page.goto(url);
  await page.waitForSelector('html.ready');
  if (manual) await page.evaluate(installClock);
  return { browser, page, errors };
}

/** У сторінці: sim(n) проганяє n кроків логіки без картинки, pic() малює один кадр. */
function installClock() {
  const { G, ui } = window.__t;
  window.G = G;
  window.sim = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      G.frames++;
      G.t += dt;
      G.logic(dt);
      if (G.cine) G.cine(G.cam, dt);
      G.cam.updateMatrixWorld();
      G.world.update(dt, G.t, G.cam.position);
      G.fx.dawn = G.world.dawn.value;
      G.fx.update(dt, G.t, G.cam.position);
      ui.tick(dt);
      ui.pulse(dt, G.hero.beat, G.hero.bpm, G.hero.hp);
    }
  };
  window.pic = () => {
    G.fadeV = G.fade;
    G.frame(1 / 60);
    G.r.getContext().finish();
  };
}

/** Фото кадру в теку photos/. */
export async function photo(page, name) {
  const dir = path.join(ROOT, 'photos');
  fs.mkdirSync(dir, { recursive: true });
  await page.evaluate(() => window.pic());
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(dir, name + '.jpg'), type: 'jpeg', quality: 88 });
}
export const addBot = (page) => page.addScriptTag({ path: path.join(ROOT, 'tools', 'bot.js') });
