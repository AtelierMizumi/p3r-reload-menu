"""Shared context, manifest indexing, provenance tracking, and binary decoders for p3r gen."""

from __future__ import annotations

import base64
import hashlib
import json
import struct
from pathlib import Path
from typing import Any

import jsonschema

from p3r import footage


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[3]


def default_generated_dir() -> Path:
    """Return the default output directory src/generated/."""
    return repo_root() / "src" / "generated"


def provenance_schema_path() -> Path:
    """Return the path to provenance.schema.json."""
    return Path(__file__).resolve().parents[1] / "schemas" / "provenance.schema.json"


def _normalize_rel(rel: str) -> str:
    return rel.replace("\\", "/").lstrip("/")


def decode_bmd_payload(buf: bytes) -> str:
    """Decode a single Atlus MSG1 page/option byte slice into UTF-8 text."""
    out = bytearray()
    i = 0
    n = len(buf)
    var_idx = 0
    while i < n:
        b = buf[i]
        if b == 0:
            break
        if b == 0xFE:
            if i + 1 < n and 0xF1 <= buf[i + 1] <= 0xFF:
                code_hi = buf[i + 1]
                tag_len = 1 + (code_hi - 0xF0) * 2
                # Variable substitution tags (0xF2 0x44 ... or 0xF5 ...) get deterministic markers
                if code_hi == 0xF2 and i + 2 < n and buf[i + 2] == 0x44:
                    out.extend(f"{{{var_idx}}}".encode("ascii"))
                    var_idx += 1
                elif code_hi == 0xF5:
                    out.extend(f"{{{var_idx}}}".encode("ascii"))
                    var_idx += 1
                i += tag_len
                continue
            raise ValueError(f"Unsupported 0xFE sequence in BMD payload: {buf[i:i+6].hex()}")
        out.append(b)
        i += 1
    return out.decode("utf-8")


def decode_bmd_mbuf(mbuf: list[int]) -> dict[str, str]:
    """Decode CUE4Parse UBmdAsset Properties.mBuf signed-byte list into {msgId: text}."""
    raw = bytes((b & 0xFF) for b in mbuf)
    if len(raw) < 32:
        raise ValueError(f"BMD mBuf too short: {len(raw)} bytes")
    if raw[8:12] != b"1GSM":
        raise ValueError(f"Unexpected BMD magic bytes: {raw[8:12]!r}")

    cnt = struct.unpack(">I", raw[24:28])[0]
    messages: dict[str, str] = {}
    for idx in range(cnt):
        kind, ptr = struct.unpack(">II", raw[32 + idx * 8 : 32 + idx * 8 + 8])
        off = ptr + 0x20
        name = raw[off : off + 24].split(b"\x00", 1)[0].decode("ascii", errors="replace")
        if kind == 0:
            page_cnt, _speaker_id = struct.unpack(">HH", raw[off + 24 : off + 28])
            if page_cnt == 0:
                messages[name] = ""
                continue
            page_offs = struct.unpack(f">{page_cnt}I", raw[off + 28 : off + 28 + 4 * page_cnt])
            byte_len = struct.unpack(">I", raw[off + 28 + 4 * page_cnt : off + 32 + 4 * page_cnt])[0]
            data_start = off + 32 + 4 * page_cnt
            pages: list[str] = []
            for p_i in range(page_cnt):
                p_start = page_offs[p_i] + 0x20
                p_end = (page_offs[p_i + 1] + 0x20) if p_i + 1 < page_cnt else (data_start + byte_len)
                pages.append(decode_bmd_payload(raw[p_start:p_end]))
            messages[name] = "\n\n".join(pages)
        elif kind == 1:
            _unk0, opt_cnt, _unk1 = struct.unpack(">HHI", raw[off + 24 : off + 32])
            if opt_cnt == 0:
                messages[name] = ""
                continue
            opt_offs = struct.unpack(f">{opt_cnt}I", raw[off + 32 : off + 32 + 4 * opt_cnt])
            byte_len = struct.unpack(">I", raw[off + 32 + 4 * opt_cnt : off + 36 + 4 * opt_cnt])[0]
            data_start = off + 36 + 4 * opt_cnt
            opts: list[str] = []
            for o_i in range(opt_cnt):
                o_start = opt_offs[o_i] + 0x20
                o_end = (opt_offs[o_i + 1] + 0x20) if o_i + 1 < opt_cnt else (data_start + byte_len)
                opts.append(decode_bmd_payload(raw[o_start:o_end]))
            messages[name] = " | ".join(opts)
        else:
            raise ValueError(f"Unsupported BMD entry kind={kind} for {name}")
    return messages


