"""Render the eight transparent tiles used by AttackFX, in a single texture."""
import json
from math import cos, sin, pi
import numpy as np
from PIL import Image, ImageColor, ImageDraw
from prepare_storybook_art import TARGET, write_meta

CELL, SCALE = 128, 3
N = CELL * SCALE
Y, X = (np.indices((N, N)) + .5 - N / 2) / SCALE
R, A = np.hypot(X, Y), np.arctan2(Y, X)


def layer(alpha, tint='#ffffff'):
    im = Image.new('RGBA', (N, N), tint)
    im.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype('uint8')))
    return im


def point(angle, radius):
    return (N/2 + cos(angle)*radius*SCALE, N/2 + sin(angle)*radius*SCALE)


def ring(draw, radius, color, width=1):
    draw.ellipse([(N/2-radius*SCALE,)*2, (N/2+radius*SCALE,)*2], outline=color, width=int(width*SCALE))


def orb(element, dark, mid, light):
    # The dense, dark-edged pearl has a radius of 28 texels. Everything beyond is light.
    halo = layer(.92*np.exp(-((R-22)/16)**2), mid)
    d = ImageDraw.Draw(halo)
    sides = [3, 6, 4][element]
    for j in range(sides):
        a = 2*pi*j/sides
        if element == 0:
            points = [point(a+t, 23 + 10*sin(t*1.8)) for t in np.linspace(0, 1.75, 38)]
            points += [point(a+t, 23 + 19*sin(t*1.24)) for t in np.linspace(1.75, 0, 38)]
        else:
            points = [point(a-.35, 23), point(a, 41 if element == 1 else 49), point(a+.35, 23)]
        d.polygon(points, fill=(*ImageColor.getrgb(mid), 162))
    core = layer(R <= 28, dark)
    core.alpha_composite(layer((R < 24) * np.clip(1.25 - R/43 - Y/55, .2, 1), mid))
    core.alpha_composite(layer(np.exp(-((R-21)/2)**2)*.78, light))
    core.alpha_composite(layer(np.exp(-(R/15)**2), light))
    d = ImageDraw.Draw(core)
    ring(d, 26, dark, 2)
    ring(d, 24, light, 1.5)
    if element == 0:
        for j in range(3):
            a = 2*pi*j/3
            d.polygon([point(a+t, 5+9*t) for t in np.linspace(0, 1.6, 30)] +
                      [point(a+t, 3+16*(t/1.6)**2) for t in np.linspace(1.6, 0, 30)], fill=light)
        d.ellipse([N*.435, N*.435, N*.565, N*.565], fill='#fffde2')
    elif element == 1:
        for j in range(6):
            a = pi*j/3
            d.line([point(a, 0), point(a, 19)], fill='#ffffff', width=3*SCALE)
            d.line([point(a-.4, 15), point(a, 9), point(a+.4, 15)], fill=light, width=2*SCALE)
    else:
        d.polygon([point(k*pi/4, 5 if k % 2 else 20) for k in range(8)], fill='#fffde3')
        ring(d, 14, light)
    halo.alpha_composite(core)
    return halo


def seal():
    im = layer((R < 40)*.98, '#202039')
    d = ImageDraw.Draw(im)
    gold = '#f5bd6e'
    for j in range(8):
        a = j*pi/4
        tip = 58 if j % 2 == 0 else 51
        d.polygon([point(a-.36, 35), point(a-.19, 44), point(a, tip), point(a+.19, 44),
                   point(a+.36, 35)], fill='#723951', outline='#422540', width=2*SCALE)
        d.polygon([point(a-.24, 37), point(a, tip-3), point(a+.24, 37), point(a, 42)],
                  fill='#ffe5ae', outline=gold, width=SCALE)
        d.line([point(a-.35, 30), point(a, 36), point(a+.35, 30)], fill=gold, width=2*SCALE)
        d.polygon([point(a-.075, 33), point(a, 36), point(a+.075, 33), point(a, 29)], fill='#fff1b0')
    for radius, tint, width in [(42,'#68323c',3), (40,gold,2.5), (38,'#ffedbf',1),
                                (28,'#8f5054',3), (27,gold,2), (24,'#ffe5b5',1.5)]:
        ring(d, radius, tint, width)
    return im


def main():
    fade = np.clip((61-R)/8, 0, 1)
    rays = np.maximum(0, np.cos(A*13+np.sin(A*9)))**16
    glint = np.exp(-abs(X*Y)/23) * (1 - R/62) + np.exp(-((R/15)**2))
    ripples = np.exp(-((R-43-1.4*np.sin(A*6))/2.25)**2)
    ripples += .48*np.exp(-((R-49)/1.2)**2) * (.5+.5*np.sin(A*5))
    tiles = [
        orb(0, '#731632', '#ff421b', '#ffda58'),
        orb(1, '#122d71', '#007ef8', '#74f9ff'),
        orb(2, '#3f1666', '#be32ff', '#ffd3ff'),
        seal(), layer(fade*np.exp(-(R/28)**2)),
        layer(fade*(glint + .42*rays*np.exp(-R/25)), '#fffce8'),
        layer(ripples*fade),
        layer(fade*rays*(R/30)*np.exp(-((R-26)/16)**2), '#fff2bc'),
    ]
    atlas = Image.new('RGBA', (CELL*4, CELL*2))
    for i, tile in enumerate(tiles):
        atlas.paste(tile.resize((CELL, CELL), Image.Resampling.LANCZOS), ((i%4)*CELL, i//4*CELL))
    path = TARGET/'attack-fx.png'
    atlas.save(path, optimize=True)
    meta = path.with_suffix('.png.meta')
    if not meta.exists():
        write_meta(path, atlas)
    data = json.loads(meta.read_text(encoding='utf-8'))
    data['subMetas']['f9941']['userData']['packable'] = False
    data['userData']['fixAlphaTransparencyArtifacts'] = False
    meta.write_text(json.dumps(data, indent=2), encoding='utf-8')
    print('Attack atlas bytes', path.stat().st_size)


if __name__ == '__main__':
    main()
