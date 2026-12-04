import {trialInitial,trialStep,trialYard} from './trial.mjs';

// The two fittings keep separate, recoverable sessions; work in one slot can
// never alter the other.
export const trialSlots={
  drum:'capstan-yard/trial/drum',
  casing:'capstan-yard/trial/casing',
};

export function trialReplay(commands,cooling,scene=trialYard) {
  if(!Array.isArray(commands)||commands.length>scene.turns) {
    throw new Error('The saved command list is invalid.');
  }
  let state=trialInitial();
  const entries=[];
  for(const [i,cmd] of commands.entries()) {
    const result=trialStep(state,cmd,scene,cooling);
    if(!result.accepted) throw new Error(`Move ${i+1}: ${result.message}`);
    state=result.state;
    entries.push({command:cmd,state,row:result.row});
  }
  return {state,entries};
}

export function trialSnapshot(commands,cooling,drumCap=trialYard.drumCap,scene=trialYard) {
  const scoped={...scene,drumCap};
  trialReplay(commands,cooling,scoped);
  return JSON.stringify({version:1,scene:scene.id,cooling,drumCap,commands});
}

export function openTrialSnapshot(text,cooling,scene=trialYard) {
  if(text===null) {
    return {commands:[],drumCap:scene.drumCap,...trialReplay([],cooling,scene)};
  }
  const data=JSON.parse(text);
  if(data?.version!==1||data.scene!==scene.id) {
    throw new Error('This log uses a different yard rule book.');
  }
  if(data.cooling!==cooling) {
    throw new Error('This log belongs to the other brake fitting.');
  }
  const drumCap=Number.isFinite(data.drumCap)?data.drumCap:scene.drumCap;
  const scoped={...scene,drumCap};
  return {commands:data.commands,drumCap,...trialReplay(data.commands,cooling,scoped)};
}
