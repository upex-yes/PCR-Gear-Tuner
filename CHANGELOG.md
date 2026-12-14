# PCR Gear Tuner – Changelog

## [v4.3.7] – December 13, 2026

### New
- **Tournament or quickest time:** the Tune tab's *Best tune for track* and the Garage's *Find a better build* can now aim for tournaments (¼ mile). Tournament mode tries each tune with and without a glitch 6th and keeps the one that wins your whole league most often; the Garage ranks its builds by that chance and shows it on each.
- **Launch method** in *How you drive*: clutch drop or neutral drop. It picks itself from the drivetrain (clutch for 2WD, neutral for AWD) and says which is best for the car and what the other one would cost. Rate my run, the driving steps and shared builds follow it.

- **Better build search:** gears and launch control are tuned together (the best gears depend on where the clutch drops), a smarter gear search, more builds fully tuned, and on a budget or class cap, part trades (an upgrade paid for by another slot). On the eight benchmark searches the results are 0.03–0.16 s quicker and match or beat a search four times as long. See [docs/PLANNER.md](docs/PLANNER.md); `npm run bench:planner` re-runs it.
- **Best tune for track** uses the same gear search and tunes launch control with the gears.
- *Use this build* loads the build in the Garage instead of jumping to the Race tab.
- Presets regenerated with the new search.

### Fixed
- **AWD clutch drops** were modelled on warm tires. AWD can't do a burnout, so they launch cold: on the GT-R Nismo the model now has them 0.34 s slower than a neutral drop (in the game: 6.48 s against 6.195 s). The *Clutch launch on an AWD car* row in Rate my run works again.

## [v4.3.6] – December 13, 2026

### Fixed
- **Phones:** the Presets page's category tabs (Proven tunes … Top speed) were wider than a phone screen and stretched the whole page sideways. They now scroll sideways in their own bar, and the selected tab is scrolled into view.

## [v4.3.5] – December 13, 2026
*Shift before the limiter, launch at the power peak, and the world record checked*

### Fixed
- **A shift only costs a frame if it touches the limiter.** Across 673 logged shifts, every shift from at or over the limiter lost that frame's drive (421 of 421) and none from below it did (0 of 252). The model had cut drive on every shift, so it told you to shift at the limiter. "Best" shifting now shifts the frame before the limiter; the guide, the driving steps and Rate my run (new: *Shifting at the limiter*) say to shift **just before the limiter, never at it**. On the record build that's 0.018 s in the game.
- **Launch control recommendations are now multiples of 100 RPM**, the only values the game lets you set (it used to suggest values like 8,550).

### New
- **Launch control: aim the clutch drop at the engine's power peak.** Above about 7,900 RPM the kick only grows with power, so engines that peak below their redline want a lower setting. On the record build, 8,700 beat 9,300 by 0.031 s in the game. The guide now explains launch control's three-step RPM bounce (you drop 0–400 RPM below the setting) and to re-check the setting after changing gearing.
- **The ¼-mile world record, checked frame by frame from its video:** the timer, the speedometer and the distance covered are all consistent with the game's physics. Its build runs 5.878 s in our scripted runs with a taller 1st (about 1.7), launch control near the power peak and shifts before the limiter (the old preset ran 6.090). The speedometer shows speed × the wheelspin factor, and the rev counter needle is smoothed (it moves 25% of the way each frame), so don't read launch or shift RPM off a video's needle.
- **Presets regenerated** with the corrected shifting.

## [v4.3.4] – December 13, 2026
*Tournament opponents, the way the game makes them*

### New
- **A new tournament opponent every race.** Under the race replay, pick the quarterfinal, semifinal or final of your league; every press of Race rolls a fresh opponent the way the game does: its power, how late it reacts, how long it waits on each shift, its burnout, and **its car**, a random one with your drivetrain (Light Cup has its own smaller pool). Its rolled power shows on its label.

### Improved
- **Tournament odds use everything the game rolls** each round, decoded from the game's code: power, reaction (0–4 frames), and shift waits (up to 8 frames in a Light Cup quarterfinal, plus 0–3 per shift), instead of power alone.
- **How the opponent is timed, found in the game's code:** both of you are timed from the green, but the opponent's position is rounded up every frame, worth about 2 frames over a quarter mile. Its reaction counts against it, and it bounces off the rev limiter instead of sitting on it. This reproduces the game's displayed opponent times within 0.002 s.
- **Tournament odds are higher than before** for most builds (for example R2 from 63% to 88% to win the whole Pro League), because the opponent now reacts and shifts as late as the game makes it. The old model also let the opponent shift before reaching its shift RPM when it rolled a zero delay, which overstated how often a glitch 6th strands it. Most tournament presets still use the glitch 6th; the D-class one switched to a normal 6th.

