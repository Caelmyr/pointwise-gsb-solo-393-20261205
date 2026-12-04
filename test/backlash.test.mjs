import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial,step,yard} from '../src/game.mjs';
import {replay,replayUntil,snapshot,openSnapshot} from '../src/replay.mjs';
import {backlashPlan} from '../src/rig.mjs';
import {
  BENCH_ID,DEFAULT_CONFIG,benchScene,normalizeConfig,
  benchSnapshot,openBenchSnapshot,replayWithConfig,freshWithConfig,
} from '../src/backlash.mjs';

const sprint={action:'sprint'};
const haul={action:'haul'};
const ease={action:'ease'};
const reeve=n=>({action:'reeve',ratio:n});
const brake={action:'brake'};
const bench=(config={})=>benchScene({...DEFAULT_CONFIG,...config});

function run(commands,scene) { return replay(commands,scene); }
function beat(state,cmd,scene) { return step(state,cmd,scene); }

test('canonical six-tick backlash script: slack, split beat, guide traversal',()=>{
  const scene=bench({backlash:6,capacity:96});
  const commands=[sprint,ease,sprint,ease,ease];
  const {state,entries}=run(commands,scene);
  const [b1,b2,b3,b4,b5]=entries;

  // Beat 1: fast haul from the haul-side seat. No gap to eat; carriage rises 12.
  assert.deepEqual([b1.state.height,b1.state.wound,b1.state.gap,b1.state.heat,b1.state.turn],
    [12,12,0,12,1]);
  assert.equal(b1.row.slack.rope,0);
  assert.deepEqual(b1.row.move,{from:0,to:12,rope:12});
  assert.equal(b1.row.demand.tension,6);
  assert.equal(b1.row.heatGain,12);

  // Beat 2: first pay-out from the haul side eats the whole six-tick gap.
  // Only drum rope is released; the carriage stays at 12 and no heat accrues.
  assert.equal(b2.row.move,null);
  assert.deepEqual(b2.row.slack,{rope:6,gapFrom:0,gapTo:6,direction:'pay'});
  assert.deepEqual([b2.state.height,b2.state.wound,b2.state.gap,b2.state.heat,b2.state.turn],
    [12,6,6,12,2]);
  assert.equal(b2.row.heatGain,0);
  assert.equal(b2.row.demand.tension,0);

  // Beat 3: reverse to haul while seated at the pay face. The +12 fast haul
  // first retraces the six already-walked gap ticks, then six loaded ticks
  // lift the carriage 12 -> 18 through the guide lip (14-16).
  assert.deepEqual(b3.row.slack,{rope:6,gapFrom:6,gapTo:0,direction:'haul'});
  assert.deepEqual(b3.row.move,{from:12,to:18,rope:6});
  assert.equal(b3.row.swept.peak,8);
  assert.deepEqual(b3.row.swept.spans.map(s=>[s.low,s.high,s.load]),
    [[12,14,6],[14,16,8],[16,18,6]]);
  assert.deepEqual(b3.row.demand,{tension:8,gain:8});
  assert.deepEqual([b3.state.height,b3.state.wound,b3.state.gap,b3.state.heat,b3.state.turn],
    [18,18,0,20,3]);

  // Beat 4: pay out again from the haul seat; the whole -6 is fresh slack.
  assert.equal(b4.row.move,null);
  assert.deepEqual(b4.row.slack,{rope:6,gapFrom:0,gapTo:6,direction:'pay'});
  assert.deepEqual([b4.state.height,b4.state.wound,b4.state.gap,b4.state.heat],
    [18,12,6,20]);

  // Beat 5: the gap is already consumed, so -6 is fully loaded and the
  // carriage really descends 18 -> 12 across the guide lip.
  assert.equal(b5.row.slack.rope,0);
  assert.deepEqual(b5.row.move,{from:18,to:12,rope:-6});
  assert.equal(b5.row.swept.peak,8);
  assert.ok(b5.row.swept.spans.some(s=>s.bands.includes('guide lip')));
  assert.deepEqual(b5.row.demand,{tension:8,gain:8});
  assert.deepEqual([b5.state.height,b5.state.wound,b5.state.gap,b5.state.heat,b5.state.turn],
    [12,6,6,28,5]);
  assert.equal(state.delivered,false);
});

