// Автогравець: іде до мети, ховається, стріляє по тих, кого бачить
window.bot = (o = {}) => {
  const G = window.G,
    h = G.hero,
    K = __t.keys,
    M = __t.mouse,
    T = __t.tapped,
    N = G.env.nav,
    S = G.world.space,
    v = new __t.THREE.Vector3(),
    log = [];
  let path = [],
    pt = 0,
    see = null,
    re = 0,
    sees = 0,
    err = 0,
    ep = 0,
    last = '',
    hurt = 0,
    lastHp = 100,
    stuck = 0,
    lx = 0,
    lz = 0,
    cov = 0;
  const st = { t: 0, dead: 0 };
  return {
    st,
    log,
    async run(sec) {
      const n = Math.round(sec * 60);
      for (let i = 0; i < n; i++) {
        if (G.state === 'dead') {
          st.dead++;
          log.push('✝ загибель на рубежі ' + G.mis.cp + ' (' + Math.round(G.mt) + ' с)');
          G.play(G.mis.cp);
          path = [];
        }
        if (G.state === 'end') return 'end';
        st.t += 1 / 60;
        const m = G.mis;
        if (G.mis.goalT !== last) {
          last = G.mis.goalT;
          log.push(Math.round(G.mt) + 'с: ' + last + ' | hp ' + Math.round(h.hp) + ' ammo ' + (h.mag + h.ammo));
        }
        if (h.hp < lastHp) hurt += lastHp - h.hp;
        lastHp = h.hp;
        // ціль
        if (i % 6 === 0 && !G.mis.goalT.startsWith('Біжи')) {
          see = null;
          let bd = 1e9;
          for (const s of G.env.all) {
            if (!s.alive || s.team === 'ua') continue;
            const d = h.eye.distanceTo(s.p.j.C);
            if (d < bd && d < 70 && (S.clear(h.eye, s.p.j.C) || S.clear(h.eye, s.p.j.H))) {
              bd = d;
              see = s;
            }
          }
        }
        sees = see ? sees + 1 / 60 : 0;
        if (i % 20 === 0) {
          err = (Math.random() - 0.5) * (o.err || 0.02);
          ep = (Math.random() - 0.5) * (o.err || 0.02);
        }
        let tx = null,
          tz = null,
          crouch = false,
          fire = false;
        const aim = (p, k) => {
          const dx = p.x - h.eye.x,
            dy = p.y - h.eye.y,
            dz = p.z - h.eye.z;
          h.yaw +=
            Math.atan2(Math.sin(Math.atan2(-dx, -dz) + err - h.yaw), Math.cos(Math.atan2(-dx, -dz) + err - h.yaw)) * k;
          h.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) + ep - h.pitch) * k;
        };
        const mg = m.foes.find((f) => f.mg && f.alive);
        if (m.pick.on) {
          tx = m.pick.x;
          tz = m.pick.z;
        } else if (m.goal) {
          tx = m.goal.x;
          tz = m.goal.z;
        }
        if (m.goalT.startsWith('Пригнись')) ((crouch = true), (tx = null));
        if (mg && h.tubes > 0) {
          if (G.gun.which !== 'tube') T.add('Digit2');
          aim(v.set(-9.9, 1.5, -49.1), 0.14);
          if (G.gun.which === 'tube' && Math.abs(h.eye.z + 49) < 34 && S.clear(h.eye, v.set(-9.9, 1.5, -48.9)))
            st.f = (st.f || 0) + 1;
          if ((st.f || 0) > 40) {
            M.lc = true;
            st.f = 0;
          }
          tx = m.goal?.x;
        } else if (see) {
          const c = see.p.j.C;
          aim(v.set(c.x, c.y + 0.02, c.z), 0.16);
          fire = sees > (o.react || 0.35);
          M.r = true;
          const d = h.eye.distanceTo(c);
          if (d > 9 && !m.pick.on) tx = null;
          if (d < 6) tx = null;
          crouch = h.hp < 60;
        } else M.r = false;
        if (m.goalT.startsWith('Біжи')) {
          see = null;
        }
        if (m.goalT.startsWith('Тримай клуб')) {
          tx = -2.2;
          tz = -93.4;
          if (Math.hypot(h.pos.x - tx, h.pos.z - tz) < 1) tx = null;
          if (!see) aim(v.set(-2, 1.4, -60), 0.08);
        }
        if (h.hp < 38 && !m.pick.on) {
          crouch = true;
          if (!cov) cov = 2.6;
        }
        if (cov > 0) {
          cov = Math.max(0, cov - 1 / 60);
          crouch = true;
          tx = null;
        }
        K.delete('KeyW');
        K.delete('ShiftLeft');
        if (tx !== null && tx !== undefined) {
          pt -= 1 / 60;
          if (pt <= 0) {
            pt = 0.7;
            path = N.path(h.pos.x, h.pos.z, tx, tz);
          }
          while (path.length && Math.hypot(path[0][0] - h.pos.x, path[0][1] - h.pos.z) < 0.6) path.shift();
          if (path.length) {
            const a = Math.atan2(-(path[0][0] - h.pos.x), -(path[0][1] - h.pos.z));
            if (!see && !(mg && h.tubes))
              ((h.yaw += Math.atan2(Math.sin(a - h.yaw), Math.cos(a - h.yaw)) * 0.2), (h.pitch *= 0.9));
            K.add('KeyW');
            if (see || (mg && h.tubes)) {
              K.delete('KeyW');
              h.vel.x += (-Math.sin(a) * 3 - h.vel.x) * 0.2;
              h.vel.z += (-Math.cos(a) * 3 - h.vel.z) * 0.2;
              h.pos.x += 0;
            }
          }
          if (i % 60 === 0) {
            if (Math.hypot(h.pos.x - lx, h.pos.z - lz) < 0.2) {
              stuck++;
              if (stuck > 3) {
                T.add('Space');
                h.pos.x += (Math.random() - 0.5) * 0.6;
              }
            } else stuck = 0;
            lx = h.pos.x;
            lz = h.pos.z;
          }
        }
        if (crouch !== h.crouchOn && i % 10 === 0) T.add('KeyC');
        M.l = fire && G.gun.which === 'ak';
        if (see && G.gun.which === 'tube' && !mg) T.add('Digit1');
        if (h.mag < 4 && !see) T.add('KeyR');
        if (m.use && Math.hypot(h.pos.x - m.use.p.x, h.pos.z - m.use.p.z) < m.use.r) K.add('KeyE');
        else K.delete('KeyE');
        if (o.nade && see && i % 240 === 0 && h.eye.distanceTo(see.p.j.C) < 24) T.add('KeyG');
        sim(1);
        await null;
        await null;
      }
      st.hurt = Math.round(hurt);
      return G.state;
    },
  };
};
