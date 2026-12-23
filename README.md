# Khatt Studio v5.0

Turn any name into a bilingual Arabic–English calligraphy wallpaper or animated loop in seconds — free, offline-ready, static, no signup, runs completely in the browser.

**Live Demo:** https://ohenemanaf.github.io/khatt-studio/

## What's New in v5.0

- **8 Masterpiece Studio Templates** — One-click art-directed starting points with **live mini-canvas previews** (**Emerald Seal**, **Midnight Lapis**, **Editorial Hollow**, **Illuminated Verse**, **Royal Vertical**, **Rose Gold Seal**, **Ramadan Arch**, **Matcha Minimal**), plus a **Keep my text** toggle to apply any style onto your own name.
- **5 Bundled True-Vector Arabic Fonts** — Added local SIL OFL fonts for **Reem Kufi** (geometric Kufi), **Aref Ruqaa** (flowing Ruqaa), **Gulzar** (Nastaliq), and **Scheherazade New** (refined Naskh) alongside **Amiri**, with a balanced 2×2 vector pairing grid.
- **Universal SVG Export & Motion Parity** — Export editable vector SVGs across **every layout mode** (`Weave`, `Stacked`, `Emblem`, `Vertical`) and **every weave style** (`Through-Letter`, `Alternating`, `Knockout`, `Arabic Front`), including Arabic-only verses. Added RTL `Qalam Ink` and `Breath` motion parity to the canvas fallback engine plus emblem medallion height capping.
- **Offline-Ready PWA & Social Preview Card** — Installable Web App (`manifest.json`, offline-first `sw.js` caching fonts + HarfBuzz WASM, custom `192×192` & `512×512` gold-seal icons) and a custom `1200×630` `og-image.png` social share card.

## Core Features (v4.0 & Earlier)

- **Motion Studio & Video Loop Export** — Live animated previews (`Qalam Ink`, `Breath`, `Foil Glint`, `Rise`) and native `.webm` loop video export (`MediaRecorder`).
- **4 Composition Layout Modes** — **Weave**, **Stacked**, **Emblem**, and **Vertical** spine.
- **Calligraphic Flourishes & Eyebrow Header** — Diamond Rules, Crescent & Star, Shamsa Sunburst Halo, Manuscript Side Brackets, and optional top eyebrow header.
- **Pure-JS Multi-Device ZIP Pack** — Export Phone, iPad, Desktop 4K, and Square wallpapers together in one `.zip` archive with zero external libraries.
- **WCAG Contrast Meter, English Opacity & Arabic Aura Glow** — Live contrast ratio grade (`AAA / AA / Low`), adjustable watermark opacity, and soft luminous Arabic glow.
- **4-Tab Studio Inspector & Obsidian Dark Mode** (`Text`, `Weave`, `Style`, `Export`), direct canvas drag with magnetic snapping, interactive per-crossing editor (`X`), arrow-key nudging, JSON backup/restore, Tashkeel bar, 18 palettes, Aurora/Velvet/Parchment/Photo backdrops, Zellige & Girih patterns, Film Grain, and 6 canvas/print sizes.

## Project Structure

```text
├── index.html          # Main markup, PWA tags, OG card & 4-tab Studio Inspector
├── manifest.json       # Web App Manifest for installable PWA
├── sw.js               # Offline-first Service Worker (caches app, fonts & WASM)
├── og-image.png        # 1200×630 social link preview card
├── icons/              # PWA icons (192px, 512px, SVG)
├── css/
│   └── styles.css      # Light/Dark themes, Editorial Atelier header, templates & dock
├── js/
│   ├── data.js         # Templates, devices, palettes, inks, Tashkeel, motion, library & state
│   ├── engine.js       # Layouts, flourishes, eyebrow, contrast, grain, patterns, frames & motion
│   ├── optimizer.js    # Deterministic seeded composition optimizer & 4 ranked archetypes
│   ├── vector-engine.js # HarfBuzz shaping (5 Arabic + 3 Latin TTFs), weave & universal SVG
│   ├── tide-download.js # Animated Tide download button (light/dark aware)
│   ├── exporter.js     # Pure-JS CRC-32 ZIP archive builder & WebM video loop exporter
│   └── app.js          # Templates, direct drag, motion loop, crossings, PWA & exports
├── vendor/harfbuzzjs/  # Pinned HarfBuzz JavaScript and WebAssembly runtime (MIT)
├── fonts/              # 8 bundled OFL vector font outlines & licenses
└── README.md
```

## Local Usage

No build step is required. Serve the folder over HTTP (e.g. `npx serve .`) to enable the HarfBuzz vector engine and offline Service Worker.
