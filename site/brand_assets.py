"""Generate the approved goal-frame brand assets from the same vector coordinates as the SVGs."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops

DARK = ["25,115 43,115 67,38 359,38 353,73 370,73 379,21 53,21","90,50 87,59 91,59 82,89 77,89 74,99 114,99 118,89 112,89 121,59 125,59 128,50","104,59 109,59 100,89 94,89","146,48 134,49 118,104 130,104","154,50 152,59 156,59 147,89 142,89 139,99 178,99 181,89 177,89 186,59 190,59 192,50","168,59 174,59 165,89 159,89","209,49 197,49 181,104 193,104 201,77 209,77 211,68 204,68","224,50 221,59 260,59 253,85 264,85 275,50","205,101 265,101 268,92 239,92 245,71 233,71 227,92 208,92","340,65 325,60 320,54 321,49 308,49 307,52 298,60 281,66 281,75 299,70 310,63 321,71 334,74","337,79 276,79 274,88 297,88 293,104 305,104 310,88 334,88"]
SUB = ["117,117 108,117 105,130 108,130 109,124 114,124 115,122 110,122 111,119 117,119","135,117 132,117 129,130 132,130","161,117 152,117 149,130 152,130 154,124 158,124 159,122 154,122 155,119 161,119","183,117 180,117 172,130 175,130 178,126 182,126 183,130 186,130","181,120 182,124 179,124","205,118 202,122 202,127 204,130 212,130 215,123 209,123 209,125 212,125 211,127 207,128 204,125 205,121 208,119 211,119 213,120 215,118 213,116 207,117","245,119 242,116 236,116 232,119 230,124 231,128 234,130 240,130 244,127 246,123","240,119 243,121 242,125 239,128 236,128 233,125 234,121 237,119","271,117 267,116 263,117 261,120 262,123 268,126 266,128 263,128 261,126 259,128 262,130 268,130 271,127 270,124 264,120 266,118 270,120","288,117 286,124 286,128 289,130 294,130 297,128 300,117 297,117 295,125 292,128 289,127 289,123 291,117"]
ACCENT = ["350,85 348,103 365,103 368,85"]
ICON = ["8,46 13,18 57,18 54,32 48,32 50,24 18,24 14,46","24,29 35,29 34,33 27,33 26,36 33,36 32,40 25,40 23,46 18,46","41,29 47,29 50,31 47,35 44,33 40,34 37,39 38,42 42,42 43,39 40,39 41,36 49,36 46,44 42,47 36,47 32,44 32,40 35,33"]
ICON_ACCENT = ["47,39 53,39 52,46 46,46"]
GREEN = "#78F321"

def paint(im, shapes, color, scale, origin):
    mask = Image.new("1", im.size)
    for shape in shapes:
        layer = Image.new("1", im.size)
        points = [tuple(map(float, p.split(","))) for p in shape.split()]
        ImageDraw.Draw(layer).polygon([(round((x-origin[0])*scale), round((y-origin[1])*scale)) for x,y in points], fill=1)
        mask = ImageChops.logical_xor(mask, layer)
    im.paste(color, (0, 0, *im.size), mask.convert("L"))

def wordmark(width, dark=False):
    height = round(width * 119 / 364)
    im = Image.new("RGBA", (width*3, height*3))
    for paths, color in ((DARK, "#FFFFFF" if dark else "#101820"), (SUB, "#D4D9DE" if dark else "#59616A"), (ACCENT, GREEN)):
        paint(im, paths, color, width*3/364, (20,16))
    return im.resize((width,height), Image.Resampling.LANCZOS)

def icon(size):
    im = Image.new("RGBA", (size*3, size*3))
    ImageDraw.Draw(im).rounded_rectangle((0,0,size*3-1,size*3-1), radius=round(size*3*14/64), fill="#101820")
    paint(im, ICON, "#FFFFFF", size*3/64, (0,0))
    paint(im, ICON_ACCENT, GREEN, size*3/64, (0,0))
    return im.resize((size,size), Image.Resampling.LANCZOS)

def generate(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    light, dark = wordmark(480), wordmark(480, True)
    light.save(directory/"fifagosu-logo-480.png")
    light.save(directory/"fifagosu-logo-480.webp", lossless=True)
    dark.save(directory/"fifagosu-logo-dark-480.png")
    for size, name in ((32,"icon-32"),(192,"icon-192"),(512,"icon-512"),(180,"apple-touch-icon")):
        img = icon(size)
        for suffix in ("", "-v2"):
            img.save(directory/(name+suffix+".png"))
    for name in ("favicon.ico","favicon-v2.ico"):
        icon(64).save(directory/name, sizes=[(16,16),(32,32),(48,48),(64,64)])
    og = Image.new("RGB",(1200,630),"#101820")
    mark = wordmark(920,True)
    og.paste(mark,((1200-mark.width)//2,(630-mark.height)//2),mark)
    for name in ("og-image.png","og-image-v2.png"):
        og.save(directory/name,optimize=True)

if __name__ == "__main__":
    generate(Path(__file__).parent/"brand")
