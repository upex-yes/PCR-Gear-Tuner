# Pixel Car Racer: drag technique, the complete guide

Everything we know about driving a PCR drag race fast: launching, shifting, nitrous, gearing, building the car, and tournaments. It comes from three sources, marked throughout:

- **[code]**: read from the game's own code (see [decompile-findings.md](decompile-findings.md) and the [physics reference](PCR-physics-reference.md)).
- **[runs]**: measured from real runs, including frame-by-frame breakdowns of a 6.048 s run and the 5.796 s ¼-mile world record.
- **[model]**: what the tuner's race model predicts. It's checked against those runs, but it's a prediction.

Short on time? Read the [quick guide](TECHNIQUE-QUICK.md).

---

## 1. Before the green

### Burnout: stop at the green mark
- Launch strength depends on tire heat. It peaks at a heat of exactly 180, the green mark on the TIRE HEAT bar. **[code]**
- Cold tires (60) give **one third** of the launch kick. **[code]**
- **Overheating hurts too:** past 180 the factor falls again (`1 − frac(heat/180)`), so don't keep spinning past the mark. **[code]**
- Heat drops about 0.2 per frame once you stop, so finish the burnout close to the green. **[code]**
- **AWD cars always launch as if the tires were perfect.** They can skip the burnout. **[code]**
- The world-record run stops the burnout right on the green mark. **[runs]**

### Stage in neutral, revving
- Revving in neutral builds boost faster than anywhere else: about three times faster in neutral or 1st above 2,500 RPM. **[code]**
- It also stores a small "launch push" (`RPM / 90,000`), applied for the first 10 frames in 1st. **[code]**
- The world-record run stages at about **8,000 RPM in neutral**, with boost already at the maximum (32 as shown) before the green. **[runs]**

### Hit nitrous before the green
- Nitrous has a **1-second boot** (30 frames) after you press it, and the boot **counts down while you're staged**. **[code]**
- Pressing it about 0.5–1 s before the green means it's flowing right after launch instead of a second into the run. **[code]**
- The shot then ramps in and lasts `round(shot × 0.75) + 90` frames, at most 10 s. A 200 hp shot lasts 8 s, which covers a whole ¼ mile. **[code]**
- The record run has the NOS bar already charging before the green. **[runs]**

---

## 2. The launch

### The kick
When you engage 1st at 5,000 RPM or more, speed jumps instantly: **[code, verified on video]**

`kick = drive(RPM) × min(round(RPM / 200), 40) × tire factor`

- **It doesn't depend on the gear.** A 3,700 hp car is at 64–73 mph on the first frame, whatever 1st gear you run. **[runs]**
- **`round(RPM / 200)` stops growing at 7,900–8,000 RPM.** Above that, only the engine's drive at that RPM matters. Drive peaks below the limiter, because power tapers from 87% of the rev limiter.
- So there's a **best launch RPM**, usually 600–700 RPM below the limiter on high-revving builds. **[model]**

### Launch control: what to set it to
- **Only the +2STEP and FLUX ECUs have launch control.** **[code]**
- With launch control, RPM climbs 400 per frame and drops 600 whenever it reaches the setting, so you actually release a few hundred RPM below the number you set. **[code]**
- The tuner and planner show the best setting for your build and tune. On a 9,300-limiter build it's about **8,600–8,700 RPM**, worth about 0.02–0.03 s over launching off the limiter. **[model]**
- For some builds, launching off the limiter is just as good. The tuner tells you when that's the case.

### What happens after the kick
- In the real game, speed **holds for a few frames after the kick** (the record run even dips from 73 to 59 mph for a frame). Drive then **builds back to full over about 10 frames**. **[runs]**
- **The distance is credited in full:** wheelspin costs speed, not ground covered. **[runs]**
- On weaker cars (under about 1,500 hp) this barely happens. **[model]**

### Reaction time
- **The race timer starts at the green, not when you move.** A late launch is in your time. **[code]**
- **Any reaction shown under 0.034 is a random number.** If you launch on the very first frame, the game displays `random_range(0, 0.033)`. Every other value is a whole number of frames (0.033 s each). **[code]**

---

## 3. Shifting

### Paddles, not the clutch
- **Paddle upshift:** boost is cut to 10% and has to rebuild. **[code]**
- **Clutch shift:** boost × 0.4 on press, then × 0.6 on release (24% kept). You're also in neutral, with no drive, for as long as the clutch is held. **[code]**
- The world-record run uses paddles: on every shift the boost display drops from 32 to about 5, then rebuilds about 1.6 psi per frame. **[runs]**
- **No clutch is the standard technique**, and the model assumes it.

