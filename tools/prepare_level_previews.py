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
        # Later chapters retain the common scenery; their existing emblem denotes the mechanism.
        motif = 'chapter-' + str(level['chapter'])
    if motif == 'hazard-2': box = (8,55,360,255)
    elif motif == 'hazard-3': box = (24,34,336,300)
    else: box = (48,30,288,304)
    paste_art(tile, images[motif], box)
    # Small course-dependent moonlight trail provides orientation without adding text.
    d = ImageDraw.Draw(tile)
    points = level['course'][1:5]
    for k, point in enumerate(points):
        px = 91 + k*64
        py = 322 + int((point['center']-365)*.15)
        radius = 4 if not point['pickup'] else 7
        d.ellipse((px-radius,py-radius,px+radius,py+radius), fill=(255,239,179,235))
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
            sheet.paste(tile,(x,sy),tile)
            draw.text((x+CELL/2,sy+CELL+4),level['title'],font=font,fill='#FFF3D5',anchor='mt')
            entries.append({'id':level['id'],'rect':[x,y,CELL,CELL],'motif':motif,'behavior':behavior,
                'course_sha256':hashlib.sha256(json.dumps(level['course'],sort_keys=True).encode()).hexdigest(),
                'pixels_sha256':hashlib.sha256(tile.tobytes()).hexdigest()})
    path = TARGET/'level-previews.png'
    quantized = atlas.convert('RGB').quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    optimized = quantized.convert('RGBA')
    optimized.putalpha(atlas.getchannel('A'))
    for entry in entries:
        x,y,w,h=entry['rect']
        entry['pixels_sha256']=hashlib.sha256(optimized.crop((x,y,x+w,y+h)).tobytes()).hexdigest()
    optimized.save(path,optimize=True)
    write_meta(path,atlas)
    meta_path = path.with_suffix('.png.meta')
    meta = json.loads(meta_path.read_text(encoding='utf-8'))
    meta['subMetas']['f9941']['userData']['packable'] = False
    # This atlas already has antialiased circle edges. Creator's alpha-bleed pass
    # fills its large invisible gutters with RGB noise, adding ~270 KiB to the package.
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
