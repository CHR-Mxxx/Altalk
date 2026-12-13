"""Compose flat 128px Minecraft head avatars from raw 64x64 skins.

Reads %TEMP%/altalk-mc-heads/map.json + raw/<id>.png (written by
render-mc-heads.js), then writes assets/img/avatars/mc_<id>.png.

Why: skin CDNs return head renders without the hat/overlay layer, so
characters like Dream show a blank face. Composing the base face +
hat layer gives the recognizable skin head.
"""
import json
import os
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TMP = Path(os.environ.get("TEMP", "/tmp")) / "altalk-mc-heads"
RAW = TMP / "raw"
MAP = TMP / "map.json"
OUT = ROOT / "assets" / "img" / "avatars"

def head_from_skin(skin: Image.Image) -> Image.Image:
    skin = skin.convert("RGBA")
    base = skin.crop((8, 8, 16, 16))
    head = Image.new("RGBA", (8, 8), (0, 0, 0, 0))
    head.alpha_composite(base, (0, 0))
    if skin.width >= 64 and skin.height >= 64:
        hat = skin.crop((40, 8, 48, 16))
        head.alpha_composite(hat, (0, 0))
    return head.resize((128, 128), Image.Resampling.NEAREST)

def main():
    entries = json.loads(MAP.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    done = 0
    for e in entries:
        raw = RAW / f"{e['id']}.png"
        if not raw.exists():
            print("MISSING", e["id"])
            continue
        try:
            img = Image.open(raw)
            head = head_from_skin(img)
            head.save(OUT / f"mc_{e['id']}.png")
            done += 1
            print("OK", e["id"], e["name"])
        except Exception as exc:
            print("FAIL", e["id"], exc)
    print("DONE", done, "of", len(entries))

if __name__ == "__main__":
    main()
