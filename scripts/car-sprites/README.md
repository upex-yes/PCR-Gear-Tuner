# Car sprites with bumpers and stock wheels

`assets/cars/NNN.png` are built from the game's own layers: `sp_car` (body), `sp_car_rear` and
`sp_car_front` (bumpers), with a stock tire (`sp_tire_0` frame 0) and rim (`sp_rims` frame 9).
The game doesn't store wheel positions with the sprites, so they're measured from each body's
wheel arches (`wheels.py`); three cars with no clean arches are placed by hand in `buildall.py`.
Every car is moved up 4 px so the tires fit the game's 220×70 canvas.

1. Export the layers from your own copy of the game data with UndertaleModTool's CLI:
   `UndertaleModCli load game.droid -s export_car_layers.csx` (edit the output folder at the top).
2. `python3 buildall.py` (needs Pillow; reads the export, writes `cars_full/`), then copy the PNGs
   into `assets/cars/`.