### Fixed
- The race replay drew the tournament opponent one frame early, so in very close races it could look like it crossed first and still lose.

### Known
- The opponent model lands within about ±0.1 s of the real opponent in five logged rounds (RMS 0.06 s). That's looser than your own car's model, but small next to the 20–30% power roll each round.

## [v4.3.3] – December 13, 2026
*Burnout heat, and a closer look at the launch*

### New
- **Overcooked tires cost time, and the app now knows it.** Raced in the game at 161 to 224 tire heat: launch grip peaks when the TIRE HEAT bar is on its **green line (180)** at the green, and drops on either side, about 0.03 s per 10 heat. Burning into the red cost the Golf 0.12 s. The guide's burnout advice is rewritten around the green line ("let go around the orange"), the Burnout setting gains *A bit hot* and *Too hot*, and Rate my run can now flag *Burnout too long*.
- **Tested in the game, in the tests:** the 13 burnout runs are a new test set (`tests/fixtures/heat-runs.json`).

### Improved
- **Launch physics, matched frame by frame to the game:** grip doesn't recover on the clutch-drop frame itself; the launch push builds and fades at the game's rate and isn't cut by a shift; and the 2.5 gear test for fast grip recovery sees the clutch drop's brief bog (the RX-7 was 0.07 s slow without it). All 61 scripted runs replay at RMS 0.017 s.
- **Presets regenerated** with the corrected model. The generator now keeps an existing preset unless the new search actually beats it, so near-ties no longer swap a build people use for a slightly slower one (class A and X, and the R and S tournament builds, kept theirs).

### Known
- The tournament opponent is still a little too fast (0.004–0.088 s in three logged rounds), so win odds lean slightly pessimistic. Its physics checks out; its shift timing needs more logged rounds.

## [v4.3.2] – December 13, 2026

### Fixed
- **The tuner no longer tells you to set launch control when your ECU can't.** With a garage build whose ECU has no launch control (or no ECU at all), the launch card said "Set launch control to …". It now says the ECU doesn't have it, tells you to launch off the rev limiter, and shows what a +2STEP or FLUX ECU would gain. In manual mode (ECU unknown) it reads "With launch control, set it to …".

## [v4.3.1] – December 13, 2026
*Docs*

### New
- **Tested in the game: starting in 3rd, and skipping 2nd** (driving guide, section 2). Launching in 3rd gives full grip from the first frame but no launch kick; it only helps the weakest cars and never beats a normal six-speed tune. Skipping 2nd is slower on every build.

## [v4.3.0] – December 13, 2026
*A race model checked on 48 builds, automated tests and a tidier codebase*

### Changed
- **The app's code is split into modules** (`js/`), one per page plus shared core and routing, instead of one 1,266-line file. No change in behaviour: checked against a full recording of the app before the split.

### Improved
- **More accurate race model, checked on 48 builds in the real game.** Every ¼-mile preset was raced by script in the emulator, written straight into a garage slot (no menus), and the model now replays all 48 within 0.05 s (RMS 0.022 s). The 9 builds used for 4.1 couldn't show these:
  - Low-power and tall-1st-gear cars were up to 0.46 s too slow: the 1st-gear wheelspin scrub isn't scaled by grip.
  - Light, high-revving swap builds (R–R2 class) were up to 0.15 s too optimistic: grip recovers fast only on AWD cars or with a 1st gear under 2.5, not on every hard launch.
  - Weak neutral launches start with more grip than the model gave them. Leto's $152K Eclipse was predicted at 9.45 s; the game runs 9.05, as Leto reported.
  - From 3rd gear on, traction snaps to full: AWD cars with short 1st gears (M5, F-Type, Stagea) were about 0.14 s too slow.
- **Presets regenerated** with the new model.

### Fixed
- **Race replay clock** no longer jumps back at the finish (for example 8.927 → 8.900 s). The replay stopped on the last whole frame before the line; it now runs to the line, so the clock stays on your time.

### New
- **Automated tests on every pull request** (GitHub Actions): the race model is replayed against 48 scripted runs from the real game, every preset is checked against the model, and headless Chrome clicks through every page and compares what it shows with a recorded baseline.

## [v4.2.0] – December 10, 2026
*Tournament odds, rate my run, head to head, and share cards*

