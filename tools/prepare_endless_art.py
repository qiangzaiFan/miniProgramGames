"""Prepare gpt-image-2 endless sprites and matching collision geometry, without stretching."""
import json
import re
from PIL import Image
from prepare_storybook_art import ROOT, TARGET, write_meta, collision_profile


def main():
    source = ROOT/'output/imagegen/endless-obstacles-alpha.png'
    atlas = Image.open(source).convert('RGBA')
    assert atlas.size == (1024,1536), atlas.size
    sprites=[]
    details=[]
    # The generator placed the lower cloud capital 6 px above the nominal cell edge.
    # Split in the fully empty gutter instead, keeping each complete object intact.
    cuts=[(0,0,512,512),(512,0,1024,512),(0,512,512,988),
          (512,512,1024,988),(0,988,512,1536),(512,988,1024,1536)]
    for i in range(6):
        tile=atlas.crop(cuts[i])
        box=tile.getchannel('A').point(lambda v:255 if v>30 else 0).getbbox()
        assert box and box[0]>0 and box[1]>0 and box[2]<tile.width and box[3]<tile.height, (i,box)
        tile=tile.crop(box)
        original=tile.size
        tile.thumbnail((384,384),Image.Resampling.LANCZOS)
        path=TARGET/f'endless-{i+1}.png'
        tile.save(path,optimize=True)
        write_meta(path,tile)
        sprites.append(tile)
        details.append({'name':path.stem,'source_bounds':box,'source_size':original,'runtime_size':tile.size,
            'aspect':tile.height/tile.width,'bytes':path.stat().st_size})
    profiles=[collision_profile(tile) for tile in sprites]
    path=ROOT/'assets/scripts/Flight.ts'
    source_code=path.read_text(encoding='utf-8')
    block='// ENDLESS_COLLISION_START\nexport const ENDLESS_SHAPES = '+json.dumps(profiles,separators=(',',':'))+';\n// ENDLESS_COLLISION_END'
    if '// ENDLESS_COLLISION_START' in source_code:
        source_code=re.sub(r'// ENDLESS_COLLISION_START.*?// ENDLESS_COLLISION_END',lambda _:block,source_code,flags=re.S)
    else:
        source_code=source_code.replace('// ART_COLLISION_END','// ART_COLLISION_END\n\n'+block,1)
    path.write_text(source_code,encoding='utf-8')
    sheet=Image.new('RGB',(960,640),'#24414a')
    for i,tile in enumerate(sprites):
        preview=tile.copy()
        preview.thumbnail((286,286),Image.Resampling.LANCZOS)
        sheet.paste(preview,((i%3)*320+(320-preview.width)//2,(i//3)*320+(320-preview.height)//2),preview)
    sheet.save(ROOT/'output/imagegen/endless-contact-sheet.jpg',quality=94)
    (ROOT/'output/imagegen/endless-assets.json').write_text(json.dumps({
        'model':'gpt-image-2','source':'endless-obstacles-gpt2.png',
        'prompt':'endless-obstacles-prompt.txt','method':'imagegen bundled CLI; magenta key removal; proportional downscale',
        'sprites':details,'total_runtime_bytes':sum(s['bytes'] for s in details)},indent=2),encoding='utf-8')
    print(json.dumps({'sprites':6,'runtime_bytes':sum(s['bytes'] for s in details),'details':details},indent=2))


if __name__=='__main__':main()