test('tight drum total 16 rejects beat three as one atomic whole-beat rollback',()=>{
  const scene=bench({backlash:6,capacity:16});
  const r1=beat(initial(),sprint,scene);
  assert.equal(r1.accepted,true);
  const r2=beat(r1.state,ease,scene);
  assert.equal(r2.accepted,true);
  assert.deepEqual([r2.state.height,r2.state.wound,r2.state.gap,r2.state.turn],[12,6,6,2]);

  const before=r2.state;
  const r3=beat(before,sprint,scene);
  assert.equal(r3.accepted,false);
  assert.equal(r3.state,before); // same state reference: nothing advanced
  assert.match(r3.message,/rope total|drum|capacity/i);
  assert.deepEqual([r3.state.height,r3.state.wound,r3.state.gap,r3.state.heat,r3.state.turn],
    [12,6,6,12,2]);

  // Loosen the cap back to the original 96 and the same beat now goes through,
  // continuing the canonical script from the retained beat-two state.
  const openScene=bench({backlash:6,capacity:96});
  const r3b=beat(before,sprint,openScene);
  assert.equal(r3b.accepted,true, r3b.message);
  assert.deepEqual([r3b.state.height,r3b.state.wound,r3b.state.gap,r3b.state.heat],
    [18,18,0,20]);
  const r4=beat(r3b.state,ease,openScene);
  const r5=beat(r4.state,ease,openScene);
  assert.deepEqual([r5.state.height,r5.state.wound,r5.state.gap,r5.state.heat],[12,6,6,28]);
});

test('mid-gap reversal retraces only the segment already walked, not the whole gap',()=>{
  const scene=bench({backlash:10,capacity:96});
  let s=initial();
  s=beat(s,sprint,scene).state;          // h12 w12 gap0
  const e1=beat(s,ease,scene);           // -6 eats 6 of 10: gap 0->6
  assert.deepEqual([e1.state.gap,e1.state.height,e1.state.wound],[6,12,6]);
  assert.equal(e1.row.slack.rope,6);
  const back=beat(e1.state,haul,scene);  // +6 retracts only the 6 walked
  assert.equal(back.accepted,true,back.message);
  assert.deepEqual(back.row.slack,{rope:6,gapFrom:6,gapTo:0,direction:'haul'});
  assert.equal(back.row.move,null);      // entire +6 is retrace
  assert.deepEqual([back.state.gap,back.state.height,back.state.wound],[0,12,12]);

  // Partial retrace inside a longer reversal command.
  const e2=beat(back.state,ease,scene);  // gap 0->6 again
  const big=beat(e2.state,sprint,scene);  // +12: 6 retrace + 6 loaded
  assert.equal(big.row.slack.rope,6);     // not the full 10-gap
  assert.deepEqual(big.row.move,{from:12,to:18,rope:6});
  assert.deepEqual([big.state.gap,big.state.height],[0,18]);

  // Pay-out mid-gap split: ease -6 with 4 gap remaining absorbs 4 slack, 2 loaded.
  const e3=beat(big.state,ease,scene);   // gap 0->6 (6 slack)
  const e4=beat(e3.state,ease,scene);   // 4 slack to the face + 2 loaded
  assert.deepEqual(e4.row.slack,{rope:4,gapFrom:6,gapTo:10,direction:'pay'});
  assert.deepEqual(e4.row.move,{from:18,to:16,rope:-2});
  assert.equal(e4.state.gap,10);
});

test('three-tick backlash with 2:1 reeving reaches a half carriage tick and keeps operating',()=>{
  const scene=bench({backlash:3,capacity:96});
  let s=initial();
  const re=beat(s,reeve(2),scene);       // height 0 is the loading support cradle
  assert.equal(re.accepted,true,re.message);
  assert.equal(re.state.ratio,2);
  s=re.state;
  const sp=beat(s,sprint,scene);         // +12 rope -> +6 height
  assert.equal(sp.accepted,true,sp.message);
  assert.deepEqual([sp.state.height,sp.state.wound,sp.state.gap,sp.state.heat],[6,12,0,6]);
  s=sp.state;
  const ea=beat(s,ease,scene);           // 3 slack + 3 loaded rope -> 1.5 height
  assert.equal(ea.accepted,true,ea.message);
  assert.deepEqual(ea.row.slack,{rope:3,gapFrom:0,gapTo:3,direction:'pay'});
  assert.deepEqual(ea.row.move,{from:6,to:4.5,rope:-3});
  assert.equal(ea.state.height,4.5);     // the half tick the user asked to see
  // The full -6 drum travel counts (3 slack + 3 loaded): wound 12 -> 6.
  assert.deepEqual([ea.state.wound,ea.state.gap,ea.state.heat],[6,3,7.5]);
  s=ea.state;
  const sp2=beat(s,sprint,scene);        // retrace 3 gap + 9 loaded rope -> +4.5
  assert.equal(sp2.accepted,true,sp2.message);
  assert.equal(sp2.row.slack.rope,3);
  assert.deepEqual(sp2.row.move,{from:4.5,to:9,rope:9});
  // Full +12 drum travel: wound 6 -> 18 (3 gap retrace + 9 loaded).
  assert.deepEqual([sp2.state.height,sp2.state.wound,sp2.state.gap,sp2.state.heat],[9,18,0,12]);
});

