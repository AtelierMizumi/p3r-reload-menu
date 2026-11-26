"""Deterministic extraction of Makoto (PC0051) accessories into static bone-local GLB props."""

from __future__ import annotations

import hashlib
import json
import math
import struct
from pathlib import Path
from typing import Any

from p3r import footage

GLTF_MAGIC = 0x46546C67
GLTF_VERSION = 2
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942
SOURCE_REL_GLB = Path("meshes/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.glb")
SOURCE_ASSET_PATH = "P3R/Content/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.uasset"


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def _parse_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    raw = path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", raw, 0)
    if magic != GLTF_MAGIC or version != GLTF_VERSION:
        raise ValueError(f"Invalid GLB header in {path}: magic={magic:#x}, version={version}")
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != CHUNK_JSON:
        raise ValueError(f"Expected JSON chunk first in {path}")
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len
    if bin_off + 8 <= len(raw):
        bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
        if bin_type != CHUNK_BIN:
            raise ValueError(f"Expected BIN chunk in {path}")
        bin_data = raw[bin_off + 8 : bin_off + 8 + bin_len]
    else:
        bin_data = b""
    return gltf, bin_data


def _read_vec_accessor(
    gltf: dict[str, Any],
    bin_data: bytes,
    acc_idx: int,
    fmt: str,
    elem_size: int,
) -> list[tuple[float | int, ...]]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    stride = bv.get("byteStride") or elem_size
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [struct.unpack_from(fmt, bin_data, base + i * stride) for i in range(acc["count"])]


def _read_indices(gltf: dict[str, Any], bin_data: bytes, acc_idx: int) -> list[int]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    ct = acc["componentType"]
    if ct == 5123:
        fmt, sz = "<H", 2
    elif ct == 5125:
        fmt, sz = "<I", 4
    elif ct == 5121:
        fmt, sz = "<B", 1
    else:
        raise ValueError(f"Unsupported index componentType: {ct}")
    stride = bv.get("byteStride") or sz
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return [struct.unpack_from(fmt, bin_data, base + i * stride)[0] for i in range(acc["count"])]


def _mat4_mul_point(m: tuple[float, ...], p: tuple[float, ...]) -> tuple[float, float, float]:
    x, y, z = p[0], p[1], p[2]
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def _mat4_mul_dir(m: tuple[float, ...], n: tuple[float, ...]) -> tuple[float, float, float]:
    nx = m[0] * n[0] + m[4] * n[1] + m[8] * n[2]
    ny = m[1] * n[0] + m[5] * n[1] + m[9] * n[2]
    nz = m[2] * n[0] + m[6] * n[1] + m[10] * n[2]
    ln = math.sqrt(nx * nx + ny * ny + nz * nz)
    if ln <= 1e-8 or not math.isfinite(ln):
        return (0.0, 1.0, 0.0)
    return (nx / ln, ny / ln, nz / ln)


