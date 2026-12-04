import {test} from 'node:test';
import assert from 'node:assert/strict';
import {availableRope,ropeStep} from '../src/rig.mjs';
import {crossing} from '../src/load.mjs';
import {cool,loadOnDrum,permits} from '../src/drum.mjs';
import {canDeliver,canRethread,inCradle} from '../src/brake.mjs';
import {initial,step,yard} from '../src/game.mjs';
import {openSnapshot,replay,snapshot} from '../src/replay.mjs';

const act=action=>({action});
const ratio=n=>({action:'reeve',ratio:n});

test('rig divides fast rope travel by the number of supporting parts',()=>{
  assert.deepEqual(ropeStep(12,3,'sprint'),{from:12,to:16,rope:12});
});
test('rig pays out in the opposite direction without changing the ratio',()=>{
  assert.deepEqual(ropeStep(12,2,'ease'),{from:12,to:9,rope:-6});
});
test('rig preserves exact ticks for each route and winding speed',()=>{
  for(const [n,k] of [1,2,3].entries()) assert.equal(ropeStep(0,k,'haul').to,[6,3,2][n]);
});
test('rig rejects unknown motion commands and ratios',()=>{
  assert.throws(()=>ropeStep(0,4,'sprint'),/supported reeving/);
  assert.throws(()=>ropeStep(0,1,'brake'),/cannot wind/);
});
test('rig drum bounds include the actual rope ends',()=>{
  assert.equal(availableRope(90,6,96),true);
  assert.equal(availableRope(6,-6,96),true);
  assert.equal(availableRope(90,12,96),false);
  assert.equal(availableRope(0,-6,96),false);
});

test('load catches the narrow band between clean endpoints',()=>{
  assert.deepEqual(crossing(12,24,yard),{peak:8,spans:[{low:12,high:14,load:6,bands:[]},{low:14,high:16,load:8,bands:['guide lip']},{low:16,high:24,load:6,bands:[]}]});
});
test('load ignores endpoint-only contact with a band',()=>{
  assert.equal(crossing(0,14,yard).peak,6);
  assert.equal(crossing(16,24,yard).peak,6);
});
test('load preserves descending traversal order',()=>{
  const found=crossing(24,12,yard);
  assert.deepEqual(found.spans.map(s=>s.high),[24,16,14]);
});
test('load sums intersecting guide bands only where both are present',()=>{
  const local={weight:4,bands:[{id:'a',low:3,high:6,drag:2},{id:'b',low:5,high:7,drag:4}]};
  assert.deepEqual(crossing(2,7,local).spans.map(s=>s.load),[4,6,10,8]);
});
test('load remains static when the carriage does not travel',()=>{
  assert.deepEqual(crossing(15,15,yard),{peak:6,spans:[]});
});

test('drum rounds a nonintegral rope load upward before heating',()=>{
  assert.deepEqual(loadOnDrum(8,3,12),{tension:3,gain:6});
});
test('drum fast travel adds twice a normal move at the same load',()=>{
  assert.equal(loadOnDrum(8,2,12).gain,2*loadOnDrum(8,2,6).gain);
});
test('drum charges heat while easing rope out',()=>{
  assert.deepEqual(loadOnDrum(6,1,-6),{tension:6,gain:6});
});
test('drum accepts heat exactly at the limit and distinguishes failures',()=>{
  assert.equal(permits(28,{tension:6,gain:12},yard),null);
  assert.match(permits(29,{tension:6,gain:12},yard),/overheat/);
  assert.match(permits(0,{tension:10,gain:20},yard),/rope load/);
});
test('drum cooling floors at zero',()=>{
  assert.equal(cool(13,7),6);
  assert.equal(cool(4,7),0);
});

test('brake rejects a ratio change away from a cradle',()=>{
  assert.match(canRethread(1,1,2,yard.cradles),/support cradle/);
});
test('brake permits a different ratio at a reached cradle',()=>{
  assert.equal(canRethread(12,1,3,yard.cradles),null);
});
test('brake reports a no-op reeving without consuming it',()=>{
  assert.match(canRethread(12,1,1,yard.cradles),/already fitted/);
});
test('brake will not latch a crate past the requested shelf',()=>{
  assert.equal(canDeliver(36,36,yard.cradles),true);
  assert.equal(canDeliver(37,36,yard.cradles),false);
  assert.equal(canDeliver(18,18,yard.cradles),false);
});
test('brake checks the exact height before it counts a cradle',()=>{
  assert.equal(inCradle(24,[12,24,36]),true);
  assert.equal(inCradle(24.001,[12,24,36]),false);
});

test('game refuses an overheated move without moving or writing its turn',()=>{
  const old={...initial(),height:24,wound:24,heat:29,turn:2};
  const result=step(old,act('sprint'));
  assert.equal(result.accepted,false);
  assert.equal(result.state,old);
  assert.equal(result.row,undefined);
});
test('game completes the direct move sequence only after braking',()=>{
  const moves=Array.from({length:3},()=>act('sprint'));
  const prior=replay(moves).state;
  assert.equal(prior.height,36);
  assert.equal(prior.delivered,false);
  assert.equal(step(prior,act('brake')).state.delivered,true);
});
test('game routes the same rail interval at a different rope load',()=>{
  const direct=step({ ...initial(),height:12,wound:12 },act('sprint'));
  const slow=step({ ...initial(),height:12,wound:24,ratio:2 },act('sprint'));
  assert.equal(direct.row.demand.tension,8);
  assert.equal(slow.row.demand.tension,4);
  assert.equal(slow.state.height,18);
});
test('game rethreading changes no rope use or height',()=>{
  const first=step(initial(),act('sprint')).state;
  const next=step(first,ratio(2)).state;
  assert.deepEqual([next.height,next.wound,next.heat,next.turn],[12,12,12,2]);
});
test('game respects your move budget and the guide height',()=>{
  assert.match(step({...initial(),turn:14},act('brake')).message,/no moves left/);
  assert.match(step({...initial(),height:48},act('haul')).message,/guide rail/);
});

test('replay refuses a fabricated rethread at an unsupported height',()=>{
  assert.throws(()=>replay([act('haul'),ratio(2)]),/Move 2:.*support cradle/);
});
test('replay persists the commands and reconstructs turn details',()=>{
  const commands=[act('sprint'),act('sprint'),ratio(2),act('haul')];
  const state=replay(commands);
  assert.deepEqual(openSnapshot(snapshot(commands)),{commands,...state});
});
test('replay ignores forged final height in stored text',()=>{
  const raw=JSON.stringify({scene:yard.id,version:1,commands:[act('haul')],height:36});
  assert.equal(openSnapshot(raw).state.height,6);
});
test('replay rejects an old scenario or invalid command list',()=>{
  assert.throws(()=>openSnapshot(JSON.stringify({scene:'past',version:1,commands:[]})),/rule book/);
  assert.throws(()=>replay({}),/invalid/);
});
test('replay restores the earlier exact rope and heat counts when undone',()=>{
  const commands=[ratio(2),act('sprint'),act('sprint'),act('sprint')];
  const back=replay(commands.slice(0,-1));
  assert.deepEqual([back.state.height,back.state.wound,back.state.heat,back.state.turn],[12,24,12,3]);
});
