"""Validate blog image references and XML well-formedness of SVG illustrations.

Run from repository root: python3 scripts/check_blog_images.py
Uses Python's standard library only.
"""
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BLOG_ASSETS = ROOT / "public" / "blog"
BLOG_POSTS = ROOT / "src" / "blog" / "posts"

errors: list[str] = []
svg_files = list(sorted(BLOG_ASSETS.glob("*.svg")))

for svg in svg_files:
    try:
        ET.parse(svg)
    except ET.ParseError as exc:
        errors.append(f"{svg.relative_to(ROOT)}: invalid SVG XML: {exc}")

references = 0
for post in sorted(BLOG_POSTS.glob("*.ts")):
    content = post.read_text(encoding="utf-8-sig")
    for image_path in re.findall(r'\bimage\s*:\s*["\'](/blog/[^"\']+)["\']', content):
        references += 1
        asset = ROOT / "public" / image_path.lstrip("/")
        if not asset.is_file():
            errors.append(f"{post.relative_to(ROOT)}: missing image {image_path}")

if errors:
    for error in errors:
        print("ERROR:", error)
    sys.exit(1)

print(f"Blog assets OK: {len(svg_files)} valid SVGs, {references} image references exist.")
