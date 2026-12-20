from pathlib import Path
from io import BytesIO
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "assets" / "art"
MARKETING = ROOT / "marketing"
MARKETING.mkdir(exist_ok=True)

AVATAR_SVG = r"""
<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs>
    <radialGradient id="bg" cx=".5" cy=".32" r=".78"><stop stop-color="#747fc4"/><stop offset=".55" stop-color="#403566"/><stop offset="1" stop-color="#171936"/></radialGradient>
    <radialGradient id="skin" cx=".42" cy=".27" r=".8"><stop stop-color="#fff3d9"/><stop offset=".65" stop-color="#ffd2b3"/><stop offset="1" stop-color="#ec9ba1"/></radialGradient>
    <linearGradient id="hair" x1=".15" y1="0" x2=".82" y2="1"><stop stop-color="#76628e"/><stop offset=".45" stop-color="#3c2c51"/><stop offset="1" stop-color="#211b3a"/></linearGradient>
    <linearGradient id="robe" x1=".2" y1="0" x2=".8" y2="1"><stop stop-color="#f8e2d1"/><stop offset=".38" stop-color="#e9aac0"/><stop offset="1" stop-color="#9e6aa0"/></linearGradient>
    <linearGradient id="mint" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#e7f2da"/><stop offset=".5" stop-color="#a8d9d0"/><stop offset="1" stop-color="#608eaa"/></linearGradient>
  </defs>
  <circle cx="72" cy="72" r="70" fill="url(#bg)"/><circle cx="72" cy="72" r="67" fill="none" stroke="#f5d39c" stroke-width="2" opacity=".72"/>
  <path d="M111 28c-10-7-22-3-27 5 10-1 18 4 21 12 3-5 6-11 6-17Z" fill="#ffe6a8"/>
  <path d="M24 35l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z M119 88l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5Z" fill="#ffe7b2"/>
  <circle cx="32" cy="21" r="2" fill="#b9eee4"/><circle cx="111" cy="111" r="2" fill="#b9eee4"/>
  <path d="M42 112c7-15 18-22 30-22s25 8 31 22c-17 12-43 13-61 0Z" fill="url(#robe)" stroke="#704d79" stroke-width="2"/>
  <path d="M54 100c7 8 25 11 36 0l8 15H46Z" fill="#f9d99f" stroke="#a16b76" stroke-width="1.5"/>
  <path d="M59 94l13 13 13-13 7 6-20 18-20-18Z" fill="url(#mint)" stroke="#51778b" stroke-width="1.7"/>
  <path d="M49 85c-5-20 3-35 23-38 21-3 34 10 30 31-3 19-18 28-33 27-12-1-18-8-20-20Z" fill="url(#skin)" stroke="#8d5a73" stroke-width="2"/>
  <path d="M48 64c-2-22 10-37 28-38 20-2 32 12 30 27-2 6-7 10-12 12-7-10-17-14-30-11-5 1-10 4-16 10Z" fill="url(#hair)" stroke="#2c213f" stroke-width="2.4"/>
  <path d="M54 64c4-9 10-14 19-15 9-1 17 2 22 8-8 0-12 4-16 9-8-5-16-5-25-2Z" fill="#493557"/>
  <path d="M69 35c3-9 12-14 20-11 5 2 8 7 7 12-7-4-15-3-23 2Z" fill="#604670" stroke="#2c213f" stroke-width="1.7"/>
  <path d="M77 24c2-8 9-13 16-11 5 2 7 6 6 10-6-3-13-2-22 1Z" fill="#3a294d"/>
  <path d="M65 25c-2-5 2-10 8-11 5-1 9 2 10 6-6 0-12 2-18 5Z" fill="#f0c26f" stroke="#a7666f" stroke-width="1.2"/>
  <path d="M62 68c4-3 9-3 13 0M86 67c4-3 9-2 12 1" fill="none" stroke="#74475d" stroke-width="1.8" stroke-linecap="round"/>
  <ellipse cx="65" cy="79" rx="10" ry="12" fill="#fffaf0" stroke="#3b2948" stroke-width="1.5"/><ellipse cx="94" cy="78" rx="10" ry="12" fill="#fffaf0" stroke="#3b2948" stroke-width="1.5"/>
  <ellipse cx="68" cy="81" rx="5" ry="7" fill="#30213f"/><ellipse cx="91" cy="80" rx="5" ry="7" fill="#30213f"/>
  <circle cx="70" cy="78" r="2.2" fill="white"/><circle cx="93" cy="77" r="2.2" fill="white"/>
  <circle cx="62" cy="87" r="6" fill="#f58da0" opacity=".52"/><circle cx="98" cy="86" r="6" fill="#f58da0" opacity=".52"/>
  <path d="M80 87c-2 2-2 5 1 6" fill="none" stroke="#d9887e" stroke-width="1.2" stroke-linecap="round"/><path d="M76 98q5 5 10 0" fill="none" stroke="#ad5f75" stroke-width="2" stroke-linecap="round"/>
  <path d="M48 93c-9-3-14 2-18 9 9-1 16-3 22-8ZM104 91c9-2 14 4 17 11-8-1-15-4-21-9Z" fill="url(#mint)" stroke="#52788d" stroke-width="1.7"/>
  <path d="M35 103c-5 5-10 9-15 10 8 3 17-1 24-7M111 102c5 5 10 8 15 9-8 4-17 0-24-6" fill="none" stroke="#ffe4c6" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M53 112c12 6 27 6 39 0" fill="none" stroke="#fff0d0" stroke-width="2" opacity=".8"/>
</svg>
"""

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=r"C:/Program Files/Google/Chrome/Application/chrome.exe", headless=True)
    page = browser.new_page(viewport={"width": 144, "height": 144}, device_scale_factor=2)
    page.set_content(AVATAR_SVG)
    avatar = page.locator("svg").screenshot(omit_background=False)
    browser.close()

avatar_image = Image.open(BytesIO(avatar)).convert("RGBA").resize((144, 144), Image.Resampling.LANCZOS)
avatar_image.save(ART / "avatar-chang-e.png", optimize=True)
avatar_image.save(MARKETING / "avatar-chang-e-144.png", optimize=True)

canvas = Image.new("RGBA", (558, 130), (0, 0, 0, 0))
font = ImageFont.truetype("C:/Windows/Fonts/simkai.ttf", 78)
draw = ImageDraw.Draw(canvas)
text = "嫦娥冲上月"
bbox = draw.textbbox((0, 0), text, font=font, stroke_width=1)
x = (canvas.width - (bbox[2] - bbox[0])) // 2
y = (canvas.height - (bbox[3] - bbox[1])) // 2 - bbox[1]
shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
shadow_draw = ImageDraw.Draw(shadow)
shadow_draw.text((x, y + 5), text, font=font, fill="#151332c9", stroke_width=4, stroke_fill="#151332c9")
canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(5)))
ImageDraw.Draw(canvas).text((x, y), text, font=font, fill="#fff0d6", stroke_width=2, stroke_fill="#fff0d6")
canvas.save(ART / "lettering-title.png", optimize=True)

print("created", ART / "avatar-chang-e.png", MARKETING / "avatar-chang-e-144.png", ART / "lettering-title.png")
