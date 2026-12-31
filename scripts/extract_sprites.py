"""
Extracts clean transparent WebP sprites and portrait images from Nano Banana sheets
using border-seeded flood-fill chroma-key removal + edge color despill, and emits
src/assets.js with compact inline WebP data URIs for zero-build docs/index.html.
"""

import base64
import io
import json
import os
from collections import deque
import numpy as np
from PIL import Image

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/8777483b-864b-4103-aadf-54edb4200aea"
OUT_DIR = "/home/antigravity/organic-polis/assets/sprites"
os.makedirs(OUT_DIR, exist_ok=True)


def remove_chroma_floodfill(img: Image.Image, key: str = "green") -> Image.Image:
    """
    Flood-fills exterior background pixels matching pure green (#00FF00) or magenta (#FF00FF),
    then applies soft feathering + despill strictly along the boundary ring so internal
    foliage/moss or crimson cloaks are 100% untouched!
    """
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]

    if key == "green":
        # Strong neon-green excess relative to red & blue
        chroma = g - np.maximum(r, b)
        is_bg_cand = (g > 135) & (chroma > 52)
    else:
        # Magenta: both red & blue much higher than green
        chroma = np.minimum(r, b) - g
        is_bg_cand = (r > 135) & (b > 135) & (chroma > 52)

    # Border-seeded BFS flood fill
    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_bg_cand[ny, nx]:
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    # Also catch isolated bright chroma holes inside arches/awnings (e.g., aqueduct/watermill/ruin gaps)
    if key == "green":
        pure_hole = (g > 155) & (chroma > 75) & (r < 95) & (b < 95)
    else:
        pure_hole = (r > 185) & (b > 185) & (g < 85)
    bg_mask |= pure_hole

    # 2-pixel dilation ring adjacent to background for anti-aliased edge despill & alpha feather
    dilated1 = bg_mask.copy()
    dilated1[1:, :] |= bg_mask[:-1, :]
    dilated1[:-1, :] |= bg_mask[1:, :]
    dilated1[:, 1:] |= bg_mask[:, :-1]
    dilated1[:, :-1] |= bg_mask[:, 1:]

    dilated2 = dilated1.copy()
    dilated2[1:, :] |= dilated1[:-1, :]
    dilated2[:-1, :] |= dilated1[1:, :]
    dilated2[:, 1:] |= dilated1[:, :-1]
    dilated2[:, :-1] |= dilated1[:, 1:]

    edge_ring = dilated2 & (~bg_mask)

    alpha = np.where(bg_mask, 0.0, 255.0)

    # Despill and soft-alpha on the 2px exterior fringe
    if key == "green":
        spill = np.clip((g - np.maximum(r, b)) / 90.0, 0.0, 1.0)
        fringe = edge_ring & (chroma > 14)
        alpha = np.where(fringe, 255.0 * (1.0 - np.clip((chroma - 14) / 48.0, 0.0, 0.92)), alpha)
        # Clamp green down to max(r, b) on fringe to eliminate any green halo
        new_g = np.where(edge_ring, np.minimum(g, np.maximum(r, b) + 6.0), g)
        rgba[:, :, 1] = new_g
    else:
        fringe = edge_ring & (chroma > 14)
        alpha = np.where(fringe, 255.0 * (1.0 - np.clip((chroma - 14) / 48.0, 0.0, 0.92)), alpha)
        # Pull magenta fringe back to neutral gray/warm shadow
        avg_rb = (r + b) * 0.5
        excess = np.maximum(0.0, np.minimum(r, b) - g)
        rgba[:, :, 0] = np.where(edge_ring & (excess > 10), np.maximum(g, r - excess * 0.85), r)
        rgba[:, :, 2] = np.where(edge_ring & (excess > 10), np.maximum(g, b - excess * 0.85), b)

    rgba[:, :, 3] = np.clip(alpha, 0, 255)
    out = Image.fromarray(rgba.astype(np.uint8), "RGBA")

    # Trim transparent bounding box with 4px padding
    bbox = out.getbbox()
    if bbox:
        x0, y0, x1, y1 = bbox
        x0 = max(0, x0 - 4)
        y0 = max(0, y0 - 4)
        x1 = min(w, x1 + 4)
        y1 = min(h, y1 + 4)
        out = out.crop((x0, y0, x1, y1))
    return out


def encode_webp_data_uri(img: Image.Image, max_dim: int, quality: int = 82) -> str:
    copy = img.copy()
    copy.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    copy.save(buf, format="WEBP", quality=quality, method=6)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/webp;base64,{b64}", copy


def slice_grid(path: str, cols: int, rows: int, trim_margin: float = 0.0):
    img = Image.open(path)
    w, h = img.size
    cw, ch = w / cols, h / rows
    cells = []
    for r in range(rows):
        for c in range(cols):
            mx = cw * trim_margin
            my = ch * trim_margin
            box = (int(c * cw + mx), int(r * ch + my), int((c + 1) * cw - mx), int((r + 1) * ch - my))
            cells.append(img.crop(box))
    return cells


