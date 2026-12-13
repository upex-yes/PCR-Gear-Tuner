import sys, json, math
from PIL import Image
D = '/Users/william/pcr_re/sprites_dump'
def layer(n, i): return Image.open(f'{D}/{n}/{i:03d}.png').convert('RGBA')
def arches(img):
    w, h = img.size; a = img.getchannel('A').load()
    bottom = [max((y for y in range(h) if a[x, y] > 40), default=-1) for x in range(w)]
    cols = [x for x in range(w) if bottom[x] >= 0]
    yb = sorted(bottom[x] for x in cols)[int(len(cols) * 0.9)]           # the sill line
    runs, cur = [], []
    for x in range(cols[0], cols[-1] + 1):
        if bottom[x] >= 0 and bottom[x] < yb - 3: cur.append(x)
        else:
            if len(cur) >= 8: runs.append(cur)
            cur = []
    if len(cur) >= 8: runs.append(cur)
    # an arch must have bodywork at sill level on both sides (not the open end of the car)
    allruns = sorted(sorted(runs, key=len, reverse=True)[:2])
    runs = [r for r in runs if r[0] - 1 >= cols[0] and r[-1] + 1 <= cols[-1] and bottom[r[0] - 1] >= yb - 3 and bottom[r[-1] + 1] >= yb - 3] or runs
    runs = sorted(sorted(runs, key=len, reverse=True)[:2])
    out = []
    for r in runs:
        x0, x1 = r[0], r[-1]; cx = (x0 + x1) / 2; a_ = (x1 - x0 + 1) / 2
        ytop = min(bottom[x] for x in r) + 1
        # circle through the arch top and the chord at the sill: a^2 + (yb-cy)^2 = (cy-ytop)^2
        cy = (a_ * a_ + yb * yb - ytop * ytop) / (2 * (yb - ytop))
        R = cy - ytop
        out.append({'cx': round(cx, 1), 'cy': round(cy, 1), 'R': round(R, 1)})
    # an arch that runs into an open overhang: place a wheel the same size as the other one under the arch's apex
    if len(out) == 1 and len(allruns) == 2:
        good = out[0]; other = [r for r in allruns if not (r[0] <= good['cx'] <= r[-1])]
        if other:
            r = other[0]; top = min(bottom[x] for x in r)
            apex = [x for x in r if bottom[x] <= top + 1]; cx = sum(apex) / len(apex)
            out.append({'cx': round(cx, 1), 'cy': good['cy'], 'R': good['R'], 'from': 'apex'})
            out.sort(key=lambda w: w['cx'])
    if len(out) == 2 and abs(out[0]['R'] - out[1]['R']) > 2.5:
        R = min(out[0]['R'], out[1]['R']); cy = max(out[0]['cy'], out[1]['cy'])
        for w in out: w['R'] = R; w['cy'] = cy
    return yb, out
def render(cid, rim=9, tire=0, gap=1.0):
    body, f, r = layer('sp_car', cid), layer('sp_car_front', cid), layer('sp_car_rear', cid)
    full = body.copy(); full.alpha_composite(r); full.alpha_composite(f)
    yb, ws = arches(full)
    canvas = Image.new('RGBA', full.size, (0, 0, 0, 0))
    T, Rm = layer('sp_tire_0', tire), layer('sp_rims', rim)
    for wh in ws:
        rad = wh['R'] - gap; s = max(4, round(rad * 2))
        for im in (T, Rm):
            im2 = im.resize((s, s), Image.NEAREST)
            canvas.alpha_composite(im2, (round(wh['cx'] - s / 2), round(wh['cy'] - s / 2)))
    canvas.alpha_composite(full)
    return canvas, yb, ws
if __name__ == '__main__':
    ids = [int(x) for x in sys.argv[1:]] or [93, 140, 186, 95, 121, 87]
    sheet = Image.new('RGBA', (900, len(ids) * 150), (40, 44, 52, 255))
    for row, cid in enumerate(ids):
        img, yb, ws = render(cid)
        sheet.alpha_composite(img.resize((440, 140), Image.NEAREST), (10, row * 150 + 5))
        sheet.alpha_composite(layer('sp_car', cid).resize((440, 140), Image.NEAREST), (460, row * 150 + 5))
        print(cid, 'sill', yb, ws)
    sheet.save('/private/tmp/claude-501/s/698291746598/scratchpad/view/wheels.png')
