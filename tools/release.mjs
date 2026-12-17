/**
 * Перевіряє готову збірку під суворими правилами сторінки: нічого ззовні, без прихованих тестових входів.
 * Запускати перед кожною публікацією: npm run test:release
 */
import { open, serve } from './lib.mjs';

const srv = await serve({
  'content-security-policy':
    "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src data:; img-src data: blob:; media-src data: blob:; connect-src 'self'; worker-src blob: 'self'",
});
const { browser, page, errors } = await open(srv.url, { width: 800, height: 450, manual: false });
await page.waitForTimeout(1500);
await page.click('#play');
await page.waitForTimeout(8000);
const checks = {
  'гра почалась': await page.isVisible('#hud'),
  'шрифт завантажено': await page.evaluate(() => document.fonts.check('20px Geo', 'Удосвіта')),
  'мишу захоплено': await page.evaluate(() => !!document.pointerLockElement),
  'тестового входу немає': await page.evaluate(() => window.__t === undefined),
  'помилок немає': errors.length === 0,
};
for (const [name, ok] of Object.entries(checks)) console.log(ok ? 'так ' : 'НІ  ', name);
await browser.close();
srv.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
