import {yard} from './game.mjs';
import {actionLabels,parseCommands,verifyRun} from './bench.mjs';
import {buildRecord,openRecord,recordStatus} from './record.mjs';

const read=id=>document.getElementById(id);
const ceiling=yard.ceiling;
const sampleBands=()=>[
  {id:'guide lip',low:14,high:16,drag:2},
  {id:'second guide',low:15,high:17,drag:1}
];
const sheets=[
  {key:'a',title:'Direct sheet',defaultText:'sprint x3 brake'},
  {key:'b',title:'Reeved sheet',defaultText:'reeve 2, sprint x6, brake'}
];
const savedRecords={a:null,b:null};
const fmt=n=>Number.isInteger(n)?String(n):String(Number(n.toFixed(2)));

function bandRow(band={id:'',low:'',high:'',drag:''}) {
  const tr=document.createElement('tr');
  tr.className='band-row';
  tr.innerHTML=
    `<td><input class="b-id" value="${band.id??''}" placeholder="segment name" aria-label="Segment name"></td>`+
    `<td><input class="b-low" type="number" step="1" value="${band.low}" aria-label="From height"></td>`+
    `<td><input class="b-high" type="number" step="1" value="${band.high}" aria-label="To height"></td>`+
    `<td><input class="b-drag" type="number" step="1" min="0" value="${band.drag}" aria-label="Extra drag"></td>`+
    `<td><button type="button" class="muted b-del" aria-label="Remove segment">Remove</button></td>`;
  return tr;
}

function renderBandRows(bands) {
  const body=read('band-rows'); body.replaceChildren();
  for(const band of bands) body.append(bandRow(band));
}

function readScene() {
  const tension=Number(read('tension-limit').value);
  const bands=[];
  const rows=[...read('band-rows').querySelectorAll('.band-row')];
  for(const tr of rows) {
    const id=tr.querySelector('.b-id').value.trim()||'unnamed guide';
    const low=Number(tr.querySelector('.b-low').value);
    const high=Number(tr.querySelector('.b-high').value);
    const drag=Number(tr.querySelector('.b-drag').value);
    if(![low,high,drag,tension].every(Number.isFinite))
      return {error:'Every height, drag and the rope limit must be a number.'};
    if(low<yard.base||high>yard.ceiling||low>=high)
      return {error:`Segment "${id}" needs ${yard.base} ≤ from < to ≤ ${ceiling}.`};
    if(drag<0) return {error:`Segment "${id}" cannot have negative drag.`};
    bands.push({id,low,high,drag});
  }
  if(tension<1) return {error:'The rope load limit must be at least 1.'};
  const ids=bands.map(b=>b.id);
  const warning=ids.length!==new Set(ids).size
    ?'Two guide segments share a name; their drag still adds per height, but the span table cannot tell them apart.'
    :null;
  return {scene:{...yard,id:'bench-scene',tension,bands},warning};
}

function renderRuler(card,beat,scene,failure) {
  const ruler=document.createElement('div');
  ruler.className='ruler';
  ruler.title=`Height scale ${yard.base} → ${ceiling}`;
  for(const span of beat.spans) {
    const seg=document.createElement('div');
    const spanTension=Math.ceil(span.load/beat.ratio);
    seg.className='seg'+(spanTension>scene.tension?' over':'');
    if(failure?.code==='tension'&&failure.firstSpan&&
       failure.firstSpan.low===span.low&&failure.firstSpan.high===span.high)
      seg.classList.add('first-fail');
    seg.style.left=`${span.low/ceiling*100}%`;
    seg.style.width=`${(span.high-span.low)/ceiling*100}%`;
    seg.textContent=`${fmt(span.low)}–${fmt(span.high)}`;
    ruler.append(seg);
  }
  const scale=document.createElement('p');
  scale.className='ruler-scale';
  scale.innerHTML=`<span>${yard.base}</span><span>height ticks</span><span>${ceiling}</span>`;
  card.append(ruler,scale);
}

function renderSpanTable(card,beat,scene,failure) {
  const table=document.createElement('table');
  table.className='span-table';
  table.innerHTML='<thead><tr><th>Continuous span</th><th>Resistance present</th><th>Carriage load</th><th>Rope tension</th></tr></thead>';
  const body=table.createTBody();
  const dragOf=Object.fromEntries(scene.bands.map(b=>[b.id,b.drag]));
  for(const span of beat.spans) {
    const tension=Math.ceil(span.load/beat.ratio);
    const tr=body.insertRow();
    const isFirst=failure?.code==='tension'&&failure.firstSpan&&
      failure.firstSpan.low===span.low&&failure.firstSpan.high===span.high;
    if(isFirst) tr.className='first-fail-row';
    const resistance=span.bands.length
      ?span.bands.map(name=>`${name} (+${dragOf[name]??0})`).join(', ')
      :'clean rail';
    for(const value of [`${fmt(span.low)} → ${fmt(span.high)}`,resistance,fmt(span.load),
      `${tension}${tension>scene.tension?' > '+scene.tension:''}`])
      tr.insertCell().textContent=value;
  }
  card.append(table);
}

