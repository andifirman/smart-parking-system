"""Lightweight plate identity rules shared by recognition and vehicle records."""

import re

PLATE_PATTERN = re.compile(r"^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$")


def normalize_plate_text(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())
