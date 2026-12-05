import {inCradle} from '../brake.mjs';
import {layerAt} from './layers.mjs';
import {step, yard, layerLabel, commands} from './game.mjs';
import {openSnapshot, replay, saveKey, snapshot} from './replay.mjs';

const read = id => document.getElementById(id);
const ratioButtons = [...document.querySelectorAll('[data-ratio]')];
const actionButtons = [...document.querySelectorAll('[data-action]')];
const canvas = read('diagram');
let commandsRun = [];
let experience = replay(commandsRun);
// A rejected beat is never stored; keep only its estimate for display.
let lastRejection = null;

const layerColors = ['#8a6f4d', '#b08a55', '#d8b271'];

function message(text, error = false) {
  read('status').textContent = text;
  read('status').dataset.error = String(error);
}

function draw() {
  const width = canvas.clientWidth, height = canvas.clientHeight, scale = window.devicePixelRatio || 1;
  if (!width || !height) return;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext('2d');
  c.scale(scale, scale);
  const {height: level, ratio, wound, delivered} = experience.state;
  const rail = 92;
  const bottom = height - 34, top = 58;
  const y = value => bottom - (bottom - top) * value / yard.ceiling;

  c.fillStyle = '#17221f';
  c.fillRect(0, 0, width, height);
  const line = (points, color, thick = 1) => {
    c.strokeStyle = color; c.lineWidth = thick; c.beginPath();
    points.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b));
    c.stroke();
  };
  c.font = '11px system-ui';
  c.textBaseline = 'middle';

  // Guide rail and height marks.
  for (let value = 0; value <= yard.ceiling; value += 2) {
    const h = y(value);
    line([[rail, h], [width - 24, h]], '#293932');
    line([[rail - 10, h], [rail, h]], '#778880');
    c.fillStyle = '#bac6bc'; c.textAlign = 'right';
    c.fillText(String(value), rail - 15, h);
  }
  line([[rail, y(0)], [rail, y(yard.ceiling)]], '#71827a', 2);
  for (const support of yard.cradles) {
    if (support === yard.target) continue;
    line([[rail - 6, y(support)], [rail + 14, y(support)]], '#b2a783', 3);
  }
  line([[rail - 18, y(yard.target)], [width - 20, y(yard.target)]], '#79bcdd', 3);
  c.fillStyle = '#a4d9f4'; c.textAlign = 'right';
  c.fillText('Delivery shelf', width - 22, y(yard.target) - 12);
  for (const band of yard.bands) {
    c.fillStyle = '#ca9161';
    c.fillRect(rail + 3, y(band.high), 8, y(band.low) - y(band.high));
    c.textAlign = 'left';
    c.fillText(band.id, rail + 16, y((band.high + band.low) / 2));
  }

  // Layered drum on the left: concentric bands, wider for outer layers.
  const drumX = 48, drumY = top + 26;
  const outerR = 34;
  const depth = outerR / yard.layers.length;
  for (let i = yard.layers.length - 1; i >= 0; i -= 1) {
    c.beginPath();
    c.arc(drumX, drumY, outerR - (yard.layers.length - 1 - i) * depth, 0, 2 * Math.PI);
    c.fillStyle = layerColors[i];
    c.fill();
    c.strokeStyle = '#2c2419'; c.lineWidth = 1.4; c.stroke();
  }
  c.beginPath(); c.arc(drumX, drumY, 3.4, 0, 2 * Math.PI);
  c.fillStyle = '#1d1a14'; c.fill();
  // Notch ticks around the currently active layer.
  const found = layerAt(yard.layers, wound);
  const activeR = outerR - (yard.layers.length - 1 - found.index) * depth - depth / 2;
  for (let n = 0; n < found.layer.notches; n += 1) {
    const a = -Math.PI / 2 + n * 2 * Math.PI / found.layer.notches;
    const lit = n < found.notch;
    line([[drumX + Math.cos(a) * (activeR - 5), drumY + Math.sin(a) * (activeR - 5)],
      [drumX + Math.cos(a) * (activeR + 5), drumY + Math.sin(a) * (activeR + 5)]],
      lit ? '#f4e2b8' : '#4a3c27', 2);
  }
  c.fillStyle = '#e7d8b4'; c.textAlign = 'center';
  c.fillText(`${found.layer.name} (${found.layer.ropePerNotch} rope/notch)`, drumX, drumY + outerR + 16);

  // Rope run and reeved carriage.
  const x = width * 0.62;
  const returnY = top - 24;
  line([[drumX + outerR, drumY], [x + 16, returnY]], '#e8b371', 2);
  for (let side = 0; side < ratio; side += 1) {
    const stem = x + 16 - side * 10;
    line([[stem, returnY], [stem, y(level) - 14]], '#e8b371', 1.6);
  }
  c.beginPath(); c.arc(x + 4, returnY + 1, 9, 0, 2 * Math.PI);
  c.fillStyle = '#43544a'; c.fill();
  c.strokeStyle = '#b3ac91'; c.lineWidth = 2; c.stroke();
  if (ratio > 1) {
    c.beginPath(); c.arc(x + 6, y(level) - 15, 8, 0, 2 * Math.PI);
    c.fillStyle = '#43544a'; c.fill(); c.stroke();
  }
  const deckY = y(level);
  c.fillStyle = delivered ? '#72a594' : '#d0a064';
  c.fillRect(x - 30, deckY - 12, 62, 24);
  c.strokeStyle = '#d9c39a'; c.lineWidth = 1;
  c.strokeRect(x - 30, deckY - 12, 62, 24);
  c.fillStyle = '#252421'; c.textAlign = 'center';
  c.fillText('CRATE', x + 1, deckY);
}

