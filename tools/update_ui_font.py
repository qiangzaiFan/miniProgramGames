"""Extend the licensed Noto Sans SC subset for current game labels, preserving old glyphs."""
from pathlib import Path
import argparse
import json
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT/'assets/fonts/NotoSansSC-MoonUI.ttf'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source',default='C:/Windows/Fonts/NotoSansSC-VF.ttf')
    args = parser.parse_args()
    old = TTFont(TARGET)
    keep = set(old.getBestCmap())
    old.close()
    text = '\n'.join(p.read_text(encoding='utf-8') for p in (ROOT/'assets/scripts').glob('*.ts'))
    required = {ord(c) for c in text if not c.isspace()}
    missing = required-keep
    if not missing:
        print('UI font already covers current sources.')
        return
    font = TTFont(args.source)
    available = set(font.getBestCmap())
    assert not (required-available), sorted(required-available)
    options = subset.Options()
    options.name_IDs = ['*']
    options.name_legacy = True
    options.name_languages = ['*']
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=keep|required)
    subsetter.subset(font)
    font.save(TARGET)
    font.close()
    print(json.dumps({'added_codepoints':sorted(missing),'file_bytes':TARGET.stat().st_size}))


if __name__ == '__main__':
    main()
