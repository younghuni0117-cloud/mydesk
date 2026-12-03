"""Convert vendored Apache-2.0 MuJoCo heightmaps; requires Pillow only at build time."""
from pathlib import Path
from PIL import Image
import json
root = Path(__file__).resolve().parent.parent
maps = {}
for name, size in [('barkour', (280, 240)), ('mujoco', (32, 32))]:
    image = Image.open(root / 'assets/terrain' / (name + '.png')).convert('RGB')
    # MuJoCo uses the RGB average as elevation. Area downsampling limits tiny obstacles.
    image = image.resize(size, Image.Resampling.BOX)
    values = [round(sum(pixel) / 3) for pixel in image.getdata()]
    low, high = min(values), max(values)
    maps[name] = dict(colors=[list(p) for p in image.getdata()] if name=='mujoco' else None, width=size[0], height=size[1], values=[round((v-low)/(high-low), 5) for v in values])
(root / 'assets/terrain/heightmaps.mjs').write_text('// Derived from vendored MuJoCo PNGs; see PROVENANCE.md. Do not edit by hand.\nexport const HEIGHTMAPS=' + json.dumps(maps, separators=(',', ':')) + ';\n')