def main():
    sheets_2x2 = [
        ("buildings_residential_sheet_1798731670061.jpg", "green", 220, ["hut", "farm", "lodge", "townhouse"]),
        ("buildings_industry_sheet_1798731665192.jpg", "green", 230, ["watermill", "workshop", "warehouse", "manor"]),
        ("buildings_civic_sheet_1798731666364.jpg", "green", 230, ["citadel", "seawall", "aqueduct", "ruin"]),
        ("trees_vehicles_sheet_1798731693872.jpg", "magenta", 156, ["tree_oak", "tree_pine", "cart", "boat"]),
        ("villagers_sheet_1798731692268.jpg", "magenta", 120, ["villager_farmer", "villager_worker", "villager_merchant", "villager_noble"]),
    ]

    sprites_data = {}
    preview_tiles = []

    for filename, key, max_dim, names in sheets_2x2:
        full_path = os.path.join(ARTIFACT_DIR, filename)
        cells = slice_grid(full_path, 2, 2, trim_margin=0.01)
        for name, cell in zip(names, cells):
            cutout = remove_chroma_floodfill(cell, key=key)
            uri, resized = encode_webp_data_uri(cutout, max_dim=max_dim, quality=82)
            resized.save(os.path.join(OUT_DIR, f"{name}.webp"), format="WEBP", quality=85)
            sprites_data[name] = uri
            preview_tiles.append((name, resized))
            print(f"  [sprite] {name:18s} {resized.size[0]}x{resized.size[1]}  ({len(uri)/1024:.1f} KB)")

    # Extract 8 oil-painted citizen vocation portraits (4x2 grid)
    portraits_path = os.path.join(ARTIFACT_DIR, "citizen_portraits_sheet_1798731670576.jpg")
    portrait_names = ["fisher", "farmer", "woodcutter", "miller", "mason", "smith", "merchant", "landowner"]
    p_cells = slice_grid(portraits_path, 4, 2, trim_margin=0.04)
    portraits_data = {}
    for name, cell in zip(portrait_names, p_cells):
        uri, resized = encode_webp_data_uri(cell.convert("RGB"), max_dim=172, quality=82)
        resized.save(os.path.join(OUT_DIR, f"portrait_{name}.webp"), format="WEBP", quality=85)
        portraits_data[name] = uri
        print(f"  [portrait] {name:16s} {resized.size[0]}x{resized.size[1]}  ({len(uri)/1024:.1f} KB)")

    # Build verification contact sheet on lush grass background to visually check cutouts!
    cols = 5
    rows = (len(preview_tiles) + cols - 1) // cols
    tile_sz = 180
    sheet = Image.new("RGBA", (cols * tile_sz, rows * tile_sz), (92, 138, 68, 255))
    for idx, (name, im) in enumerate(preview_tiles):
        r, c = divmod(idx, cols)
        thumb = im.copy()
        thumb.thumbnail((tile_sz - 16, tile_sz - 16), Image.Resampling.LANCZOS)
        ox = c * tile_sz + (tile_sz - thumb.size[0]) // 2
        oy = r * tile_sz + (tile_sz - thumb.size[1]) // 2
        sheet.alpha_composite(thumb, (ox, oy))
    sheet_path = os.path.join(ARTIFACT_DIR, "scratch", "sprite_cutout_check.png")
    os.makedirs(os.path.dirname(sheet_path), exist_ok=True)
    sheet.save(sheet_path)
    print(f"\nSaved visual check contact sheet: {sheet_path}")

    # Emit src/assets.js
    js_lines = [
        "/**",
        " * Organic Polis — Illustrated Painterly Sprite & Citizen Portrait Asset Atlas",
        " * Auto-generated from Nano Banana painterly artwork into inline WebP data URIs.",
        " */",
        "",
        f"export const SPRITE_URIS = {json.dumps(sprites_data, indent=2)};",
        "",
        f"export const PORTRAIT_URIS = {json.dumps(portraits_data, indent=2)};",
        "",
        "export const GAME_SPRITES = {};",
        "",
        "export function loadGameAssets(onReady) {",
        "  const keys = Object.keys(SPRITE_URIS);",
        "  let loaded = 0;",
        "  for (let i = 0; i < keys.length; i++) {",
        "    const k = keys[i];",
        "    const img = new Image();",
        "    img.onload = () => {",
        "      GAME_SPRITES[k] = img;",
        "      loaded++;",
        "      if (loaded === keys.length && onReady) onReady(GAME_SPRITES);",
        "    };",
        "    img.onerror = () => {",
        "      loaded++;",
        "      if (loaded === keys.length && onReady) onReady(GAME_SPRITES);",
        "    };",
        "    img.src = SPRITE_URIS[k];",
        "  }",
        "}",
        "",
    ]
    out_js = "/home/antigravity/organic-polis/src/assets.js"
    with open(out_js, "w", encoding="utf-8") as f:
        f.write("\n".join(js_lines))
    total_kb = os.path.getsize(out_js) / 1024.0
    print(f"Wrote {out_js} ({total_kb:.1f} KB total for {len(sprites_data)} sprites + {len(portraits_data)} portraits)")


if __name__ == "__main__":
    main()
