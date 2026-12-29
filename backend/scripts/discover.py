"""Live discovery CLI: fetch real opportunities from public sources.

Run from backend/:

    python scripts/discover.py                       # all sources + link checks + remove sample rows
    python scripts/discover.py --source devpost      # one or more sources
    python scripts/discover.py --no-link-checks      # skip registration link checks
    python scripts/discover.py --purge-only          # only remove old sample events

Sources: devpost, devfolio, mlh, codeforces.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database import SessionLocal, create_schema  # noqa: E402
from app.discovery.adapters import ADAPTERS  # noqa: E402
from app.discovery.pipeline import purge_sample_events, run_discovery  # noqa: E402
from scripts.seed import seed_taxonomy  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch live opportunities from real sources.")
    parser.add_argument(
        "--source",
        action="append",
        choices=sorted(ADAPTERS),
        help="Source to scan (repeatable). Default: all sources.",
    )
    parser.add_argument("--no-link-checks", action="store_true", help="Skip registration link checks.")
    parser.add_argument("--max-link-checks", type=int, default=200, help="Maximum link checks per run.")
    parser.add_argument("--purge-only", action="store_true", help="Only remove sample events and exit.")
    parser.add_argument("--keep-samples", action="store_true", help="Do not remove old sample events.")
    args = parser.parse_args()

    create_schema()
    with SessionLocal() as db:
        seed_taxonomy(db)
        if not args.keep_samples:
            purged = purge_sample_events(db)
            print(f"Removed sample events: {purged}")
        if args.purge_only:
            return 0
        stats = run_discovery(
            db,
            sources=args.source,
            check_links=not args.no_link_checks,
            max_link_checks=args.max_link_checks,
        )
    summary = {key: stats[key] for key in ("discovered", "updated", "unchanged", "attached", "rejected", "link_checked", "needs_review")}
    print("Live discovery complete:")
    print(json.dumps(summary, indent=2))
    if stats["errors"]:
        print("Source errors:")
        for error in stats["errors"]:
            print(f"  - {error}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
