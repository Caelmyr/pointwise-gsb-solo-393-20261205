# Capstan Yard

A browser puzzle about a single load on a guided carriage. Wind in six or twelve ticks of rope, ease out six, and brake to cool the drum or latch into the delivery bay. Reeving determines how many rope ticks are needed to lift the carriage one tick. You can change it at a support cradle without shifting the load. The drum keeps its existing rope count.

The guide lip adds resistance whenever any nonzero portion of a move runs along it, including while easing down. The log displays the peak rope load and the span responsible for it. Each successful action spends a turn. The delivery bay requires the load to be exactly at the posted height before braking. Undo replays the surviving actions.

## Layered drum trial (`capstan.html`)

A second drum in its own scene; the fixed-rope carriage above is untouched. Commands are handle notches instead of fixed rope counts: wind one notch, wind two, ease one, ease two. A notch always turns the handle by the same angle, but the layer table decides how much real rope it drags — inner layer 3 notches × 2 rope ticks, middle 2 × 4, outer 4 × 6. A two-notch beat can cross two different radii: each sub-notch is evaluated on the layer it really rides, and a reverse notch at a layer boundary unwinds the layer that actually paid the rope rather than mechanically multiplying the layer the current number sits on.

Each sub-notch is swept with the rope length that layer pays and the reeving ratio active at the time; rope load uses the same rule as the original carriage, and heat accumulates per sub-notch from that rule. Handle torque for a notch is its true peak rope load times half that layer's per-notch rope length. Resistance is read only from the span the sub-notch actually covers. If any sub-notch trips torque, rope load, remaining rope, heat or the guide rail, the whole beat is withdrawn — handle, wound rope, heat and real height — and the log marks every sub-notch of that attempt as an estimate, naming the sub-notch and limit that stopped it. Reeving still only changes at a real support cradle and leaves the drum and height alone; braking, delivery and undo keep working, with the save storing the real command list.

Run `python3 -m http.server 21393 --bind 127.0.0.1` and open `http://127.0.0.1:21393/`. The browser saves the actual command list locally. Run `node --test --test-reporter=tap` for the rules test suite.
