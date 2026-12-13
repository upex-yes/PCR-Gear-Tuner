# How Pixel Car Racer does gearing

These are the formulas the tuner uses, read from the race code in the Android build of Pixel Car Racer (a GameMaker game compiled with YYC). No game code or assets are included in this repo. This file only describes the math.

Variable names are the game's own.

## Units

| Thing | In the game |
|---|---|
| Frame rate | 30 fps (the race timer adds 33.33 ms per frame) |
| Speed | `xspeed`. The HUD shows **MPH = round(2 × xspeed)** |
| Distance | `xpos` grows by `xspeed` per frame (times traction). **1 mile = 60,000** |
| Tracks | ¼ mile = 15,000 · ½ mile = 30,000 · 1 mile = 60,000 |
| Finish | when `xpos + xspeed ≥ track length`. The last frame is timed pro-rata |

## Gears and final drive

The tuning screen stores ratios from 0 to 4 and the final drive from 0 to 5, both in 0.01 steps. The physics never uses the final drive directly. Each gear's ratio is scaled by it:

```
fd_factor   = clamp((FD + 0.01) / 3.55, 0.01, 1.5)
gear[i]     = clamp(ratio[i] × fd_factor, min_i, 6)      min = 0.5, 0.25, 0.05, 0.01, 0.01, 0.01
```

Consequences:
* A final drive above **5.31** does nothing, because the factor is capped at 1.5.
* The final drive and the ratios are interchangeable. Only their product matters.
* The game's default tune is 3.25 / 1.894 / 1.259 / 0.937 / 0.671 / 0.525 with an FD of 3.55.
* In the code, 6th gear is index 7 and neutral is index 6.

## RPM and speed

```
RPM = round(xspeed / 2 × gear × 180 + 800 + gas_rpm)
```

`gas_rpm` eases toward **500** while the throttle is held and drops to 0 on every shift. At steady full throttle:

```
MPH = (RPM − 1300) / (45 × gear)
```

Tire size doesn't appear anywhere. The old tuner's 22.96" tire was a close fit near redline, but it was off at low RPM.

## Engine

`car_power` is the car's HP stat. That's the base HP plus parts, plus a turbo term and a nitrous term:

```
f      = RPM / (REV_LIMIT − 100)
HP     = 0.85 × car_power × f × (RPM/5252 − clamp(RPM − 0.87·REV_LIMIT, 1, 2000)/2000)
TQ     = HP × 5252/RPM − 0.25 × clamp(RPM − 5352, 0, 2000)/3500 × car_power × f
         + car_power × (1 − clamp(RPM/5252, 0, 1)) × liters/10
drive  = 0.7 × (|HP| + |TQ + ½·boost_hp + ½·nos_hp|) / 5252
boost_hp = clamp(boost − 3, 0, boost_max) × car_power × 0.136 × clamp(RPM/(REV_LIMIT+500), 0, 1) × 0.5
```

The dyno screen runs this same model in 4th gear with the ratio forced to 1.00. Its peak HP equals the peak of `HP` above. So the rev limiter and peak HP are enough to recover `car_power`. HP starts to taper at **87% of the rev limiter**.

## One frame of acceleration

```
wind_friction   = clamp(1 − xspeed / max_xspeed, 0, 1)
weight_to_power = clamp(3000 / weight × 0.5 + 0.5, 0.5, 1.2)
run_acc         = (0.1 + drive) × wind_friction × weight_to_power     (0 while RPM ≥ REV_LIMIT)
xspeed         += (run_acc + launch_push) × gear
```

Acceleration is multiplied by the gear, so a shorter gear pulls harder until it runs into the limiter.

```
max_xspeed = round((REV_LIMIT − 800) / 180 / 0.75) × 1.6 + (car_power + boost_max × 54) × 0.01 + clamp(ride_height, −1, 4) × 0.63
```

The aero ceiling in MPH is `2 × max_xspeed`. Acceleration fades to zero as the car approaches it.

## Launch (clutch drop in 1st)

When you release the clutch in 1st (RPM ≥ 5000, car stationary), three things happen in the same frame:

