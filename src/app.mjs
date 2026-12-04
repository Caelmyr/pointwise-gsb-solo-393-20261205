import {inCradle} from './brake.mjs';
import {step,yard,initial} from './game.mjs';
import {openSnapshot,replay,saveKey,snapshot} from './replay.mjs';
import {
  BENCH_ID,BENCH_KEY,PREFS_KEY,DEFAULT_CONFIG,
  normalizeConfig,configsEqual,benchScene,
  benchSnapshot,openBenchSnapshot,replayWithConfig,freshWithConfig,
} from './backlash.mjs';

const read=id=>document.getElementById(id);
const ratioButtons=[...document.querySelectorAll('[data-ratio]')];
const actionButtons=[...document.querySelectorAll('[data-action]')];
const modeTabs=[...document.querySelectorAll('.mode-tab')];
const canvas=read('diagram');

let mode='bench';
let config={...DEFAULT_CONFIG};
let commands=[];
let experience={state:initial(),entries:[]};
let lastRejection=null;   // refusal retained from a condition-change replay (persisted)
let liveRejection=null;   // refusal of the latest interactive click (not stored)
let stagedConfig=null;    // config waiting for the replay/restart choice
let currentScene=yard;
let currentState=initial();

const fmt=n=>{
  if(typeof n!=='number'||!Number.isFinite(n)) return '—';
  const r=Math.round(n*100)/100;
  return String(r);
};
const signed=n=>{
  const r=Math.round(n*100)/100;
  return `${r>0?'+':''}${fmt(r)}`;
};

function message(text,error=false) {
  const el=read('status');
  el.textContent=text;
  el.dataset.error=String(error);
}

function activeScene() {
  return mode==='bench'?benchScene(config):yard;
}
function replayList(list) {
  return mode==='bench'?replay(list,benchScene(config)):replay(list,yard);
}

/* ------------------------------------------------------------------ drawing */

function draw(scene,state) {
  const width=canvas.clientWidth,height=canvas.clientHeight,scale=window.devicePixelRatio||1;
  if(!width||!height) return;
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const c=canvas.getContext('2d'); c.scale(scale,scale);
  const {height:level,ratio,delivered}=state;
  const x=width*.60, bottom=height-37, top=65, rail=105;
  const y=value=>bottom-(bottom-top)*value/scene.ceiling;
  c.fillStyle='#17221f'; c.fillRect(0,0,width,height);
  const line=(points,color,thick=1)=>{
    c.strokeStyle=color; c.lineWidth=thick; c.beginPath();
    points.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b)); c.stroke();
  };
  const pulley=(a,b,r)=>{
    c.beginPath(); c.arc(a,b,r,0,2*Math.PI); c.fillStyle='#43544a'; c.fill();
    c.strokeStyle='#b3ac91'; c.lineWidth=2; c.stroke();
    c.beginPath(); c.arc(a,b,2.5,0,2*Math.PI); c.fillStyle='#ebd8aa'; c.fill();
  };
  c.font='11px system-ui'; c.textBaseline='middle';
  for(let value=0;value<=scene.ceiling;value+=6) {
    const h=y(value);
    line([[rail,h],[width-28,h]],'#293932');
    line([[rail-12,h],[rail,h]],'#778880');
    c.fillStyle='#bac6bc'; c.textAlign='right'; c.fillText(String(value),rail-18,h);
  }
  line([[rail,y(0)],[rail,y(scene.ceiling)]],'#71827a',2);
  const slotX=x+38;
  line([[slotX,y(scene.ceiling)],[slotX,y(0)]],'#6e7c72',3);
  for(const support of scene.cradles) {
    if(support===scene.target) continue;
    line([[slotX,y(support)],[slotX+18,y(support)]],'#b2a783',3);
  }
  line([[slotX-28,y(scene.target)],[width-24,y(scene.target)]],'#79bcdd',3);
  c.fillStyle='#a4d9f4'; c.textAlign='right'; c.fillText('Delivery shelf',width-26,y(scene.target)-12);
  for(const band of scene.bands) {
    c.fillStyle='#ca9161'; c.fillRect(slotX+3,y(band.high),8,y(band.low)-y(band.high));
    c.textAlign='left'; c.fillText(band.id,slotX+16,y((band.high+band.low)/2));
  }
  const deckY=y(level), winchX=Math.max(40,x-124), returnY=top-30;
  pulley(winchX,returnY,14);
  line([[winchX+3,returnY-13],[x+18,returnY-13]],'#e8b371',2);
  for(let side=0;side<ratio;side++) {
    const stem=x+18-side*10;
    line([[stem,returnY-12],[stem,deckY-15]],'#e8b371',1.6);
  }
  pulley(x+4,returnY+1,10);
  if(ratio>1) pulley(x+6,deckY-16,9);
  c.fillStyle=delivered?'#72a594':'#d0a064'; c.fillRect(x-33,deckY-13,68,26);
  c.strokeStyle='#d9c39a'; c.lineWidth=1; c.strokeRect(x-33,deckY-13,68,26);
  line([[x-23,deckY-13],[x-23,deckY+13],[x+22,deckY+13],[x+22,deckY-13]],'#775832');
  c.fillStyle='#252421'; c.textAlign='center'; c.fillText('CRATE',x+1,deckY);
}