### When to shift: at or near the limiter
- **There's no "perfect shift" bonus anywhere in the code.** The shift light only means you're within 200 RPM of the limiter. **[code]**
- At the limiter there's no drive at all, so don't sit on it. **[code]**
- **Shifting below about 6,700 RPM bogs the new gear:** its ratio drops by up to 0.3, then recovers. **[code]**
- Power tapers from 87% of the rev limiter, but the next gear is also weaker. On almost every build, shifting **at the limiter or the frame before** is quickest. **[model]**
- The record run shifts right at the limiter every time: 81, 134, 162 and 189 mph on a 9,300 limiter. **[runs]**
- In the tuner, "Best" shift mode does this for you. It shifts as soon as the next gear pulls harder, which is usually the limiter.

### Downshifts and limiter tricks
- None help. There's no hidden reward for anything except keeping drive on as long as possible.

---

## 4. Gearing

- **Effective ratio = ratio × (FD + 0.01) / 3.55.** The FD effect stops at about 5.31; higher values do nothing. **[code]**
- **Speed at a given RPM:** MPH = (RPM − 1,300) / (45 × effective ratio), on throttle. **[code]**
- **1st gear:** since the kick doesn't depend on the gear, 1st must reach well above the kick speed. Otherwise the kick just hits the limiter. On ~3,000–3,700 hp cars the quickest **effective 1st is about 1.6–2.2**; the world record runs 2.19. **[runs, model]**
- **Fewer shifts keep more boost.** Every upshift costs boost (above), so evenly spaced gears that finish the ¼ mile in 5th work well. The record car finishes in 5th; its 6th is never used. **[runs]**
- **The 6th gear doesn't matter for a ¼ mile** if you finish in 5th, but it **matters a lot in tournaments** (section 6).
- **Let the tuner find it.** "Best tune for track" searches 1st gear, spacing and FD for your track; "Best final drive" keeps your ratios and finds the FD.

---

## 5. Building the car

- **Ride height maxed.** Ride height raises the aero ceiling (top speed) and adds up to +8 class. The world-record car runs it maxed: class 1158 and a 266 mph garage speed, both matched exactly by the model at maximum ride height. **[code, runs]**
- **Weight under 2,500 lbs gains nothing more.** The weight bonus caps at 1.2× there. **[code]**
- **Tires don't change launch grip.** Races use the car's base grip; tire grip only raises the garage stat and the class. **[code]**
- **The engine's listed weight is never added.** Swapping in a big engine costs nothing in weight. **[code]**
- **Heavy intakes need a supercharger or a gem turbo.** Any intake weighing 14 lbs or more (all the scoops and barrels) only fits with a part of 55 lbs or less in the turbo slot: the superchargers and the 20 lb Reddy gem turbos (T60D Diamond, T60E Black Gem, T60AD Ruby). The game greys out the equip button otherwise. **[code, confirmed by the community max-parts list]**
- **Big turbos (100 lbs or more) lag** below about 4,700 RPM. Superchargers and small turbos don't. **[code]**
- **Boost is shown as psi − 3.** "31 psi" in the garage is 34 internally. **[code, verified on the dyno]**
- **Front-wheel drive isn't a handicap.** The ¼-mile record is a front-wheel-drive Peugeot 205 GTI, and the planner's best ¼-mile build is the same car. **[runs, model]**
- The build planner searches every car and part for your track, budget and class.

---

## 6. Tournaments

Tournaments are always **¼ mile**. They don't race you against a fixed opponent. **The opponent is built from your own car.** **[code]**

### What the opponent copies from you
| Copied | Not copied |
|---|---|
| Engine and bolt-on HP | Your wheelspin: **the opponent has perfect traction** |
| Boost, turbo type, nitrous | Your shifting: it shifts 500 RPM before your limiter, with random delays |
| Rev limiter, displacement, weight | Your exact gearing: it copies your ratios with **different limits** (below) |

### The power roll
Each round, the opponent's power is multiplied by `1 + r`, with r rolled once per round: **[code]**

| Tournament | Quarterfinal | Semifinal | Final |
|---|---|---|---|
| Light | −30% to 0% | −25% to +1% | −20% to +2% |
| King | −25% to −5% | −15% to 0% | −9% to +2% |
| Pro | −19% to −9% | −10% to 0% | −6% to +3% |

Early rounds are easy, but **a Pro final can give the opponent 3% more power than you.**

### Why a fast car can still lose
Your car is quick partly because you launch it well. The opponent has **the same power and weight with no wheelspin at all**, so your launch losses are exactly what it doesn't have. A car that runs 6.0 s for you can still lose to a copy of itself. Gearing for your own launch doesn't help here; gearing against the opponent does.

### How the opponent's gearing differs
The opponent copies your ratios and FD, but clamps them: **[code]**

