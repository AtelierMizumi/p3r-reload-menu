"""Reference footage registry, download, probing, and frame extraction."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path
from typing import Any

import jsonschema

_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def schema_path() -> Path:
    """Return the path to the footage registry JSON schema."""
    return Path(__file__).resolve().parent / "schemas" / "footage-registry.schema.json"


def default_registry_path() -> Path:
    """Return the default path to data/footage-registry.json."""
    return repo_root() / "data" / "footage-registry.json"


def resolve_extract_dir(extract_dir: Path | None = None) -> Path:
    """Resolve $P3R_EXTRACT_DIR from argument, environment, or .env file."""
    if extract_dir is not None:
        return Path(extract_dir)
    env_val = os.environ.get("P3R_EXTRACT_DIR", "").strip()
    if not env_val:
        dotenv_path = repo_root() / ".env"
        if dotenv_path.is_file():
            for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                if key.strip() == "P3R_EXTRACT_DIR":
                    env_val = value.strip().strip('"').strip("'")
                    break
    if not env_val:
        raise RuntimeError("P3R_EXTRACT_DIR is not set in environment or .env")
    return Path(env_val)


def _validate_id(footage_id: str) -> None:
    if not _ID_RE.match(footage_id):
        raise ValueError(
            f"Invalid footage id {footage_id!r}; expected characters matching ^[A-Za-z0-9_-]+$"
        )


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def _parse_rate(rate_str: str | None) -> float | None:
    if not rate_str or rate_str in {"0/0", "N/A"}:
        return None
    frac = Fraction(rate_str)
    if frac <= 0:
        return None
    return float(frac)


def probe_video(path: Path) -> dict[str, Any]:
    """Probe video stream metadata, frame count, duration, and audio codec via ffprobe."""
    if not path.is_file():
        raise FileNotFoundError(f"Video file not found: {path}")

    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,duration",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        str(path),
    ]
    proc = subprocess.run(cmd, check=True, capture_output=True, text=True)
    info = json.loads(proc.stdout)
    streams = info.get("streams", [])

    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video_stream is None:
        raise RuntimeError(f"No video stream found in {path}")
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    width = int(video_stream["width"])
    height = int(video_stream["height"])

    fps = _parse_rate(video_stream.get("r_frame_rate")) or _parse_rate(
        video_stream.get("avg_frame_rate")
    )
    if fps is None:
        raise RuntimeError(f"Unable to determine frame rate for {path}")
    fps_value: int | float = int(round(fps)) if abs(fps - round(fps)) < 1e-6 else round(fps, 6)

    nb_frames_raw = video_stream.get("nb_frames")
    if nb_frames_raw and str(nb_frames_raw).isdigit():
        frame_count = int(nb_frames_raw)
    else:
        count_cmd = [
            "ffprobe",
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames",
            "-of",
            "default=nokey=1:noprint_wrappers=1",
            str(path),
        ]
        count_proc = subprocess.run(count_cmd, check=True, capture_output=True, text=True)
        frame_count = int(count_proc.stdout.strip())

    dur_raw = video_stream.get("duration") or info.get("format", {}).get("duration")
    if dur_raw is None or dur_raw == "N/A":
        duration_sec = round(frame_count / float(fps_value), 6)
    else:
        duration_sec = round(float(dur_raw), 6)

    audio_codec = audio_stream.get("codec_name") if audio_stream is not None else None

    return {
        "fps": fps_value,
        "width": width,
        "height": height,
        "frameCount": frame_count,
        "durationSec": duration_sec,
        "audioCodec": audio_codec,
    }


def load_registry(registry_path: Path | None = None) -> dict[str, Any]:
    """Load the footage registry JSON, returning an empty structure if absent."""
    target = registry_path or default_registry_path()
    if not target.is_file():
        return {"primary": "", "footage": []}
    return json.loads(target.read_text(encoding="utf-8"))


def validate_registry(registry: dict[str, Any]) -> None:
    """Validate a registry dictionary against the footage-registry JSON schema."""
    schema = json.loads(schema_path().read_text(encoding="utf-8"))
    jsonschema.validate(instance=registry, schema=schema)


def save_registry(registry: dict[str, Any], registry_path: Path | None = None) -> None:
    """Validate and write the footage registry JSON."""
    validate_registry(registry)
    target = registry_path or default_registry_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(registry, indent=2) + "\n", encoding="utf-8")


def add(
    path: Path,
    *,
    footage_id: str,
    source: str,
    added_by: str = "cli",
    notes: str = "",
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Copy a video into $P3R_EXTRACT_DIR/footage/, probe it, and register it."""
    _validate_id(footage_id)
    src_path = Path(path).expanduser().resolve()
    if not src_path.is_file():
        raise FileNotFoundError(f"Source footage not found: {src_path}")

    root_extract = resolve_extract_dir(extract_dir)
    footage_dir = root_extract / "footage"
    footage_dir.mkdir(parents=True, exist_ok=True)

    ext = src_path.suffix.lower() or ".mp4"
    dest_path = (footage_dir / f"{footage_id}{ext}").resolve()
    if src_path != dest_path:
        shutil.copy2(src_path, dest_path)

    probe = probe_video(dest_path)
    sha256 = _sha256_file(dest_path)
    rel_file = dest_path.relative_to(root_extract.resolve()).as_posix()

    entry: dict[str, Any] = {
        "id": footage_id,
        "file": rel_file,
        "sha256": sha256,
        "fps": probe["fps"],
        "width": probe["width"],
        "height": probe["height"],
        "frameCount": probe["frameCount"],
        "durationSec": probe["durationSec"],
        "audioCodec": probe["audioCodec"],
        "source": source,
        "addedBy": added_by,
        "notes": notes,
    }

    reg = load_registry(registry_path)
    existing_idx = next(
        (idx for idx, item in enumerate(reg["footage"]) if item["id"] == footage_id),
        None,
    )
    if existing_idx is not None:
        reg["footage"][existing_idx] = entry
    else:
        reg["footage"].append(entry)

    save_registry(reg, registry_path)
    return entry