/* --------------------------------------------------------------------- log */

function actionLabel(row) {
  switch(row?.action) {
    case 'reeve': return `Reeve ${row.ratio}:1 · 换倍率`;
    case 'brake': return row.delivered?'Brake → delivered · 上架交付':'Brake / cool · 刹车冷却';
    case 'haul': return 'Haul · 收绳 +6';
    case 'sprint': return 'Fast haul · 快收 +12';
    case 'ease': return 'Ease out · 放绳 −6';
    default: return row?.action??'Command';
  }
}
function rejectLabel(action) {
  return {haul:'Haul · 收绳',sprint:'Fast haul · 快收',ease:'Ease out · 放绳',reeve:'Reeving · 换倍率',brake:'Brake · 刹车'}[action]??'Command';
}
function guideLabels(row,scene) {
  const ids=[...new Set(row.swept?.spans?.flatMap(s=>s.bands)??[])];
  return ids.map(id=>{
    const band=scene.bands.find(b=>b.id===id);
    return band?`${band.id} ${band.low}–${band.high}`:id;
  }).join(', ');
}
function slackText(row) {
  if(!row.slack) return '—';
  if(row.slack.rope>0) return `${fmt(row.slack.rope)} 格 (gap ${row.slack.gapFrom}→${row.slack.gapTo})`;
  return '0';
}
function moveText(row,after) {
  if(row.move) return `${fmt(row.move.from)} → ${fmt(row.move.to)}`;
  if(['haul','sprint','ease'].includes(row.action)) return '未移动 · pure slack';
  return `@ ${fmt(after.height)}`;
}
function rejectRow(rejection) {
  const tr=document.createElement('tr');
  tr.className='rejected-row';
  const td=document.createElement('td');
  td.colSpan=8;
  td.textContent=`✗ Beat ${rejection.move} · ${rejectLabel(rejection.action)} — whole beat rejected / 整拍退回: ${rejection.message} Drum rope and backlash gap did not advance.`;
  tr.appendChild(td);
  return tr;
}
function entryRow(entry,index,entries,scene) {
  const {row,state:after}=entry;
  const tr=document.createElement('tr');
  const previousHeat=index>0?entries[index-1].state.heat:0;
  const heatDelta=after.heat-previousHeat;
  const values=[
    String(index+1),
    actionLabel(row),
    slackText(row),
    moveText(row,after),
    guideLabels(row,scene)||'—',
    row.demand&&row.demand.tension>0?String(row.demand.tension):'—',
    signed(heatDelta),
    fmt(after.heat),
  ];
  for(const value of values) {
    const td=document.createElement('td');
    td.textContent=value;
    tr.appendChild(td);
  }
  if(row.action==='brake'&&after.delivered) tr.classList.add('delivered-row');
  return tr;
}
function renderLog(entries,scene) {
  const body=read('history');
  body.replaceChildren();
  if(lastRejection) body.appendChild(rejectRow(lastRejection));
  if(liveRejection) body.appendChild(rejectRow(liveRejection));
  for(let i=entries.length-1;i>=0;i--) body.appendChild(entryRow(entries[i],i,entries,scene));
}

/* ----------------------------------------------------------------- rendering */

function syncModeTabs() {
  for(const tab of modeTabs) tab.setAttribute('aria-selected',String(tab.dataset.mode===mode));
}
function syncConfigInputs() {
  read('cfg-backlash').value=String(config.backlash);
  read('cfg-capacity').value=String(config.capacity);
}
function showConfigChoice() {
  read('config-choice').hidden=false;
  read('config-note').textContent=`${commands.length} saved beat(s). Replay re-runs all of them under the new condition; if one is refused, the last passed beat and the reason are kept.`;
}
function hideConfigChoice() { read('config-choice').hidden=true; }

