import {inCradle} from './brake.mjs';
import {step,yard} from './game.mjs';
import {openSnapshot,replay,saveKey,snapshot} from './replay.mjs';

const read=id=>document.getElementById(id);
const ratioButtons=[...document.querySelectorAll('[data-ratio]')];
const actions=[...document.querySelectorAll('[data-action]')];
const canvas=read('diagram');
let commands=[];
let experience=replay(commands);

function message(text,error=false) {
  read('status').textContent=text;
  read('status').dataset.error=String(error);
}

function draw() {
  const width=canvas.clientWidth,height=canvas.clientHeight,scale=window.devicePixelRatio||1;
  if(!width||!height) return;
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const c=canvas.getContext('2d'); c.scale(scale,scale);
  const {height:level,ratio,delivered}=experience.state;
  const x=width*.60, bottom=height-37, top=65, rail=105;
  const y=value=>bottom-(bottom-top)*value/yard.ceiling;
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
  for(let value=0;value<=yard.ceiling;value+=6) {
    const h=y(value);
    line([[rail,h],[width-28,h]],'#293932');
    line([[rail-12,h],[rail,h]],'#778880');
    c.fillStyle='#bac6bc'; c.textAlign='right'; c.fillText(String(value),rail-18,h);
  }
  line([[rail,y(0)],[rail,y(yard.ceiling)]],'#71827a',2);
  const slotX=x+38;
  line([[slotX,y(yard.ceiling)],[slotX,y(0)]],'#6e7c72',3);
  for(const support of yard.cradles) {
    if(support===yard.target) continue;
    line([[slotX,y(support)],[slotX+18,y(support)]],'#b2a783',3);
  }
  line([[slotX-28,y(yard.target)],[width-24,y(yard.target)]],'#79bcdd',3);
  c.fillStyle='#a4d9f4'; c.textAlign='right'; c.fillText('Delivery shelf',width-26,y(yard.target)-12);
  for(const band of yard.bands) {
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

function show() {
  const {state,entries}=experience;
  read('height').textContent=`${state.height} / ${yard.target}`;
  read('wound').textContent=`${state.wound} / ${yard.capacity}`;
  read('heat').textContent=`${state.heat} / ${yard.heat}`;
  read('turns').textContent=yard.turns-state.turn;
  const cradle=inCradle(state.height,yard.cradles), ended=state.delivered||state.turn>=yard.turns;
  read('reeve-hint').textContent=cradle?'The carriage is at a support cradle.':'Reeving can change at a support cradle.';
  for(const button of ratioButtons) {
    const active=state.ratio===Number(button.dataset.ratio);
    button.setAttribute('aria-pressed',String(active));
    button.disabled=ended||!cradle||active;
  }
  for(const button of actions) button.disabled=ended;
  read('undo').disabled=commands.length===0;
  const body=read('history'); body.replaceChildren();
  for(const {row,state:after} of [...entries].reverse()) {
    const tr=body.insertRow();
    const marks=row.swept?.spans.flatMap(s=>s.bands.map(name=>`${name} ${s.low}–${s.high}`))??[];
    const command={reeve:`Reeve ${row.ratio}:1`,brake:row.delivered?'Latch delivered':'Brake / cool',haul:'Haul',sprint:'Fast haul',ease:'Ease out'}[row.action];
    const position=row.move?`${row.move.from} → ${row.move.to}`:after.height;
    for(const value of [after.turn,command,position,row.demand?.tension??'—',[...new Set(marks)].join(', ')||'—',after.heat]) tr.insertCell().textContent=value;
  }
  draw();
}

function store(next,status) {
  const run=replay(next);
  commands=next; experience=run;
  try {localStorage.setItem(saveKey,snapshot(next));}
  catch {message(`${status} This browser could not save local progress.`,true); show(); return;}
  message(status); show();
}

function issue(cmd) {
  const result=step(experience.state,cmd);
  if(!result.accepted) {message(result.message,true);return;}
  const {state,row}=result;
  const status=state.delivered?'Delivered and latched on the blue shelf.' :
    row.demand?`Carriage at ${state.height}. Peak rope load ${row.demand.tension}.` :
    row.action==='reeve'?`Reeved ${state.ratio}:1 at height ${state.height}.`:`Brake held. Drum heat ${state.heat}.`;
  store([...commands,cmd],status);
}

for(const button of ratioButtons) button.addEventListener('click',()=>issue({action:'reeve',ratio:Number(button.dataset.ratio)}));
for(const button of actions) button.addEventListener('click',()=>issue({action:button.dataset.action}));
read('reset').addEventListener('click',()=>store([],'Ready at the loading bay.'));
read('undo').addEventListener('click',()=>store(commands.slice(0,-1),'Last move removed.'));
new ResizeObserver(draw).observe(canvas);
try {
  experience=openSnapshot(localStorage.getItem(saveKey));
  commands=experience.commands;
  message(experience.state.delivered?'Delivered and latched on the blue shelf.':'Ready to move the carriage.');
} catch(error) {message(error.message,true);}
show();
