import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layerAt, notchAt, planNotches, totalRope} from '../src/capstan/layers.mjs';
import {initial, step, yard, layerLabel, commands} from '../src/capstan/game.mjs';
import {openSnapshot, replay, snapshot} from '../src/capstan/replay.mjs';

const scene = yard;
const cmd = action => ({action});
const ratio = n => ({action: 'reeve', ratio: n});
const clone = patch => ({...initial(), ...patch});

test('layer table totals the real rope capacity across every layer', () => {
  assert.equal(totalRope(scene.layers), 38);
  assert.equal(scene.capacity, 38);
});

test('layer lookup reports the layer a wound position actually sits on', () => {
  assert.equal(layerAt(scene.layers, 0).layer.name, 'inner');
  assert.equal(layerAt(scene.layers, 4).layer.name, 'inner');
  assert.equal(layerAt(scene.layers, 6).layer.name, 'middle');
  assert.equal(layerAt(scene.layers, 10).layer.name, 'middle');
  assert.equal(layerAt(scene.layers, 14).layer.name, 'outer');
  assert.equal(layerAt(scene.layers, 38).layer.name, 'outer');
});

test('a forward notch uses the radius of the layer it rides on', () => {
  assert.deepEqual(planNotches(scene.layers, 4, 1, 2).map(n => n.rope), [2, 4]);
  const cross = planNotches(scene.layers, 4, 1, 2);
  assert.deepEqual(cross.map(n => n.layerIndex), [0, 1]);
});

test('a reverse notch unwinds the layer that actually paid the rope', () => {
  // From 10 (outer-layer start) the first reverse notch finishes the middle
  // layer's rope; the next crosses into the inner layer: -4 then -2.
  const planned = planNotches(scene.layers, 10, -1, 2);
  assert.deepEqual(planned.map(n => n.rope), [-4, -2]);
  assert.deepEqual(planned.map(n => n.layer.name), ['middle', 'inner']);
  // At the exact inner/middle boundary reversing must unwind the inner layer,
  // not mechanically multiply the middle layer's per-notch rope length.
  const boundary = planNotches(scene.layers, 6, -1, 2);
  assert.deepEqual(boundary.map(n => n.rope), [-2, -2]);
  assert.equal(notchAt(scene.layers, 0, -1), null);
  assert.equal(notchAt(scene.layers, 38, 1), null);
});

test('teaching start: ratio 1, weight 6, no resistance, shelf and cradles at 10', () => {
  assert.deepEqual([initial().height, initial().ratio], [0, 1]);
  assert.equal(scene.weight, 6);
  assert.deepEqual(scene.bands, []);
  assert.equal(scene.target, 10);
  assert.deepEqual(scene.cradles, [0, 10]);
});

test('first double notch winds two inner-layer notches: 2 then 2 to height 4', () => {
  const result = step(initial(), cmd('wind2'));
  assert.equal(result.accepted, true);
  assert.deepEqual(result.row.preview.map(p => p.rope), [2, 2]);
  assert.deepEqual(result.row.preview.map(p => p.layer.name), ['inner', 'inner']);
  assert.deepEqual(result.row.preview.map(p => p.status), ['committed', 'committed']);
  assert.equal(result.state.height, 4);
  assert.equal(result.state.wound, 4);
  assert.equal(result.state.turn, 1);
});

test('the next double notch crosses the boundary paying 2 then 4 and reaches 10', () => {
  const atFour = step(initial(), cmd('wind2')).state;
  const second = step(atFour, cmd('wind2'));
  assert.equal(second.accepted, true);
  assert.deepEqual(second.row.preview.map(p => p.rope), [2, 4]);
  assert.deepEqual(second.row.preview.map(p => p.layer.name), ['inner', 'middle']);
  assert.equal(second.state.height, 10);
  assert.equal(second.state.wound, 10);
});

test('torque limit 12: second double notch reaches height 10 and braking latches', () => {
  let state = step(initial(), cmd('wind2')).state;
  assert.equal(state.height, 4);
  const second = step(state, cmd('wind2'));
  assert.equal(second.accepted, true);
  assert.deepEqual(second.row.preview.map(p => p.rope), [2, 4]);
  assert.equal(second.state.height, 10);
  assert.equal(second.row.torque, 12);
  const brake = step(second.state, cmd('brake'));
  assert.equal(brake.accepted, true);
  assert.equal(brake.state.delivered, true);
  assert.equal(brake.state.heat, Math.max(0, second.state.heat - scene.cooldown));
});

