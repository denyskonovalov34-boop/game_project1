import { clamp, lerp, smooth, TAU } from './util';
import { opt } from './hero';
/** Інтерфейс: горизонт, що світлішає, пульс замість смужки здоров’я, репліки. */
export const $ = <T extends HTMLElement = HTMLElement>(i: string) => document.getElementById(i) as T;
const set = (e: HTMLElement, v: string) => {
  if (e.textContent !== v) e.textContent = v;
};
const again = (e: HTMLElement, c: string) => {
  e.classList.remove(c);
  void e.offsetWidth;
  e.classList.add(c);
};
export type Who = 'ruta' | 'bee' | 'student' | 'you' | 'radio';
export const NAME: Record<Who, string> = {
  ruta: 'Рута',
  bee: 'Бджоляр',
  student: 'Студент',
  you: 'Лелека',
  radio: 'Рація',
};
const PANELS = ['title', 'pause', 'dead', 'end', 'card'];
let subT = 0,
  goalT = 0,
  hintT = 0,
  last: any = {},
  ecgX = 0,
  ecgV = 0;
const H: number[] = [];
export const ui = {
  panel: 'title' as string | null,
  show(id: string | null, focus?: string) {
    this.panel = id;
    PANELS.forEach((p) => {
      $(p).hidden = p !== id;
    });
    document.documentElement.classList.toggle('menu', !!id && id !== 'card');
    if (focus) requestAnimationFrame(() => $(focus)?.focus({ preventScroll: true }));
  },
  hud(on: boolean) {
    $('hud').hidden = !on;
  },
  say(w: Who, t: string, dur: number, radio = false) {
    const e = $('sub');
    e.hidden = false;
    e.dataset.w = w;
    set($('sname'), NAME[w] + (radio ? ', рація' : ''));
    set($('stext'), t);
    again(e, 'in');
    subT = dur;
  },
  goal(t: string) {
    if (last.goal === t) return;
    last.goal = t;
    set($('goalt'), t);
    const e = $('goal');
    e.hidden = !t;
    again(e, 'new');
    goalT = 5;
  },
  hint(h: string, dur = 6) {
    const e = $('hint');
    e.innerHTML = h;
    e.hidden = false;
    again(e, 'in');
    hintT = dur;
  },
  unhint() {
    hintT = Math.min(hintT, 0.1);
  },
  prompt(t: string | null, p = 0) {
    const e = $('prompt');
    if (!t) {
      e.hidden = true;
      return;
    }
    e.hidden = false;
    set($('ptext'), t);
    e.style.setProperty('--p', String(p));
  },
  card(t: string, s: string) {
    set($('cardt'), t);
    set($('cards'), s);
    this.show('card');
  },
  ammo(m: number, r: number, n: number, tb: number, which: string, rel: boolean) {
    const k = [m, r, n, tb, which, rel].join();
    if (last.am === k) return;
    last.am = k;
    set($('mag'), which === 'tube' ? String(tb) : String(m));
    set($('res'), which === 'tube' ? 'одноразових' : String(r));
    $('ammo').classList.toggle('low', which === 'ak' && m <= 8);
    $('ammo').classList.toggle('rel', rel);
    $('nn').classList.toggle('none', !n);
    set($('nc'), String(n));
    $('tn').hidden = !tb && which === 'ak';
    set($('tc'), String(tb));
    $('tn').classList.toggle('on', which === 'tube');
  },
  cross(g: number, on: boolean, hot: boolean) {
    const e = $('cross');
    e.style.opacity = on ? '1' : '0';
    e.style.setProperty('--g', g.toFixed(1) + 'px');
    e.classList.toggle('hot', hot);
  },
  mark(kill: boolean, head: boolean) {
    const e = $('hm');
    e.className = kill ? 'kill' : head ? 'head' : '';
    again(e, 'go');
  },
  mk(id: string, x: number, y: number, on: boolean, t = '', edge = false) {
    let e = document.getElementById('m-' + id);
    if (!e) {
      if (!on) return;
      e = document.createElement('div');
      e.id = 'm-' + id;
      e.className = id.startsWith('n-') ? 'nm' : 'mk';
      e.innerHTML = '<i></i><b></b>';
      $('marks').append(e);
    }
    e.hidden = !on;
    if (!on) return;
    e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    e.classList.toggle('edge', edge);
    set(e.querySelector('b')!, t);
  },
  dirs(L: { a: number; t: number }[], yaw: number) {
    const h = L.map(
      (d) =>
        `<i style="transform:rotate(${(-(d.a - yaw) * 57.2958).toFixed(1)}deg);opacity:${clamp(d.t).toFixed(2)}"></i>`,
    ).join('');
    if (last.dr !== h) {
      last.dr = h;
      $('dirs').innerHTML = h;
    }
  },
  dawn(v: number) {
    const k = Math.round(v * 500);
    if (last.dw === k) return;
    last.dw = k;
    $('hor').style.setProperty('--v', String(v));
    const m = Math.round(lerp(4 * 60 + 52, 6 * 60 + 31, v));
    set($('clock'), `0${(m / 60) | 0}:${String(m % 60).padStart(2, '0')}`);
  },
  prog(t: string | null, v = 0) {
    const e = $('prog');
    if (t === null) {
      e.hidden = true;
      return;
    }
    e.hidden = false;
    set($('prt'), t);
    e.style.setProperty('--v', String(v));
  },
  /** Кардіограма: що менше здоров’я, то частіші й нижчі удари. */
  pulse(dt: number, beat: number, bpm: number, hp: number) {
    const c = $<HTMLCanvasElement>('ecg'),
      x = c.getContext('2d')!,
      W = c.width,
      Hh = c.height,
      n = dt * 96;
    ecgX += n;
    const b = beat,
      s = (m: number, w: number) => Math.exp(-(((b - m) / w) ** 2));
    ecgV =
      s(0.12, 0.035) * 0.13 - s(0.2, 0.012) * 0.18 + s(0.235, 0.014) - s(0.275, 0.014) * 0.32 + s(0.46, 0.05) * 0.2;
    while (ecgX >= 1) {
      ecgX -= 1;
      H.push(ecgV);
    }
    while (H.length > W) H.shift();
    x.clearRect(0, 0, W, Hh);
    const k = 1 - hp / 100,
      col = `${lerp(226, 255, k) | 0},${lerp(224, 74, k) | 0},${lerp(212, 52, k) | 0}`;
    x.lineWidth = 2.4;
    x.lineJoin = 'round';
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, `rgba(${col},0)`);
    g.addColorStop(1, `rgba(${col},.95)`);
    x.strokeStyle = g;
    x.beginPath();
    H.forEach((v, i) => {
      const y = Hh * 0.66 - v * Hh * 0.56 * lerp(1, 0.62, k);
      i ? x.lineTo(i, y) : x.moveTo(i, y);
    });
    x.stroke();
    if (H.length) {
      x.fillStyle = `rgba(${col},1)`;
      x.beginPath();
      x.arc(H.length - 2, Hh * 0.66 - H[H.length - 1] * Hh * 0.56 * lerp(1, 0.62, k), 2.8, 0, TAU);
      x.fill();
    }
    set($('bpm'), String(Math.round(bpm)));
    $('vit').classList.toggle('low', hp < 45);
  },
  tick(dt: number) {
    if (subT > 0 && (subT -= dt) <= 0) $('sub').hidden = true;
    if (hintT > 0 && (hintT -= dt) <= 0) $('hint').hidden = true;
    if (goalT > 0 && (goalT -= dt) <= 0) $('goal').classList.remove('new');
  },
  clear() {
    subT = hintT = 0;
    $('sub').hidden = $('hint').hidden = true;
    this.prompt(null);
    this.prog(null);
    last.goal = null;
    for (const e of $('marks').children) (e as HTMLElement).hidden = true;
  },
};
void smooth;
void opt;
