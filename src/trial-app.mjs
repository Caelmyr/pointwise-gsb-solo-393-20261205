import {inCradle} from './brake.mjs';
import {equalize,trialStep,trialYard} from './trial.mjs';
import {openTrialSnapshot,trialReplay,trialSlots,trialSnapshot} from './trial-replay.mjs';

const read=id=>document.getElementById(id);
const ratioButtons=[...document.querySelectorAll('[data-ratio]')];
const actionButtons=[...document.querySelectorAll('[data-action]')];
const fittingButtons=[...document.querySelectorAll('[data-fitting]')];
const canvas=read('diagram');

// Each fitting owns an independent, recoverable session; one side's commands
// and heat figures never touch the other side.
const sessions={
  drum:{commands:[],drumCap:trialYard.drumCap,experience:trialReplay([],'drum'),refused:null},
  casing:{commands:[],drumCap:trialYard.drumCap,experience:trialReplay([],'casing'),refused:null},
};
let active='drum';
const session=()=>sessions[active];

const cmdLabel=(cmd,row)=>cmd.action==='reeve'?`Reeve ${cmd.ratio}:1`
  :({haul:'Haul',sprint:'Fast haul',ease:'Ease out',wait:'Wait',
     brake:row?.delivered?'Brake / latch':'Brake / cool'})[cmd.action];