function show() {
  const scene=activeScene();
  currentScene=scene;
  currentState=experience.state;
  const {state,entries}=experience;
  const isBench=mode==='bench';
  const B=isBench?scene.backlash:0;
  const gap=state.gap??0;

  read('height').textContent=`${fmt(state.height)} / ${yard.target}`;
  read('wound').textContent=`${fmt(state.wound)} / ${scene.capacity}`;
  read('heat').textContent=`${fmt(state.heat)} / ${yard.heat}`;
  read('turns').textContent=String(yard.turns-state.turn);

  read('gap-metric-cell').hidden=!isBench;
  read('faces-metric-cell').hidden=!isBench;
  read('backlash-gauge').hidden=!isBench;
  read('bench-config').hidden=!isBench;
  read('metrics').classList.toggle('has-gap',isBench);
  if(isBench) {
    read('gap-readout').textContent=`${fmt(gap)} / ${B} 格`;
    read('faces-readout').textContent=`收 ${fmt(gap)} · 放 ${fmt(B-gap)}`;
    read('gap-numbers').textContent=`gap ${fmt(gap)} / ${B}`;
    const pct=B>0?Math.min(100,Math.max(0,gap/B*100)):0;
    read('gap-marker').style.left=`${pct}%`;
    read('gap-fill').style.width=`${pct}%`;
    read('face-haul').textContent=`Haul load face · 收绳吃力点 — ${fmt(gap)} 格 to retrace`;
    read('face-pay').textContent=`Pay-out load face · 放绳吃力点 — ${fmt(B-gap)} 格 remaining`;
  }

  const cradle=inCradle(state.height,yard.cradles);
  const ended=state.delivered||state.turn>=yard.turns;
  read('reeve-hint').textContent=cradle
    ? 'The carriage is at a support cradle — reeving can change here (ratio change stays at the cradle).'
    : 'Reeving can change only at a support cradle.';
  for(const button of ratioButtons) {
    const active=state.ratio===Number(button.dataset.ratio);
    button.setAttribute('aria-pressed',String(active));
    button.disabled=ended||!cradle||active;
  }
  for(const button of actionButtons) button.disabled=ended;
  read('undo').disabled=commands.length===0;

  renderLog(entries,scene);
  draw(scene,state);
}

/* -------------------------------------------------------------- persistence */

function persist() {
  try {
    if(mode==='bench') {
      localStorage.setItem(BENCH_KEY,benchSnapshot(commands,config,{lastRejection}));
    } else {
      localStorage.setItem(saveKey,snapshot(commands,yard));
    }
    localStorage.setItem(PREFS_KEY,JSON.stringify({mode}));
  } catch(error) {
    message(`This browser could not save local progress: ${error.message}`,true);
  }
}

function setRun(nextCommands,run,status,{rejection=null,error=false}={}) {
  commands=nextCommands;
  experience=run;
  lastRejection=rejection;
  liveRejection=null;
  persist();
  message(status,error);
  show();
}

function loadMode(next) {
  mode=next;
  stagedConfig=null;
  hideConfigChoice();
  syncModeTabs();
  liveRejection=null;
  if(mode==='original') {
    let snap;
    try {
      snap=openSnapshot(localStorage.getItem(saveKey),yard);
    } catch(error) {
      snap={commands:[],...replay([],yard)};
      message(`Could not read the original save (${error.message}). Started a fresh level.`,true);
    }
    commands=snap.commands;
    experience={state:snap.state,entries:snap.entries};
    config=null;
    lastRejection=null;
  } else {
    let snap;
    try {
      snap=openBenchSnapshot(localStorage.getItem(BENCH_KEY));
    } catch(error) {
      snap=openBenchSnapshot(null);
      message(`Could not read the backlash save (${error.message}). Started with the default condition.`,true);
    }
    config=snap.config;
    commands=snap.commands;
    experience={state:snap.state,entries:snap.entries};
    lastRejection=snap.lastRejection??null;
    syncConfigInputs();
  }
  try { localStorage.setItem(PREFS_KEY,JSON.stringify({mode})); } catch { /* storage unavailable */ }
  show();
}

/* ------------------------------------------------------------------ actions */

