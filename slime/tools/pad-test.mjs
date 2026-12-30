// Stub test of the controller selection in web/input.js: an idle device sits at index 0.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const source = readFileSync('/home/salvi/www/salvi/labs/3d-blood/slime/web/input.js', 'utf8');
const rumble = [];
const make = (index, id, mapping, axes, count) => ({
  index, id, mapping, connected: true, axes: Array(axes).fill(0),
  buttons: Array.from({ length: count }, () => ({ pressed: false, value: 0 })),
  vibrationActuator: { playEffect: () => { rumble.push(index); return Promise.resolve(); } },
});
const idle = make(0, 'Idle pad', 'standard', 4, 17);
const real = make(1, 'Xbox Wireless Controller (045e:0b13)', '', 8, 11);
real.axes[2] = real.axes[5] = -1;
let pads = [idle, real];
const element = () => ({ addEventListener() {}, getBoundingClientRect: () => ({}), firstElementChild: { style: {} } });
const createInput = new Function('navigator', 'addEventListener', 'document', 'HTMLButtonElement', `${source}; return createInput;`)(
  { getGamepads: () => pads }, () => {}, { querySelector: element, querySelectorAll: () => [] }, class {});
const input = createInput(element(), () => {}, () => {}, () => {});
input.read(0.016);
real.axes[1] = -1;
let frame = input.read(0.016);
assert.ok(frame.moveY > 0.9, 'the active second device moves');
input.vibrate(1, 1, 50);
assert.deepEqual(rumble, [1], 'vibration goes to the same device');
real.axes[1] = 0;
real.axes[5] = 1;
frame = input.read(0.016);
assert.ok(frame.swallow && frame.dash, 'right trigger of the Linux layout');
real.axes[5] = -1;
idle.buttons[0] = { pressed: true, value: 1 };
frame = input.read(0.016);
assert.ok(frame.jump, 'another device with activity takes over');
pads = [null, real];
idle.buttons[0] = { pressed: false, value: 0 };
input.read(0.016);
real.buttons[0] = { pressed: true, value: 1 };
assert.ok(input.read(0.016).jump, 'after a disconnect the other one is used');
console.log('controller selection ok');
