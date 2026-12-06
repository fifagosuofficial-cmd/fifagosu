"""Extract the original Gosunyang character poses into transparent report sprites.
Only edge-connected neutral background is removed; enclosed white fur is preserved.
"""
from collections import deque
from pathlib import Path
from PIL import Image

TILES = (6, 7, 9, 10, 11, 12, 13, 14, 15)
W, H = 300, 210

def cutout(tile):
    im = tile.convert("RGBA")
    px = im.load()
    # Cream/light gray backgrounds in these original expression tiles.
    def background(x, y):
        r, g, b, a = px[x, y]
        return a == 0 or (min(r, g, b) >= 170 and max(r, g, b) - min(r, g, b) <= 42)
    seen = set()
    todo = deque((x, y) for x in range(W) for y in (0, H-1))
    todo.extend((x, y) for y in range(H) for x in (0, W-1))
    while todo:
        x, y = todo.popleft()
        if (x, y) in seen or not (0 <= x < W and 0 <= y < H) or not background(x, y):
            continue
        seen.add((x, y))
        px[x, y] = (0, 0, 0, 0)
        todo.extend(((x-1,y),(x+1,y),(x,y-1),(x,y+1)))
    # Remove detached comic marks and incidental neighboring tile fragments.
    remain = {(x,y) for y in range(H) for x in range(W) if px[x,y][3]}
    best = set()
    while remain:
        seed = remain.pop()
        group = {seed}
        todo = deque([seed])
        while todo:
            x,y = todo.popleft()
            for p in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if p in remain:
                    remain.remove(p)
                    group.add(p)
                    todo.append(p)
        if len(group) > len(best):
            best = group
    for y in range(H):
        for x in range(W):
            if (x,y) not in best:
                px[x,y] = (0,0,0,0)
    alpha = im.getchannel("A")
    assert alpha.getextrema() == (0,255) and len(best) > 6000, "Invalid character cutout"
    bounds = alpha.getbbox()
    return im.crop(bounds)

def generate(directory):
    directory = Path(directory)
    original = Image.open(directory / "gosunyang-art.webp")
    assert original.size == (1200,1050)
    sheet = Image.new("RGBA", (1200, 1050))
    for i in TILES:
        x,y = i%4*W,i//4*H
        sprite = cutout(original.crop((x,y,x+W,y+H)))
        sprite.thumbnail((W-12,H-8), Image.Resampling.LANCZOS)
        sheet.alpha_composite(sprite,(x+(W-sprite.width)//2,y+H-sprite.height-4))
    sheet.save(directory / "gosunyang-cutouts.png", optimize=True)
