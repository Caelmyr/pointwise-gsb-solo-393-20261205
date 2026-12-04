import {inspect} from './inspect.mjs';
import {initial} from './game.mjs';

const actionWords={
  haul:'haul',sprint:'sprint',ease:'ease',brake:'brake',
  'fast haul':'sprint',fast:'sprint','fast-haul':'sprint',
  'quick haul':'sprint','wind in':'haul','pay out':'ease',
  reeve:'reeve',rethread:'reeve',ratio:'reeve',
  '收':'haul','快收':'sprint','快速收':'sprint','放卷':'ease','放':'ease',
  '刹车':'brake','制动':'brake','换倍率':'reeve'
};
const digits={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
const wordNumbers={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,...digits};
const markers=['x','times','次'];
const ignoreWords=new Set(['then','and','再','然后','后','接着']);
// Split joined CJK phrases into spaced tokens before word matching.
const cjkPhrases=[
  ['快速收','sprint'],['换倍率','reeve'],['刹车','brake'],['制动','brake'],
  ['快收','sprint'],['放卷','ease'],['收','haul'],['放','ease'],
  ['三次','3 x'],['六次','6 x'],['两次','2 x'],['四次','4 x'],['五次','5 x'],
  ['一次','1 x'],['七次','7 x'],['八次','8 x'],['九次','9 x'],['十次','10 x'],['次',' x ']
];

function numberFrom(token) {
  if(/^\d+$/.test(token)) return Number(token);
  if(token in wordNumbers) return wordNumbers[token];
  return null;
}

// A leading repeat counts for numeric tokens, CJK numerals or spelled-out
// English numerals, but never for English action words near an "x".
function leadingNumber(token) {
  if(/^\d+$/.test(token)) return Number(token);
  if(token in wordNumbers) return wordNumbers[token];
  return null;
}

// Accepts the existing command words, one per move ("sprint sprint brake"),
// repeat counts ("sprint x3", "3x sprint"), ratio forms ("reeve 2", "2:1")
// and the Chinese action names shown at the yard ("三次 快速收 再 刹车").
export function parseCommands(text) {
  let source=String(text??'').toLowerCase().replace(/×/g,' x ');
  for(const [phrase,replacement] of cjkPhrases) source=source.split(phrase).join(` ${replacement} `);
  const tokens=source
    .replace(/(\d)\s*:\s*1/g,' reeve $1 ')
    .match(/[一-鿿]+|[a-z]+|\d+/g)??[];
  const commands=[];
  for(let i=0;i<tokens.length;i++) {
    let token=tokens[i], repeat=1;
    const lead=leadingNumber(token);
    if(lead!==null && markers.includes(tokens[i+1])) {
      repeat=lead; i+=2; token=tokens[i];
    }
    const action=actionWords[token];
    if(!action) {
      if(ignoreWords.has(token)) continue;
      throw new Error(token===undefined?'A repeat count must be followed by a command.':`"${token}" is not a known command.`);
    }
    let ratio=null;
    if(action==='reeve') {
      ratio=numberFrom(tokens[i+1]);
      if(ratio===null) throw new Error(`"${token}" needs a ratio, for example "reeve 2".`);
      i+=1;
    }
    if(markers.includes(tokens[i+1])) {
      const n=numberFrom(tokens[i+2]);
      if(n===null) throw new Error(`"${token} ${tokens[i+1]}" needs a repeat count.`);
      repeat=n; i+=2;
    } else if(numberFrom(tokens[i+1])!==null && markers.includes(tokens[i+2])) {
      repeat=numberFrom(tokens[i+1]); i+=2;
    }
    if(repeat<1) throw new Error('A repeat count must be at least one.');
    for(let k=0;k<repeat;k++)
      commands.push(ratio===null?{action}:{action:'reeve',ratio});
  }
  return commands;
}

export function canonicalText(commands) {
  return commands.map(cmd=>cmd.action==='reeve'?`reeve ${cmd.ratio}`:cmd.action).join(' ');
}

// One entry per command, including a fully described rejected command:
// the whole beat stays on the entering state and carries the projected
// spans, peak tension and heat gain it would have produced.
export function describeBeat(beat) {
  const {view,entering}=beat;
  return {
    action:view.action,
    accepted:view.accepted,
    from:view.from,
    to:view.move?view.move.to:view.to,
    heightAfter:view.accepted?view.next.height:entering.height,
    woundAfter:view.accepted?view.next.wound:entering.wound,
    heatAfter:view.accepted?view.next.heat:entering.heat,
    ratio:view.ratio,
    rope:view.rope??0,
    spans:view.swept?view.swept.spans.map(span=>({
      low:span.low,high:span.high,load:span.load,bands:span.bands.slice()
    })):[],
    tension:view.demand?.tension??null,
    heatGain:view.demand?.gain??0,
    delivered:Boolean(view.row?.delivered),
    violation:view.violation?{...view.violation,
      firstSpan:view.violation.firstSpan?{...view.violation.firstSpan}:null}:null
  };
}

export function verifyRun(commands,scene,start=initial()) {
  let state={...start};
  const beats=[];
  for(const command of commands) {
    const entering={...state};
    const view=inspect(state,command,scene);
    beats.push(describeBeat({view,entering}));
    if(!view.accepted) {
      return {
        passed:false, delivered:false, finished:false,
        state:entering, beats,
        failure:{index:beats.length-1,code:view.violation.code,message:view.violation.message,
          firstSpan:view.violation.firstSpan?{...view.violation.firstSpan}:null}
      };
    }
    state=view.next;
  }
  const delivered=Boolean(state.delivered);
  return {
    passed:delivered, delivered, finished:true, state, beats,
    failure:delivered?null:{index:null,code:'undelivered',
      message:'Every move is legal but the load is not latched on the target shelf.'}
  };
}

export const actionLabels={
  haul:'Haul +6',sprint:'Fast haul +12',ease:'Ease out −6',brake:'Brake',reeve:'Reeve'
};