function renderBeats(container,run,scene) {
  container.replaceChildren();
  run.beats.forEach((beat,i)=>{
    const card=document.createElement('div');
    card.className='beat'+(beat.accepted?'':' rejected');
    const head=document.createElement('div');
    head.className='beat-head';
    let label=actionLabels[beat.action]??beat.action;
    if(beat.action==='reeve') label=`Reeve ${beat.ratio}:1`;
    if(beat.action==='brake') label=beat.delivered?'Brake · latch delivery':'Brake · cool −'+yard.cooldown;
    const status=beat.accepted?'landed':'rejected — whole beat does not land';
    head.innerHTML=`<span class="beat-no">${i+1}</span><span class="beat-name">${label}</span>`+
      `<span class="beat-pos">${fmt(beat.from)} → ${fmt(beat.to)}</span>`+
      `<span class="beat-state">${status}</span>`;
    card.append(head);

    if(beat.action==='reeve') {
      const note=document.createElement('p');
      note.className='beat-note';
      note.textContent=`Reeved at height ${fmt(beat.from)}; rope, heat and height unchanged.`;
      card.append(note);
    } else if(beat.action==='brake') {
      const note=document.createElement('p');
      note.className='beat-note';
      note.textContent=beat.delivered
        ?`Latched on the shelf at height ${fmt(beat.heightAfter)}. Heat after cooling: ${beat.heatAfter}.`
        :`Held and cooled to heat ${beat.heatAfter}. Height unchanged at ${fmt(beat.heightAfter)}.`;
      card.append(note);
    } else if(beat.spans.length) {
      const failure=beat.violation;
      renderRuler(card,beat,scene,failure);
      renderSpanTable(card,beat,scene,failure);
      const figures=document.createElement('p');
      figures.className='beat-figures';
      figures.textContent=`Rope ${beat.rope>0?'+':''}${beat.rope} · peak tension ${beat.tension} / ${scene.tension} · heat gain +${beat.heatGain} → heat ${beat.heatAfter} · wound ${beat.woundAfter} / ${yard.capacity}`;
      card.append(figures);
    } else {
      const note=document.createElement('p');
      note.className='beat-note';
      note.textContent=beat.violation?.message??'No travel on this beat.';
      card.append(note);
    }

    if(!beat.accepted) {
      const stop=document.createElement('p');
      stop.className='beat-stop';
      let detail=beat.violation.message;
      if(beat.violation.firstSpan)
        detail+=` First span over the rating: ${fmt(beat.violation.firstSpan.low)}–${fmt(beat.violation.firstSpan.high)}.`;
      stop.textContent=detail;
      card.append(stop);
      const kept=document.createElement('p');
      kept.className='beat-kept';
      kept.textContent=`State entering this beat is kept: height ${fmt(beat.from)}, wound ${beat.woundAfter}, heat ${beat.heatAfter}. Later commands are not tried.`;
      card.append(kept);
    }
    container.append(card);
  });
}

function verdictFor(parseError,run) {
  if(parseError) return {text:'Cannot read commands: '+parseError,ok:false,warn:false};
  if(run.beats.length===0) return {text:'No commands yet.',ok:false,warn:true};
  if(run.failure?.index!==null&&run.failure?.index!==undefined) {
    const f=run.failure;
    let text=`Fails on beat ${f.index+1}: ${f.message}`;
    if(f.firstSpan) text+=` First over-limit span ${fmt(f.firstSpan.low)}–${fmt(f.firstSpan.high)}.`;
    return {text,ok:false,warn:false};
  }
  if(!run.passed)
    return {text:`All ${run.beats.length} moves are legal but the load is not on shelf ${yard.target} (stops at ${fmt(run.state.height)}).`,ok:false,warn:true};
  return {text:`Verified — latched on shelf ${yard.target}. Rope used ${run.state.wound}/${yard.capacity}, heat ${run.state.heat}/${yard.heat}, moves ${run.state.turn}/${yard.turns}.`,ok:true,warn:false};
}

