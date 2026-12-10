"""Profile local, pinned KBO Parquet artifacts without writing individual records."""

import argparse
import json
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

KEY = ["game_pk", "at_bat_number", "pitch_number"]
VECTOR = ["plate_x", "plate_z", "release_pos_x", "release_pos_y", "release_pos_z",
          "vx0", "vy0", "vz0", "ax", "ay", "az", "release_speed_kmh"]


def season_profile(path):
    table = pq.read_table(path)
    frame = table.to_pandas()
    physical = frame.loc[frame.pitch_number.gt(0)]
    return {
        "rows": len(frame),
        "games": int(frame.game_pk.nunique()),
        "columns": len(frame.columns),
        "pitch_rows": len(physical),
        "no_pitch_rows": int(frame.pitch_number.eq(0).sum()),
        "date_min": str(frame.game_date.min()),
        "date_max": str(frame.game_date.max()),
        "duplicate_key_excess_rows": int(frame.duplicated(KEY).sum()),
        "duplicate_exact_excess_rows": int(frame.duplicated().sum()),
        "schema": {field.name: {
            "arrow_type": str(field.type),
            "null_rows": int(table[field.name].null_count),
            "null_pct": round(100 * table[field.name].null_count / len(frame), 5),
        } for field in table.schema},
        "measurement_ranges_in_source_units": {
            field: {name: float(value) for name, value in physical[field].quantile(
                [0, .01, .5, .99, 1]
            ).rename(index={0: "min", .01: "p01", .5: "median", .99: "p99", 1: "max"}).items()}
            for field in VECTOR
        },
        "positive_az": int(physical.az.gt(0).sum()),
        "nonfinite_vectors": int((~np.isfinite(physical[VECTOR]) & physical[VECTOR].notna()).any(axis=1).sum()),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    paths = sorted(args.directory.glob("kbo_pbp_*.parquet"))
    if not paths:
        parser.error("no season Parquet files")
    seasons = {p.stem.rsplit("_", 1)[-1]: season_profile(p) for p in paths}
    args.report.write_text(json.dumps(seasons, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
