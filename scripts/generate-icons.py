#!/usr/bin/env python3
"""Generate simple PNG app icons without third-party imaging libraries."""

from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public"


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path: Path, size: int) -> None:
    def pixel(x: int, y: int) -> tuple[int, int, int, int]:
        # Rounded square background
        r = size * 0.22
        dx = min(x, size - 1 - x)
        dy = min(y, size - 1 - y)
        if dx < r and dy < r and (r - dx) ** 2 + (r - dy) ** 2 > r ** 2:
            return (0, 0, 0, 0)
        # Notebook body
        left, right = int(size * 0.25), int(size * 0.75)
        top, bottom = int(size * 0.18), int(size * 0.82)
        if left <= x <= right and top <= y <= bottom:
            # notebook lines
            if abs(y - int(size * 0.34)) <= max(1, size // 64) and left + size * 0.08 < x < right - size * 0.08:
                return (31, 106, 74, 255)
            if abs(y - int(size * 0.45)) <= max(1, size // 64) and left + size * 0.08 < x < left + size * 0.38:
                return (31, 106, 74, 255)
            # rising tick
            t = (x - left) / max(1, right - left)
            tick_y = int(size * 0.66 - t * size * 0.16)
            if abs(y - tick_y) <= max(2, size // 48) and left + size * 0.08 < x < right - size * 0.08:
                return (225, 29, 72, 255)
            return (244, 239, 230, 255)
        return (31, 106, 74, 255)

    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            raw.extend(pixel(x, y))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    write_png(ROOT / "icon-192.png", 192)
    write_png(ROOT / "icon-512.png", 512)
    print("wrote icons")


if __name__ == "__main__":
    main()
