from __future__ import annotations

import hashlib
import http.client
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path

from scripts import build_release


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class BuildReleaseTests(unittest.TestCase):
    def test_collect_release_files_whitelist_excludes_non_runtime(self) -> None:
        files = build_release.collect_release_files(build_release.ROOT)
        for required in build_release.REQUIRED_REL_PATHS:
            self.assertIn(required, files)
        for rel in files:
            for forbidden in build_release.FORBIDDEN_SEGMENTS:
                self.assertNotIn(forbidden, rel)
            self.assertFalse(rel.lower().endswith(build_release.FORBIDDEN_SUFFIXES), rel)
            if rel.startswith("static/"):
                self.assertNotIn("demo", Path(rel).name.lower())

    def test_build_release_zip_and_sha256(self) -> None:
        with self.assertRaises(ValueError):
            build_release.build_release_zip("1.0.0", check_only=True)

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp) / "dist"
            result = build_release.build_release_zip("v1.0.0", out_dir=out_dir)
            zip_path = Path(result["zip_path"])  # type: ignore[arg-type]
            sha_path = Path(result["sha256_path"])  # type: ignore[arg-type]

            self.assertTrue(zip_path.is_file())
            self.assertTrue(sha_path.is_file())
            self.assertLess(zip_path.stat().st_size, 1024 * 1024)

            expected_digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
            self.assertEqual(result["sha256"], expected_digest)
            self.assertEqual(
                sha_path.read_text(encoding="utf-8").strip(),
                f"{expected_digest}  {zip_path.name}",
            )

            with zipfile.ZipFile(zip_path, "r") as zf:
                names = zf.namelist()
            build_release.validate_archive_entries(names, "dl-shelf-v1.0.0")

    def test_extracted_release_starts_server_standalone(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            out_dir = tmp_path / "dist"
            result = build_release.build_release_zip("v1.0.0", out_dir=out_dir)
            zip_path = Path(result["zip_path"])  # type: ignore[arg-type]

            extract_dir = tmp_path / "extracted"
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(extract_dir)

            app_root = extract_dir / "dl-shelf-v1.0.0"
            self.assertTrue((app_root / "server.py").is_file())
            self.assertTrue((app_root / "启动 DLsite 工具.bat").is_file())

            port = _find_free_port()
            env = os.environ.copy()
            env["DLSITE_TOOL_PORT"] = str(port)
            env["PYTHONDONTWRITEBYTECODE"] = "1"
            proc = subprocess.Popen(
                [sys.executable, "-B", "server.py"],
                cwd=app_root,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            try:
                deadline = time.monotonic() + 10.0
                last_err: Exception | None = None
                while time.monotonic() < deadline:
                    conn: http.client.HTTPConnection | None = None
                    try:
                        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=1.0)
                        conn.request("GET", "/")
                        resp = conn.getresponse()
                        body = resp.read().decode("utf-8")
                        if resp.status == 200:
                            self.assertIn("<!doctype html>", body.lower())
                            break
                    except Exception as exc:
                        last_err = exc
                        time.sleep(0.2)
                    finally:
                        if conn is not None:
                            conn.close()
                else:
                    proc.terminate()
                    try:
                        _, stderr_bytes = proc.communicate(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        _, stderr_bytes = proc.communicate(timeout=5)
                    stderr_out = stderr_bytes.decode("utf-8", errors="replace")
                    self.fail(f"Extracted server failed to start: {last_err}\n{stderr_out}")

                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2.0)
                try:
                    conn.request("GET", "/api/works")
                    resp = conn.getresponse()
                    api_body = resp.read().decode("utf-8")
                    self.assertEqual(resp.status, 200)
                    self.assertIn('"works"', api_body)
                finally:
                    conn.close()
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
