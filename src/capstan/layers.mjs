// Layered drum geometry.
//
// A layer table lists, from the inside out, how many handle notches the layer
// holds and how many rope ticks each handle notch winds while the rope rides
// on that layer. Handle notches always rotate the same angle, but a notch on
// an outer layer drags more real rope because the radius is larger.

export function totalRope(layers) {
  return layers.reduce((sum, layer) => sum + layer.notches * layer.ropePerNotch, 0);
}

// Layer whose angular interval contains the given wound-rope position.
// Exactly at an outer boundary the next (outer) layer owns the next notch;
// the innermost boundary reports the layer the last notch actually wound on.
export function layerAt(layers, used) {
  let start = 0;
  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];
    const end = start + layer.notches * layer.ropePerNotch;
    if (used < end || index === layers.length - 1) {
      return { layer, index, start, end, notch: Math.round((used - start) / layer.ropePerNotch) };
    }
    start = end;
  }
  throw new Error('The wound position is outside the drum.');
}

// Plan one handle notch starting from `used`, in the given direction (+1/-1).
// The rope length belongs to the layer the notch actually unwinds, never a
// mechanical multiply of the layer the current number happens to sit on.
export function notchAt(layers, used, direction) {
  if (direction > 0) {
    if (used >= totalRope(layers)) return null;
    const found = layerAt(layers, used);
    const step = found.layer.ropePerNotch;
    return {
      direction: 1,
      layerIndex: found.index,
      layer: found.layer,
      from: used,
      rope: step,
      to: used + step,
      notch: found.notch + 1,
    };
  }
  if (used <= 0) return null;
  // At an exact layer boundary reversing must unwind the layer whose notch
  // just finished (the inner one), so locate the boundary explicitly rather
  // than reusing the forward-facing layerAt lookup.
  let start = 0;
  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];
    const end = start + layer.notches * layer.ropePerNotch;
    if (used <= end) {
      const step = layer.ropePerNotch;
      const notch = Math.round((used - start) / step);
      return {
        direction: -1,
        layerIndex: index,
        layer,
        from: used,
        to: used - step,
        rope: -step,
        notch,
      };
    }
    start = end;
  }
  throw new Error('The wound position is outside the drum.');
}

// Walk every notch of a beat in order; the caller decides what to do with it.
export function planNotches(layers, used, direction, count) {
  const planned = [];
  let position = used;
  for (let index = 0; index < count; index += 1) {
    const notch = notchAt(layers, position, direction);
    if (!notch) break;
    notch.sub = index + 1;
    planned.push(notch);
    position = notch.to;
  }
  return planned;
}