test('undoing the brake restores height 10 and the reverse double pays 4 then 2', () => {
  const run = replay([cmd('wind2'), cmd('wind2'), cmd('brake')]);
  assert.equal(run.state.delivered, true);
  const undone = replay([cmd('wind2'), cmd('wind2')]);
  assert.equal(undone.state.height, 10);
  assert.equal(undone.state.delivered, false);
  const back = step(undone.state, cmd('unwind2'));
  assert.equal(back.accepted, true);
  assert.deepEqual(back.row.preview.map(p => p.rope), [-4, -2]);
  assert.deepEqual(back.row.preview.map(p => p.layer.name), ['middle', 'inner']);
  assert.equal(back.state.height, 4);
  assert.equal(back.state.wound, 4);
});

test('torque limit 10: the double beat estimates torque 12 on sub-notch 2 and stays at 4', () => {
  const tight = {...scene, torque: 10};
  const before = clone({height: 4, wound: 4, heat: 4});
  const result = step(before, cmd('wind2'), tight);
  assert.equal(result.accepted, false);
  assert.equal(result.committed, false);
  assert.equal(result.blocker.sub, 2);
  assert.equal(result.blocker.reason, 'torque');
  const [first, second] = result.preview;
  assert.equal(first.status, 'estimated');
  assert.equal(second.status, 'estimated');
  assert.equal(second.torque, 12);
  assert.equal(second.layer.name, 'middle');
  assert.deepEqual([result.state.height, result.state.wound, result.state.heat], [4, 4, 4]);
});

test('two single beats reach 6 then block, and a reverse notch really eases 2', () => {
  const tight = {...scene, torque: 10};
  const first = step(clone({height: 4, wound: 4, heat: 4}), cmd('wind1'), tight);
  assert.equal(first.accepted, true);
  assert.equal(first.state.height, 6);
  assert.equal(first.state.wound, 6);
  const second = step(first.state, cmd('wind1'), tight);
  assert.equal(second.accepted, false);
  assert.equal(second.blocker.sub, 1);
  assert.equal(second.blocker.reason, 'torque');
  assert.equal(second.state, first.state);
  const back = step(first.state, cmd('unwind1'), tight);
  assert.equal(back.accepted, true);
  assert.equal(back.row.preview[0].rope, -2);
  assert.equal(back.row.preview[0].layer.name, 'inner');
  assert.equal(back.state.height, 4);
  assert.equal(back.state.wound, 4);
});

test('one double notch and two single notches wind the same real rope', () => {
  const doubled = step(initial(), cmd('wind2'));
  const singles = replay([cmd('wind1'), cmd('wind1')]);
  assert.equal(doubled.state.wound, singles.state.wound);
  assert.equal(doubled.state.height, singles.state.height);
  assert.deepEqual([doubled.state.wound, doubled.state.height], [4, 4]);
});

test('an independent first beat survives when the second notch of the next beat blocks', () => {
  const tight = {...scene, torque: 10};
  // Beat one: a single notch from height 4 really commits and lands at 6.
  const first = step(clone({height: 4, wound: 4}), cmd('wind1'), tight);
  assert.equal(first.accepted, true);
  assert.equal(first.state.height, 6);
  // Beat two: a double notch from 6 estimates torque 12 on its first middle
  // layer notch, so sub-notch 1 blocks and the beat never enters. The already
  // committed first beat stays exactly where it was.
  const blocked = step(first.state, cmd('wind2'), tight);
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.blocker.sub, 1);
  assert.equal(blocked.blocker.reason, 'torque');
  assert.equal(blocked.preview[0].torque, 12);
  assert.equal(blocked.state, first.state);
  assert.equal(blocked.state.height, 6);
  assert.equal(blocked.state.turn, 1);
  assert.equal(blocked.committed, false);
});

test('resistance on height [7,8) makes the crossing notch peak at load 8 and torque 16', () => {
  const draggy = {...scene, torque: 15, bands: [{id: 'rough guide', low: 7, high: 8, drag: 2}]};
  const before = clone({height: 4, wound: 4, heat: 4});
  const result = step(before, cmd('wind2'), draggy);
  assert.equal(result.accepted, false);
  assert.equal(result.blocker.sub, 2);
  assert.equal(result.blocker.reason, 'torque');
  const [one, two] = result.preview;
  assert.equal(one.swept.peak, 6);
  assert.equal(two.swept.peak, 8);
  assert.equal(two.torque, 16);
  assert.deepEqual(two.swept.spans.map(s => s.load), [6, 8, 6]);
  assert.deepEqual([result.state.height, result.state.wound, result.state.heat], [4, 4, 4]);
});

