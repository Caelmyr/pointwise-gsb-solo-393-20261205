import {availableRope,ropeStep} from './rig.mjs';
import {crossing} from './load.mjs';
import {cool,loadOnDrum,permits} from './drum.mjs';
import {canDeliver,canRethread} from './brake.mjs';

export const yard = {
  id:'blue-shelf-v1', base:0, ceiling:48, target:36, cradles:[0,12,24,36], turns:14,
  capacity:96, heat:40, tension:9, cooldown:7,
  weight:6, bands:[{id:'guide lip',low:14,high:16,drag:2}],
};

export function initial() {
  return {height:0,ratio:1,wound:0,heat:0,turn:0,delivered:false};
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
  const move=ropeStep(state.height,state.ratio,cmd.action);
  if(move.to<scene.base||move.to>scene.ceiling) return refuse('The carriage would leave the guide rail.');
  if(!availableRope(state.wound,move.rope,scene.capacity)) return refuse('The drum does not have that much rope travel.');
  const swept=crossing(move.from,move.to,scene);
  const demand=loadOnDrum(swept.peak,state.ratio,move.rope);
  const constraint=permits(state.heat,demand,scene);
  if(constraint) return refuse(constraint);
  return accept({height:move.to,wound:state.wound+move.rope,heat:state.heat+demand.gain},
    {action:cmd.action,move,ratio:state.ratio,swept,demand});
}
