# Pixel Car Racer: race physics reference

A complete technical write-up of Pixel Car Racer's drag-race physics, decoded from the game's code and checked against real runs. Written for anyone reimplementing or modding the game. Collected by the PCR Gear Tuner project (github.com/upex-yes/PCR-Gear-Tuner).

**Source build:** Android, `com.StudioFurukawa.PixelCarRacer`, manifest version string `1.2.5`. GameMaker Studio 2 (bytecode format 17), compiled with **YYC**. The game logic is native ARM64 in `lib/arm64-v8a/libyoyo.so`, and the assets are in `assets/game.droid`. Function and variable names survived in the binary's dynamic symbols (`gml_Object_<obj>_<Event>_<n>`, `g_VAR_<name>`). The numbers in brackets like `[598]` are **GML source line numbers**, recovered from the YYC stack-trace bookkeeping (`str wN, [sp, #…]` writes of the line number before each statement). They're stable within this build and handy for cross-referencing.

**Confidence tags:**
- **[verified]**: matched against real in-game measurements (dyno, garage, timed runs or a frame-by-frame video).
- **[decoded]**: read from the compiled code, but not independently measured.
- **[uncertain]**: partly decoded. A condition or constant may be wrong; see the note.

No game code or assets are reproduced here. Formulas are written in GML-like pseudocode.

---

## 0. Objects, events and order

| Object/event | Role |
|---|---|
| `ob_car` Create_0 | per-car init (`run_brake = 0.5`, `xpos = 745`, …) |
| `ob_car` **Step_1 (Begin Step)** | smoothing lerps (traction, gas RPM, boost, bog, launch push) |
| `ob_car` **Step_0 (Step)** | everything else: power, acceleration, traction, launch, shifting, RPM |
| `ob_car` Step_2 (End Step) | cosmetic (tire trails) |
| `ob_stage` Step_2 | race timer and finish line |
| `ob_hud` Draw_64 | speedometer, shift light |
| `ob_graph` Draw_64 | dyno |
| `ob_car` Draw_0 | reaction timer |

`ob_car` is object index **12**, which is what `obj12.<var>` cross-object reads use. The player's car uses `global.car_s[global.car_sel][i]` as its saved per-car array (the index map is in §12).

Within a Step, the order relevant to physics is: **power curve → launch push → drag/weight factors → `run_acc` → limiter → velocity update → traction/scrub → distance → (far down) RPM recompute → shifting/bog**. RPM used for power is therefore always **last frame's** RPM.

---

## 1. Time, distance and units

- **Frame rate: 30 fps.** The GEN8 game-speed float is 30.0. **[verified]** The race timer adds exactly 33.333… ms per frame.
- **Speed:** `xspeed` is in track units per frame. **HUD MPH = `abs(round(xspeed * 2))`**, read as `obj12.xspeed` in `ob_hud` Draw_64 `[446]`. **[verified]**
- **Track lengths** (`ob_stage` Create): `track_l[0] = 15000` (¼ mile), `track_l[1] = 30000` (½), `track_l[2] = 60000` (1 mile), indexed by `race_m`. **[decoded]**
- **Start position: `xpos = 745`** (755 for the other lane) in `ob_car` Create, **never reset for drag races**. **[verified]** The effective ¼ mile is therefore 14,255 units. A frame-by-frame video of a 6.048 s run integrated to 14,331 units at the finish line. That's 14,255 + 745, plus the last frame's `xspeed` used by the finish test.
- **Position:** decoded as `[835] xpos += xspeed * current_car_xpos * clamp(no_traction, 0, 1)`, then `[843] x = ceil(xpos)` (or `round(xpos*2)*0.5` in another room mode). **[decoded, but contradicted by real runs]**: both filmed runs get full distance for their speed (§6d), so in practice the traction factors don't reduce distance.
- **Timer** (`ob_stage` Step_2): while `global.go == 1 && global.finish == 0`: `global.timer += 33.333333333333336` `[155]`. The timer starts at the **green light**, not at launch. **[verified]**
- **Finish:** `if (obj12.x + obj12.xspeed >= track_l[race_m])`: `car_offset = track_l[race_m] - obj12.x`, then `global.timer += 33.3333 * clamp(car_offset / obj12.xspeed, 0, 1)` (partial last frame), and `finish = 1` `[159]–[169]`. **[decoded]**

### Reaction time (`ob_car` Draw_0, `[1449]–[1485]`) **[verified]**
```
if (global.go == 1) reaction += 0.0333           // per frame after the green
if (g != 0 && g != 6 && global.press_gas == 1 && reaction_set == 0) {
    if (reaction < 0.0334) reaction = random_range(0, 0.033)   // first-frame launch: random number
    reaction_set = reaction
}
```
A displayed reaction under 0.034 is a random number meaning "instant". Anything else is whole frames. The timer already includes it.

---

## 2. Gearing

```
gear_final = clamp(car_s[51], 0.5, 8)                       // [1562]
fdf        = clamp((gear_final + 0.01) / 3.55, 0.01, 1.5)   // FD above ~5.315 has no effect
gear[1] = clamp(car_s[45] * fdf, 0.5,  6)                    // [1563]
gear[2] = clamp(car_s[46] * fdf, 0.25, 6)
gear[3] = clamp(car_s[47] * fdf, 0.05, 6)
gear[4] = clamp(car_s[48] * fdf, 0.01, 6)
gear[5] = clamp(car_s[49] * fdf, 0.01, 6)
gear[7] = clamp(car_s[50] * fdf, 0.01, 6)                    // 6th gear is index 7
```
**[decoded]**
- **Gear index `g`:** 0 = reverse, 1–5 = forward, **6 = neutral**, **7 = 6th**.
- **Upshift:** `if (g == 5) g = 7 else g += 1`.
- **Tuning sliders** (`draw_bar_options`): ratios 0–4, FD 0–5, in 0.01 steps. Defaults: 3.25 / 1.894 / 1.259 / 0.937 / 0.671 / 0.525, FD 3.55.
- **Dyno** (`ob_graph`): forces `g = 4` and `gear[4] = 1` `[1611]`, with `wheel_spin = 0`.

