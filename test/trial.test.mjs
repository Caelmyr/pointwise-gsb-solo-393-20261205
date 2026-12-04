import {test} from 'node:test';
import assert from 'node:assert/strict';
import {equalize,trialInitial,trialStep,trialYard} from '../src/trial.mjs';
import {openTrialSnapshot,trialReplay,trialSlots,trialSnapshot} from '../src/trial-replay.mjs';

const act=action=>({action});
const ratio=n=>({action:'reeve',ratio:n});
const scene=cap=>({...trialYard,drumCap:cap});

test('trial starts with both heat stores at zero and an unspent move budget',()=>{
  assert.deepEqual(trialInitial(),{height:0,ratio:1,wound:0,drum:0,casing:0,turn:0,delivered:false});
});

test('trial heat gain still follows peak tension and actual rope travel',()=>{
  const result=trialStep(trialInitial(),act('sprint'),trialYard,'drum');
  assert.equal(result.accepted,true);
  assert.equal(result.row.demand.tension,6);
  assert.equal(result.row.gain,12);
  assert.equal(result.row.peak,12);
  assert.equal(result.row.move.rope,12);
});

test('the drum peak is checked on this tick gain before any exchange cooling',()=>{
  // After a casing-fitting brake the drum sits at 7; the next fast haul gains
  // 16 for a peak of 23, even though the end-of-tick exchange would cool it.
  const state={...trialInitial(),height:12,wound:12,drum:7,casing:2,turn:2};
  const result=trialStep(state,act('sprint'),trialYard,'casing');
  assert.equal(result.accepted,false);
  assert.match(result.message,/rolled back/);
  assert.equal(result.state,state);
  assert.equal(result.row,undefined);
  assert.equal(result.view.peak,23);
  assert.equal(result.view.gain,16);
  assert.equal(result.view.limit,20);
});

test('an accepted move updates the carriage and rope before the exchange',()=>{
  const result=trialStep(trialInitial(),act('sprint'),trialYard,'drum');
  assert.deepEqual([result.state.height,result.state.wound],[12,12]);
  assert.equal(result.row.exchange.direction,'drum-to-casing');
  assert.equal(result.row.exchange.moved,3);
  assert.deepEqual([result.state.drum,result.state.casing],[9,3]);
});

test('exchange moves one rounded quarter from the hot store to the cold one',()=>{
  assert.deepEqual(equalize(14,7),{drum:12,casing:9,direction:'drum-to-casing',moved:2});
  assert.deepEqual(equalize(1,3),{drum:2,casing:2,direction:'casing-to-drum',moved:1});
  assert.deepEqual(equalize(2,3),{drum:2,casing:3,direction:'none',moved:0});
  let before=equalize(14,7), after=equalize(before.drum,before.casing);
  assert.equal(before.drum+before.casing,after.drum+after.casing);
});

test('drum fitting brake draws up to seven from the drum and never below zero',()=>{
  const state={...trialInitial(),drum:9,casing:3,turn:1};
  const full=trialStep(state,act('brake'),trialYard,'drum');
  assert.equal(full.row.brake.drew,7);
  assert.equal(full.row.brake.from,'drum');
  assert.deepEqual([full.state.drum,full.state.casing],[2,3]);
  const shallow=trialStep({...state,drum:2,casing:3},act('brake'),trialYard,'drum');
  assert.equal(shallow.row.brake.drew,2);
  // the brake itself floors the drum at zero; the end-of-tick exchange then
  // returns one unit from the hotter casing
  assert.equal(shallow.row.exchange.direction,'casing-to-drum');
  assert.deepEqual([shallow.state.drum,shallow.state.casing],[1,2]);
});

test('casing fitting brake draws from the casing while drum heat is only moved by exchange',()=>{
  const state={...trialInitial(),drum:9,casing:3,turn:1};
  const result=trialStep(state,act('brake'),trialYard,'casing');
  assert.equal(result.row.brake.drew,3);
  assert.equal(result.row.brake.from,'casing');
  // exchange then sends a rounded quarter from the hotter drum back
  assert.equal(result.row.exchange.direction,'drum-to-casing');
  assert.deepEqual([result.state.drum,result.state.casing],[7,2]);
});

test('a wait tick moves no rope and only runs the exchange, in either direction',()=>{
  const state={...trialInitial(),height:12,wound:12,drum:1,casing:3,turn:3};
  const result=trialStep(state,act('wait'),trialYard,'drum');
  assert.equal(result.accepted,true);
  assert.deepEqual([result.state.height,result.state.wound],[12,12]);
  assert.equal(result.row.exchange.direction,'casing-to-drum');
  assert.deepEqual([result.state.drum,result.state.casing],[2,2]);
  assert.equal(result.row.brake.drew,0);
  assert.equal(result.state.turn,4);
});

test('a wait with no drive can still raise drum heat when the casing is hotter',()=>{
  const state={...trialInitial(),height:12,wound:12,drum:2,casing:10,turn:4};
  const result=trialStep(state,act('wait'),trialYard,'drum');
  assert.equal(result.accepted,true);
  assert.equal(result.row.action,'wait');
  assert.equal(result.row.exchange.direction,'casing-to-drum');
  assert.equal(result.row.exchange.moved,2);
  assert.deepEqual([result.state.drum,result.state.casing],[4,8]);
  assert.deepEqual([result.state.height,result.state.wound],[12,12]);
});

