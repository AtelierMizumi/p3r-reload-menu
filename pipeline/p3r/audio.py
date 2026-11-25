"""CriWare ACB/AWB audio decoding and ground-truth onset/BGM verification."""

from __future__ import annotations

import concurrent.futures
import hashlib
import json
import re
import struct
import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

from p3r import footage, timeline

_DEFAULT_SAMPLE_RATE = 48000
_TRANSIENT_MAX_SAMPLES = 12000  # 250 ms at 48 kHz
_HIGHPASS_HZ = 800.0
_MIN_CUE_NCC = 0.20

_EXPLICIT_TIMELINE_CUE_MAP: dict[str, int] = {
    "cue.camp.open": 3,
    "cue.camp.close": 4,
    "cue.down": 0,
    "cue.up": 0,
    "cue.left": 0,
    "cue.right": 0,
    "cue.confirm": 1,
    "cue.cancel": 2,
    "cue.nextTab": 5,
    "cue.prevTab": 5,
    "cue.page": 5,
    "cue.error": 8,
    "cue.equip.confirm": 12,
    "cue.persona.change": 16,
    "cue.config.switch": 28,
    "cue.quest.missingPersons.enter": 5,
    "cue.stats.personaDetail.enter": 5,
}


class AudioError(RuntimeError):
    """Raised when audio decoding or verification encounters an unrecoverable error."""


