"""DXIL -> SPIR-V -> GLSL shader decompilation pipeline (`p3r shaders decompile`)."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
from pathlib import Path
from typing import Any

from p3r import footage

GRAPHICS_FREQUENCIES = {"SF_Vertex", "SF_Pixel"}
ALL_SUPPORTED_FREQUENCIES = {"SF_Vertex", "SF_Pixel", "SF_Compute"}


def resolve_tools(extract_dir: Path | None = None) -> tuple[Path, Path]:
    """Locate user-space dxil-spirv and spirv-cross binaries under $P3R_EXTRACT_DIR/tools/."""
    root = footage.resolve_extract_dir(extract_dir)
    tools_dir = root / "tools"
    dxil_spirv = tools_dir / "dxil-spirv" / "build" / "dxil-spirv"
    spirv_cross = tools_dir / "SPIRV-Cross" / "build" / "spirv-cross"
    if not dxil_spirv.is_file():
        raise FileNotFoundError(f"dxil-spirv binary not found at {dxil_spirv}")
    if not spirv_cross.is_file():
        raise FileNotFoundError(f"spirv-cross binary not found at {spirv_cross}")
    return dxil_spirv, spirv_cross


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def _is_camp_material_shadermap(smap_path: Path, raw_shaders_dir: Path) -> bool:
    rel = str(smap_path.relative_to(raw_shaders_dir)).replace("\\", "/")
    return rel.startswith("Xrd777/UI/") or rel.startswith("Xrd777/Characters/Common/")


def select_shadermaps(
    target: str,
    *,
    raw_shaders_dir: Path,
) -> list[Path]:
    """Select shadermap.json files matching 'all', 'camp', or a material name/assetPath."""
    all_maps = sorted(raw_shaders_dir.rglob("shadermap.json"))
    norm = target.strip()
    if norm.lower() == "all":
        return all_maps
    if norm.lower() == "camp":
        return [p for p in all_maps if _is_camp_material_shadermap(p, raw_shaders_dir)]

    tokens = {t.strip() for t in norm.split(",") if t.strip()}
    selected: list[Path] = []
    for p in all_maps:
        doc = json.loads(p.read_text(encoding="utf-8"))
        name = str(doc.get("name", ""))
        pkg = str(doc.get("package", ""))
        rel_dir = str(p.parent.relative_to(raw_shaders_dir)).replace("\\", "/")
        if any(tok == name or tok == pkg or tok == rel_dir or pkg.endswith(f"/{tok}.uasset") for tok in tokens):
            selected.append(p)
    if not selected:
        raise FileNotFoundError(f"No shadermap.json matched target {target!r} under {raw_shaders_dir}")
    return selected


def decompile_dxil_to_glsl(
    dxil_path: Path,
    *,
    spv_out: Path,
    glsl_out: Path,
    dxil_spirv: Path,
    spirv_cross: Path,
) -> dict[str, Any]:
    """Run dxil-spirv + spirv-cross on one DXIL container and return metadata."""
    spv_out.parent.mkdir(parents=True, exist_ok=True)
    glsl_out.parent.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    dxil_lib_dir = str(dxil_spirv.parent)
    prev_ld = env.get("LD_LIBRARY_PATH", "")
    env["LD_LIBRARY_PATH"] = f"{dxil_lib_dir}:{prev_ld}" if prev_ld else dxil_lib_dir

    validated = True
    proc = subprocess.run(
        [str(dxil_spirv), str(dxil_path), "--validate", "--output", str(spv_out)],
        env=env,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0 or not spv_out.is_file():
        validated = False
        proc = subprocess.run(
            [str(dxil_spirv), str(dxil_path), "--output", str(spv_out)],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )

    profile = "es300"
    sc_proc = subprocess.run(
        [str(spirv_cross), str(spv_out), "--es", "--version", "300", "--output", str(glsl_out)],
        capture_output=True,
        text=True,
    )
    if sc_proc.returncode != 0 or not glsl_out.is_file():
        profile = "vulkan-glsl450"
        subprocess.run(
            [str(spirv_cross), str(spv_out), "--version", "450", "--vulkan-semantics", "--output", str(glsl_out)],
            capture_output=True,
            text=True,
            check=True,
        )

    return {
        "validatedSpirv": validated,
        "glslProfile": profile,
        "rawSha256": _sha256_file(dxil_path),
        "decompiledSha256": _sha256_file(glsl_out),
    }


def decompile(
    target: str = "camp",
    *,
    extract_dir: Path | None = None,
    include_compute: bool = False,
) -> dict[str, Any]:
    """Decompile DXIL blobs for matching materials into $P3R_EXTRACT_DIR/shaders/."""
    root = footage.resolve_extract_dir(extract_dir).resolve()
    raw_shaders_dir = root / "raw" / "shaders"
    out_shaders_dir = root / "shaders"
    out_shaders_dir.mkdir(parents=True, exist_ok=True)

    dxil_spirv, spirv_cross = resolve_tools(root)
    smaps = select_shadermaps(target, raw_shaders_dir=raw_shaders_dir)
    allowed_freqs = ALL_SUPPORTED_FREQUENCIES if include_compute else GRAPHICS_FREQUENCIES

    manifest_path = out_shaders_dir / "manifest.json"
    if manifest_path.is_file():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        shaders_map: dict[str, Any] = dict(existing.get("shaders", {}))
        errors_list: list[dict[str, str]] = []
    else:
        shaders_map = {}
        errors_list = []

    decompiled_count = 0
    material_count = 0
    for smap_path in smaps:
        doc = json.loads(smap_path.read_text(encoding="utf-8"))
        mat_name = str(doc["name"])
        asset_path = str(doc["package"])
        resources = doc.get("resources", [])
        if not resources:
            continue

        mat_out_dir = out_shaders_dir / mat_name
        mat_had_shader = False
        for res in resources:
            if not isinstance(res, dict) or not res.get("valid", True):
                continue
            for sh in res.get("shaders", []):
                freq = str(sh.get("frequency", ""))
                if freq not in allowed_freqs:
                    continue
                container_raw = sh.get("containerFile")
                if not container_raw:
                    continue
                dxil_path = Path(container_raw)
                if not dxil_path.is_file():
                    continue

                stage = freq.replace("SF_", "")
                stem = dxil_path.stem
                raw_sha = _sha256_file(dxil_path)
                spv_out = mat_out_dir / f"{stage}_{raw_sha[:12]}.spv"
                glsl_out = mat_out_dir / f"{stage}_{raw_sha[:12]}.glsl"
                prov_id = f"shader:{mat_name}/{stem}"

                try:
                    meta = decompile_dxil_to_glsl(
                        dxil_path,
                        spv_out=spv_out,
                        glsl_out=glsl_out,
                        dxil_spirv=dxil_spirv,
                        spirv_cross=spirv_cross,
                    )
                except subprocess.CalledProcessError as exc:
                    errors_list.append(
                        {
                            "id": prov_id,
                            "material": mat_name,
                            "dxil": str(dxil_path),
                            "error": (exc.stderr or exc.stdout or str(exc)).strip()[:400],
                        }
                    )
                    continue

                shaders_map[prov_id] = {
                    "id": prov_id,
                    "material": mat_name,
                    "assetPath": asset_path,
                    "shaderIndex": int(sh.get("shaderIndex", 0)),
                    "shaderType": str(sh.get("type", "")),
                    "vertexFactoryType": sh.get("vertexFactoryType"),
                    "stage": stage,
                    "frequency": freq,
                    "rawDxilPath": str(dxil_path.resolve()),
                    "rawSha256": meta["rawSha256"],
                    "spvPath": str(spv_out.resolve()),
                    "decompiledGlslPath": str(glsl_out.resolve()),
                    "decompiledSha256": meta["decompiledSha256"],
                    "glslProfile": meta["glslProfile"],
                    "validatedSpirv": meta["validatedSpirv"],
                }
                decompiled_count += 1
                mat_had_shader = True

        if mat_had_shader:
            material_count += 1

    manifest_doc = {
        "version": 1,
        "tools": {
            "dxilSpirv": str(dxil_spirv.resolve()),
            "spirvCross": str(spirv_cross.resolve()),
        },
        "shaders": {k: shaders_map[k] for k in sorted(shaders_map)},
        "errors": errors_list,
    }
    manifest_path.write_text(json.dumps(manifest_doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    return {
        "target": target,
        "materialsMatched": len(smaps),
        "materialsDecompiled": material_count,
        "shadersDecompiled": decompiled_count,
        "totalManifestShaders": len(shaders_map),
        "errors": len(errors_list),
        "manifestPath": str(manifest_path),
    }
