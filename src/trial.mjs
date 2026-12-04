import {availableRope,ropeStep} from './rig.mjs';
import {crossing} from './load.mjs';
import {loadOnDrum} from './drum.mjs';
import {canDeliver,canRethread} from './brake.mjs';

// A trial reuses the same yard, rail, rope and cradle rules as the blue shelf
// run. The drum heat cap starts lower and the brake heats or cools two stores.
export const trialYard = {
  id:'capstan-yard/trial-v1', base:0, ceiling:48, target:36, cradles:[0,12,24,36], turns:14,
  capacity:96, drumCap:20, tension:9, cooldown:7, share:4,
  weight:6, bands:[{id:'guide lip',low:14,high:16,drag:2}],
};

// `cooling` selects where the brake may take its seven heat units from:
//   'drum'   -> the drum-cooled fitting (draws from the drum)
//   'casing' -> the casing-cooled fitting (draws from the casing)
export function trialInitial() {
  return {height:0,ratio:1,wound:0,drum:0,casing:0,turn:0,delivered:false};
}

// End-of-tick exchange: one quarter of the heat difference moves from the
// hotter store to the colder one. The moved share is rounded to the nearest
// whole unit so the tables stay integral; a difference below half a unit
// moves nothing. Total heat is conserved.
export function equalize(drum,casing,denominator=trialYard.share) {
  const diff=drum-casing;
  const moved=Math.round(Math.abs(diff)/denominator);
  if(moved===0) return {drum,casing,direction:'none',moved:0};
  if(diff>0) return {drum:drum-moved,casing:casing+moved,direction:'drum-to-casing',moved};
  return {drum:drum+moved,casing:casing-moved,direction:'casing-to-drum',moved};
}

function close(patch,state,row) {
  return {accepted:true,state:{...state,...patch,turn:state.turn+1},row};
}

export function trialStep(state,cmd,scene=trialYard,cooling='drum') {
  const refuse=(message,detail)=>{
    const view={...detail,action:cmd?.action??null,accepted:false,message};
    return {accepted:false,state,message,view};
  };
  if(!['drum','casing'].includes(cooling)) return refuse('Choose a brake cooling fitting.');
  if(state.delivered) return refuse('The load is already on the shelf.');
  if(state.turn>=scene.turns) return refuse('There are no moves left. Restart or undo.');

  // Reeving still costs a tick and still runs the end-of-tick exchange.
  if(cmd?.action==='reeve') {
    const message=canRethread(state.height,state.ratio,cmd.ratio,scene.cradles);
    if(message) return refuse(message,{start:{...state}});
    const exchange=equalize(state.drum,state.casing,scene.share);
    return close({ratio:cmd.ratio,drum:exchange.drum,casing:exchange.casing},
      state,{action:'reeve',ratio:cmd.ratio,start:{...state},peak:state.drum,gain:0,
        brake:{from:cooling,drew:0},exchange});
  }

  // A wait moves neither rope nor carriage; only the exchange happens.
  if(cmd?.action==='wait') {
    const exchange=equalize(state.drum,state.casing,scene.share);
    return close({drum:exchange.drum,casing:exchange.casing},
      state,{action:'wait',start:{...state},peak:state.drum,gain:0,
        brake:{from:cooling,drew:0},exchange});
  }

  if(cmd?.action==='brake') {
    const delivered=canDeliver(state.height,scene.target,scene.cradles);
    // Brake draws at most the cooldown allowance from the chosen store and
    // can never drive that store below zero.
    const source=cooling==='drum'?state.drum:state.casing;
    const drew=Math.min(scene.cooldown,source);
    const beforeBrake={...state,
      drum:cooling==='drum'?state.drum-drew:state.drum,
      casing:cooling==='casing'?state.casing-drew:state.casing};
    const exchange=equalize(beforeBrake.drum,beforeBrake.casing,scene.share);
    return close({drum:exchange.drum,casing:exchange.casing,delivered},
      state,{action:'brake',delivered,start:{...state},peak:state.drum,gain:0,
        brake:{from:cooling,drew},exchange});
  }

  if(!['haul','sprint','ease'].includes(cmd?.action)) {
    return refuse('Choose a drum, brake, wait or reeving command.');
  }

  const move=ropeStep(state.height,state.ratio,cmd.action);
  if(move.to<scene.base||move.to>scene.ceiling) {
    return refuse('The carriage would leave the guide rail.',{start:{...state},move});
  }
  if(!availableRope(state.wound,move.rope,scene.capacity)) {
    return refuse('The drum does not have that much rope travel.',{start:{...state},move});
  }
  const swept=crossing(move.from,move.to,scene);
  const demand=loadOnDrum(swept.peak,state.ratio,move.rope);
  // The drum peak is checked with the heat this move adds, before any
  // braking or end-of-tick exchange; a cooled value can never clear it.
  const peak=state.drum+demand.gain;
  if(demand.tension>scene.tension) {
    return refuse('The rope load exceeds the rating.',
      {start:{...state},move,ratio:state.ratio,swept,demand,peak,gain:demand.gain});
  }
  if(peak>scene.drumCap) {
    return refuse('The drum would pass its heat limit; the whole tick is rolled back.',
      {start:{...state},move,ratio:state.ratio,swept,demand,peak,gain:demand.gain,
        limit:scene.drumCap});
  }

  const afterGain={...state,height:move.to,wound:state.wound+move.rope,drum:peak};
  const exchange=equalize(afterGain.drum,afterGain.casing,scene.share);
  return close({height:move.to,wound:afterGain.wound,drum:exchange.drum,casing:exchange.casing},
    state,{action:cmd.action,move,ratio:state.ratio,swept,demand,start:{...state},
      peak,gain:demand.gain,brake:{from:cooling,drew:0},exchange});
}