```
heat   = tire_heat/180 up to 180 (capped at 0.9 just below), then 2 − tire_heat/180   → about 1 after a good burnout, 1/3 on cold tires (60); always 1 for AWD
xspeed += drive × round(clamp(RPM/200, 0.5, 40)) × clamp(heat + 0.1, 0.1, 1)        ← the launch kick
wheel_spin  = clamp((0.5 + clamp(grip/3000, 0, 0.5)) × clamp(1 − ((HP+TQ)/2 − 80) × 0.0007, 0.3, 1) × heat + (1 − clamp(RPM/4000, 0, 1)), 0, 1)
no_traction = same, but with (HP+TQ)×2
```

The **kick doesn't depend on the gear**. A high-power car can be doing 60+ mph on the first frame. If 1st gear tops out below that speed, the kick is wasted on the limiter. That's why tall 1st gears win on fast cars.

## Traction afterwards

Distance per frame is `xspeed × current_car_xpos × clamp(no_traction, 0, 1)`. Speed and RPM build normally while the wheels slip, but the car covers less ground.

* `current_car_xpos` eases toward `wheel_spin` at `traction_update_speed = 1 − clamp(RPM/3500, 0, 1) + 0.05`.
* `no_traction` recovers by +0.07 per frame on AWD cars or when 1st gear's effective ratio is under 2.5, otherwise +0.02 (measured on 48 builds).
* **2nd gear and up (non-AWD):** `wheel_spin` +0.05. While `current_car_xpos < 1`, it gains +0.01 and the car loses `run_brake/4` (0.125) of speed.
* **Every gear, if AWD or 1st's effective ratio is under 2.5:** `wheel_spin` +0.01 and `no_traction` +0.0007. While `current_car_xpos < 1`, it gains +0.005 and the car loses another 0.125 of speed.
* **1st gear above 4,000 RPM** (except AWD with 1st ≥ 2.5): `wheel_spin` +`0.01 / (1 − RPM/10800)`.
* **Wheelspin scrub:** in 1st the car loses `0.5 × clamp(1 − 0.9·no_traction, 0.1, 0.9)` of speed per frame while `no_traction < 1`. Above 1st it loses the same with `current_car_xpos` in place of `no_traction`.
* Above 180 mph, `wheel_spin` = 1. The aero term (`wind_friction`) only applies once `current_car_xpos` reaches 1.

## Turbo spool

Each frame on the throttle, `boost_set` gains `0.8 + clamp(RPM × 0.0001, 0, 1.5)` above 1,500 RPM, and the decoded code adds another `0.8 + clamp(RPM × 0.0001, 0, 1)` when `g == 0` above 2,500 RPM. That isn't 1st gear: logged in the real game, boost rebuilds at the normal rate in 1st, so the tuner doesn't use it. It only bleeds off (−1 per frame) below 1,500 RPM. Every upshift multiplies `boost_set` by 0.1, so boost rebuilds over roughly half a second in 2nd gear and up.

## Reaction time and the timer

The race timer starts at the green light, so your reaction is part of the ET. The reaction readout counts whole frames from the green until you're in gear on the throttle. If that happens on the very first frame, the game shows a **random number between 0 and 0.033** instead. Anything shown under 0.034 means "instant". 0.067 means one frame late.

## Shifting

* **Launch push.** Revving in neutral stores `RPM / 90000`. Engaging 1st adds it to acceleration for 10 frames.
* **Upshift.** The gear changes instantly. `gas_rpm` resets, and turbo boost drops to 10% and has to rebuild.
* **Shift bog.** Right after a shift, the new gear's ratio is reduced by `clamp(1 − RPM × 0.00015, 0, 0.3)` and eases back at 50% per frame. Shifts above about 6,700 RPM have no bog.
* **Limiter.** At `RPM ≥ REV_LIMIT` there's no drive and the needle bounces to −300.

## Nitrous

`nos_hp` is the nitrous part's +HP (`car_s[15]`). While the button is held:

* `nos_boot` counts up to 30 frames (1 s) before anything happens.
* Then `nos_hp` eases toward the shot (lerp 0.1 per frame) and the tank drains 1 per frame. The tank holds `clamp(round(shot × 0.75) + 90, 0, 300)` frames, so a 200 hp shot lasts 8 s.
* It feeds the engine as `car_power += RPM/(REV_LIMIT − 100) × nos_hp`, and the drive force adds `½ × nos_hp` next to torque.
* Released or empty, it eases back out (lerp 0.3).

## What the tuner leaves out

Drafting, engine damage and brake/burnout behavior before the launch are not modeled. Human shift timing is approximated with a minimum time in each gear (0.3 s by default).
