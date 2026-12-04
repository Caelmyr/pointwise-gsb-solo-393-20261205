import {inspect} from './inspect.mjs';

export const yard = {
  id:'blue-shelf-v1', base:0, ceiling:48, target:36, cradles:[0,12,24,36], turns:14,
  capacity:96, heat:40, tension:9, cooldown:7,
  weight:6, bands:[{id:'guide lip',low:14,high:16,drag:2}],
};

export function initial() {
  return {height:0,ratio:1,wound:0,heat:0,turn:0,delivered:false};
}

export function step(state,cmd,scene=yard) {
  const view=inspect(state,cmd,scene);
  if(!view.accepted) return {accepted:false,state,message:view.violation.message};
  return {accepted:true,state:view.next,row:view.row};
}