def _yt_dlp_executable() -> str:
    sibling = Path(sys.executable).resolve().parent / "yt-dlp"
    if sibling.is_file():
        return str(sibling)
    found = shutil.which("yt-dlp")
    if found:
        return found
    raise RuntimeError("yt-dlp executable not found in environment")


def fetch(
    url: str,
    *,
    footage_id: str,
    added_by: str = "cli",
    notes: str = "",
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Download a <=1080p60 capture via yt-dlp into $P3R_EXTRACT_DIR/footage/ and register it."""
    _validate_id(footage_id)
    root_extract = resolve_extract_dir(extract_dir)
    tmp_dir = root_extract / "footage" / f".tmp_{footage_id}"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    try:
        out_tmpl = str(tmp_dir / f"{footage_id}.%(ext)s")
        cmd = [
            _yt_dlp_executable(),
            "-f",
            "bestvideo[height<=1080][fps<=60]+bestaudio/best[height<=1080][fps<=60]/bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "--merge-output-format",
            "mp4",
            "--no-playlist",
            "-o",
            out_tmpl,
            url,
        ]
        subprocess.run(cmd, check=True)
        candidates = [p for p in tmp_dir.iterdir() if p.is_file() and not p.name.endswith(".part")]
        if not candidates:
            raise RuntimeError(f"yt-dlp completed without producing an output file for {url}")
        downloaded = max(candidates, key=lambda p: p.stat().st_size)
        return add(
            downloaded,
            footage_id=footage_id,
            source=url,
            added_by=added_by,
            notes=notes,
            registry_path=registry_path,
            extract_dir=root_extract,
        )
    finally:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir)


def frames(
    footage_id: str,
    *,
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Extract lossless 0-indexed PNG frames and 48 kHz PCM audio.wav for a registered footage."""
    _validate_id(footage_id)
    reg = load_registry(registry_path)
    entry = next((item for item in reg["footage"] if item["id"] == footage_id), None)
    if entry is None:
        raise KeyError(f"Footage id not found in registry: {footage_id}")

    root_extract = resolve_extract_dir(extract_dir)
    video_path = root_extract / entry["file"]
    if not video_path.is_file():
        raise FileNotFoundError(f"Registered footage file not found: {video_path}")

    out_root = root_extract / "ground-truth" / footage_id
    frames_dir = out_root / "frames"
    if frames_dir.exists():
        for existing in frames_dir.glob("*.png"):
            existing.unlink()
    frames_dir.mkdir(parents=True, exist_ok=True)

    frame_cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-map",
        "0:v:0",
        "-fps_mode",
        "passthrough",
        "-start_number",
        "0",
        str(frames_dir / "%06d.png"),
    ]
    subprocess.run(frame_cmd, check=True, capture_output=True)

    pngs = sorted(frames_dir.glob("*.png"))
    audio_wav: Path | None = None
    if entry.get("audioCodec") is not None:
        audio_wav = out_root / "audio.wav"
        audio_cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(video_path),
            "-vn",
            "-acodec",
            "pcm_s16le",
            "-ar",
            "48000",
            str(audio_wav),
        ]
        subprocess.run(audio_cmd, check=True, capture_output=True)

    return {
        "id": footage_id,
        "framesDir": str(frames_dir),
        "frameCount": len(pngs),
        "audioWav": str(audio_wav) if audio_wav is not None else None,
    }


def set_primary(footage_id: str, *, registry_path: Path | None = None) -> dict[str, Any]:
    """Set the primary footage id in the registry."""
    _validate_id(footage_id)
    reg = load_registry(registry_path)
    if not any(item["id"] == footage_id for item in reg["footage"]):
        raise KeyError(f"Cannot set primary; footage id not found in registry: {footage_id}")
    reg["primary"] = footage_id
    save_registry(reg, registry_path)
    return reg