const arrow={none:'no exchange','drum-to-casing':'drum → casing','casing-to-drum':'casing → drum'};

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
  const {height:level,ratio,delivered}=session().experience.state;
  const x=width*.60, bottom=height-37, top=65, rail=105;
  const y=value=>bottom-(bottom-top)*value/trialYard.ceiling;
  c.fillStyle='#17221f'; c.fillRect(0,0,width,height);
  const line=(points,color,thickness=1)=>{
    c.strokeStyle=color; c.lineWidth=thickness; c.beginPath();
    points.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b)); c.stroke();
  };
  const pulley=(a,b,r)=>{
    c.beginPath(); c.arc(a,b,r,0,2*Math.PI); c.fillStyle='#43544a'; c.fill();
    c.strokeStyle='#b3ac91'; c.lineWidth=2; c.stroke();
    c.beginPath(); c.arc(a,b,2.5,0,2*Math.PI); c.fillStyle='#ebd8aa'; c.fill();
  };
  c.font='11px system-ui'; c.textBaseline='middle';
  for(let value=0;value<=trialYard.ceiling;value+=6) {
    const h=y(value);
    line([[rail,h],[width-28,h]],'#293932');
    line([[rail-12,h],[rail,h]],'#778880');
    c.fillStyle='#bac6bc'; c.textAlign='right'; c.fillText(String(value),rail-18,h);
  }
  line([[rail,y(0)],[rail,y(trialYard.ceiling)]],'#71827a',2);
  const slotX=x+38;
  line([[slotX,y(trialYard.ceiling)],[slotX,y(0)]],'#6e7c72',3);
  for(const support of trialYard.cradles) {
    if(support===trialYard.target) continue;
    line([[slotX,y(support)],[slotX+18,y(support)]],'#b2a783',3);
  }
  line([[slotX-28,y(trialYard.target)],[width-24,y(trialYard.target)]],'#79bcdd',3);
  c.fillStyle='#a4d9f4'; c.textAlign='right'; c.fillText('Delivery shelf',width-26,y(trialYard.target)-12);
  for(const band of trialYard.bands) {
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

function render() {
  const {commands,drumCap,experience,refused}=session();
  const {state,entries}=experience;
  read('height').textContent=`${state.height} / ${trialYard.target}`;
  read('wound').textContent=`${state.wound} / ${trialYard.capacity}`;
  read('drum-heat').textContent=`${state.drum} / ${drumCap}`;
  read('casing-heat').textContent=`${state.casing}`;
  read('turns').textContent=trialYard.turns-state.turn;
  read('drum-cap').value=drumCap;
  read('fitting-hint').textContent=active==='drum'
    ?'The brake draws up to 7 heat units from the drum.'
    :'The brake draws up to 7 heat units from the casing.';
  for(const button of fittingButtons) button.setAttribute('aria-pressed',String(button.dataset.fitting===active));
  const cradle=inCradle(state.height,trialYard.cradles);
  const ended=state.delivered||state.turn>=trialYard.turns;
  read('reeve-hint').textContent=cradle?'The carriage is at a support cradle.':'Reeving can change at a support cradle.';
  for(const button of ratioButtons) {
    const isActive=state.ratio===Number(button.dataset.ratio);
    button.setAttribute('aria-pressed',String(isActive));
    button.disabled=ended||!cradle||isActive;
  }
  for(const button of actionButtons) button.disabled=ended;
  read('undo').disabled=commands.length===0;
  read('export').disabled=commands.length===0;

  const body=read('history'); body.replaceChildren();
  for(const {command,state:after,row} of [...entries].reverse()) {
    const tr=body.insertRow();
    const position=row.move?`${row.move.from} → ${row.move.to}`:after.height;
    const cells=[
      after.turn,
      cmdLabel(command,row),
      position,
      row.demand?.tension??'—',
      `${row.start.drum} → ${after.drum}`,
      `${row.start.casing} → ${after.casing}`,
      row.peak,
      row.brake.drew?`${row.brake.drew} (${row.brake.from})`:'—',
      `${arrow[row.exchange.direction]}${row.exchange.moved?` ${row.exchange.moved}`:''}`,
    ];
    for(const value of cells) tr.insertCell().textContent=value;
  }

  const wrap=read('refused-wrap'), empty=read('refused-empty');
  if(!refused) {wrap.hidden=true; empty.hidden=false;}
  else {
    wrap.hidden=false; empty.hidden=true;
    const table=read('refused'); table.replaceChildren();
    const v=refused.view;
    const pair=(label,value)=>{
      const tr=table.insertRow();
      tr.insertCell().textContent=label;
      tr.insertCell().textContent=value;
    };
    pair('Command',cmdLabel(refused.command,v));
    pair('Reason',refused.message);
    pair('Tick kept',refused.state.turn);
    pair('Carriage and rope kept',`height ${refused.state.height}, rope ${refused.state.wound}`);
    pair('Heat kept',`drum ${refused.state.drum}, casing ${refused.state.casing}`);
    pair('Drum heat start',v.start?.drum??'—');
    pair('Heat gain this tick',v.gain??'—');
    pair('Drum peak that was checked',v.peak??'—');
    pair('Drum limit',v.limit??drumCap);
    pair('Peak rope load',v.demand?.tension??'—');
  }
  draw();
}

function persist(status) {
  const s=session();
  try {
    s.experience=trialReplay(s.commands,active,{...trialYard,drumCap:s.drumCap});
  } catch(error) {
    return {ok:false,message:error.message};
  }
  try {
    localStorage.setItem(trialSlots[active],trialSnapshot(s.commands,active,s.drumCap));
  } catch {
    message(`${status} This browser could not save local progress.`,true);
    render();
    return {ok:true};
  }
  message(status); render();
  return {ok:true};
}

function issue(cmd) {
  const s=session();
  const result=trialStep(s.experience.state,cmd,{...trialYard,drumCap:s.drumCap},active);
  if(!result.accepted) {
    // The refused tick stays visible for inspection but never becomes history.
    s.refused={command:cmd,message:result.message,state:s.experience.state,view:result.view};
    message(result.message,true);
    render();
    return;
  }
  s.refused=null;
  s.commands=[...s.commands,cmd];
  const {state,row}=result;
  const status=state.delivered?'Delivered and latched on the blue shelf.'
    :row.action==='wait'?`Waited. Exchange ${arrow[row.exchange.direction]} ${row.exchange.moved}.`
    :row.action==='reeve'?`Reeved ${state.ratio}:1 at height ${state.height}.`
    :row.action==='brake'?`Brake drew ${row.brake.drew} from the ${row.brake.from}. Drum heat ${state.drum}, casing ${state.casing}.`
    :`Carriage at ${state.height}. Peak rope load ${row.demand.tension}, drum peak ${row.peak}.`;
  persist(status);
}

function switchFitting(next) {
  active=next;
  message(active==='drum'?'Drum-cooled fitting restored from its own saved session.'
    :'Casing-cooled fitting restored from its own saved session.');
  render();
}

for(const button of fittingButtons) button.addEventListener('click',()=>switchFitting(button.dataset.fitting));
for(const button of ratioButtons) button.addEventListener('click',()=>issue({action:'reeve',ratio:Number(button.dataset.ratio)}));
for(const button of actionButtons) button.addEventListener('click',()=>issue({action:button.dataset.action}));
read('undo').addEventListener('click',()=>{
  const s=session(); s.refused=null;
  s.commands=s.commands.slice(0,-1);
  persist('Last accepted move removed; the rolled-back tick never entered history.');
});
read('reset').addEventListener('click',()=>{
  const s=session();
  s.commands=[]; s.refused=null;
  persist('Trial restarted at the loading bay with both heat stores at zero.');
});
read('drum-cap').addEventListener('change',event=>{
  const value=Math.max(1,Math.floor(Number(event.target.value)||trialYard.drumCap));
  const s=session(); s.refused=null;
  const previous=s.drumCap;
  s.drumCap=value;
  const outcome=persist(`Drum heat limit set to ${value}; the surviving commands were re-checked.`);
  if(!outcome.ok) {
    s.drumCap=previous;
    s.experience=trialReplay(s.commands,active,{...trialYard,drumCap:previous});
    message(`Limit ${value} would invalidate an accepted move (${outcome.message}); the limit stays at ${previous}.`,true);
    render();
  }
});
read('export').addEventListener('click',()=>{
  const s=session();
  const payload={
    version:1,scene:trialYard.id,fitting:active,drumCap:s.drumCap,
    exportedAt:new Date().toISOString(),
    commands:s.commands,
    finalState:s.experience.state,
    log:s.experience.entries.map(({command,state,row})=>({
      tick:state.turn,command,
      height:{from:row.start.height,to:state.height},
      rope:{from:row.start.wound,to:state.wound},
      heat:{drum:{start:row.start.drum,end:state.drum},casing:{start:row.start.casing,end:state.casing}},
      drumPeakAfterGain:row.peak,heatGain:row.gain,
      brakeDraw:row.brake,exchange:row.exchange,
      peakRopeLoad:row.demand?.tension??null,
    })),
  };
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=`capstan-trial-${active}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  message('The actual accepted actions and full calculations were exported as JSON.');
});

new ResizeObserver(draw).observe(canvas);
for(const fitting of ['drum','casing']) {
  try {
    const restored=openTrialSnapshot(localStorage.getItem(trialSlots[fitting]),fitting);
    sessions[fitting].commands=restored.commands;
    sessions[fitting].drumCap=restored.drumCap;
    sessions[fitting].experience={state:restored.state,entries:restored.entries};
  } catch(error) {
    sessions[fitting].commands=[];
    sessions[fitting].experience=trialReplay([],fitting);
    if(fitting===active) message(error.message,true);
  }
}
message('Drum-cooled trial ready. Both heat stores start at zero.');
render();

// Re-export the exchange rule so a browser console can sanity-check it too.
window.capstanTrial={equalize,trialYard};
