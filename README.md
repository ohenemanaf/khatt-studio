# Khatt Studio

Turn any name into a bilingual Arabic–English calligraphy wallpaper in seconds — free, static, no signup, runs completely in the browser.

**Live Demo:** https://ohenemanaf.github.io/khatt-studio/

## Features

- **Bilingual Name & Script Validator** — Built-in dictionary of 140+ authentic Arabic/Islamic names with meanings, plus phonetic transliteration and direct Arabic input.
- **Content Library with Search** — Quick names, the **99 Names of Allah**, curated **Quranic verses**, and everyday Arabic **phrases** with live search across Arabic, English, and meanings.
- **3-Layer Z-Depth Weaving Compositor** — Through-Letter Weave (with real glyph & Kashida bar measurement), Alternating Letters, Crisp Knockout, and Arabic Front modes.
- **Calligraphic Elongation (Kashida)** — Adjustable tatweel stretch (automatically locked for sacred texts).
- **Subtitles, Patterns & Frames** — Optional meaning / Surah:Ayah subtitle on the wallpaper, multi-line Arabic word wrapping for verses, Islamic geometric & starfield watermarks, and Minimal Hairline / Mihrab Arch frames.
- **Live Lockscreen Preview & Hijri Date** — Real-time clock overlay with approximate Hijri date (preview only, never exported).
- **Native-Resolution Export & Sharing** — Export as PNG, JPG, or WebP for Phone (`1290×2796`), iPad/Tablet (`2048×2732`), Desktop 4K (`3840×2160`), or Square (`2048×2048`). Includes Copy Image, shareable URL hash links, and a local **My Designs** gallery.
- **Responsive Design** — Works smoothly across phones, tablets, laptops, and widescreen displays.

## Project Structure

```text
├── index.html          # Main markup & asset links
├── css/
│   └── styles.css      # Layout, theme & responsive breakpoints
├── js/
│   ├── data.js         # Devices, palettes, dictionary, 99 Names, verses, phrases & state
│   ├── engine.js       # Kashida engine, validator, patterns, frames, clock & weave compositor
│   └── app.js          # Preview sizing, export/clipboard, share links, gallery & events
└── khatt-studio.html   # Earlier single-file version
```

## Local Usage

No build step required — open `index.html` directly in any modern browser, or serve the folder with any static server.
