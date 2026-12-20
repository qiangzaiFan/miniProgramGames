"""Prepare generated art, Cocos metadata, and matching collision silhouettes."""
from pathlib import Path
import json
import re
import uuid
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "output/imagegen"
TARGET = ROOT / "assets/storybook"
NAMESPACE = uuid.UUID("ddce9348-ce6e-4b26-b10e-5e16982dc889")


def asset_id(name):
    return str(uuid.uuid5(NAMESPACE, name))


def write_meta(path, image):
    uid = asset_id(path.name)
    w, h = image.size
    meta = {
        "ver": "1.0.27", "importer": "image", "imported": True, "uuid": uid,
        "files": [".json", path.suffix], "subMetas": {
            "6c48a": {
                "ver": "1.0.22", "importer": "texture", "imported": True,
                "uuid": uid + "@6c48a", "displayName": path.stem, "id": "6c48a", "name": "texture",
                "files": [".json"], "subMetas": {}, "userData": {
                    "wrapModeS": "clamp-to-edge", "wrapModeT": "clamp-to-edge",
                    "imageUuidOrDatabaseUri": uid, "isUuid": True, "visible": False,
                    "minfilter": "linear", "magfilter": "linear", "mipfilter": "none", "anisotropy": 0
                }
            },
            "f9941": {
                "ver": "1.0.12", "importer": "sprite-frame", "imported": True,
                "uuid": uid + "@f9941", "displayName": path.stem, "id": "f9941", "name": "spriteFrame",
                "files": [".json"], "subMetas": {}, "userData": {
                    "trimThreshold": 1, "rotated": False, "offsetX": 0, "offsetY": 0,
                    "trimX": 0, "trimY": 0, "width": w, "height": h, "rawWidth": w, "rawHeight": h,
                    "borderTop": 0, "borderBottom": 0, "borderLeft": 0, "borderRight": 0,
                    "packable": True, "pixelsToUnit": 100, "pivotX": .5, "pivotY": .5,
                    "meshType": 0, "isUuid": True, "imageUuidOrDatabaseUri": uid + "@6c48a",
                    "atlasUuid": "", "trimType": "none",
                }
            }
        }, "userData": {"type": "sprite-frame", "fixAlphaTransparencyArtifacts": True,
                       "hasAlpha": image.mode == "RGBA", "redirect": uid + "@6c48a"}
    }
    path.with_suffix(path.suffix + ".meta").write_text(json.dumps(meta, indent=2), encoding="utf-8")


def collision_profile(image):
    # Exclude faint glow and anti-aliasing; use compact rows of occupied cells.
    alpha = image.getchannel("A").point(lambda a: 255 if a >= 175 else 0)
    small = alpha.resize((32, 32), Image.Resampling.BOX)
    rows = []
    for y in range(32):
        runs = []
        start = None
        for x in range(33):
            solid = x < 32 and small.getpixel((x, y)) > 145
            if solid and start is None:
                start = x
            elif not solid and start is not None:
                runs.extend([start, x])
                start = None
        if runs:
            rows.append([y, *runs])
    return {"aspect": round(image.height / image.width, 6), "rows": rows}


def split_atlas(filename, prefix, max_dim):
    atlas = Image.open(SOURCE / filename).convert("RGBA")
    result = []
    for i in range(6):
        col, row = i % 2, i // 2
        tile = atlas.crop((col * 512, row * 512, (col + 1) * 512, (row + 1) * 512))
        bounds = tile.getchannel("A").point(lambda a: 255 if a > 80 else 0).getbbox()
        if not bounds:
            raise ValueError(f"empty cell {filename}:{i}")
        tile = tile.crop(bounds)
        tile.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        path = TARGET / f"{prefix}-{i + 1}.png"
        tile.save(path, optimize=True)
        write_meta(path, tile)
        result.append(tile)
    return result


