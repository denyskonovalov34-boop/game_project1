import * as THREE from 'three';
import type { Game } from './main';
import { Soldier } from './ai';
import { damp, lerp, PI, rnd, smooth } from './util';
import { mix, music, snd } from './audio';
import { ui, Who } from './ui';
import { opt } from './hero';
/** Місія «Одна вулиця»: сценарій, репліки, режисура. Усе, що стається й коли. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Дорога «Ластівки» між уламками: туди до клубу, назад додому. */
const ROAD = new THREE.CatmullRomCurve3([
    V(3.1, 0, -48),
    V(2.7, 0, -55.5),
    V(4.1, 0, -62.5),
    V(4.3, 0, -69),
    V(4.4, 0, -77.5),
  ]),
  PARK = V(4.4, 1.2, -77.5);
export class Mission {
  cp = 0;
  tok = 0;
  gift = 0;
  q: { f: () => boolean; ok: () => void; no: (e: any) => void; k: number }[] = [];
  bee!: Soldier;
  ruta!: Soldier;
  stud!: Soldier;
  foes: Soldier[] = [];
  goal: THREE.Vector3 | null = null;
  goalT = '';
  pick: { x: number; z: number; on: boolean } = { x: 0.4, z: -28.6, on: false };
  hold = 0;
  use: { p: THREE.Vector3; r: number; t: string; s: number; f: () => void } | null = null;
  dawnT = 0;
  prog = -1;
  spawnT = 0;
  left = 0;
  vanT = -1;
  gone = -1;
  looted = new Set<Soldier>();
  box = { x: -4.6, z: -93.9, t: 0 };
  spoke = new Set<string>();
  t0 = 0;
  tries = 0;
  constructor(public G: Game) {}
  private until(f: () => boolean) {
    const k = this.tok;
    return new Promise<void>((ok, no) => this.q.push({ f, ok, no, k }));
  }
  private wait(s: number) {
    const e = this.G.mt + s;
    return this.until(() => this.G.mt >= e);
  }
  private async say(w: Who, t: string, radio = false) {
    const d = 1.1 + t.length * 0.052;
    if (radio) snd.radio();
    ui.say(w, t, d, radio);
    await this.wait(d + 0.12);
  }
  private once(k: string, f: () => void) {
    if (!this.spoke.has(k)) {
      this.spoke.add(k);
      f();
    }
  }
  aim(t: string, p: THREE.Vector3 | null) {
    this.goalT = t;
    this.goal = p;
    ui.goal(t);
  }
  foe(x: number, z: number, o: any = {}) {
    const G = this.G,
      s = new Soldier(G.env, G.ru, Math.random() < 0.5 ? 'a' : 'b', 'ru', x, z, o.yaw ?? PI, o);
    s.calm = false;
    Object.assign(s, o.set || {});
    G.env.all.push(s);
    this.foes.push(s);
    return s;
  }
  alive() {
    return this.foes.filter((f) => f.alive).length;
  }
  tick() {
    for (let i = this.q.length - 1; i >= 0; i--) {
      const q = this.q[i];
      if (q.k !== this.tok) {
        this.q.splice(i, 1);
        q.no('cancel');
      } else if (q.f()) {
        this.q.splice(i, 1);
        q.ok();
      }
    }
  }
  crew() {
    const G = this.G,
      E = G.env;
    if (!this.bee) {
      this.bee = new Soldier(E, G.ua, 'bee', 'ua', -1.6, 2, PI, { tint: 1 });
      this.ruta = new Soldier(E, G.ua, 'rutha', 'ua', 1.7, 1.2, PI, { s: 0.95, tint: 1 });
      this.stud = new Soldier(E, G.ua, 'student', 'ua', -8.6, -101.5, 0, { tint: 1 });
      this.bee.name = 'Бджоляр';
      this.ruta.name = 'Рута';
      this.stud.name = 'Студент';
      this.bee.off = [-2.1, 1.3];
      this.ruta.off = [2, 2.2];
      this.stud.p.mode = 'lie';
      this.stud.p.armed = false;
      this.stud.calm = true;
      E.all.push(this.bee, this.ruta, this.stud);
    }
    for (const s of [this.bee, this.ruta]) {
      s.order = null;
      s.path = [];
      s.take(null);
      s.p.hidden = false;
      s.calm = false;
    }
    this.stud.p.hidden = false;
  }
  /** Старт або повернення до точки збереження. */
  start(cp: number) {
    const G = this.G,
      h = G.hero;
    this.tok++;
    this.tick();
    this.cp = cp;
    for (const f of this.foes) if (f.alive) f.p.free();
    G.env.all = G.env.all.filter((s) => s.team === 'ua');
    G.ru.flush();
    this.foes = [];
    this.crew();
    this.use = null;
    this.prog = -1;
    this.vanT = -1;
    this.pick.on = false;
    this.goal = null;
    G.env.hot = false;
    G.env.nades.length = 0;
    ui.clear();
    this.spawnT = 0;
    G.cine = null;
    G.world.head.emissiveIntensity = 0;
    G.world.flare.color.set(0xffe2b0);
    G.world.flare.intensity = 0;
    const P = [
      [0.3, 5, 0],
      [-2.3, -22.7, 0],
      [-1, -56, 0],
      [-2, -89, PI],
    ][cp];
    h.pos.set(P[0], 0, P[1]);
    h.yaw = P[2];
    h.pitch = 0;
    h.vel.set(0, 0, 0);
    Object.assign(h, {
      hp: 100,
      alive: true,
      crouchOn: false,
      hurtV: 0,
      daze: 0,
      shake: 0,
      lean: 0,
      vault: null,
      lockMove: false,
      noHurt: false,
      nadeAt: -1,
      rp: 0,
      ry: 0,
      mag: 30,
    });
    h.ammo = Math.max(h.ammo, 120);
    h.nades = Math.max(h.nades, 3);
    G.gun.rel = -1;
    G.gun.thr = -1;
    G.gun.swap('ak');
    if (cp !== 1) h.tubes = cp ? h.tubes : 0;
    const B = this.bee.p,
      R = this.ruta.p;
    if (cp === 0) {
      B.x = -1.7;
      B.z = 1.9;
      R.x = 1.9;
      R.z = 1.1;
      B.yaw = B.aimYaw = PI + 0.4;
      R.yaw = R.aimYaw = PI - 0.5;
    } else {
      B.x = P[0] - 2.2;
      B.z = P[1] + (cp === 3 ? -0.6 : 1.6);
      R.x = P[0] + 2.2;
      R.z = P[1] + (cp === 3 ? -0.8 : 2);
    }
    for (const p of [B, R]) {
      p.vx = p.vz = 0;
      p.y = 0;
    }
    G.world.dawn.value = this.dawnT = [0, 0.02, 0.1, 0.16][cp];
    if (cp === 0) this.t0 = G.mt;
    this.run(cp).catch((e) => {
      if (e !== 'cancel') console.error(e);
    });
  }
  private async run(cp: number) {
    if (cp <= 0) await this.arrive();
    if (cp <= 1) {
      this.cp = 1;
      await this.cross();
    }
    if (cp <= 2) {
      this.cp = 2;
      await this.advance();
    }
    this.cp = 3;
    await this.club(cp === 3);
  }
  private async arrive() {
    const G = this.G,
      h = G.hero,
      B = this.bee,
      R = this.ruta;
    B.order = { x: -1.7, z: 1.9, yaw: PI + 0.35, look: h.eye };
    R.order = { x: 1.9, z: 1.1, yaw: PI - 0.5, look: h.eye };
    await this.wait(1.2);
    ui.hint('<b>Миша</b> оглядатися&ensp;<b>W A S D</b> іти', 9);
    await this.say('bee', 'Далі «Ластівка» не пройде. Побите все.');
    await this.say('ruta', 'Студент відповідав десять хвилин тому. Підвал клубу, кінець вулиці.');
    this.aim('Дійди вулицею до клубу', V(-2, 1.6, -90));
    B.order = R.order = null;
    await this.say('bee', 'Сто метрів. Я до вуликів далі ходив.');
    await this.until(() => h.pos.z < -6.5);
    ui.hint('<b>Shift</b> бігти&ensp;<b>Пробіл</b> перелазити&ensp;<b>C</b> присісти', 6);
    const far = () => h.pos.z < -16.5;
    let chat = false;
    (async () => {
      await this.say('ruta', 'Хата з блакитними вікнами. Баба Ганна нам яблука носила.');
      if (far()) return;
      await this.say('bee', 'Вивезли її?');
      if (far()) return;
      await this.say('ruta', 'Вивезли. І кота. Кіт опирався.');
    })()
      .catch(() => {})
      .finally(() => {
        chat = true;
      });
    await this.until(() => far() || (chat && h.pos.z < -12));
    G.launchFlare(5, -52);
    snd.flare(5, -52);
    await this.wait(0.9);
    ui.say('bee', 'Ракета! Завмри, пригнись!', 2.4);
    this.aim('Пригнись і не рухайся', null);
    ui.hint('<b>C</b> присісти', 4);
    B.order = { x: B.p.x, z: B.p.z, crouch: 1.1 };
    R.order = { x: R.p.x, z: R.p.z, crouch: 1.1 };
    let seen = 0;
    const t = G.mt;
    await this.until(() => {
      if (G.mt - t > 1.9 && (h.crouch < 0.5 || Math.hypot(h.vel.x, h.vel.z) > 1.2)) seen += G.dt;
      return seen > 0.5 || G.mt - t > 7;
    });
    B.order = R.order = null;
    if (seen > 0.5) ui.say('ruta', 'Помітили!', 1.6);
    else {
      await this.say('bee', 'Не побачили. Ходімо, поки гасне.');
      this.aim('Дійди вулицею до клубу', V(-2, 1.6, -90));
      await this.until(() => h.pos.z < -21.5 || h.shots > 0);
    }
  }
  private async cross() {
    const G = this.G,
      h = G.hero,
      E = G.env;
    h.ammo = Math.max(h.ammo, 120);
    this.foe(1.2, -45.5);
    this.foe(-2, -48);
    this.foe(7.4, -46, { set: { hold: true } });
    this.foe(3.5, -57);
    E.hot = true;
    mix({ tense: 0.3 });
    await this.wait(0.35);
    ui.say('ruta', 'Контакт! Перехрестя!', 1.8);
    this.aim('Відбий перехрестя', V(0, 1.4, -45));
    ui.hint('<b>ЛКМ</b> вогонь&ensp;<b>ПКМ</b> прицілитися&ensp;<b>R</b> зарядити', 7);
    await this.wait(3.4);
    G.enemyRocket(V(2.5, 1.6, -66), V(10.3, 1.5, -24.2));
    await this.wait(1.5);
    ui.say('bee', 'По цеглі б’ють! Тримайся низько!', 2);
    const t0 = G.mt;
    await this.until(() => this.alive() <= 2 || G.mt - t0 > 42);
    this.foe(6.6, -63);
    await this.wait(4);
    const mg = this.foe(-10, -50.15, { yaw: PI, set: { mg: true, hp: 130 } });
    mg.p.yaw = mg.p.aimYaw = PI;
    await this.wait(0.8);
    ui.say('bee', 'Кулемет! Жовтий дім, праве вікно!', 2.2);
    this.foe(-3, -64);
    this.foe(4.2, -62);
    await this.wait(2.3);
    this.pick.on = !h.tubes;
    if (h.tubes < 2) {
      ui.say('ruta', 'Біля машини лишилися «мухи». Бий прямо в стіну!', 3);
    }
    this.aim('Знищ кулемет у жовтому домі', V(-10, 1.7, -49.2));
    ui.hint('Граната <b>G</b> теж пробиває стіну', 6);
    h.nades = Math.max(h.nades, 3);
    const t1 = G.mt;
    this.until(() => h.tubes > 0)
      .then(() => {
        ui.hint('<b>2</b> гранатомет «Муха»&ensp;<b>1</b> автомат', 6);
      })
      .catch(() => {});
    await this.until(() => {
      if (G.mt - t1 > 30) this.once('nade', () => ui.say('bee', 'Не стій! Від машини його добре видно!', 2.4));
      return !mg.alive;
    });
    ui.say('bee', 'Замовк. Гарно відчинив.', 2);
    this.aim('Відбий перехрестя', null);
    const t2 = G.mt;
    await this.until(() => this.alive() === 0 || G.mt - t2 > 40);
    E.hot = this.alive() > 0;
    mix({ tense: 0.12 });
  }
  private async advance() {
    const G = this.G,
      h = G.hero,
      E = G.env;
    await this.wait(0.8);
    ui.say('ruta', 'Чисто. Студенте, чуєш? Ми на твоїй вулиці.', 2.8);
    this.aim('Дійди до клубу', V(-2, 1.6, -90));
    h.ammo = Math.max(h.ammo, 120);
    this.dawnT = 0.1;
    await this.wait(3.2);
    await this.say('student', '…чую… Тут тепло. Лампа є. Ви тільки не дуже довго.', true);
    await this.until(() => h.pos.z < -61);
    E.hot = true;
    mix({ tense: 0.32 });
    this.foe(2.6, -84);
    this.foe(-5.2, -89);
    this.foe(1.4, -89);
    this.foe(9.6, -80, { set: { press: true } });
    this.foe(-8.4, -84, { set: { press: true } });
    ui.say('bee', 'Біля клубу ще п’ятеро!', 1.8);
    this.aim('Прорвися до клубу', V(-2, 1.6, -90));
    const t = G.mt;
    await this.until(() => {
      if (this.alive() <= 2) for (const f of this.foes) f.press = true;
      return this.alive() === 0 || (G.mt - t > 75 && this.alive() <= 1);
    });
    E.hot = this.alive() > 0;
    await this.wait(0.6);
  }
  private async club(again: boolean) {
    const G = this.G,
      h = G.hero,
      E = G.env,
      B = this.bee,
      R = this.ruta;
    mix({ tense: 0.06 });
    this.dawnT = 0.16;
    const bed = V(-8.6, 0.9, -101.3);
    if (!again) {
      this.aim('Зайди в клуб і знайди Студента', bed);
      B.off = [-1.4, 2.2];
      await this.until(() => h.pos.z < -97.5 && h.pos.x < 2.8);
    } else {
      h.pos.set(-7.2, 0, -100);
      h.yaw = 0.6;
      R.p.x = -8.2;
      R.p.z = -100.4;
      B.p.x = -2.4;
      B.p.z = -99;
    }
    B.order = { x: -0.6, z: -98.6, yaw: PI };
    R.order = { x: -8.4, z: -100.62, yaw: 0.05, crouch: 1.15, look: bed };
    this.stud.p.look = h.eye;
    if (!again) {
      await this.say('student', 'Рута?.. Я думав, мені здалося.');
      ui.say('ruta', 'Тихо. Потім іспит складеш.', 2);
      await this.until(() => Math.hypot(h.pos.x + 8.6, h.pos.z + 101.5) < 3);
    }
    let done = false;
    this.use = {
      p: bed,
      r: 2.6,
      t: 'Тримай: притиснути рану',
      s: 2.6,
      f: () => {
        done = true;
      },
    };
    this.aim('Допоможи Руті зупинити кров', bed);
    await this.until(() => done);
    this.use = null;
    R.order = { x: -8.4, z: -100.62, yaw: 0.05, crouch: 1.15, reach: V(-8.5, 0.62, -101.4), look: bed };
    await this.say('ruta', 'Є. Тримається. Мені треба хвилина.');
    ui.say('bee', 'Вертаються. З двох боків. Я по «Ластівку», прикрий мене!', 3);
    B.order = { x: -14.5, z: -90 };
    B.calm = true;
    await this.wait(2);
    E.hot = true;
    E.hard = [0.45, 0.66, 0.92][opt.diff] * 0.78;
    h.ammo = Math.max(h.ammo, 150);
    h.nades = Math.max(h.nades, 4);
    mix({ tense: 0.42 });
    this.aim('Тримай клуб, поки Рута бинтує', V(-2, 1.5, -91));
    this.prog = 0;
    this.left = 12;
    this.spawnT = 0;
    ui.hint('Тримайся біля вікон. Набої в ящику під вікном', 6);
    await this.wait(4);
    B.p.hidden = true;
    B.order = { x: -14.5, z: -90 };
    await this.until(() => {
      if (this.prog > 0.34) this.once('l1', () => ui.say('student', 'Чуєте? Півень. Він тут один лишився.', 2.8));
      if (this.prog > 0.68) this.once('l2', () => ui.say('bee', 'Їду! Дві хвилини… Ні, одну!', 2.2, true));
      return this.prog >= 1;
    });
    this.prog = -1;
    ui.prog(null);
    this.vanT = 0;
    G.world.head.emissiveIntensity = 7;
    snd.horn(3, -50);
    ui.say('bee', 'Лелеко! Карета подана!', 2.4, true);
    this.aim('Біжи до «Ластівки»', PARK);
    R.order = { x: -3.4, z: -91, walk: false };
    R.calm = true;
    R.p.look = null;
    await this.until(() => this.vanT > 5.4);
    this.gone = 5;
    for (const f of this.foes)
      if (f.alive) {
        f.mg = false;
        f.press = false;
        f.order = { x: f.p.x > 0 ? 22 : -22, z: f.p.z - 6 };
      }
    E.hot = false;
    h.noHurt = true;
    mix({ tense: 0 });
    let on = false;
    this.use = {
      p: PARK,
      r: 4.2,
      t: 'Сісти в «Ластівку»',
      s: 0.5,
      f: () => {
        on = true;
      },
    };
    await this.until(() => on);
    this.use = null;
    await this.ending();
  }
  private async ending() {
    const G = this.G,
      h = G.hero,
      w = G.world;
    ui.clear();
    ui.hud(false);
    h.lockMove = true;
    G.gun.root.visible = false;
    this.aim('', null);
    for (const f of this.foes) if (f.alive) f.p.free();
    G.env.all = G.env.all.filter((s) => s.team === 'ua' || !s.alive);
    this.foes = this.foes.filter((f) => !f.alive);
    for (const s of [this.bee, this.ruta, this.stud]) s.p.hidden = true;
    this.dawnT = 1;
    const d0 = w.dawn.value,
      t0 = G.mt;
    this.vanT = -1;
    mix({ engine: 0.22, rpm: 1.6, wind: 0.2 });
    music(true);
    G.fade = 1;
    const T = () => G.mt - t0;
    const sun = w.flare;
    sun.color.set(0xffb066);
    G.fl.t = -1;
    G.fl.spr.visible = false;
    G.cine = (cam, dt) => {
      const t = T();
      sun.intensity = t > 6.5 ? 3.6 * smooth(6.5, 8.5, t) : 0;
      sun.position.set(26, 9.5, -19);
      sun.target.position.set(-8.1, 1.3, -3.3);
      sun.target.updateMatrixWorld();
      sun.shadow.needsUpdate = t > 6.4;
      w.dawn.value = lerp(d0, 1, smooth(0, 2, t));
      if (t < 6.5) {
        const k = t / 6.5;
        this.drive(1 - k * 0.62, -1);
        w.van.rotation.x = Math.sin(t * 8.1) * 0.006;
        cam.position.set(-2.9, 1.05 + k * 0.35, lerp(-55.2, -54.2, k));
        cam.lookAt(V(lerp(2.4, 2.9, k), 1.45, lerp(-74, -66, k)));
        cam.fov = 40;
      } else {
        const u = t - 6.5,
          k = smooth(0, 9, u);
        w.van.position.set(1.1, 0, lerp(-26, 34, u / 8.5));
        w.van.rotation.y = -PI / 2;
        cam.position.set(lerp(-3.6, -4.7, k), 1.42, lerp(-2.2, -3.3, k));
        cam.lookAt(V(-8.1, 1.42, -3.4));
        cam.fov = lerp(56, 47, k);
      }
      cam.updateProjectionMatrix();
      void dt;
      mix({ engine: 0.3 / (1 + Math.abs(w.van.position.z - cam.position.z) * 0.16) });
    };
    await this.wait(0.2);
    G.fade = 0;
    await this.wait(1.2);
    ui.say('student', 'А куди ми?', 2.2);
    await this.wait(2.6);
    ui.say('ruta', 'На схід сонця дивись. Решту я скажу.', 3);
    await this.wait(5.2);
    ui.say('bee', 'Весною приїдеш до мене на пасіку. Там тихо.', 3.2);
    await this.wait(5);
    G.finish();
    await this.wait(1e9);
  }
  /** Фургон на дорозі: k від 0 до 1, dir показує, куди дивиться кабіна. */
  private drive(k: number, dir: 1 | -1) {
    const w = this.G.world,
      p = ROAD.getPointAt(k),
      t = ROAD.getTangentAt(k).multiplyScalar(dir);
    w.van.position.copy(p);
    w.van.rotation.y = Math.atan2(t.z, -t.x);
  }
  update(dt: number) {
    const G = this.G,
      h = G.hero,
      w = G.world;
    this.tick();
    if (!G.cine) w.dawn.value = damp(w.dawn.value, this.dawnT, 0.25, dt);
    if (this.pick.on && Math.hypot(h.pos.x - this.pick.x, h.pos.z - this.pick.z) < 1.7) {
      this.pick.on = false;
      h.tubes = 3;
      snd.tape();
      ui.hint('Узято: <b>3</b> гранатомети «Муха»', 3);
    }
    G.tubePick.visible = this.pick.on;
    if (this.use) {
      const u = this.use,
        n = Math.hypot(h.pos.x - u.p.x, h.pos.z - u.p.z) < u.r;
      if (n && G.keys.has('KeyE')) {
        if (!this.hold) snd.wrap();
        this.hold += dt / u.s;
        if (Math.random() < dt * 1.6) snd.wrap();
        if (this.hold >= 1) {
          this.hold = 0;
          ui.prompt(null);
          u.f();
        }
      } else this.hold = Math.max(0, this.hold - dt * 2);
      ui.prompt(this.use && n ? u.t : null, this.hold);
    } else ui.prompt(null);
    if (this.prog >= 0) {
      this.prog = Math.min(1, this.prog + dt / 70);
      this.dawnT = lerp(0.16, 0.62, this.prog);
      ui.prog('Рута бинтує', this.prog);
      this.spawnT -= dt;
      if (this.spawnT <= 0 && this.left > 0 && this.alive() < (this.prog < 0.25 ? 2 : this.prog < 0.7 ? 3 : 4)) {
        this.spawnT = rnd(3, 5.6);
        this.left--;
        const S = [
            [-3, -58],
            [6.8, -62],
            [-9, -66],
            [3, -56],
            [20, -80],
            [-19, -82],
          ],
          c = S[(Math.random() * S.length) | 0];
        if (Math.hypot(c[0] - h.pos.x, c[1] - h.pos.z) > 14) this.foe(c[0], c[1], { set: { press: this.prog > 0.25 } });
      }
    }
    if (this.vanT >= 0) {
      this.vanT += dt;
      const k = smooth(0, 5.2, this.vanT);
      this.drive(k, 1);
      w.van.rotation.z =
        -Math.sin(this.vanT * 7) * 0.01 * (1 - k) - smooth(0.8, 1, k) * (1 - smooth(5.2, 6, this.vanT)) * 0.03;
      mix({
        engine: 0.34 / (1 + Math.hypot(h.pos.x - w.van.position.x, h.pos.z - w.van.position.z) * 0.05),
        rpm: lerp(2, 1, k),
      });
      const v = w.van.position;
      if (Math.hypot(h.pos.x - v.x, h.pos.z - v.z) < 2) h.pos.x += (h.pos.x < v.x ? -1 : 1) * dt * 5;
      for (const f of this.foes)
        if (f.alive && Math.hypot(f.p.x - v.x, f.p.z - v.z) < 1.8 && this.vanT < 5)
          f.hurt(999, 0, 0.6, -1, 1, 'boom', 1, 5);
    }
    if (this.gone > 0 && (this.gone -= dt) <= 0)
      for (const f of this.foes)
        if (f.alive) {
          f.p.free();
          f.p.hidden = true;
          f.hp = 0;
          f.p.dead = true;
          f.p.still = true;
        }
    for (const f of this.foes)
      if (
        f.p.dead &&
        !f.p.hidden &&
        f.p.rt > 0.6 &&
        !this.looted.has(f) &&
        h.ammo < 210 &&
        Math.hypot(f.p.j.P.x - h.pos.x, f.p.j.P.z - h.pos.z) < 1.5
      ) {
        this.looted.add(f);
        h.ammo += 24;
        snd.tape();
        ui.hint('Набої <b>+24</b>', 1.6);
      }
    // Набоїв на донці: хтось зі своїх кидає магазини, щоб бій не зайшов у глухий кут.
    this.gift -= dt;
    if (h.alive && h.mag + h.ammo < 24 && this.gift <= 0) {
      this.gift = 22;
      h.ammo += 90;
      snd.tape();
      const w: Who = this.bee.p.dead ? 'ruta' : 'bee';
      ui.say(w, 'Лелеко, лови магазини! Бий коротко!', 2.2);
      ui.hint('Набої <b>+90</b>', 2.5);
    }
    const b = this.box;
    b.t -= dt;
    if (b.t <= 0 && Math.hypot(h.pos.x - b.x, h.pos.z - b.z) < 1.6 && (h.ammo < 120 || h.nades < 4)) {
      b.t = 12;
      h.ammo = Math.max(h.ammo, 180);
      h.nades = Math.max(h.nades, 4);
      snd.tape();
      ui.hint('Ящик: набої та гранати поповнено', 2.6);
    }
    mix({ fire: 0.55 / (1 + Math.hypot(h.pos.x - 14, h.pos.z + 25) * 0.12) });
  }
}
