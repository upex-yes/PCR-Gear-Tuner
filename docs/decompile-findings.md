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
* Acceleration each frame is the drive force × the gear ratio × a weight factor, `clamp(3000/weight × 0.5 + 0.5, 0.5, 1.2)`. **Under about 2,143 lbs there's no further gain.**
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

* **Wheelspin costs speed, not distance.** The code appears to scale distance by traction, but two filmed runs (a 6.048 s Ghia run and the 5.796 s world record) both get full distance for their speed: integrating the HUD speed lands exactly on the finish line.
* *(4.0 model, replaced in 4.1 by the game's own traction rules: see §16 of the physics reference.)* What really happens after the kick: **speed holds for a couple of frames, then drive builds back to full over a few more.** The model does this for hard launches (HP + TQ at launch above about 4,500), with a weaker version for less powerful cars and a longer one for low-grip cars.
* **The weight factor only applies once traction has hooked up**, exactly as the code says. Heavy cars launch harder than their weight suggests. This was confirmed against 19 community runs on cars from 1,900 to 5,200 lbs.
* Grip recovers faster at high RPM in 1st, and much faster from 2nd gear on. Above 180 mph, grip is forced to full.

**What the real runs showed:** on a ~3,600 hp car, an **effective 1st gear around 1.6–2.2** is quickest. The world-record car runs 2.19 and shifts to 2nd at 81 mph.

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
| No nitrous | 6.369 | 6.32 | −0.05 |
| 1st 1.20 | 6.727 | 6.78 | +0.06 |
| 1st 1.75 | 6.250 | 6.19 | −0.06 |
| 1st 2.10 | 6.370 | 6.41 | +0.04 |
| FD 3.00 (one frame late, corrected) | 6.497 | 6.63 | +0.14 |
| FD 4.00 | 6.149 | 6.12 | −0.03 |
| Planner tune 1.45 / 1.09 / 0.88 / 0.82 / 0.67 / 0.55, FD 3.46 | 6.217 | 6.24 | +0.02 |
| Spreadsheet tune, FD 4.23 | 6.165 | 6.07 | −0.09 |
| Very tall 1st (1.15), FD 3.67 | 6.642 | 6.73 | +0.09 |
| 3.26 / FD 2.20 | 6.283 | 6.09 | −0.19 |
| Optimizer pick 2.31 / 1.93 / 1.63 / 1.40 / 1.21, FD 2.39 | 6.113 | 6.14 | +0.03 |
| Documented 5.8 tune 2.95 / 2.32 / 1.91 / 1.58 / 1.34, FD 2.10 (video) | 6.048 | 6.08 | +0.03 |

RMS error over these 12 runs is **0.08 s**, with no bias. Each run is a single attempt, and the same tune varied about 0.07 s between attempts. The filmed run (6.048 s) is predicted within 0.03 s.

### Community runs (PCR Discord tuning forum), 11 cars

Tunes and result screens posted by top players. Parts are the forum's pinned max-parts list unless noted; every build reproduces the class in its screenshot (within the ride-height term). These are personal bests, so a clean-run model should land slightly slower.

| Build | Weight (lbs) | Player | Real | Model | Error |
|---|---|---|---|---|---|
| Peugeot 205 GTI, LT5 | 2,072 | Cruiser | 5.830 | 5.94 | +0.11 |
| Karmann Ghia, LT5 | 1,943 | Cruiser | 5.826 | 5.95 | +0.12 |
| Dodge Charger (Hellcat), stock engine | 4,718 | Cruiser | 5.930 | 6.07 | +0.14 |
| Karmann Ghia, Hemi | 1,943 | mowonkey | 5.982 | 5.99 | +0.01 |
| Lexus LFA, stock engine | 3,706 | Sadderslit | 6.015 | 6.19 | +0.17 |
| GT-R R35 Nismo, stock engine | 3,983 | mowonkey | 6.028 | 6.07 | +0.04 |
| Karmann Ghia, FR9 | 1,943 | mowonkey | 6.099 | 6.12 | +0.02 |
| Karmann Ghia, LS | 1,943 | mowonkey | 6.132 | 6.23 | +0.10 |
| BMW M5 F90, stock engine | 3,703 | Sadderslit | 6.146 | 6.03 | −0.12 |
| Toyota Supra A80, stock engine | 3,331 | Cruiser | 6.224 | 6.38 | +0.16 |
| Ford GT, stock engine | 3,628 | Sadderslit | 6.234 | 6.39 | +0.15 |
| Jaguar F-Type R, stock engine | 4,231 | Sadderslit | 6.300 | 6.17 | −0.13 |
| Nissan Skyline R34, stock engine | 3,399 | Sadderslit | 6.408 | 6.51 | +0.10 |
| Karmann Ghia, LSX | 1,943 | mowonkey | 6.451 | 6.41 | −0.04 |
| Karmann Ghia, SR20 | 1,943 | mowonkey | 6.505 | 6.79 | +0.28 |
| Mazda RX-7 FD, stock engine | 2,543 | Sadderslit | 6.595 | 6.53 | −0.06 |
| Peugeot 205 GTI, K20 | 2,072 | mowonkey | 6.698 | 6.53 | −0.17 |
| Toyota Alphard, stock engine | 5,249 | Cruiser | 6.944 | 7.03 | +0.09 |
| Toyota Prius, stock engine | 3,185 | Cruiser | 7.179 | 7.37 | +0.19 |
| Mitsubishi Eclipse ($152K tournament build) | 3,335 | Leto | 8.942 | 9.10 | +0.16 |

RMS **0.13 s**; the model is on average about 0.06 s slower than these personal bests. Before this data the model ran 0.2–0.4 s slow on every heavy car. Fitting it confirmed the decoded rule that the weight factor (like drag) only applies once traction has fully hooked up.

### World records (Speedrun.com, video-verified)

The model's best possible build for each track, against the verified records:

| Track | Record | Model's best build |
|---|---|---|
| ¼ mile | 5.796 s (Peugeot 205 GTI, class X 1158) | 5.928 s (the same car, same garage HP, weight and class) |
| ½ mile | 10.101 s | 10.145 s |
| 1 mile | 17.771 s | 17.767 s |

The ¼-mile record was analysed frame by frame: see `docs/runs/` and §6d of the [physics reference](PCR-physics-reference.md). The ½ and 1-mile in-game leaderboards contain impossible times (a 6.033 s ½ mile), most likely runs from shorter tracks posted to the wrong board.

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
* **Weight below about 2,143 lbs gives no extra acceleration.** The weight factor caps at 1.2× there.
* **Tires don't change launch grip.** Races use only the car's base grip. Tire grip only raises the garage stat and the class rating.
* **Engine swaps** replace HP, revs and displacement. The **K20 and Spoon have VTEC**: 271 hp above 5,800 RPM (200 below), and 300 hp above 6,000 RPM (260 below).
* **Turbos weighing 100 lbs or more lag** below about 4,700 RPM. Superchargers (about 55 lbs) don't.
* Boost and launch-control RPM are tuning sliders. Only the **+2STEP** and **FLUX** ECUs have launch control.
* **Class rating** = round(HP × 0.26 + (rev limiter − 7,000) × 0.057 + nitrous × 0.15 + garage grip × 0.0095 + ride height × 2). The "ride height" in the class formula is `car_s[44]`, the **suspension part's maximum drop** (5 in for VX Slams, 5.5 for VX Bags, 0 for stock springs), capped at 4: Slams or Bags give +8 class, stock 0. **The ride-height slider (`car_s[6]`) doesn't change class**; it raises the aero ceiling (capped at 4 in). Verified in the game by moving the slider and swapping suspensions. Lower than −4.5 in the car scrapes.

## Tournaments

Tournaments are ¼ mile only, and your class decides the league: **Light Cup** A–D, **Semi-Pro Kings** F–R1, **Pro League** R2 and X. The opponents are **a copy of your own car**: your engine and bolt-on HP, your boost, turbo type, nitrous, rev limiter, weight and your gear ratios. The differences:

* **Their power is rolled each round:** quarterfinal −30% to 0% (Light Cup) down to −19 to −9% (Pro League). By the final it's up to +2% (Light Cup, Semi-Pro Kings) or **+3% (Pro League)** more than yours.
* **Traction:** the code reads as perfect traction, but in real rounds (logged in 4.2) the opponent builds up grip like you do. It only skips one wheelspin penalty.
* **Their gears are clamped differently:** final drive 2–6, and the effective ratios have minimums of 2 / 1.5 / 1 / 0.75 / 0.5 / 0.25.
* They shift at 500 RPM below your limiter, with random delays.

This is why a quick car can still lose a tournament: the opponent has your power, shifts instantly, and its clock starts at its own launch two frames after the green (0.067 s ahead). It's also how "glitch tunes" work. A near-zero 6th gear is clamped up to 0.25 for the opponent, which then shifts into a dead gear and stops accelerating, while you finish the ¼ mile in 5th.

## Open questions

* **The last 0.125 s of the ¼-mile record.** The model's best build for the record car (same parts, same class) runs 5.928 s against 5.796 s. From 1 s on, the speeds match within 2–4 mph, but the real car pulls harder in 2nd gear right after the shift, while boost is still rebuilding. The record car is front-wheel drive; the calibration cars are rear-wheel drive.
* **The launch rule itself.** The hold-and-ramp after the kick is measured from video, not found in the code. The decoded distance formula would discount distance during wheelspin, but real runs show no discount.
* **The 5.8 s Ghia, narrowed.** With the launch fix, the documented tune predicts 6.06 s (filmed: 6.048), and the model's best tune for that build is about 5.93 s. The remaining ~0.13 s matches the ¼-mile record gap, so it's probably the same missing effect.
* **Solved: the "6.2 s limit".** It was the track length: cars start 745 units down the strip.
