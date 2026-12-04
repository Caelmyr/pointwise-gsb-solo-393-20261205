// Prints the actual trial figures for the fittings and command routes named in
// the trial brief. Run with: node tools/trial-report.mjs
import {trialInitial,trialStep,trialYard} from '../src/trial.mjs';

const haul=()=>({action:'sprint'});
const brake=()=>({action:'brake'});
const wait=()=>({action:'wait'});
const reeve=n=>({action:'reeve',ratio:n});

const labels={sprint:'fast haul',haul:'haul',ease:'ease out',brake:'brake',wait:'wait',reeve:'reeve'};
const cmdLabel=cmd=>cmd.action==='reeve'?`${labels[cmd.action]} ${cmd.ratio}:1`:labels[cmd.action];
const fmtHeat=s=>`drum ${s.drum} / casing ${s.casing}`;
const arrow={none:'—','drum-to-casing':'drum → casing','casing-to-drum':'casing → drum'};

function run(name,cooling,commands) {
  const lines=[];
  let state=trialInitial();
  let attempt=0;
  lines.push(`## ${name} (${cooling}-cooled fitting, drum cap ${trialYard.drumCap})`);
  for(const cmd of commands) {
    attempt+=1;
    const result=trialStep(state,cmd,trialYard,cooling);
    const row=result.row??result.view;
    const start=row.start;
    if(!result.accepted) {
      lines.push(
        `attempt ${attempt}: ${cmdLabel(cmd)} -> REFUSED (${result.message})`,
        `  kept turn ${state.turn}: height ${state.height}, rope ${state.wound}, ${fmtHeat(state)}`,
        `  refused drum peak would be ${row.peak} (gain ${row.gain}) against cap ${row.limit}`,
      );
      continue;
    }
    const r=result.row;
    lines.push(
      `tick ${result.state.turn}: ${cmdLabel(cmd)} -> accepted; height ${state.height}→${result.state.height}, rope ${state.wound}→${result.state.wound}`,
      `  heat start ${fmtHeat(start)} | drum peak after gain ${r.peak} (gain ${r.gain}) | brake drew ${r.brake.drew} from ${r.brake.from}`,
      `  exchange ${arrow[r.exchange.direction]} ${r.exchange.moved} | heat end ${fmtHeat(result.state)}${r.delivered?' | LATCHED ON SHELF':''}`,
    );
    state=result.state;
  }
  lines.push(
    `SUMMARY: delivered=${state.delivered}, ticks used=${state.turn}, rope wound=${state.wound}, ${fmtHeat(state)}`,
  );
  return lines.join('\n');
}

const alternating=[haul(),brake(),haul(),brake(),haul(),brake()];
const casingRoute=[reeve(2),haul(),haul(),brake(),
  haul(),brake(),haul(),brake(),haul(),brake(),haul(),brake()];
const drumSolo=[haul(),brake(),brake(),wait()];

console.log([
  run('Alternating fast-haul / brake x3','drum',alternating),
  run('Alternating fast-haul / brake x3','casing',alternating),
  run('Casing fitting full delivery route','casing',casingRoute),
  run('Drum fitting fast-haul, brake, brake, wait','drum',drumSolo),
].join('\n\n'));
