#!/usr/bin/env python3
"""Reads one screenshot of the compositor's output (binary PPM, from `grim -t ppm`).

    frame.py has-content <ppm>   exit 0 when anything but the black backdrop is on it
    frame.py fills <ppm>         prints "yes", or what the window covers instead

The compositor is started with no wallpaper, so its backdrop is pure black and
the app's darkest colour is not: everything that is not (0, 0, 0) is the app
or its window frame. Standard library only, so it runs wherever python3 does.
"""
import sys


def read_ppm(path):
    with open(path, "rb") as fh:
        data = fh.read()
    # "P6\n<width> <height>\n<maxval>\n" followed by width*height RGB triples.
    fields, pos = [], 0
    while len(fields) < 4:
        while data[pos:pos + 1].isspace():
            pos += 1
        if data[pos:pos + 1] == b"#":
            pos = data.index(b"\n", pos) + 1
            continue
        end = pos
        while not data[end:end + 1].isspace():
            end += 1
        fields.append(data[pos:end])
        pos = end
    if fields[0] != b"P6" or fields[3] != b"255":
        raise SystemExit(f"{path}: not an 8-bit binary PPM")
    width, height = int(fields[1]), int(fields[2])
    return width, height, data[pos + 1:pos + 1 + width * height * 3]


def content_box(width, height, pixels):
    """The smallest box holding every pixel that is not pure black, or None."""
    row_bytes = width * 3
    blank = bytes(row_bytes)
    top = bottom = None
    left, right = width, -1
    for y in range(height):
        row = pixels[y * row_bytes:(y + 1) * row_bytes]
        if row == blank:
            continue
        if top is None:
            top = y
        bottom = y
        first = next(i for i, b in enumerate(row) if b) // 3
        last = (row_bytes - 1 - next(i for i, b in enumerate(reversed(row)) if b)) // 3
        left, right = min(left, first), max(right, last)
    if top is None:
        return None
    return left, top, right + 1, bottom + 1


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("has-content", "fills"):
        raise SystemExit(__doc__)
    width, height, pixels = read_ppm(sys.argv[2])
    box = content_box(width, height, pixels)
    if sys.argv[1] == "has-content":
        raise SystemExit(0 if box else 1)
    if box == (0, 0, width, height):
        print("yes")
    elif box is None:
        print(f"nothing drawn on a {width}x{height} output")
    else:
        left, top, right, bottom = box
        print(f"{right - left}x{bottom - top} at {left},{top} on a {width}x{height} output")


if __name__ == "__main__":
    main()