### New
- **Tournament odds** (Race page): your chance of winning each round, and the whole tournament, in the league your class is allowed into (Light Cup A–D, Semi-Pro Kings F–R1, Pro League R2 and X), for your exact build and tune. Pick how consistent your driving is. It also shows how much a zeroed 6th (glitch tune) helps or hurts, with a one-click "Zero 6th" when it helps.
  - The opponent model was measured in real tournament rounds with the opponent car logged every frame: it's a copy of your car with a random power roll each round, instant shifts at your limiter − 500, and **its time counts from its own launch two frames after the green, so it effectively starts 0.067 s ahead.** That's why you can cross the line first and still lose.
- **Rate my run** (Race page): enter your real time (and trap speed if you have it) to see how far you are from a clean run and the most likely reasons: launch, tires, nitrous timing or shifting. It also lists what each common mistake costs on your build.
- **Head to head:** race any preset or saved build in the replay, not just your other setup, with a side-by-side table (time, trap, class, power, weight, shifts) and who wins by how much. Both run with your driving settings.
- **Share card:** turns your build and tune into an image for Discord or Reddit: car, class, predicted time, gear ratios, final drive, launch settings, parts and the app's link. On a phone it opens the share sheet.
- **Race a tournament opponent:** the replay's "Race against" list now has your league's final-round opponent next to the world record and Setup B. It launches two frames after the green but its clock starts then, so you'll sometimes see yourself cross first and still lose, like in the game.
- **Tournament presets picked for win odds:** one build per class (D, S, R, R1, top of R2, low X and max X), scored in the league that class races in. For each class the model tried the best builds with their normal tune and with a glitch 6th and kept the best odds; almost every one below max power uses the glitch tune. The PCR Discord tournament setups are still there.
- **Submit your run:** after you enter a time in Rate my run, **Submit this run** opens a GitHub issue with your build, tune, launch settings, time and the model's prediction already filled in, plus a link that reopens the exact setup. Add a video or screenshot and it can become a community preset and a new check for the race model.
- **Cars look like they do in the game:** every car picture now has its bumpers and stock wheels, built from the game's own sprite layers.
- **The driving guide opens in the app** as a popup with Quick and Complete tabs, instead of a page of raw Markdown. Every guide link in the app opens there.
- **Community tab** on the Presets page: every build and tune shared by the community (the PCR Discord tuning forum, the tournament setups and submitted runs) in one list, credited to the people who made them.
- **"Take it with you" on the Tune page** too, and Tournament odds now sit above "How to drive it" on the Race page.

### Fixed
- The model no longer shifts you into a zeroed 6th gear right before the line.
- **Ride height** no longer says "maxed". Measured in the game: the +8 class comes from the suspension part (VX Slams or Bags), not the ride-height slider; lowering raises top speed up to about −4 in, and below −4.5 in the car scrapes. The Garage setting is now "Suspension: Slams or Bags, lowered −4.5 in / Stock springs".
- **Tournament odds only for your league.** The odds card, the tournament opponent in the replay and the tournament presets now use the league your class is allowed into, with the official names.
- **Docs corrected:** the weight bonus caps at about 2,143 lbs, not 2,500. Tournament opponents build up grip like you do (the old "perfect traction" was the decoded code, not what the game does). The physics reference now marks the pre-4.1 launch fit as replaced.
- The "Take it with you" buttons on the Tune page didn't do anything.
- Rate my run: typing a decimal time like 6.123 no longer jumps the cursor to the start of the box when you type the period. The auto-spacing RPM boxes had the same problem.

## [v4.1.0] – December 10, 2026
*A race model measured inside the real game*

### Improved
- **New race model, checked against the real game frame by frame.** We ran the game in an emulator, logged every internal variable on every frame, and drove 9 preset builds with a script so every run is identical (from a 235 hp kei car to 5,700 hp max-parts builds, FWD, RWD and AWD). The model now predicts those runs within about ±0.05 s (RMS 0.049 s, was 0.172 s), and within ±0.02 s given the exact inputs.
  - Low-power builds were up to 0.35 s too optimistic; AWD builds up to 0.12 s. Both are fixed.
  - The launch: the clutch-drop frame is the kick alone, the kick includes nitrous already flowing, grip recovers at a rate that depends on how hard you launched, and wheelspin costs distance as well as speed.
  - Shifts: each shift takes a full frame with no drive, and shifting over the limiter costs a second one. The engine reads boost one frame late.
  - Gearing: the effective ratio is gear × final drive ÷ 3.55.
