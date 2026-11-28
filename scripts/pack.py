#!/usr/bin/env python3
"""Build a GNOME Shell extension zip that includes the compiled schema.

Usage: python3 scripts/pack.py [uuid]
"""

import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UUID = sys.argv[1] if len(sys.argv) > 1 else "hidetitlebar@mrbjmy"
EXTENSION = ROOT / UUID
OUT = EXTENSION / f"{UUID}.shell-extension.zip"

RELATIVE = [path for path in ("metadata.json", "extension.js", "stylesheet.css")
            if (EXTENSION / path).is_file()]

for schema_file in (EXTENSION / "schemas").glob("*.gschema.xml"):
    RELATIVE.append(f"schemas/{schema_file.name}")
    compiled = EXTENSION / "schemas" / "gschemas.compiled"
    if compiled.is_file():
        RELATIVE.append("schemas/gschemas.compiled")

missing = [path for path in RELATIVE if not (EXTENSION / path).is_file()]
if missing:
    sys.exit("Missing files: " + ", ".join(missing))

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as archive:
    for relative in sorted(set(RELATIVE)):
        archive.write(EXTENSION / relative, relative)

print(OUT)