function download(sheet,scene,commands) {
  const record=buildRecord({name:sheet.title,scene,commands});
  const blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  const stamp=record.savedAt.slice(0,10);
  link.href=url; link.download=`capstan-verified-${sheet.key}-${stamp}.json`;
  document.body.append(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
  savedRecords[sheet.key]=record;
  showRecordStatus(sheet,scene,commands);
}

function showRecordStatus(sheet,scene,commands) {
  const line=read(`record-${sheet.key}`);
  const record=savedRecords[sheet.key];
  line.classList.remove('stale','fresh','damaged');
  if(!record) {line.textContent='';return;}
  if(!record.intact) {
    line.classList.add('damaged');
    line.textContent='Opened record fails its own fingerprint — the file was edited. It cannot be used as a verification.';
    return;
  }
  const status=recordStatus(record,scene,commands);
  line.classList.add(status.current?'fresh':'stale');
  const date=new Date(record.data.savedAt).toLocaleString();
  line.textContent=status.current
    ?`Saved record “${record.data.name}” (${date}) matches the current setup and still verifies.`
    :`Saved record “${record.data.name}” (${date}) is stale: ${status.reason}`;
}

function recompute(sceneMaybe) {
  const loaded=sceneMaybe??readScene();
  const railError=read('rail-error');
  if(loaded.error) {
    railError.textContent=loaded.error;
    railError.classList.remove('warn');
    for(const sheet of sheets) {
      read(`verdict-${sheet.key}`).textContent='Waiting for a valid rail setup.';
      read(`verdict-${sheet.key}`).className='verdict warn';
      read(`beats-${sheet.key}`).replaceChildren();
      read(`save-${sheet.key}`).disabled=true;
    }
    return;
  }
  railError.textContent=loaded.warning??'';
  railError.classList.toggle('warn',Boolean(loaded.warning));
  const scene=loaded.scene??loaded;
  for(const sheet of sheets) {
    const area=read(`commands-${sheet.key}`);
    const parseLine=read(`parse-${sheet.key}`);
    const verdict=read(`verdict-${sheet.key}`);
    let commands=[],parseError=null;
    try {commands=parseCommands(area.value);}
    catch(error) {parseError=error.message;}
    parseLine.textContent=parseError??`${commands.length} command${commands.length===1?'':'s'} read from the same loading-bay state.`;
    const run=parseError?{beats:[],failure:{index:null},passed:false}:verifyRun(commands,scene);
    const v=verdictFor(parseError,run);
    verdict.textContent=v.text;
    verdict.className='verdict'+(v.ok?' ok':v.warn?' warn':' fail');
    if(!parseError) renderBeats(read(`beats-${sheet.key}`),run,scene);
    else read(`beats-${sheet.key}`).replaceChildren();
    read(`save-${sheet.key}`).disabled=!(v.ok);
    sheet.commands=commands; sheet.run=run;
    showRecordStatus(sheet,scene,commands);
  }
}

async function openFile(sheet,file) {
  let text;
  try {text=await file.text();}
  catch {
    const line=read(`record-${sheet.key}`);
    line.className='record-line stale';
    line.textContent='That file could not be read.';
    return;
  }
  let record;
  try {record=openRecord(text);}
  catch(error) {
    const line=read(`record-${sheet.key}`);
    line.className='record-line stale';
    line.textContent=error.message;
    return;
  }
  renderBandRows(record.scene.bands);
  read('tension-limit').value=record.scene.tension;
  read(`commands-${sheet.key}`).value=record.commands
    .map(cmd=>cmd.action==='reeve'?`reeve ${cmd.ratio}`:cmd.action).join(' ');
  savedRecords[sheet.key]=record;
  recompute();
}

function init() {
  renderBandRows(sampleBands());
  read('tension-limit').value=8;
  for(const sheet of sheets) read(`commands-${sheet.key}`).value=sheet.defaultText;

  read('band-rows').addEventListener('click',event=>{
    if(event.target.classList.contains('b-del')) {
      event.target.closest('.band-row').remove();
      recompute();
    }
  });
  read('band-rows').addEventListener('input',()=>recompute());
  read('tension-limit').addEventListener('input',()=>recompute());
  read('add-band').addEventListener('click',()=>{
    read('band-rows').append(bandRow({id:'extra guide',low:10,high:12,drag:1}));
    recompute();
  });
  read('bench-sample').addEventListener('click',()=>{
    renderBandRows(sampleBands()); read('tension-limit').value=8; recompute();
  });
  read('bench-swap').addEventListener('click',()=>{
    const a=read('commands-a'),b=read('commands-b');
    [a.value,b.value]=[b.value,a.value];
    recompute();
  });
  for(const sheet of sheets) {
    read(`commands-${sheet.key}`).addEventListener('input',()=>recompute());
    read(`save-${sheet.key}`).addEventListener('click',()=>{
      const scene=readScene();
      if(scene.error||!sheet.run?.passed) return;
      download(sheet,scene.scene,sheet.commands);
    });
    read(`open-${sheet.key}`).addEventListener('click',()=>read(`file-${sheet.key}`).click());
    read(`file-${sheet.key}`).addEventListener('change',event=>{
      const file=event.target.files?.[0];
      if(file) openFile(sheet,file);
      event.target.value='';
    });
  }
  recompute();
}

init();