---

## 3. RPM

```
// [5157]–[5159]  forward gears (g in 1..5 or g == 7), not reverse
RPM = round(xspeed / 2 * gear[g] * 180 + 800 + current_gas_rpm)
// [5167] reverse
RPM = round(xspeed / 1.5 * gear[g] * 180 + 800)
```
**[verified]**: speed at a given RPM matches the game.
- **At steady throttle**, `current_gas_rpm = 500`, so **MPH = (RPM − 1300) / (45 × gear[g])**.
- **Gas RPM** (Begin Step `[44]–[63]`): while `press_gas`, `gas_rpm = 500` and `update_speed_gas = clamp(car_power * 0.0007, 0.2, 0.8)`. Otherwise `gas_rpm = 0`. `current_gas_rpm` approaches `gas_rpm` (see "approach" in §9). Shifts reset both to 0.
- **Neutral revving** `[5473]–[5493]`: in neutral with gas, `RPM += 400` while below `REV_LIMIT`. Without gas and above 900, `RPM -= 200`. In neutral at or above `REV_LIMIT`, `RPM -= 600` (bounce). With **launch control** (`car_s[38] > 1100`, staged in 1st, `xspeed < 5`), the same −600 bounce happens at `RPM ≥ launch_control` instead (**[uncertain]**: the trigger conditions are partly inferred). Then `RPM = clamp(RPM, 500, REV_LIMIT + 1000)`. **[decoded]**
- **Rev limiter:** `REV_LIMIT = car_s[11] + car_rev` `[1535]`. `car_rev` is the car's base revs (or the swapped engine's, §11), and `car_s[11]` is the ECU's rev gain.
- **Limiter cut** `[538]–[541]`: `if (RPM >= REV_LIMIT) { run_acc = 0; RPM = REV_LIMIT - 300 }`. **[decoded]**
- **Over-rev** `[428]–[432]`: `if (<cond> && RPM > REV_LIMIT) { run_acc = 0; xspeed -= 0.2 * gear[g] }`. **[uncertain]** One condition isn't decoded. Modeling it didn't change any fit.
- **Shift light** (`ob_hud` Draw_64 `[652]`): on when `obj12.RPM > obj12.REV_LIMIT - 200`. **[decoded]**

---

## 4. Engine power

Let `r = abs(RPM)`, `R = REV_LIMIT`, and `hp_sum = global.hp + car_s[9] + car_s[10] + car_s[12] + car_s[16]`. That's base or engine HP plus intercooler, intake, pistons and exhaust.

```
f        = r / (R - 100)
boost_hp = clamp(boost - 3, 0, boost_max) * 0.1360544217687075 * hp_sum
           * clamp(r / (R + 500), 0, 1) * 0.5                            // [347] (turbo cars)
car_power = hp_sum + boost_hp + f * nos_hp                               // [355]
HP = (car_power * f * (r / 5252)
      - clamp(r - (R - R*0.13), 1, 2000) / 2000 * (car_power * f)) * 0.85 // [356]  taper from 87% of R
TQ = HP * (5252 / r)
     - clamp(r - 5352, 0, 2000) / 3500 * (car_power_prev * f) * 0.25
     + car_power * (1 - clamp(RPM / 5252, 0, 1)) * global.car_liter      // [357]
hp = 0.7 * abs( abs(HP)/5252 + abs(TQ + 0.5*boost_hp + 0.5*nos_hp)/5252 ) // [358]  "drive"
```
**[verified]**: the dyno peak equals `max over r of HP`.
- **Check:** a Ghia with `hp_sum = 1083`, internal boost 34 and a 200 hp shot gives model 3,419 / 3,622 against the game dyno's **3,419 / 3,622**.
- `car_power_prev` in the TQ term is the value from **before** this frame's `[355]` update. The compiler hoisted that sub-expression.
- `global.car_liter = engine_liter`, set from the car's or engine's displacement / 10.
- **Garage HP** (shop/stat code): `current_hp = stat_turbohp + hp_sum`, where `stat_turbohp = clamp(round((turbo_max_psi - 3) * 0.1360544217687075 * hp_sum * 0.55), 0, 4000)`. **[verified]** 3,595 matched exactly.
- **Class:** `class = round(current_hp*0.26 + (REV_LIMIT-7000)*0.057 + car_s[15]*0.15 + current_grip*0.0095 + clamp(car_s[44],-1,4)*2)`. **[verified]** A max-parts Ghia gives 1150 before the ride-height term, against an in-game 1156. **`car_s[44]` is the suspension part's maximum drop** (VX Slams 5, VX Bags 5.5, stock springs 0; equipping a part also sets the slider `car_s[6]` to it). Moving the slider changes `car_s[6]` only, which feeds the aero ceiling below, not the class. **[verified in the emulator]**
- **Class letter** (`draw_bar_options`, badge sprite `sp_class_badge`): `frame = (class − 1) × 0.01`, so each letter covers 100 points: A 1–100, B 101–200, C 201–300, D 301–400, F 401–500, S 501–600, R 601–700, R1 701–800, R2 801–900, X 901+. Leaderboards use the same order (`a`…`x` with `-quarter`, `-half` and `-mile`). **[decoded]**

---

## 5. Acceleration (Step)