def _write_static_glb(
    out_path: Path,
    *,
    name: str,
    material_name: str,
    base_color_factor: list[float],
    positions: list[tuple[float, float, float]],
    normals: list[tuple[float, float, float]],
    uvs: list[tuple[float, float]],
    indices: list[int],
) -> tuple[list[float], list[float]]:
    pos_buf = bytearray()
    nrm_buf = bytearray()
    uv_buf = bytearray()
    idx_buf = bytearray()

    pmin = [min(p[k] for p in positions) for k in range(3)]
    pmax = [max(p[k] for p in positions) for k in range(3)]

    for p in positions:
        pos_buf.extend(struct.pack("<3f", *p))
    for n in normals:
        nrm_buf.extend(struct.pack("<3f", *n))
    for uv in uvs:
        uv_buf.extend(struct.pack("<2f", *uv))
    for idx in indices:
        idx_buf.extend(struct.pack("<I", idx))

    def _pad4(buf: bytearray) -> bytes:
        rem = len(buf) % 4
        if rem:
            buf.extend(b"\x00" * (4 - rem))
        return bytes(buf)

    b_pos = _pad4(pos_buf)
    b_nrm = _pad4(nrm_buf)
    b_uv = _pad4(uv_buf)
    b_idx = _pad4(idx_buf)
    bin_blob = b_pos + b_nrm + b_uv + b_idx

    off_pos = 0
    off_nrm = len(b_pos)
    off_uv = off_nrm + len(b_nrm)
    off_idx = off_uv + len(b_uv)

    gltf_doc = {
        "asset": {"version": "2.0", "generator": "p3r.extract_props"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "materials": [
            {
                "name": material_name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": base_color_factor,
                    "metallicFactor": 0.1,
                    "roughnessFactor": 0.65,
                },
                "doubleSided": True,
            }
        ],
        "meshes": [
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                        "mode": 4,
                    }
                ],
            }
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": off_pos, "byteLength": len(positions) * 12, "target": 34962},
            {"buffer": 0, "byteOffset": off_nrm, "byteLength": len(normals) * 12, "target": 34962},
            {"buffer": 0, "byteOffset": off_uv, "byteLength": len(uvs) * 8, "target": 34962},
            {"buffer": 0, "byteOffset": off_idx, "byteLength": len(indices) * 4, "target": 34963},
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": len(positions),
                "type": "VEC3",
                "min": [float(v) for v in pmin],
                "max": [float(v) for v in pmax],
            },
            {"bufferView": 1, "componentType": 5126, "count": len(normals), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uvs), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": len(indices), "type": "SCALAR"},
        ],
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = bytearray(json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.extend(b" ")

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as fh:
        fh.write(struct.pack("<III", GLTF_MAGIC, GLTF_VERSION, total_len))
        fh.write(struct.pack("<II", len(json_bytes), CHUNK_JSON))
        fh.write(json_bytes)
        fh.write(struct.pack("<II", len(bin_blob), CHUNK_BIN))
        fh.write(bin_blob)

    return [float(v) for v in pmin], [float(v) for v in pmax]


def _extract_primitive_slice(
    gltf: dict[str, Any],
    bin_data: bytes,
    prim_idx: int,
    *,
    filter_joint_name: str | None = None,
    rebase_ibm: tuple[float, ...] | None = None,
    center_bbox: bool = False,
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[tuple[float, float]], list[int]]:
    prim = gltf["meshes"][0]["primitives"][prim_idx]
    attrs = prim["attributes"]
    raw_pos = _read_vec_accessor(gltf, bin_data, attrs["POSITION"], "<3f", 12)
    raw_nrm = (
        _read_vec_accessor(gltf, bin_data, attrs["NORMAL"], "<3f", 12)
        if "NORMAL" in attrs
        else [(0.0, 1.0, 0.0)] * len(raw_pos)
    )
    raw_uv = (
        _read_vec_accessor(gltf, bin_data, attrs["TEXCOORD_0"], "<2f", 8)
        if "TEXCOORD_0" in attrs
        else [(0.0, 0.0)] * len(raw_pos)
    )
    raw_idx = _read_indices(gltf, bin_data, prim["indices"])

    allowed_verts: set[int] | None = None
    if filter_joint_name is not None:
        nodes = gltf["nodes"]
        joints = gltf["skins"][0]["joints"]
        target_ji = next(ji for ji, ni in enumerate(joints) if nodes[ni].get("name") == filter_joint_name)
        jnt_acc = gltf["accessors"][attrs["JOINTS_0"]]
        jnt_fmt = "<4B" if jnt_acc["componentType"] == 5121 else "<4H"
        jnt_sz = 4 if jnt_acc["componentType"] == 5121 else 8
        raw_joints = _read_vec_accessor(gltf, bin_data, attrs["JOINTS_0"], jnt_fmt, jnt_sz)
        allowed_verts = {i for i, j4 in enumerate(raw_joints) if int(j4[0]) == target_ji}

    vert_remap: dict[int, int] = {}
    out_pos: list[tuple[float, float, float]] = []
    out_nrm: list[tuple[float, float, float]] = []
    out_uv: list[tuple[float, float]] = []
    out_idx: list[int] = []

    def _finite3(v: tuple[float | int, ...]) -> bool:
        return all(math.isfinite(float(c)) for c in v[:3])

    for k in range(0, len(raw_idx) - 2, 3):
        tri = (raw_idx[k], raw_idx[k + 1], raw_idx[k + 2])
        if allowed_verts is not None and not all(vi in allowed_verts for vi in tri):
            continue
        if not all(_finite3(raw_pos[vi]) for vi in tri):
            continue
        for vi in tri:
            if vi not in vert_remap:
                p = (float(raw_pos[vi][0]), float(raw_pos[vi][1]), float(raw_pos[vi][2]))
                n = (float(raw_nrm[vi][0]), float(raw_nrm[vi][1]), float(raw_nrm[vi][2]))
                if not _finite3(n):
                    n = (0.0, 1.0, 0.0)
                if rebase_ibm is not None:
                    p = _mat4_mul_point(rebase_ibm, p)
                    n = _mat4_mul_dir(rebase_ibm, n)
                uv = raw_uv[vi]
                u = float(uv[0]) if math.isfinite(float(uv[0])) else 0.0
                v = float(uv[1]) if math.isfinite(float(uv[1])) else 0.0
                vert_remap[vi] = len(out_pos)
                out_pos.append(p)
                out_nrm.append(n)
                out_uv.append((u, v))
            out_idx.append(vert_remap[vi])

    if not out_pos or not out_idx:
        raise ValueError(f"Empty primitive slice for primitive {prim_idx}")

    if center_bbox:
        cx = (min(p[0] for p in out_pos) + max(p[0] for p in out_pos)) * 0.5
        cy = (min(p[1] for p in out_pos) + max(p[1] for p in out_pos)) * 0.5
        cz = (min(p[2] for p in out_pos) + max(p[2] for p in out_pos)) * 0.5
        out_pos = [(p[0] - cx, p[1] - cy, p[2] - cz) for p in out_pos]

    return out_pos, out_nrm, out_uv, out_idx


def run(*, extract_dir: Path | None = None) -> dict[str, Any]:
    """Extract Prop_Headphones.glb and Prop_MP3Player.glb from SK_PC0051_C002.glb."""
    root = footage.resolve_extract_dir(extract_dir)
    raw_dir = root / "raw"
    src_glb = raw_dir / SOURCE_REL_GLB
    if not src_glb.is_file():
        raise FileNotFoundError(f"Missing PC0051 body mesh: {src_glb}")

    src_sha = _sha256_file(src_glb)
    gltf, bin_data = _parse_glb(src_glb)

    nodes = gltf["nodes"]
    joints = gltf["skins"][0]["joints"]
    ibms = _read_vec_accessor(gltf, bin_data, gltf["skins"][0]["inverseBindMatrices"], "<16f", 64)
    head_ji = next(ji for ji, ni in enumerate(joints) if nodes[ni].get("name") == "Jnt_C_Head_00")
    head_ibm = tuple(float(x) for x in ibms[head_ji])

    props_dir = raw_dir / "props"
    props_dir.mkdir(parents=True, exist_ok=True)

    hp_pos, hp_nrm, hp_uv, hp_idx = _extract_primitive_slice(
        gltf,
        bin_data,
        1,
        filter_joint_name="Jnt_C_Head_00",
        rebase_ibm=head_ibm,
    )
    hp_path = props_dir / "Prop_Headphones.glb"
    hp_min, hp_max = _write_static_glb(
        hp_path,
        name="Prop_Headphones",
        material_name="MI_PC0051_C002_00_CaBaOp",
        base_color_factor=[1.0, 1.0, 1.0, 1.0],
        positions=hp_pos,
        normals=hp_nrm,
        uvs=hp_uv,
        indices=hp_idx,
    )

    mp3_pos, mp3_nrm, mp3_uv, mp3_idx = _extract_primitive_slice(
        gltf,
        bin_data,
        8,
        center_bbox=True,
    )
    mp3_path = props_dir / "Prop_MP3Player.glb"
    mp3_min, mp3_max = _write_static_glb(
        mp3_path,
        name="Prop_MP3Player",
        material_name="MI_PC0051_C002_03_CaFiOp",
        base_color_factor=[0.337076, 0.409802, 0.567708, 1.0],
        positions=mp3_pos,
        normals=mp3_nrm,
        uvs=mp3_uv,
        indices=mp3_idx,
    )

    manifest = {
        "sourceAssetPath": SOURCE_ASSET_PATH,
        "sourceRelPath": str(SOURCE_REL_GLB),
        "sourceSha256": src_sha,
        "props": {
            "headphones": {
                "url": "/@p3r/raw/props/Prop_Headphones.glb",
                "file": str(hp_path),
                "sha256": _sha256_file(hp_path),
                "primitiveIndex": 1,
                "anchorBone": "Jnt_C_Head_00",
                "materialName": "MI_PC0051_C002_00_CaBaOp",
                "vertexCount": len(hp_pos),
                "triangleCount": len(hp_idx) // 3,
                "bboxMin": hp_min,
                "bboxMax": hp_max,
            },
            "mp3Player": {
                "url": "/@p3r/raw/props/Prop_MP3Player.glb",
                "file": str(mp3_path),
                "sha256": _sha256_file(mp3_path),
                "primitiveIndex": 8,
                "anchorBone": "Jnt_C_Spine_02",
                "materialName": "MI_PC0051_C002_03_CaFiOp",
                "vertexCount": len(mp3_pos),
                "triangleCount": len(mp3_idx) // 3,
                "bboxMin": mp3_min,
                "bboxMax": mp3_max,
            },
        },
    }
    manifest_path = props_dir / "props-manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    result = run()
    print(json.dumps({k: v["triangleCount"] for k, v in result["props"].items()}))