function summarize(result) {
  const {state,row}=result;
  if(row.action==='reeve') return `Reeved ${state.ratio}:1 at height ${fmt(state.height)} (support cradle).`;
  if(row.action==='brake') {
    return state.delivered
      ? 'Delivered and latched on the blue shelf — brake delivery complete.'
      : `Brake applied; the holding mechanism keeps the load and drum heat cooled to ${fmt(state.heat)}.`;
  }
  if(mode==='bench'&&row.slack) {
    const bits=[];
    if(row.slack.rope>0) bits.push(`${fmt(row.slack.rope)} rope tick(s) eaten as backlash (gap ${row.slack.gapFrom}→${row.slack.gapTo})`);
    if(row.move) bits.push(`carriage moved ${fmt(row.move.from)}→${fmt(row.move.to)} on ${fmt(Math.abs(row.move.rope))} loaded rope ticks`);
    else bits.push('carriage stayed held (pure slack beat)');
    const guide=guideLabels(row,activeScene());
    const load=row.demand?.tension>0?`peak rope load ${row.demand.tension}${guide?` at ${guide}`:''}`:'no rope load during slack';
    return `Beat accepted — ${bits.join('; ')}. ${load}; heat +${fmt(row.heatGain)} → ${fmt(state.heat)}.`;
  }
  const guide=guideLabels(row,yard);
  return `Carriage at ${fmt(state.height)}. Peak rope load ${row.demand.tension}${guide?` at ${guide}`:''}; heat ${fmt(state.heat)}.`;
}

function issue(cmd) {
  const scene=activeScene();
  const result=step(experience.state,cmd,scene);
  if(!result.accepted) {
    liveRejection={move:experience.state.turn+1,action:cmd.action,message:result.message};
    message(`Beat ${experience.state.turn+1} rejected whole beat: ${result.message} Drum and gap unchanged.`,true);
    show();
    return;
  }
  const nextCommands=[...commands,cmd];
  let run;
  try { run=replay(nextCommands,scene); }
  catch(error) { message(`The command list could not be replayed: ${error.message}`,true); return; }
  setRun(nextCommands,run,summarize(result));
}

for(const button of ratioButtons) {
  button.addEventListener('click',()=>issue({action:'reeve',ratio:Number(button.dataset.ratio)}));
}
for(const button of actionButtons) {
  button.addEventListener('click',()=>issue({action:button.dataset.action}));
}
for(const tab of modeTabs) {
  tab.addEventListener('click',()=>{ if(tab.dataset.mode!==mode) loadMode(tab.dataset.mode); });
}

read('reset').addEventListener('click',()=>{
  const empty=[];
  const status=mode==='bench'
    ? `Trial restarted from the loading bay with backlash ${config.backlash} and drum total ${config.capacity}.`
    : 'Ready at the loading bay.';
  setRun(empty,replayList(empty),status);
});
read('undo').addEventListener('click',()=>{
  if(commands.length===0) return;
  const next=commands.slice(0,-1);
  setRun(next,replayList(next),'Last move removed; the surviving commands were replayed from the start.');
});

/* ------------------------------------------------------------- config edit */

