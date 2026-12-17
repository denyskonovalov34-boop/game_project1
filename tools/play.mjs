/**
 * Програма проходить усю місію сама і каже, чи дійшла до кінця.
 * node tools/play.mjs [складність 0|1|2] [реакція, с] [похибка прицілу, рад]
 * Запускай після кожної зміни бою чи сценарію. Орієнтир: «Бій» 0–4 загибелі, «Історія» 0.
 */
import { addBot, open, serve } from './lib.mjs';

const [diff, react, err] = [+(process.argv[2] ?? 1), +(process.argv[3] ?? 0.45), +(process.argv[4] ?? 0.035)];
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { width: 640, height: 360 });
await addBot(page);
await page.evaluate(
  ([diff, react, err]) => {
    __t.opt.diff = diff;
    G.play(0);
    window.BOT = bot({ react, err, nade: true });
  },
  [diff, react, err],
);
let state = '';
for (let i = 0; i < 60 && state !== 'end'; i++) state = await page.evaluate(() => BOT.run(10));
const r = await page.evaluate(() => ({ log: BOT.log, dead: BOT.st.dead, hurt: BOT.st.hurt, sec: Math.round(G.mt) }));
console.log(r.log.join('\n'));
console.log(`\nСкладність ${['Історія', 'Бій', 'Без пощади'][diff]}: ${state === 'end' ? 'ПРОЙДЕНО' : 'НЕ ПРОЙДЕНО'}`);
console.log(`загибелей ${r.dead}, шкоди ${r.hurt}, помилок сторінки ${errors.length}`);
await browser.close();
srv.close();
process.exit(state === 'end' && !errors.length ? 0 : 1);
