# Pixel Car Racer: drag technique, the complete guide

Everything we know about driving a PCR drag race fast: launching, shifting, nitrous, gearing, building the car, and tournaments. It comes from three sources, marked throughout:

- **[code]**: read from the game's own code (see [decompile-findings.md](decompile-findings.md) and the [physics reference](PCR-physics-reference.md)).
- **[runs]**: measured in the real game: scripted, frame-perfect runs of 48 builds with every internal variable logged each frame, plus videos of a 6.048 s run and the 5.796 s ¼-mile world record.
- **[model]**: what the tuner's race model predicts. It's checked against those runs, but it's a prediction.

Short on time? Read the [quick guide](TECHNIQUE-QUICK.md).

---

## 1. Before the green

### Burnout (2WD): land on the green line at the green
- **The TIRE HEAT bar is a straight 0–275 scale, and its green line (with the small red marker above it) is exactly 180.** That's the best launch grip. The fill turns orange around 200 and red from about 240. **[runs, measured from screenshots]**
- **Aim to have the fill on the green line when the lights drop.** Tires hotter than 180 launch with less grip, and so do colder ones: the grip factor is `1 − |heat − 180| / 180`. **[code, runs]**
- **Burning into the red costs time.** Same car, same everything, only the burnout changed: **[runs, 2 builds]**

  | Heat at the green | Golf Mk1 (1,222 hp) | Subaru R-2 (122 hp) |
  |---|---|---|
  | 161–164 (too cold) | | +0.062 s |
  | 181–185 | 7.116 s | 9.817 s |
  | 186–194 | +0.009 s | +0.015 s |
  | 203–209 | +0.048 s | +0.078 s |
  | 214 | +0.085 s | |
  | 224 | +0.124 s | |

  That's roughly **0.03 s per 10 heat away from 180** on these cars. Stronger cars lose less (the model says 0.01–0.02 s at 200–210).
- **When to let go:** heat keeps climbing for a moment after you let off, then cools about 0.2–0.25 per frame (6–8 per second). The countdown takes at least 4.3 s after both cars stop, so let go around the orange, not the red. On the Golf, letting go at 200 landed at 184.5 at the green; letting go at 215 landed at 194. If the other car is still doing its burnout, you'll wait longer and cool more. **[runs]**
- The launch kick itself doesn't drop above 180; only the grip does. Cold tires (heat 86) cut the kick to about 58%. **[runs]**

### AWD: no burnout, so neutral launch
- **AWD cars can't do a burnout.** Gas in the box just launches the car, and holding the brake does nothing. **[runs]**
- So AWD drivers **neutral launch**: shift down into N during the countdown, hold the throttle on the limiter, then shift into 1st on the green *keeping the throttle down*. That launch **ignores tire heat**. **[runs]**
- On the Nismo, a cold clutch launch ran 6.48 s and a neutral launch ran 6.195 s. **[runs]** The game's code sets the tire heat factor to 1 for `"AWD"`, but its drivetrain strings are lower case (`"awd"`), so that line likely never fires: an AWD clutch drop gets the cold-tire kick. The model follows the runs (6.50 s against 6.16 s).
- On a 2WD car a clutch drop after a good burnout beats a neutral drop, by about 0.01–0.04 s in the model. The tuner's *Launch method* setting picks for you by drivetrain.

### The countdown
- The staging countdown starts when **both** cars have finished their burnouts and stopped. The green comes **129 frames (4.3 s)** later, every time. **[runs]**
- The AI's burnout is a random length, so sometimes you wait for it. That's why your tires can be a few degrees cooler or hotter from race to race.

### Staging (2WD): clutch in, throttle down
- Hold the clutch (**C**) in and the throttle down, so the revs sit on your launch control setting. Drop the clutch on the green. **[runs]**
- Releasing the clutch cuts boost to 60% for a moment. A neutral drop cuts it to 24%. **[runs]**

### Hit nitrous early
- Nitrous has a **1-second boot** (30 frames) after you press it, and then the shot eases in. Both happen **while you're staged**. **[code, runs]**
- Press it about **1.7 s before the green** (about a second into the countdown) and a 250 shot is already making about 228 hp when the lights drop. **[runs]**
- That matters more than it sounds: the launch kick is computed **with the nitrous included**. On a 65 hp class C car with a 250 shot, nitrous is most of the launch. **[runs]**
- The tank still drains from the moment the shot flows: it lasts `round(shot × 0.75) + 90` frames, at most 10 s. A 250 shot lasts 9.2 s. **[code]**

