"""Export the API schema without a running database."""

import argparse
import json
from pathlib import Path

from backend.app.main import app

path = Path(__file__).with_name("openapi.json")
parser = argparse.ArgumentParser()
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
schema = json.dumps(app.openapi(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"
if args.check:
    if path.read_text(encoding="utf-8") != schema:
        parser.exit(1, "OpenAPI contract changed. Run python -m contracts.export_openapi.\n")
else:
    path.write_text(schema, encoding="utf-8")
