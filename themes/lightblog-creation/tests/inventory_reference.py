"""Inventory supplied reference implementation files for line-by-line review.

Usage: python inventory_reference.py REFERENCE_DIRECTORY OUTPUT_JSON
The inventory tracks source identity and line counts. It does not mark a
module reviewed or a visual comparison passed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path


ROOTS = [
    "main/src", "main/public", "main/index.html", "main/tailwind.config.js",
    "build/src", "build/scripts", "build", "blog/themes/butterfly", "blog/source",
    "blog/_config.yml", "blog/_config.butterfly.yml", "previews/project-gallery/src",
    "previews/project-gallery/index.html", "acg-api", "shared",
]
SOURCE_TYPES = {
    ".cjs", ".css", ".ejs", ".go", ".html", ".js", ".json", ".jsx", ".less",
    ".mjs", ".njk", ".pug", ".py", ".scss", ".styl", ".ts", ".tsx", ".yaml", ".yml",
}
SKIP_DIRS = {".git", "node_modules", "dist", "vendor", ".cache", "coverage"}
SKIP_NAMES = {"package-lock.json", "db.json", "pnpm-lock.yaml"}


def sources(root):
    for name in ROOTS:
        base = root / name
        if base.is_file():
            yield base
        elif base.is_dir():
            for directory, children, files in os.walk(base):
                children[:] = [child for child in children if child not in SKIP_DIRS]
                for file in files:
                    path = Path(directory, file)
                    if path.suffix in SOURCE_TYPES and file not in SKIP_NAMES:
                        yield path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    root = args.reference.resolve(strict=True)
    if not (root / "main/src/App.jsx").is_file():
        parser.error("expected main/src/App.jsx in the reference checkout")
    entries = []
    for path in sorted(set(sources(root))):
        data = path.read_bytes()
        entries.append({"path": path.relative_to(root).as_posix(),
                        "lines": len(data.splitlines()), "sha256": hashlib.sha256(data).hexdigest()})
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(entries)} source files, {sum(entry['lines'] for entry in entries)} lines")


if __name__ == "__main__":
    main()
