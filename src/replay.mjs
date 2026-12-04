import {initial,step,yard} from './game.mjs';

export const saveKey='capstan-yard/history';

export function replay(commands,scene=yard) {
  if(!Array.isArray(commands)||commands.length>scene.turns) throw new Error('The saved command list is invalid.');
  let state=initial();
  const entries=[];
  for(const [i,cmd] of commands.entries()) {
    const result=step(state,cmd,scene);
    if(!result.accepted) throw new Error(`Move ${i+1}: ${result.message}`);
    state=result.state;
    entries.push({command:cmd,state,row:result.row});
  }
  return {state,entries};
}

// Replays as far as possible and reports the first refused beat instead of
// throwing. Used when an existing command list is re-run under a changed
// backlash/capacity condition: the last accepted beat is the returned state.
export function replayUntil(commands,scene=yard) {
  if(!Array.isArray(commands)||commands.length>scene.turns) throw new Error('The saved command list is invalid.');
  let state=initial();
  const entries=[];
  for(const [i,cmd] of commands.entries()) {
    const result=step(state,cmd,scene);
    if(!result.accepted) {
      return {state,entries,failure:{index:i,move:i+1,command:cmd,message:result.message}};
    }
    state=result.state;
    entries.push({command:cmd,state,row:result.row});
  }
  return {state,entries,failure:null};
}

export function snapshot(commands,scene=yard) {
  replay(commands,scene);
  return JSON.stringify({version:1,scene:scene.id,commands});
}

export function openSnapshot(text,scene=yard) {
  if(text===null) return {commands:[],...replay([],scene)};
  const data=JSON.parse(text);
  if(data?.version!==1||data.scene!==scene.id) throw new Error('This log uses a different yard rule book.');
  return {commands:data.commands,...replay(data.commands,scene)};
}
