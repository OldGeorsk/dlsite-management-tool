from __future__ import annotations

import subprocess
from pathlib import Path

from scripts import check_public_repo


def test_internal_records_are_ignored_and_rejected_but_index_is_publishable(tmp_path: Path) -> None:
    private_paths = [
        "AGENTS.md",
        "docs/dev/dev-log-example.md",
        "docs/DEVLOG/dev/dev-log-example.md",
        "docs/DEVLOG/dev/v1/prd-example.md",
        "docs/PRD/v11/prd-v11.md",
        "docs/DEVLOG/v11/dev-log-v11.md",
        "docs/PRD/v12/prd-v12.md",
        "docs/DEVLOG/v12/dev-log-v12.md",
        "docs/DEMO/v32/en/browse.gif",
        "docs/IMAGE/banner-design/banner.png",
        "dist/dl-shelf-v1.0.0-windows.zip",
        "data/library.sqlite3",
        "reports/example.html",
        ".env",
    ]
    public_paths = [
        "docs/PROJECT-STRUCTURE.md",
        "README.md",
        "README.zh-CN.md",
        "assets/readme/dl-shelf.svg",
        "assets/readme/en/1.avif",
    ]
    (tmp_path / ".gitignore").write_bytes((check_public_repo.ROOT / ".gitignore").read_bytes())
    subprocess.run(["git", "init", "--quiet", str(tmp_path)], check=True, capture_output=True)
    ignored = subprocess.run(
        ["git", "-c", f"safe.directory={tmp_path.as_posix()}", "check-ignore", "--stdin", "-z"],
        input=("\0".join(private_paths + public_paths) + "\0").encode("utf-8"),
        cwd=tmp_path,
        capture_output=True,
        check=True,
    )

    assert set(ignored.stdout.decode("utf-8").strip("\0").split("\0")) == set(private_paths)
    for path in private_paths:
        assert check_public_repo.path_findings(path), path
    for path in public_paths:
        assert check_public_repo.path_findings(path) == [], path

    assert check_public_repo.is_allowed_public_binary_asset("assets/readme/en/1.avif") is True
    assert check_public_repo.is_allowed_public_binary_asset("assets/readme/dl-shelf.svg") is False
    assert check_public_repo.is_allowed_public_binary_asset("static/foo.avif") is False
