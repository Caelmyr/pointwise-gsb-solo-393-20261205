# Capstan Yard

A browser puzzle about a single load on a guided carriage. Wind in six or twelve ticks of rope, ease out six, and brake to cool the drum or latch into the delivery bay. Reeving determines how many rope ticks are needed to lift the carriage one tick. You can change it at a support cradle without shifting the load. The drum keeps its existing rope count.

The guide lip adds resistance whenever any nonzero portion of a move runs along it, including while easing down. The log displays the peak rope load and the span responsible for it. Each successful action spends a turn. The delivery bay requires the load to be exactly at the posted height before braking. Undo replays the surviving actions.

Run `python3 -m http.server 21393 --bind 127.0.0.1` and open `http://127.0.0.1:21393/`. The browser saves the actual command list locally. Run `node --test --test-reporter=tap` for the rules test suite.
