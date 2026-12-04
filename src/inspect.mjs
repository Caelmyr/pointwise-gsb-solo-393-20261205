import {availableRope,ropeStep} from './rig.mjs';
import {crossing} from './load.mjs';
import {cool,loadOnDrum,permits} from './drum.mjs';
import {canDeliver,canRethread} from './brake.mjs';

// Pure projection of one command against the given scene.
// A rejected command reports the projected move and the constraint it hit,
// without changing the entering state, so a verification bench can show
// which continuous span failed first and what the peak load/heat would be.
export function inspect(state,cmd,scene) {
  const base={action:cmd?.action,ratio:state.ratio,from:state.height,to:state.height};
  if(state.delivered) return {...base,accepted:false,violation:{code:'delivered',message:'The load is already on the shelf.'}};
  if(state.turn>=scene.turns) return {...base,accepted:false,violation:{code:'turns',message:'There are no moves left. Reset or undo.'}};
  if(cmd?.action==='reeve') {
    const message=canRethread(state.height,state.ratio,cmd.ratio,scene.cradles);
    if(message) return {...base,accepted:false,violation:{code:'reeve',message}};
    return {...base,accepted:true,next:{...state,ratio:cmd.ratio,turn:state.turn+1},
      row:{action:'reeve',ratio:cmd.ratio}};
  }
  if(cmd?.action==='brake') {
    const delivered=canDeliver(state.height,scene.target,scene.cradles);
    const heat=cool(state.heat,scene.cooldown);
    return {...base,accepted:true,next:{...state,heat,delivered,turn:state.turn+1},
      row:{action:'brake',delivered}};
  }
  if(!['haul','sprint','ease'].includes(cmd?.action))
    return {...base,accepted:false,violation:{code:'command',message:'Choose a drum or brake command.'}};
  const move=ropeStep(state.height,state.ratio,cmd.action);
  const projected={...base,ratio:state.ratio,move,rope:move.rope};
  if(move.to<scene.base||move.to>scene.ceiling)
    return {...projected,accepted:false,violation:{code:'rail',message:'The carriage would leave the guide rail.'}};
  if(!availableRope(state.wound,move.rope,scene.capacity))
    return {...projected,accepted:false,violation:{code:'rope',message:'The drum does not have that much rope travel.'}};
  const swept=crossing(move.from,move.to,scene);
  const demand=loadOnDrum(swept.peak,state.ratio,move.rope);
  projected.swept=swept; projected.demand=demand;
  const overLimit=demand.tension>scene.tension;
  if(overLimit) {
    const first=[...swept.spans].sort((a,b)=>b.load-a.load)[0];
    return {...projected,accepted:false,
      violation:{code:'tension',message:'The rope load exceeds the rating.',firstSpan:first}};
  }
  const overHeat=state.heat+demand.gain>scene.heat;
  if(overHeat)
    return {...projected,accepted:false,
      violation:{code:'heat',message:'The winch would overheat. Brake and cool first.'}};
  const message=permits(state.heat,demand,scene);
  if(message) return {...projected,accepted:false,violation:{code:'limit',message}};
  return {...projected,accepted:true,
    next:{...state,height:move.to,wound:state.wound+move.rope,heat:state.heat+demand.gain,turn:state.turn+1},
    row:{action:cmd.action,move,ratio:state.ratio,swept,demand}};
}
