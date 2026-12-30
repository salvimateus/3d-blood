// A scripted player that finishes the game with plain input, in Node and in the browser.
function createPilot(log) {
  const plan = [];
  const go = (x, z, extra = {}) => plan.push({ type: 'go', x, z, near: 0.8, limit: 20, ...extra });
  const eat = (i) => plan.push({ type: 'eat', i, limit: 12 });
  for (const i of [0, 1, 3, 5, 4, 7]) eat(i);
  go(-6.2, 0.3, { near: 0.9 });
  go(-3.4, 0.3, { flat: true });
  for (const i of [11, 12, 17]) eat(i);
  go(0, -3.6, { near: 0.7 });
  plan.push({ type: 'switch', limit: 40 });
  go(3.2, 2.2);
  plan.push({ type: 'eat', i: 20, limit: 20 });
  go(3.0, 2.0, { near: 1.0 });
  go(4.4, 0, { near: 0.9 });
  go(6.0, 0.6);
  go(5.9, 3.2, { near: 0.6 });
  plan.push({ type: 'pot', limit: 30 });
  go(5.7, 1.0, { near: 1.0 });
  go(6.0, -5.4, { near: 0.8 });
  plan.push({ type: 'climb', z: -1, limit: 30 });
  go(11.2, 3.1, { near: 0.45, high: true, limit: 30 });
  plan.push({ type: 'drop', limit: 8 });
  plan.push({ type: 'eat', i: 22, limit: 30 });
  go(10.5, 3.1, { near: 0.45, limit: 30 });
  go(10.9, -6.0, { near: 0.9, limit: 20 });
  plan.push({ type: 'climb', z: -1, limit: 30 });
  go(7.3, -3.0, { near: 0.5, high: true, limit: 30 });
  plan.push({ type: 'drop', limit: 8 });
  go(8.0, -3.2, { near: 0.8 });
  plan.push({ type: 'drain', limit: 40 });

  let step = 0;
  let frames = 0;
  let phase = 0;
  const next = (why) => {
    log?.(`step ${step} ${plan[step].type} ${plan[step].i ?? ''} ${why}`);
    step++;
    frames = 0;
    phase = 0;
  };
  let total = 0;
  return {
    get done() { return step >= plan.length; },
    get step() { return step; },
    get seconds() { return total; },
    input(f, things) {
      const input = { dt: 1 / 60, aspect: 1.77, stalks: 1 };
      if (!f || step >= plan.length) return input;
      const task = plan[step];
      frames++;
      total += 1 / 60;
      const [x, y, z] = [f[20], f[21], f[22]];
      const toward = (tx, tz) => {
        const dx = tx - x;
        const dz = tz - z;
        const d = Math.hypot(dx, dz);
        const k = Math.min(1, d / 0.6 + 0.35);
        input.moveX = (dx / Math.max(d, 1e-3)) * k;
        input.moveY = (-dz / Math.max(d, 1e-3)) * k;
        return d;
      };
      if (frames > (task.limit ?? 20) * 60) {
        next('TIMEOUT');
        return input;
      }
      if (task.type === 'go') {
        input.flat = task.flat;
        const d = toward(task.x, task.z);
        if (d < task.near) next('ok');
        // Something in the way: a hop now and then.
        else if (!task.flat && !task.high && frames % 240 === 200) input.jump = true;
      } else if (task.type === 'eat') {
        const at = task.i * 12;
        const state = things[at + 8];
        if (state === 2) next('ok');
        else {
          const d = toward(things[at], things[at + 2]);
          if (d < 1.6 && frames % 90 === 30) input.dash = true;
          if (things[at + 1] > y + 0.4 && d < 1.6 && frames % 120 === 0) input.jump = true;
          if (frames > 420 && frames % 200 < 40) { input.moveX = -input.moveX; input.moveY = -input.moveY; }
        }
      } else if (task.type === 'switch') {
        if (f[35]) return next('gate open'), input;
        input.aim = true;
        const [ax, ay] = [f[28], f[29]];
        input.lookX = Math.max(-0.02, Math.min(0.02, -ax * 0.006));
        input.lookY = Math.max(-0.015, Math.min(0.015, (ay - 2.6) * 0.01));
        if (frames > 60 && frames % 90 === 0 && Math.abs(ax) < 0.4 && Math.abs(ay - 2.6) < 0.5) input.spit = true;
        if (frames % 90 === 45) log?.(`aim ${ax.toFixed(2)} ${ay.toFixed(2)} ${f[30].toFixed(2)} inside ${f[33]}`);
      } else if (task.type === 'pot') {
        const key = 21 * 12;
        if (things[key + 8] === 2 && phase === 1) phase = 2;
        const inside = Math.hypot(x - 7.4, z - 3.2) < 0.75 && y < 1.3;
        if (phase === 0) {
          toward(7.4, 3.2);
          if (inside) phase = 1;
        } else if (phase === 1) {
          if (Math.hypot(x - 7.4, z - 3.2) > 0.4) toward(7.4, 3.2);
          else {
            const d = toward(things[key], things[key + 2]);
            if (d < 0.2) input.moveX = input.moveY = 0;
          }
        } else {
          toward(4.0, 3.2);
          if (x < 6.0) next('out with the key');
        }
      } else if (task.type === 'climb') {
        input.moveY = -task.z;
        if (y > 5.2) next('on the ceiling');
      } else if (task.type === 'drop') {
        if (frames === 5) input.jump = true;
        if (frames > 60 && y < 1.4) next('down');
        else if (frames % 90 === 0) input.jump = true;
      } else if (task.type === 'drain') {
        if (f[36]) return next('drained'), input;
        if (z > -4.3 && y < 1.0) toward(8.2, -6.0);
        else if (y > 1.25) toward(8.2, -5.8);
        else if (z > -4.9) toward(8.2, -6.0);
      }
      return input;
    },
  };
}
