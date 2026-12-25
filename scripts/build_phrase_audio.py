#!/usr/bin/env python3
"""Generate pre-recorded Japanese MP3 audio files for the 19 phrases in data/languages/ja.json.

Supports (in priority order):
  1. edge-tts (recommended, natural Japanese voice ja-JP-NanamiNeural)
  2. gTTS (Google Translate TTS, offline after generation)

Usage:
  pip install edge-tts   # or: pip install gTTS
  python3 scripts/build_phrase_audio.py

Outputs MP3 files to assets/audio/phrases/<id>.mp3 which assets/js/speech.js
plays automatically (with Web Speech API fallback when missing).
"""
from __future__ import annotations

import asyncio
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "languages" / "ja.json"
OUT = ROOT / "assets" / "audio" / "phrases"
VOICE = "ja-JP-NanamiNeural"


def load_phrases() -> list[tuple[str, str]]:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    items = []
    for p in data.get("phrases", []):
        pid = str(p.get("id", "")).strip()
        text = str(p.get("ja", "")).replace("<wbr>", "").strip()
        if pid and text:
            items.append((pid, text))
    return items


async def generate_with_edge_tts(phrases: list[tuple[str, str]]) -> None:
    import edge_tts  # type: ignore

    OUT.mkdir(parents=True, exist_ok=True)
    for pid, text in phrases:
        dest = OUT / f"{pid}.mp3"
        comm = edge_tts.Communicate(text, VOICE, rate="-10%")
        await comm.save(str(dest))
        print(f"wrote {dest.relative_to(ROOT)} ({dest.stat().st_size} B)")


def generate_with_gtts(phrases: list[tuple[str, str]]) -> None:
    from gtts import gTTS  # type: ignore

    OUT.mkdir(parents=True, exist_ok=True)
    for pid, text in phrases:
        dest = OUT / f"{pid}.mp3"
        gTTS(text=text, lang="ja").save(str(dest))
        print(f"wrote {dest.relative_to(ROOT)} ({dest.stat().st_size} B)")


def main() -> int:
    phrases = load_phrases()
    if not phrases:
        print("No phrases found in", SRC, file=sys.stderr)
        return 1

    try:
        import edge_tts  # noqa: F401
        asyncio.run(generate_with_edge_tts(phrases))
        return 0
    except ImportError:
        pass

    try:
        import gtts  # noqa: F401
        generate_with_gtts(phrases)
        return 0
    except ImportError:
        print(
            "Neither edge-tts nor gTTS is installed. Install one with:\n"
            "  pip install edge-tts\n"
            "or:\n"
            "  pip install gTTS",
            file=sys.stderr,
        )
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
