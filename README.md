# PCR Gear Tuner

A gear tuner for *Pixel Car Racer*, built on the game's own drivetrain math. Pick a track and it works out your gearing, predicts your time and trap speed, and shows every shift before you race.

**[Open the tuner →](https://upex-yes.github.io/PCR-Gear-Tuner/)** Works on phones and desktop.

## What's new in v3

* **Real game physics.** RPM, speed, final drive, power curve and drag all use the formulas from the game itself. Tire diameter is gone because PCR doesn't use one. See [docs/GAME_PHYSICS.md](docs/GAME_PHYSICS.md).
* **Track-aware tuning.** Choose ¼ mile, ½ mile, 1 mile or top speed. The tuner predicts your time and the speed you'll cross the line at.
* **⚡ Best tune for track** searches 1st gear, gear spacing and final drive for the quickest run.
* **Launch control setting.** The tuner and planner tell you what RPM to set launch control to for your tune (or that you're better off launching from the rev limiter).
* **Best final drive** keeps your ratios and finds the quickest final drive for the track.
* **Target speed** sets the final drive so top gear tops out at a speed you choose.
* **Run chart.** See RPM vs speed (the shift "sawtooth" over your power band) or speed vs time, with Setup B overlaid.
* **A/B setups**, share links, export to `.txt`, and your inputs are saved between visits.
* **Built for phones**, with big touch controls and a live result bar.

## Quick start

1. **Dyno your car in-game.** Note the **rev limiter** (where the needle settles) and **peak HP**. Take **weight** and **grip** from the garage stats. If you're running a turbo, add the boost. Set whether you do a burnout and how quickly you shift.
2. Check the chip that says *Model peak HP @ … rpm*. It should land near the peak RPM your dyno showed.
3. **Pick a track** and tap **⚡ Best tune for track**.
4. Enter the ratios on the game's tuning screen.

Want more control? Use **Auto spacing**. Set 1st gear plus the RPM you shift from and the RPM you want to land at, and every shift will land in the same place. Or switch to **Manual** and set each gear yourself.

## Build planner

**[Find the best build →](https://upex-yes.github.io/PCR-Gear-Tuner/planner.html)**

**Your build:** type your car and each part (every field is searchable), set boost and your gear tune, and see garage HP, class, dyno and predicted time. **Share build** gives a link that loads the whole build and tune for someone else. **Open in tuner** sends it over for fine-tuning. Add other parts you own too.

**Find a better build** searches every car and performance part in the game (all read from the game's code: 189 cars, 16 engines, 26 turbos and superchargers, and every bolt-on) for the quickest build on a track. It can stick to your car, count parts you own as free, or use only parts you own. Add restrictions like a budget, a dealership region, a drivetrain, a class limit, shop parts only, or keeping the stock engine. Pick a **target class** (A through X) to get the quickest build that stays in that class. Each result comes with its own gear tune. **Use as my build** loads it back into Your build. **Save build** keeps named builds in your browser to come back to.

## Help name the cars

Pixel Car Racer never names its cars, so they're identified by number. **[Name the cars →](https://upex-yes.github.io/PCR-Gear-Tuner/names.html)**: click a car, type what it is, and send your suggestions as a GitHub issue. Accepted names show up in the planner.

## A few things the game's code reveals

* MPH = (RPM − 1300) ÷ (45 × ratio × (FD + 0.01)/3.55)
* A final drive above **5.31** does nothing. The game caps its effect.
* Holding the throttle adds about 500 RPM. That's why the needle dips a little more than expected right after a shift.
* HP starts tapering at 87% of the rev limiter.
* Acceleration is multiplied by the gear ratio and fades as you approach the car's aero ceiling. Lighter cars (under 3,000 lbs) get up to a 1.2× boost.
* **Reaction times under 0.034 are random.** Launch on the first frame and the game shows a made-up number from 0 to 0.033. The ET timer starts at the green, so a late launch is in your time.
* **Hit nitrous before the green.** It has a 1-second boot delay that counts down while you're staged.

More in [docs/decompile-findings.md](docs/decompile-findings.md).

## Accuracy

The simulator steps through the race at the game's 30 frames per second, using the game's own acceleration, limiter, shift bog, wheelspin and launch logic. That includes the clutch-drop "kick", which can put a high-power car at 60+ mph on the first frame. It also models nitrous, turbo spool and the speed lost to wheelspin, and assumes you shift no faster than the time you set.

Tested against 12 real runs (including a frame-by-frame video) on a 3,600 hp Karmann Ghia, predictions average about **0.08 s** off with no bias. **Getting accuracy under 0.05 s is still in progress.** If yours are off, please [open an issue](https://github.com/upex-yes/PCR-Gear-Tuner/issues) with your dyno numbers, tune and real time.

**Tip for fast cars:** the launch kick doesn't depend on the gear, so a short 1st gear that tops out below the kick speed just hits the limiter. Tall 1st gears win.

## Other games

v3 is tuned specifically for Pixel Car Racer. The previous multi-game version, with tire diameter and up to 10 gears, is still here: **[Classic v2](https://upex-yes.github.io/PCR-Gear-Tuner/PCRGearTunerv2.0.html)**.

## Files

| File | What it is |
|---|---|
| `index.html` | The tuner (v3) |
| `physics.js` | Game model and race simulator (also works in Node) |
| `planner.html`, `planner.js` | Build planner |
| `names.html` | Car naming page |
| `data/pcr-db.json` | Every car and performance part, read from the game's code |
| `data/car-names.json` | Community car names, by car number |
| `assets/cars/` | Car body sprites (© Studio Furukawa) |
| `docs/GAME_PHYSICS.md` | The formulas, explained |
| `docs/decompile-findings.md` | What the game's code revealed (reaction time, launch, nitrous, traction, turbo) and how it was checked against real runs |
| `PCRGearTunerv2.0.html`, `PCRGearTunerv1.0.html` | Older versions |
| `PCR.xlsx` | The original spreadsheet prototype |

*Not affiliated with Studio Furukawa. Pixel Car Racer is their game. The car sprites in `assets/cars/` are their art, included only so players can identify cars. They will be removed on request.*
