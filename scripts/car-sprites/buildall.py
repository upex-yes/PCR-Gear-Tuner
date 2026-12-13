import json, os
from PIL import Image
from wheels import layer, arches
OUT = '/Users/william/pcr_re/sprites_dump/cars_full'; os.makedirs(OUT, exist_ok=True)
H = 70; SHIFT = 4  # same 220x70 canvas as the game; every car moved up 4 px so the tires fit
MANUAL = {  # placed by hand: no clean arches to measure
    170: [{'cx': 62, 'cy': 59, 'R': 14}, {'cx': 171, 'cy': 59, 'R': 14}],   # Impala: shallow openings, wheels mostly behind the body
    182: [{'cx': 61.5, 'cy': 57, 'R': 16}, {'cx': 165, 'cy': 60, 'R': 12.5}], # hot rod: big rear arch, exposed front axle
    184: [{'cx': 60, 'cy': 59, 'R': 14}, {'cx': 168, 'cy': 59, 'R': 14}],   # skirted rear arch
}
T, Rm = layer('sp_tire_0', 0), layer('sp_rims', 9)
meta = {}
for cid in range(191):
    body = layer('sp_car', cid)
    if body.getchannel('A').getbbox() is None: continue
    full = body.copy(); full.alpha_composite(layer('sp_car_rear', cid)); full.alpha_composite(layer('sp_car_front', cid))
    yb, ws = arches(full)
    ws = MANUAL.get(cid, ws)
    for w in ws:   # wide flat-topped arches fit a circle centred below the sill: keep wheels at a normal axle height
        if w['cy'] > 61: w['cy'] = 60; w['R'] = min(w['R'], 14.5)
    img = Image.new('RGBA', (220, H), (0, 0, 0, 0))
    for w in ws:
        s = max(4, round((w['R'] - 1) * 2))
        for im in (T, Rm): img.alpha_composite(im.resize((s, s), Image.NEAREST), (round(w['cx'] - s / 2), round(w['cy'] - s / 2) - SHIFT))
    img.alpha_composite(full, (0, -SHIFT))
    img.save(f'{OUT}/{cid:03d}.png'); meta[cid] = ws
json.dump(meta, open(f'{OUT}/wheels.json', 'w'))
# contact sheets for review
ids = sorted(meta)
for part, chunk in enumerate([ids[:96], ids[96:]]):
    sheet = Image.new('RGBA', (8 * 230, 12 * 95), (40, 44, 52, 255))
    for k, cid in enumerate(chunk):
        sheet.alpha_composite(Image.open(f'{OUT}/{cid:03d}.png'), ((k % 8) * 230 + 5, (k // 8) * 95 + 5))
    sheet.save(f'/private/tmp/claude-501/s/698291746598/scratchpad/view/all_{part}.png')
print(len(meta), 'cars built')
