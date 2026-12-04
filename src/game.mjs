import {availableRope,backlashPlan} from './rig.mjs';
import {crossing} from './load.mjs';
import {cool,loadOnDrum,permits} from './drum.mjs';
import {canDeliver,canRethread} from './brake.mjs';

export const yard = {
  id:'blue-shelf-v1', base:0, ceiling:48, target:36, cradles:[0,12,24,36], turns:14,
  capacity:96, heat:40, tension:9, cooldown:7,
  weight:6, bands:[{id:'guide lip',low:14,high:16,drag:2}],
};

export function initial() {
  // gap is the backlash position in rope ticks (0 = seated on the haul side).
  // The original rule book has scene.backlash === 0 and never reads it.
  return {height:0,ratio:1,wound:0,heat:0,turn:0,delivered:false,gap:0};
}

export function step(state,cmd,scene=yard) {
  const refuse=message=>({accepted:false,state,message});
  const accept=(patch,row)=>({accepted:true,state:{...state,...patch,turn:state.turn+1},row});
  if(state.delivered) return refuse('The load is already on the shelf.');
  if(state.turn>=scene.turns) return refuse('There are no moves left. Reset or undo.');
  if(cmd?.action==='reeve') {
    const message=canRethread(state.height,state.ratio,cmd.ratio,scene.cradles);
    if(message) return refuse(message);
    return accept({ratio:cmd.ratio},{action:'reeve',ratio:cmd.ratio});
  }
  if(cmd?.action==='brake') {
    const delivered=canDeliver(state.height,scene.target,scene.cradles);
    return accept({heat:cool(state.heat,scene.cooldown),delivered},{action:'brake',delivered});
  }
  if(!['haul','sprint','ease'].includes(cmd?.action)) return refuse('Choose a drum or brake command.');

  // The plan splits the command into backlash (drum-only) rope and the rope
  // that actually drives the carriage. Nothing is committed until every limit
  // below passes, so a refused beat leaves wound, gap and carriage untouched.
  const plan=backlashPlan(state,cmd,scene);
  const move={from:plan.heightFrom,to:plan.heightTo,rope:plan.loadedRope};
  if(plan.heightTo<scene.base||plan.heightTo>scene.ceiling) return refuse('The carriage would leave the guide rail.');
  if(!availableRope(state.wound,plan.rope,scene.capacity)) {
    return refuse(`The drum does not have that much rope travel: the rope total is ${scene.capacity} ticks and this beat would take wound rope to ${plan.woundTo}. The whole beat is rolled back.`);
  }

  const hasTravel=plan.loadedRope!==0;
  // Resistance is checked only over the height the carriage really traverses;
  // a pure slack beat has no swept load and no rope heat.
  const swept=hasTravel
    ? crossing(plan.heightFrom,plan.heightTo,scene)
    : crossing(plan.heightFrom,plan.heightFrom,scene);
  const demand=hasTravel
    ? loadOnDrum(swept.peak,state.ratio,plan.loadedRope)
    : {tension:0,gain:0};
  const constraint=permits(state.heat,demand,scene);
  if(constraint) return refuse(constraint);

  return accept(
    {height:plan.heightTo,wound:plan.woundTo,heat:state.heat+demand.gain,gap:plan.gapTo},
    {
      action:cmd.action,
      move:hasTravel?move:null,
      ratio:state.ratio,
      swept,
      demand,
      heatGain:demand.gain,
      drumRope:plan.rope,
      slack:scene.backlash
        ? {rope:plan.slackRope,gapFrom:plan.gapFrom,gapTo:plan.gapTo,direction:plan.rope>0?'haul':'pay'}
        : null,
    },
  );
}