```
// [470]-[478]
if (<cond> && <room cond> && current_car_xpos >= 1) {
    wind_friction   = clamp(1 - xspeed * (1 / max_xspeed) + drafting, 0, 1)
    weight_to_power = clamp(3000 / global.current_wieght * 0.5 + 0.5, 0.5, 1.2)
} else { wind_friction = 1; weight_to_power = 1 }                   // [verified] while traction hooks up
xspeed  = clamp(xspeed, -35, 200)                                    // [491]
run_acc = (0.1 + hp) * wind_friction * weight_to_power               // [492]
//   dyno with car_y >= 5: *0.6 [498];  check_engine: damage-scaled [507];  broken_engine: 0 [510]
// limiter [538]: RPM >= REV_LIMIT -> run_acc = 0
xspeed += (run_acc + current_power_cx) * gear[g]                    // [598], in gear (g != 6)
```
- **Weight factor** caps at 1.2, which is reached at **2,143 lbs** (3000 / w × 0.5 + 0.5 = 1.2). Lighter cars gain nothing more.
- **`[477]`–`[478]`:** while `current_car_xpos < 1` (traction still hooking up), both `wind_friction` and `weight_to_power` are 1. **[verified]**: fitting 19 community runs on 11 cars (1,900–5,200 lbs) cut the error on heavy cars from 0.2–0.4 s to about 0.1 s.
- **Aero ceiling** `[5140]`:
  `max_xspeed = round((R - 800)/180/0.75)*1.6 + (hp_sum + boost_max*54)*0.01 + clamp(car_y, -1, 4)*0.63`.
  The HUD ceiling is `2 * max_xspeed`. `car_y = car_s[6]` is the suspension ride height. **[decoded]** Real 1-mile traps matched within about 1 mph.
- **Coasting without gas** `[439]`, `[707]`: `run_dec = gear[g]/30 + 0.05`, then `xspeed = max(0, |xspeed| - run_dec) * sign`.
- **Neutral** `[594]`: `xspeed = clamp(max(0, |xspeed| - 0.1) * sign, -30, 130)`.

---

## 6. Launch

The launch logic lives in the clutch-release path. A paddle shift from neutral into 1st sets `g = 1; clutch_released = 1; clutch_slip = 1; gas_rpm = current_gas_rpm = 0; shift_timer = 15` `[5384]–[5403]` and goes down the same path. On clutch release `[894]–[905]`: `g = currentgear; clutch = 0; boost_set *= 0.6`.

Then, with `g == 1 && global.press_gas == 1 && RPM >= 5000` `[919]`:

### 6a. Standing launch (`xspeed == 0 && current_car_xpos == 1 && check_engine == 0`) `[932]–[938]`
```
gripTerm = 0.5 + clamp(global.grip / 1500 * 0.5, 0, 0.5)      // races use the car's BASE grip
wheel_spin  = clamp(gripTerm * clamp(1 - ((HP+TQ)*0.5 - 80)*0.0007, 0.3, 1) * T
                    + (1 - clamp(r/4000, 0, 1)), 0, 1)            // [934]
no_traction = clamp(gripTerm * clamp(1 - ((HP+TQ)*2   - 80)*0.0007, 0.3, 1) * T
                    + (1 - clamp(r/4000, 0, 1)), 0, 1)            // [936]
xspeed += hp * round(clamp(r / 200, 0.5, 40)) * clamp(T + 0.1, 0.1, 1)   // [938]  the launch KICK
```
**[verified]**: the kick size matched the video (64 mph on the first frame, model 64.4).
- **The kick doesn't depend on the gear.**
- `round(r/200)` stops growing at 40 from about 7,900 RPM. Above that, the only gain comes from `hp(r)`.

**Tire heat factor `T`** (precomputed around `[906]`–`[917]`):
```
th = tire_heat / 180
T  = (th < 1) ? clamp(frac(th), 0, 0.9) : 1 - clamp(frac(th), 0, 0.9)
if (drivetrain == "AWD") T = 1
```
`tire_heat` runs from 60 to 275. A burnout heats it by `clamp(RPM*0.0001, 0.001, 1)` per frame `[378]` and it cools by 0.2–0.25 per frame. So T peaks at exactly 180, sits at 0.9 just below that, and drops to 1/3 on cold tires (60).

### 6b. Rolling clutch release (`xspeed > <small threshold, ~0–1> && current_car_xpos == 1 && check_engine == 0`) `[921]`–`[929]` **[decoded; threshold uncertain]**
```
wheel_spin, no_traction recomputed similarly, plus a speed term clamp(|xspeed|/40, 0, 1)
if (xspeed < 12) xspeed += hp * round(clamp(r / 250, 0.5, 40))    // no tire-heat factor
```

### 6c. Launch push (`[449]`–`[465]`)
```
if (g == 6) { power_pre = 1; power_c = RPM / 90000 }
if (g == 1 && power_pre == 1) { power_cx = power_c; power_count += 1 }
if (power_count > 10 || g == 2) { power_pre = 0; power_count = 0; power_c = 0; power_cx = 0 }
// Begin Step: current_power_cx approaches power_cx at update_speed (0.5 player, 0.3 some cars)
```
**[decoded]**

### 6d. Observed launch, and how the model handles it **[measured]**

> **Superseded in 4.1.** This section is the video-based fit used up to 4.0. Logging the real game frame by frame showed the decoded `xpos` line is right after all (wheelspin costs distance as well as speed), and the fitted hold/ramp is gone. The current model is in **section 16**.

