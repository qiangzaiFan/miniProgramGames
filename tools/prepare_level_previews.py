"""Compose level-map thumbnails from the game's existing artwork and course catalog.

One 1024x768 atlas supplies 48 round previews. This does not regenerate startup art.
Run again when the course catalog or source artwork changes.
"""
from pathlib import Path
import hashlib
import json
import subprocess
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps
from prepare_storybook_art import ROOT, TARGET, write_meta

CELL = 128
WORK = 384
MOTIFS = {
    'static': 'hazard-1', 'cloud-current': 'hazard-6', 'petal-drift': 'hazard-2',
    'silk-rhythm': 'hazard-3', 'rabbit-guide': 'chapter-5', 'jade-shift': 'hazard-5',
    'moon-tide': 'chapter-6', 'moon-gate': 'hazard-5', 'frost-pulse': 'chapter-3',
    'star-bridge': 'chapter-4',
}

# A chapter emblem anchors each new region. Pair it with the most distinctive
# obstacle of the level where several mechanics appear together.
ACCENTS = {
    2: ['hazard-6', 'hazard-4', 'hazard-2', 'hazard-3', 'hazard-1', 'hazard-2', 'hazard-6', 'hazard-3'],
    3: [None, None, 'hazard-4', 'hazard-3', 'hazard-5', 'hazard-3', 'hazard-5', 'hazard-5'],
    4: [None, None, 'hazard-3', 'hazard-3', 'hazard-5', 'hazard-3', 'chapter-6', 'hazard-5'],
    5: [None, 'hazard-2', 'hazard-5', 'chapter-4', 'hazard-3', 'chapter-3', 'hazard-6', 'chapter-6'],
    6: [None, None, 'hazard-5', 'hazard-5', 'chapter-4', 'hazard-5', 'hazard-6', 'chapter-1'],
}


def draw_route(tile, level):
    # Only the first five gates fit at 64 px. Keep the trail above the number
    # and star badges, which cover the bottom quarter of completed levels.
    gates = level['course'][:5]
    start, end = gates[0]['atDistance'], gates[-1]['atDistance']
    pickups = {p['atDistance']: p for p in level['pickups']}
    route = []
    for gate in gates:
        x = round(66 + 252 * (gate['atDistance'] - start) / (end - start))
        pickup = pickups.get(gate['atDistance'])
        y = pickup['y'] if pickup else gate['center']
        route.append((x, round(241 + (y - 350) * .14), pickup))
    shade = Image.new('RGBA', tile.size)
    ImageDraw.Draw(shade).ellipse((-74,195,458,362), fill=(18,49,61,190))
    tile.alpha_composite(shade.filter(ImageFilter.GaussianBlur(20)))
    d = ImageDraw.Draw(tile)
    d.line([(x,y) for x,y,_ in route], fill='#E4CF96', width=4)
    for x,y,pickup in route:
        if not pickup:
            d.ellipse((x-5,y-5,x+5,y+5), fill='#E4CF96')
        elif pickup['kind'] == 'risk':
            d.polygon([(x,y-15),(x+13,y),(x,y+15),(x-13,y)], fill='#FFAC68', outline='#FFF1BB', width=4)
        else:
            d.ellipse((x-10,y-10,x+10,y+10), fill='#FFF1BB', outline='#FFCB62', width=3)


def paste_art(target, source, box):
    tile = ImageOps.contain(source, (box[2], box[3]), Image.Resampling.LANCZOS)
    x = box[0] + (box[2] - tile.width) // 2
    y = box[1] + (box[3] - tile.height) // 2
    shadow = Image.new('RGBA', target.size)
    shadow.paste((25, 53, 60, 100), (x + 2, y + 7), tile.getchannel('A'))
    target.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(7)))
    target.alpha_composite(tile, (x, y))


