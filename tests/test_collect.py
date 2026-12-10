from datetime import timedelta

import pandas as pd
import pyarrow.parquet as pq
import pytest

from etl import collect


def test_csv_partitions_and_raw_versions(tmp_path, day, synthetic):
    tomorrow = day + timedelta(days=1)
    path = tmp_path / "synthetic.csv"
    synthetic.assign(game_date=[day, tomorrow]).to_csv(path, index=False)
    batches = collect.read_exports([path], day, tomorrow)
    assert [len(batches[date].frame) for date in (day, tomorrow)] == [1, 1]
    first = collect.preserve_raw(batches[day], tmp_path, day, 1)
    second = collect.preserve_raw(batches[day], tmp_path, day, 2)
    assert second != first and first.exists()
    assert pq.read_metadata(first).metadata[b"source_sha256"].decode() == batches[day].source_sha256
    assert pd.read_parquet(first).iloc[0].release_speed == 100


def test_csv_at_export_limit_fails_before_etl(tmp_path, day, synthetic, monkeypatch):
    path = tmp_path / "synthetic.csv"
    synthetic.to_csv(path, index=False)
    monkeypatch.setattr(collect, "EXPORT_ROW_LIMIT", len(synthetic))
    with pytest.raises(ValueError, match="CSV 내보내기 제한"):
        collect.read_exports([path], day, day)


def test_multi_day_csv_cannot_hide_unassignable_rows(tmp_path, day, synthetic):
    path = tmp_path / "synthetic.csv"
    synthetic.assign(game_date=[day, "invalid"]).to_csv(path, index=False)
    with pytest.raises(ValueError, match="잘못된 날짜"):
        collect.read_exports([path], day, day + timedelta(days=1))