test('reeving spends a tick, keeps rope and height, and still exchanges heat',()=>{
  const state={...trialInitial(),height:12,wound:12,drum:8,casing:4,turn:1};
  const result=trialStep(state,ratio(2),trialYard,'drum');
  assert.equal(result.accepted,true);
  assert.equal(result.state.ratio,2);
  assert.deepEqual([result.state.height,result.state.wound],[12,12]);
  assert.equal(result.state.turn,2);
  assert.equal(result.row.exchange.moved,1);
});

test('trial keeps the original cradle, rail, rope, tension and turn restrictions',()=>{
  assert.match(trialStep({...trialInitial(),height:6,wound:6},ratio(2),trialYard,'drum').message,/support cradle/);
  assert.match(trialStep({...trialInitial(),height:48},act('haul'),trialYard,'drum').message,/guide rail/);
  assert.match(trialStep({...trialInitial(),wound:96},act('haul'),trialYard,'drum').message,/rope travel/);
  const heavy=trialStep({...trialInitial(),height:12},act('sprint'),scene(999),'drum');
  // ratio 1 across the guide lip peaks at tension 8, inside the rating of 9
  assert.equal(heavy.accepted,true);
  assert.match(trialStep({...trialInitial(),turn:14},act('brake'),trialYard,'drum').message,/no moves left/);
});

test('a brake at the target cradle latches the load onto the shelf',()=>{
  const state={...trialInitial(),height:36,wound:36,drum:16,casing:10,turn:5};
  const result=trialStep(state,act('brake'),trialYard,'drum');
  assert.equal(result.state.delivered,true);
  assert.equal(result.row.delivered,true);
});

test('a heat limit exactly reached is allowed; only a higher peak is refused',()=>{
  const state={...trialInitial(),height:12,wound:12,drum:4,turn:1};
  // fast haul ratio 1 over 12->24 gains 16 -> peak exactly 20
  const result=trialStep(state,act('sprint'),trialYard,'drum');
  assert.equal(result.accepted,true);
  assert.equal(result.row.peak,20);
  assert.equal(trialStep({...state,drum:5},act('sprint'),trialYard,'drum').accepted,false);
});

test('replay reconstructs the alternating drum-fitting route and latches in six ticks',()=>{
  const commands=[act('sprint'),act('brake'),act('sprint'),act('brake'),act('sprint'),act('brake')];
  const run=trialReplay(commands,'drum');
  assert.equal(run.state.turn,6);
  assert.equal(run.state.delivered,true);
  assert.deepEqual([run.state.height,run.state.wound],[36,36]);
  assert.deepEqual([run.state.drum,run.state.casing],[9,10]);
});

test('replay of the casing-fitting alternation keeps every surviving tick after a refusal',()=>{
  // The third fast haul refuses at peak 23; removing it leaves the exact
  // carriage, rope and residual heat of tick two.
  const commands=[act('sprint'),act('brake'),act('sprint')];
  assert.throws(()=>trialReplay(commands,'casing'),/rolled back/);
  const kept=trialReplay(commands.slice(0,2),'casing');
  assert.deepEqual([kept.state.height,kept.state.wound,kept.state.turn],[12,12,2]);
  assert.deepEqual([kept.state.drum,kept.state.casing],[7,2]);
});

test('casing route reeve 2:1, two fast hauls, brake, four pairs delivers in twelve ticks',()=>{
  const commands=[ratio(2),act('sprint'),act('sprint'),act('brake'),
    act('sprint'),act('brake'),act('sprint'),act('brake'),
    act('sprint'),act('brake'),act('sprint'),act('brake')];
  const run=trialReplay(commands,'casing');
  assert.equal(run.state.delivered,true);
  assert.equal(run.state.turn,12);
  assert.equal(run.state.wound,72);
  assert.deepEqual([run.state.drum,run.state.casing],[8,3]);
});

test('each fitting has its own recoverable snapshot and cannot open the other slot',()=>{
  const commands=[act('sprint'),act('brake')];
  const raw=trialSnapshot(commands,'drum');
  const restored=openTrialSnapshot(raw,'drum');
  assert.deepEqual(restored.commands,commands);
  assert.throws(()=>openTrialSnapshot(raw,'casing'),/other brake fitting/);
  assert.equal(trialSlots.drum!==trialSlots.casing,true);
  assert.deepEqual(openTrialSnapshot(null,'casing').state,trialInitial());
});

test('a lowered drum limit re-checks the surviving accepted commands',()=>{
  const commands=[act('sprint')];
  const raw=JSON.stringify({version:1,scene:trialYard.id,cooling:'drum',drumCap:11,commands});
  assert.throws(()=>openTrialSnapshot(raw,'drum'),/rolled back/);
  assert.equal(openTrialSnapshot(trialSnapshot(commands,'drum',12),'drum').state.drum,9);
});

test('refused commands carry the rejected figures but are never part of history',()=>{
  const state={...trialInitial(),height:12,wound:12,drum:7,casing:2,turn:2};
  const result=trialStep(state,act('sprint'),trialYard,'casing');
  assert.equal(result.accepted,false);
  assert.equal(result.view.action,'sprint');
  assert.match(result.view.message,/heat limit/);
  const run=trialReplay([],'casing');
  assert.equal(run.entries.length,0);
  assert.deepEqual(run.state,trialInitial());
});
