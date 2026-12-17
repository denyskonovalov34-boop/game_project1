import * as THREE from 'three';
import { clamp, damp, lerp, rnd, smooth } from './util';
import { snd } from './audio';
import type { Game } from './main';
/** Гравець: рух, прицілювання, віддача, пульс. */
export const keys = new Set<string>();
export const tapped = new Set<string>();
export const mouse = { dx: 0, dy: 0, l: false, r: false, lc: false, wheel: 0 };
export const opt = { sens: 1, vol: 0.8, q: 'auto', diff: 1, seen: false };
const V = () => new THREE.Vector3(),
  A = V(),
  D = V(),
  R = V();
export class Hero {
  pos = V().set(0.3, 0, 4.4);
  eye = V();
  vel = V();
  yaw = 0;
  pitch = 0;
  crouch = 0;
  crouchOn = false;
  hp = 100;
  alive = true;
  air = false;
  step = 0;
  shake = 0;
  rp = 0;
  ry = 0;
  rpT = 0;
  hurtT = 9;
  daze = 0;
  hurtV = 0;
  bob = 0;
  lean = 0;
  fov = 72;
  lockMove = false;
  vault: { a: THREE.Vector3; b: THREE.Vector3; t: number; h: number } | null = null;
  noHurt = false;
  mag = 30;
  ammo = 150;
  nades = 3;
  tubes = 0;
  cd = 0;
  shots = 0;
  hits = 0;
  nadeAt = -1;
  used = 0;
  heat = 0;
  fwd = V();
  dirs: { a: number; t: number }[] = [];
  bpm = 74;
  beat = 0;
  ph = 0;
  stam = 1;
  landV = 0;
  constructor(public G: Game) {}
  hurt(d: number, x: number, z: number) {
    if (!this.alive || this.noHurt) return;
    this.hp -= d;
    this.hurtT = 0;
    this.hurtV = Math.min(1, this.hurtV + 0.34);
    this.shake = Math.min(1, this.shake + 0.3);
    this.rp += rnd(-0.012, 0.02);
    this.ry += rnd(-0.016, 0.016);
    snd.hurt();
    this.dirs.push({ a: Math.atan2(-(x - this.pos.x), -(z - this.pos.z)), t: 1.1 });
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.G.dead();
    }
  }
  near(_s: number) {
    this.shake = Math.min(1, this.shake + 0.05);
    this.daze = Math.max(this.daze, 0.05);
  }
  kick(k: number) {
    this.shake = Math.min(1.4, this.shake + k);
  }
  get face() {
    return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
  }
  get dir() {
    return D.set(
      -Math.sin(this.yaw + this.ry) * Math.cos(this.pitch + this.rp),
      Math.sin(this.pitch + this.rp),
      -Math.cos(this.yaw + this.ry) * Math.cos(this.pitch + this.rp),
    );
  }
  update(dt: number, act: boolean) {
    const G = this.G,
      g = G.gun,
      S = G.world.space,
      P = this.pos,
      K = act && this.alive && !this.lockMove,
      k = (c: string) => K && keys.has(c);
    this.hurtT += dt;
    if (this.alive && this.hurtT > 4.2 && this.hp < 100) this.hp = Math.min(100, this.hp + dt * 17);
    this.hurtV = damp(this.hurtV, this.hp < 42 ? 0.42 - this.hp * 0.006 : 0, 2.6, dt);
    this.daze = damp(this.daze, 0, this.daze > 0.2 ? 0.9 : 5, dt);
    this.shake = damp(this.shake, 0, 4.2, dt);
    for (let i = this.dirs.length - 1; i >= 0; i--) if ((this.dirs[i].t -= dt) <= 0) this.dirs.splice(i, 1);
    const z = g.ads,
      sn = 0.0021 * opt.sens * lerp(1, 0.58, z);
    if (act && this.alive) {
      this.yaw -= mouse.dx * sn;
      this.pitch = clamp(this.pitch - mouse.dy * sn, -1.5, 1.5);
    }
    if (K && (tapped.has('KeyC') || tapped.has('ControlLeft'))) this.crouchOn = !this.crouchOn;
    let mx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0),
      mz = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    const ml = Math.hypot(mx, mz);
    if (ml > 1) {
      mx /= ml;
      mz /= ml;
    }
    let run = k('ShiftLeft') && mz > 0.3 && !mouse.r && g.rel < 0 && this.stam > 0.02;
    if (run && this.crouchOn && S.head(P.x, P.z, 0.3, P.y + 1.2, P.y + 1.75)) this.crouchOn = false;
    if (this.crouchOn) run = false;
    this.stam = clamp(this.stam + dt * (run && ml ? -0.07 : 0.16));
    const cT = this.crouchOn || !S.head(P.x, P.z, 0.28, P.y + 1.25, P.y + 1.72) ? 1 : 0;
    this.crouch = damp(this.crouch, cT, 11, dt);
    const sp = (run ? 5.7 : lerp(3.5, 1.7, this.crouch)) * lerp(1, 0.56, z) * (mz < 0 ? 0.82 : 1),
      s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      vx = (mx * c - mz * s) * sp,
      vz = (-mx * s - mz * c) * sp,
      ac = this.air ? 1.6 : 11;
    this.vel.x = damp(this.vel.x, vx, ac, dt);
    this.vel.z = damp(this.vel.z, vz, ac, dt);
    if (this.vault) {
      const v = this.vault;
      v.t += dt / 0.46;
      const u = clamp(v.t),
        e = u * u * (3 - 2 * u);
      P.lerpVectors(v.a, v.b, e);
      P.y = lerp(v.a.y, v.b.y, e) + Math.sin(Math.min(1, u * 1.15) * Math.PI) * v.h * 0.82;
      this.lean = Math.sin(u * Math.PI) * 0.07;
      if (u >= 1) {
        this.vault = null;
        this.air = true;
        this.vel.y = -1;
      }
    } else {
      if (K && tapped.has('Space')) {
        if (this.crouchOn) this.crouchOn = false;
        else if (!this.air && !this.tryVault()) {
          this.vel.y = 4.3;
          this.air = true;
        }
      }
      this.vel.y -= 12.5 * dt;
      P.x += this.vel.x * dt;
      P.z += this.vel.z * dt;
      S.push(P, 0.31, P.y + 0.36, P.y + lerp(1.7, 1.15, this.crouch));
      P.y += this.vel.y * dt;
      const fl = Math.max(S.floor(P.x, P.z, 0.2, P.y + 0.4), G.world.blocks.heapAt(P.x, P.z) * 0.55);
      if (P.y <= fl) {
        if (this.air && this.vel.y < -3) {
          this.landV = -this.vel.y;
          g.land = clamp(-this.vel.y / 6);
          this.shake += 0.12;
          snd.land();
        }
        P.y = this.air ? fl : damp(P.y, fl, 16, dt);
        if (P.y < fl - 0.3) P.y = fl;
        this.vel.y = 0;
        this.air = false;
      } else if (P.y > fl + 0.42) this.air = true;
      else if (!this.air && this.vel.y <= 0) {
        P.y = damp(P.y, fl, 14, dt);
        this.vel.y = 0;
      }
    }
    const hs = Math.hypot(this.vel.x, this.vel.z),
      runs = run && hs > 3.8;
    if (!this.air && hs > 0.5 && !this.vault) {
      this.ph += (hs * dt) / (runs ? 1.32 : lerp(0.86, 0.66, this.crouch));
      if (this.ph > 1) {
        this.ph -= 1;
        snd.step(runs, Math.abs(P.x) < 3.6);
      }
    }
    const bw = clamp(hs / 4) * lerp(1, 0.22, z) * (this.air ? 0 : 1),
      by = Math.abs(Math.sin(this.ph * Math.PI)) * 0.042 * bw,
      bxx = Math.sin((this.ph + (this.step % 2)) * Math.PI) * 0.012 * bw;
    this.lean = damp(this.lean, -mx * 0.012 - bxx, 7, dt);
    if (this.alive)
      this.eye.set(P.x + c * bxx, P.y + lerp(1.64, 0.98, this.crouch) + by - g.land * 0.06, P.z - s * bxx);
    // Зброя
    this.cd -= dt;
    this.heat = Math.max(0, this.heat - dt * 2.4);
    const kp = this.rp;
    this.rp = damp(this.rp, 0, this.cd > -0.06 ? 2 : 8, dt);
    if (this.cd > -0.1 && kp > this.rp) this.pitch += (kp - this.rp) * 0.32;
    this.ry = damp(this.ry, 0, 8, dt);
    if (K && !this.vault) {
      if (tapped.has('Digit1')) g.swap('ak');
      if (tapped.has('Digit2') || (mouse.wheel && this.tubes && g.which === 'ak')) {
        if (this.tubes) g.swap('tube');
        else snd.dry();
      } else if (mouse.wheel) g.swap('ak');
      if (tapped.has('KeyR')) this.reload();
      if (tapped.has('KeyG') && this.nades > 0 && this.nadeAt < 0 && g.thr < 0) {
        this.nades--;
        g.thr = 0;
        this.nadeAt = 0.3;
        snd.pin();
      }
      if (this.nadeAt >= 0) {
        this.nadeAt -= dt;
        if (this.nadeAt < 0) {
          A.copy(this.dir);
          G.throwNade(
            this.eye.x + A.x * 0.4,
            this.eye.y + A.y * 0.4 - 0.06,
            this.eye.z + A.z * 0.4,
            A.x * 15.5 + this.vel.x * 0.7,
            A.y * 15.5 + 3.1,
            A.z * 15.5 + this.vel.z * 0.7,
          );
        }
      }
      const fire = g.which === 'ak' ? mouse.l : mouse.lc;
      if (fire && this.cd <= 0 && !g.busy && g.rel < 0 && g.sprint < 0.35) {
        if (g.which === 'ak') {
          if (this.mag > 0) this.shoot();
          else {
            if (mouse.lc) snd.dry();
            this.cd = 0.16;
            if (this.ammo > 0) this.reload();
          }
        } else if (this.tubes > 0) {
          this.tubes--;
          this.cd = 1.1;
          this.used++;
          g.kick();
          this.kick(0.55);
          snd.tube();
          R.copy(this.dir);
          G.rocket(g.tip, R, true);
          this.rp += 0.035;
          setTimeout(() => {
            if (!this.tubes) g.swap('ak');
          }, 650);
        }
      }
    } else if (!this.alive) this.nadeAt = -1;
    g.update(dt, {
      ads: K && mouse.r,
      speed: hs,
      run: runs,
      mx: act ? mouse.dx : 0,
      my: act ? mouse.dy : 0,
      strafe: mx * Math.min(1, hs / 3),
      air: this.air,
      crouch: this.crouch,
    });
    if (g.rel >= 0 && g.rel > 0.7 && this.mag < 30 && this.ammo > 0) {
      const n = Math.min(30 - this.mag, this.ammo);
      this.mag += n;
      this.ammo -= n;
    }
    // Камера
    const cm = G.cam,
      q = this.shake * this.shake,
      t = G.t;
    this.fov = damp(this.fov, lerp(72, 50, g.ads) + (runs ? 5 : 0), 12, dt);
    if (Math.abs(cm.fov - this.fov) > 0.02) {
      cm.fov = this.fov;
      cm.updateProjectionMatrix();
    }
    if (!this.alive) {
      this.eye.y = damp(this.eye.y, P.y + 0.22, 4, dt);
      this.lean = damp(this.lean, 0.9, 3, dt);
    }
    cm.position.copy(this.eye);
    cm.position.y += Math.sin(t * 61) * q * 0.03;
    cm.rotation.set(
      this.pitch + this.rp + Math.sin(t * 47) * q * 0.03,
      this.yaw + this.ry + Math.sin(t * 53 + 2) * q * 0.025,
      this.lean + Math.sin(t * 39 + 1) * q * 0.04,
      'YXZ',
    );
    cm.updateMatrixWorld();
    const bT = lerp(72, 168, 1 - this.hp / 100) + (runs ? 26 : 0) + (G.env.hot ? 22 : 0);
    this.bpm = damp(this.bpm, bT, 0.7, dt);
    this.beat += (dt * this.bpm) / 60;
    if (this.beat > 1) {
      this.beat -= 1;
      if (this.hp < 45 && this.alive) snd.heart();
    }
  }
  tryVault() {
    const S = this.G.world.space,
      P = this.pos,
      fx = -Math.sin(this.yaw),
      fz = -Math.cos(this.yaw);
    for (const d of [0.45, 0.65, 0.85]) {
      const x = P.x + fx * d,
        z = P.z + fz * d;
      let top = 0;
      S.near(x, z, 0.1, (b) => {
        if (b.kind === 'none') {
          top = 9;
          return;
        }
        if (x > b.x0 - 0.06 && x < b.x1 + 0.06 && z > b.z0 - 0.06 && z < b.z1 + 0.06 && b.y0 < P.y + 1.2)
          top = Math.max(top, b.y1);
      });
      const h = top - P.y;
      if (h < 0.42 || h > 1.5) continue;
      if (!S.head(x, z, 0.2, top + 0.02, top + 0.95)) continue;
      for (const e of [1.5, 1.9, 2.3]) {
        const X = P.x + fx * e,
          Z = P.z + fz * e;
        if (S.head(X, Z, 0.3, P.y + 0.42, P.y + 1.6)) {
          this.vault = { a: P.clone(), b: new THREE.Vector3(X, P.y, Z), t: 0, h: h + 0.05 };
          this.vel.set(fx * 2.4, 0, fz * 2.4);
          return true;
        }
      }
    }
    return false;
  }
  reload() {
    const g = this.G.gun;
    if (g.which !== 'ak' || g.rel >= 0 || this.mag >= 30 || this.ammo <= 0 || g.busy) return;
    g.reload(this.mag ? 2.15 : 2.5);
    snd.reload(g.relT);
  }
  shoot() {
    const G = this.G,
      g = G.gun,
      z = g.ads;
    this.mag--;
    this.shots++;
    this.cd = 0.092;
    snd.shot();
    const hs = Math.hypot(this.vel.x, this.vel.z),
      sp =
        lerp(0.011 + hs * 0.0035 + this.heat * 0.007, 0.0009 + hs * 0.0007 + this.heat * 0.0014, z) *
          lerp(1, 0.75, this.crouch) +
        (this.air ? 0.03 : 0);
    A.copy(this.dir);
    A.x += (Math.random() - 0.5) * 2 * sp;
    A.y += (Math.random() - 0.5) * 2 * sp;
    A.z += (Math.random() - 0.5) * 2 * sp;
    A.normalize();
    G.bullet(this.eye, A, g.tip);
    g.kick();
    this.heat = Math.min(1.4, this.heat + 0.17);
    const k = lerp(1, 0.78, z) * lerp(1, 0.8, this.crouch);
    this.rp += 0.0118 * k * (1 + this.heat * 0.35);
    this.ry += rnd(-0.0062, 0.0075) * k;
    this.shake = Math.min(0.5, this.shake + 0.05);
    R.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    G.fx.casing(
      g.shell.x,
      g.shell.y,
      g.shell.z,
      R.x * rnd(1.4, 2.4) + this.vel.x,
      rnd(1.2, 2.2),
      R.z * rnd(1.4, 2.4) + this.vel.z,
    );
    G.fx.flash(g.tip, A, 1 - z * 0.45, true);
    this.kickView();
  }
  kickView() {
    /* місце для особливих ефектів пострілу */
  }
}
void smooth;
