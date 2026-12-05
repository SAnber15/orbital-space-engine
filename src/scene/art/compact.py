"""Bake the optional smaller sampling maps. Run after generate.py and relief.py."""
from pathlib import Path

from PIL import Image

art = Path(__file__).resolve().parents[3] / "public" / "art"
out = art / "compact"
out.mkdir(exist_ok=True)
for source in sorted(art.glob("*.webp")):
    if source.stem.endswith("-thumb") or source.stem == "rings":
        continue  # Keep thumbnails and the narrow radial ring profile unchanged.
    with Image.open(source) as image:
        small = image.convert("RGB").resize(
            (image.width // 2, image.height // 2), Image.Resampling.BOX
        )
        # Heights, coverage and gradient channels are independent scalar fields.
        # Do not apply another round of chroma subsampling to packed data.
        packed = source.stem.endswith(("-detail", "-relief"))
        small.save(out / source.name, lossless=packed, quality=86, method=6)
