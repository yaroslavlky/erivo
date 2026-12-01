#!/usr/bin/env python3
"""Build the ERIVO logo kit from the source bitmap.

Pipeline: bitmap -> alpha mask -> potrace (3x upscaled, spline trace) -> SVG.
PNGs, favicons and social avatars are rendered from those SVGs with CairoSVG.

Requirements:
    potrace (>= 1.16) in PATH, or set POTRACE=/path/to/potrace
    uv pip install pillow numpy cairosvg

Usage:
    python design/tools/build_assets.py [source.png]

The source is expected to be a white logo on a black background.
"""

from __future__ import annotations

import io
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import cairosvg
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "source" / "erivo-logo-original.png"
ASSETS = ROOT / "assets"
WORK = ROOT / ".build"

WHITE = "#FFFFFF"
BLACK = "#000000"
DARK_BG = "#0B0B0F"
LIGHT_BG = "#FFFFFF"
TRACE_SCALE = 3
ALPHA_THRESHOLD = 0.02


@dataclass(frozen=True)
class Shape:
    width: int
    height: int
    transform: str
    paths: tuple[str, ...]


def log(message: str) -> None:
    sys.stdout.write(message + "\n")


def find_potrace() -> str:
    binary = os.environ.get("POTRACE") or shutil.which("potrace")
    if not binary:
        sys.exit("potrace not found: install it or set POTRACE=/path/to/potrace")
    return binary


def fmt(value: float, digits: int = 4) -> str:
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".")
    return text or "0"


def alpha_mask(source: Path) -> np.ndarray:
    image = Image.open(source).convert("RGB")
    # The artwork is neutral white on black; max channel keeps the alpha clean.
    luminance = np.asarray(image, dtype=np.float32).max(axis=2)
    return np.clip(luminance / 255.0, 0.0, 1.0)


def row_runs(mask: np.ndarray, min_height: int = 20) -> list[tuple[int, int]]:
    profile = mask.sum(axis=1)
    runs: list[tuple[int, int]] = []
    start: int | None = None
    for y, value in enumerate(profile):
        if value and start is None:
            start = y
        elif not value and start is not None:
            if y - start >= min_height:
                runs.append((start, y - 1))
            start = None
    if start is not None and len(profile) - start >= min_height:
        runs.append((start, len(profile) - 1))
    return runs


def tight_bbox(mask: np.ndarray, y0: int, y1: int) -> tuple[int, int, int, int]:
    band = mask[y0 : y1 + 1]
    rows = np.where(band.any(axis=1))[0]
    columns = np.where(band.any(axis=0))[0]
    return (
        int(columns.min()),
        int(y0 + rows.min()),
        int(columns.max()),
        int(y0 + rows.max()),
    )


def crop(mask: np.ndarray, box: tuple[int, int, int, int]) -> Image.Image:
    x0, y0, x1, y1 = box
    return Image.fromarray((mask[y0 : y1 + 1, x0 : x1 + 1] * 255).astype(np.uint8))


def trace(image: Image.Image, name: str, potrace: str) -> Shape:
    width, height = image.size
    scaled = image.resize((width * TRACE_SCALE, height * TRACE_SCALE), Image.Resampling.LANCZOS)
    bitmap = np.asarray(scaled)
    # potrace treats black as foreground: paint the glyphs black.
    inverted = np.where(bitmap >= 128, 0, 255).astype(np.uint8)
    pgm = WORK / f"{name}.pgm"
    svg_path = WORK / f"{name}.svg"
    Image.fromarray(inverted).save(pgm)
    subprocess.run(  # noqa: S603 - trusted binary from PATH/POTRACE
        [
            potrace,
            "-s",
            "-o",
            str(svg_path),
            "--alphamax",
            "1",
            "--opttolerance",
            "0.2",
            "--turdsize",
            "2",
            str(pgm),
        ],
        check=True,
    )
    svg = svg_path.read_text(encoding="utf-8")
    group = re.search(r'<g transform="([^"]+)"[^>]*>(.*?)</g>', svg, re.S)
    if not group:
        raise RuntimeError(f"unexpected potrace output in {svg_path}")
    paths = tuple(re.findall(r'<path d="([^"]+)"', group.group(2)))
    if not paths:
        raise RuntimeError(f"no paths in {svg_path}")
    return Shape(width=width, height=height, transform=group.group(1), paths=paths)


def shape_group(shape: Shape, x: float, y: float, scale: float, fill: str | None) -> str:
    # potrace paths are in 10x coordinates of the 3x bitmap; undo both scales.
    fill_attr = f' fill="{fill}"' if fill else ""
    return (
        f'<g transform="translate({fmt(x)} {fmt(y)}) scale({fmt(scale / TRACE_SCALE, 6)})">'
        f'<g transform="{shape.transform}"{fill_attr}>'
        + "".join(f'<path d="{path}"/>' for path in shape.paths)
        + "</g></g>"
    )