- **AWD uses a neutral launch.** AWD cars can't do a burnout, so the app now plans and explains a neutral launch for them (into N during the countdown, into 1st on the green), which isn't affected by tire heat.
- **Nitrous 1.7 s before the green** is the new default. The shot is at full strength at launch and boosts the launch kick.
- **"How to drive it"** now gives the real procedure: burnout until the heat bar turns red, clutch in during the countdown, when to press nitrous, and how the 4.3 s countdown works.
- **Presets regenerated** with the new model. Some class and budget picks changed car. Each card now lists the setup the presets assume: 350-grip tires, VX Slams or Bags at −4.5 in, and the lightest seat if you're over the weight.

### Fixed
- In the garage, the car search dropdown was hidden behind the Stats card.

## [v4.0.0] – December 9, 2026
*One app: presets, garage, tune and race*

### New
- **One app instead of two pages.** Presets, Garage, Tune and Race share one car, so a build flows straight into the tuner and the race with no hand-off. Your car, class and predicted time stay visible in a bar at the top. On phones the sections are tabs along the bottom.
- **Presets:** one-click builds that set up the car, parts, boost, tune and driving settings.
  - **Proven tunes:** the ¼-mile world-record build plus 20+ tunes from the official PCR Discord tuning forum, with their real times and credit to their authors.
  - The quickest build in every class (A–X) for the ¼, ½ and 1 mile.
  - Budget tournament setups from the Discord and glitch-tuned tournament cars, budget builds from $250K to $10M, and top-speed builds including a 400 mph drafting car.
- **Garage:** your car on a lift using the game's own sprite, with stat bars, class and dyno. Searchable car and part lists show sprites, there's a dyno-numbers mode for any car, and saved builds and share links work as before.
- **Race replay:** watch your run against the world record or your other setup. **How to drive it** lists the burnout, launch control RPM, nitrous timing and every shift point for the run.
- **Drafting:** a top-speed option for street runs behind another car. The game adds up to +0.8 to the drag factor, and **400 mph is its hard speed cap**.
- The car naming page is gone now that every car is named.

### Model
- **Launch fixed against real video:** wheelspin costs speed, not distance. After the kick, speed holds for a few frames and drive builds back over about 10 frames, matching two frame-by-frame videos including the 5.796 s ¼-mile record. Low-grip cars take proportionally longer to hook up.
- **Ride height** is set to −4.5 in by default in builds (any lower and the car scrapes). It raises the aero ceiling and matches the record car's class (1158) and 266 mph garage speed exactly.
- **Weight factor only once traction hooks up** (decoded rule, now confirmed): heavy cars were 0.2–0.4 s too slow before.
- Validation: 12 real runs at 0.08 s RMS, and 20 community personal bests on 11 cars at 0.13 s RMS.
- Respects the game's intake rule: heavy intakes (scoops, barrels) only fit with a supercharger.

### Docs
- **Driving guides** (quick and complete): burnout, staging, nitrous, launch control, shifting, gearing, building, tournaments and drafting.
- **Tournament opponents decoded:** a copy of your car with perfect traction, a per-round power roll (up to +3% in a Pro final) and differently clamped gears, which is how glitch tunes work.
- World-record run speed trace in `docs/runs/`.

---

## [v3.3.0] – December 6, 2026
*Your build, saved builds, target class, launch control*

### New
- **Your build** on the planner: searchable fields for the car and every part, boost and gear tune, plus parts you own. Shows garage HP, dyno, class, weight and predicted time. Share links carry the whole build and tune
- **Saved builds**: name a build and keep it in your browser to load, share or delete later
- **Planner uses what you own**: owned parts can count as free, or the search can use only owned parts. **Use as my build** loads a result back into Your build
- **Target class**: pick a class (A to X) and get the quickest build that stays in it. Class letters and icons come from the game (each letter covers 100 class points)
- **Launch control setting**: the tuner and planner show what RPM to set launch control to, or say to launch off the rev limiter when that's quicker

### Fixes
- Class-capped searches returned no builds; weaker parts are now kept as candidates under a class cap
- Duplicate results removed

### Look
- Cleaner, more consistent styling on both pages; dark-themed form controls

### Docs
- `docs/PCR-physics-reference.md`: a complete technical reference of the race physics decoded from the game
- Validation section updated with an independent 1-mile check (19.426 s predicted, 19.421 s real)

---

## [v3.2.0] – December 5, 2026
*Build planner, full car and parts database, community car naming*