const commandText = {
  wind1: 'Wind 1 notch', wind2: 'Wind 2 notches',
  unwind1: 'Ease 1 notch', unwind2: 'Ease 2 notches',
  brake: 'Brake / cool', reeve: null,
};

function notchWalk(row) {
  if (row.action === 'reeve') return `Reeved ${row.ratio}:1`;
  if (row.action === 'brake') return row.delivered ? 'Latched delivery' : 'Cooled drum';
  const marks = row.preview.map(p => {
    const sign = p.rope > 0 ? '+' : '';
    return `${p.layer.name[0].toUpperCase()}${p.notch} ${sign}${p.rope} (${p.status})`;
  });
  return marks.join(' → ');
}

function show() {
  const {state, entries} = experience;
  read('height').textContent = `${state.height} / ${yard.target}`;
  read('wound').textContent = `${state.wound} / ${yard.capacity}`;
  read('layer').textContent = layerLabel(state);
  read('heat').textContent = `${state.heat} / ${yard.heat}`;
  read('turns').textContent = yard.turns - state.turn;
  const cradle = inCradle(state.height, yard.cradles);
  const ended = state.delivered || state.turn >= yard.turns;
  read('reeve-hint').textContent = cradle
    ? 'The carriage is at a support cradle; reeving leaves drum rope and height alone.'
    : 'Reeving can only change at a support cradle.';
  for (const button of ratioButtons) {
    const active = state.ratio === Number(button.dataset.ratio);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = ended || !cradle || active;
  }
  for (const button of actionButtons) button.disabled = ended;
  read('undo').disabled = commandsRun.length === 0;

  const body = read('history');
  body.replaceChildren();
  for (const {row, state: after} of [...entries].reverse()) {
    const tr = body.insertRow();
    const label = row.action === 'reeve' ? `Reeve ${row.ratio}:1` : commandText[row.action];
    const position = row.move ? `${row.move.from} → ${row.move.to}` : after.height;
    const cells = [
      after.turn,
      label,
      notchWalk(row),
      position,
      row.demand?.tension ?? '—',
      row.torque ?? '—',
      after.heat,
    ];
    for (const value of cells) tr.insertCell().textContent = value;
  }
  if (lastRejection) {
    const {cmd, result} = lastRejection;
    const tr = body.insertRow();
    tr.classList.add('rejected');
    const walk = result.preview
      ? result.preview.map(p => {
        const sign = p.rope > 0 ? '+' : '';
        return `${p.layer.name[0].toUpperCase()}${p.notch} ${sign}${p.rope} (${p.status})`;
      }).join(' → ')
      : '—';
    const label = cmd.action === 'reeve' ? `Reeve ${cmd.ratio}:1` : commandText[cmd.action];
    const peakLoad = result.preview?.at(-1)?.demand?.tension ?? '—';
    const peakTorque = result.blocker ? Math.max(...result.preview.map(p => p.torque ?? 0)) : '—';
    const cells = [
      'blocked',
      label,
      `${walk} — sub-notch ${result.blocker?.sub ?? '?'} stopped on ${result.blocker?.reason ?? 'rules'}`,
      experience.state.height,
      peakLoad,
      peakTorque,
      experience.state.heat,
    ];
    for (const value of cells) tr.insertCell().textContent = value;
  }
  draw();
}

function store(next, status) {
  const run = replay(next);
  commandsRun = next;
  experience = run;
  lastRejection = null;
  try {
    localStorage.setItem(saveKey, snapshot(next));
  } catch {
    message(`${status} This browser could not save local progress.`, true);
    show();
    return;
  }
  message(status);
  show();
}

function issue(cmd) {
  const result = step(experience.state, cmd);
  if (!result.accepted) {
    lastRejection = {cmd, result};
    const who = result.blocker
      ? ` Sub-notch ${result.blocker.sub} trips the ${result.blocker.reason} limit — those figures are estimates only; nothing actually entered.`
      : '';
    message(result.message + who, true);
    show();
    return;
  }
  lastRejection = null;
  const {state, row} = result;
  const status = state.delivered
    ? 'Delivered and latched on the shelf.'
    : row.action === 'reeve'
      ? `Reeved ${state.ratio}:1 at height ${state.height}; drum rope and height unchanged.`
      : row.action === 'brake'
        ? `Brake held. Drum heat ${state.heat}.`
        : `Committed ${commands[cmd.action].notches} handle notch(es) on layer walk: ${notchWalk(row)}. Carriage at ${state.height}, peak torque ${row.torque}.`;
  store([...commandsRun, cmd], status);
}

for (const button of ratioButtons) {
  button.addEventListener('click', () => issue({action: 'reeve', ratio: Number(button.dataset.ratio)}));
}
for (const button of actionButtons) {
  button.addEventListener('click', () => issue({action: button.dataset.action}));
}
read('reset').addEventListener('click', () => store([], 'Ready at the loading bay.'));
read('undo').addEventListener('click', () => store(commandsRun.slice(0, -1), 'Last beat removed.'));
new ResizeObserver(draw).observe(canvas);
try {
  experience = openSnapshot(localStorage.getItem(saveKey));
  commandsRun = experience.commands;
  message(experience.state.delivered ? 'Delivered and latched.' : 'Ready to wind the layered drum.');
} catch (error) {
  message(error.message, true);
}
show();
