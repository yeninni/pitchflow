"""Preserve the established Baseball Savant CSV and quality rules."""

from etl import collect, transform, validate

from .base import SourceProfile


class MlbStatcast:
    profile = SourceProfile("MLB", "statcast", collect.SCHEMA_VERSION, {
        "capabilities": dict.fromkeys(
            ["pitch_type", "velocity", "plate_location", "spin", "movement", "batted_ball"], True
        ),
        "plate_reference": None,
    })
    required_columns = collect.REQUIRED_COLUMNS

    def read_exports(self, paths, start, end):
        return collect.read_exports(paths, start, end)

    def normalize(self, raw, day):
        standard = transform.standardize(raw)
        result = validate.run_all(raw, standard, day)
        standard["source_record_id"] = ["/".join(str(value) for value in key)
                                        for key in standard[transform.PITCH_KEY].itertuples(index=False, name=None)]
        return standard, result
