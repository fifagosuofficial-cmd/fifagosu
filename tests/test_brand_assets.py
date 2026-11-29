import runpy
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

def test_brand_output(tmp_path):
    generate = runpy.run_path(str(ROOT/"site/brand_assets.py"))["generate"]
    generate(tmp_path)
    for name, size in [("icon-192-v2.png",(192,192)),("icon-512-v2.png",(512,512)),("apple-touch-icon-v2.png",(180,180)),("og-image-v2.png",(1200,630))]:
        with Image.open(tmp_path/name) as im:
            assert im.size == size
    with Image.open(tmp_path/"fifagosu-logo-480.png") as light, Image.open(tmp_path/"fifagosu-logo-dark-480.png") as dark:
        assert light.mode == dark.mode == "RGBA"
        assert light.size == dark.size
        assert light.getpixel((0,0))[3] == 0
        assert dark.getpixel((0,0))[3] == 0