def preview(level, background, images):
    # Vary the crop of the actual common gameplay background, never invent a new map.
    i = level['index'] - 1
    crop_centers = [(.66,.31),(.24,.34),(.18,.14),(.70,.48),(.36,.62),(.76,.38),(.50,.81),(.70,.27)]
    x, y = crop_centers[i]
    side = 430
    left = max(0, min(background.width-side, int(background.width*x-side/2)))
    top = max(0, min(background.height-side, int(background.height*y-side/2)))
    tile = background.crop((left,top,left+side,top+side)).resize((WORK,WORK),Image.Resampling.LANCZOS)
    tile = ImageEnhance.Brightness(tile).enhance(.87).convert('RGBA')
    glow = Image.new('RGBA', tile.size)
    ImageDraw.Draw(glow).ellipse((36,38,346,348), fill=(255,240,200,140))
    tile.alpha_composite(glow.filter(ImageFilter.GaussianBlur(42)))
    beat = next((b for b in level['course'] if b['behavior'] != 'static'), level['course'][0])
    motif = MOTIFS[beat['behavior']]
    if level['chapter'] == 1 and level['index'] == 8:
        motif = 'chapter-1'
    if level['chapter'] > 1:
        emblem = 'chapter-' + str(level['chapter'])
        accent = ACCENTS[level['chapter']][i]
        if accent:
            # Alternate near and far art. Reserve the bottom for actual gate heights.
            near, far = (accent, emblem) if i in (0,1,2,5) else (emblem, accent)
            left = i in (0,1,3,6)
            paste_art(tile, images[far], (126 if left else 20, 16, 240, 240))
            paste_art(tile, images[near], (14 if left else 144, 74, 226, 217))
            motif = near
        else:
            motif = emblem
            paste_art(tile, images[emblem], (18, 15, 348, 295) if i == 0 else (-10, 15, 404, 375))
    else:
        box = (10,28,364,258) if motif == 'hazard-2' else (35,16,314,280)
        paste_art(tile, images[motif], box)
    draw_route(tile, level)
    mask = Image.new('L',tile.size)
    ImageDraw.Draw(mask).ellipse((10,10,374,374),fill=255)
    tile.putalpha(mask)
    return tile.resize((CELL,CELL),Image.Resampling.LANCZOS), motif, beat['behavior']


def main():
    catalog = json.loads(subprocess.check_output([
        'node','-e',"process.stdout.write(JSON.stringify(require('./assets/scripts/LevelCatalog.ts').LEVEL_CATALOG))"
    ],cwd=ROOT).decode('utf-8'))
    background = Image.open(TARGET/'chapter-1-scene.jpg').convert('RGB')
    images = {p.stem:Image.open(p).convert('RGBA') for p in TARGET.glob('*.png') if p.stem.startswith(('hazard-','chapter-'))}
    atlas = Image.new('RGBA',(CELL*8,CELL*6))
    sheet = Image.new('RGB',(CELL*8,CELL*6+6*30),'#173543')
    font = ImageFont.truetype(str(ROOT/'assets/fonts/NotoSansSC-MoonUI.ttf'),14)
    draw = ImageDraw.Draw(sheet)
    entries = []
    for chapter in catalog:
        for level in chapter['levels']:
            tile,motif,behavior = preview(level,background,images)
            x,y = (level['index']-1)*CELL,(level['chapter']-1)*CELL
            atlas.paste(tile,(x,y))
            sy = (level['chapter']-1)*(CELL+30)
            draw.text((x+CELL/2,sy+CELL+4),level['title'],font=font,fill='#FFF3D5',anchor='mt')
            entries.append({'id':level['id'],'rect':[x,y,CELL,CELL],'motif':motif,'behavior':behavior,
                'course_sha256':hashlib.sha256(json.dumps(level['course'],sort_keys=True).encode()).hexdigest(),
                'pickups_sha256':hashlib.sha256(json.dumps(level['pickups'],sort_keys=True).encode()).hexdigest()})
    path = TARGET/'level-previews.png'
    quantized = atlas.convert('RGB').quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    optimized = quantized.convert('RGBA')
    optimized.putalpha(atlas.getchannel('A'))
    for entry in entries:
        x,y,w,h=entry['rect']
        tile = optimized.crop((x,y,x+w,y+h))
        entry['pixels_sha256'] = hashlib.sha256(tile.tobytes()).hexdigest()
        sheet.paste(tile, (x, y // CELL * (CELL + 30)), tile)
    if len({entry['pixels_sha256'] for entry in entries}) != 48:
        raise ValueError('All 48 level previews must be present and distinct')
    optimized.save(path,optimize=True)
    meta_path = path.with_suffix('.png.meta')
    if not meta_path.exists():
        write_meta(path,atlas)
    meta = json.loads(meta_path.read_text(encoding='utf-8'))
    frame = meta['subMetas']['f9941']['userData']
    # This atlas already has antialiased circle edges. Creator's alpha-bleed pass
    # fills its large invisible gutters with RGB noise, adding ~270 KiB to the package.
    if frame.get('packable') is not False or meta['userData'].get('fixAlphaTransparencyArtifacts') is not False:
        frame['packable'] = False
        meta['userData']['fixAlphaTransparencyArtifacts'] = False
        meta_path.write_text(json.dumps(meta,indent=2),encoding='utf-8')
    output = ROOT/'output/level-previews'
    output.mkdir(parents=True,exist_ok=True)
    sheet.save(output/'contact-sheet.jpg',quality=93)
    manifest = {'cell':CELL,'columns':8,'rows':6,'source':'existing gameplay scene, hazards and chapter emblems',
        'atlas_bytes':path.stat().st_size,'encoding':'256-color palette RGB with original 8-bit alpha','entries':entries}
    (output/'manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding='utf-8')
    print(f'Prepared {len(entries)} unique previews; atlas {atlas.width}x{atlas.height}, {path.stat().st_size:,} bytes.')


if __name__ == '__main__':
    main()
