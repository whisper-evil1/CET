"""把星宠语（star-pet-language）的宠物素材整理进站点。

用法（在 cet-reader 目录下）：
    python scripts/build-pet-assets.py [star-pet-language 仓库路径]

做三件事，只做这三件：
  1. 从 assets/pets/<id>/frames 里取 9 只宠物站点用得到的 5 个姿态
     （idle / greet / interact / drag / sleep），裁到同一内容框、缩到 240px 内、转 WebP，
     输出到 public/pet/<id>/<action>-<i>.webp。
     3D 小屋、2D 小窝、飞行/跑动/降落伞/待机小动作一律不带 —— 网站里用不到。
  2. 把展示厅里的宠物文案（名字/英文名/属性/标签/简介/口头禅）、pets.json 的陪伴台词、
     各动作帧数，写进 src/lib/pet/catalog.ts。
  3. 打印每只宠物的产物体积，方便发现异常。

素材归属：星狐、奶糖、团团、布丁、可可、莓莓、泡泡、芽芽、云汐来自 star-pet-language 仓库自带素材。
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else (ROOT.parent / "_ref" / "star-pet-language")

OUT_IMG = ROOT / "public" / "pet"
OUT_TS = ROOT / "src" / "lib" / "pet" / "catalog.ts"

ACTIONS = ["idle", "greet", "interact", "drag", "sleep"]
MAX_SIDE = 240
PAD = 6
QUALITY = 84


def load_showcase_meta() -> list[dict]:
    raw = (SRC / "showcase" / "data" / "pets.js").read_text(encoding="utf-8")
    return json.loads(raw[raw.index("[") : raw.rindex("]") + 1])


def load_lines() -> dict[str, list[str]]:
    data = json.loads((SRC / "pets.json").read_text(encoding="utf-8"))
    return {p["id"]: p.get("lines", []) for p in data["pets"]}


def union_bbox(frames: dict[str, list[Image.Image]]) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = 10**9, 10**9, -1, -1
    for ims in frames.values():
        for im in ims:
            bb = im.getchannel("A").getbbox()
            if not bb:
                continue
            x0, y0, x1, y1 = min(x0, bb[0]), min(y0, bb[1]), max(x1, bb[2]), max(y1, bb[3])
    if x1 < 0:
        raise SystemExit("empty frames")
    return x0, y0, x1, y1


def main() -> None:
    if not SRC.is_dir():
        raise SystemExit(f"找不到星宠语仓库：{SRC}")
    meta = load_showcase_meta()
    lines = load_lines()

    OUT_IMG.mkdir(parents=True, exist_ok=True)
    entries: list[dict] = []

    for m in meta:
        pid = m["id"]
        fdir = SRC / "assets" / "pets" / pid / "frames"
        manifest = json.loads((fdir / "manifest.json").read_text(encoding="utf-8"))

        # 先读全部姿态帧，算一个所有姿态共用的裁剪框，保证换姿态时角色不跳位
        frames: dict[str, list[Image.Image]] = {}
        for act in ACTIONS:
            n = manifest["actions"][act]["frames"]
            frames[act] = [
                Image.open(fdir / act / f"frame_{i:02d}.png").convert("RGBA") for i in range(n)
            ]
        x0, y0, x1, y1 = union_bbox(frames)
        x0, y0 = max(0, x0 - PAD), max(0, y0 - PAD)
        x1, y1 = min(frames["idle"][0].width, x1 + PAD), min(frames["idle"][0].height, y1 + PAD)
        cw, ch = x1 - x0, y1 - y0
        k = min(1.0, MAX_SIDE / max(cw, ch))
        ow, oh = max(1, round(cw * k)), max(1, round(ch * k))

        odir = OUT_IMG / pid
        odir.mkdir(parents=True, exist_ok=True)
        size = 0
        counts: dict[str, int] = {}
        for act in ACTIONS:
            counts[act] = len(frames[act])
            for i, im in enumerate(frames[act]):
                out = im.crop((x0, y0, x1, y1)).resize((ow, oh), Image.LANCZOS)
                fp = odir / f"{act}-{i}.webp"
                out.save(fp, "WEBP", quality=QUALITY, method=6)
                size += fp.stat().st_size

        entries.append(
            {
                "id": pid,
                "name": m["name"],
                "no": m["no"],
                "en": m["en"],
                "element": m["element"],
                "accent": m["accent"],
                "tags": m["tags"],
                "desc": m["desc"],
                "quote": m["quote"],
                "lines": lines.get(pid, []),
                "frames": counts,
            }
        )
        print(f"{pid:9s} {ow}x{oh}  {size / 1024:6.1f} KB  frames={counts}")

    # 生成 catalog.ts
    def q(s: str) -> str:
        return json.dumps(s, ensure_ascii=False)

    out: list[str] = []
    out.append("/**")
    out.append(" * 星宠伙伴目录 —— 由 scripts/build-pet-assets.py 从 star-pet-language 仓库生成，不要手改。")
    out.append(" *")
    out.append(" * 帧图在 public/pet/<id>/<action>-<i>.webp。每只只保留站点用得到的 5 个姿态：")
    out.append(" *   idle（待机）/ greet（见面）/ interact（被摸）/ drag（被拎起）/ sleep（打盹）。")
    out.append(" * 素材为星宠语仓库自带宠物图；台词取自该仓库 pets.json，文案取自展示厅图鉴。")
    out.append(" */")
    out.append("")
    out.append('export type PetAction = "idle" | "greet" | "interact" | "drag" | "sleep";')
    out.append("")
    out.append("export type PetDef = {")
    out.append("  id: string;")
    out.append("  name: string;")
    out.append("  no: string;")
    out.append("  en: string;")
    out.append("  element: string;")
    out.append("  accent: string;")
    out.append("  tags: string[];")
    out.append("  desc: string;")
    out.append("  quote: string;")
    out.append("  /** 被摸时说的陪伴台词，取自 pets.json 的 lines */")
    out.append("  lines: string[];")
    out.append("  frames: Record<PetAction, number>;")
    out.append("};")
    out.append("")
    out.append(f"export const PET_ACTIONS: PetAction[] = {json.dumps(ACTIONS)};")
    out.append("")
    out.append('export const DEFAULT_PET_ID = "xinghu";')
    out.append("")
    out.append("export const PET_CATALOG: PetDef[] = [")
    for e in entries:
        out.append("  {")
        for key in ("id", "name", "no", "en", "element", "accent", "tags", "desc", "quote", "lines", "frames"):
            v = e[key]
            if isinstance(v, list):
                val = "[" + ", ".join(q(x) for x in v) + "]"
            elif isinstance(v, dict):
                val = "{ " + ", ".join(f"{k}: {v[k]}" for k in ACTIONS) + " }"
            else:
                val = q(v)
            out.append(f"    {key}: {val},")
        out.append("  },")
    out.append("];")
    out.append("")
    out.append("const BY_ID = new Map(PET_CATALOG.map((p) => [p.id, p]));")
    out.append("")
    out.append("export function getPet(id: string | null | undefined): PetDef {")
    out.append("  return (id && BY_ID.get(id)) || BY_ID.get(DEFAULT_PET_ID) || PET_CATALOG[0];")
    out.append("}")
    out.append("")
    out.append("/** 姿态帧地址。超出帧数的下标夹回最后一帧，调用方不必自己判断。 */")
    out.append("export function petFrame(id: string, action: PetAction, index = 0): string {")
    out.append("  const n = getPet(id).frames[action] || 1;")
    out.append("  const i = Math.min(Math.max(0, index), n - 1);")
    out.append("  return `/pet/${getPet(id).id}/${action}-${i}.webp`;")
    out.append("}")
    out.append("")
    OUT_TS.write_text("\n".join(out), encoding="utf-8")
    total = sum(f.stat().st_size for f in OUT_IMG.rglob("*.webp"))
    print(f"catalog -> {OUT_TS.relative_to(ROOT)}   total {total / 1024:.1f} KB")


if __name__ == "__main__":
    main()