def svg_document(
    width: float,
    height: float,
    groups: list[str],
    *,
    background: str | None = None,
    title: str = "ERIVO",
) -> str:
    rect = (
        f'<rect width="{fmt(width)}" height="{fmt(height)}" fill="{background}"/>'
        if background
        else ""
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{fmt(width)}" '
        f'height="{fmt(height)}" viewBox="0 0 {fmt(width)} {fmt(height)}" '
        f'role="img" aria-label="{title}">\n'
        f"<title>{title}</title>\n{rect}\n" + "\n".join(groups) + "\n</svg>\n"
    )


def stacked_svg(shape: Shape, fill: str, *, background: str | None = None) -> str:
    pad = round(min(shape.width, shape.height) * 0.12) if background else 0
    width, height = shape.width + 2 * pad, shape.height + 2 * pad
    group = shape_group(shape, pad, pad, 1, fill)
    return svg_document(width, height, [group], background=background)


def icon_svg(shape: Shape, fill: str, *, background: str | None = None) -> str:
    pad = round(min(shape.width, shape.height) * 0.12) if background else 0
    width, height = shape.width + 2 * pad, shape.height + 2 * pad
    return svg_document(
        width,
        height,
        [shape_group(shape, pad, pad, 1, fill)],
        background=background,
    )


def wordmark_svg(shape: Shape, fill: str) -> str:
    return svg_document(shape.width, shape.height, [shape_group(shape, 0, 0, 1, fill)])


def horizontal_svg(icon: Shape, wordmark: Shape, fill: str) -> str:
    icon_height = wordmark.height * 1.5
    scale = icon_height / icon.height
    icon_width = icon.width * scale
    gap = wordmark.height * 0.45
    height = icon_height
    width = icon_width + gap + wordmark.width
    groups = [
        shape_group(icon, 0, 0, scale, fill),
        shape_group(wordmark, icon_width + gap, (height - wordmark.height) / 2, 1, fill),
    ]
    return svg_document(width, height, groups)


def favicon_svg(shape: Shape, *, adaptive: bool = False, fill: str = "currentColor") -> str:
    side = round(max(shape.width, shape.height) * 1.15)
    scale = (side * 0.92) / shape.width
    x = (side - shape.width * scale) / 2
    y = (side - shape.height * scale) / 2
    group = shape_group(shape, x, y, scale, None if adaptive else fill)
    if adaptive:
        # Switches between dark and light depending on the browser theme.
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{side}" height="{side}" '
            f'viewBox="0 0 {side} {side}" role="img" aria-label="ERIVO">\n'
            "<title>ERIVO</title>\n<style>\n"
            f"  path {{ fill: {DARK_BG}; }}\n"
            "  @media (prefers-color-scheme: dark) { path { fill: #FFFFFF; } }\n"
            "</style>\n" + group + "\n</svg>\n"
        )
    return svg_document(side, side, [group], title="ERIVO")


def avatar_svg(shape: Shape, background: str, fill: str) -> str:
    side = 1024
    scale = (side * 0.72) / shape.width
    x = (side - shape.width * scale) / 2
    y = (side - shape.height * scale) / 2
    return svg_document(
        side,
        side,
        [shape_group(shape, x, y, scale, fill)],
        background=background,
    )


def write_svg(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8")
    log(f"svg   {path.relative_to(ROOT)}")


def render_png(svg: str, width: int, path: Path) -> None:
    data = cairosvg.svg2png(bytestring=svg.encode("utf-8"), output_width=width)
    image = Image.open(io.BytesIO(data)).convert("RGBA")
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)
    log(f"png   {path.relative_to(ROOT)}  {image.width}x{image.height}")


