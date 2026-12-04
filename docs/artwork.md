# Artwork and map conventions

The worlds are fictional. Their color, elevation, weather, ring and sky maps come from the project's [procedural generator](../src/scene/art/generate.py). The [review images and walkthrough](v6/README.md) are browser captures. The explorer does not stream footage, fetch satellite imagery or require a texture service.

## What ships

| Asset | Meaning |
| --- | --- |
| `ocean.webp`, `ember.webp`, `ice.webp`, `ringed.webp` | Surface color, sampled by longitude and latitude |
| `ocean-detail.webp` | Red encodes land, green encodes broad weather coverage and blue encodes relief |
| `ember-detail.webp`, `ice-detail.webp` | Blue supplies height for displacement, fine normals and horizon shadows |
| `rings.webp` | Red controls optical density across the ring radius |
| `nebula.webp` | Directional background behind the procedural star field |
| `*-thumb.webp` | Small illustrations for the picker and graphics-free view |

The [catalog](../src/engine/catalog.ts) gives Selene and Rime their own tilt, longitude, relief, color and rotation. They reuse rocky and icy maps. Their thumbnails come from the live renderer. The optional Frost example also reuses maps.

The engine fetches each unique full map URL once per instance. Compressed download size differs from GPU memory usage because the images are decoded and mipmapped. Adding a world that shares maps still adds geometry, materials and rendering work.

## Regenerate the art

The checked-in maps are ready to use. Regeneration is optional and replaces the corresponding files under `public/art`. Use a separate checkout to compare changes. The Python generator needs NumPy and Pillow with WebP support.

```sh
python3 src/scene/art/generate.py ice
python3 src/scene/art/generate.py
```

The first command regenerates the ice preset. The second regenerates the whole base set. Library versions can affect encoded bytes.

To capture the two moon thumbnails again, run the development server on port 5173 and use `PW_CHANNEL=chrome node scripts/moon-thumbnails.mjs`. The script hides the other bodies and draws each moon against a transparent margin.

For custom maps, start with the [layer reference](engine.md#planet-features) and [sampling code](../src/engine/materials/sampling.ts). Check the longitude seam, poles and grazing views at several zoom levels. Keep radial ring data separate from globe maps.
