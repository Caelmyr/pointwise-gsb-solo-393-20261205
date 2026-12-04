import {test} from 'node:test';
import assert from 'node:assert/strict';
import {yard,initial} from '../src/game.mjs';
import {inspect} from '../src/inspect.mjs';
import {canonicalText,parseCommands,verifyRun} from '../src/bench.mjs';
import {buildRecord,canonicalInput,fingerprint,openRecord,recordStatus} from '../src/record.mjs';

const benchScene={...yard,id:'bench-scene',tension:8,bands:[
  {id:'guide lip',low:14,high:16,drag:2},
  {id:'second guide',low:15,high:17,drag:1}
]};
const act=action=>({action});

test('bench parser accepts the existing plain command words',()=>{
  assert.deepEqual(parseCommands('sprint sprint sprint brake'),
    [act('sprint'),act('sprint'),act('sprint'),act('brake')]);
});
test('bench parser expands leading, trailing and unicode repeat counts',()=>{
  const three=[act('sprint'),act('sprint'),act('sprint')];
  assert.deepEqual(parseCommands('3x sprint'),three);
  assert.deepEqual(parseCommands('sprint x 3'),three);
  assert.deepEqual(parseCommands('sprint×3'),three);
  assert.deepEqual(parseCommands('three times sprint'),three);
});
test('bench parser understands the Chinese action names and counts',()=>{
  assert.deepEqual(parseCommands('三次快速收 再 刹车'),
    [act('sprint'),act('sprint'),act('sprint'),act('brake')]);
  assert.deepEqual(parseCommands('六次 快速收'),Array(6).fill(act('sprint')));
  assert.deepEqual(parseCommands('换倍率 2'),[{action:'reeve',ratio:2}]);
});
test('bench parser reads ratio changes in every supported spelling',()=>{
  assert.deepEqual(parseCommands('reeve 2, sprint'),[{action:'reeve',ratio:2},act('sprint')]);
  assert.deepEqual(parseCommands('2:1 sprint'),[{action:'reeve',ratio:2},act('sprint')]);
});
test('bench parser rejects unknown words, bare reeving and zero counts',()=>{
  assert.throws(()=>parseCommands('sprint frobnicate'),/not a known command/);
  assert.throws(()=>parseCommands('reeve'),/needs a ratio/);
  assert.throws(()=>parseCommands('sprint x0'),/at least one/);
});
test('bench parser rejects dangling repeat markers',()=>{
  assert.throws(()=>parseCommands('sprint x'),/needs a repeat count/);
  assert.throws(()=>parseCommands('3x'),/followed by a command/);
  assert.throws(()=>parseCommands('x 3 sprint'),/not a known command/);
});
test('bench parser handles Chinese trailing counts and connectors',()=>{
  assert.deepEqual(parseCommands('快速收三次 再 刹车'),
    [act('sprint'),act('sprint'),act('sprint'),act('brake')]);
  assert.deepEqual(parseCommands('sprint times 2'),[act('sprint'),act('sprint')]);
});
test('bench parser does not read an action word as a repeat count',()=>{
  assert.deepEqual(parseCommands('fast haul x 3 then brake'),
    [act('sprint'),act('haul'),act('haul'),act('haul'),act('brake')]);
});

