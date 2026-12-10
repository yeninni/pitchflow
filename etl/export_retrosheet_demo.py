"""Export the 2024 World Series pitch sequence demo from the pinned Retrosheet ZIP."""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile

ARCHIVE_URL = "https://www.retrosheet.org/events/2024post.zip"
ARCHIVE_SHA256 = "346a0bc2a02fd64b843b6b0355bd6f88b701d0d24d7b21c0b059bfa6a4bcd7a0"
NOTICE = ('The information used here was obtained free of charge from and is copyrighted by Retrosheet. '
          'Interested parties may contact Retrosheet at "www.retrosheet.org".')
PITCH_CODES = set("BCFHIKLMOPQRSTUXY")
OTHER_CODES = set("ANV+*123>.")
TEAMS = {"LAN": "Los Angeles Dodgers", "NYA": "New York Yankees"}


def read_games(source):
    games, players = [], {}
    game, pitchers = None, {}
    for row in csv.reader(source):
        if not row:
            continue
        kind, *values = row
        if kind == "id":
            game = {"id": values[0], "plays": []}
            games.append(game)
            pitchers = {}
        elif kind == "info" and values[0] in {"hometeam", "visteam", "date"}:
            key, value = values
            game[{"hometeam": "home", "visteam": "away", "date": "date"}[key]] = value.replace("/", "-")
        elif kind in {"start", "sub"}:
            player, name, side, _, position = values
            players[player] = name
            if position == "1":
                pitchers[int(side)] = player
        elif kind == "play":
            inning, batting, batter, _, sequence, event = values
            # Prior events in this plate appearance can repeat before the last period.
            new_sequence = sequence.rsplit(".", 1)[-1]
            if set(new_sequence) - PITCH_CODES - OTHER_CODES:
                raise ValueError(f"Unrecognized pitch annotation: {new_sequence}")
            codes = "".join(code for code in new_sequence if code in PITCH_CODES)
            if codes:
                game["plays"].append({
                    "inning": int(inning), "half": "bottom" if batting == "1" else "top",
                    "pitcher": pitchers[1 - int(batting)], "batter": batter,
                    "codes": codes, "event": event,
                })
    return games, players


def export(archive: Path, destination: Path):
    data = archive.read_bytes()
    if hashlib.sha256(data).hexdigest() != ARCHIVE_SHA256:
        raise ValueError("The Retrosheet archive differs from the audited revision")
    with ZipFile(io.BytesIO(data)) as zipped, zipped.open("2024WS.EVE") as event_file:
        games, players = read_games(io.TextIOWrapper(event_file, encoding="utf-8-sig"))
    if len(games) != 5 or any(not game["plays"] for game in games):
        raise ValueError("Expected five World Series games with recorded pitch sequences")
    used = sorted({play[role] for game in games for play in game["plays"] for role in ("pitcher", "batter")})
    snapshot = {
        "version": 1, "league": "MLB", "season": 2024, "competition": "2024 World Series",
        "source": {"name": "Retrosheet", "url": ARCHIVE_URL, "sha256": ARCHIVE_SHA256,
                   "terms": "https://www.retrosheet.org/notice.txt",
                   "format": "https://www.retrosheet.org/eventfile.htm#3", "notice": NOTICE},
        "teams": TEAMS, "players": {player: players[player] for player in used}, "games": games,
    }
    destination.write_text(json.dumps(snapshot, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    for game in games:
        pitch_count = sum(len(play["codes"]) for play in game["plays"])
        print(f"{game['id']}: {len(game['plays'])} play records, {pitch_count} pitch codes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    export(args.archive, args.destination)
