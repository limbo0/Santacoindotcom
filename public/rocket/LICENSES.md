# Midnight Rocket: third-party assets

Everything else in the game (buildings, rocket, fireworks, signs, sound) is made in code for this site.

## Textures and HDRI: Poly Haven, CC0 1.0

All files below were downloaded at 1K from Poly Haven and converted to KTX2 (textures). They are public domain under CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

| File in `tex/` or `env/` | Poly Haven asset |
| --- | --- |
| `asphalt_diff`, `asphalt_nor`, `asphalt_arm` | Asphalt 01: https://polyhaven.com/a/asphalt_01 |
| `plaster_diff`, `plaster_nor`, `plaster_arm` | Beige Wall 001: https://polyhaven.com/a/beige_wall_001 |
| `concrete_diff`, `concrete_nor`, `concrete_arm` | Concrete Wall 008: https://polyhaven.com/a/concrete_wall_008 |
| `metal_diff`, `metal_nor`, `metal_arm` | Metal Plate: https://polyhaven.com/a/metal_plate |
| `pavement_diff`, `pavement_nor`, `pavement_arm` | Pavement 02: https://polyhaven.com/a/pavement_02 |
| `brick_diff`, `brick_nor`, `brick_arm` | Red Brick: https://polyhaven.com/a/red_brick |
| `night_1k.hdr` | Modern Buildings Night: https://polyhaven.com/a/modern_buildings_night |

## Basis Universal transcoder

`basis/basis_transcoder.js` and `basis/basis_transcoder.wasm` are copied from three.js (`examples/jsm/libs/basis`). Basis Universal is by Binomial LLC under the Apache License 2.0: https://github.com/BinomialLLC/basis_universal

## Libraries

three.js (MIT), postprocessing (Zlib) and n8ao (CC0) are bundled from npm under their own licences.

## Fonts

The same as the rest of the site: Luckiest Guy (Apache License 2.0) and Fredoka (SIL Open Font License 1.1), both from Google Fonts.

`fonts/rocket-jp.woff`, used for the Japanese signs on the Shibuya street, is a subset of Noto Sans CJK JP (ExtraBold instance) cut down to the characters the signs use and renamed RocketJP. Noto Sans CJK is © 2014-2021 Adobe, with Reserved Font Name "Source", under the SIL Open Font License 1.1. The licence is in `fonts/OFL.txt`; the font is at https://github.com/notofonts/noto-cjk
