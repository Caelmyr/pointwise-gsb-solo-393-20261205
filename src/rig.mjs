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

// Backlash (lost motion) model.
//
// `gap` is the drum-side position inside the backlash gap, measured in rope
// ticks: 0 means the drive is seated against the haul-in (收绳) load face,
// `scene.backlash` means it is seated against the pay-out (放绳) load face.
// Consuming gap rope moves the drum but never the carriage and never loads
// the rope. Reversing inside the gap only retraces the part already walked;
// the gap is never reset to the whole segment.
export function backlashPlan(state,cmd,scene) {
  const action=cmd?.action;
  if(!['haul','sprint','ease'].includes(action)) throw new Error('This command cannot wind the drum.');
  const ratio=state.ratio;
  if(![1,2,3].includes(ratio)) throw new Error('Choose a supported reeving ratio.');
  const rope=travel[action];
  const backlash=Math.max(0,Number(scene.backlash)||0);
  const gapFrom=backlash>0
    ? Math.min(Math.max(Number.isFinite(state.gap)?state.gap:0,0),backlash)
    : 0;
  let slackRope=0;
  let gapTo=gapFrom;
  let loadedRope=rope;
  if(backlash>0) {
    if(rope>0) {
      // Haul direction: first retrace the gap already walked toward pay-out.
      slackRope=Math.min(rope,gapFrom);
      gapTo=gapFrom-slackRope;
      loadedRope=rope-slackRope;
    } else {
      // Pay-out direction: first eat the remaining gap toward the pay-out face.
      const payout=-rope;
      slackRope=Math.min(payout,backlash-gapFrom);
      gapTo=gapFrom+slackRope;
      loadedRope=-(payout-slackRope);
    }
  }
  return {
    rope,
    slackRope,
    gapFrom,
    gapTo,
    loadedRope,
    heightFrom:state.height,
    heightTo:state.height+loadedRope/ratio,
    woundFrom:state.wound,
    woundTo:state.wound+rope,
  };
}