test('every limit refusal is atomic for heat, peak force and rail',()=>{
  const scene=bench({backlash:6,capacity:96});
  // Heat: canonical beat two state (heat 12) seeded near the 40 limit; beat 3
  // adds 8 from the genuinely traversed 12->18 segment.
  const hot={...initial(),height:12,wound:6,heat:39,turn:2,gap:6};
  const hotRefuse=step(hot,sprint,scene);
  assert.equal(hotRefuse.accepted,false);
  assert.equal(hotRefuse.state,hot);
  assert.match(hotRefuse.message,/overheat/);
  assert.deepEqual([hotRefuse.state.gap,hotRefuse.state.wound,hotRefuse.state.heat],[6,6,39]);

  // Peak rope rating: a tighter rating refuses the very first loaded haul.
  const weak={...scene,tension:5};
  const forceRefuse=step(initial(),sprint,weak);
  assert.equal(forceRefuse.accepted,false);
  assert.match(forceRefuse.message,/rope load|rating/);
  assert.equal(forceRefuse.state.gap,0);

  // Guide rail: a loaded haul at the ceiling would leave the rail.
  const atTop={...initial(),height:48,wound:48,turn:1,gap:0};
  const railRefuse=step(atTop,haul,bench({backlash:0}));
  assert.equal(railRefuse.accepted,false);
  assert.match(railRefuse.message,/guide rail/);
  assert.equal(railRefuse.state.height,48);
});

test('backlash trial still delivers at the original shelf and brakes cool',()=>{
  const scene=bench({backlash:6,capacity:96});
  let s=initial();
  for(const cmd of [sprint,sprint,sprint]) {
    const r=step(s,cmd,scene);
    assert.equal(r.accepted,true,r.message);
    s=r.state;
  }
  assert.equal(s.height,36);
  assert.equal(s.delivered,false);
  const br=step(s,brake,scene);
  assert.equal(br.accepted,true);
  assert.equal(br.state.delivered,true);
  assert.equal(br.state.heat,Math.max(0,s.heat-scene.cooldown));
  assert.match(step(br.state,haul,scene).message,/already on the shelf/);
});

test('zero backlash reproduces the original rule book motion exactly',()=>{
  const scene={...yard,backlash:0};
  const r=step(initial(),sprint,scene);
  assert.equal(r.accepted,true);
  assert.deepEqual([r.state.height,r.state.wound,r.state.heat,r.state.gap],[12,12,12,0]);
  assert.deepEqual(r.row.move,{from:0,to:12,rope:12});
  assert.equal(r.row.slack,null);
  // The shipped original scene (no backlash key) keeps its old row shape.
  const old=step(initial(),sprint,yard);
  assert.equal(old.row.slack,null);
  assert.deepEqual(old.row.move,{from:0,to:12,rope:12});
});

test('backlashPlan is the shared pure split used by the transaction',()=>{
  const plan=backlashPlan({height:12,ratio:1,wound:6,gap:6},sprint,bench({backlash:6}));
  assert.deepEqual([plan.rope,plan.slackRope,plan.gapFrom,plan.gapTo,plan.loadedRope],
    [12,6,6,0,6]);
  assert.equal(plan.heightTo,18);
  assert.equal(plan.woundTo,18);
});

test('config validation rejects bad backlash and capacity values',()=>{
  assert.deepEqual(normalizeConfig({backlash:3,capacity:16}),{backlash:3,capacity:16});
  assert.throws(()=>benchScene({backlash:1.5}),/whole number/);
  assert.throws(()=>benchScene({backlash:-1}),/whole number/);
  assert.throws(()=>benchScene({capacity:0}),/whole number/);
  assert.throws(()=>benchScene({capacity:'lots'}),/whole number/);
});

