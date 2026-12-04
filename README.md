# Capstan Yard

A browser puzzle about a single load on a guided carriage. Wind in six or twelve ticks of rope, ease out six, and brake to cool the drum or latch into the delivery bay. Reeving determines how many rope ticks are needed to lift the carriage one tick. You can change it at a support cradle without shifting the load. The drum keeps its existing rope count.

The guide lip adds resistance whenever any nonzero portion of a move runs along it, including while easing down. The log displays the peak rope load and the span responsible for it. Each successful action spends a turn. The delivery bay requires the load to be exactly at the posted height before braking. Undo replays the surviving actions.

Run `python3 -m http.server 21393 --bind 127.0.0.1` and open `http://127.0.0.1:21393/`. The browser saves the actual command list locally. Run `node --test --test-reporter=tap` for the rules test suite (45 tests across the original rules and the backlash trial).

## Two rule books

The header tabs switch between two independent runs, each with its own local save:

- **Original carriage (原单车关卡)** — the original `blue-shelf-v1` puzzle, unchanged: no backlash, drum total 96, the old save key `capstan-yard/history` and v1 snapshot format.
- **Backlash trial (回差试车)** — the same carriage, guide lip, cradles and shelf, but the old transmission has a lost-motion gap. Two condition values are editable before applying:
  - **Backlash rope length · 回差绳长（格）** `B`, default 6 rope ticks.
  - **Drum total rope · 卷筒可用总量（格）** `C`, default 96.

The trial loads seated on the **haul-in side (收绳侧)** of the gap, with the gap position `gap = 0`; `gap` runs from 0 (haul load face) to `B` (pay-out load face).

### Backlash rules

- Turning from haul-in to pay-out first eats the gap toward the pay-out face. The gap rope is real drum rope: `wound` changes by the full command amount and counts against `C`, but the carriage does not move and no rope heat is produced.
- Reversing inside the gap only retraces the segment already walked (`min(command rope, current gap)`); the gap is never reset to the whole segment.
- Once a face is seated, the rest of the command is loaded rope and moves the carriage by `loadedRope / ratio`. A single beat can be partly slack and partly loaded; resistance is checked only over the height the carriage actually traverses, and heat accrues only on the actual loaded rope length.
- Rope total, guide rail, peak rope rating and heat are all checked on the whole planned beat before anything commits. A refused beat returns the identical state: drum rope, gap and carriage do not advance even one segment.
- Reeving still changes only at a support cradle; braking still cools by 7 and delivers only at height 36 on a cradle.

The metrics row shows carriage height, drum rope used over the configured total, drum heat, moves left, the gap position `gap / B`, and the remaining distance to the two load faces (`收 gap · 放 B-gap`). The gauge under the diagram tracks the same gap position. Every log row records the beat number, action, slack rope and gap transition, the actual carriage segment, guide contacts, peak load, heat delta and heat after; refused attempts are recorded as full-width rejection rows with the reason.

### Changing a condition, undo, refresh and export

Editing `B` or `C` and pressing **Apply condition** with an existing command list offers two choices:

- **Replay original commands · 重演原命令** — re-runs every saved beat under the new condition. If a beat is refused, the accepted prefix is kept as the live run (the last beat that actually passed) and the failing move plus its reason are retained in the log and save.
- **Try from start · 从起点试** — clears the command list and starts at the loading bay with the new condition.

**Undo** removes the last accepted command and reconstructs the run by replay. **Restart** clears the current run but keeps the active condition. **Export save · 导出** downloads a JSON snapshot (v2 for the backlash trial, including `config` and `commands`; v1 for the original level). **Import save · 导入重开** reopens such a file, validates its rule book and reconstructs the gap by replaying the commands — the gap is never inferred from the final height. Refresh restores the same condition and command list from `localStorage`.

### Worked acceptance script (B = 6, C = 96, ratio 1)

From the start: **Fast haul, Ease out, Fast haul, Ease out, Ease out** gives:

| Beat | Result |
| --- | --- |
| 1 Fast haul | `0→12` loaded; wound 12; heat 12; gap 0 |
| 2 Ease out | all 6 is slack (`gap 0→6`); carriage stays 12; wound 6; heat 12 |
| 3 Fast haul | 6 retrace slack (`gap 6→0`) + 6 loaded `12→18` through the guide lip; peak 8; heat +8 → 20; wound 18 |
| 4 Ease out | all 6 fresh slack (`gap 0→6`); carriage stays 18; wound 12; heat 20 |
| 5 Ease out | fully loaded `18→12` across the guide lip; peak 8; heat +8 → 28; wound 6; gap 6 |

With the same `B = 6` but `C = 16`, the first two beats pass (wound reaches 6) and beat 3 would take wound to 18, so it is rejected as one whole beat and the state stays at beat 2. Restoring `C = 96` lets the same beat continue the trace above.

With `B = 3`, reeving to **2:1** at the loading cradle (height 0 is a cradle), then **Fast haul, Ease out, Fast haul**: the ease eats 3 slack and pays 3 loaded rope, moving the carriage `6 → 4.5` (a half tick); the final fast haul retraces the 3 gap and moves `4.5 → 9`.

The encoded checks live in `test/backlash.test.mjs`.