def to_ts_json(obj: Any) -> str:
    """Serialize obj deterministically to UTF-8 JSON suitable for TypeScript embedding."""
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, indent=2)


def to_ts_compact_json(obj: Any) -> str:
    """Serialize obj deterministically to compact single-line JSON."""
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


class GenContext:
    """Holds extracted directory paths, manifest lookup, and provenance registry."""

    def __init__(self, *, extract_dir: Path | None = None, out_dir: Path | None = None) -> None:
        self.extract_dir = footage.resolve_extract_dir(extract_dir).resolve()
        self.raw_dir = self.extract_dir / "raw"
        self.json_dir = self.raw_dir / "json"
        self.textures_dir = self.raw_dir / "textures"
        self.meshes_dir = self.raw_dir / "meshes"
        self.anims_dir = self.raw_dir / "anims"
        self.fonts_dir = self.raw_dir / "fonts"
        self.shaders_dir = self.raw_dir / "shaders"
        self.raw_files_dir = self.raw_dir / "raw"
        self.out_dir = (out_dir or default_generated_dir()).resolve()
        self.provenance: dict[str, dict[str, Any]] = {}
        self._sha_cache: dict[Path, str] = {}
        self._json_cache: dict[Path, dict[str, Any]] = {}

        manifest_path = self.raw_dir / "manifest.jsonl"
        if not manifest_path.is_file():
            raise FileNotFoundError(f"Extractor manifest not found: {manifest_path}")

        self.manifest_by_out: dict[str, dict[str, Any]] = {}
        self.manifest_by_asset_mode: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for line in manifest_path.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            rec = json.loads(stripped)
            out_path = str(Path(rec["outPath"]).resolve())
            self.manifest_by_out[out_path] = rec
            self.manifest_by_asset_mode.setdefault(
                (str(rec["assetPath"]), str(rec["mode"])), []
            ).append(rec)

    def sha256(self, file_path: Path) -> str:
        """Compute and cache hex SHA-256 of a file on disk."""
        resolved = file_path.resolve()
        if resolved in self._sha_cache:
            return self._sha_cache[resolved]
        if not resolved.is_file():
            raise FileNotFoundError(f"Missing extracted file for provenance: {resolved}")
        manifest_rec = self.manifest_by_out.get(str(resolved))
        if manifest_rec is not None and isinstance(manifest_rec.get("sha256"), str):
            digest = manifest_rec["sha256"]
        else:
            h = hashlib.sha256()
            with resolved.open("rb") as f:
                while chunk := f.read(65536):
                    h.update(chunk)
            digest = h.hexdigest()
        self._sha_cache[resolved] = digest
        return digest

    def asset_path_for_file(self, file_path: Path, fallback_prefix: str = "P3R/Content/") -> str:
        """Look up logical pak assetPath for an extracted file."""
        resolved = file_path.resolve()
        manifest_rec = self.manifest_by_out.get(str(resolved))
        if manifest_rec is not None:
            return str(manifest_rec["assetPath"])
        for root_dir in (
            self.json_dir,
            self.textures_dir,
            self.meshes_dir,
            self.anims_dir,
            self.fonts_dir,
            self.shaders_dir,
            self.raw_files_dir,
        ):
            try:
                rel = _normalize_rel(str(resolved.relative_to(root_dir)))
                if rel.endswith(".json"):
                    rel = rel[:-5] + ".uasset"
                elif rel.endswith(".png"):
                    rel = rel[:-4] + ".uasset"
                elif rel.endswith(".glb"):
                    rel = rel[:-4] + ".uasset"
                if rel.startswith("P3R/"):
                    return rel
                return f"{fallback_prefix}{rel}"
            except ValueError:
                continue
        return _normalize_rel(str(resolved.relative_to(self.extract_dir)))

    def url_for(self, file_path: Path) -> str:
        """Return Vite /@p3r/... URL for an extracted file under $P3R_EXTRACT_DIR."""
        rel = _normalize_rel(str(file_path.resolve().relative_to(self.extract_dir)))
        return f"/@p3r/{rel}"

    def read_json(self, path: Path) -> dict[str, Any]:
        """Read and cache a JSON file."""
        resolved = path.resolve()
        if resolved not in self._json_cache:
            self._json_cache[resolved] = json.loads(resolved.read_text(encoding="utf-8"))
        return self._json_cache[resolved]

    def read_export0(self, rel_json_path: str) -> tuple[Path, dict[str, Any], str]:
        """Read exports[0] of a file under raw/json/, returning (file_path, export0, assetPath)."""
        fpath = self.json_dir / rel_json_path
        doc = self.read_json(fpath)
        exports = doc.get("exports", [])
        if not exports:
            raise ValueError(f"No exports in {fpath}")
        asset_path = str(doc.get("package") or self.asset_path_for_file(fpath))
        return fpath, exports[0], asset_path

    def add_pak(self, prov_id: str, *, asset_path: str, file_path: Path, pointer: str) -> None:
        """Register a pak-backed provenance record."""
        resolved = file_path.resolve()
        self.provenance[prov_id] = {
            "kind": "pak",
            "assetPath": asset_path,
            "file": str(resolved),
            "sha256": self.sha256(resolved),
            "pointer": pointer,
        }

    def add_footage(self, prov_id: str, *, footage_id: str, frames: tuple[int, int], method: str) -> None:
        """Register a footage-backed provenance record."""
        self.provenance[prov_id] = {
            "kind": "footage",
            "footageId": footage_id,
            "frames": [int(frames[0]), int(frames[1])],
            "method": method,
        }

    def add_derived(self, prov_id: str, *, from_ids: list[str], formula: str) -> None:
        """Register a derived provenance record."""
        self.provenance[prov_id] = {
            "kind": "derived",
            "from": list(from_ids),
            "formula": formula,
        }

    def write_module(self, filename: str, content: str) -> Path:
        """Write a TypeScript or JSON module under out_dir deterministically."""
        self.out_dir.mkdir(parents=True, exist_ok=True)
        target = self.out_dir / filename
        target.write_text(content, encoding="utf-8")
        return target

    def write_provenance(self) -> Path:
        """Validate and write provenance.json with sorted keys."""
        schema = json.loads(provenance_schema_path().read_text(encoding="utf-8"))
        jsonschema.validate(instance=self.provenance, schema=schema)
        return self.write_module("provenance.json", to_ts_json(self.provenance) + "\n")


def pack_f32_b64(values: list[float]) -> str:
    """Pack float list as little-endian float32 base64."""
    if not values:
        return ""
    return base64.b64encode(struct.pack(f"<{len(values)}f", *values)).decode("ascii")


def pack_u16_b64(values: list[int]) -> str:
    """Pack uint16 list as little-endian uint16 base64."""
    if not values:
        return ""
    return base64.b64encode(struct.pack(f"<{len(values)}H", *values)).decode("ascii")


def pack_u32_b64(values: list[int]) -> str:
    """Pack uint32 list as little-endian uint32 base64."""
    if not values:
        return ""
    return base64.b64encode(struct.pack(f"<{len(values)}I", *values)).decode("ascii")
