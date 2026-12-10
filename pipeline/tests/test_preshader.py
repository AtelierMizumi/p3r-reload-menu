"""Tests for p3r.preshader (UE4 material preshader bytecode → uniform buffer slot expressions)."""

from __future__ import annotations

import struct

from p3r import preshader


def _const(v: float) -> bytes:
    return b"\x02" + struct.pack("<4f", v, v, v, v)


def _scalar(i: int) -> bytes:
    return b"\x03" + struct.pack("<H", i)


def _vector(i: int) -> bytes:
    return b"\x04" + struct.pack("<H", i)


def test_disassemble_scalar_times_constant() -> None:
    code = _scalar(1) + _const(0.5) + b"\x07"
    expr = preshader.disassemble(code, 0, len(code), ["A", "B"], [])
    assert expr == "(B * 0.5)"


def test_disassemble_add_sub_max() -> None:
    code = _scalar(0) + _scalar(1) + b"\x05" + _scalar(1) + _const(0.0001) + b"\x0b" + b"\x06"
    expr = preshader.disassemble(code, 0, len(code), ["T", "S"], [])
    assert expr == "((T + S) - max(S, 0.0001))"


def test_disassemble_vector_swizzle() -> None:
    code = _vector(1) + b"\x23\x03\x00\x01\x02\xff" + _vector(0) + b"\x23\x01\x03\xff\xff\xff"
    assert preshader.disassemble(code, 0, 9, [], ["Sel", "Light"]) == "Light.xyz"
    assert preshader.disassemble(code, 9, 9, [], ["Sel", "Light"]) == "Sel.w"


def test_uniform_slots_pack_vectors_then_scalars_four_per_vec4() -> None:
    code = _vector(0) + _scalar(0) + _scalar(1)
    doc = {
        "vectorPreshaders": [{"offset": 0, "size": 3}],
        "scalarPreshaders": [{"offset": 3, "size": 3}, {"offset": 6, "size": 3}],
        "vectorParameters": [{"name": "Light"}],
        "scalarParameters": [{"name": "T"}, {"name": "S"}],
        "preshaderDataHex": code.hex(),
    }
    assert preshader.uniform_slots(doc) == {"0": "Light", "1.x": "T", "1.y": "S"}


def test_disassemble_append_vector() -> None:
    # MB_UI_P_Hologram vector slot 1: AppendVector(TexA_EndU, TexA_EndV)
    code = _scalar(0) + _scalar(1) + b"\x24\x01"
    assert preshader.disassemble(code, 0, len(code), ["EndU", "EndV"], []) == "vec(EndU, EndV)"


def test_disassemble_divide() -> None:
    # MB_UI_P_Hologram scalar slot 11: 0.5 / TexA_Scale
    code = _const(0.5) + _scalar(0) + b"\x08"
    assert preshader.disassemble(code, 0, len(code), ["Scale"], []) == "(0.5 / Scale)"