test('direct sheet fails the second beat on span 15-16 first',()=>{
  const run=verifyRun(parseCommands('sprint x3 brake'),benchScene);
  assert.equal(run.passed,false);
  assert.equal(run.failure.index,1);
  assert.equal(run.failure.code,'tension');
  assert.deepEqual(run.failure.firstSpan,
    {low:15,high:16,load:9,bands:['guide lip','second guide']});
  const failed=run.beats[1];
  assert.equal(failed.accepted,false);
  assert.deepEqual(failed.spans.map(s=>s.low+'-'+s.high),['12-14','14-15','15-16','16-17','17-24']);
  assert.equal(failed.tension,9);
  assert.equal(failed.heatGain,18);
});
test('a rejected beat does not land and leaves the entering state queryable',()=>{
  const run=verifyRun(parseCommands('sprint x3 brake'),benchScene);
  assert.equal(run.beats.length,2);
  assert.deepEqual([run.state.height,run.state.wound,run.state.heat,run.state.turn],[12,12,12,1]);
  const failed=run.beats[1];
  assert.equal(failed.heightAfter,12);
  assert.equal(failed.woundAfter,12);
  assert.equal(failed.heatAfter,12);
  assert.equal(failed.from,12);
  // the projected destination is shown for inspection, but the beat never lands there
  assert.equal(failed.to,24);
});
test('overlapping guide drag is summed only on the shared heights',()=>{
  const run=verifyRun(parseCommands('sprint x3 brake'),benchScene);
  const loads=run.beats[1].spans.map(s=>s.load);
  assert.deepEqual(loads,[6,8,9,7,6]);
});
test('reeved sheet lands on the shelf using the actual rope and heat totals',()=>{
  const run=verifyRun(parseCommands('reeve 2, sprint x6, brake'),benchScene);
  assert.equal(run.passed,true);
  assert.equal(run.state.delivered,true);
  assert.equal(run.state.height,36);
  assert.equal(run.state.wound,72);
  assert.equal(run.state.heat,33);
  assert.equal(run.state.turn,8);
  const peakTensions=run.beats.filter(b=>b.action==='sprint').map(b=>b.tension);
  assert.deepEqual(peakTensions,[3,3,5,3,3,3]);
});
test('bench checks descending moves in the order actually travelled',()=>{
  const scene={...benchScene,tension:9};
  const run=verifyRun([act('sprint'),act('sprint'),act('ease'),act('ease')],scene);
  const descending=run.beats[3];
  assert.deepEqual(descending.spans.map(s=>s.high),[18,17,16,15,14]);
  assert.deepEqual(descending.spans.map(s=>s.load),[6,7,9,8,6]);
});
test('bench adds nothing for endpoint-only contact with a guide',()=>{
  const scene={...benchScene,tension:9,bands:[{id:'guide lip',low:14,high:16,drag:2}]};
  // an ascending 1:1 move ending exactly on the guide edge travels no guide length
  const upEdge=verifyRun([act('haul')],scene,{...initial(),height:8,wound:8,turn:1});
  assert.equal(upEdge.beats[0].to,14);
  assert.deepEqual(upEdge.beats[0].spans,[{low:8,high:14,load:6,bands:[]}]);
  // a descending 3:1 move stopping exactly on the 16 edge likewise feels no drag
  const downEdge=verifyRun([act('ease')],scene,{...initial(),height:18,ratio:3,wound:54,turn:6});
  assert.equal(downEdge.beats[0].to,16);
  assert.deepEqual(downEdge.beats[0].spans,[{low:16,high:18,load:6,bands:[]}]);
  // but a 3:1 ease from 17 runs one full tick inside 15-16 and feels its drag
  const inside=verifyRun([act('ease')],scene,{...initial(),height:17,ratio:3,wound:51,turn:6});
  assert.deepEqual(inside.beats[0].spans.map(s=>[s.low,s.high,s.load]),
    [[16,17,6],[15,16,8]]);
});
test('bench reports an overheat projection instead of landing the beat',()=>{
  const start={...initial(),height:24,wound:24,heat:35};
  const view=inspect(start,act('sprint'),benchScene);
  assert.equal(view.accepted,false);
  assert.equal(view.violation.code,'heat');
  assert.equal(view.demand.gain,12);
  const run=verifyRun([act('sprint')],benchScene,start);
  assert.equal(run.failure.code,'heat');
  assert.equal(run.state.heat,35);
});
test('bench keeps the same verdict when the two command sheets are exchanged',()=>{
  const direct=verifyRun(parseCommands('sprint x3 brake'),benchScene);
  const reeved=verifyRun(parseCommands('reeve 2, sprint x6, brake'),benchScene);
  assert.equal(direct.passed,false);
  assert.equal(reeved.passed,true);
});
test('moving a guide segment away changes the outcome without any hard-coded verdict',()=>{
  const moved={...benchScene,bands:[{id:'guide lip',low:20,high:22,drag:2}]};
  const run=verifyRun(parseCommands('sprint x3 brake'),moved);
  assert.equal(run.passed,true);
  assert.equal(run.state.height,36);
});
test('legal moves that never reach the shelf are not marked verified',()=>{
  const run=verifyRun(parseCommands('sprint'),benchScene);
  assert.equal(run.finished,true);
  assert.equal(run.passed,false);
  assert.equal(run.failure.code,'undelivered');
});

