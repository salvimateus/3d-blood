// Takes: a recording of commands, the timeline file that holds them, and the BVH export.
// The words of the file are those of tools/film.py.
const FILM_NAMES = ['Hips', 'Chest', 'Head', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'LeftUpperArm', 'LeftLowerArm',
  'LeftHand', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot'];
const FILM_PARENT = [-1, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 10, 0, 12, 13];
const FILM_ENDS = [2, 5, 8, 11, 14];
const CMD = 16;
const ROW = 18;
const ONE_SHOTS = { jump: 4, crouch: 5, punch: 6, limp: 7, kick: 15 };
const radians = (degrees) => (degrees * Math.PI) / 180;

function rowsOf(events) {
  const rows = new Float32Array(events.length * ROW);
  events.forEach((event, i) => {
    const row = rows.subarray(i * ROW, (i + 1) * ROW);
    row.set('at' in event ? [0, event.at] : [1, event.after ?? 0]);
    const command = row.subarray(2);
    command[0] = -1;
    for (const action of [event.do].flat()) {
      if (action === 'walk' || action === 'run') {
        command[3] = action === 'run' ? 1 : 0;
        if (event.to) command.set([2, event.to[0], event.to[1]], 0);
        else command.set([1, radians(event.heading)], 0);
      } else if (action === 'stop') {
        command[0] = 0;
      } else if (action === 'turn') {
        command.set([3, radians(event.heading)], 0);
      } else if (action === 'ball') {
        command[8] = event.origin ? 2 : 1;
        if (event.origin) command.set([...event.origin, ...event.direction], 9);
      } else if (action in ONE_SHOTS) {
        command[ONE_SHOTS[action]] = action === 'crouch' ? event.hold ?? 1 : 1;
      } else {
        throw new Error(`ação desconhecida: ${action}`);
      }
    }
  });
  return rows;
}

// Builds a timeline from the commands of a live take, one event for each change.
function createRecorder(seed) {
  const events = [];
  let steps = 0;
  let movement = '0,0,0';
  // The event of a crouch that still grows while the button is down.
  let crouch = null;
  return {
    add(command) {
      const [kind, a, , run] = command;
      const event = { at: steps / 30 };
      const actions = [];
      const now = `${kind},${kind ? a : 0},${kind ? run : 0}`;
      if (now !== movement) {
        movement = now;
        if (kind === 0) actions.push('stop');
        else {
          actions.push(run ? 'run' : 'walk');
          event.heading = (a * 180) / Math.PI;
        }
      }
      for (const name of ['jump', 'punch', 'kick', 'limp']) if (command[ONE_SHOTS[name]] > 0.5) actions.push(name);
      if (command[ONE_SHOTS.crouch] > 0) {
        if (!crouch) {
          actions.push('crouch');
          crouch = event;
          crouch.hold = 0;
        }
        crouch.hold += 1 / 30;
      }
      if (command[8] > 0.5) {
        actions.push('ball');
        if (command[8] > 1.5) {
          event.origin = Array.from(command.subarray(9, 12));
          event.direction = Array.from(command.subarray(12, 15));
        }
      }
      // The event of the crouch is kept itself, so that its hold grows.
      if (actions.length) events.push(crouch === event ? Object.assign(event, { do: actions }) : { ...event, do: actions });
      if (!(command[ONE_SHOTS.crouch] > 0)) crouch = null;
      steps += 1;
    },
    timeline: () => ({ seed, variation: 0, duration: steps / 30, events }),
    seconds: () => steps / 30,
  };
}

function checkTimeline(timeline) {
  if (!Array.isArray(timeline?.events)) throw new Error('o arquivo não tem a lista "events"');
  rowsOf(timeline.events);
  return timeline;
}

// `offsets`: 20 points (15 joints and 5 ends). `frames`: one array of channels for each frame.
function bvhText(offsets, frames, fps) {
  const point = (i) => [0, 1, 2].map((k) => offsets[i * 3 + k].toFixed(6)).join(' ');
  const lines = ['HIERARCHY'];
  const joint = (b, depth) => {
    const pad = '  '.repeat(depth);
    lines.push(`${pad}${b === 0 ? 'ROOT' : 'JOINT'} ${FILM_NAMES[b]}`, `${pad}{`, `${pad}  OFFSET ${point(b)}`,
      `${pad}  CHANNELS ${b === 0 ? '6 Xposition Yposition Zposition ' : '3 '}Zrotation Xrotation Yrotation`);
    FILM_PARENT.forEach((parent, child) => parent === b && joint(child, depth + 1));
    if (FILM_ENDS.includes(b)) lines.push(`${pad}  End Site`, `${pad}  {`, `${pad}    OFFSET ${point(15 + FILM_ENDS.indexOf(b))}`, `${pad}  }`);
    lines.push(`${pad}}`);
  };
  joint(0, 0);
  lines.push('MOTION', `Frames: ${frames.length}`, `Frame Time: ${(1 / fps).toFixed(8)}`);
  for (const channels of frames) lines.push(Array.from(channels, (v) => v.toFixed(6)).join(' '));
  return `${lines.join('\n')}\n`;
}

// Contacts, balls and joint positions, in the Z-up coordinates of Blender.
function sidecar(tracks, fps, about) {
  const round = (v) => Math.round(v * 1e5) / 1e5;
  const balls = [];
  for (let i = 0; i < 8; i += 1) {
    const frames = [];
    tracks.forEach((track, n) => {
      const at = 105 + i * 4;
      if (track[at + 3] > 0.5) frames.push([n, round(track[at]), round(track[at + 1]), round(track[at + 2])]);
    });
    if (frames.length) balls.push({ ball: i, radius: 0.13, frames });
  }
  return JSON.stringify({
    ...about, fps, frames: tracks.length, up: 'Z', joints: FILM_NAMES, balls,
    contacts: { left_foot: tracks.map((t) => t[137]), right_foot: tracks.map((t) => t[138]) },
    positions: tracks.map((t) => FILM_NAMES.map((_, b) => [round(t[b * 7]), round(t[b * 7 + 1]), round(t[b * 7 + 2])])),
  });
}

function download(name, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
