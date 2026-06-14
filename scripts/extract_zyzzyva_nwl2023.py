#!/usr/bin/env python3
"""Extract a local NWL2023 word-only file from a NASPA Zyzzyva installer ZIP.

This helper is for users who have rights to use the NASPA Zyzzyva/NWL2023
lexicon. It does not download anything and does not bypass access controls.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path


SEVEN_ZIP_SIGNATURE = b"7z\xbc\xaf'\x1c"
ZYZZYVA_NWL_PATH = "data/words/North-American/NWL2023.txt"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extract data/words/North-American/NWL2023.txt from a NASPA Zyzzyva installer ZIP.",
    )
    parser.add_argument("installer_zip", help="Path to the downloaded NASPAZyzzyva*.zip file.")
    parser.add_argument(
        "output",
        nargs="?",
        default="nwl2023.txt",
        help="Output word-only file. Defaults to ./nwl2023.txt, which is git-ignored.",
    )
    return parser.parse_args()


def read_installer(zip_path: Path) -> bytes:
    with zipfile.ZipFile(zip_path) as archive:
        installer_names = [name for name in archive.namelist() if not name.endswith("/")]

        if len(installer_names) != 1:
            raise RuntimeError(f"Expected one installer in {zip_path}, found {len(installer_names)} files.")

        return archive.read(installer_names[0])


def payload_offsets(installer: bytes) -> list[int]:
    offsets: list[int] = []
    start = 0

    while True:
        index = installer.find(SEVEN_ZIP_SIGNATURE, start)

        if index == -1:
            return offsets

        offsets.append(index)
        start = index + 1


def extract_nwl_payload(installer: bytes) -> bytes:
    with tempfile.TemporaryDirectory(prefix="zyzzyva-payloads-") as temp_dir:
        temp_path = Path(temp_dir)

        for offset in payload_offsets(installer):
            payload_path = temp_path / f"payload-{offset}.7z"
            payload_path.write_bytes(installer[offset:])

            completed = subprocess.run(
                ["bsdtar", "-xOf", str(payload_path), ZYZZYVA_NWL_PATH],
                check=False,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            )

            if completed.returncode == 0 and completed.stdout:
                return completed.stdout

    raise RuntimeError(f"Could not find {ZYZZYVA_NWL_PATH} in the installer payloads.")


def words_from_zyzzyva_text(raw_text: str) -> list[str]:
    words: list[str] = []
    seen: set[str] = set()

    for line in raw_text.splitlines():
        token = line.strip().split(maxsplit=1)[0].upper() if line.strip() else ""

        if re.fullmatch(r"[A-Z]+", token) and token not in seen:
            seen.add(token)
            words.append(token)

    return words


def main() -> int:
    args = parse_args()
    zip_path = Path(args.installer_zip).expanduser().resolve()
    output_path = Path(args.output).expanduser().resolve()

    if not zip_path.exists():
        raise RuntimeError(f"Installer ZIP not found: {zip_path}")

    installer = read_installer(zip_path)
    raw_nwl = extract_nwl_payload(installer)
    words = words_from_zyzzyva_text(raw_nwl.decode("utf-8", errors="replace"))

    if not words:
        raise RuntimeError("NWL2023 was found, but no A-Z words could be parsed.")

    output_path.write_text("\n".join(words) + "\n", encoding="utf-8")
    print(f"Wrote {len(words):,} words to {output_path}")
    print("Keep this file private unless NASPA grants permission to redistribute it.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(1)