---

## 2. The launch

### The kick
On the launch frame the car gets the kick and nothing else: **[code, runs]**

`kick = hp × min(round(RPM / 200), 40)`

- `hp` is the engine's drive that frame **with the pre-green nitrous included**, at the RPM you were sitting at.
- **It doesn't depend on the gear.** A max-parts LT5 car is at 73 mph on the first frame whatever 1st gear you run; a 235 hp kei car gets 2.7 mph.
- **`round(RPM / 200)` stops growing at 7,900–8,000 RPM.** Above that, only the engine's drive at that RPM matters.
- Launch control makes the revs bounce (for example 8,200–8,600). The kick uses wherever the bounce happened to be on the frame before the green.
- A neutral drop lands its kick one frame later (the shift into 1st takes the green frame), and it isn't reduced by cold tires. **[runs]**

### Launch control: what to set it to
- **Only the +2STEP and FLUX ECUs have launch control.** **[code]**
- **Aim the clutch drop at your engine's power peak, not the redline.** The kick is the engine's output at the drop × `round(RPM / 200)`, and that multiplier stops growing at about 7,900 RPM, so above that only power matters. The LT5 peaks around 8,200 RPM: on the record build, launch control at 8,700 beat 9,300 by **0.031 s** in the game (kick 36.5 against 35.2). **[code, runs]**
- **The setting moves in 100 RPM steps** (8,550 isn't possible), and the tuner only recommends multiples of 100. **[game]**
- **Launch control cycles through three RPMs 200 apart** (for example 8,600 → 8,400 → 8,200 → 8,600…), so you drop somewhere 0–400 RPM below your setting depending on timing. That's why the tuner's number sits about 300 above the RPM it aims for. **[runs]**
- The tuner shows the best setting for your build and tune. **Re-check it after changing your gearing**: on the record build a taller 1st moved the best setting from 9,300 to about 8,600. **[model]**

### What happens after the kick
- **Wheelspin costs ground, not just speed.** Each frame the car moves `speed × current_car_xpos × no_traction`. Right after the kick both are well under 1, so the car covers only part of its speed. **[code, runs]**
- Grip (`no_traction`) recovers **+0.07 per frame on AWD cars, or when 1st gear's effective ratio is under 2.5**, and only +0.02 per frame otherwise. A short (numerically high) 1st gear on a 2WD car therefore hooks up slower. **[runs, 48 builds]**
- From **3rd gear on**, traction snaps to full within a few frames. **[code, runs]**
- Dropping the clutch also resets the throttle RPM, which climbs back over the next few frames. **[runs]**

### Tested: starting in 3rd, and skipping 2nd
Since traction snaps to full from 3rd gear on, could you skip the wheelspin by launching in 3rd? We tested it.
- **You can start in 3rd.** Upshift twice after the burnout, then stage and launch as usual. The game keeps 3rd through staging. **[runs]**
- **You get perfect grip from the first frame, but no launch kick.** The kick only happens in 1st. In 3rd the revs fall to idle (800 RPM) when the clutch drops and the car pulls away from a standstill. **[runs]**
- **It only pays off on the weakest cars, and never beats a normal tune.** With the same four ratios, launched from 1st and from 3rd (shifting at the limiter): **[runs, 7 builds]**

  | Build | From 1st | From 3rd |
  |---|---|---|
  | Daihatsu Move (class A) | 11.948 | 11.858 (−0.090) |
  | Subaru R-2 (class B) | 10.133 | 10.093 (−0.040) |
  | Karmann Ghia (class C) | 9.166 | 9.277 (+0.111) |
  | Civic CRX (class D) | 8.383 | 8.602 (+0.219) |
  | Golf Mk1 (Semi-Pro tournament build) | 7.220 | 7.814 (+0.594) |
  | Peugeot 205 (world record build) | 6.039 | 6.967 (+0.928) |
  | Karmann Ghia (Pro League tournament build) | 6.023 | 7.573 (+1.550) |

  Starting in 3rd also leaves you only four gears (3rd to 6th). The two builds it helped run 11.511 and 9.850 with their normal six-speed tunes, well ahead of their best from 3rd.
- **Skipping 2nd (1st, then straight through 2nd into 3rd) is slower on every build.** By the time you leave 1st, most of the wheelspin is over, and only the `current_car_xpos` part of grip snaps in 3rd: `no_traction` keeps recovering at its usual rate. The extra shift (a frame with no drive, plus its speed loss) costs more. The model puts it at +0.008 to +0.55 s across all 48 ¼-mile presets. **[model]**

### Reaction time
- **The race timer starts at the green, not when you move.** A late launch is in your time. **[code]**
- **Any reaction shown under 0.034 is a random number.** If you launch on the very first frame, the game displays `random_range(0, 0.033)`. Every other value is a whole number of frames (0.033 s each). **[code]**

---

## 3. Shifting

### Paddles, not the clutch
- **Paddle upshift:** boost is cut to 10% and has to rebuild, about 1.4–1.7 psi per frame. **[code, runs]**
- **Clutch shift:** boost × 0.4 on press, then × 0.6 on release (24% kept). You're also in neutral, with no drive, for as long as the clutch is held. **[code]**
- **No clutch is the standard technique**, and the model assumes it.

### A shift only costs you if it touches the limiter
- **Shift before the RPM reaches the limiter and you lose nothing:** the car keeps its drive through the shift frame. **Let it touch the limiter and that frame has no drive at all,** and the car coasts: speed drops by `gear / 30 + 0.05`. Across 673 logged shifts the rule had no exceptions: 421 of 421 shifts from at or over the limiter lost the frame, 0 of 252 from below it did. **[runs]**
- On the record build, shifting at 9,000 instead of at the 9,300 limiter was **0.018 s quicker** in the game. **[runs]**
- **Shifting below about 6,700 RPM bogs the new gear:** its ratio drops by up to 0.3, then recovers by half each frame. **[code, runs]**

### When to shift: just before the limiter, never at it
- **There's no "perfect shift" bonus anywhere in the code.** The shift light only means you're within 200 RPM of the limiter. **[code]**
- **Shift on the frame before the RPM would reach the limiter.** Touching it costs a frame of drive (above), so "at the limiter" is a frame late. A couple of hundred RPM early costs almost nothing; a frame late costs speed on every shift. **[runs]**
- In the tuner, "Best" shift mode does this for you: it shifts the frame before the limiter, or earlier if the next gear pulls harder. The gear table's **Shift @** column shows where. **[model]**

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

- **Fit VX Slams or VX Bags and lower the car to about −4.5 in.** Two separate effects: **[code, runs, community]**
  - **Class:** +8 comes from the suspension *part*. The class uses how far the part can drop the car (5 in for Slams, 5.5 for Bags), capped at 4 in, so either gives the full +8 and stock springs give 0. **Moving the ride-height slider doesn't change class at all** (checked in the game).
  - **Top speed:** the slider raises the aero ceiling as you lower the car, up to 4 in. **Lower than −4.5 in, the car scrapes and slows down.**
  - The world-record car's class 1158 and 266 mph garage speed are both matched this way.
- **Weight under about 2,140 lbs gains nothing more.** The weight factor, `clamp(3000 / weight × 0.5 + 0.5, 0.5, 1.2)`, reaches its 1.2× cap at 2,143 lbs. **[code]**
- **Tires don't change launch grip.** Races use the car's base grip; tire grip only raises the garage stat and the class. **[code]**
- **The engine's listed weight is never added.** Swapping in a big engine costs nothing in weight. **[code]**
- **Heavy intakes need a supercharger or a gem turbo.** Any intake weighing 14 lbs or more (all the scoops and barrels) only fits with a part of 55 lbs or less in the turbo slot: the superchargers and the 20 lb Reddy gem turbos (T60D Diamond, T60E Black Gem, T60AD Ruby). The game greys out the equip button otherwise. **[code, confirmed by the community max-parts list]**
- **Big turbos (100 lbs or more) lag** below about 4,700 RPM. Superchargers and small turbos don't. **[code]**
- **Boost is shown as psi − 3.** "31 psi" in the garage is 34 internally. **[code, verified on the dyno]**
- **Front-wheel drive isn't a handicap.** The ¼-mile record is a front-wheel-drive Peugeot 205 GTI, and the planner's best 205 build is within about 0.01 s of its best ¼-mile build overall (a Karmann Ghia). **[runs, model]**
- The build planner searches every car and part for your track, budget and class.

---

## 6. Tournaments

Tournaments are always **¼ mile**, and **your class decides which one you can enter**: **Light Cup** is for classes A–D, **Semi-Pro Kings** for F, S, R and R1, and **Pro League** for R2 and X. They don't race you against a fixed opponent. **The opponent is built from your own car.** **[code]**

### What the opponent copies from you
| Copied | Different |
|---|---|
| Engine and bolt-on HP | Power × (1 + a random roll each round) |
| Boost, turbo type, nitrous | Its launch: its own random burnout sets its kick (88–100%), and it reacts **0–4 frames** after the green |
| Rev limiter, displacement, weight | Shifting: it arms a shift at your limiter − 500, then waits a rolled number of frames (table below), and shifts **instantly** (no lost frame) |
| Grip and wheelspin | At the limiter it **bounces** (drops 300 RPM and keeps pulling) instead of sitting there |
| Gearing | Same ratios, but with **different limits** (below) |
| **Not copied: its looks** | A **random car with your drivetrain**. Light Cup uses a smaller pool (12 RWD, 5 AWD, 13 FWD cars); the other leagues 55 RWD, 16 AWD, 19 FWD. Only the looks change: the performance is always yours. |

Measured in real Pro tournament rounds with every frame of the opponent logged: **[runs]**
- **Both of you are timed from the green, but its position is rounded up every frame** (`ceil`, in the game's own code). That gains it about 150 units over a quarter mile, roughly **2 frames (0.067 s)**, so you can cross the line first and still lose. Its reaction delay counts against it. This rule reproduces the game's displayed opponent times within 0.002 s in three logged rounds. **[code, runs]** That happened in our test final: 6.361 against its 6.312 on the board, though it physically crossed later.
- It hits nitrous before the green too (about 246 of a 250 shot at launch).

### The power roll
Each round, the opponent's power is multiplied by `1 + r`, with r rolled once per round: **[code]**

| Tournament | Quarterfinal | Semifinal | Final |
|---|---|---|---|
| Light Cup (A–D) | −30% to 0% | −25% to +1% | −20% to +2% |
| Semi-Pro Kings (F–R1) | −25% to −5% | −15% to 0% | −9% to +2% |
| Pro League (R2, X) | −19% to −9% | −10% to 0% | −6% to +3% |

Early rounds are easy, but **a Pro League final can give the opponent 3% more power than you.**

The game also rolls how late it reacts and how long it waits to shift (each shift then adds another 0–3 frames): **[code]**

| Tournament | Quarterfinal | Semifinal | Final |
|---|---|---|---|
| Light Cup | react 1–4, shift wait 2–8 | react 1–3, shift wait 1–7 | react 0–2, shift wait 0–5 |
| Semi-Pro Kings | react 1–3, shift wait 4–7 | react 1–3, shift wait 0–5 | react 0–2, shift wait 0–3 |
| Pro League | react 1–3, shift wait 0–5 | react 1–3, shift wait 0–4 | react 0–2, shift wait 0–3 |

So finals aren't just more powerful, they're also sharper: the opponent reacts sooner and shifts closer to your limiter.

### Why a fast car can still lose
The opponent is your own car with instant shifts and rounded-up distance (worth about 0.067 s). Late rounds can give it more power than you. A car that runs 6.36 s for you can lose a Pro League final to a copy of itself running 6.31. The tuner's **Tournament odds** card (on the Race page) simulates every round for your exact build and tune.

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
- **The opponent's** 6th is clamped up to an effective 0.25, which is far too tall. When it shifts into 6th (500 RPM before the limiter in 5th), RPM collapses to about 3,000 and it stops accelerating. It drops back to 5th about 20 frames later. **[runs]**
- The same idea works with the final drive. Set it under 2 and the opponent's is raised to 2, making all its gears shorter. It reaches the limiter, and its dead 6th, sooner.

The documented "5.8 tune" for the Karmann Ghia (2.95 / 2.32 / 1.91 / 1.58 / 1.34 / **0**, FD 2.10) has exactly this zeroed 6th.

To build one:
1. Tune 1st–5th normally for your track, so you finish in 5th.
2. Set 6th to the minimum.
3. Check in the tuner that you finish in 5th: the result card shows "Finishes in".

In our logged Pro rounds with a zeroed 6th, the opponent shifted into the dead gear just before the line. A glitch tune helps most when your gearing makes the opponent reach the 5th-gear limiter well before the finish. The Tournament odds card shows the difference for your tune. **[runs, model]**

---

## 7. Top speed and drafting (street)

- **400 mph is the game's hard limit.** Internal speed is clamped at 200 and the HUD doubles it. **[code]**
- Normally drag stops you at the car's aero ceiling (the garage SPEED stat). **Drafting** right behind another car **in the same lane** adds up to +0.8 to the drag factor: the closer you are, the stronger it is (full strength within a few hundred units). **[code]**
- With a full draft the aero ceiling moves to 1.8×, so on a strong car the only things left are **the 400 mph cap and your gearing**. Gear top so it reaches 400 just before the rev limiter. **[code, model]**
- In the tuner: choose **Top speed**, tick **Drafting**, then **Best tune for track**. The Top speed presets include a 400 mph drafting car.

## 8. From the community

Tips and setups from the official PCR Discord tuning forum. The tunes themselves are one-click presets in the app's **Community** tab (the ones with posted times are also under **Proven tunes**), credited to their authors: Cruiser, Sadderslit, mowonkey, Leto, Jort Utility Vehicle, TheLostKingStig, lopniTag, mr._.jr0822, fomahaultcoredemshau and others.

- **The max-parts list** (forum pinned): Reddy T60D (Diamond) turbo, PR X Black intercooler, Hilborn Scoop, VX Concept X pistons, Short Pipe (Hood) exhaust, Demon 250 Shot, SF Type R +VX FLUX ECU, Advan Dragster tires, VX Slams suspension at −4.5 in. Every max-parts tune in the app matches the class in its author's screenshot to within a couple of points; the difference is the suspension part, which varies between players. The 20 lb **Diamond turbo takes the Hilborn Scoop**, which confirms the game's intake rule (heavy intakes need a turbo-slot part of 55 lbs or less).
- **When to swap engines** (forum flowchart): for a ¼ mile, FWD and RWD cars take the **LT5**. For ½ and 1 mile, and for AWD cars, the **F1X**. Don't swap the Hellcat Charger, C7 Corvette, HSV/Chevy SS, Ford GT or LFA (¼ mile), or the R8, RS6, RS7 and R35 (AWD).
- **Launch control at peak torque + 300 rpm** (mowonkey). The app's launch-control number is usually close to that.
- **Neutral launch:** stage in neutral and shift into 1st on the green. Several of the best tunes say "launch in neutral".
- **"5-gear tunes"**: many top tunes zero the 6th gear and finish the ¼ mile in 5th. Never shift into 6th with one.
- **Shallow staging** (discovered by Fast Layne): a staging trick shared in the guides channel. It isn't modelled here yet.
- **Glitch tunes aren't allowed in forum posts** (forum rule 1). The tournament section above explains how they work; it's up to you whether to use one.

## 9. Checking your own runs

- **The tuner's prediction** is for a clean run: burnout to red, clutch launch (neutral for AWD), nitrous 1.7 s early, shifts at the set gap. Scripted runs land within about ±0.05 s of it; hand-driven runs vary a little more. **[runs]**
- **A frame-by-frame video** of a run (the HUD timer and speed) is the best way to find where time goes. Speed vs time from a screen recording can be compared against the tuner's run chart.
- **Leaderboards:** the in-game ½ and 1-mile boards contain impossible times (a 6.033 s ½ mile), probably runs from shorter tracks posted to the wrong board. [Speedrun.com](https://www.speedrun.com/pixel_car_racer) has video-verified records: ¼ mile **5.796 s**, ½ mile **10.101 s**, 1 mile **17.771 s**.
