"""Unpack only the expected KBO aggregate JSON files before Pages validation."""

from pathlib import Path
import re
import sys
from zipfile import ZipFile

ALLOWED = re.compile(r"index\.json|20\d{2}/(?:index\.json|[A-Z]{2}/(?:index|[1-9]\d*)\.json)")


def unpack(source, destination):
    with ZipFile(source) as archive:
        files = archive.infolist()
        names = {file.filename for file in files}
        if (len(names) != len(files) or "index.json" not in names or len(files) > 5000
                or sum(file.file_size for file in files) > 25_000_000
                or not all(ALLOWED.fullmatch(file.filename) for file in files)):
            raise ValueError("Unexpected approved aggregate archive content")
        for file in files:
            path = destination / file.filename
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.read(file))


if __name__ == "__main__":
    unpack(Path(sys.argv[1]), Path(sys.argv[2]))
