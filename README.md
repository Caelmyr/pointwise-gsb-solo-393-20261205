# Capstan Yard

A browser puzzle about a single load on a guided carriage. Wind in six or twelve ticks of rope, ease out six, and brake to cool the drum or latch into the delivery bay. Reeving determines how many rope ticks are needed to lift the carriage one tick. You can change it at a support cradle without shifting the load. The drum keeps its existing rope count.

The guide lip adds resistance whenever any nonzero portion of a move runs along it, including while easing down. The log displays the peak rope load and the span responsible for it. Each successful action spends a turn. The delivery bay requires the load to be exactly at the posted height before braking. Undo replays the surviving actions.

## Replay verification bench

Below the move log, the verification bench replays two command sheets from the same loading-bay state against an editable rail setup, while keeping the yard's fixed reeving, rope capacity, heat capacity, cooldown and move limit. Add or remove guide segments with a from/to height and an extra drag; overlapping segments add their drag at every height where both are present. Touching a segment only at an endpoint adds nothing, and easing-down moves are checked in the order the carriage actually travels.

The command boxes accept the plain action words (`haul`, `sprint`, `ease`, `brake`, `reeve 2`), repeat counts (`sprint x3`, `3x sprint`, `sprint×3`), ratio shorthand (`2:1`) and the Chinese action names (`三次快速收 再 刹车`, `换倍率 2`). Each beat is drawn on the height ruler as the continuous spans it crosses, with the resistance present, real rope tension, rope paid in or out and heat gain. A beat that crosses the rope load limit or the heat limit does not land at all: the entering height, wound count and heat stay queryable and no later command is tried. The verdict names the first span over the rating. Nothing about the two sample sheets is hard-coded — moving a segment, changing the limit or swapping the command sheets simply recomputes.

A sheet that latches the load on shelf 36 can be saved as a verified run. The downloaded JSON record embeds the full rule parameters, the commands and every beat (spans, simultaneous resistance, tension, rope, heat), plus a fingerprint of those inputs. Reopening a record rechecks it from its own parameters; once the bench's commands, guide segments or rope limit differ from the record, it is shown as stale and cannot serve as a current verification. An edited (fingerprint-breaking) file is rejected outright.

Run `python3 -m http.server 21393 --bind 127.0.0.1` and open `http://127.0.0.1:21393/`. The browser saves the actual command list locally. Run `node --test --test-reporter=tap` for the rules test suite.
