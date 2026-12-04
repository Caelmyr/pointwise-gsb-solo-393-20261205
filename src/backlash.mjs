import {yard} from './game.mjs';
import {replay,replayUntil} from './replay.mjs';

// The backlash trial is the same carriage, guide lip and delivery shelf as the
// original yard, but the old transmission has a configurable lost-motion gap
// (回差绳长, in drum rope ticks) and a configurable drum rope total.
export const BENCH_ID='backlash-bench-v1';
export const BENCH_KEY='capstan-yard/bench';
export const PREFS_KEY='capstan-yard/prefs';
export const DEFAULT_CONFIG=Object.freeze({backlash:6,capacity:96});
export const CONFIG_LIMITS=Object.freeze({backlashMin:0,backlashMax:120,capacityMin:1,capacityMax:999});

export function normalizeConfig(input={}) {
  const backlash=Number(input?.backlash ?? DEFAULT_CONFIG.backlash);
  const capacity=Number(input?.capacity ?? DEFAULT_CONFIG.capacity);
  if(!Number.isInteger(backlash)||backlash<CONFIG_LIMITS.backlashMin||backlash>CONFIG_LIMITS.backlashMax) {
    throw new Error(`Backlash rope length must be a whole number from ${CONFIG_LIMITS.backlashMin} to ${CONFIG_LIMITS.backlashMax} ticks.`);
  }
  if(!Number.isInteger(capacity)||capacity<CONFIG_LIMITS.capacityMin||capacity>CONFIG_LIMITS.capacityMax) {
    throw new Error(`Drum total rope must be a whole number from ${CONFIG_LIMITS.capacityMin} to ${CONFIG_LIMITS.capacityMax} ticks.`);
  }
  return {backlash,capacity};
}

export function configsEqual(a,b) {
  return !!a&&!!b&&a.backlash===b.backlash&&a.capacity===b.capacity;
}

export function benchScene(config=DEFAULT_CONFIG) {
  const {backlash,capacity}=normalizeConfig(config);
  return {...yard,id:BENCH_ID,backlash,capacity};
}

// Save format v2 carries the actual condition AND the command list. The gap
// position is reconstructed by replaying the commands; it is never inferred
// from the final carriage height.
export function benchSnapshot(commands,config,meta={}) {
  const cfg=normalizeConfig(config);
  replay(commands,benchScene(cfg));
  return JSON.stringify({version:2,scene:BENCH_ID,config:cfg,commands,...meta});
}

export function openBenchSnapshot(text) {
  if(text===null||text===undefined) {
    const config={...DEFAULT_CONFIG};
    return {config,commands:[],...replay([],benchScene(config)),lastRejection:null};
  }
  const data=JSON.parse(text);
  if(data?.version!==2||data?.scene!==BENCH_ID) throw new Error('This log uses a different yard rule book.');
  const config=normalizeConfig(data.config);
  const run=replay(data.commands,benchScene(config));
  return {config,commands:data.commands,...run,lastRejection:data.lastRejection??null};
}

// Changing the condition and choosing "replay the original commands".
// Re-runs every saved beat under the new condition. If a beat is refused, the
// accepted prefix is kept (the last beat that actually passed) together with
// the refusal reason for the failing beat.
export function replayWithConfig(commands,nextConfig) {
  const config=normalizeConfig(nextConfig);
  const run=replayUntil(commands,benchScene(config));
  if(!run.failure) {
    return {config,commands:[...commands],state:run.state,entries:run.entries,failure:null,lastRejection:null};
  }
  const prefix=commands.slice(0,run.failure.index);
  const lastRejection={
    move:run.failure.move,
    action:run.failure.command?.action ?? null,
    message:run.failure.message,
  };
  return {config,commands:prefix,state:run.state,entries:run.entries,failure:run.failure,lastRejection};
}

// "Try from the start" under a new condition.
export function freshWithConfig(nextConfig) {
  const config=normalizeConfig(nextConfig);
  return {config,commands:[],...replay([],benchScene(config)),lastRejection:null};
}
