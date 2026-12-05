import {availableRope} from '../rig.mjs';
import {crossing} from '../load.mjs';
import {cool, loadOnDrum, permits} from '../drum.mjs';
import {canDeliver, canRethread} from '../brake.mjs';
import {layerAt, notchAt} from './layers.mjs';
import {initial, yard} from './yard.mjs';

// One or two handle notches. Each notch is evaluated on its own layer with
// the rope length that layer really pays out, and against the reeving ratio
// active while it turns.
export const commands = {
  wind1: {direction: 1, notches: 1},
  wind2: {direction: 1, notches: 2},
  unwind1: {direction: -1, notches: 1},
  unwind2: {direction: -1, notches: 2},
};

export function layerLabel(state, scene = yard) {
  const found = layerAt(scene.layers, state.wound);
  return `${found.layer.name} layer, notch ${found.notch}/${found.layer.notches}`;
}

export function step(state, cmd, scene = yard) {
  const refuse = (message, extra = {}) => ({accepted: false, state, message, ...extra});
  const accept = (patch, row) => ({accepted: true, state: {...state, ...patch, turn: state.turn + 1}, row});

  if (state.delivered) return refuse('The load is already on the shelf.');
  if (state.turn >= scene.turns) return refuse('There are no moves left. Reset or undo.');

  if (cmd?.action === 'reeve') {
    // Reeving swaps lines at a real support cradle: the drum and the load
    // height both stay exactly where they were.
    const message = canRethread(state.height, state.ratio, cmd.ratio, scene.cradles);
    if (message) return refuse(message);
    return accept({ratio: cmd.ratio}, {action: 'reeve', ratio: cmd.ratio});
  }

  if (cmd?.action === 'brake') {
    const delivered = canDeliver(state.height, scene.target, scene.cradles);
    return accept({heat: cool(state.heat, scene.cooldown), delivered}, {action: 'brake', delivered});
  }

  const route = commands[cmd?.action];
  if (!route) return refuse('Choose a handle, reeve or brake command.');

  // Tentative per-notch walk. Each notch is planned from the rope position
  // the previous notch reached, so a beat crossing a layer boundary picks up
  // the new radius exactly there. Nothing below mutates the input state; on a
  // block the whole beat (handle, rope, heat and height) is withdrawn.
  const preview = [];
  let height = state.height;
  let wound = state.wound;
  let heat = state.heat;

  const fail = (sub, reason) => {
    for (const entry of preview) entry.status = 'estimated';
    return refuse(
      `Sub-notch ${sub} of ${route.notches} trips the ${reason} limit; the whole beat is withdrawn.`,
      {committed: false, preview, blocker: {sub, reason}},
    );
  };

  for (let sub = 1; sub <= route.notches; sub += 1) {
    const notch = notchAt(scene.layers, wound, route.direction);
    if (!notch) {
      return fail(
        sub,
        route.direction > 0 ? 'rope travel' : 'rope travel',
      );
    }
    notch.sub = sub;
    const from = height;
    const to = height + notch.rope / state.ratio;
    const entry = {...notch, from, to, status: 'estimated'};
    preview.push(entry);
    if (!availableRope(wound, notch.rope, scene.capacity)) {
      return fail(sub, 'rope travel');
    }
    if (to < scene.base || to > scene.ceiling) {
      return fail(sub, 'guide rail');
    }
    // Resistance is read only from the span this single notch really covers.
    const swept = crossing(from, to, scene);
    const demand = loadOnDrum(swept.peak, state.ratio, notch.rope);
    entry.swept = swept;
    entry.demand = demand;
    const constraint = permits(heat, demand, scene);
    if (constraint) {
      return fail(sub, /overheat/.test(constraint) ? 'heat' : 'rope load');
    }
    // Handle torque for the notch: true peak rope load times half the rope
    // length paid out per handle notch on this layer.
    const torque = swept.peak * Math.abs(notch.rope) / 2;
    entry.torque = torque;
    if (torque > scene.torque) {
      return fail(sub, 'torque');
    }
    heat += demand.gain;
    height = to;
    wound = notch.to;
    entry.status = 'committed';
  }

  const row = {
    action: cmd.action,
    ratio: state.ratio,
    direction: route.direction,
    notches: route.notches,
    preview,
    move: {from: state.height, to: height, rope: wound - state.wound},
    // Peak values over the whole committed beat for the log summary.
    swept: {
      peak: Math.max(...preview.map(entry => entry.swept.peak)),
      spans: preview.flatMap(entry => entry.swept.spans),
    },
    demand: {
      tension: Math.max(...preview.map(entry => entry.demand.tension)),
      gain: heat - state.heat,
    },
    torque: Math.max(...preview.map(entry => entry.torque)),
  };
  return accept({height, wound, heat}, row);
}

export {initial, yard};