def render_ico(svg: str, path: Path) -> None:
    data = cairosvg.svg2png(bytestring=svg.encode("utf-8"), output_width=256)
    image = Image.open(io.BytesIO(data)).convert("RGBA")
    image.save(path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    log(f"ico   {path.relative_to(ROOT)}")


def main() -> None:  # noqa: C901 - linear build pipeline
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else SOURCE
    if not source.exists():
        sys.exit(f"source image not found: {source}")
    potrace = find_potrace()
    WORK.mkdir(exist_ok=True)
    for folder in ("svg", "png", "favicon", "social"):
        (ASSETS / folder).mkdir(parents=True, exist_ok=True)

    alpha = alpha_mask(source)
    mask = alpha > ALPHA_THRESHOLD
    runs = row_runs(mask)
    if len(runs) < 2:
        sys.exit("expected two blocks (icon + wordmark) in the source image")
    full_box = tight_bbox(mask, 0, alpha.shape[0] - 1)
    icon_box = tight_bbox(mask, *runs[0])
    word_box = tight_bbox(mask, *runs[-1])

    full = trace(crop(alpha, full_box), "full", potrace)
    icon = trace(crop(alpha, icon_box), "icon", potrace)
    wordmark = trace(crop(alpha, word_box), "wordmark", potrace)
    log(
        f"trace full {full.width}x{full.height}, icon {icon.width}x{icon.height}, "
        f"wordmark {wordmark.width}x{wordmark.height}"
    )

    svg_dir = ASSETS / "svg"
    variants = {"white": WHITE, "black": BLACK, "currentcolor": "currentColor"}

    for name, fill in variants.items():
        write_svg(svg_dir / f"erivo-logo-{name}.svg", stacked_svg(full, fill))
        write_svg(svg_dir / f"erivo-icon-{name}.svg", icon_svg(icon, fill))
        write_svg(svg_dir / f"erivo-wordmark-{name}.svg", wordmark_svg(wordmark, fill))
        write_svg(
            svg_dir / f"erivo-logo-horizontal-{name}.svg",
            horizontal_svg(icon, wordmark, fill),
        )

    white_on_dark = stacked_svg(full, WHITE, background=DARK_BG)
    black_on_light = stacked_svg(full, BLACK, background=LIGHT_BG)
    write_svg(svg_dir / "erivo-logo-white-on-dark.svg", white_on_dark)
    write_svg(svg_dir / "erivo-logo-black-on-light.svg", black_on_light)
    write_svg(svg_dir / "erivo-icon-white-on-dark.svg", icon_svg(icon, WHITE, background=DARK_BG))
    write_svg(svg_dir / "erivo-icon-black-on-light.svg", icon_svg(icon, BLACK, background=LIGHT_BG))

    favicon_black = favicon_svg(icon, fill=BLACK)
    favicon_white = favicon_svg(icon, fill=WHITE)
    favicon_adaptive = favicon_svg(icon, adaptive=True)
    write_svg(ASSETS / "favicon" / "favicon.svg", favicon_adaptive)

    png_dir = ASSETS / "png"
    for name, fill in (("white", WHITE), ("black", BLACK)):
        logo = stacked_svg(full, fill)
        for width in (2048, 1024, 512):
            render_png(logo, width, png_dir / f"erivo-logo-{name}-{width}.png")
        horizontal = horizontal_svg(icon, wordmark, fill)
        for width in (2048, 1024):
            render_png(horizontal, width, png_dir / f"erivo-logo-horizontal-{name}-{width}.png")
        icon_svg_text = icon_svg(icon, fill)
        for width in (1024, 512, 256, 128):
            render_png(icon_svg_text, width, png_dir / f"erivo-icon-{name}-{width}.png")
        wordmark_text = wordmark_svg(wordmark, fill)
        for width in (2048, 1024):
            render_png(wordmark_text, width, png_dir / f"erivo-wordmark-{name}-{width}.png")

    render_png(white_on_dark, 2048, png_dir / "erivo-logo-white-on-dark-2048.png")
    render_png(black_on_light, 2048, png_dir / "erivo-logo-black-on-light-2048.png")
    render_png(
        icon_svg(icon, WHITE, background=DARK_BG),
        1024,
        png_dir / "erivo-icon-white-on-dark-1024.png",
    )
    render_png(
        icon_svg(icon, BLACK, background=LIGHT_BG),
        1024,
        png_dir / "erivo-icon-black-on-light-1024.png",
    )

    favicon_dir = ASSETS / "favicon"
    for size in (16, 32, 48, 64):
        render_png(favicon_black, size, favicon_dir / f"favicon-{size}.png")
    render_ico(favicon_black, favicon_dir / "favicon.ico")
    render_ico(favicon_white, favicon_dir / "favicon-white.ico")

    dark_avatar = avatar_svg(icon, DARK_BG, WHITE)
    light_avatar = avatar_svg(icon, LIGHT_BG, BLACK)
    social_dir = ASSETS / "social"
    render_png(dark_avatar, 1024, social_dir / "erivo-avatar-dark-1024.png")
    render_png(light_avatar, 1024, social_dir / "erivo-avatar-light-1024.png")
    render_png(dark_avatar, 512, social_dir / "erivo-avatar-dark-512.png")
    render_png(light_avatar, 512, social_dir / "erivo-avatar-light-512.png")

    for size in (180, 192, 512):
        name = "apple-touch-icon.png" if size == 180 else f"icon-{size}.png"
        render_png(dark_avatar, size, favicon_dir / name)

    log("done")


if __name__ == "__main__":
    main()
