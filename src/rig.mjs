export const travel = {haul:6, sprint:12, ease:-6};

export function ropeStep(height,ratio,action) {
  if(![1,2,3].includes(ratio)) throw new Error('Choose a supported reeving ratio.');
  const rope=travel[action];
  if(!Number.isInteger(height)||!Number.isInteger(rope)) throw new Error('This command cannot wind the drum.');
  return {from:height,to:height+rope/ratio,rope};
}

export function availableRope(used,change,capacity) {
  const next=used+change;
  return next>=0 && next<=capacity;
}