const cfgBacklash=read('cfg-backlash');
const cfgCapacity=read('cfg-capacity');
function readStagedConfig() {
  return normalizeConfig({
    backlash:cfgBacklash.value.trim()===''?Number.NaN:Number(cfgBacklash.value),
    capacity:cfgCapacity.value.trim()===''?Number.NaN:Number(cfgCapacity.value),
  });
}
function applyConfigClick() {
  if(mode!=='bench') return;
  let next;
  try { next=readStagedConfig(); }
  catch(error) { message(error.message,true); return; }
  if(configsEqual(next,config)) { message('Condition unchanged. Edit a value, then apply to choose how to use the saved commands.'); return; }
  stagedConfig=next;
  if(commands.length===0) {
    const fresh=freshWithConfig(next);
    config=next;
    syncConfigInputs();
    hideConfigChoice();
    setRun([],{state:fresh.state,entries:fresh.entries},
      `Condition applied: backlash ${next.backlash} rope ticks, drum total ${next.capacity}. Ready at the loading bay, seated on the haul side.`);
  } else {
    showConfigChoice();
    message('New condition staged. Choose replay of the original commands or a fresh start.');
  }
}
read('apply-config').addEventListener('click',applyConfigClick);
for(const input of [cfgBacklash,cfgCapacity]) {
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter') { event.preventDefault(); applyConfigClick(); }
  });
}
read('choice-replay').addEventListener('click',()=>{
  if(!stagedConfig) return;
  const result=replayWithConfig(commands,stagedConfig);
  config=result.config;
  stagedConfig=null;
  hideConfigChoice();
  syncConfigInputs();
  if(result.failure) {
    const status=`Condition now backlash ${config.backlash} / capacity ${config.capacity}. Replay stopped at beat ${result.failure.move} (${rejectLabel(result.failure.action)}): ${result.failure.message} Kept the last ${result.entries.length} passed beat(s); the refusal is recorded in the log.`;
    setRun(result.commands,{state:result.state,entries:result.entries},status,{rejection:result.lastRejection,error:true});
  } else {
    setRun(result.commands,{state:result.state,entries:result.entries},
      `Condition applied (backlash ${config.backlash}, drum total ${config.capacity}); all ${result.entries.length} saved beat(s) replay cleanly.`);
  }
});
read('choice-restart').addEventListener('click',()=>{
  if(!stagedConfig) return;
  const next=stagedConfig;
  stagedConfig=null;
  hideConfigChoice();
  const fresh=freshWithConfig(next);
  config=next;
  syncConfigInputs();
  setRun([],{state:fresh.state,entries:fresh.entries},
    `Fresh trial from the loading bay: backlash ${next.backlash} ticks, drum total ${next.capacity}.`);
});
read('choice-cancel').addEventListener('click',()=>{
  stagedConfig=null;
  hideConfigChoice();
  syncConfigInputs();
  message('Condition edit cancelled; the active condition and commands are unchanged.');
});

/* ------------------------------------------------------------- export/import */

read('export-save').addEventListener('click',()=>{
  let text;
  try {
    text=mode==='bench'
      ? benchSnapshot(commands,config,{lastRejection})
      : snapshot(commands,yard);
  } catch(error) { message(`Export failed: ${error.message}`,true); return; }
  const blob=new Blob([text],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  anchor.href=url;
  anchor.download=`capstan-yard-${mode}-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  message(`Exported the ${mode==='bench'?'backlash trial condition and':'original carriage'} command list (${commands.length} beats). Use Import save to reopen the file.`);
});
read('import-save').addEventListener('click',()=>read('import-file').click());
read('import-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];
  if(!file) return;
  try { importSaveText(await file.text()); }
  catch(error) { message(`Import failed: ${error.message}`,true); }
  finally { event.target.value=''; }
});
function importSaveText(text) {
  const data=JSON.parse(text);
  if(data?.scene===BENCH_ID&&data.version===2) {
    const snap=openBenchSnapshot(text);
    mode='bench';
    config=snap.config;
    commands=snap.commands;
    experience={state:snap.state,entries:snap.entries};
    lastRejection=snap.lastRejection??null;
    liveRejection=null;
    stagedConfig=null;
    hideConfigChoice();
    syncModeTabs();
    syncConfigInputs();
    persist();
    show();
    message(`Imported backlash trial: ${commands.length} beats, backlash ${config.backlash} ticks, drum total ${config.capacity}.`);
  } else if(data?.scene===yard.id&&data.version===1) {
    const snap=openSnapshot(text,yard);
    mode='original';
    commands=snap.commands;
    experience={state:snap.state,entries:snap.entries};
    config=null;
    lastRejection=null;
    liveRejection=null;
    stagedConfig=null;
    hideConfigChoice();
    syncModeTabs();
    persist();
    show();
    message(`Imported original carriage run: ${commands.length} beats.`);
  } else {
    throw new Error('Not a Capstan Yard save file from a supported rule book.');
  }
}

/* --------------------------------------------------------------------- boot */

new ResizeObserver(()=>draw(currentScene,currentState)).observe(canvas);

let initialMode='bench';
try {
  const prefs=JSON.parse(localStorage.getItem(PREFS_KEY)||'null');
  if(prefs?.mode==='original'||prefs?.mode==='bench') initialMode=prefs.mode;
} catch { /* default to the backlash trial */ }
loadMode(initialMode);
if(read('status').dataset.error!=='true') {
  message(mode==='bench'
    ? `Backlash trial ready · 回差 ${config.backlash} 格, drum total ${config.capacity}. Loaded seated on the haul-in side.`
    : 'Original carriage ready at the loading bay.');
}
