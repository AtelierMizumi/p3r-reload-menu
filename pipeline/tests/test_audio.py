"""Tests for p3r.audio (ACB/AWB decode, timeline cue mapping, +-1 frame onset tolerance, BGM correlation)."""

from __future__ import annotations

import json
import wave
from pathlib import Path

import numpy as np

from p3r import audio, footage

REPO_ROOT = Path(__file__).resolve().parents[2]


def _write_wav_mono_48k(path: Path, samples: np.ndarray, sample_rate: int = 48000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _make_chirp(sample_rate: int = 48000, duration_sec: float = 0.12) -> np.ndarray:
    n = int(round(sample_rate * duration_sec))
    t = np.arange(n, dtype=np.float64) / sample_rate
    # Fast broadband UI transient + frequency sweep
    freq = 600.0 + 2400.0 * (t / duration_sec)
    env = np.exp(-t * 25.0)
    return 0.6 * np.sin(2.0 * np.pi * freq * t) * env


def test_every_timeline_cue_maps_to_extracted_cue() -> None:
    timeline_path = REPO_ROOT / "data" / "timeline" / "4d6x1CIgLSc.json"
    tl_doc = json.loads(timeline_path.read_text(encoding="utf-8"))
    cue_values = sorted(
        {
            str(ev["value"])
            for seg in tl_doc["segments"]
            for ev in seg["events"]
            if ev["type"] == "cue"
        }
    )
    assert len(cue_values) > 0

    extract_dir = footage.resolve_extract_dir()
    manifest_path = extract_dir / "audio" / "manifest.json"
    assert manifest_path.is_file(), f"Missing decoded audio manifest: {manifest_path}"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    timeline_cue_map = manifest.get("timelineCueMap", {})
    cues = manifest.get("cues", {})
    assert isinstance(timeline_cue_map, dict)
    assert isinstance(cues, dict)

    for cue_val in cue_values:
        assert cue_val in timeline_cue_map, f"Timeline cue {cue_val!r} missing from timelineCueMap"
        mapped = timeline_cue_map[cue_val]
        cue_key = str(mapped["cueKey"])
        assert cue_key in cues, f"Mapped cueKey {cue_key!r} for {cue_val!r} missing from cues"
        cue_entry = cues[cue_key]
        assert int(cue_entry["sampleRate"]) == 48000
        wav_file = extract_dir / str(cue_entry["wavRelPath"])
        ogg_file = extract_dir / str(cue_entry["oggRelPath"])
        assert wav_file.is_file(), f"Missing decoded WAV: {wav_file}"
        assert ogg_file.is_file(), f"Missing decoded OGG: {ogg_file}"


def _setup_synthetic_audio_case(tmp_path: Path, *, actual_cue_frame: int) -> dict:
    sr = 48000
    fps = 60
    frame_count = 60
    total_samples = int(sr * (frame_count / fps))

    cue_wav = tmp_path / "audio" / "cues" / "0001_ok_1.wav"
    cue_ogg = tmp_path / "audio" / "cues" / "0001_ok_1.ogg"
    chirp = _make_chirp(sr, 0.12)
    _write_wav_mono_48k(cue_wav, chirp, sr)
    cue_ogg.write_bytes(b"OggS")

    bgm_wav = tmp_path / "audio" / "bgm" / "bgm_001_test.wav"
    t = np.arange(total_samples, dtype=np.float64) / sr
    bgm_sig = 0.08 * np.sin(2.0 * np.pi * 220.0 * t)
    _write_wav_mono_48k(bgm_wav, bgm_sig, sr)

    footage_sig = bgm_sig.copy()
    onset_sample = int(round((actual_cue_frame / fps) * sr))
    footage_sig[onset_sample : onset_sample + len(chirp)] += chirp
    footage_wav = tmp_path / "ground-truth" / "clip1" / "audio.wav"
    _write_wav_mono_48k(footage_wav, footage_sig, sr)

    manifest = {
        "sampleRate": sr,
        "cues": {
            "1": {
                "cueId": 1,
                "cueKey": "1",
                "name": "ok_1",
                "sampleRate": sr,
                "channels": 1,
                "wavRelPath": "audio/cues/0001_ok_1.wav",
                "oggRelPath": "audio/cues/0001_ok_1.ogg",
                "wav": "/@p3r/audio/cues/0001_ok_1.wav",
                "ogg": "/@p3r/audio/cues/0001_ok_1.ogg",
            }
        },
        "bgm": {
            "bgm_001": {
                "trackId": "bgm_001",
                "bank": "bgm",
                "streamIndex": 1,
                "name": "test_bgm",
                "sampleRate": sr,
                "channels": 1,
                "wavRelPath": "audio/bgm/bgm_001_test.wav",
                "oggRelPath": "audio/bgm/bgm_001_test.ogg",
                "wav": "/@p3r/audio/bgm/bgm_001_test.wav",
                "ogg": "/@p3r/audio/bgm/bgm_001_test.ogg",
            }
        },
        "timelineCueMap": {
            "cue.confirm": {
                "cueKey": "1",
                "cueId": 1,
                "cueName": "ok_1",
                "wav": "/@p3r/audio/cues/0001_ok_1.wav",
                "ogg": "/@p3r/audio/cues/0001_ok_1.ogg",
            }
        },
    }
    manifest_path = tmp_path / "audio" / "manifest.json"
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    timeline_doc = {
        "footageId": "clip1",
        "fps": fps,
        "frameCount": frame_count,
        "segments": [
            {
                "start": 0,
                "end": frame_count,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [10],
                "events": [{"frame": 20, "type": "cue", "value": "cue.confirm"}],
            }
        ],
    }
    tl_path = tmp_path / "timeline.json"
    tl_path.write_text(json.dumps(timeline_doc), encoding="utf-8")

    return audio.verify_audio(
        "clip1",
        timeline_path=tl_path,
        footage_wav_path=footage_wav,
        manifest_path=manifest_path,
        extract_dir=tmp_path,
        report_path=tmp_path / "reports" / "audio" / "clip1.json",
    )


def test_verify_audio_onset_tolerance(tmp_path: Path) -> None:
    fail_res = _setup_synthetic_audio_case(tmp_path / "fail_case", actual_cue_frame=22)
    assert fail_res["passed"] is False
    ev_fail = fail_res["events"][0]
    assert ev_fail["expectedFrame"] == 20
    assert ev_fail["detectedFrame"] == 22
    assert ev_fail["deltaFrames"] == 2
    assert ev_fail["passed"] is False

    pass_res = _setup_synthetic_audio_case(tmp_path / "pass_case", actual_cue_frame=21)
    assert pass_res["passed"] is True
    ev_pass = pass_res["events"][0]
    assert ev_pass["expectedFrame"] == 20
    assert ev_pass["detectedFrame"] == 21
    assert ev_pass["deltaFrames"] == 1
    assert ev_pass["passed"] is True


def test_bgm_correlation_identifies_track(tmp_path: Path) -> None:
    sr = 48000
    duration = 3.0
    n = int(sr * duration)
    rng = np.random.default_rng(42)

    track_a = 0.25 * rng.standard_normal(n)
    track_b = 0.25 * rng.standard_normal(n)
    track_c = 0.25 * rng.standard_normal(n)

    tracks_dir = tmp_path / "audio" / "bgm"
    _write_wav_mono_48k(tracks_dir / "track_a.wav", track_a, sr)
    _write_wav_mono_48k(tracks_dir / "track_b.wav", track_b, sr)
    _write_wav_mono_48k(tracks_dir / "track_c.wav", track_c, sr)

    # Embed a slice of track_b starting at 0.35s inside a 2.0s footage audio clip
    footage_n = int(sr * 2.0)
    footage_sig = np.zeros(footage_n, dtype=np.float64)
    offset = int(sr * 0.35)
    footage_sig[:] = 0.8 * track_b[offset : offset + footage_n] + 0.02 * rng.standard_normal(footage_n)
    footage_wav = tmp_path / "footage.wav"
    _write_wav_mono_48k(footage_wav, footage_sig, sr)

    candidates = [
        {"trackId": "track_a", "name": "Track A", "wavPath": tracks_dir / "track_a.wav"},
        {"trackId": "track_b", "name": "Track B", "wavPath": tracks_dir / "track_b.wav"},
        {"trackId": "track_c", "name": "Track C", "wavPath": tracks_dir / "track_c.wav"},
    ]
    res = audio.identify_bgm(footage_wav, candidates)
    assert res["bestTrackId"] == "track_b"
    assert res["bestScore"] > 0.7
    assert abs(res["lagSamples"] - (-offset)) <= 480
