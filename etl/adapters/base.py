"""Source identity, capabilities, and the ETL adapter contract."""

from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Protocol

import pandas as pd


@dataclass(frozen=True)
class SourceProfile:
    league: str
    source: str
    schema_version: str
    definition: dict


class SourceAdapter(Protocol):
    profile: SourceProfile
    required_columns: set[str]

    def read_exports(self, paths: list[Path], start: date, end: date): ...

    def normalize(self, raw: pd.DataFrame, day: date): ...