test('resistance is read only from the span a notch actually travels', () => {
  const draggy = {...scene, torque: 20, bands: [{id: 'rough guide', low: 7, high: 8, drag: 2}]};
  // Inner notch 4 -> 6 never enters [7,8).
  const clean = step(clone({height: 4, wound: 4}), cmd('wind1'), draggy);
  assert.equal(clean.row.preview[0].swept.peak, 6);
  // Reverse notch 10 -> 6 crosses the band and carries the drag while easing.
  const down = step(clone({height: 10, wound: 10}), cmd('unwind1'), draggy);
  assert.equal(down.row.preview[0].swept.peak, 8);
  assert.equal(down.row.preview[0].rope, -4);
  assert.equal(down.state.height, 6);
});

test('heat accumulates per notch with the original rope-load heat rule', () => {
  const result = step(initial(), cmd('wind2'));
  // Both notches ride the inner layer (rope 2): tension 6, gain 2 each.
  assert.deepEqual(result.row.preview.map(p => p.demand.gain), [2, 2]);
  assert.equal(result.state.heat, 4);
});

test('a heat breach on the second notch withdraws the whole beat including heat', () => {
  const hot = clone({height: 6, wound: 6, heat: 35});
  const result = step(hot, cmd('wind2')); // gains 4 then 6 -> 39 then 45 > 40
  assert.equal(result.accepted, false);
  assert.equal(result.blocker.reason, 'heat');
  assert.equal(result.blocker.sub, 2);
  assert.equal(result.state.heat, 35);
  assert.equal(result.state.height, 6);
});

test('rope travel and guide rail limits each withdraw the beat', () => {
  const full = clone({height: scene.ceiling - 1, wound: scene.capacity - 2});
  const noRope = step(full, cmd('wind2'));
  assert.equal(noRope.accepted, false);
  assert.equal(noRope.blocker.reason, 'rope travel');
  const rail = step(clone({height: scene.ceiling - 1, wound: 30}), cmd('wind1'));
  assert.equal(rail.accepted, false);
  assert.equal(rail.blocker.reason, 'guide rail');
  assert.equal(rail.state.height, scene.ceiling - 1);
});

test('reeving only changes at a real cradle and leaves drum and height alone', () => {
  const moved = step(initial(), cmd('wind2')).state;
  assert.match(step(moved, ratio(2)).message, /support cradle/);
  const reeved = step(initial(), ratio(2));
  assert.equal(reeved.accepted, true);
  assert.deepEqual([reeved.state.height, reeved.state.wound, reeved.state.heat], [0, 0, 0]);
});

test('reeving divides each notch rope travel by the active ratio', () => {
  const state = step(initial(), ratio(2)).state;
  const result = step(state, cmd('wind2'));
  // Two inner-layer notches, each 2 rope ticks -> 1 height tick at 2:1.
  assert.equal(result.row.preview[0].to, 1);
  assert.equal(result.state.height, 2);
  assert.equal(result.state.wound, 4);
  assert.equal(result.row.demand.tension, 3);
});

test('unknown commands and exhausted move budgets are refused', () => {
  assert.match(step(initial(), cmd('haul')).message, /handle, reeve or brake/);
  assert.match(step(clone({turn: scene.turns}), cmd('wind1')).message, /no moves left/);
});

test('snapshots store real commands and reopen to the same state', () => {
  const commands = [cmd('wind2'), cmd('wind2'), cmd('brake')];
  const run = replay(commands);
  assert.deepEqual(openSnapshot(snapshot(commands)), {commands, ...run});
});

test('undo restores the exact layer boundary, rope and heat counts', () => {
  const commands = [cmd('wind2'), cmd('wind2')];
  const back = replay(commands.slice(0, -1));
  assert.deepEqual([back.state.height, back.state.wound, back.state.heat, back.state.turn], [4, 4, 4, 1]);
  assert.equal(layerLabel(back.state), 'inner layer, notch 2/3');
});

test('a saved log from the other drum is rejected as a different rule book', () => {
  assert.throws(
    () => openSnapshot(JSON.stringify({version: 1, scene: 'blue-shelf-v1', commands: []})),
    /rule book/,
  );
});

test('replay rejects a fabricated command that cannot wind', () => {
  // Lift every other limit so the only thing left to trip is the drum's rope.
  // The 38-tick drum winds 4 + 8 + 12 + 12 = 36 in four double beats; the
  // fifth cannot complete a full outer-layer notch.
  const wide = {...scene, torque: 100, heat: 1000, ceiling: 1000, turns: 50};
  assert.throws(
    () => replay(Array.from({length: 5}, () => cmd('wind2')), wide),
    /Move 5.*rope travel/,
  );
});

test('command table covers the four handle moves and nothing else', () => {
  assert.deepEqual(Object.keys(commands).sort(), ['unwind1', 'unwind2', 'wind1', 'wind2']);
});