test('bench snapshot round trip preserves condition, commands and reconstructed gap',()=>{
  const config={backlash:6,capacity:96};
  const commands=[sprint,ease,sprint,ease,ease];
  const text=benchSnapshot(commands,config);
  const raw=JSON.parse(text);
  assert.equal(raw.version,2);
  assert.equal(raw.scene,BENCH_ID);
  assert.deepEqual(raw.config,config);
  // The stored text carries commands + config only; the gap is reconstructed,
  // never stored as a final-position shortcut.
  assert.equal(Object.hasOwn(raw,'gap'),false);
  assert.equal(Object.hasOwn(raw,'state'),false);
  const opened=openBenchSnapshot(text);
  assert.deepEqual(opened.config,config);
  assert.deepEqual(opened.commands,commands);
  assert.deepEqual(opened.state,run(commands,benchScene(config)).state);
  assert.equal(opened.state.gap,6);
  assert.equal(opened.state.height,12);
  assert.equal(opened.state.wound,6);
  // A forged final height cannot move the reconstructed gap.
  const forged=JSON.parse(text);
  forged.state={height:36,gap:0};
  const forgedText=JSON.stringify(forged);
  assert.equal(openBenchSnapshot(forgedText).state.height,12);
});

test('openBenchSnapshot rejects foreign or stale saves',()=>{
  assert.throws(()=>openBenchSnapshot(JSON.stringify({version:1,scene:'blue-shelf-v1',commands:[]})),
    /different yard rule book/);
  assert.throws(()=>openBenchSnapshot(JSON.stringify({version:2,scene:'past',config:{},commands:[]})),
    /different yard rule book/);
  assert.deepEqual(openBenchSnapshot(null).config,DEFAULT_CONFIG);
});

test('replayUntil keeps the last passed beat and reports the refused move',()=>{
  const scene=bench({backlash:6,capacity:16});
  const commands=[sprint,ease,sprint];
  const stopped=replayUntil(commands,scene);
  assert.equal(stopped.failure.index,2);
  assert.equal(stopped.failure.move,3);
  assert.match(stopped.failure.message,/rope total/);
  assert.equal(stopped.entries.length,2);
  assert.deepEqual([stopped.state.height,stopped.state.wound,stopped.state.gap],[12,6,6]);
  // Strict replay still throws on the same list.
  assert.throws(()=>replay(commands,scene),/Move 3:/);
});

test('changing condition via replay keeps accepted prefix and rejection reason',()=>{
  const commands=[sprint,ease,sprint,ease,ease];
  // Tighten capacity to 16 and replay the whole canonical list: beat 3 fails.
  const changed=replayWithConfig(commands,{backlash:6,capacity:16});
  assert.equal(changed.failure.move,3);
  assert.match(changed.lastRejection.message,/rope total/);
  assert.deepEqual(changed.commands,[sprint,ease]);
  assert.equal(changed.entries.length,2);
  assert.deepEqual([changed.state.height,changed.state.wound,changed.state.gap],[12,6,6]);
  assert.deepEqual(changed.lastRejection,{move:3,action:'sprint',message:changed.lastRejection.message});

  // Loosen back to 96 and replay the retained prefix: clean, and the user can
  // append the remaining beats interactively.
  const reopened=replayWithConfig(changed.commands,{backlash:6,capacity:96});
  assert.equal(reopened.failure,null);
  assert.deepEqual([reopened.state.height,reopened.state.wound,reopened.state.gap],[12,6,6]);
  const continued=run([...reopened.commands,sprint,ease,ease],benchScene(reopened.config));
  assert.deepEqual([continued.state.height,continued.state.wound,continued.state.gap,continued.state.heat],
    [12,6,6,28]);

  // Changing the gap length under the same commands also replays from scratch:
  // B=3 makes beat two absorb 3 slack then pay 3 loaded rope, so the carriage
  // descends 12 -> 9 at ratio 1.
  const reGap=replayWithConfig([sprint,ease],{backlash:3,capacity:96});
  assert.equal(reGap.failure,null);
  assert.deepEqual([reGap.state.height,reGap.state.wound,reGap.state.gap,reGap.state.heat],
    [9,6,3,15]);
});

test('fresh start under a new condition discards commands but keeps the condition',()=>{
  const fresh=freshWithConfig({backlash:3,capacity:16});
  assert.deepEqual(fresh.commands,[]);
  assert.deepEqual(fresh.config,{backlash:3,capacity:16});
  assert.deepEqual(fresh.state,initial());
  assert.equal(fresh.lastRejection,null);
});

test('original save format and replay helpers remain unchanged',()=>{
  const commands=[sprint,sprint,reeve(2),haul];
  const text=snapshot(commands,yard);
  const opened=openSnapshot(text);
  assert.deepEqual(opened.commands,commands);
  assert.equal(opened.state.ratio,2);
  assert.equal(opened.state.gap,0); // additive field, original rule book still gap-free in effect
  const oldStyle=JSON.stringify({scene:'blue-shelf-v1',version:1,commands:[haul],height:36});
  assert.equal(openSnapshot(oldStyle).state.height,6);
});
