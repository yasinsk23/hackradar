"""Registry of live discovery source adapters."""

from __future__ import annotations

from app.discovery.base import SourceAdapter
from app.discovery.adapters.codeforces import CodeforcesAdapter
from app.discovery.adapters.devfolio import DevfolioAdapter
from app.discovery.adapters.devpost import DevpostAdapter
from app.discovery.adapters.mlh import MlhAdapter

_ADAPTER_LIST: tuple[SourceAdapter, ...] = (
    DevpostAdapter(),
    DevfolioAdapter(),
    MlhAdapter(),
    CodeforcesAdapter(),
)

ADAPTERS: dict[str, SourceAdapter] = {adapter.name: adapter for adapter in _ADAPTER_LIST}


def get_adapters(names: list[str] | None = None) -> list[SourceAdapter]:
    if not names:
        return list(ADAPTERS.values())
    unknown = [name for name in names if name not in ADAPTERS]
    if unknown:
        raise ValueError(f"Unknown source(s): {', '.join(unknown)}. Available: {', '.join(ADAPTERS)}")
    return [ADAPTERS[name] for name in names]
