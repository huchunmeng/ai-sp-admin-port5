"""蔡老师提供的三例冠脉 CTA DICOM → Web 题库演示序列

来源：影像报告资源包/蔡老师发的/Case001_Anonymized.zip、Case002_Anonymized.zip、Case003_Anonymized.zip
影像已经匿名化；本脚本只读取 zip 内的 DICOM 像素，不修改原压缩包。

产出到 apps/admin/public/data/imaging-samples/<sample>/：
  <key>-NNN.jpg    已按 DICOM WindowCenter/WindowWidth 渲染的 8-bit 灰阶 JPEG
  _ccta_ingest.json  来源系列、排序、窗宽窗位、层数等追溯信息（应用不读取）

用法（在 ai-sp-admin-port5 根目录）：
  uv run --python 3.12 --with pydicom --with numpy --with pillow \
    python scripts/ingest-cai-ccta-dicom.py \
    --src "D:/.../影像报告资源包/蔡老师发的" \
    --out "apps/admin/public/data/imaging-samples"
"""
import argparse
import csv
import json
import os
import sys
import zipfile
from pathlib import Path

import numpy as np
import pydicom
from PIL import Image

sys.stdout.reconfigure(encoding='utf-8')

# 导出轴位序列，以及数坤 AI 产出的冠脉血管拉直图（按血管分组）；不导入定位像、心电/剂量报告、
# AI 后处理屏幕图和数百帧的 time-resolved（Temporal）序列，避免演示包体积和加载时间失控。
SAMPLES = {
    'CCTA-001': {
        'zip': 'Case001_Anonymized.zip',
        'series': [
            ('calcium', 'Calcium score', '钙化积分平扫', 'Calcium score'),
            ('thick', 'CCTA 2.5mm', '冠脉CTA 2.5 mm 轴位', 'CCTA 2.5mm'),
            ('phase75', 'CCTA 75%', '冠脉CTA 75% 期相轴位', 'CCTA 75%'),
            ('phase43', 'CCTA 43%', '冠脉CTA 43% 期相轴位', 'CCTA 43%'),
        ],
    },
    'CCTA-002': {
        'zip': 'Case002_Anonymized.zip',
        'series': [
            ('diastole', '0.5 x 0.5 Diastole DL CardioC 7', '冠脉CTA 0.5 mm 舒张期', 'Diastole'),
            ('systole', '0.5 x 0.5 Systole DL CardioC 7', '冠脉CTA 0.5 mm 收缩期', 'Systole'),
            ('fullcycle', '0.5 x 0.5 Full Cycle CardioC 5', '冠脉CTA 0.5 mm 全周期', 'Full Cycle'),
            ('thick', '2.0 x 2.0 75%', '冠脉CTA 2.0 mm 轴位', '2.0 mm'),
        ],
    },
    'CCTA-003': {
        'zip': 'Case003_Anonymized.zip',
        'series': [
            ('calcium', 'DS_CaSc  3.0  Sa36  BestDiast 71 % Artificial120', '钙化积分平扫', 'Calcium score'),
            ('diastole', 'Func  DS_CorCTA  0.75  Bv40  3  BestDiast 70 %', '冠脉CTA 0.75 mm 舒张期', 'Diastole'),
            ('systole', 'Coro  DS_CorCTA  0.75  Bv40  3  BestSyst 36 %', '冠脉CTA 0.75 mm 收缩期', 'Systole'),
            ('thick', 'DS_CorCTA  3.0  Bv40  3  BestSyst 36 %', '冠脉CTA 3.0 mm 轴位', '3.0 mm'),
        ],
    },
}

# 数坤 shukunlist 系列中的灰阶 MONOCHROME 图按 InstanceNumber 连续分组；
# 范围已对照每帧烧录的血管标签（LAD/D1/D2/LCX/OM1/OM2/RI/RCA/R-PDA/R-PLB）确认。
VESSELS = {
    'CCTA-001': [
        ('straight-lad', 'LAD', 1, 15),
        ('straight-d1', 'D1', 16, 27),
        ('straight-lcx', 'LCX', 28, 42),
        ('straight-om1', 'OM1', 43, 54),
        ('straight-om2', 'OM2', 55, 66),
        ('straight-rca', 'RCA', 67, 81),
        ('straight-r-pda', 'R-PDA', 82, 93),
    ],
    'CCTA-002': [
        ('straight-lad', 'LAD', 1, 15),
        ('straight-d1', 'D1', 16, 27),
        ('straight-d2', 'D2', 28, 39),
        ('straight-lcx', 'LCX', 40, 54),
        ('straight-om1', 'OM1', 55, 66),
        ('straight-rca', 'RCA', 67, 81),
        ('straight-r-pda', 'R-PDA', 82, 93),
        ('straight-r-plb', 'R-PLB', 94, 105),
    ],
    'CCTA-003': [
        ('straight-lad', 'LAD', 1, 15),
        ('straight-d1', 'D1', 16, 27),
        ('straight-d2', 'D2', 28, 39),
        ('straight-lcx', 'LCX', 40, 54),
        ('straight-om1', 'OM1', 55, 66),
        ('straight-ri', 'RI', 67, 78),
        ('straight-rca', 'RCA', 79, 93),
        ('straight-r-pda', 'R-PDA', 94, 105),
        ('straight-r-plb', 'R-PLB', 106, 117),
    ],
}

