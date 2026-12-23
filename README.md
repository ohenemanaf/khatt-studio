# Khatt Studio v4.0

Turn any name into a bilingual Arabic–English calligraphy wallpaper or animated loop in seconds — free, static, no signup, runs completely in the browser.

**Live Demo:** https://ohenemanaf.github.io/khatt-studio/

## What's New in v4.0

- **Motion Studio & Video Loop Export** — Preview smooth live animations right on the device frame (**Qalam Ink Reveal**, **Weave Breath**, **Foil Glint**, **Editorial Rise**) with `3s / 4s / 6s` durations (`Space` to play/pause) and export looping **`.webm` videos** via native `MediaRecorder`.
- **4 Composition Layout Modes** — Switch instantly between **Weave** (interlocked), **Stacked** (vertical lockup with hairline diamond divider), **Emblem** (luxury concentric geometric medallion seal), and **Vertical** (stacked English spine woven horizontally by Arabic).
- **Calligraphic Flourishes & Eyebrow Header** — Add optional **Diamond Hairline Rules**, **Crescent & Star Crest**, **Shamsa Sunburst Halo**, or **Manuscript Side Brackets**, plus a tracked **Top Eyebrow / Date / Signature**.
- **Pure-JS Multi-Device ZIP Pack** — Export **Phone + iPad + Desktop 4K + Square** wallpapers together in one `.zip` archive built completely client-side with zero external libraries.
- **WCAG Contrast Meter, English Opacity & Arabic Aura Glow** — Real-time backdrop-to-Arabic contrast grade (`AAA / AA / Low`), adjustable English watermark opacity (`20–100%`), and soft luminous Arabic glow.
- **Keyboard Nudge & Backup/Restore** — Nudge Arabic smoothly with `← ↑ → ↓` (`Shift` for 5%), export/import your **My Designs** & favorites as JSON backup, and reset safely with one-click Undo.

## Core Features (v3.0 & Earlier)

- **4-Tab Studio Inspector & Obsidian Dark Mode** (`Text`, `Weave`, `Style`, `Export`; `1–4` tabs, `T` theme, `?` shortcuts).
- **Direct Canvas Manipulation & Interactive Per-Crossing Editor** (`X`) with magnetic center snapping and individual Over/Under crossing overrides.
- **HarfBuzz Vector Engine & Full Wallpaper SVG Export** supporting rotated Arabic tilt, 7 ink finishes (Flat, Gold Leaf, Burnished Bronze, Rose Gold, Silver Foil, Emerald Jade, Cobalt Lapis), English styles (`Solid / Outline / Shadow`), and 3D weave cast shadows.
- **18 Curated Palettes**, **Aurora Mesh**, **Velvet Vignette**, **Aged Parchment**, **Custom Photo Upload** (blur + tint scrim), **Tactile Film Grain**, **Islamic Geometric / Khatam Rosette / Moroccan Zellige / Hexagonal Girih / Starfield** patterns, and **Illuminated Manuscript** frame.
- **Arabic Tashkeel Quick-Insert Bar**, universal search across 140+ names, **99 Names of Allah**, curated **Quranic verses**, **phrases**, and **★ Saved** bookmarks.

## Project Structure

```text
├── index.html          # Main markup & 4-tab Studio Inspector
├── css/
│   └── styles.css      # Light/Dark themes, layout, dock & responsive breakpoints
├── js/
│   ├── data.js         # Devices, palettes, inks, Tashkeel, motion presets, library & state
│   ├── engine.js       # Layouts, flourishes, eyebrow, contrast, grain, patterns, frames & motion
│   ├── optimizer.js    # Deterministic seeded composition optimizer & 4 ranked archetypes
│   ├── vector-engine.js # HarfBuzz shaping, vertical weave, glow, opacity, tilt, shadows & SVG
│   ├── tide-download.js # Animated Tide download button (light/dark aware)
│   ├── exporter.js     # Pure-JS CRC-32 ZIP archive builder & WebM video loop exporter
│   └── app.js          # Direct drag, motion loop, crossings, nudge, backups & exports
├── vendor/harfbuzzjs/  # Pinned HarfBuzz JavaScript and WebAssembly runtime (MIT)
├── fonts/              # Local font outlines and their SIL Open Font licenses
└── README.md
```

## Local Usage

No build step is required. Serve the folder with a static server to enable the HarfBuzz vector engine, which fetches its local WebAssembly and font assets. Opening `index.html` directly still works using the canvas compatibility renderer.