def default_audio_dir(extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/audio."""
    return footage.resolve_extract_dir(extract_dir) / "audio"


def default_manifest_path(extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/audio/manifest.json."""
    return default_audio_dir(extract_dir=extract_dir) / "manifest.json"


def default_audio_report_path(footage_id: str, *, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/audio/<footage_id>.json."""
    return footage.resolve_extract_dir(extract_dir) / "reports" / "audio" / f"{footage_id}.json"


def vgmstream_cli_path(extract_dir: Path | None = None) -> Path:
    """Return the local vgmstream-cli binary path under $P3R_EXTRACT_DIR/tools/vgmstream/."""
    return (
        footage.resolve_extract_dir(extract_dir)
        / "tools"
        / "vgmstream"
        / "build"
        / "cli"
        / "vgmstream-cli"
    )


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def _safe_slug(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", name.strip())
    return cleaned.strip("_") or "track"


def _slice_acb_from_uasset(uasset_path: Path, out_acb_path: Path) -> Path:
    raw = uasset_path.read_bytes()
    idx = raw.find(b"@UTF")
    if idx < 0 or idx + 8 > len(raw):
        raise AudioError(f"Embedded CriWare @UTF ACB header not found in {uasset_path}")
    table_size = struct.unpack(">I", raw[idx + 4 : idx + 8])[0]
    end = idx + 8 + table_size
    if end > len(raw):
        raise AudioError(f"Truncated @UTF ACB payload in {uasset_path}: {end} > {len(raw)}")
    out_acb_path.parent.mkdir(parents=True, exist_ok=True)
    out_acb_path.write_bytes(raw[idx:end])
    return out_acb_path


def _ensure_symlink(link_path: Path, target_path: Path) -> None:
    link_path.parent.mkdir(parents=True, exist_ok=True)
    if link_path.is_symlink() or link_path.exists():
        if link_path.is_symlink() and link_path.resolve() == target_path.resolve():
            return
        link_path.unlink()
    link_path.symlink_to(target_path)


def _probe_stream(cli: Path, container: Path, stream_idx: int) -> dict[str, Any] | None:
    res = subprocess.run(
        [str(cli), "-I", "-m", "-s", str(stream_idx), str(container)],
        capture_output=True,
        text=True,
    )
    if res.returncode != 0 or not res.stdout.strip():
        return None
    return json.loads(res.stdout)


def _probe_all_streams(cli: Path, container: Path, max_probe: int = 600) -> list[dict[str, Any]]:
    first = _probe_stream(cli, container, 1)
    if first is None:
        return []
    total = int((first.get("streamInfo") or {}).get("total") or 1)
    total = min(total, max_probe)
    results: list[dict[str, Any]] = [first]
    if total > 1:
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
            rest = list(ex.map(lambda i: _probe_stream(cli, container, i), range(2, total + 1)))
        for item in rest:
            if item is not None:
                results.append(item)
    return results


def _decode_stream_wav_ogg(
    cli: Path,
    container: Path,
    stream_idx: int,
    wav_out: Path,
    ogg_out: Path,
    *,
    target_sr: int = _DEFAULT_SAMPLE_RATE,
    force: bool = False,
) -> dict[str, Any]:
    wav_out.parent.mkdir(parents=True, exist_ok=True)
    ogg_out.parent.mkdir(parents=True, exist_ok=True)

    if not force and wav_out.is_file() and ogg_out.is_file() and wav_out.stat().st_size > 44 and ogg_out.stat().st_size > 0:
        with wave.open(str(wav_out), "rb") as wf:
            return {
                "sampleRate": wf.getframerate(),
                "channels": wf.getnchannels(),
                "numSamples": wf.getnframes(),
                "durationSec": round(wf.getnframes() / float(wf.getframerate()), 6),
            }

    tmp_wav = wav_out.with_suffix(".raw.wav")
    vgm_res = subprocess.run(
        [str(cli), "-s", str(stream_idx), "-i", "-o", str(tmp_wav), str(container)],
        capture_output=True,
        text=True,
    )
    if vgm_res.returncode != 0 or not tmp_wav.is_file():
        raise AudioError(
            f"vgmstream-cli failed on {container.name} stream {stream_idx}: {vgm_res.stderr.strip()}"
        )

    with wave.open(str(tmp_wav), "rb") as wf:
        src_sr = wf.getframerate()

    if src_sr == target_sr:
        tmp_wav.replace(wav_out)
    else:
        ff_wav = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(tmp_wav),
                "-ar",
                str(target_sr),
                "-c:a",
                "pcm_s16le",
                str(wav_out),
            ],
            capture_output=True,
            text=True,
        )
        tmp_wav.unlink(missing_ok=True)
        if ff_wav.returncode != 0 or not wav_out.is_file():
            raise AudioError(f"ffmpeg resample failed for {wav_out.name}: {ff_wav.stderr.strip()}")

    ff_ogg = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_out),
            "-ar",
            str(target_sr),
            "-c:a",
            "libvorbis",
            "-q:a",
            "5",
            str(ogg_out),
        ],
        capture_output=True,
        text=True,
    )
    if ff_ogg.returncode != 0 or not ogg_out.is_file():
        raise AudioError(f"ffmpeg ogg encode failed for {ogg_out.name}: {ff_ogg.stderr.strip()}")

    with wave.open(str(wav_out), "rb") as wf:
        return {
            "sampleRate": wf.getframerate(),
            "channels": wf.getnchannels(),
            "numSamples": wf.getnframes(),
            "durationSec": round(wf.getnframes() / float(wf.getframerate()), 6),
        }


def resolve_timeline_cue_id(cue_value: str) -> int:
    """Resolve a timeline cue event value (e.g. 'cue.skill.enter') to a CriWare system CueId."""
    if cue_value in _EXPLICIT_TIMELINE_CUE_MAP:
        return _EXPLICIT_TIMELINE_CUE_MAP[cue_value]
    if cue_value.endswith(".enter"):
        return 1
    if cue_value.endswith(".exit"):
        return 2
    raise AudioError(f"No CriWare system CueId mapping defined for timeline cue {cue_value!r}")


def _collect_timeline_cue_values() -> list[str]:
    tl_dir = timeline.repo_root() / "data" / "timeline"
    values: set[str] = set(_EXPLICIT_TIMELINE_CUE_MAP.keys())
    if tl_dir.is_dir():
        for tl_file in sorted(tl_dir.glob("*.json")):
            doc = json.loads(tl_file.read_text(encoding="utf-8"))
            for seg in doc.get("segments", []):
                for ev in seg.get("events", []):
                    if ev.get("type") == "cue":
                        values.add(str(ev["value"]))
    return sorted(values)


def decode(*, extract_dir: Path | None = None, force: bool = False) -> dict[str, Any]:
    """Decode CriWare system UI cues and BGM tracks to 48 kHz WAV/OGG and write audio/manifest.json."""
    root = footage.resolve_extract_dir(extract_dir).resolve()
    cli = vgmstream_cli_path(root)
    if not cli.is_file():
        raise FileNotFoundError(
            f"vgmstream-cli not found at {cli}; build vgmstream into $P3R_EXTRACT_DIR/tools/vgmstream/"
        )

    audio_dir = default_audio_dir(root)
    cues_dir = audio_dir / "cues"
    bgm_dir = audio_dir / "bgm"
    work_dir = audio_dir / "_work"
    cues_dir.mkdir(parents=True, exist_ok=True)
    bgm_dir.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    raw_cri = root / "raw" / "raw" / "Xrd777" / "CriData"
    json_cri = root / "raw" / "json" / "Xrd777" / "CriData"

    # Prepare sliced ACBs + symlinked AWBs in _work/
    containers = [
        ("system", raw_cri / "CueSheet" / "system.uasset", raw_cri / "Stream" / "system.awb"),
        ("bgm", raw_cri / "CueSheet" / "BGM" / "bgm.uasset", raw_cri / "Stream" / "bgm.awb"),
        ("bgm_01", raw_cri / "CueSheet" / "BGM" / "bgm_01.uasset", raw_cri / "Stream" / "bgm_01.awb"),
        ("bgm_02", raw_cri / "CueSheet" / "BGM" / "bgm_02.uasset", raw_cri / "Stream" / "bgm_02.awb"),
    ]
    for name, uasset_p, awb_p in containers:
        _slice_acb_from_uasset(uasset_p, work_dir / f"{name}.acb")
        _ensure_symlink(work_dir / f"{name}.awb", awb_p)

    sys_json = json.loads((json_cri / "CueSheet" / "system.json").read_text(encoding="utf-8"))
    cue_infos = sys_json["exports"][0]["Properties"].get("CueInfos", [])
    cue_by_name = {str(c["Name"]): c for c in cue_infos}

    # Probe system.acb streams and map cue names -> stream index
    sys_streams = _probe_all_streams(cli, work_dir / "system.acb")
    stream_by_cue_name: dict[str, dict[str, Any]] = {}
    for info in sys_streams:
        sinfo = info.get("streamInfo") or {}
        sidx = int(sinfo.get("index", 0))
        raw_name = str(sinfo.get("name", ""))
        for part in raw_name.split(";"):
            cname = part.strip()
            if cname and cname not in stream_by_cue_name:
                stream_by_cue_name[cname] = {"streamIndex": sidx, "info": info}

    # Select all SYSTEM + Configue_SE cues (plus any explicitly mapped timeline cue IDs)
    target_cue_ids = set(_EXPLICIT_TIMELINE_CUE_MAP.values())
    selected_cues: list[dict[str, Any]] = []
    for c in cue_infos:
        cid = int(c["Id"])
        cname = str(c["Name"])
        cats = set(c.get("CategoryNames", []))
        if ("SYSTEM" in cats and "Configue_SE" in cats) or cid in target_cue_ids:
            if cname in stream_by_cue_name:
                selected_cues.append(c)

    def _decode_cue_job(cue: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        cid = int(cue["Id"])
        cname = str(cue["Name"])
        match = stream_by_cue_name[cname]
        sidx = int(match["streamIndex"])
        stem = f"{cid:04d}_{_safe_slug(cname)}"
        wav_path = cues_dir / f"{stem}.wav"
        ogg_path = cues_dir / f"{stem}.ogg"
        meta = _decode_stream_wav_ogg(
            cli,
            work_dir / "system.acb",
            sidx,
            wav_path,
            ogg_path,
            force=force,
        )
        wav_rel = str(wav_path.relative_to(root)).replace("\\", "/")
        ogg_rel = str(ogg_path.relative_to(root)).replace("\\", "/")
        return str(cid), {
            "cueId": cid,
            "cueKey": str(cid),
            "name": cname,
            "streamIndex": sidx,
            "categories": list(cue.get("CategoryNames", [])),
            "sampleRate": meta["sampleRate"],
            "channels": meta["channels"],
            "numSamples": meta["numSamples"],
            "durationSec": meta["durationSec"],
            "wavRelPath": wav_rel,
            "oggRelPath": ogg_rel,
            "wav": f"/@p3r/{wav_rel}",
            "ogg": f"/@p3r/{ogg_rel}",
            "sha256Wav": _sha256_file(wav_path),
            "sha256Ogg": _sha256_file(ogg_path),
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        cue_results = list(ex.map(_decode_cue_job, selected_cues))
    cues_map = dict(sorted(cue_results, key=lambda kv: int(kv[0])))

    # Probe and decode all active BGM tracks across bgm.awb, bgm_01.awb, bgm_02.awb
    bgm_jobs: list[tuple[str, str, int, dict[str, Any]]] = []
    for bank in ("bgm", "bgm_01", "bgm_02"):
        streams = _probe_all_streams(cli, work_dir / f"{bank}.awb")
        for info in streams:
            sinfo = info.get("streamInfo") or {}
            sidx = int(sinfo.get("index", 0))
            raw_name = str(sinfo.get("name", f"stream_{sidx}"))
            # Skip silent multi-alias stream in bgm.awb
            if int(info.get("numberOfSamples", 0)) < _DEFAULT_SAMPLE_RATE // 4 and raw_name.count(";") > 3:
                continue
            primary_name = raw_name.split(";")[0].strip()
            track_id = f"{bank}_{sidx:03d}"
            bgm_jobs.append((track_id, bank, sidx, info))

    def _decode_bgm_job(job: tuple[str, str, int, dict[str, Any]]) -> tuple[str, dict[str, Any]]:
        track_id, bank, sidx, info = job
        sinfo = info.get("streamInfo") or {}
        raw_name = str(sinfo.get("name", f"stream_{sidx}"))
        primary_name = raw_name.split(";")[0].strip()
        stem = f"{bank}_{sidx:03d}_{_safe_slug(primary_name)}"
        wav_path = bgm_dir / f"{stem}.wav"
        ogg_path = bgm_dir / f"{stem}.ogg"
        meta = _decode_stream_wav_ogg(
            cli,
            work_dir / f"{bank}.awb",
            sidx,
            wav_path,
            ogg_path,
            force=force,
        )
        wav_rel = str(wav_path.relative_to(root)).replace("\\", "/")
        ogg_rel = str(ogg_path.relative_to(root)).replace("\\", "/")
        loop_info = info.get("loopingInfo")
        return track_id, {
            "trackId": track_id,
            "bank": bank,
            "streamIndex": sidx,
            "name": raw_name,
            "sampleRate": meta["sampleRate"],
            "channels": meta["channels"],
            "numSamples": meta["numSamples"],
            "durationSec": meta["durationSec"],
            "loopStart": int(loop_info["start"]) if isinstance(loop_info, dict) and "start" in loop_info else None,
            "loopEnd": int(loop_info["end"]) if isinstance(loop_info, dict) and "end" in loop_info else None,
            "wavRelPath": wav_rel,
            "oggRelPath": ogg_rel,
            "wav": f"/@p3r/{wav_rel}",
            "ogg": f"/@p3r/{ogg_rel}",
            "sha256Wav": _sha256_file(wav_path),
            "sha256Ogg": _sha256_file(ogg_path),
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        bgm_results = list(ex.map(_decode_bgm_job, bgm_jobs))
    bgm_map = dict(sorted(bgm_results, key=lambda kv: kv[0]))

    # Build timelineCueMap covering every cue event in data/timeline/*.json
    timeline_cue_map: dict[str, dict[str, Any]] = {}
    for cue_val in _collect_timeline_cue_values():
        cid = resolve_timeline_cue_id(cue_val)
        cue_entry = cues_map.get(str(cid))
        if cue_entry is None:
            raise AudioError(
                f"Timeline cue {cue_val!r} resolved to CueId {cid} ({cue_by_name.get(str(cid))}), "
                f"but CueId {cid} was not decoded from system.acb"
            )
        timeline_cue_map[cue_val] = {
            "cueKey": str(cid),
            "cueId": cid,
            "cueName": cue_entry["name"],
            "wav": cue_entry["wav"],
            "ogg": cue_entry["ogg"],
        }

    manifest_doc = {
        "sampleRate": _DEFAULT_SAMPLE_RATE,
        "decoder": "vgmstream-cli + ffmpeg",
        "cues": cues_map,
        "bgm": bgm_map,
        "timelineCueMap": timeline_cue_map,
    }
    manifest_path = default_manifest_path(extract_dir=root)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(
        json.dumps(manifest_doc, sort_keys=True, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    return {
        "cueCount": len(cues_map),
        "bgmCount": len(bgm_map),
        "timelineMappedCount": len(timeline_cue_map),
        "manifestPath": str(manifest_path),
    }


def _read_wav_mono(path: Path) -> tuple[int, np.ndarray]:
    if not path.is_file():
        raise FileNotFoundError(f"WAV file not found: {path}")
    with wave.open(str(path), "rb") as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        sampwidth = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sampwidth != 2:
        raise AudioError(f"Unsupported WAV sample width {sampwidth} bytes in {path}")
    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    if ch > 1:
        pcm = pcm.reshape(-1, ch).mean(axis=1)
    return sr, pcm


def _prepare_highpass_signal(sig: np.ndarray, sr: int) -> np.ndarray:
    if sr >= 4000 and len(sig) >= 64:
        sos = butter(4, _HIGHPASS_HZ, btype="highpass", fs=sr, output="sos")
        return sosfilt(sos, sig)
    return sig - sig.mean()


def _max_ncc_lag(haystack: np.ndarray, needle: np.ndarray) -> tuple[float, int]:
    """Return (max_normalized_cross_correlation, start_index_in_haystack)."""
    n_len = len(needle)
    if len(haystack) < n_len or n_len == 0:
        return 0.0, 0
    n_norm = float(np.linalg.norm(needle))
    if n_norm < 1e-12:
        return 0.0, 0
    corr = fftconvolve(haystack, needle[::-1], mode="valid")
    sq = haystack * haystack
    cs = np.concatenate(([0.0], np.cumsum(sq)))
    win_energy = np.sqrt(np.maximum(1e-12, cs[n_len:] - cs[:-n_len]))
    ncc = corr / (win_energy * n_norm)
    best_idx = int(np.argmax(ncc))
    return float(ncc[best_idx]), best_idx


def _correlate_bgm_pair(footage_sig: np.ndarray, track_sig: np.ndarray) -> tuple[float, int]:
    """Return (best_ncc, lag_samples_footage_minus_track)."""
    if len(track_sig) < 64 or len(footage_sig) < 64:
        return 0.0, 0
    if len(track_sig) >= len(footage_sig):
        # Footage slice inside track: lag = -start_idx
        f_z = footage_sig - footage_sig.mean()
        t_z = track_sig - track_sig.mean()
        score, idx = _max_ncc_lag(t_z, f_z)
        return score, -idx
    # Track inside footage (e.g. shorter clip or tiled): lag = +start_idx
    f_z = footage_sig - footage_sig.mean()
    t_z = track_sig - track_sig.mean()
    score, idx = _max_ncc_lag(f_z, t_z)
    return score, idx


def identify_bgm(
    footage_wav: Path,
    candidates: list[dict[str, Any]],
    *,
    window_start_sec: float = 5.0,
    window_dur_sec: float = 30.0,
) -> dict[str, Any]:
    """Identify the BGM track audible in footage_wav by normalized cross-correlation."""
    if not candidates:
        return {
            "bestTrackId": None,
            "bestTrackName": None,
            "bestScore": 0.0,
            "lagSamples": 0,
            "lagSec": 0.0,
            "runnerUpTrackId": None,
            "runnerUpScore": 0.0,
            "scores": [],
        }

    f_sr, f_sig = _read_wav_mono(footage_wav)
    use_fast_scan = len(f_sig) >= int(f_sr * 10.0) and len(candidates) > 5

    if use_fast_scan:
        w_start = int(round(window_start_sec * f_sr))
        w_end = min(len(f_sig), w_start + int(round(window_dur_sec * f_sr)))
        if w_end - w_start < int(f_sr * 5.0):
            w_start = 0
            w_end = len(f_sig)
        f_win = f_sig[w_start:w_end]
        f_8k = f_win[::6]

        def _eval_fast(cand: dict[str, Any]) -> tuple[float, int, dict[str, Any]]:
            t_sr, t_sig = _read_wav_mono(Path(cand["wavPath"]))
            if t_sr != f_sr:
                x_old = np.linspace(0.0, 1.0, len(t_sig))
                x_new = np.linspace(0.0, 1.0, max(1, int(round(len(t_sig) * f_sr / t_sr))))
                t_sig = np.interp(x_new, x_old, t_sig)
            if len(t_sig) < int(f_sr * 1.0):
                return 0.0, 0, cand
            t_8k = t_sig[::6]
            while len(t_8k) < len(f_8k) + 16:
                t_8k = np.concatenate([t_8k, t_8k])
            sc, lag_8k = _correlate_bgm_pair(f_8k, t_8k)
            return sc, lag_8k * 6 - w_start, cand

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            fast_scores = list(ex.map(_eval_fast, candidates))
        fast_scores.sort(key=lambda x: x[0], reverse=True)

        # Full 48 kHz refinement on top 3 candidates
        refined: list[dict[str, Any]] = []
        for rank_idx, (fast_sc, fast_lag, cand) in enumerate(fast_scores):
            if rank_idx < 3:
                t_sr, t_sig = _read_wav_mono(Path(cand["wavPath"]))
                if t_sr != f_sr:
                    x_old = np.linspace(0.0, 1.0, len(t_sig))
                    x_new = np.linspace(0.0, 1.0, max(1, int(round(len(t_sig) * f_sr / t_sr))))
                    t_sig = np.interp(x_new, x_old, t_sig)
                while len(t_sig) < len(f_win) + 64:
                    t_sig = np.concatenate([t_sig, t_sig])
                full_sc, full_lag_win = _correlate_bgm_pair(f_win, t_sig)
                lag_samples = full_lag_win - w_start
                refined.append(
                    {
                        "trackId": str(cand["trackId"]),
                        "name": str(cand.get("name", cand["trackId"])),
                        "score": round(float(full_sc), 6),
                        "lagSamples": int(lag_samples),
                        "lagSec": round(lag_samples / float(f_sr), 6),
                    }
                )
            else:
                refined.append(
                    {
                        "trackId": str(cand["trackId"]),
                        "name": str(cand.get("name", cand["trackId"])),
                        "score": round(float(fast_sc), 6),
                        "lagSamples": int(fast_lag),
                        "lagSec": round(fast_lag / float(f_sr), 6),
                    }
                )
        refined.sort(key=lambda item: float(item["score"]), reverse=True)
    else:
        refined = []
        for cand in candidates:
            t_sr, t_sig = _read_wav_mono(Path(cand["wavPath"]))
            if t_sr != f_sr:
                x_old = np.linspace(0.0, 1.0, len(t_sig))
                x_new = np.linspace(0.0, 1.0, max(1, int(round(len(t_sig) * f_sr / t_sr))))
                t_sig = np.interp(x_new, x_old, t_sig)
            sc, lag_samples = _correlate_bgm_pair(f_sig, t_sig)
            refined.append(
                {
                    "trackId": str(cand["trackId"]),
                    "name": str(cand.get("name", cand["trackId"])),
                    "score": round(float(sc), 6),
                    "lagSamples": int(lag_samples),
                    "lagSec": round(lag_samples / float(f_sr), 6),
                }
            )
        refined.sort(key=lambda item: float(item["score"]), reverse=True)

    best = refined[0]
    runner_up = refined[1] if len(refined) > 1 else None
    return {
        "bestTrackId": best["trackId"],
        "bestTrackName": best["name"],
        "bestScore": best["score"],
        "lagSamples": best["lagSamples"],
        "lagSec": best["lagSec"],
        "runnerUpTrackId": runner_up["trackId"] if runner_up else None,
        "runnerUpScore": runner_up["score"] if runner_up else 0.0,
        "scores": refined[:10],
    }


def verify_audio(
    footage_id: str | None = None,
    *,
    timeline_path: Path | None = None,
    footage_wav_path: Path | None = None,
    manifest_path: Path | None = None,
    extract_dir: Path | None = None,
    report_path: Path | None = None,
    registry_path: Path | None = None,
    search_radius_frames: int = 4,
    max_delta_frames: int = 1,
    min_ncc: float = _MIN_CUE_NCC,
) -> dict[str, Any]:
    """Verify UI cue onsets (+-1 frame) and identify BGM against footage ground-truth audio.wav."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or str(reg.get("primary") or "4d6x1CIgLSc")
    root = footage.resolve_extract_dir(extract_dir).resolve()

    tl_file = timeline_path or timeline.default_timeline_path(target_id)
    if not tl_file.is_file():
        raise FileNotFoundError(f"Timeline file not found: {tl_file}")
    tl_doc = json.loads(tl_file.read_text(encoding="utf-8"))
    fps = float(tl_doc["fps"])

    wav_file = footage_wav_path or (root / "ground-truth" / target_id / "audio.wav")
    if not wav_file.is_file():
        raise FileNotFoundError(f"Footage audio.wav not found: {wav_file}")

    man_file = manifest_path or default_manifest_path(extract_dir=root)
    if not man_file.is_file():
        raise FileNotFoundError(f"Decoded audio manifest not found: {man_file}")
    manifest = json.loads(man_file.read_text(encoding="utf-8"))

    cues_dict: dict[str, Any] = manifest.get("cues", {})
    timeline_cue_map: dict[str, Any] = manifest.get("timelineCueMap", {})
    bgm_dict: dict[str, Any] = manifest.get("bgm", {})

    f_sr, f_pcm = _read_wav_mono(wav_file)
    f_hp = _prepare_highpass_signal(f_pcm, f_sr)

    tmpl_cache: dict[str, np.ndarray] = {}
    radius_samples = int(round((search_radius_frames / fps) * f_sr))

    events_out: list[dict[str, Any]] = []
    for seg in tl_doc["segments"]:
        if seg.get("preMenu"):
            continue
        sid = str(seg["screenId"])
        sub_id = str(seg["subStateId"])
        for ev in seg["events"]:
            if ev["type"] != "cue":
                continue
            expected_frame = int(ev["frame"])
            cue_val = str(ev["value"])
            if cue_val not in timeline_cue_map:
                raise AudioError(f"Cue event {cue_val!r} at frame {expected_frame} not in timelineCueMap")

            mapped = timeline_cue_map[cue_val]
            cue_key = str(mapped["cueKey"])
            if cue_key not in cues_dict:
                raise AudioError(f"Cue key {cue_key!r} for {cue_val!r} missing in manifest cues")
            cue_entry = cues_dict[cue_key]

            if cue_key not in tmpl_cache:
                cue_wav = root / str(cue_entry["wavRelPath"])
                c_sr, c_pcm = _read_wav_mono(cue_wav)
                if c_sr != f_sr:
                    x_old = np.linspace(0.0, 1.0, len(c_pcm))
                    x_new = np.linspace(0.0, 1.0, max(1, int(round(len(c_pcm) * f_sr / c_sr))))
                    c_pcm = np.interp(x_new, x_old, c_pcm)
                c_short = c_pcm[: min(len(c_pcm), _TRANSIENT_MAX_SAMPLES)]
                tmpl_cache[cue_key] = _prepare_highpass_signal(c_short, f_sr)

            tmpl = tmpl_cache[cue_key]
            expected_sample = int(round((expected_frame / fps) * f_sr))
            win_start = max(0, expected_sample - radius_samples)
            win_end = min(len(f_hp), expected_sample + radius_samples + len(tmpl))
            seg_hp = f_hp[win_start:win_end]

            ncc_peak, local_idx = _max_ncc_lag(seg_hp, tmpl)
            detected_sample = win_start + local_idx
            detected_frame_float = (detected_sample / float(f_sr)) * fps
            detected_frame = int(round(detected_frame_float))
            delta_frames = abs(detected_frame - expected_frame)
            ev_passed = bool(ncc_peak >= min_ncc and delta_frames <= max_delta_frames)

            events_out.append(
                {
                    "expectedFrame": expected_frame,
                    "detectedFrame": detected_frame,
                    "detectedFrameFloat": round(detected_frame_float, 3),
                    "deltaFrames": delta_frames,
                    "ncc": round(float(ncc_peak), 4),
                    "cueValue": cue_val,
                    "cueId": int(cue_entry["cueId"]),
                    "cueName": str(cue_entry["name"]),
                    "screenId": sid,
                    "subStateId": sub_id,
                    "passed": ev_passed,
                }
            )

    bgm_candidates = [
        {
            "trackId": tid,
            "name": entry.get("name", tid),
            "wavPath": root / str(entry["wavRelPath"]),
        }
        for tid, entry in bgm_dict.items()
        if (root / str(entry["wavRelPath"])).is_file()
    ]
    bgm_res = identify_bgm(wav_file, bgm_candidates)

    cues_passed = all(item["passed"] for item in events_out)
    bgm_passed = bool(bgm_res["bestTrackId"] is not None and float(bgm_res["bestScore"]) > 0.3)
    overall_passed = bool(cues_passed and bgm_passed)

    out_report = report_path or default_audio_report_path(target_id, extract_dir=root)
    out_report.parent.mkdir(parents=True, exist_ok=True)
    report_doc = {
        "footageId": target_id,
        "fps": fps,
        "sampleRate": f_sr,
        "searchRadiusFrames": search_radius_frames,
        "maxAllowedDeltaFrames": max_delta_frames,
        "minNcc": min_ncc,
        "passed": overall_passed,
        "cueCount": len(events_out),
        "passedCueCount": sum(1 for item in events_out if item["passed"]),
        "maxDeltaFrames": max((int(item["deltaFrames"]) for item in events_out), default=0),
        "bgm": bgm_res,
        "events": events_out,
    }
    out_report.write_text(json.dumps(report_doc, indent=2) + "\n", encoding="utf-8")

    return {
        "footageId": target_id,
        "passed": overall_passed,
        "cueCount": len(events_out),
        "passedCueCount": report_doc["passedCueCount"],
        "maxDeltaFrames": report_doc["maxDeltaFrames"],
        "bgm": bgm_res,
        "events": events_out,
        "reportPath": str(out_report),
    }
