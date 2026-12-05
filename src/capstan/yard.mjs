import {totalRope} from './layers.mjs';

// Second drum at Capstan Yard: the layered winding trial.
// Commands name handle notches (one or two, forward or reverse); the layer
// table decides how much real rope each notch moves. The original fixed-rope
// carriage keeps its own scene and is untouched.
export const yard = {
  id: 'capstan-layered-v1',
  base: 0,
  ceiling: 24,
  target: 10,
  cradles: [0, 10],
  turns: 16,
  heat: 40,
  tension: 9,
  cooldown: 7,
  weight: 6,
  torque: 12,
  bands: [],
  // From the inside layer out: handle travel per layer and rope ticks a
  // single handle notch winds while riding that layer.
  layers: [
    {name: 'inner', notches: 3, ropePerNotch: 2},
    {name: 'middle', notches: 2, ropePerNotch: 4},
    {name: 'outer', notches: 4, ropePerNotch: 6},
  ],
};

yard.capacity = totalRope(yard.layers); // 3*2 + 2*4 + 4*6 = 38 rope ticks

export function initial() {
  return {height: 0, ratio: 1, wound: 0, heat: 0, turn: 0, delivered: false};
}
