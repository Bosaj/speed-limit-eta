"""Keeps the web calculator's data (web/limits.js) in step with the Python engine."""

import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
sys.path.insert(0, os.path.join(ROOT, "src"))

import export_web_data  # noqa: E402


class TestWebData(unittest.TestCase):
    def test_limits_js_is_up_to_date(self):
        with open(os.path.join(ROOT, "web", "limits.js"), encoding="utf-8") as fh:
            current = fh.read()
        self.assertEqual(
            current,
            export_web_data.build(),
            "web/limits.js is stale: run PYTHONPATH=src python scripts/export_web_data.py",
        )


if __name__ == "__main__":
    unittest.main()
