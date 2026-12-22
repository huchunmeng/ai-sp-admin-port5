"""为 CCTA 序列生成小尺寸缩略图，供 ImageViewer 左侧序列栏使用。

之前序列栏直接用整帧原图当缩略图：CCTA-002 首屏 14 张约 177KB，
而其中多数是 18-27KB 的拉直/3D 图。缩略图压到 96px 后首屏只有几十 KB。
输入为已导出的 imaging-samples/<sample>/*.jpg 与 _ccta_ingest.json。

用法（在 ai-sp-admin-port5 根目录）：
  uv run --python 3.12 --with pillow python scripts/build-ccta-thumbnails.py \
    --root apps/admin/public/data/imaging-samples
"""
import argparse
import json
from pathlib import Path

from PIL import Image


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    args = ap.parse_args()
    root = Path(args.root)
    for manifest_path in sorted(root.glob('CCTA-*/_ccta_ingest.json')):
        sample_dir = manifest_path.parent
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        thumb_dir = sample_dir / '_thumbs'
        thumb_dir.mkdir(exist_ok=True)
        valid = {f'{s["key"]}.jpg' for s in manifest['series']}
        for old in thumb_dir.glob('*.jpg'):
            if old.name not in valid:
                old.unlink()
        for series in manifest['series']:
            images = series.get('images') or []
            if not images:
                continue
            # 取序列中间一张：轴位能看到心脏/冠脉，拉直和 3D 也能看到有代表性的角度。
            source = sample_dir / Path(images[len(images) // 2]).name
            with Image.open(source) as im:
                im = im.convert('RGB')
                im.thumbnail((96, 96), Image.Resampling.LANCZOS)
                name = f'{series["key"]}.jpg'
                im.save(thumb_dir / name, format='JPEG', quality=72, optimize=True)
            series['thumbnail'] = f'/data/imaging-samples/{sample_dir.name}/_thumbs/{series["key"]}.jpg'
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f'{sample_dir.name}: {len(manifest["series"])} thumbnails')


if __name__ == '__main__':
    main()
