# Capstan Yard

A browser puzzle about a single load on a guided carriage. Wind in six or twelve ticks of rope, ease out six, and brake to cool the drum or latch into the delivery bay. Reeving determines how many rope ticks are needed to lift the carriage one tick. You can change it at a support cradle without shifting the load. The drum keeps its existing rope count.

The guide lip adds resistance whenever any nonzero portion of a move runs along it, including while easing down. The log displays the peak rope load and the span responsible for it. Each successful action spends a turn. The delivery bay requires the load to be exactly at the posted height before braking. Undo replays the surviving actions.

## Brake cooling trial stand

`trial.html` is a separate trial level; the original blue-shelf run and its rules are untouched. The same guide rail, rope capacity, support cradles, reeving ratios, tension rating and 14-move limit apply. Both heat stores start at zero, and the drum heat limit starts at 20 (editable on the stand).

- Winding heat is still derived from the actual peak rope tension and rope travel, and is booked to the **drum**; the casing is tracked separately.
- Each tick first checks the drum peak **including this tick's gain**, before any cooling. A peak above the limit rolls back the whole tick: no carriage, rope, turn or heat change, and the refused tick is never written into history. Its actual rejected figures stay on screen.
- Only after that check does the end-of-tick exchange run: one quarter of the current drum-minus-casing difference, rounded to the nearest whole unit, moves from the hotter store to the colder one. A cooled value can never retroactively clear the drum peak.
- On a brake tick (which has no winding gain) the brake draws at most 7 units from the fitting's chosen store (drum-cooled or casing-cooled) and never below zero; this draw happens before the end-of-tick exchange. A brake at the target support still latches the crate onto the shelf.
- **Wait** spends a tick without touching the rope, running the exchange only — if the casing is hotter the drum can gain heat with no drive at all. Reeving also spends a tick and runs the same exchange.
- The two fittings have separate, independently saved and recoverable sessions; operating one cannot alter the other. Undo, restart and JSON export cover the actual accepted actions and the full per-tick calculation; rolled-back ticks are excluded.
- `node tools/trial-report.mjs` prints the figures for the alternating fast-haul/brake trials, the casing-fitting delivery route and the drum-fitting wait route.

Run `python3 -m http.server 21393 --bind 127.0.0.1` and open `http://127.0.0.1:21393/`. The browser saves the actual command list locally. Run `node --test --test-reporter=tap` for the rules test suite.
