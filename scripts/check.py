#!/usr/bin/env python3
"""Static checks for every GNOME Shell extension in this repository."""

import json
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = re.compile(r"^[a-z0-9]+$")
UUID = re.compile(r"^[a-z0-9]+@[a-z0-9.-]+$")

errors = []


def check(condition, message):
    if not condition:
        errors.append(message)


def check_extension(path):
    print(f"checking {path.name}")
    try:
        metadata = json.loads((path / "metadata.json").read_text())
    except (OSError, ValueError) as exc:
        errors.append(f"{path.name}: bad metadata.json: {exc}")
        return

    check(metadata.get("uuid") == path.name,
          f"{path.name}: uuid != directory name")
    check(bool(UUID.fullmatch(metadata.get("uuid", ""))),
          f"{path.name}: malformed uuid")
    check(bool(NAME.fullmatch(metadata.get("name", ""))),
          f"{path.name}: name must be lowercase, concatenated")
    check("51" in metadata.get("shell-version", []),
          f"{path.name}: shell-version 51 missing")

    schema_id = metadata.get("settings-schema")
    if schema_id:
        schema_file = path / "schemas" / f"{schema_id}.gschema.xml"
        check(schema_file.is_file(),
              f"{path.name}: {schema_file.name} missing")
        if schema_file.is_file():
            root = ET.parse(schema_file).getroot()
            schema = root.find("schema")
            check(schema is not None and schema.get("id") == schema_id,
                  f"{path.name}: schema id mismatch")
            check(schema is not None and schema.get("path") == f"/org/gnome/shell/extensions/{schema_id.split('.')[-1]}/",
                  f"{path.name}: schema path mismatch")

    js = path / "extension.js"
    check(js.is_file(), f"{path.name}: extension.js missing")
    if js.is_file() and shutil.which("node"):
        result = subprocess.run(
            ["node", "--input-type=module", "--check"],
            input=js.read_bytes(), capture_output=True)
        check(result.returncode == 0,
              f"{path.name}: JS syntax: {result.stderr.decode(errors='replace').strip()}")

    archive = path / f"{path.name}.shell-extension.zip"
    if archive.is_file():
        with zipfile.ZipFile(archive) as package:
            names = set(package.namelist())
            check({"metadata.json", "extension.js"} <= names,
                  f"{path.name}: zip misses extension files")
            if schema_id:
                check("schemas/gschemas.compiled" in names,
                      f"{path.name}: zip misses compiled schema")


for child in sorted(ROOT.iterdir()):
    if child.is_dir() and "@" in child.name and not child.name.startswith("."):
        check_extension(child)

if errors:
    print("\n".join(f"FAIL {error}" for error in errors))
    sys.exit(1)
print("all checks passed")