| | Your car | Tournament opponent |
|---|---|---|
| Final drive | 0.5 – 8 | **2 – 6** |
| 1st (effective) | at least 0.5 | **at least 2** |
| 2nd | at least 0.25 | **at least 1.5** |
| 3rd | at least 0.05 | **at least 1** |
| 4th | at least 0.01 | **at least 0.75** (max 5) |
| 5th | at least 0.01 | **at least 0.5** (max 5) |
| 6th | at least 0.01 | **at least 0.25** (max 5) |

**The opponent uses all six gears; you don't have to.**

### Glitch tunes: how they work
A "glitch tune" sets **6th gear to (nearly) zero**:
- **You** finish the ¼ mile in 5th and never touch 6th.
- **The opponent's** 6th is clamped up to an effective 0.25, which is far too tall. When it shifts into 6th (500 RPM before the limiter in 5th), RPM collapses and it stops accelerating.
- The same idea works with the final drive. Set it under 2 and the opponent's is raised to 2, making all its gears shorter. It reaches the limiter, and its dead 6th, sooner.

The documented "5.8 tune" for the Karmann Ghia (2.95 / 2.32 / 1.91 / 1.58 / 1.34 / **0**, FD 2.10) has exactly this zeroed 6th.

To build one:
1. Tune 1st–5th normally for your track, so you finish in 5th.
2. Set 6th to the minimum.
3. Check in the tuner that you finish in 5th: the result card shows "Finishes in".

These rules are read from the code but not yet timed in a real tournament. If you try one, the round-by-round results would be worth sharing.

---

## 7. Top speed and drafting (street)

- **400 mph is the game's hard limit.** Internal speed is clamped at 200 and the HUD doubles it. **[code]**
- Normally drag stops you at the car's aero ceiling (the garage SPEED stat). **Drafting** right behind another car **in the same lane** adds up to +0.8 to the drag factor: the closer you are, the stronger it is (full strength within a few hundred units). **[code]**
- With a full draft the aero ceiling moves to 1.8×, so on a strong car the only things left are **the 400 mph cap and your gearing**. Gear top so it reaches 400 just before the rev limiter. **[code, model]**
- In the tuner: choose **Top speed**, tick **Drafting**, then **Best tune for track**. The Top speed presets include a 400 mph drafting car.

## 8. From the community

Tips and setups from the official PCR Discord tuning forum. The tunes themselves are one-click presets in the app's **Proven tunes** tab, credited to their authors (Cruiser, Sadderslit, mowonkey, Leto, fomahaultcoredemshau and others).

- **The max-parts list** (forum pinned): Reddy T60D (Diamond) turbo, PR X Black intercooler, Hilborn Scoop, VX Concept X pistons, Short Pipe (Hood) exhaust, Demon 250 Shot, SF Type R +VX FLUX ECU, Advan Dragster tires, VX Slams suspension at −4.5 in. Every max-parts tune in the app reproduces the class shown in its author's screenshot. The 20 lb **Diamond turbo takes the Hilborn Scoop**, which confirms the game's intake rule (heavy intakes need a turbo-slot part of 55 lbs or less).
- **When to swap engines** (forum flowchart): for a ¼ mile, FWD and RWD cars take the **LT5**. For ½ and 1 mile, and for AWD cars, the **F1X**. Don't swap the Hellcat Charger, C7 Corvette, HSV/Chevy SS, Ford GT or LFA (¼ mile), or the R8, RS6, RS7 and R35 (AWD).
- **Launch control at peak torque + 300 rpm** (mowonkey). The app's launch-control number is usually close to that.
- **Neutral launch:** stage in neutral and shift into 1st on the green. Several of the best tunes say "launch in neutral".
- **"5-gear tunes"**: many top tunes zero the 6th gear and finish the ¼ mile in 5th. Never shift into 6th with one.
- **Shallow staging** (discovered by Fast Layne): a staging trick shared in the guides channel. It isn't modelled here yet.
- **Glitch tunes aren't allowed in forum posts** (forum rule 1). The tournament section above explains how they work; it's up to you whether to use one.

## 9. Checking your own runs

- **The tuner's prediction** is for a clean run: perfect burnout, instant launch, shifts at the set gap. Your times will vary by about ±0.07 s run to run. **[runs]**
- **A frame-by-frame video** of a run (the HUD timer and speed) is the best way to find where time goes. Speed vs time from a screen recording can be compared against the tuner's run chart.
- **Leaderboards:** the in-game ½ and 1-mile boards contain impossible times (a 6.033 s ½ mile), probably runs from shorter tracks posted to the wrong board. [Speedrun.com](https://www.speedrun.com/pixel_car_racer) has video-verified records: ¼ mile **5.796 s**, ½ mile **10.101 s**, 1 mile **17.771 s**.
