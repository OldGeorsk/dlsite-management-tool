"""Read-only fixture responses for the unmodified workbench."""
import sys
from collections import Counter
from pathlib import Path, PureWindowsPath

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from dlsite_tool.models import Work
from dlsite_tool.stats import search_library


def respond(path, query, works):
    if path == "/api/session":
        return {"token": "offline-preview"}
    counts = Counter(
        root for work in works
        for root in {str(PureWindowsPath(p).parent) for p in work["local_paths"]}
    )
    if path == "/api/scan-roots":
        roots = [
            dict(path=root, enabled=True, exists=True, scanned=True,
                 work_count=count, last_scanned_at="2026-12-18 10:30:00")
            for root, count in counts.items()
        ]
        return dict(roots=roots, total_works=len(works), unowned_work_count=0,
                    unowned_groups=[])
    if path != "/api/works":
        raise ValueError(f"Unsupported preview route: {path}")

    def first(key):
        return query.get(key, [""])[0]

    result = search_library(
        (Work(**row) for row in works), known_roots=counts,
        q=first("q"), status=first("status"), path=first("path"), root=first("root"),
        unowned=first("unowned").lower() in {"1", "true"},
        tags=query.get("tag", []), voice_actors=query.get("voice_actor", []),
        circles=query.get("circle", []), release_years=query.get("release_year", []),
        sort_by=first("sort_by"), sort_dir=first("sort_dir"),
    )
    result["works"] = [work.to_dict() for work in result["works"]]
    return result
