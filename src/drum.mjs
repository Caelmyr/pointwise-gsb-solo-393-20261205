export function loadOnDrum(load,ratio,rope) {
  const tension=Math.ceil(load/ratio);
  const gain=tension*Math.abs(rope)/6;
  return {tension,gain};
}

export function permits(heat,demand,limits) {
  if(demand.tension>limits.tension) return 'The rope load exceeds the rating.';
  if(heat+demand.gain>limits.heat) return 'The winch would overheat. Brake and cool first.';
  return null;
}

export function cool(heat,capacity) {
  return Math.max(0,heat-capacity);
}
