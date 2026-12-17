/**
 * Знімає головні моменти місії в теку photos/. Дивись на них сам: програма не бачить, чи це гарно.
 */
import { addBot, open, photo, serve } from './lib.mjs';

const srv = await serve();
const { browser, page, errors } = await open(srv.url);
await page.evaluate(() => {
  for (let i = 0; i < 6; i++) G.frame(1 / 60);
});
await photo(page, '00-title');
await addBot(page);
await page.evaluate(() => {
  __t.opt.diff = 0;
  G.play(0);
  window.BOT = bot({ react: 0.5, err: 0.03, nade: false });
  window.until = async (code, max) => {
    const f = new Function('G', 'm', 'h', 'return ' + code);
    for (let i = 0; i < max * 10; i++) {
      if (f(G, G.mis, G.hero)) return true;
      await BOT.run(0.1);
    }
    return false;
  };
});
const when = async (name, code, max = 90) => {
  const ok = await page.evaluate(([c, m]) => until(c, m), [code, max]);
  await photo(page, name);
  console.log(ok ? 'є  ' : 'НЕМА', name);
};
const skip = (steps) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      sim(10);
      await null;
      await null;
    }
  }, steps);

await when('01-street', 'h.pos.z < -8');
await when('02-flare', 'G.fl.t > 3.2');
await when('03-crossroads', "m.goalT.startsWith('Відбий') && G.hero.shots > 4");
await when('04-rocket', 'G.Rk.length > 0');
await when('05-machine-gun', 'm.foes.some((f) => f.mg)');
await when('06-tube', 'h.used > 0');
await skip(6);
await photo(page, '07-wall');
await when('08-club', "m.goalT.startsWith('Прорвися') && h.pos.z < -63");
await when('09-student', "m.goalT.startsWith('Допоможи')");
await when('10-hold', 'm.prog > 0.3');
await when('11-dawn', 'm.prog > 0.8');
await when('12-van', 'm.vanT > 4');
await when('13-ending', '!!G.cine');
await skip(24);
await photo(page, '14-street-at-dawn');
await skip(46);
await photo(page, '15-mosaic');
await when('16-end', "G.state === 'end'", 40);
console.log('помилок сторінки:', errors.length);
await browser.close();
srv.close();
