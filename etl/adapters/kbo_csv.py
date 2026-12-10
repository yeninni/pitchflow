"""File-only KBO adapter for an authorized export with a declared field map."""

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from etl import collect, transform, validate
from .base import SourceProfile

# Internal aliases reuse established checks for the order and types of baseball events.
REQUIRED = collect.REQUIRED_COLUMNS
OPTIONAL = {"pitch_type", "events", "release_speed", "plate_x", "plate_z"}
VELOCITY_FACTORS = {"km/h": 1, "mph": transform.MPH_TO_KMH}
POSITION_FACTORS = {"cm": 1, "ft": transform.FT_TO_CM}


class AuthorizedCsvManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, str_min_length=1)

    source: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,63}$")
    source_ref: str
    permission_ref: str
    schema_version: str = Field(max_length=32)
    columns: dict[str, str]
    # Document the semantics of the provider's sequence and event fields before mapping.
    sequence_ref: str
    velocity_unit: Literal["km/h", "mph"] | None = None
    position_unit: Literal["cm", "ft", "pixel", "normalized", "unknown"] | None = None
    position_reference: Literal["front", "middle"] | None = None
    position_convention_ref: str | None = None
    pitch_types: set[str] | None = None

    @model_validator(mode="after")
    def validate_field_map(self):
        names = set(self.columns)
        if not REQUIRED <= names or names - REQUIRED - OPTIONAL:
            raise ValueError(f"field map is missing {sorted(REQUIRED - names)} or has unsupported fields")
        if len(set(self.columns.values())) != len(self.columns):
            raise ValueError("one source column must map to one field")
        if ("release_speed" in names) != (self.velocity_unit is not None):
            raise ValueError("mapped release_speed requires a documented velocity_unit")
        position = names & {"plate_x", "plate_z"}
        if position and (len(position) != 2 or self.position_unit is None):
            raise ValueError("map both position axes and declare their unit")
        if self.position_unit in POSITION_FACTORS and (not self.position_reference or not self.position_convention_ref or not position):
            raise ValueError("physical positions require mapped axes, a plate plane and a documented catcher-perspective convention")
        if self.pitch_types is not None and "pitch_type" not in names:
            raise ValueError("pitch type dictionary requires a pitch_type column")
        return self


class KboCsv:
    def __init__(self, manifest: AuthorizedCsvManifest):
        self.manifest = manifest
        self.required_columns = set(manifest.columns.values())
        physical = manifest.position_unit in POSITION_FACTORS
        manifest_data = manifest.model_dump(mode="json", exclude={"pitch_types"})
        manifest_data["pitch_types"] = sorted(manifest.pitch_types) if manifest.pitch_types is not None else None
        self.profile = SourceProfile("KBO", manifest.source, manifest.schema_version, {
            "capabilities": {
                "pitch_type": "pitch_type" in manifest.columns,
                "velocity": manifest.velocity_unit is not None,
                "plate_location": physical,
                "spin": False,
                "movement": False,
                "batted_ball": False,
            },
            "plate_reference": manifest.position_reference if physical else None,
            "manifest": manifest_data,
        })
        self.measurements = {}
        if manifest.velocity_unit is not None:
            self.measurements["velocity_kmh"] = ("release_speed", VELOCITY_FACTORS[manifest.velocity_unit])
        if physical:
            factor = POSITION_FACTORS[manifest.position_unit]
            self.measurements |= {"plate_x_cm": ("plate_x", factor), "plate_z_cm": ("plate_z", factor)}

    @classmethod
    def from_file(cls, path: Path):
        return cls(AuthorizedCsvManifest.model_validate_json(path.read_text(encoding="utf-8")))

    def read_exports(self, paths, start, end):
        columns = self.manifest.columns
        return collect.read_exports(
            paths, start, end, source_ref=self.manifest.source_ref, date_column=columns["game_date"],
            limit_rows=False, dtype={columns[id_field]: "string" for id_field in ("game_pk", "pitcher", "batter")},
        )

    def normalize(self, raw, day):
        frame = raw[list(self.manifest.columns.values())].rename(
            columns={source: target for target, source in self.manifest.columns.items()}
        )
        standard = transform.standardize(frame, external_ids=True, measurements=self.measurements)
        result = validate.run_all(
            frame, standard, day, source_raw=raw, required=self.required_columns,
            observed=self.required_columns, measurements=self.measurements, pitch_types=self.manifest.pitch_types,
        )
        standard["source_record_id"] = [
            json.dumps([str(game), str(pa), str(pitch)], ensure_ascii=False, separators=(",", ":"))
            for game, pa, pitch in standard[transform.PITCH_KEY].itertuples(index=False, name=None)
        ]
        return standard, result
