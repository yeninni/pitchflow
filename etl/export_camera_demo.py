"""Export ball-center annotations from selected self-recorded frames on Zenodo."""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile

URL = "https://doi.org/10.5281/zenodo.24597201"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
SHA256 = "82d241cea3fdcf9d8f7562979d4d3fb4385481c39a9b5473390fec8880acb528"
ROOT = "baseball_pitch_ball_detection_dataset"
TITLE = "Baseball Pitch Ball Detection Dataset for Single Camera Pitch Speed Estimation"
CREATORS = ("Rashadul Islam Sumon, Salma Akter, Abdul Quddus Mozumder, Mohammed Muthanna, "
            "Salman Jan, Shaukat Hayat, Shahid Kamal")
# Visually reviewed flight segments from the authors' own recordings.
SEGMENTS = [("video3_", 225, 252), ("video4_img", 76, 90), ("video6_", 27, 38)]


def export(archive: Path, destination: Path):
    with archive.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != SHA256:
            raise ValueError("The camera archive differs from the audited revision")
    with ZipFile(archive) as zipped, zipped.open(f"{ROOT}/image_index.csv") as index:
        rows = {row["file"]: row for row in csv.DictReader(io.TextIOWrapper(index, encoding="utf-8-sig"))}
        clips = []
        for prefix, start, stop in SEGMENTS:
            points = []
            for frame in range(start, stop + 1):
                name = f"{prefix}{frame}"
                row = rows[f"{name}.jpg"]
                if (row["source_type"], row["image_included"], row["ball_instances"]) != ("own_video", "yes", "1"):
                    raise ValueError(f"{name} must be a self-recorded frame with one ball")
                label = zipped.read(f"{ROOT}/{row['split']}/labels/{name}.txt").decode("ascii").split()
                category, raw_x, raw_y, _, _ = label
                x, y = float(raw_x), float(raw_y)
                if category != "0" or not (0 <= x <= 1 and 0 <= y <= 1):
                    raise ValueError(f"Invalid YOLO ball center in {name}")
                points.append([frame, x, y])
            clips.append({"id": f"{prefix}{start}-{stop}", "points": points})
    payload = {
        "version": 1, "image_size_px": 512, "coordinates": "normalized_yolo_ball_center",
        "source": {"title": TITLE, "creators": CREATORS, "url": URL, "license": LICENSE, "sha256": SHA256},
        "clips": clips,
    }
    destination.write_text(json.dumps(payload, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Exported {len(clips)} clips with {[len(clip['points']) for clip in clips]} observed frame centers")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    export(args.archive, args.destination)
