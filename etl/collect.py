"""Read official Baseball Savant CSV exports and preserve date-partitioned raw data."""

from dataclasses import dataclass
from datetime import date, timedelta
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from etl.adapters.base import SourceProfile

SOURCE = "https://baseballsavant.mlb.com/statcast_search"
SCHEMA_VERSION = "savant-csv-119-v1"
OBSERVED_COLUMNS = set(json.loads(Path(__file__).with_name("statcast_columns.json").read_text()))
REQUIRED_COLUMNS = {
    "game_pk", "game_date", "pitcher", "batter", "at_bat_number", "pitch_number",
    "inning", "inning_topbot", "home_team", "away_team", "description", "type",
}
EXPORT_ROW_LIMIT = 25_000


@dataclass(frozen=True)
class SourceBatch:
    frame: pd.DataFrame
    source_ref: str
    source_sha256: str


def daterange(start: date, end: date):
    while start <= end:
        yield start
        start += timedelta(days=1)


def read_exports(
    paths: list[Path], start: date, end: date, *,
    source_ref=SOURCE, date_column="game_date", limit_rows=True, dtype=None,
) -> dict[date, SourceBatch]:
    batches = {}
    for path in paths:
        payload = path.read_bytes()
        frame = pd.read_csv(BytesIO(payload), low_memory=False, keep_default_na=False, na_values=[""], dtype=dtype)
        if limit_rows and len(frame) >= EXPORT_ROW_LIMIT:
            raise ValueError(f"{path.name}: {len(frame)}행. CSV 내보내기 제한을 피하도록 기간을 나누세요.")
        digest = sha256(payload).hexdigest()
        ref = f"{source_ref} ({path.name})"
        if start == end:
            partitions = [(start, frame)]
        else:
            if date_column not in frame:
                raise ValueError(f"{path.name}: game_date 누락. 단일 날짜로 실행해 DQ01을 기록하세요.")
            raw_dates = frame[date_column].astype("string")
            parsed = pd.to_datetime(raw_dates, format="%Y-%m-%d", errors="coerce")
            valid = raw_dates.eq(parsed.dt.strftime("%Y-%m-%d")).fillna(False)
            if not valid.all() or not parsed.between(pd.Timestamp(start), pd.Timestamp(end)).all():
                raise ValueError(f"{path.name}: 잘못된 날짜 또는 요청 기간 밖 행. 날짜별 CSV를 사용하세요.")
            partitions = ((day, group.reset_index(drop=True)) for day, group in frame.groupby(parsed.dt.date))
        for day, partition in partitions:
            if day in batches:
                raise ValueError(f"{day}: 날짜가 중복된 CSV입니다. 날짜마다 하나의 내보내기를 사용하세요.")
            batches[day] = SourceBatch(partition, ref, digest)
    return batches


def preserve_raw(
    batch: SourceBatch, raw_dir: Path, day: date, run_id: int, *, profile: SourceProfile | None = None,
) -> Path:
    # Run ID and source digest identify the version even if the CSV is processed again.
    directory = raw_dir / f"date={day}"
    directory.mkdir(parents=True, exist_ok=True)
    out = directory / f"run-{run_id}-{batch.source_sha256[:12]}.parquet"
    table = pa.Table.from_pandas(batch.frame, preserve_index=False)
    metadata = dict(table.schema.metadata or {})
    for key, value in {
        "source_ref": batch.source_ref,
        "source_sha256": batch.source_sha256,
        "schema_version": profile.schema_version if profile else SCHEMA_VERSION,
        "league": profile.league if profile else "MLB",
        "source": profile.source if profile else "statcast",
        "requested_date": day.isoformat(),
    }.items():
        metadata[key.encode()] = value.encode()
    with NamedTemporaryFile(dir=directory, suffix=".tmp", delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        pq.write_table(table.replace_schema_metadata(metadata), temp_path)
        temp_path.replace(out)
    finally:
        temp_path.unlink(missing_ok=True)
    return out
