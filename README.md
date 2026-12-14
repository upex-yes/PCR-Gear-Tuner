# PCR Tuner

Build, tune and race your *Pixel Car Racer* car with the game's own physics. Pick a proven build in one click, put your own car together from real parts, tune the gears, and watch a replay against the world record.

**[Open PCR Tuner →](https://upex-yes.github.io/PCR-Gear-Tuner/)** Works on phones and desktop.

## What's in it

**Presets.** One-click builds that set up everything: car, parts, boost, gear tune and driving settings.
* **Proven tunes:** the ¼-mile world-record build (5.796 s on Speedrun.com) and 20+ tunes from the official PCR Discord tuning forum with their real times.
* **Community:** every build and tune shared by the community, credited to their authors (Cruiser, Sadderslit, mowonkey, Leto and more). Submit your own run from the app.
* **Best per class:** the quickest A through X build for the ¼, ½ and 1 mile.
* **Tournament cars:** a build per class picked for win odds in its league (most glitch-tuned, see below), plus budget tournament setups from the Discord.
* **Budget builds:** shop parts only, car price included, from $250K to $10M.
* **Top speed:** including a drafting setup for the game's 400 mph cap.

**Garage.** Pick any of the 189 cars and see it on the lift, with garage-style stat bars. Fit parts from searchable lists, set boost and suspension, and see class, garage HP, dyno and launch control. Don't know your parts? Switch to **Dyno numbers** and enter what the in-game dyno shows.
* **Find a better build:** searches every car and part for your track, with a target class (A–X), a budget, shop parts only, parts you already own counted as free, and more.
* **Saved builds** stay in your browser, and **Share** gives a link that opens your exact car and tune.

**Tune.** Gear ratios and final drive with **Best tune for track**, **Best final drive**, **Target speed**, auto-spaced gears, and A/B setups. Also your launch (burnout, launch control), nitrous timing, shifting style and drafting. It shows live RPM vs speed and the gear table.

**Race.** The predicted time and trap speed. A **replay** of your run against the world record, your other setup, any preset or any saved build, with a **head-to-head** table. **How to drive it:** burnout, launch control RPM, when to hit nitrous, and every shift point. **Tournament odds** for every round in your class's league (Light Cup A–D, Semi-Pro Kings F–R1, Pro League R2 and X), with and without a glitch 6th. **Rate my run** tells you where your real time went. Plus share links, a **share card image**, save and export.

## Things the game's code reveals

* MPH = (RPM − 1300) ÷ (45 × ratio × (FD + 0.01)/3.55). A final drive above **5.31** does nothing.
* **400 mph is the game's hard speed limit.** Internal speed is clamped at 200 and the HUD doubles it. With a full draft behind another car, drag nearly disappears and only the cap stops you.
* **Tournament opponents are a copy of your own car**: your power, weight, boost, nitrous and gears, with a random power roll each round (up to +3% in a Pro League final) and instant shifts. Your class decides the league: Light Cup A–D, Semi-Pro Kings F–R1, Pro League R2 and X. **Their time counts from their own launch, two frames after the green, so they effectively start 0.067 s ahead.** They raise your near-zero 6th gear to 0.25 and shift into it. That's how **glitch tunes** work.
* **Reaction times under 0.034 are random.** The timer starts at the green, so a late launch is in your time.
* **Hit nitrous about 1.7 s before the green.** Its 1-second delay and ramp-in happen while you're staged, and the launch kick includes it.
* **AWD cars can't do a burnout, so they neutral launch.** Into N during the countdown, into 1st on the green. That launch ignores tire heat.
* **Every shift costs a frame with no drive.** Shifting over the limiter costs a second one.
* **Scoops and other heavy intakes need a supercharger or a 20 lb gem turbo.**

More in the [driving guide](docs/TECHNIQUE.md), the [decompile findings](docs/decompile-findings.md) and the full [physics reference](docs/PCR-physics-reference.md).

## Accuracy

The simulator runs the race at the game's 30 frames per second with the game's own acceleration, limiter, shift frames, turbo spool, nitrous and launch kick.

* **Measured inside the real game (4.1):** the game running in an emulator with every internal variable logged on every frame, driven by a script so each run is identical. On 9 preset builds (235 to 5,700 hp; FWD, RWD and AWD) the model predicts the scripted times with an RMS error of **0.049 s**, and within ±0.02 s when given the exact same inputs.
* **19 community personal bests** from the PCR Discord, 11 cars from a 1,900 lb Ghia to a 5,200 lb Alphard: about **0.11 s** RMS, with the model a little slower than the players' best runs.
* **World records** ([Speedrun.com](https://www.speedrun.com/pixel_car_racer)): the record ¼-mile run was checked frame by frame from its video and is consistent with the game's physics. Our scripted runs of the build reach 5.878 s with its gearing (a taller 1st), launch control near the engine's power peak and shifts just before the limiter; the last 0.08 s is a small, steady speed edge in the recorded run.

If yours are off, please [open an issue](https://github.com/upex-yes/PCR-Gear-Tuner/issues) with your build, tune and real time.

## Driving guides

* **[Quick guide](docs/TECHNIQUE-QUICK.md)**: the essentials on one page.
* **[Complete guide](docs/TECHNIQUE.md)**: burnout, staging, nitrous timing, launch control, shifting, gearing, building, tournaments and drafting.

## Files

| File | What it is |
|---|---|
| `index.html`, `app.css`, `js/` | The app: `js/main.js` is the entry point; one module per page plus `core.js` (state and the model glue) and `router.js` |
| `tests/` | Automated checks, run by GitHub Actions on every pull request (see below) |
| `physics.js` | Game model and race simulator (also works in Node) |
| `planner.js` | Build search over every car and part ([how it works](docs/PLANNER.md)) |
| `data/pcr-db.json` | Every car and performance part, read from the game's code |
| `data/presets.json` | The one-click presets (generated by `scripts/gen-presets.js`) |
| `data/community-tunes.json` | Tunes from the PCR Discord tuning forum, with real times and credits |
| `data/car-names.json` | Car names, by car number |
| `data/runs.js`, `docs/runs/` | Real run speed traces used for validation and the replay ghost |
| `assets/cars/`, `assets/class/` | Car sprites and class icons (© Studio Furukawa) |
| `docs/TECHNIQUE.md`, `docs/TECHNIQUE-QUICK.md` | How to launch, shift, tune and win tournaments |
| `docs/PCR-physics-reference.md` | Full technical reference of the race physics |
| `docs/decompile-findings.md` | What the game's code revealed and how it was checked against real runs |
| `planner.html` | Old address of the build planner; forwards to the Garage |
| `PCRGearTunerv2.0.html`, `PCRGearTunerv1.0.html` | Older multi-game versions |

Community tunes are credited to their authors and come from the official Pixel Car Racer Discord's tuning forum. If you're an author and want your tune removed or credited differently, [open an issue](https://github.com/upex-yes/PCR-Gear-Tuner/issues).

*Not affiliated with Studio Furukawa. Pixel Car Racer is their game. The car sprites and class icons in `assets/` are their art, included only so players can identify cars. They will be removed on request.*

## Tests

Run on every pull request by GitHub Actions (`.github/workflows/tests.yml`), or locally with Node 24+:

* **Physics** (`npm test`, part 1): 61 scripted, frame-perfect runs from the real game (every ¼-mile preset, plus two builds at different tire heats) (logged in an Android emulator, `tests/fixtures/scripted-runs.json` and `heat-runs.json`) are replayed through the race model with their exact inputs. A prediction may not move more than 0.002 s from its recorded value (`tests/fixtures/physics-expected.json`), and must stay within 0.06 s of the real game (RMS under 0.03 s; currently 0.017 s). After a deliberate physics change, re-record with `node tests/physics.test.mjs --update`.
* **Presets** (`npm test`, part 2): every preset's stored time, trap and class must match the model. Regenerate with `npm run presets`.
* **Pages** (`npm run serve`, then `npm run test:pages`): headless Chrome loads seven presets and clicks through every page and the main actions, and everything shown must match `tests/baseline.json`. If a change is meant to alter what the app shows, record a new baseline with `node tests/snapshot.mjs tests/baseline.json`.

Only runs scripted in the game become physics references. Runs submitted from the app are leads to reproduce in the emulator, never test data on their own.
