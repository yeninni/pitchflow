"""Adapter for the pinned, published CC BY 4.0 structured KBO Parquet release."""
from datetime import date

from hashlib import file_digest
import json
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq

from etl import collect, transform, validate
from .base import SourceProfile

REVISION = "e2cd82b064902a4d42de128de6bf9043e62c6d80"
REPO = "https://huggingface.co/datasets/slothman3878/kbo_playbyplay"
CONTRACT = json.loads(Path(__file__).with_name("kbo_playbyplay_v0.json").read_text())

RESULTS = {
    "B": "ball", "T": "called_strike", "S": "swinging_strike", "F": "foul",
    "V": "missed_bunt", "W": "foul_bunt", "H": "hit_into_play",
}

MEASUREMENTS = {
    "velocity_kmh": ("release_speed_kmh", 1),
    **{name: transform.TRACKING[name] for name in (
        "release_x_cm", "release_z_cm", "plate_x_cm", "plate_z_cm", "zone_top_cm", "zone_bottom_cm"
    )},
    **transform.VECTOR_MEASUREMENTS,
}


class KboPlayByPlay:
    profile = SourceProfile("KBO", "kbo-playbyplay", f"v0-{REVISION[:12]}", {
        "capabilities": {
            "pitch_type": True, "velocity": True, "plate_location": True, "spin": False,
            "movement": False, "batted_ball": False, "release_position": True, "vectors": True,
        },
        "plate_reference": None,
        "plate_z_method": "derived_from_trajectory",
        "artifact_revision": REVISION,
        "source_url": REPO,
        "license": "CC BY 4.0",
    })
    required_columns = set(CONTRACT["fields"])

    def read_exports(self, paths, start, end):
        batches = {}
        for path in paths:
            expected = CONTRACT["sha256"].get(path.name)
            with path.open("rb") as source:
                digest = file_digest(source, "sha256").hexdigest()
            if not expected or digest != expected:
                raise ValueError(f"{path.name}: artifact does not match the pinned KBO release")
            parquet = pq.ParquetFile(path)
            if {col.name: str(col.type) for col in parquet.schema_arrow} != CONTRACT["fields"]:
                raise ValueError(f"{path.name}: Parquet schema differs from the pinned field types")
            raw = parquet.read().to_pandas()
            in_range = raw.loc[raw.game_date.between(start.isoformat(), end.isoformat())]
            for day, partition in in_range.groupby("game_date"):
                day = date.fromisoformat(day)
                if day in batches:
                    raise ValueError(f"{day}: multiple artifacts contain that date")
                batches[day] = collect.SourceBatch(
                    partition.reset_index(drop=True),
                    f"{REPO}/blob/{REVISION}/v0/{path.name}", digest,
                )
        return batches

    def normalize(self, raw, day):
        no_pitch = raw.pitch_number.eq(0) & raw.type.isna() & raw.pitch_result.isna()
        pitches = raw.loc[~no_pitch]
        frame = pitches.assign(
            inning_topbot=pitches.inning_topbot.str.title(),
            description=pitches.pitch_result.map(RESULTS),
        )
        # The source credits the PA outcome on multiple rows. Use it on the last pitch only.
        last = frame.groupby(["game_pk", "at_bat_number"]).pitch_number.transform("max")
        frame["events"] = frame.events.where(frame.pitch_number.eq(last))
        standard = transform.standardize(frame, external_ids=True, measurements=MEASUREMENTS)
        standard["pitcher_name"] = pitches.pitcher_name
        standard["batter_name"] = pitches.batter_name
        result = validate.run_all(
            frame, standard, day, source_raw=pitches, required=self.required_columns,
            observed=self.required_columns, measurements=MEASUREMENTS,
        )
        result.non_pitch = set(raw.index[no_pitch])
        result.checks.append(validate.CheckResult(
            "DQ08_upward_vertical_acceleration", "warning", int(standard.az_mps2.notna().sum()),
            int(standard.az_mps2.gt(0).sum()),
        ))
        standard["source_record_id"] = [
            json.dumps([str(game), str(pa), str(pitch)], separators=(",", ":"))
            for game, pa, pitch in standard[transform.PITCH_KEY].itertuples(index=False, name=None)
        ]
        return standard, result
