"""Disassemble UE4 material preshader bytecode dumped by the extractor `uniforms` mode.

The preshader programs fill the material uniform buffer (the decompiled shaders' `_23._m0[N]`) with
CPU-evaluated expressions of material parameters. Opcodes were decoded from MB_CH_CaBaOp and checked
against slots whose meaning the decompiled pixel shader fixes (HeightOffset at 10.y, SphereNormal_Toon
at 11.x, LightVectorOffset/LightColor/ShadowColor/Shadow2Color at vec4 5..8):

  0x02 Constant (4 x float32), 0x03 ScalarParameter (u16), 0x04 VectorParameter (u16),
  0x05 Add, 0x06 Sub, 0x07 Mul, 0x08 Div, 0x0B Max, 0x23 ComponentSwizzle (u8 count, 4 x u8 index), 0x24 AppendVector (u8 operand,
  seen as 01 when two scalars become a vec2; decoded from MB_UI_P_Hologram).

Layout: vector preshaders take one vec4 slot each, then scalar preshaders pack four per vec4.
"""

from __future__ import annotations

import struct
from typing import Any

_BINARY = {0x05: "+", 0x06: "-", 0x07: "*", 0x08: "/"}
_FUNCS = {0x0B: "max"}
_SWIZZLE = "xyzw"


def _fmt(v: float) -> str:
    return f"{v:.6g}"


def disassemble(
    data: bytes, offset: int, size: int, scalar_names: list[str], vector_names: list[str]
) -> str:
    """Return the infix expression computed by one preshader program."""
    stack: list[str] = []
    i = offset
    end = offset + size
    while i < end:
        op = data[i]
        i += 1
        if op == 0x02:
            vals = struct.unpack_from("<4f", data, i)
            i += 16
            stack.append(_fmt(vals[0]) if len(set(vals)) == 1 else "(" + ", ".join(map(_fmt, vals)) + ")")
        elif op == 0x03:
            stack.append(scalar_names[struct.unpack_from("<H", data, i)[0]])
            i += 2
        elif op == 0x04:
            stack.append(vector_names[struct.unpack_from("<H", data, i)[0]])
            i += 2
        elif op in _BINARY:
            b, a = stack.pop(), stack.pop()
            stack.append(f"({a} {_BINARY[op]} {b})")
        elif op in _FUNCS:
            b, a = stack.pop(), stack.pop()
            stack.append(f"{_FUNCS[op]}({a}, {b})")
        elif op == 0x24:
            i += 1
            b, a = stack.pop(), stack.pop()
            stack.append(f"vec({a}, {b})")
        elif op == 0x23:
            count = data[i]
            idx = data[i + 1 : i + 1 + count]
            i += 5
            stack.append(stack.pop() + "." + "".join(_SWIZZLE[k] for k in idx))
        else:
            raise ValueError(f"Unknown preshader opcode 0x{op:02x} at byte {i - 1}")
    if len(stack) != 1:
        raise ValueError(f"Preshader program at {offset} left {len(stack)} values on the stack")
    return stack[0]


def uniform_slots(resource: dict[str, Any]) -> dict[str, str]:
    """Map uniform buffer slots ("5" for a vec4, "10.y" for a scalar) to their expressions."""
    data = bytes.fromhex(resource["preshaderDataHex"])
    scalars = [str(p["name"]) for p in resource["scalarParameters"]]
    vectors = [str(p["name"]) for p in resource["vectorParameters"]]
    out: dict[str, str] = {}
    vec = resource["vectorPreshaders"]
    for n, h in enumerate(vec):
        out[str(n)] = disassemble(data, int(h["offset"]), int(h["size"]), scalars, vectors)
    for n, h in enumerate(resource["scalarPreshaders"]):
        slot = f"{len(vec) + n // 4}.{_SWIZZLE[n % 4]}"
        out[slot] = disassemble(data, int(h["offset"]), int(h["size"]), scalars, vectors)
    return out