test('a verified record stores every beat with spans, tension, rope and heat',()=>{
  const commands=parseCommands('reeve 2, sprint x6, brake');
  const record=buildRecord({name:'Reeved sheet',scene:benchScene,commands});
  assert.equal(record.version,1);
  assert.equal(record.beats.length,8);
  const throughGuide=record.beats[3];
  assert.deepEqual(throughGuide.spans.map(s=>s.low+'-'+s.high),
    ['12-14','14-15','15-16','16-17','17-18']);
  assert.equal(throughGuide.tension,5);
  assert.equal(throughGuide.woundAfter,36);
  assert.equal(throughGuide.heatAfter,22);
  assert.equal(record.finalState.heat,33);
});
test('a reopened record rechecks itself from its own parameters and commands',()=>{
  const commands=parseCommands('reeve 2, sprint x6, brake');
  const opened=openRecord(JSON.stringify(buildRecord({name:'r',scene:benchScene,commands})));
  assert.equal(opened.intact,true);
  assert.equal(opened.run.passed,true);
  assert.equal(opened.scene.tension,8);
  assert.equal(opened.commands.length,8);
});
test('a record goes stale when the rope limit, commands or guides change',()=>{
  const commands=parseCommands('reeve 2, sprint x6, brake');
  const record=buildRecord({name:'r',scene:benchScene,commands});
  const opened=openRecord(JSON.stringify(record));
  assert.equal(recordStatus(opened,benchScene,commands).current,true);
  assert.equal(recordStatus(opened,{...benchScene,tension:7},commands).current,false);
  assert.equal(recordStatus(opened,benchScene,parseCommands('reeve 2, sprint x5, brake')).current,false);
  const moved={...benchScene,bands:[{id:'guide lip',low:14,high:16,drag:1}]};
  assert.equal(recordStatus(opened,moved,commands).current,false);
});
test('the fingerprint covers the full rule book, not only the command text',()=>{
  const commands=parseCommands('sprint x3 brake');
  const a=canonicalInput(benchScene,commands);
  const b=canonicalInput({...benchScene,capacity:90},commands);
  assert.notEqual(fingerprint(a),fingerprint(b));
});
test('an edited record fails its fingerprint and cannot verify',()=>{
  const commands=parseCommands('reeve 2, sprint x6, brake');
  const tampered=JSON.stringify(buildRecord({name:'r',scene:benchScene,commands}))
    .replace('"tension":8','"tension":99');
  assert.equal(openRecord(tampered).intact,false);
});
test('damaged or foreign record files are rejected with a clear error',()=>{
  assert.throws(()=>openRecord('not json'),/not a Capstan/);
  assert.throws(()=>openRecord(JSON.stringify({version:9,kind:'other'})),/unknown verification format/);
  assert.throws(()=>openRecord(JSON.stringify({version:1,kind:'capstan-yard/verified-run'})),/missing its rule data/);
  const commands=parseCommands('reeve 2, sprint x6, brake');
  const good=buildRecord({name:'r',scene:benchScene,commands});
  const broken={...good,input:{...good.input,rule:{...good.input.rule,bands:[{low:1}]}}};
  assert.throws(()=>openRecord(JSON.stringify(broken)),/damaged guide segment/);
});
test('only a run that latches the shelf can be saved as verified',()=>{
  assert.throws(()=>buildRecord({name:'r',scene:benchScene,commands:parseCommands('sprint')}),
    /latches the load/);
});
test('canonical text round-trips through the parser',()=>{
  const commands=parseCommands('reeve 2, sprint x6, brake');
  assert.deepEqual(parseCommands(canonicalText(commands)),commands);
});
