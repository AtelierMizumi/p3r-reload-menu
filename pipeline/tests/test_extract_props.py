"""Tests for deterministic Makoto accessory GLB prop slicing."""

from __future__ import annotations

import json
import struct
from pathlib import Path

from p3r import extract_props, footage


def test_extract_props_writes_valid_glbs_and_manifest() -> None:
    extract_dir = footage.resolve_extract_dir()
    src_glb = extract_dir / "raw" / extract_props.SOURCE_REL_GLB
    assert src_glb.is_file(), f"Missing source GLB: {src_glb}"

    manifest = extract_props.run(extract_dir=extract_dir)
    manifest_path = extract_dir / "raw" / "props" / "props-manifest.json"
    assert manifest_path.is_file()
    disk_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert disk_manifest["sourceAssetPath"] == extract_props.SOURCE_ASSET_PATH
    assert len(disk_manifest["sourceSha256"]) == 64

    for key in ("headphones", "mp3Player"):
        entry = manifest["props"][key]
        glb_path = Path(entry["file"])
        assert glb_path.is_file()
        raw = glb_path.read_bytes()
        magic, version, total_len = struct.unpack_from("<III", raw, 0)
        assert magic == extract_props.GLTF_MAGIC
        assert version == 2
        assert total_len == len(raw)
        assert entry["vertexCount"] > 100
        assert entry["triangleCount"] > 100
        assert entry["url"].startswith("/@p3r/raw/props/Prop_")
