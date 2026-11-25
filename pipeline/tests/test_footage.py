"""Tests for p3r.footage registry and frame extraction."""

from __future__ import annotations

import hashlib
import json
import subprocess
import wave
from pathlib import Path

import jsonschema
import pytest

from p3r import footage

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "footage-registry.schema.json"
REGISTRY_PATH = REPO_ROOT / "data" / "footage-registry.json"


def _make_synthetic_clip(
    dest: Path,
    *,
    width: int = 320,
    height: int = 180,
    fps: int = 60,
    duration: int = 2,
    with_audio: bool = True,
) -> Path:
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"testsrc2=size={width}x{height}:rate={fps}",
    ]
    if with_audio:
        cmd.extend(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"])
    cmd.extend(["-t", str(duration), "-c:v", "libx264", "-pix_fmt", "yuv420p"])
    if with_audio:
        cmd.extend(["-c:a", "aac", "-shortest"])
    cmd.append(str(dest))
    subprocess.run(cmd, check=True, capture_output=True)
    return dest


def test_add_records_probe_fields(tmp_path: Path) -> None:
    clip = _make_synthetic_clip(tmp_path / "src.mp4", with_audio=False)
    extract_dir = tmp_path / "extract"
    reg_path = tmp_path / "footage-registry.json"

    entry = footage.add(
        clip,
        footage_id="synth-clip",
        source="synthetic://testsrc2",
        added_by="pytest",
        notes="synthetic 2s 60fps clip",
        registry_path=reg_path,
        extract_dir=extract_dir,
    )

    assert entry["id"] == "synth-clip"
    assert entry["fps"] == pytest.approx(60.0, abs=0.01)
    assert entry["frameCount"] == 120
    assert entry["width"] == 320
    assert entry["height"] == 180
    assert entry["durationSec"] == pytest.approx(2.0, abs=0.1)
    assert entry["audioCodec"] is None
    assert entry["source"] == "synthetic://testsrc2"

    copied = extract_dir / entry["file"]
    assert copied.is_file()
    expected_sha = hashlib.sha256(copied.read_bytes()).hexdigest()
    assert entry["sha256"] == expected_sha

    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    assert len(reg["footage"]) == 1
    assert reg["footage"][0]["id"] == "synth-clip"


def test_frames_count_matches_registry(tmp_path: Path) -> None:
    clip = _make_synthetic_clip(tmp_path / "src_av.mp4", with_audio=True)
    extract_dir = tmp_path / "extract"
    reg_path = tmp_path / "footage-registry.json"

    footage.add(
        clip,
        footage_id="synth-av",
        source="synthetic://testsrc2-av",
        added_by="pytest",
        notes="synthetic clip with 48kHz audio",
        registry_path=reg_path,
        extract_dir=extract_dir,
    )

    result = footage.frames(
        "synth-av",
        registry_path=reg_path,
        extract_dir=extract_dir,
    )

    frames_dir = extract_dir / "ground-truth" / "synth-av" / "frames"
    pngs = sorted(frames_dir.glob("*.png"))
    assert len(pngs) == 120
    assert pngs[0].name == "000000.png"
    assert pngs[-1].name == "000119.png"
    assert result["frameCount"] == 120

    audio_wav = extract_dir / "ground-truth" / "synth-av" / "audio.wav"
    assert audio_wav.is_file()
    with wave.open(str(audio_wav), "rb") as wf:
        assert wf.getframerate() == 48000
        assert wf.getsampwidth() == 2


def test_registry_validates_against_schema(tmp_path: Path) -> None:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    clip = _make_synthetic_clip(tmp_path / "src.mp4", with_audio=True)
    extract_dir = tmp_path / "extract"
    reg_path = tmp_path / "footage-registry.json"
    footage.add(
        clip,
        footage_id="synth-schema",
        source="synthetic://schema",
        added_by="pytest",
        notes="schema test",
        registry_path=reg_path,
        extract_dir=extract_dir,
    )
    footage.set_primary("synth-schema", registry_path=reg_path)

    synthetic_reg = json.loads(reg_path.read_text(encoding="utf-8"))
    jsonschema.validate(instance=synthetic_reg, schema=schema)

    assert REGISTRY_PATH.is_file(), f"Missing {REGISTRY_PATH}"
    real_reg = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(instance=real_reg, schema=schema)