Two frame-by-frame videos give real speed traces read off the HUD: a **6.048 s** Ghia run and the **5.796 s ¼-mile world record** (Speedrun.com, Peugeot 205 GTI #140, class X 1158, 3,717 garage HP, 2,072 lbs, PC version).

| t (s) | 0.000 | 0.033 | 0.067 | 0.100 | 0.133 | 0.167 | 0.200 | 0.267 | 0.367 | 0.467 | 0.567 | 0.700 | 0.800 | 0.900 | 1.000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **record (mph)** | 73 | 59 | 59 | 59 | 59 | 60 | 61 | 65 | 72 | 81 | 91 | 104 | 113 | 121 | 126 |
| **Ghia (mph)** | – | 64 | 63 | 63 | 63 | 62 | 63 | 64 | 67 | 74 | 82 | 93 | 101 | 106 | 110 |

What the videos show:
- **The kick is right.** The record car hits 73 mph on the launch frame, against 70 in the model.
- **Speed then holds** for a few frames (the record dips to 59 for one frame), and **drive builds back to full over roughly 10 frames**.
- **Distance is credited at full speed.** Integrating either video's speed trace (`xspeed = mph/2` units per frame) lands exactly on the finish line: 14,329 units (record) and 14,331 (Ghia) against 14,255 + the last frame. So wheelspin costs **speed, not distance**, whatever the decoded `xpos` line suggests.

**How the model handles it (fitted, not decoded):**
```
x += v                                    // full distance credit
spin  = clamp((HP + TQ at launch − 1500) / 3000, 0, 1)
hold  = 2 × spin × gripScale frames;  ramp = 4 × spin × gripScale frames
runAcc *= clamp((frame − hold) / ramp, 0, 1)   // for the first hold + ramp frames
```
Both filmed cars have launch HP + TQ of 4,800–5,300, so they're at full strength. The taper for weaker cars is an assumption. It keeps a ~1,900 hp Miata's 1-mile prediction unchanged (19.42 s, real 19.421).
The hold and ramp also scale with the decoded launch grip term (`0.5 + min(grip/3000, 0.5)`) relative to the filmed cars (grip 1,200–1,250), so low-grip cars take longer to hook up. That's also an assumption, and it's neutral for both filmed cars.

Full record trace (s, mph): 1.0 126 · 1.5 141 · 2.0 157 · 2.5 167 · 3.0 178 · 3.5 189 · 4.0 194 · 4.5 202 · 5.0 208 · 5.5 215 · 5.733 217 · finish 5.796. Shifts (boost drops to ~5 shown psi, then rebuilds ~1.6 psi per frame): 81 mph at 0.47 s, 134 at 1.20, 162 at 2.17, 189 at 3.53. The car finishes in 5th, staged at ~8,000 RPM in neutral, with nitrous pressed before the green. The trace is in `docs/runs/`.

The Ghia trace (s, mph), every 0.1 s after 1 s: 1.0 110 · 1.1 114 · 1.2 119 · 1.3 124 · 1.4 129 · 1.5 131 · 1.6 133 · 1.7 136 · 1.8 139 · 1.9 142 · 2.0 145 · 2.1 148 · 2.2 151 · 2.3 155 · 2.4 157 · 2.5 159 · 2.6 160 · 2.7 162 · 2.8 164 · 2.9 166 · 3.0 168 · 3.2 173 · 3.4 177 · 3.6 181 · 3.8 185 · 4.0 188 · 4.2 189 · 4.4 192 · 4.6 194 · 4.8 197 · 5.0 200 · 5.2 202 · 5.4 205 · 5.6 207 · 5.8 209 · 6.0 211 · finish 6.048 at 212.

## 7. Traction (per frame)

Three variables are involved, all ranging from 0 to 1:
- **`wheel_spin`**: the traction *target*.
- **`current_car_xpos`**: the actual traction, which eases toward `wheel_spin`.
- **`no_traction`**: surface grip, which scales distance.

**Begin Step:** `current_car_xpos` approaches `wheel_spin` at `clamp(traction_update_speed, 0, 1)`.

**Step**, when `g != 6 && RPM > 0` (`[633]`–`[668]`):
```
traction_update_speed = 1 - clamp(RPM / 7000 * 2, 0, 1) + 0.05          // 0.05 above 3,500 RPM
if (g != 1 && drivetrain != "awd") {                                    // 2nd gear and up
    wheel_spin = clamp(wheel_spin + 0.05, 0, 1)
    if (current_car_xpos < 1) { current_car_xpos += 0.01;
        xspeed = max(0, |xspeed| - run_brake/4) * sign(xspeed) }        // -0.125
}
if (drivetrain == "awd" || gear[1] < 2.5) {                              // every gear
    wheel_spin = clamp(wheel_spin + 0.01, 0, 1)
    if (no_traction < 1) no_traction += 0.0007
    if (current_car_xpos < 1) { current_car_xpos += 0.005;
        xspeed = max(0, |xspeed| - run_brake/4) * sign(xspeed) }        // -0.125
}
if (RPM > 4000 && g == 1 && (drivetrain != "awd" || gear[1] >= 2.5)) {
    wheel_spin = clamp(wheel_spin + 0.01 / (1 - clamp(RPM/10800, 0.01, 1)), 0, 1)
    if (no_traction < 0.2 && current_car_xpos > 0.5) current_car_xpos -= 0.005
}
if (xspeed > 90) wheel_spin = 1                                          // above 180 mph
```
`gear[1]` here is the **effective** 1st-gear ratio after the FD factor. Note the string comparisons: `"awd"` in lower case here, but `"AWD"` for the tire-heat factor.

**Wheelspin scrubs** (`[700]`, `[702]`), with `run_brake = 0.5`:
```
if (xspeed > 1 && g != 0 && g != 1 && current_car_xpos > 0 && current_car_xpos < 1)
    xspeed = max(0, |xspeed| - run_brake * clamp(1 - current_car_xpos*0.9, 0.1, 0.9)) * sign
if (xspeed > 1 && g == 1 && no_traction < 1)
    xspeed = max(0, |xspeed| - run_brake * clamp(1 - no_traction*0.9, 0.1, 0.9)) * sign
```
**`no_traction` recovery** `[817]`–`[820]`: when not braking, `if (no_traction < 1) no_traction += 0.02`, then clamp.

**Grip used:** races read **`global.grip`, the car's base grip**. Tires only add to `global.current_grip = global.grip + car_s[14]`, which is shown in the garage and used for class. **[decoded]**

The scrubs and the distance multiplier are where the model's launch shape diverges from the game (§6d). With the 745 start position included, the decoded rules give accurate total ETs, but the early speed profile doesn't match.

---

## 8. Turbo / supercharger boost **[decoded; boost display verified]**

- **The game displays boost as psi − 3.** A part shown as "31 psi" is stored as 34. **[verified]** against the dyno.
- **Variables:** the turbo's max psi is `car_s[8]`. The boost slider is `car_s[5]`, and `boost_max = car_s[5]`.
- **Big turbo:** `big_turbo = (car_s[17] >= 100)`, which is the turbo's weight. Superchargers weigh 53–55 lbs. `induction_type` is set when `car_s[17] != 55` (exact meaning **[uncertain]**).

Each frame with gas `[608]`–`[628]`:
```
if ((g == 1 || g == 6) && RPM > 2500) boost_set += 0.8 + clamp(RPM*0.0001, 0, 1)
if (RPM > 1500) boost_set += 0.8 + clamp(RPM*0.0001, 0, 1.5) else boost_set -= 1
boost_set = big_turbo ? clamp(boost_set, 0, boost_max) * clamp(RPM/5250 + 0.1 + <?>*0.1, 0, 1)
                      : clamp(boost_set, 0, boost_max)
boost = lerp(boost, boost_set, 0.8)            // without gas: boost_set = 0, lerp 0.5
// Begin Step: current_boost approaches boost at boost_speed (0.8)
```
Boost cuts on shifts:
- **Paddle upshift or downshift:** `boost_set *= 0.1`.
- **Clutch press:** `boost_set *= 0.4`. **Clutch release:** `boost_set *= 0.6`.

That's consistent with the community belief that "the clutch is faster" for turbo cars. Whether superchargers actually take the shift cut is **[uncertain]**.

---

## 9. Smoothing ("approach")

Every Begin Step smoother follows the same pattern:
```
if (cur != target) { if (abs(cur - target) - 0.01 <= 0) cur = target else cur = lerp(cur, target, rate) }
```
| Smoother | Rate |
|---|---|
| `current_car_xpos → wheel_spin` | `traction_update_speed` |
| `current_power_cx → power_cx` | `update_speed` |
| `current_gas_rpm → gas_rpm` | `update_speed_gas` |
| `current_boost → boost` | `boost_speed` |
| `current_gear_bog → gear_bog_s` | `gear_bog_speed` (0.5) |

---

## 10. Shifting and bog **[decoded]**

- **On upshift:** `currentgear = g` (after the gear changes), `boost_set *= 0.1`, `gas_rpm = current_gas_rpm = 0`, `clutch_slip = 1`. `shift_timer` (15/20/30) only gates the automatic shifting.
- **Bog** (`[5519]`–`[5552]`):
```
if (clutch_slip == 2) { gear_bog_s = gear_o; gear[g_set] = current_gear_bog;
                        if (gear[g_set] == gear_o) clutch_slip = 0 }
if (clutch_slip == 1 && g != 0) {
    g_set = g; gear_o = gear[g_set]
    gear_bog = clamp(1 - RPM*0.00015, 0, 0.3)          // none above ~6,667 RPM
    gear[g_set] = gear_o - gear_bog; current_gear_bog = gear[g_set]; gear_bog_s = gear[g_set]
    clutch_slip = 2
}
```
There's no "perfect shift" bonus anywhere in the code.

---

## 11. Nitrous **[verified on the dyno]**

```
tank_set = clamp(round(car_s[15] * 0.75) + 90, 0, 300)       // frames; 200 hp shot = 240
while button held and nos_tank > 0: if (nos_boot < 30) nos_boot += 1
if (nos_boot >= 30 && nos_tank > 0) { nos_hp = lerp(nos_hp, car_s[15], 0.1); nos_tank -= 1 }
else { nos_hp = lerp(nos_hp, 0, 0.3); nos_boot = 0 }           // refills +0.1 per frame when idle
```
- **The 1-second boot counts while you're staged**, so pressing nitrous before the green helps.
- **Where it applies:** `car_power += f * nos_hp`, plus `0.5 * nos_hp` inside the `hp` term.
- **Check:** the dyno gain was +203 hp for a 200 hp shot, against +202 in the model.

---

## 12. Car and part data

| `car_s[i]` | Meaning |
|---|---|
| 5 | boost slider |
| 6 | ride height (`car_y`) |
| 8 | turbo max psi |
| 9 | intercooler HP |
| 10 | intake HP |
| 11 | ECU rev gain |
| 12 | pistons HP |
| 13 | swapped engine HP |
| 14 | tire grip (display/class only) |
| 15 | nitrous shot |
| 16 | exhaust HP |
| 17, 18, 19, 20, 22, 23, 37 | weights of turbo, intercooler, intake, pistons, nitrous, exhaust, tires |
| 28 | seat (cosmetic; **seat weight is not counted**) |
| 38 | launch control RPM |
| 45–50 | gear ratios |
| 51 | final drive |

- **Weight:** `global.current_wieght = global.wieght + car_s[17] + car_s[18] + car_s[19] + car_s[20] + car_s[22] + car_s[37] + car_s[23]`. The engine's own weight is never added. **[verified]** 1,999 matched the garage.
- **Base car stats:** in `ob_car` Step_0, one block per car index sets `car_rev`, `global.wieght`, `global.hp`, `global.grip`, `global.topspeed`, `engine_liter` and `drivetrain`. There are 189 cars (indices 0–190; 59 and 190 have no stats block).
- **Dealership:** `ob_displaycar` Step_0 holds the cards, and `ob_title_menu` Draw_0 holds the region lists (`sorting` = `na` / `eu` / `as`). For 13 cars the dealership card's HP or weight differs from the race block.
- **Engine swaps** `[4675]`–`[4847]`: identified by `engine_hp = car_s[13]`. Each sets `car_rev` and `engine_liter`, then `global.hp = engine_hp`.

| Engine | HP | Base revs | Liter / 10 |
|---|---|---|---|
| 2AR | 187 | 8,100 | 0.25 |
| K20 | 212 (**VTEC**: 271 above 5,799 RPM, 200 below) | 8,400 | 0.20 |
| SR20 | 250 | 8,000 | 0.20 |
| Spoon | 260 (**VTEC**: 300 above 6,000 RPM, 260 below) | 8,600 | 0.20 |
| RB25 | 270 | 8,300 | 0.25 |
| RB26 | 290 | 8,300 | 0.26 |
| 1JZ | 330 | 8,000 | 0.25 |
| 2JZ | 410 | 8,200 | 0.30 |
| VR38 | 478 | 7,900 | 0.38 |
| LS | 505 | 7,500 | 0.70 |
| F1X | 542 | 7,875 | 0.45 |
| LSX | 627 | 6,500 | 0.74 |
| FR9 | 656 | 7,000 | 0.58 |
| Hemi / Hemi 24K | 707 | 7,100 | 0.62 |
| LT5 | 755 | 7,000 | 0.62 |

- **Intake fitment** (`ob_tune_buttons` Draw_64, garage equip button): when `shop_parttype == "intake"`, an intake with `shop_partweight >= 14` can only be equipped if `0 < car_s[17] <= 55` (the turbo-slot part's weight: superchargers are 53–55 lbs, and the three Reddy gem turbos are 20 lbs). With a heavier turbo or no forced induction the button greys out (`col = 4210752`, `equip = 0`). **[decoded]**
- **Parts catalog:** `db_shop_items` makes calls to `db_query_insert(table, type, name, float, hp, weight, value, subimage, equiped)`. The `table` is `"shop"` (buyable) or `"items"` (master list), and `hp` is boost psi for turbos, the rev gain for ECUs and the grip for tires. Only **+2STEP** and **FLUX** ECUs have launch control. The full extracted catalog is in this repo at `data/pcr-db.json`.

---

## 13. Validation summary

| Test | Result |
|---|---|
| Garage HP, weight, grip, rev limiter, class | exact (the record car's class 1158 and 266 mph garage speed are matched with ride height at −4.5 in) |
| Dyno peak HP, without and with nitrous | exact (3,419 / 3,622) |
| 12 real ¼-mile runs, one car, various tunes | RMS 0.08 s |
| 20 community personal bests (PCR Discord), 11 cars | RMS 0.13 s, model ~0.06 s slower than the bests |
| Frame-by-frame video, 6.048 s run | ET within 0.01 s; speed within ~2 mph over the first 2 s |
| Independent: planner-built Miata, 1 mile | 19.42 s predicted, 19.421 s real |
| Speedrun.com records, best possible build in the model | ½ mile 10.145 (record 10.101), 1 mile 17.767 (record 17.771), ¼ mile 5.928 (record 5.796) |

**Open:** the last 0.125 s of the ¼-mile record. The model's speed matches the record within 2–4 mph from 1 s on, but the real car pulls harder in 2nd gear just after the shift, while boost is still low. The record car is front-wheel drive; both calibration cars are rear-wheel drive. Also open: the exact condition at `[470]`–`[478]`.

---

## 15. Drafting and the 400 mph cap **[decoded]**

- **Drafting** adds straight into the drag term: `wind_friction = clamp(1 − xspeed / max_xspeed + drafting, 0, 1)` `[472]`.
- **The car ahead sets your drafting.** In `ob_ai_car` Step `[993]`–`[999]`: when the two cars are in the **same lane** (`obj12.num == num`), within 2,000 units, and in the right room or mode, `obj12.drafting = clamp(0.8 − gap × 0.0004, 0.002, 0.8)`. Otherwise `drafting` decays by 0.1 per frame `[482]`.
- Drag racers use separate lanes, so it doesn't apply to drag races. It's the street top-speed mechanic.
- With the full +0.8, the aero ceiling moves to 1.8 × `max_xspeed`. That's past the **hard speed cap**: `[491] xspeed = clamp(xspeed, −35, 200)`, and the HUD shows `round(xspeed × 2)`, so **400 mph is the game's top speed**. That's the Discord "400 mph" badge. The tuner models drafting as a constant +0.8 when "Drafting" is ticked.

## 14. Tournament opponents (`ob_ai_car`) **[decoded]**

In tournaments (`global.tournament_mode == 1`) the opponent is **built from your car**:
- **Power:** `hp_set = global.hp + difficulty_offset_hp + car_s[9] + car_s[10] + car_s[12] + car_s[16]` (your engine plus your bolt-ons).
- **Copied from you:** nitrous (`car_s[15]`), boost (`car_s[5]`), turbo type (`car_s[17]`), rev limiter (`obj12.REV_LIMIT`), displacement, and weight (`weight_to_power` uses `global.current_wieght`).
- **Gears copied with different clamps:** `gear_final = clamp(car_s[51], 2, 6)`, then `gear[k] = clamp(car_s[44+k] × fdf, min_k, max_k)` with minimums **2 / 1.5 / 1 / 0.75 / 0.5 / 0.25** and maximums 6 / 6 / 6 / 5 / 5 / 5. The opponent uses all six gears.
- **Traction:** decoded as `wheel_spin = 1`, `no_traction = 1` from the start, but the real rounds logged in 4.2 (below) show it builds up grip like the player and only skips the −0.125 recovery penalty.
- **Shifting:** at `REV_LIMIT − 500` (`shift_offset`; another branch uses `REV_LIMIT − 1000`), after `clamp(irandom(n) + difficulty_offset_shift, 0, 30)` frames. Reaction `irandom(n) (+1)`.
- **Per-round power roll** (once per round): `difficulty_offset_hp = hp_set × random_range(lo, hi)`:

| Type | Quarterfinal | Semifinal | Final |
|---|---|---|---|
| light: Light Cup (classes A–D) | −0.30 … 0 | −0.25 … +0.01 | −0.20 … +0.02 |
| king: Semi-Pro Kings (F–R1) | −0.25 … −0.05 | −0.15 … 0 | −0.09 … +0.02 |
| pro: Pro League (R2, X) | −0.19 … −0.09 | −0.10 … 0 | −0.06 … +0.03 |

**Measured in real tournament rounds (v4.2), opponent logged every frame:**
- Power: the model's engine matches the opponent's `hp` within 0.2% with `power × (1 + roll)`.
- Launch: moves on frame 2 after the green; kick `hp × 40 × heat factor` (0.90 and 1.00 seen, from its random burnout); boost × 0.6 like a clutch drop; nitrous already at ~246/250.
- Traction: same `no_traction` / `current_car_xpos` build-up as the player; it skips the −0.125 traction-recovery penalty (best fit; the 1st-gear wheelspin scrub still applies).
- Shifting: instant (drive continues through the shift frame); after RPM has been ≥ REV_LIMIT − 500 for `difficulty_offset_shift` frames (1–2 seen). Boost path as the player (×0.1 then rebuild).
- Dead gear: from a 0.25 6th it drops back to 5th about 20–25 frames later.
- *(4.2 reading, superseded in v4.3.4 below)* Displayed time = its crossing time minus 2 frames, counted from its own launch.

**Decoded and checked in v4.3.4** (`ob_ai_car` Create/Step, `ob_tournament` Step, `car_choose_random`, `ob_stage` End Step; three more Light Cup rounds logged with a Daihatsu Move at FD 4.48):
- **Its looks:** `tournament_car[0] = car_choose_random(your drivetrain, tournament_type == "light" ? 0 : 1)`, plus random rims, body kit, paint and name. Pools (sampled by calling the game's own function 5,000 times each): Light Cup RWD 12 / AWD 5 (#87 twice) / FWD 13 cars; other leagues RWD 55 / AWD 16 (#87 twice) / FWD 19 (#40 twice). `physics.js` `OPP_CARS`. Its performance still comes from your car (`global.hp`, `car_s`, `current_wieght`, `grip`, your `REV_LIMIT`).
- **Per round** (`setup_car_tourn`): power `random_range(lo, hi)` (table above), `reaction` (`irandom(3)+1` Light quarterfinal, `irandom(2)+1` other quarterfinals and semifinals, `irandom(2)` finals), `difficulty_offset_shift = irandom_range(a, b)` (Light 2–8 / 1–7 / 0–5, Kings 4–7 / 0–5 / 0–3, Pro 0–5 / 0–4 / 0–3), `nos_use_range`. `physics.js` `LEAGUE_AI`, `rollOpponent`.
- **Reaction:** it moves `max(1, reaction) + 1` frames after the green (logged: 0 and 1 → frame 2, 3 → frame 4).
- **Shifts:** armed when RPM ≥ `REV_LIMIT − shift_offset` (500), then `shift_delay = clamp(irandom(3) + difficulty_offset_shift, 0, 30)` frames.
- **Limiter:** `if RPM ≥ REV_LIMIT: run_acc = 0, RPM = REV_LIMIT − 300`. It bounces every other frame (that frame loses ~0.62 speed; its `run_dec` is 0.7) instead of sitting on the limiter.
- **Its clock (`timer2`, ob_stage End Step):** runs from the green; it finishes when its room `x` + `xspeed` reaches `track_l`, and its `x` moves by `hspeed = ceil(xspeed × current_car_xpos × clamp(no_traction, 0, 1))` (drag strip, `room == 2`). The rounding is the "2-frame head start". Reproduces the displayed opponent time in three rounds within 0.002 s (6.436/6.438, 6.310/6.312, 9.805/9.806).
- **Gearing:** the code reads `clamp(3.55 / (gear_final + 0.01), 0.01, 1.5)` for the copy's final-drive factor, the inverse of yours, but at FD 4.48 the logged opponent ran your effective ratios (×0.98), so the AI's own physics must undo it. Treat the opponent's gears as yours.
- **Model accuracy:** replayed with each round's rolls and shift waits, the model's opponent lands within −0.025 to +0.11 s (RMS 0.06) on five logged rounds of two cars. Whether it takes the 0.125 traction penalty is unresolved (taking it: RMS 0.064, about 0.04 s too slow; skipping it, the default: RMS 0.060, about 0.05 s too fast).
- **v4.3.3 re-check:** replayed with its real shift frames, the model matches three logged rounds within ±0.013 s. Left to choose its own shift points it's 0.004–0.088 s too fast, because it revs through 1st about 4 frames sooner than the real one and so shifts early (each real shift also waits `irandom(4)` extra frames: 0–4 seen, mean 2.1). So the win odds lean slightly pessimistic. More logged rounds on other cars are needed to fix it.
- Model vs logged rounds (4.2): 6.403 vs 6.438 and 6.343 vs 6.312. The quarterfinal model median (6.595) sits between two real Pro quarterfinals (6.570, 6.646).

Consequence: you're racing a near-copy of your own car that shifts instantly and is timed from its own launch. A tune that's only fast because of your own launch and shifting can lose, and a tune with a near-zero 6th gear (clamped to 0.25 for the opponent) leaves the opponent stuck in a dead top gear (the "glitch tune").

## 16. Measured in the real game (v4.1, extended in v4.3) **[verified per frame]**

**v4.3:** 48 preset builds (235 to 5,700 hp, 1,230 to 5,249 lbs, FWD/RWD/AWD, NA/turbo/supercharger, engine swaps and VTEC, clutch and neutral launches) were written straight into a garage slot and raced by script. With the rules below the model replays them at **RMS 0.022 s, every build within 0.05 s** (`tests/fixtures/scripted-runs.json`).

The game was run in an Android emulator with Frida reading `ob_car`'s variables every frame. Nine preset builds were driven by a script (identical inputs every run, repeatable to 0.003 s). Everything below was checked against those logs.

- **Distance:** `xpos += xspeed × current_car_xpos × clamp(no_traction, 0, 1)`. Wheelspin costs ground, not just speed.
- **Finish:** the timer freezes on the frame `xpos` passes 15,000 (interpolated). Staged positions are 751.6 after a burnout and 749.9 without.
- **Effective gear** = `ratio × (FD + 0.01) / 3.55`.
- **Engine:** the HP/TQ/drive formula matches the game's `hp` within ±0.5% on every car when fed the **previous frame's** RPM and boost.
- **Launch (clutch drop):** that frame is the kick alone: `xspeed = hp × round(clamp(RPM / 200, 0.5, 40))`, with `hp` including pre-green nitrous and RPM from the last staged frame. Warm tires (≥180) give a factor of 1.0; cold (86) about 0.58. `current_car_xpos` lerps toward `wheel_spin` at 0.3 on that frame. Starting `wheel_spin` / `no_traction` use HP+TQ with nitrous. `current_gas_rpm` resets to 0, then lerps 0.2 toward 500. `boost_set × 0.6`.
- **Neutral launch (AWD):** N is game gear 6. Shift into 1st on the green frame; the kick lands the next frame (about 1.04 × the formula, not scaled by tire heat); `boost_set × 0.24`.
- **Tire heat and launch grip (v4.3.3):** the starting `no_traction` / `wheel_spin` use `T` from §6b's formula: `1 − (heat/180 − 1)` above 180 (the model used to cap heat at 180). The kick does **not** drop above 180 (kick / formula = 1.00 ± 0.02 on 30 clutch launches, 182 to 199). Raced at 161 to 224 heat on two builds (`tests/fixtures/heat-runs.json`): about 0.03 s per 10 heat away from 180. The heat bar is linear 0–275 with its green line at 180. **[v4.3.3]**
- **The kick frame shows the starting grip untouched:** recovery of `no_traction` and `wheel_spin` starts the frame after the clutch drop. **[v4.3.3]**
- **Launch push (`pcx`):** eases toward `launchRpm / 90000` at 0.3 per frame from the frame after the kick, holds until frame 10, then fades at 0.3; a shift doesn't cut it. **[v4.3.3]**
- **Grip recovery:** `no_traction` +0.07 per frame on **AWD cars, or when 1st gear's effective ratio is under 2.5**, else +0.02. The test uses the *live* ratio: the clutch drop bogs 1st by `clamp(1 − RPM × 0.00015, 0, 0.3)` for frames 2–5, which takes a ratio just over 2.5 under it for those 4 frames (RX-7 2.501, Prius 2.546; the model was 0.07 s slow on the RX-7 without this). **[v4.3.3]** (the game's "every gear" traction block). Measured on 48 builds (v4.3): the split for 2WD is exact at 2.5 (2.428 → 0.07, 2.500 → 0.02), and launch power doesn't decide it.
- **Starting grip on a neutral launch:** `no_traction` starts equal to `wheel_spin` (the ×0.5 formula), not the ×2 formula a clutch drop uses. On strong cars both hit the 0.3 floor; on weak ones the difference is large (974 hp Eclipse: 0.55, not 0.30). **[v4.3]**
- **1st-gear wheelspin scrub:** a flat 0.05 per frame while `current_car_xpos` < 1, plus the −0.125 of the traction block above (AWD or 1st under 2.5). It is **not** scaled by `no_traction`: the grip-scaled version made low-power and tall-1st-gear cars up to 0.46 s too slow. **[v4.3]**
- **3rd gear and up:** `wheel_spin = 1` and `traction_update_speed = 0.6` (game `[732]`–`[735]`), so `current_car_xpos` snaps to full within a few frames. **[v4.3]**
- **Launching in a higher gear:** upshifting while staged (after the burnout) works, and the gear is kept through the clutch. A clutch drop in 3rd gives no kick: RPM falls to idle (800) and `xspeed` starts at 0, with `no_traction` and `wheel_spin` at 1 from the first frame. Same four ratios from 1st vs from 3rd: −0.09 s on the weakest build (Daihatsu, class A), up to +1.55 s on a Pro League Ghia; it never beat a normal six-speed tune. **[v4.3, 7 builds]**
- **Shift frame:** RPM still on the old gear; the new gear takes over at the end of the frame. **It has no drive only when the RPM is at the limiter** (the limiter's own cut): then `xspeed −= gear / 30 + 0.05` (`run_dec`). From below the limiter it keeps its drive: 421 of 421 shifts from at/over the limiter lost the frame, 0 of 252 from below (v4.3.5; the model applied the cut to every shift before). A shift with RPM over the limiter loses the next frame too.
- **Boost:** `boost_set × 0.1` on a shift, then about +1.4 to +1.7 psi per frame. The "extra spool in 1st" block in the decompile is game gear 0 (not 1st).
- **Nitrous before the green:** the 30-frame boot and the lerp-0.1 ramp run while staged, and the tank drains from the first frame of flow.
- **Staging:** the green comes 129 frames after the later of your stop and the AI's post-burnout stop (its burnout target is random).
- **AWD:** can't burn out (gas in the box launches; brake + gas does nothing).
- **Weight:** `current_wieght` = base + 7 part slots, including tires and suspension. Light cars hit the 1.2 cap on `weight_to_power` either way.
- **Open:** the game also bogs 1st on a low-RPM clutch drop (Daihatsu 5.569 → 5.277, recovering by halves). It's not modelled yet; the 235 hp kei car is the worst case at about −0.05 s on exact inputs.
