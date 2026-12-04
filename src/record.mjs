import {canonicalText,verifyRun} from './bench.mjs';
import {initial} from './game.mjs';

export const recordVersion=1;

// 53-bit FNV-1a-ish string hash, rendered as hex. The fingerprint only has
// to change whenever the bench inputs change, not to resist attack.
export function fingerprint(text) {
  let h1=0x811c9dc5,h2=0x1000193;
  for(let i=0;i<text.length;i++) {
    const code=text.codePointAt(i);
    h1=Math.imul(h1^code,0x01000193)>>>0;
    h2=Math.imul(h2^code,0x85ebca6b)>>>0;
  }
  return (h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0'));
}

export function canonicalInput(scene,commands) {
  const rule={
    base:scene.base,ceiling:scene.ceiling,target:scene.target,
    cradles:scene.cradles.slice(),turns:scene.turns,capacity:scene.capacity,
    heat:scene.heat,tension:scene.tension,cooldown:scene.cooldown,weight:scene.weight,
    bands:scene.bands.map(b=>({id:b.id,low:b.low,high:b.high,drag:b.drag}))
  };
  return JSON.stringify({rule,start:initial(),commands,text:canonicalText(commands)});
}

export function buildRecord({name,scene,commands,savedAt=new Date().toISOString()}) {
  const run=verifyRun(commands,scene);
  if(!run.passed) throw new Error('Only a run that latches the load on the shelf can be saved as verified.');
  const input=canonicalInput(scene,commands);
  return {
    version:recordVersion,
    kind:'capstan-yard/verified-run',
    name,
    savedAt,
    input:JSON.parse(input),
    fingerprint:fingerprint(input),
    finalState:{...run.state},
    beats:run.beats
  };
}

const numberKeys=['base','ceiling','target','turns','capacity','heat','tension','cooldown','weight'];

export function openRecord(text) {
  let data;
  try {data=JSON.parse(text);}
  catch {throw new Error('This file is not a Capstan Yard verification record.');}
  const fail=msg=>{throw new Error(msg);};
  if(data?.version!==recordVersion||data.kind!=='capstan-yard/verified-run')
    fail('This record uses an unknown verification format.');
  if(typeof data.fingerprint!=='string'||!data.input||!Array.isArray(data.input.commands))
    fail('This verification record is missing its rule data.');
  const rule=data.input.rule;
  if(!rule||numberKeys.some(key=>!Number.isFinite(rule[key]))||!Array.isArray(rule.cradles)||!Array.isArray(rule.bands))
    fail('This verification record has a damaged rule book.');
  for(const band of rule.bands)
    if(!band||!Number.isFinite(band.low)||!Number.isFinite(band.high)||!Number.isFinite(band.drag)||typeof band.id!=='string')
      fail('This verification record has a damaged guide segment.');
  const commands=data.input.commands;
  if(commands.some(cmd=>!cmd||typeof cmd.action!=='string'||(cmd.action==='reeve'&&!Number.isInteger(cmd.ratio))))
    fail('This verification record has a damaged command list.');
  const scene={id:'reopened-record',...rule};
  const replayed=canonicalInput(scene,commands);
  const current=fingerprint(replayed);
  const record={data,scene,commands,
    currentFingerprint:current,
    intact:current===data.fingerprint,
    run:verifyRun(commands,scene)};
  if(!record.intact) return record;
  if(!record.run.passed)
    fail('The stored run no longer reaches the shelf under its own recorded rules.');
  return record;
}

// Re-check a saved record against the bench's current live inputs.
export function recordStatus(record,scene,commands) {
  const live=fingerprint(canonicalInput(scene,commands));
  if(live!==record.currentFingerprint||!record.intact)
    return {current:false,reason:'The saved record does not match the current commands and rail setup.'};
  const run=verifyRun(commands,scene);
  return {current:run.passed,reason:run.passed?null:run.failure.message,run};
}
