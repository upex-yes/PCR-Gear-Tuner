# How the build search works

`planner.js` finds the quickest builds for a track under your limits (car, budget, class, induction...). The physics
(`physics.js`) is the only judge: the search decides which builds and tunes to race through it.

## Stages

1. **Parts allowed:** every part that fits the limits, minus the ones another part beats on every count (power, weight,
   price, and under a class cap the class points too).
2. **Car screen** (searches over many cars): a greedy build per car, quickly estimated; the best 14 cars go on.
3. **Beam search** over the slots, engine first, keeping the best few partial builds per engine.
4. **Part swaps** on the best cars: one part at a time; then, under a budget or class cap, **trades**: an upgrade that
   doesn't fit on its own, paid for by a change in another slot. (The beam scores a half-built car with empty slots,
   which cost nothing, so early slots overspend; single swaps can't move money from one part to another.)
5. **Full tune** of the 16 best builds (4 per car): gears, final drive and launch control **together**, because the best
   gears depend on where the clutch drops (`P.optimizeWithLaunch`).
6. **Deep polish** of the top 5 with a longer gear search.

The quick estimate in stages 2–4 races one gear ladder over a few final drives: good for comparing parts, not for
final times. That is why stage 5 tunes several builds per car rather than the single best estimate.

## The gear search (`P.optimize`)

A grid of geometric ladders; the three best distinct ones are polished by coordinate descent with four kinds of move
(one gear, the final drive, all gears scaled, a gear with its neighbour). Then nudges around the best tune so far, with
a fresh random tune every fourth try, each polished the same way. Against a 96-restart search of the old optimizer, 24
tries land within 0.003 s on average (the old 8-restart default missed by 0.02 s, up to 0.07 s).

**Tidy** (`P.tidyTune`), last: from the top gear down, a gear that doesn't change the time by more than 0.5 ms gets a
plain 15 % step from the gear before. This removes stray ratios the run never really uses (a 6th of 0.15 that it shifts
into a few frames before the line) and most of the "4th plus a 3 % 5th" endings: the run needs one more gear for the last
few mph, and a 3 % step versus a normal one is worth well under a millisecond. A gear set to 0 (the tournament glitch)
is left alone.

## Benchmark

`npm run bench:planner` races the planner as it was (`old`), as it is (`now`) and a slow, thorough search (`ref`) on
eight scenarios. Change the search only when `now` gets closer to `ref` (or faster at the same result).

| Scenario | old (v4.3.6) | now | ref |
|---|---|---|---|
| Miata NA ¼ | 5.890 (0.3 s) | 5.853 (1.5 s) | 5.853 (3.6 s) |
| Miata NA ¼, $500k | 7.016 | 6.983 | 6.983 |
| Karmann Ghia ¼, class C | 8.735 | 8.699 | 8.699 |
| 205 GTI ½ mile | 10.138 | 10.094 | 10.094 |
| Any car ¼, $3M | 6.100 (6.5 s) | 6.034 (10.3 s) | 6.038 (40 s) |
| Any car ¼, class C | 8.718 | 8.677 | 8.688 |
| Any car ¼, class R2 | 6.116 (13 s) | 6.061 (18 s) | 6.061 (76 s) |
| Any AWD ¼, class S | 7.132 | 6.969 | 6.984 |

Tried and dropped: swapping two parts at once among each slot's best affordable alternatives (no scenario improved).
