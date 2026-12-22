# Khatt Studio

Turn any name into a bilingual Arabic–English calligraphy wallpaper in seconds — free, static, no signup, runs completely in the browser.

**Live Demo:** https://ohenemanaf.github.io/khatt-studio/

## Features

- **Bilingual Name & Script Validator** — Built-in dictionary of 140+ authentic Arabic/Islamic names with meanings, plus phonetic transliteration and direct Arabic input.
- **Content Library with Search** — Quick names, the **99 Names of Allah**, curated **Quranic verses**, and everyday Arabic **phrases** with live search across Arabic, English, and meanings.
- **3-Layer Z-Depth Weaving Compositor** — Through-Letter Weave (with real glyph & Kashida bar measurement), Alternating Letters, Crisp Knockout, and Arabic Front modes.
- **Outline-Based Alternating Weave** — HarfBuzz shapes Arabic and Latin text into glyph paths for the Geometric, Flowing, and Classic font pairings. The compositor approximates contour intersections from flattened Bézier paths, groups them by connected overlap region, alternates Arabic depth right to left, adds a narrow knockout at back crossings, and places detached Arabic marks on a dedicated final layer. Other font choices and weave styles use the canvas compatibility renderer.
- **Editable Vector Lettering** — Export the woven type as a transparent, device-sized SVG. English letters, Arabic strokes, foreground crossings and Arabic marks are separate path groups. This export contains the lettering composition; wallpaper backgrounds, patterns and frames remain part of PNG/JPG/WebP exports.
- **Calligraphic Elongation (Kashida)** — Adjustable tatweel stretch (automatically locked for sacred texts).
- **Subtitles, Patterns & Frames** — Optional meaning / Surah:Ayah subtitle on the wallpaper, multi-line Arabic word wrapping for verses, Islamic geometric & starfield watermarks, and Minimal Hairline / Mihrab Arch frames.
- **Live Lockscreen Preview & Hijri Date** — Real-time clock overlay with approximate Hijri date (preview only, never exported).
- **Native-Resolution Export & Sharing** — Export as PNG, JPG, WebP, or a print-sized, single-page PDF for Phone (`1290×2796`), iPad/Tablet (`2048×2732`), Desktop 4K (`3840×2160`), or Square (`2048×2048`). Includes Copy Image, shareable URL hash links, and a local **My Designs** gallery.
- **Responsive Design** — Works smoothly across phones, tablets, laptops, and widescreen displays.

## Project Structure

```text
├── index.html          # Main markup & asset links
├── css/
│   └── styles.css      # Layout, theme & responsive breakpoints
├── js/
│   ├── data.js         # Devices, palettes, dictionary, 99 Names, verses, phrases & state
│   ├── engine.js       # Kashida engine, validator, patterns, frames, clock & weave compositor
│   ├── vector-engine.js # HarfBuzz shaping, glyph outlines & outline-based weave compositor
│   └── app.js          # Preview sizing, export/clipboard, share links, gallery & events
├── vendor/harfbuzzjs/  # Pinned HarfBuzz JavaScript and WebAssembly runtime (MIT)
├── fonts/              # Local font outlines and their SIL Open Font licenses
└── README.md
```

## Local Usage

No build step is required. Serve the folder with a static server to enable the vector engine, which fetches its local WebAssembly and font assets. Opening `index.html` directly still uses the canvas compatibility renderer when the browser blocks local asset fetches.

  The vector compositor uses actual glyph outlines for three bundled pairings. Wallpaper previews and full wallpaper exports are still drawn to canvas. SVG export provides editable typographic paths; exact curve-to-curve intersection solving and SVG versions of wallpaper backgrounds and frames remain future work.
