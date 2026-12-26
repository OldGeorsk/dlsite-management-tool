from __future__ import annotations

import argparse
import hashlib
import re
import sys
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VERSION_PATTERN = re.compile(r"^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")
ROOT_WHITELIST = (
    "启动 DLsite 工具.bat",
    "start-dlsite-tool.ps1",
    "launcher.py",
    "server.py",
    "requirements.txt",
    "README.md",
    "README.zh-CN.md",
    "LICENSE",
)
STATIC_ALLOWED_SUFFIXES = (".html", ".css", ".js", ".svg", ".ico", ".png", ".webp")
MAX_RELEASE_ZIP_BYTES = 2 * 1024 * 1024
FIXED_ZIP_DATE_TIME = (2026, 1, 1, 0, 0, 0)

FORBIDDEN_SEGMENTS = (
    "docs/",
    "tests/",
    "scripts/",
    "assets/",
    "data/",
    "exports/",
    "reports/",
    "dist/",
    ".venv/",
    ".git/",
    "__pycache__/",
    "AGENTS.md",
)
FORBIDDEN_SUFFIXES = (".sqlite", ".sqlite3", ".db", ".pyc", ".pyo", ".log", ".xlsx")
REQUIRED_REL_PATHS = (
    "启动 DLsite 工具.bat",
    "server.py",
    "launcher.py",
    "dlsite_tool/__init__.py",
    "static/index.html",
)


def collect_release_files(root: Path = ROOT) -> list[str]:
    """Collect runtime-only release files using a strict whitelist."""
    files: set[str] = set()

    for name in ROOT_WHITELIST:
        candidate = root / name
        if not candidate.is_file():
            raise FileNotFoundError(f"Missing required root release file: {name}")
        files.add(name)

    pkg_dir = root / "dlsite_tool"
    if not pkg_dir.is_dir():
        raise FileNotFoundError("Missing dlsite_tool directory")
    pkg_files = sorted(p for p in pkg_dir.iterdir() if p.is_file() and p.suffix == ".py")
    if not pkg_files or not (pkg_dir / "__init__.py").is_file():
        raise FileNotFoundError("Missing dlsite_tool/__init__.py or Python modules")
    for path in pkg_files:
        files.add(path.relative_to(root).as_posix())

    static_dir = root / "static"
    if not static_dir.is_dir():
        raise FileNotFoundError("Missing static directory")
    static_files = sorted(
        p
        for p in static_dir.iterdir()
        if p.is_file() and p.suffix.lower() in STATIC_ALLOWED_SUFFIXES
    )
    for path in static_files:
        if "demo" in path.name.lower():
            raise ValueError(f"Demo file must not be in static/: {path.name}")
        files.add(path.relative_to(root).as_posix())

    if not (static_dir / "index.html").is_file() or not (static_dir / "app.js").is_file():
        raise FileNotFoundError("Missing required static/index.html or static/app.js")

    return sorted(files)


def validate_archive_entries(archive_entries: list[str], prefix: str) -> None:
    """Verify the built ZIP contains all required entrypoints and no forbidden files."""
    expected_prefix = f"{prefix}/"
    rel_entries: set[str] = set()

    for entry in archive_entries:
        if not entry.startswith(expected_prefix):
            raise ValueError(f"Unexpected archive root prefix in entry: {entry}")
        rel = entry[len(expected_prefix) :]
        rel_entries.add(rel)

        for segment in FORBIDDEN_SEGMENTS:
            if segment in rel:
                raise ValueError(f"Forbidden path segment '{segment}' in archive entry: {entry}")
        if rel.lower().endswith(FORBIDDEN_SUFFIXES):
            raise ValueError(f"Forbidden file suffix in archive entry: {entry}")
        if rel.startswith("static/") and "demo" in Path(rel).name.lower():
            raise ValueError(f"Demo asset leaked into archive: {entry}")

    for required in REQUIRED_REL_PATHS:
        if required not in rel_entries:
            raise ValueError(f"Missing required entry in archive: {expected_prefix}{required}")


def build_release_zip(
    version: str,
    root: Path = ROOT,
    out_dir: Path | None = None,
    check_only: bool = False,
) -> dict[str, object]:
    """Build a deterministic Windows release ZIP and SHA-256 checksum file."""
    if not VERSION_PATTERN.match(version):
        raise ValueError(f"Invalid release version '{version}' (expected e.g. v1.0.0)")

    files = collect_release_files(root)
    uncompressed_bytes = sum((root / rel).stat().st_size for rel in files)
    target_dir = out_dir if out_dir is not None else (root / "dist")
    prefix = f"dl-shelf-{version}"
    zip_name = f"{prefix}-windows.zip"
    zip_path = target_dir / zip_name
    sha256_path = target_dir / f"{zip_name}.sha256"

    if check_only:
        return {
            "version": version,
            "zip_path": zip_path,
            "sha256_path": sha256_path,
            "sha256": "",
            "file_count": len(files),
            "uncompressed_bytes": uncompressed_bytes,
            "compressed_bytes": 0,
            "files": files,
        }

    target_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(
        zip_path,
        mode="w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=9,
    ) as zf:
        for rel in files:
            data = (root / rel).read_bytes()
            info = zipfile.ZipInfo(filename=f"{prefix}/{rel}", date_time=FIXED_ZIP_DATE_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            # Preserve standard regular file permissions in POSIX zip metadata.
            info.external_attr = 0o100644 << 16
            zf.writestr(info, data)

    with zipfile.ZipFile(zip_path, mode="r") as zf:
        validate_archive_entries(zf.namelist(), prefix)

    compressed_bytes = zip_path.stat().st_size
    if compressed_bytes > MAX_RELEASE_ZIP_BYTES:
        raise ValueError(
            f"Release ZIP exceeds size guard ({compressed_bytes} > {MAX_RELEASE_ZIP_BYTES})"
        )

    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sha256_path.write_text(f"{digest}  {zip_name}\n", encoding="utf-8")

    return {
        "version": version,
        "zip_path": zip_path,
        "sha256_path": sha256_path,
        "sha256": digest,
        "file_count": len(files),
        "uncompressed_bytes": uncompressed_bytes,
        "compressed_bytes": compressed_bytes,
        "files": files,
    }


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Build a clean DL Shelf Windows release ZIP.")
    parser.add_argument("--version", required=True, help="Semantic release tag, e.g. v1.0.0")
    parser.add_argument("--out-dir", default="dist", help="Output directory (default: dist)")
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Validate and print whitelisted release files without writing ZIP",
    )
    args = parser.parse_args(argv)

    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = ROOT / out_dir

    result = build_release_zip(
        version=args.version,
        root=ROOT,
        out_dir=out_dir,
        check_only=args.check_only,
    )
    if args.check_only:
        print(
            f"Whitelist check OK ({result['file_count']} files, "
            f"{result['uncompressed_bytes']} bytes):"
        )
        for rel in result["files"]:  # type: ignore[union-attr]
            print(f"  - {rel}")
        return 0

    print(f"Built {result['zip_path']}")
    print(f"Files: {result['file_count']}")
    print(f"Uncompressed: {result['uncompressed_bytes']} bytes")
    print(f"Compressed: {result['compressed_bytes']} bytes")
    print(f"SHA-256: {result['sha256']}")
    print(f"Checksum file: {result['sha256_path']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
