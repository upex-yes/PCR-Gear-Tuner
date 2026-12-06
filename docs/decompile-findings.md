# Decompile findings: Pixel Car Racer race mechanics

What we learned by reading the race code in Pixel Car Racer's Android build, and which of those findings were checked against real in-game runs. The exact formulas the tuner uses are in [GAME_PHYSICS.md](GAME_PHYSICS.md). This page covers the practical findings.

> No game code, assets or data are included in this repository. These notes only describe behavior.

## How it was done

* PCR is a **GameMaker** game compiled with the **YYC** compiler, so the game logic is native ARM64 code in `libyoyo.so`. There's no bytecode to decompile.
* Function and variable names survived in the binary (`gml_Object_ob_car_Step_0`, `xspeed`, `REV_LIMIT`, `gear_final`…). A small script turned the compiled code back into readable GML-like expressions. Anything uncertain was checked against the raw instructions.
* The model was then checked against real ¼-mile runs on a 3,622 hp turbo car with nitrous (see [Validation](#validation)).

## The track is shorter than it looks

**Your car starts 745 units down the track** (755 in the other lane). The game's create event sets `xpos = 745` and never resets it, while the finish line sits at the full track length. So a "¼ mile" is really about **14,255 units, 5% short of 15,000**, and every distance is 745 units shorter than its name. At ¼-mile speeds that's worth about **0.24 s**.

This was found with a frame-by-frame screen recording of a real 6.048 s run. Adding up the HUD speed over every frame gave only 14,331 units at the finish. Once the start position was included, the model's average error over 12 real runs fell from 0.23 s (always too slow) to **0.08 s with no bias**.

## Timing and reaction time

* **The game runs at 30 fps.** Every frame adds 33.33 ms to the race timer, and the last frame is pro-rated where the car crosses the line.
* **The timer starts at the green light, not when you launch.** Your reaction is part of your ET.
* **The reaction-time readout:**
  * It counts whole frames from the green until you're in gear with the throttle down.
  * **If you launch on the very first frame, it shows a random number between 0 and 0.033.** Any reaction under 0.034 means "instant". The digits are made up.
  * Anything else is a whole number of frames. **0.067** means you launched one frame (33 ms) late, and that 33 ms is in your ET.
* When comparing runs, treat any reaction under 0.034 as identical. Subtract 0.033 s per extra frame for the rest.

## Speed, RPM and gearing

* The HUD shows **MPH = round(2 × xspeed)**. **1 mile = 60,000 track units** (¼ = 15,000, ½ = 30,000).
* **Tire size doesn't exist in the physics.** At full throttle, `MPH = (RPM − 1300) ÷ (45 × ratio × (FD + 0.01)/3.55)`.
* **A final drive above 5.31 does nothing.** The game caps its multiplier at 1.5× (`(FD + 0.01)/3.55`).
* Holding the throttle adds **500 RPM**. Every shift resets it, which is part of why the needle drops more than the ratio alone suggests.
* The tuning sliders run 0–4 for gears and 0–5 for FD, in 0.01 steps. The game's default tune is 3.25 / 1.894 / 1.259 / 0.937 / 0.671 / 0.525, FD 3.55.

## Engine and dyno

* The dyno pulls in 4th gear with the ratio forced to 1.00 and reports the same HP/TQ the race uses. The **rev limiter and peak HP are enough to rebuild the whole curve**.
* HP starts tapering at **87% of the rev limiter**.
* Displacement adds torque below 5,252 RPM. In practice it barely matters for drag runs.
* Acceleration each frame is the drive force × the gear ratio × a weight factor, `clamp(3000/weight × 0.5 + 0.5, 0.5, 1.2)`. **Under 2,500 lbs there's no further gain.**
* The aero ceiling depends on the rev limiter, total HP, turbo size and ride height. Acceleration fades to nothing as you approach it.

## The launch

When you drop the clutch in 1st (RPM ≥ 5,000), three things happen at once:

1. **The launch kick.** Speed jumps by `drive × min(RPM/200, 40) × tire heat`. On a big-power car that's **60+ mph on the first frame**, and it **doesn't depend on the gear**.
2. **Launch grip** is set from the Grip stat, the engine's power (high-power cars bottom out at 30%) and tire heat.
3. **The launch push.** Revving in neutral stores `RPM/90000` of extra drive. It's applied for up to 10 frames in 1st and cleared the moment you reach 2nd.

What this means for tuning:
* **Do the burnout.** Tire heat peaks at 180, where the kick is at full strength. Cold tires (60) give a third of the kick.
* **A 1st gear that tops out below the kick speed wastes it on the limiter.** Fast cars want a taller 1st than you'd expect, but not too tall (see below).
* AWD always launches as if the tires were perfectly warm.

## Traction and wheelspin

* While the tires slip, the car **covers less ground** (distance × traction) and **loses speed every frame**. The loss is up to 0.45 internal units from slip, plus 0.125 more whenever traction is below 1.
* Grip recovers faster at high RPM in 1st, and much faster from 2nd gear on.
* **A 1st gear with an effective ratio under 2.5** (ratio × (FD+0.01)/3.55) triggers an extra 1st-gear grip rule that also scrubs speed in every gear while traction recovers.
* Above 180 mph, grip is forced to full.

**What the real runs showed:** on a ~3,600 hp car, an **effective 1st gear around 1.6–1.9** was quickest. Taller 1st gears spend too long slipping and scrubbing. Shorter ones waste the launch kick on the limiter.

## Nitrous

* After you press NOS there's a **1-second "boot" (30 frames)** before anything happens.
* The boot counts down **while you're staged**, so **pressing it before the green** gets nitrous flowing sooner. Pressing 0.5 s early means it engages about 0.5 s after launch.
* The shot then ramps in and lasts `round(shot × 0.75) + 90` frames (max 10 s). A 200 hp shot lasts 8 s.
* On a 3,600 hp car, a 200 hp shot was worth **about 0.15 s** over the ¼ mile.

## Turbo

* **The game displays boost as psi − 3.** A turbo shown as 31 psi is 34 internally. The boost formula starts at `boost − 3`, so the displayed number is the effective boost. This was confirmed exactly against a real dyno: a Ghia with 1,083 parts HP and a "31 psi" XR Blower dynos 3,419 hp (3,622 with 200 hp nitrous). The model gives the same 3,419 and 3,622 at 34 psi.
* **Garage HP** = parts HP + the turbo's HP stat, `(max psi − 3) × 0.136 × parts HP × 0.55`. It also matched exactly (3,595).

* Boost builds every frame on the throttle above 1,500 RPM, and about three times faster in 1st or neutral.
* **Every upshift cuts boost to 10%**, so it has to rebuild (roughly half a second in 2nd and up). Tunes with fewer, well-spaced shifts keep more boost.
* Boost only bleeds off below 1,500 RPM.

## Shifting

* Shifts are instant, but the new gear **bogs** (its ratio drops by up to 0.3, recovering at 50% per frame) when you shift below about 6,700 RPM.
* There's **no "perfect shift" bonus** in the code. Shift at or near the limiter.
* At the limiter there's no drive at all, and the needle bounces to −300 RPM.

## Validation

### Calibration car: Karmann Ghia, ¼ mile

Build: LT5, XR Blower (31 psi as shown), PR X Silver, Hilborn Scoop G, VX Titan, MAXPower Titanium-R, 200 hp nitrous, SF Type R +VX FLUX. That's 1,083 parts HP, 3,595 garage HP, and a dyno of 3,419 hp (3,622 with nitrous), all matched exactly by the model. Weight 1,999 lbs, base grip 1,250, rev limiter 9,300. Instant launches, perfect burnout.

| Run | Real ET | Model | Error |
|---|---|---|---|
| No nitrous | 6.369 | 6.30 | −0.07 |
| 1st 1.20 | 6.727 | 6.60 | −0.13 |
| 1st 1.75 | 6.250 | 6.28 | +0.03 |
| 1st 2.10 | 6.370 | 6.49 | +0.12 |
| FD 3.00 (one frame late, corrected) | 6.497 | 6.46 | −0.04 |
| FD 4.00 | 6.149 | 6.18 | +0.03 |
| Planner tune 1.45 / 1.09 / 0.88 / 0.82 / 0.67 / 0.55, FD 3.46 | 6.217 | 6.23 | +0.01 |
| Spreadsheet tune, FD 4.23 | 6.165 | 6.14 | −0.02 |
| Very tall 1st (1.15), FD 3.67 | 6.642 | 6.55 | −0.10 |
| 3.26 / FD 2.20 | 6.283 | 6.15 | −0.13 |
| Optimizer pick 2.31 / 1.93 / 1.63 / 1.40 / 1.21, FD 2.39 | 6.113 | 6.16 | +0.05 |
| Documented 5.8 tune 2.95 / 2.32 / 1.91 / 1.58 / 1.34, FD 2.10 (video) | 6.048 | 6.12 | +0.07 |

Average error over these 12 runs is about **0.08 s**, with no systematic bias. Each run is a single attempt, and the same tune varied about 0.07 s between attempts, so the model is close to the limit of what single runs can show. The launch's speed *shape* still differs: in the video, the real car holds its kick speed for about 0.4 s while it scrubs off wheelspin, and the model accelerates sooner. Total times match anyway. Getting under 0.05 s is still in progress.

### Independent check: Miata, 1 mile

A completely separate test that shares nothing with the calibration but the model. The **build planner** chose the car and every part (Miata, 1 mile, $3M budget, shop parts only). The parts were bought in game, and the gears were tuned in the tuner. The car is about 1,900 hp on the dyno, with a 10,600 rev limiter, 2,293 lbs, 27 psi as shown, 200 hp nitrous, tuned 3.25 / 2.11 / 1.49 / 1.18 / 0.96 / 0.80, FD 3.55.

| | Predicted | Real (3rd attempt) |
|---|---|---|
| Time | 19.426 s | **19.421 s** |
| Trap speed | 257.6 mph | **258 mph** |

It's one run, and 0.005 s is below what a single run can resolve (one frame is 0.033 s), so it isn't a claim of 0.005 s accuracy. It does show that the parts database, the parts-to-power math, the 745-unit start position and the top-end physics hold up on a different car, power level and track length from the ones they were tuned on.

## Cars and parts

The full list is in [`data/pcr-db.json`](../data/pcr-db.json).

* **189 cars**, identified only by number. The game stores no names. The dealership sorts them into **North America, Europe and Asia**.
* **13 cars show different HP or weight on the dealership card than the race uses.** For example, car #22's card says 70 hp and 1,808 lbs, but it races with 50 hp and 1,510 lbs. The race values are what count.
* **Total HP** = (swapped engine HP, or the car's stock HP) + intercooler + intake + pistons + exhaust. Turbo boost and nitrous then add on top during the race.
* **Rev limiter** = (swapped engine revs, or the car's base revs) + ECU rev gain (+750, +1,300, +1,800 or +2,300).
* **Weight** = car + turbo + intercooler + intake + pistons + nitrous + exhaust + tires. **The engine's listed weight is never added.**
* **Weight below 2,500 lbs gives no extra acceleration.** The weight factor caps at 1.2×.
* **Tires don't change launch grip.** Races use only the car's base grip. Tire grip only raises the garage stat and the class rating.
* **Engine swaps** replace HP, revs and displacement. The **K20 and Spoon have VTEC**: 271 hp above 5,800 RPM (200 below), and 300 hp above 6,000 RPM (260 below).
* **Turbos weighing 100 lbs or more lag** below about 4,700 RPM. Superchargers (about 55 lbs) don't.
* Boost and launch-control RPM are tuning sliders. Only the **+2STEP** and **FLUX** ECUs have launch control.
* **Class rating** = round(HP × 0.26 + (rev limiter − 7,000) × 0.057 + nitrous × 0.15 + garage grip × 0.0095 + ride height × 2).

## Open questions

* **The launch shape.** In the video, the car holds its kick speed for about 0.4 s while scrubbing off wheelspin before it pulls. The model accelerates sooner but loses more distance, and the totals come out the same. Finding the exact launch rule would tighten the early part of the run.
* **The 5.8 s Ghia run.** The documented tune predicts 6.12 s on the calibration car, and a filmed run did 6.048 s. Best-ever runs of 5.8 s on the same build are reported, so up to about 0.2 s is still unexplained, possibly ideal launch inputs the model doesn't capture.
* **Gearing extremes.** Very short 1st gears (effective ratio over 2) come out about 0.1 s slow, and very tall ones about 0.1 s fast.
* **Solved: the "6.2 s limit".** It was the track length. Before the start-position fix, every prediction carried about 0.24 s of track that doesn't exist. Trap speeds now match within about 1–2 mph.