def prepare():
    TARGET.mkdir(parents=True, exist_ok=True)
    TARGET.with_suffix(".meta").write_text(json.dumps({
        "ver": "1.2.0", "importer": "directory", "imported": True,
        "uuid": asset_id("storybook"), "files": [], "subMetas": {},
        "userData": {"isBundle": True, "bundleName": "storybook", "priority": 1,
                     "bundleConfigID": "storybook-local"}
    }, indent=2), encoding="utf-8")
    for name in ("map-overview", "chapter-1-scene"):
        image = Image.open(SOURCE / f"{name}.png").convert("RGB")
        image.thumbnail((768, 1152), Image.Resampling.LANCZOS)
        path = TARGET / f"{name}.jpg"
        image.save(path, quality=87, optimize=True)
        write_meta(path, image)
    emblems = split_atlas("chapter-emblems-alpha.png", "chapter", 192)
    obstacles = split_atlas("chapter-1-obstacles-alpha.png", "hazard", 320)
    profiles = [collision_profile(image) for image in obstacles]
    flight_path = ROOT / "assets/scripts/Flight.ts"
    source = flight_path.read_text(encoding="utf-8")
    block = "// ART_COLLISION_START\nexport const STORYBOOK_SHAPES = " + json.dumps(profiles, separators=(",", ":")) + ";\n// ART_COLLISION_END"
    if "// ART_COLLISION_START" in source:
        source = re.sub(r"// ART_COLLISION_START.*?// ART_COLLISION_END", lambda _: block, source, flags=re.S)
    else:
        source = block + "\n\n" + source
    flight_path.write_text(source, encoding="utf-8")
    # A neutral contact sheet makes alpha-edge inspection reproducible.
    sheet = Image.new("RGB", (960, 640), "#243c46")
    for i, image in enumerate(obstacles):
        tile = image.copy()
        tile.thumbnail((280, 280), Image.Resampling.LANCZOS)
        sheet.paste(tile, ((i % 3) * 320 + (320 - tile.width) // 2,
                          (i // 3) * 320 + (320 - tile.height) // 2), tile)
    sheet.save(SOURCE / "obstacle-contact-sheet.jpg", quality=92)
    # Persistent WeChat build template: no edits to build output are required.
    template = ROOT / "build-templates/wechatgame"
    template.mkdir(parents=True, exist_ok=True)
    startup = Image.open(TARGET / "map-overview.jpg").convert("RGBA")
    shade = Image.new("RGBA", startup.size, (9, 30, 43, 70))
    startup = Image.alpha_composite(startup, shade)
    draw = ImageDraw.Draw(startup)
    draw.rounded_rectangle((46, 374, 722, 623), radius=38, fill=(16, 49, 61, 232),
                           outline=(226, 201, 150, 180), width=2)
    font_file = ROOT / "assets/fonts/NotoSansSC-MoonUI.ttf"
    title_font = ImageFont.truetype(str(font_file), 72)
    small_font = ImageFont.truetype(str(font_file), 26)
    try:
        title_font.set_variation_by_axes([650])
        small_font.set_variation_by_axes([500])
    except (OSError, AttributeError):
        pass
    draw.text((384, 466), "嫦娥冲上月", font=title_font, fill="#FFF1D1", anchor="mm")
    draw.text((384, 558), "月宫画卷展开中", font=small_font, fill="#E8CE9B", anchor="mm")
    startup.convert("RGB").save(template / "moon-startup.jpg", quality=87, optimize=True)
    startup_path = ROOT / "assets/art/startup-moon.jpg"
    startup_path.write_bytes((template / "moon-startup.jpg").read_bytes())
    write_meta(startup_path, startup.convert("RGB"))
    print(f"Prepared {len(emblems)} emblems, {len(obstacles)} obstacles and 2 backgrounds.")
    print(f"Bundle source bytes: {sum(p.stat().st_size for p in TARGET.iterdir() if p.suffix != '.meta')}")


if __name__ == "__main__":
    prepare()
