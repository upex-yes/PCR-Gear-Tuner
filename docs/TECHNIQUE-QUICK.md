# Pixel Car Racer: drag technique, quick guide

The short version. Details and sources are in the [complete guide](TECHNIQUE.md).

## Every drag race
1. **2WD: burn out, then let go so the TIRE HEAT bar sits on its green line (180) when the lights drop.** Let go around the orange: it cools about 7 a second while you stage. Burning into the red costs up to 0.1 s.
2. **AWD: no burnout (it can't), so neutral launch.** Shift into N during the countdown, hold the throttle on the limiter, and shift into 1st on the green with the throttle still down. A neutral launch ignores tire heat.
3. **2WD staging: clutch (C) in, throttle down** against launch control, and drop the clutch on the green.
4. **Press nitrous about 1.7 s before the green** (about a second into the countdown). It's at full strength at launch, and the launch kick includes it.
5. **The countdown is always 4.3 s** after both cars have stopped from their burnouts. The timer starts at the green. A reaction under 0.034 is a random number.
6. **With launch control, use the RPM the tuner shows.** Only the +2STEP and FLUX ECUs have it.
7. **Shift with the paddles just before the limiter, never at it.** A shift that touches the limiter loses a frame of drive; one just before it loses nothing. Every shift still drops boost to 10%; under about 6,700 RPM it bogs the next gear.

## Tuning
- **Use the tuner's "Best tune for track".** It searches 1st gear, gear spacing and final drive for your track.
- **A tall-ish 1st:** effective 1.6–2.2 on 3,000+ hp cars. The launch kick doesn't depend on the gear, so a short 1st just hits the limiter.
- **Finish a ¼ mile in 5th.** Every shift costs boost.

## Building
- **Fit VX Slams or VX Bags and lower the car to about −4.5 in.** The suspension part gives the +8 class (the slider doesn't change class). Lowering raises top speed up to about −4 in; any lower than −4.5 in and it scrapes and slows you down.
- **Weight under about 2,140 lbs gains nothing.**
- **Tires don't change launch grip.**
- **Scoops and other heavy intakes need a supercharger or a 20 lb gem turbo** (T60D Diamond, T60E Black Gem, T60AD Ruby).
- **Boost shows as psi − 3.**

## Tournaments
- **Tournaments are ¼ mile only.**
- **Your class picks your league:** Light Cup is classes A–D, Semi-Pro Kings F, S, R and R1, Pro League R2 and X.
- **The opponent is a copy of your car:** your power, weight, boost, nitrous and gears. Each round it gets a random power roll, up to **+3%** in a Pro League final.
- **That's why a fast car can lose.** It shifts instantly (your shifts cost a frame each), and its clock starts at its own launch two frames after the green, so it effectively starts 0.067 s ahead.
- **Glitch tune:** set **6th gear to the minimum** and finish in 5th. The opponent copies your 6th, but the game raises its 6th to 0.25, a dead gear it shifts into and stops pulling. A final drive under 2 has a similar effect.