TAGS = ['SeriesInstanceUID', 'SeriesDescription', 'SeriesNumber', 'InstanceNumber',
        'ImagePositionPatient', 'WindowCenter', 'WindowWidth', 'ImageType', 'Rows', 'Columns',
        'PhotometricInterpretation']


def read_entry_header(zf, info):
    with zf.open(info) as fh:
        return pydicom.dcmread(fh, stop_before_pixels=True, force=True, specific_tags=TAGS)


def first_number(value, default=0.0):
    """DICOM 可给多个窗宽窗位预设；演示图取第一组（血管/软组织窗）。"""
    if value is None:
        return default
    if isinstance(value, (list, tuple)):
        value = value[0] if value else default
    elif not isinstance(value, (str, bytes, int, float)):
        try:
            value = value[0] if len(value) else default
        except Exception:
            return float(value)
    try:
        return float(value)
    except Exception:
        return default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True, help='包含蔡老师 zip 的文件夹')
    ap.add_argument('--out', required=True, help='影像库根目录（apps/admin/public/data/imaging-samples）')
    ap.add_argument('--sample', default='', help='只导出指定样本（CCTA-001 / CCTA-002 / CCTA-003）')
    args = ap.parse_args()
    src = Path(args.src)
    out_root = Path(args.out)

    for sid, cfg in SAMPLES.items():
        if args.sample and args.sample != sid:
            continue
        zp = src / cfg['zip']
        if not zp.exists():
            raise FileNotFoundError(zp)
        out = out_root / sid
        out.mkdir(parents=True, exist_ok=True)
        for old in out.glob('*.jpg'):
            old.unlink()
        zf = zipfile.ZipFile(zp)
        by_series = {}
        for info in zf.infolist():
            if not info.filename.lower().endswith('.dcm'):
                continue
            ds = read_entry_header(zf, info)
            uid = str(getattr(ds, 'SeriesInstanceUID', ''))
            if uid not in by_series:
                by_series[uid] = {
                    'description': str(getattr(ds, 'SeriesDescription', '')),
                    'number': str(getattr(ds, 'SeriesNumber', '')),
                    'rows': int(getattr(ds, 'Rows', 0) or 0),
                    'cols': int(getattr(ds, 'Columns', 0) or 0),
                    'wc': first_number(getattr(ds, 'WindowCenter', 0), 0.0),
                    'ww': first_number(getattr(ds, 'WindowWidth', 0), 0.0),
                    'files': [],
                    'monoFiles': [],
                }
            item = by_series[uid]
            try:
                z = float(ds.ImagePositionPatient[2])
            except Exception:
                z = float(getattr(ds, 'InstanceNumber', 0) or 0)
            item['files'].append((z, int(getattr(ds, 'InstanceNumber', 0) or 0), info))
            # 数坤 AI 的 shukunlist 系列里混有 17 张 RGB 报告截图和单张灰阶血管拉直图；
            # 只保留灰阶的 MONOCHROME 图，按 InstanceNumber 分组导出。
            if str(getattr(ds, 'PhotometricInterpretation', '')) != 'RGB':
                item['monoFiles'].append((
                    int(getattr(ds, 'InstanceNumber', 0) or 0),
                    int(getattr(ds, 'Rows', 0) or 0),
                    int(getattr(ds, 'Columns', 0) or 0),
                    first_number(getattr(ds, 'WindowCenter', 0), 0.0),
                    first_number(getattr(ds, 'WindowWidth', 0), 0.0),
                    info,
                ))

        manifest = {'sample': sid, 'sourceZip': cfg['zip'], 'series': []}
        for key, desc, name, en in cfg['series']:
            matches = [(uid, s) for uid, s in by_series.items() if s['description'] == desc]
            if not matches:
                raise RuntimeError(f'{sid}: 未找到 DICOM 系列 {desc!r}')
            uid, source = matches[0]
            files = sorted(source['files'], key=lambda x: (x[0], x[1]))
            wc, ww = source['wc'], source['ww']
            if not ww:
                raise RuntimeError(f'{sid}/{desc}: DICOM 缺 WindowCenter/WindowWidth')
            paths = []
            for i, (_, __, info) in enumerate(files, 1):
                with zf.open(info) as fh:
                    ds = pydicom.dcmread(fh, force=True)
                a = ds.pixel_array.astype(np.float32)
                slope = float(getattr(ds, 'RescaleSlope', 1) or 1)
                intercept = float(getattr(ds, 'RescaleIntercept', 0) or 0)
                a = a * slope + intercept
                lo, hi = wc - ww / 2.0, wc + ww / 2.0
                b = np.clip((a - lo) / max(1e-6, hi - lo), 0, 1)
                arr = (b * 255.0 + 0.5).astype(np.uint8)
                fname = f'{key}-{i:03d}.jpg'
                Image.fromarray(arr, mode='L').save(out / fname, format='JPEG', quality=88, optimize=True)
                paths.append(f'/data/imaging-samples/{sid}/{fname}')
            manifest['series'].append({
                'key': key, 'name': name, 'en': en, 'frames': len(files),
                'seriesUID': uid, 'seriesNumber': source['number'],
                'sourceSeriesDescription': desc, 'window': {'WW': ww, 'WL': wc},
                'rows': source['rows'], 'cols': source['cols'],
                'firstZ': files[0][0], 'lastZ': files[-1][0],
                'images': paths,
            })
            print(f'{sid} {key}: {len(files)} frames, window {ww}/{wc}, rows {source["rows"]} cols {source["cols"]}', flush=True)

        # 同一 shukunlist 系列里是很多根冠脉的“血管拉直/曲面重建”单张图，按血管分组成为独立序列。
        vessel_groups = VESSELS.get(sid, [])
        if vessel_groups:
            matches = [(uid, s) for uid, s in by_series.items() if s['description'] == 'shukunlist']
            if not matches:
                raise RuntimeError(f'{sid}: 未找到 DICOM 系列 shukunlist（血管拉直）')
            uid, source = matches[0]
            mono = {inst: (r, c, wc, ww, info) for inst, r, c, wc, ww, info in source['monoFiles']}
            for key, label, start, end in vessel_groups:
                expected = list(range(start, end + 1))
                missing = [i for i in expected if i not in mono]
                if missing:
                    raise RuntimeError(f'{sid}/{label}: 缺少血管拉直实例 {missing[:8]}')
                paths = []
                for j, inst in enumerate(expected, 1):
                    r, c, wc, ww, info = mono[inst]
                    with zf.open(info) as fh:
                        ds = pydicom.dcmread(fh, force=True)
                    a = ds.pixel_array.astype(np.float32)
                    slope = float(getattr(ds, 'RescaleSlope', 1) or 1)
                    intercept = float(getattr(ds, 'RescaleIntercept', 0) or 0)
                    a = a * slope + intercept
                    lo, hi = wc - ww / 2.0, wc + ww / 2.0
                    b = np.clip((a - lo) / max(1e-6, hi - lo), 0, 1)
                    arr = (b * 255.0 + 0.5).astype(np.uint8)
                    fname = f'{key}-{j:03d}.jpg'
                    Image.fromarray(arr, mode='L').save(out / fname, format='JPEG', quality=88, optimize=True)
                    paths.append(f'/data/imaging-samples/{sid}/{fname}')
                manifest['series'].append({
                    'key': key, 'name': f'{label} 血管拉直', 'en': f'{label} · Straightened',
                    'frames': len(expected), 'seriesUID': uid, 'seriesNumber': source['number'],
                    'sourceSeriesDescription': 'shukunlist', 'window': {'WW': ww, 'WL': wc},
                    'rows': None, 'cols': None, 'images': paths,
                })
                print(f'{sid} {key}: {len(expected)} 血管拉直 frames ({label}), window {ww}/{wc}', flush=True)
            # 同系列内另有 16 张 RGB 彩色的冠脉 3D 重建（前 8 张带心肌，后 8 张仅血管树）；
            # 第 17 张 RGB 是 AI 钙化积分报告截图，不属于教学影像序列，不导入。
            # RGB 帧的 InstanceNumber 接在灰阶帧之后，用灰阶最大 InstanceNumber 区分即可。
            rgb_files = sorted((x for x in source['files'] if x[1] > max(mono)), key=lambda x: x[1])
            volume_groups = [
                ('vr-heart', '冠脉3D重建 · 心脏', '3D Volume · Heart', rgb_files[:8]),
                ('vr-coronary', '冠脉3D重建 · 血管树', '3D Volume · Coronary Tree', rgb_files[8:16]),
            ]
            for key, name, en, group_files in volume_groups:
                if len(group_files) != 8:
                    raise RuntimeError(f'{sid}/{name}: 3D重建帧数不足（{len(group_files)}）')
                paths = []
                for j, (_, inst, info) in enumerate(group_files, 1):
                    with zf.open(info) as fh:
                        ds = pydicom.dcmread(fh, force=True)
                    a = ds.pixel_array
                    if a.ndim == 2:
                        a = np.stack([a, a, a], axis=-1)
                    Image.fromarray(a).convert('RGB').save(out / f'{key}-{j:03d}.jpg', format='JPEG', quality=90, optimize=True)
                    paths.append(f'/data/imaging-samples/{sid}/{key}-{j:03d}.jpg')
                manifest['series'].append({
                    'key': key, 'name': name, 'en': en, 'frames': len(group_files),
                    'seriesUID': uid, 'seriesNumber': source['number'], 'sourceSeriesDescription': 'shukunlist',
                    'window': {'WW': 256, 'WL': 128}, 'rows': 512, 'cols': 512, 'images': paths,
                })
                print(f'{sid} {key}: {len(group_files)} 3D重建 frames', flush=True)
        (out / '_ccta_ingest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        zf.close()


if __name__ == '__main__':
    main()
