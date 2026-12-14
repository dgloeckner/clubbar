#!/usr/bin/env python3
"""Tests for frame.py. Run: python3 -m unittest frame_test.py"""
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import frame  # noqa: E402

NAVY = (10, 22, 40)  # the app's background: dark, and not black


def ppm(width, height, boxes=(), comment=False):
    """A black frame with filled boxes (left, top, right, bottom, colour) on it."""
    rows = [[(0, 0, 0)] * width for _ in range(height)]
    for left, top, right, bottom, colour in boxes:
        for y in range(top, bottom):
            for x in range(left, right):
                rows[y][x] = colour
    header = b"P6\n" + (b"# written by grim\n" if comment else b"") + b"%d %d\n255\n" % (width, height)
    return header + bytes(c for row in rows for pixel in row for c in pixel)


class ContentBox(unittest.TestCase):
    def box(self, data):
        with tempfile.NamedTemporaryFile(suffix=".ppm", delete=False) as fh:
            fh.write(data)
        self.addCleanup(os.unlink, fh.name)
        return frame.content_box(*frame.read_ppm(fh.name))

    def test_a_black_frame_has_no_content(self):
        self.assertIsNone(self.box(ppm(8, 6)))

    def test_a_frame_the_app_covers_is_the_whole_output(self):
        self.assertEqual(self.box(ppm(8, 6, [(0, 0, 8, 6, NAVY)])), (0, 0, 8, 6))

    def test_a_window_that_lost_fullscreen_is_smaller_than_the_output(self):
        self.assertEqual(self.box(ppm(16, 12, [(2, 3, 10, 9, NAVY)])), (2, 3, 10, 9))

    def test_content_left_at_an_earlier_size_leaves_a_margin(self):
        # What a view that did not follow a mode change back looks like.
        self.assertEqual(self.box(ppm(16, 12, [(0, 0, 12, 8, NAVY)])), (0, 0, 12, 8))

    def test_a_comment_line_in_the_header_is_skipped(self):
        self.assertEqual(self.box(ppm(4, 4, [(0, 0, 4, 4, NAVY)], comment=True)), (0, 0, 4, 4))

    def test_a_single_lit_pixel_counts(self):
        self.assertEqual(self.box(ppm(8, 6, [(5, 2, 6, 3, (0, 0, 1))])), (5, 2, 6, 3))


class CommandLine(unittest.TestCase):
    def run_frame(self, command, data):
        with tempfile.NamedTemporaryFile(suffix=".ppm", delete=False) as fh:
            fh.write(data)
        self.addCleanup(os.unlink, fh.name)
        return subprocess.run(
            [sys.executable, os.path.join(HERE, "frame.py"), command, fh.name],
            capture_output=True, text=True, check=False,
        )

    def test_has_content_is_an_exit_code(self):
        self.assertEqual(self.run_frame("has-content", ppm(4, 4)).returncode, 1)
        self.assertEqual(self.run_frame("has-content", ppm(4, 4, [(1, 1, 2, 2, NAVY)])).returncode, 0)

    def test_fills_says_yes_only_for_the_whole_output(self):
        self.assertEqual(self.run_frame("fills", ppm(8, 6, [(0, 0, 8, 6, NAVY)])).stdout.strip(), "yes")
        self.assertEqual(
            self.run_frame("fills", ppm(16, 12, [(2, 3, 10, 9, NAVY)])).stdout.strip(),
            "8x6 at 2,3 on a 16x12 output",
        )
        self.assertEqual(self.run_frame("fills", ppm(8, 6)).stdout.strip(), "nothing drawn on a 8x6 output")

    def test_anything_else_is_refused(self):
        with tempfile.NamedTemporaryFile(suffix=".ppm", delete=False) as fh:
            fh.write(b"P3\n1 1\n255\n0 0 0\n")
        self.addCleanup(os.unlink, fh.name)
        result = subprocess.run(
            [sys.executable, os.path.join(HERE, "frame.py"), "fills", fh.name],
            capture_output=True, text=True, check=False,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not an 8-bit binary PPM", result.stderr)


if __name__ == "__main__":
    unittest.main()
