import {initial, step, yard} from './game.mjs';

export const saveKey = 'capstan-yard/layered-history';

export function replay(commands, scene = yard) {
  if (!Array.isArray(commands) || commands.length > scene.turns) {
    throw new Error('The saved command list is invalid.');
  }
  let state = initial();
  const entries = [];
  for (const [i, cmd] of commands.entries()) {
    const result = step(state, cmd, scene);
    if (!result.accepted) throw new Error(`Move ${i + 1}: ${result.message}`);
    state = result.state;
    entries.push({command: cmd, state, row: result.row});
  }
  return {state, entries};
}

export function snapshot(commands, scene = yard) {
  replay(commands, scene);
  return JSON.stringify({version: 1, scene: scene.id, commands});
}

export function openSnapshot(text, scene = yard) {
  if (text === null) return {commands: [], ...replay([], scene)};
  const data = JSON.parse(text);
  if (data?.version !== 1 || data.scene !== scene.id) {
    throw new Error('This log uses a different yard rule book.');
  }
  return {commands: data.commands, ...replay(data.commands, scene)};
}