### New
- **Build planner** (`planner.html`): searches every car and performance part for the quickest build on a track, under restrictions (budget, region, drivetrain, class, weight, shop-only, stock engine, no nitrous, induction type). Each result includes a gear tune and opens in the tuner
- **Car and parts database** (`data/pcr-db.json`): 189 cars with race stats, dealership region and price, plus every engine, turbo, supercharger, intercooler, intake, piston, exhaust, nitrous, ECU and tire, all read from the game's code
- **Car naming page** (`names.html`): click a car sprite to name it and send suggestions as a GitHub issue; 87 cars named so far

### Model
- **Fixed: cars start 745 units down the track** (the game never resets the start position). ¼ mile is really 14,255 units. This removes a 0.24 s slow bias; average error over 12 real runs is now about 0.08 s
- Boost is entered and shown the way the game shows it (internal psi − 3); garage HP and class formulas match the game exactly
- Engine power can be built from parts (VTEC engines and big-turbo lag included)
- Races use the car's base grip; the tuner's grip field should exclude tire grip

### Docs
- Findings on cars and parts: HP/rev/weight composition, the 2,500 lb weight cap, tires not affecting launch grip, VTEC, class formula, and dealership-card stat mismatches

---

## [v3.1.0] – December 5, 2026
*Model checked against real runs: nitrous, traction and turbo fixes, better auto tune*

### Model
- **Nitrous**: 1 s boot delay, shot ramp-in and duration from the game code; can be hit before the green
- **Wheelspin speed loss** and the corrected traction rules (the 2.5 effective-1st-gear rule applies in every gear)
- **Turbo spool fix**: boost only bleeds off below 1,500 RPM, so it rebuilds quickly after shifts
- Launch push cleared on reaching 2nd, as in the game
- Average error about 0.1 s across 11 real runs; sub-0.1 s accuracy is still in progress

### Tuner
- **Best tune for track** now searches all six ratios and the final drive with random restarts. It found the quickest real run of testing (6.113 s)
- New inputs: grip, drivetrain, burnout, shift speed, nitrous size and timing
- Export includes every car and race setting

### Docs
- New `docs/decompile-findings.md`: reaction time (sub-0.034 readouts are random; the timer starts at the green), launch kick, burnout, nitrous, traction, turbo and validation results

---

## [v3.0.0] – December 5, 2026
*Full rework: the game's real physics, track-aware tuning, mobile-first design*

### Major features
- **Game-accurate model**: RPM, speed, final drive, power curve, drag and weight now use Pixel Car Racer's own formulas (see `docs/GAME_PHYSICS.md`). Tire diameter has been removed because the game doesn't use one.
- **Race simulator**: runs ¼ mile, ½ mile, 1 mile and top speed at the game's 30 fps, predicting the time and the speed at the line
- **⚡ Best tune for track**: searches 1st gear, gear spacing and final drive for the quickest run
- **Best final drive**: searches the quickest final drive for your ratios
- **Launch & traction model**: the clutch-drop kick, tire heat (burnout), grip, AWD and wheelspin recovery, all from the game's code
- **Shift timing**: a minimum time in each gear, so suggested tunes are drivable by a human
- **Target speed**: set the FD so top gear reaches a chosen speed at the shift RPM
- **Run charts**: RPM vs speed with the power band shaded, and speed vs time with Setup B overlaid

### Enhancements
- Mobile-first layout with a live result bar on phones
- ± steppers (hold to repeat) that match the game's 0.01 tuning steps; slider ranges match the game (gears 0–4, FD 0–5)
- Auto spacing uses the game's RPM model, so every shift lands where you set it
- Warnings for an FD past 5.31 (no effect), hitting the limiter before the line, and finishing in a lower gear
- Share links, saved inputs, MPH/KM/H, `.txt` export with shift times

### Fixes from v2
- Toggling a gear or compatibility mode no longer resets your ratios
- Typed RPMs are no longer snapped to the slider's 50 RPM steps

### Other
- v2 is kept as `PCRGearTunerv2.0.html` for other games (tire-diameter mode, up to 10 gears)

---

## [v2.0.0] – November 10, 2025
*Major release: multi-game support and full customization*

### Major features
- **Compatibility mode**: adds 7th–10th gears for other racing games; raises the final drive max to `6.00` and the RPM max to `15,000`
- **Tire diameter calculator**: enter RPM, speed and ratios to calculate tire size, then apply it with one click
- **Settings panel**: MPH/KM/H, inches/cm, and custom colors and fonts

### Enhancements
- Unit labels switch with the selected units
- Gears can be enabled or disabled in Setup A
- Export includes units and gear suffixes
- Auto progression skips disabled gears

### Code
- Modular gear system with `rebuildGears()`
- Unit-aware physics engine
- Default ratios extended to 10 gears
