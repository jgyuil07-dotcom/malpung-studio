"""Explicit opt-in download of pinned weights. Never run from the editor."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
FILES = json.loads((ROOT / "models.lock.json").read_text("utf8"))


def require_models(payload):
    groups = set()
    if "texts" not in payload:
        if not payload.get("box"):
            groups.add("detect")
        if not payload.get("erase"):
            groups.add("ocr")
    if not payload.get("erase") and not payload.get("ocrOnly"):
        groups.add("mt")
    for key, spec in FILES.items():
        if key.split("/")[0] in groups:
            path = MODELS / key
            if not path.is_file() or path.stat().st_size != spec["bytes"]:
                raise ValueError(f"{key} 모델이 없습니다. README의 모델 설치 안내를 확인하세요.")


def valid(path, spec):
    if not path.is_file() or path.stat().st_size != spec["bytes"]:
        return False
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == spec["sha256"]


def fetch(path, spec):
    if not spec["url"].startswith("https://huggingface.co/"):
        raise ValueError("Unexpected model host")
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        with urlopen(spec["url"], timeout=90) as response, tmp.open("wb") as out:
            if not response.url.startswith("https://"):
                raise ValueError("Expected HTTPS")
            while chunk := response.read(1024 * 1024):
                out.write(chunk)
                if out.tell() > spec["bytes"]:
                    raise ValueError("Oversized file")
        if not valid(tmp, spec):
            raise ValueError(f"SHA-256 or size mismatch for {path.name}")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Only check files on disk")
    mode.add_argument("--download", action="store_true", help="Read MODELS.md first. NLLB is non-commercial.")
    parser.add_argument("--skip-mt", action="store_true", help="Skip translation weights")
    args = parser.parse_args()
    failures = 0
    for key, spec in FILES.items():
        if args.skip_mt and key.startswith("mt/"):
            continue
        path = (MODELS / key).resolve()
        if not path.is_relative_to(MODELS.resolve()):
            raise ValueError("Invalid path")
        if valid(path, spec):
            print("OK", key)
        elif not args.download:
            print("Missing or invalid", key)
            failures += 1
        else:
            print("Downloading", key, spec["license"], flush=True)
            fetch(path, spec)
            print("Verified", key)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
