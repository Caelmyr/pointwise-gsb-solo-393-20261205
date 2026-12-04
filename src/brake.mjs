export const inCradle = (height,cradles) => cradles.includes(height);

export function canRethread(height,ratio,next,cradles) {
  if(![1,2,3].includes(next)) return 'Choose a supported reeving ratio.';
  if(!inCradle(height,cradles)) return 'Reeving can only change at a support cradle.';
  if(ratio===next) return 'That reeving is already fitted.';
  return null;
}

export function canDeliver(height,target,cradles) {
  return height===target&&inCradle(height,cradles);
}
