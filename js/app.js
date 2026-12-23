// Khatt Studio v3.0 — Studio UI Controller, Direct Manipulation, Vector Export & Gallery
// Depends on globals defined in js/data.js, js/engine.js, and js/optimizer.js.

(() => {
    'use strict';

    const DRAFT_KEY = 'khatt-studio-draft-v1';
    const GALLERY_KEY = 'khatt-studio-designs-v2';
    const FAVS_KEY = 'khatt-studio-favs-v1';
    const THEME_KEY = 'khatt-studio-theme-v1';

    const previewCanvas = document.getElementById('previewCanvas');
    const fullscreenCanvas = document.getElementById('fullscreenCanvas');

    let tideButton = null;
    let draftSaveTimer = null;
    let renderRaf = 0;
    let dragSnapGuides = null;
    let isCanvasDragging = false;
    let activeInspectorTab = 'text';
    let activePaletteGroup = 'all';
    let activePackTab = 'quick';
    let librarySearchQuery = '';
    let names99Page = 0;
    let variantSeed = 2026;
    let activeVariantId = null;
    let variantThumbTimer = null;
    let undoDebounceTimer = null;
    let historyLocked = false;
    const undoStack = [];
    const redoStack = [];
    let lastKnownSnap = null;
    let photoObjectUrl = null;
    let favorites = loadFavorites();
    let motionPlaying = false;
    let motionRaf = 0;
    let motionStartMs = 0;

    // 8. Responsive Sizing & Theme Controller
    function syncTopbarHeight() {
        const bar = document.querySelector('.topbar');
        if (!bar) return;
        const h = Math.ceil(bar.getBoundingClientRect().height);
        if (h > 0) document.documentElement.style.setProperty('--topbar-h', `${h}px`);
    }

    function applyTheme(theme) {
        const next = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) metaTheme.setAttribute('content', next === 'dark' ? '#0b0e14' : '#f3f4f6');
        if (tideButton && typeof tideButton.setTheme === 'function') tideButton.setTheme(next);
        try {
            localStorage.setItem(THEME_KEY, next);
        } catch (e) {
            /* ignore */
        }
    }

    function loadInitialTheme() {
        try {
            const saved = localStorage.getItem(THEME_KEY);
            if (saved === 'dark' || saved === 'light') return saved;
        } catch (e) {
            /* ignore */
        }
        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function switchInspectorTab(tabId) {
        activeInspectorTab = tabId;
        document.querySelectorAll('.inspector-tab').forEach((btn) => {
            const active = btn.dataset.tab === tabId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('.inspector-pane').forEach((pane) => {
            pane.classList.toggle('active', pane.dataset.pane === tabId);
        });
        if (tabId === 'weave') {
            scheduleVariantThumbs();
        }
    }

    function computePreviewDisplaySize() {
        const spec = DEVICES[state.device] || DEVICES.phone;
        const aspect = spec.width / spec.height;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const isDesktop = vw >= 960;

        let maxW;
        let maxH;
        if (isDesktop) {
            const viewportEl = document.getElementById('canvasViewport');
            const rect = viewportEl ? viewportEl.getBoundingClientRect() : null;
            if (rect && rect.width > 120 && rect.height > 120) {
                maxW = Math.min(680, rect.width - 36);
                maxH = Math.max(180, rect.height - 34);
            } else {
                const sidebarW = vw >= 1200 ? 440 : 400;
                maxW = Math.max(240, Math.min(620, vw - sidebarW - 88));
                maxH = Math.max(220, vh - 250);
            }
        } else {
            maxW = Math.max(200, Math.min(aspect > 1.1 ? 520 : 380, vw - 44));
            maxH = Math.max(220, Math.min(460, vh * (aspect > 1.1 ? 0.36 : 0.5)));
        }

        let dispW = maxW;
        let dispH = dispW / aspect;
        if (dispH > maxH) {
            dispH = maxH;
            dispW = dispH * aspect;
        }
        return {
            width: Math.max(140, Math.round(dispW)),
            height: Math.max(110, Math.round(dispH)),
        };
    }

    function scheduleDraftSave() {
        clearTimeout(draftSaveTimer);
        draftSaveTimer = setTimeout(() => {
            try {
                localStorage.setItem(DRAFT_KEY, JSON.stringify(currentSnapshot()));
            } catch (e) {
                /* ignore storage quota errors */
            }
        }, 350);
    }

    function restoreDraft() {
        try {
            const raw = localStorage.getItem(DRAFT_KEY);
            if (!raw) return false;
            const s = JSON.parse(raw);
            if (s && (s.v === 2 || s.v === 3 || s.v === 4)) {
                applySnapshot(s, { silentHistory: true });
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    }

    function renderLivePreviewNow() {
        renderRaf = 0;
        if (motionPlaying) return;
        try {
            const { width, height } = computePreviewDisplaySize();
            const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));

            previewCanvas.style.width = `${width}px`;
            previewCanvas.style.height = `${height}px`;
            renderWallpaperToCanvas(previewCanvas, width, height, dpr, state.showClock, false, {
                includeGuides: true,
                snapGuides: isCanvasDragging ? dragSnapGuides : null,
            });
            scheduleDraftSave();
            updateVectorStatus();
            updateContrastBadge();
            renderCrossingsUI(width, height);

            const modal = document.getElementById('fullscreenModal');
            if (modal && modal.classList.contains('open')) {
                renderFullscreenPreview();
            }
        } catch (err) {
            console.error('Preview render error:', err);
        }
    }

    function renderLivePreview() {
        if (!renderRaf) {
            renderRaf = requestAnimationFrame(renderLivePreviewNow);
        }
    }

    function renderFullscreenPreview() {
        try {
            const spec = DEVICES[state.device] || DEVICES.phone;
            const aspect = spec.width / spec.height;
            const maxW = Math.min(920, window.innerWidth - 48);
            const maxH = Math.max(280, window.innerHeight - 140);

            let dispW = maxW;
            let dispH = dispW / aspect;
            if (dispH > maxH) {
                dispH = maxH;
                dispW = dispH * aspect;
            }

            dispW = Math.max(200, Math.round(dispW));
            dispH = Math.max(200, Math.round(dispH));
            const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));

            fullscreenCanvas.style.width = `${dispW}px`;
            fullscreenCanvas.style.height = `${dispH}px`;
            renderWallpaperToCanvas(fullscreenCanvas, dispW, dispH, dpr, state.showClock);
        } catch (err) {
            console.error('Fullscreen render error:', err);
        }
    }

    // 8b. Interactive Crossing Editor (Canvas hotspots + Inspector chips)
    function getActiveCrossings() {
        const vector = window.KhattVectorEngine;
        const vecStatus = vector?.getLastRenderStatus?.();
        if (vecStatus?.mode === 'active') {
            const list = vector.getLastCrossings?.() || [];
            if (list.length) return list;
        }
        return window.__khattFallbackCrossings || [];
    }

    function toggleCrossingOverride(index) {
        commitUndoCheckpoint(true);
        if (!state.crossingOverrides || typeof state.crossingOverrides !== 'object') {
            state.crossingOverrides = {};
        }
        const key = String(index);
        if (state.crossingOverrides[key]) delete state.crossingOverrides[key];
        else state.crossingOverrides[key] = true;
        renderLivePreviewNow();
    }

    function renderCrossingsUI(logicalW, logicalH) {
        const crossings = getActiveCrossings();
        const overlay = document.getElementById('crossingOverlay');
        const chipsWrap = document.getElementById('crossingChips');

        if (overlay) {
            overlay.classList.toggle('active', Boolean(state.editCrossings));
            overlay.innerHTML = '';
            if (state.editCrossings && crossings.length && logicalW > 0 && logicalH > 0) {
                crossings.forEach((c) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'crossing-dot' + (c.isFront ? '' : ' is-back');
                    btn.style.left = `${(c.x / logicalW) * 100}%`;
                    btn.style.top = `${(c.y / logicalH) * 100}%`;
                    btn.textContent = String(c.index + 1);
                    btn.title = `Crossing #${c.index + 1}: ${c.isFront ? 'Arabic Over (click to tuck under)' : 'Arabic Under (click to bring over)'}`;
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        toggleCrossingOverride(c.index);
                    });
                    overlay.appendChild(btn);
                });
            }
        }

        if (chipsWrap) {
            chipsWrap.innerHTML = '';
            if (!crossings.length) {
                chipsWrap.innerHTML = '<span class="crossing-empty">No crossings detected for current weave/text.</span>';
            } else {
                crossings.forEach((c) => {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'crossing-chip' + (c.isFront ? '' : ' is-back');
                    chip.innerHTML = `<span class="dot-chip"></span>#${c.index + 1} ${c.isFront ? 'Over' : 'Under'}`;
                    chip.addEventListener('click', () => toggleCrossingOverride(c.index));
                    chipsWrap.appendChild(chip);
                });
            }
        }
    }

    // 8c. Undo / Redo History Engine
    function syncHistoryButtons() {
        const u = document.getElementById('undoBtn');
        const r = document.getElementById('redoBtn');
        if (u) u.disabled = undoStack.length === 0;
        if (r) r.disabled = redoStack.length === 0;
    }

    function commitUndoCheckpoint(immediate = false) {
        if (historyLocked) return;
        const capture = () => {
            const current = JSON.stringify(currentSnapshot());
            if (lastKnownSnap && lastKnownSnap !== current) {
                undoStack.push(lastKnownSnap);
                if (undoStack.length > 40) undoStack.shift();
                redoStack.length = 0;
                syncHistoryButtons();
            }
            lastKnownSnap = current;
        };
        if (immediate) {
            clearTimeout(undoDebounceTimer);
            const current = JSON.stringify(currentSnapshot());
            if (!undoStack.length || undoStack[undoStack.length - 1] !== current) {
                undoStack.push(current);
                if (undoStack.length > 40) undoStack.shift();
                redoStack.length = 0;
                syncHistoryButtons();
            }
            lastKnownSnap = current;
        } else {
            clearTimeout(undoDebounceTimer);
            undoDebounceTimer = setTimeout(capture, 260);
        }
    }

    function undo() {
        if (!undoStack.length) return;
        const current = JSON.stringify(currentSnapshot());
        redoStack.push(current);
        const prev = JSON.parse(undoStack.pop());
        historyLocked = true;
        applySnapshot(prev, { silentHistory: true });
        historyLocked = false;
        lastKnownSnap = JSON.stringify(currentSnapshot());
        syncHistoryButtons();
        showToast('Undid change');
    }

    function redo() {
        if (!redoStack.length) return;
        const current = JSON.stringify(currentSnapshot());
        undoStack.push(current);
        const next = JSON.parse(redoStack.pop());
        historyLocked = true;
        applySnapshot(next, { silentHistory: true });
        historyLocked = false;
        lastKnownSnap = JSON.stringify(currentSnapshot());
        syncHistoryButtons();
        showToast('Redid change');
    }

    // 9. Native-Resolution Download Exporter (PNG / Transparent PNG / JPG / WebP / PDF / SVG)
    function currentExportMeta() {
        const spec = DEVICES[state.device] || DEVICES.phone;
        const fmt = state.exportFormat;
        const ext = fmt === 'png-transparent' ? 'png' : fmt;
        const fmtLabel = fmt === 'png-transparent' ? 'Transparent PNG' : fmt.toUpperCase();
        const slug = (state.enText || 'khatt-wallpaper')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-') || 'khatt-wallpaper';
        if (state.exportMode === 'mockup') {
            const m = getMockupExportSize(state.device);
            return {
                filename: `${slug}-${spec.id}-mockup-${m.width}x${m.height}.${ext}`,
                meta: `${spec.label} mockup · ${m.width}×${m.height} px · ${fmtLabel}`,
            };
        }
        return {
            filename: `${slug}-${spec.id}-${spec.width}x${spec.height}.${ext}`,
            meta: `${spec.label} · ${spec.width}×${spec.height} px · ${fmtLabel}`,
        };
    }

    function formatBytes(bytes) {
        if (!bytes || bytes <= 0) return 'HD';
        if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    function createImagePdfBlob(jpegBytes, imageWidth, imageHeight) {
        const encoder = new TextEncoder();
        const chunks = [];
        const offsets = [0];
        let byteLength = 0;
        const appendBytes = (bytes) => {
            chunks.push(bytes);
            byteLength += bytes.length;
        };
        const appendText = (value) => appendBytes(encoder.encode(value));
        const beginObject = (id) => {
            offsets[id] = byteLength;
            appendText(`${id} 0 obj\n`);
        };
        const pageWidth = imageWidth * 72 / 300;
        const pageHeight = imageHeight * 72 / 300;
        const content = `q\n${pageWidth.toFixed(3)} 0 0 ${pageHeight.toFixed(3)} 0 0 cm\n/Im0 Do\nQ\n`;
        const contentBytes = encoder.encode(content);

        appendText('%PDF-1.4\n');
        beginObject(1);
        appendText('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
        beginObject(2);
        appendText('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
        beginObject(3);
        appendText(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(3)} ${pageHeight.toFixed(3)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
        beginObject(4);
        appendText(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
        appendBytes(jpegBytes);
        appendText('\nendstream\nendobj\n');
        beginObject(5);
        appendText(`<< /Length ${contentBytes.length} >>\nstream\n`);
        appendBytes(contentBytes);
        appendText('endstream\nendobj\n');

        const xrefOffset = byteLength;
        appendText('xref\n0 6\n0000000000 65535 f \n');
        for (let id = 1; id <= 5; id++) appendText(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
        appendText(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
        return new Blob(chunks, { type: 'application/pdf' });
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function exportWallpaper() {
        return new Promise((resolve) => {
            try {
                const spec = DEVICES[state.device] || DEVICES.phone;
                const fmt = state.exportFormat;
                const exportCanvas = document.createElement('canvas');
                const isTransparent = fmt === 'png-transparent';
                if (state.exportMode === 'mockup') {
                    renderMockupToCanvas(exportCanvas);
                } else {
                    renderWallpaperToCanvas(exportCanvas, spec.width, spec.height, 1, false, isTransparent);
                }

                const { filename } = currentExportMeta();
                if (fmt === 'pdf') {
                    const savePdf = async (jpegBlob) => {
                        if (!jpegBlob) throw new Error('The wallpaper could not be encoded for PDF');
                        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
                        const pdfBlob = createImagePdfBlob(jpegBytes, exportCanvas.width, exportCanvas.height);
                        downloadBlob(pdfBlob, filename);
                        showToast(`Downloaded ${filename}`);
                        resolve({ filename, sizeLabel: formatBytes(pdfBlob.size) });
                    };
                    exportCanvas.toBlob((blob) => {
                        savePdf(blob).catch((error) => {
                            console.error('PDF export error:', error);
                            showToast('PDF export failed — please try again');
                            resolve({ filename: '', sizeLabel: 'HD' });
                        });
                    }, 'image/jpeg', 0.96);
                    return;
                }
                const mime = fmt === 'jpg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png';
                const quality = fmt === 'jpg' ? 0.92 : undefined;

                if (exportCanvas.toBlob) {
                    exportCanvas.toBlob((blob) => {
                        if (!blob) {
                            triggerDataUrlDownload(exportCanvas, filename, fmt);
                            resolve({ filename, sizeLabel: 'HD' });
                            return;
                        }
                        downloadBlob(blob, filename);
                        showToast(`Downloaded ${filename}`);
                        resolve({ filename, sizeLabel: formatBytes(blob.size) });
                    }, mime, quality);
                } else {
                    triggerDataUrlDownload(exportCanvas, filename, fmt);
                    resolve({ filename, sizeLabel: 'HD' });
                }
            } catch (err) {
                console.error('Export error:', err);
                showToast('Export failed — please try again');
                resolve({ filename: '', sizeLabel: 'HD' });
            }
        });
    }

    async function exportVectorSvg() {
        const vector = window.KhattVectorEngine;
        const hasAr = Boolean((state.arBaseText || '').trim());
        const hasEn = Boolean((state.enText || '').trim());
        if (!vector || (!hasAr && !hasEn)) {
            showToast('Enter Arabic or English text before exporting SVG');
            return;
        }
        if (hasAr && !vector.supportsArabic?.(state.arFont)) {
            showToast('Choose Amiri, Reem Kufi, Aref Ruqaa, Scheherazade, or Gulzar for SVG export');
            return;
        }
        if (hasEn && !vector.supportsPair(hasAr ? state.arFont : 'Amiri', state.enFont)) {
            showToast('Choose Montserrat, Bebas Neue, or Playfair Display for English SVG export');
            return;
        }

        const button = document.getElementById('downloadSvgBtn');
        if (button) {
            button.disabled = true;
            button.textContent = 'Preparing…';
        }
        try {
            const loaded = await vector.loadPair(hasAr ? state.arFont : 'Amiri', hasEn ? state.enFont : 'Montserrat');
            if (!loaded) throw new Error('Outline fonts could not be loaded');
            const spec = DEVICES[state.device] || DEVICES.phone;
            const layoutCanvas = document.createElement('canvas');
            renderWallpaperToCanvas(layoutCanvas, spec.width, spec.height, 1, false);
            const mode = state.svgMode === 'full' ? 'full' : 'lettering';
            let markup = (state.layoutMode !== 'stacked' && hasAr && hasEn && ['through-weave', 'alternating'].includes(state.weave))
                ? vector.getLatestSvg(mode)
                : null;
            if (!markup && window.__khattLastRenderSvgOpts && typeof vector.generateSimpleSvg === 'function') {
                markup = vector.generateSimpleSvg(window.__khattLastRenderSvgOpts, mode === 'full');
            }
            if (!markup) throw new Error('This composition could not be converted to SVG');
            const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
            const slug = (state.enText || 'khatt').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'khatt';
            downloadBlob(blob, `${slug}-${spec.id}-${mode}.svg`);
            showToast(mode === 'full' ? 'Downloaded Full Wallpaper SVG' : 'Downloaded editable vector lettering');
        } catch (error) {
            console.error('SVG export error:', error);
            showToast('SVG export failed — choose a bundled vector font pairing');
        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = 'Download SVG';
            }
        }
    }

    function copyWallpaperImage() {
        try {
            const spec = DEVICES[state.device] || DEVICES.phone;
            const exportCanvas = document.createElement('canvas');
            let label;
            if (state.exportMode === 'mockup') {
                const m = renderMockupToCanvas(exportCanvas);
                label = `${m.width}×${m.height} mockup PNG`;
            } else {
                renderWallpaperToCanvas(exportCanvas, spec.width, spec.height, 1, false);
                label = `${spec.width}×${spec.height} PNG`;
            }
            if (!navigator.clipboard || !window.ClipboardItem || !exportCanvas.toBlob) {
                showToast('Clipboard image copy not supported here — use Download instead');
                return;
            }
            exportCanvas.toBlob(async (blob) => {
                if (!blob) {
                    showToast('Could not copy image — use Download instead');
                    return;
                }
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    showToast(`Copied ${label} to clipboard!`);
                } catch (err) {
                    showToast('Clipboard blocked — try HTTPS or Download PNG');
                }
            }, 'image/png');
        } catch (err) {
            console.error('Copy image error:', err);
            showToast('Could not copy image');
        }
    }

    function triggerDataUrlDownload(canvas, filename, fmt) {
        const type = fmt === 'jpg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png';
        const dataUrl = canvas.toDataURL(type, fmt === 'jpg' ? 0.92 : undefined);
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(`Downloaded ${filename}`);
    }

    function showToast(text) {
        const el = document.getElementById('toast');
        if (!el) return;
        el.textContent = text;
        el.classList.add('show');
        clearTimeout(window.__khattToastTimer);
        window.__khattToastTimer = setTimeout(() => el.classList.remove('show'), 2800);
    }

    // 10. Shareable Design Links (v2 backward compatible + v3 fields)
    function base64Encode(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = '';
        bytes.forEach((b) => { bin += String.fromCharCode(b); });
        return btoa(bin);
    }

    function base64Decode(b64) {
        const bin = atob(b64);
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    }

    function updateContrastBadge() {
        const badge = document.getElementById('contrastBadge');
        if (!badge || typeof window.getContrastRatio !== 'function') return;
        const ratio = window.getContrastRatio(state.bgColor, state.arColor);
        const { grade, level } = window.getContrastGrade(ratio);
        badge.textContent = `Contrast ${ratio.toFixed(1)}:1 · ${grade}`;
        badge.dataset.level = level;
    }

    function syncMotionUI() {
        const playBtn = document.getElementById('motionPlayBtn');
        const playLabel = document.getElementById('motionPlayLabel');
        const cardBtn = document.getElementById('motionCardPlayBtn');
        const pill = document.getElementById('motionStatusPill');
        const activePreset = (window.MOTION_PRESETS || []).find((p) => p.id === state.motionPreset);
        if (playBtn) {
            playBtn.classList.toggle('active', motionPlaying);
            playBtn.setAttribute('aria-pressed', String(motionPlaying));
        }
        if (playLabel) playLabel.textContent = motionPlaying ? 'Stop' : 'Play';
        if (cardBtn) cardBtn.textContent = motionPlaying ? '■ Stop' : '▶ Preview';
        if (pill) {
            pill.textContent = motionPlaying
                ? `Playing · ${activePreset ? activePreset.label : state.motionPreset}`
                : (activePreset ? activePreset.label : 'Static');
        }
        document.querySelectorAll('#motionPresetGrid .motion-chip').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.preset === state.motionPreset);
        });
        document.querySelectorAll('#motionDurationToggle .seg-btn').forEach((btn) => {
            btn.classList.toggle('active', Number(btn.dataset.duration) === Number(state.motionDuration));
        });
    }

    function motionLoopTick(now) {
        if (!motionPlaying) return;
        const durMs = Math.max(1500, (state.motionDuration || 4) * 1000);
        const t = ((now - motionStartMs) % durMs) / durMs;
        const preset = state.motionPreset && state.motionPreset !== 'none' ? state.motionPreset : 'shimmer-foil';
        const { width, height } = computePreviewDisplaySize();
        const dpr = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1.5));
        previewCanvas.style.width = `${width}px`;
        previewCanvas.style.height = `${height}px`;
        renderWallpaperToCanvas(previewCanvas, width, height, dpr, state.showClock, false, {
            recordCrossings: false,
            includeGuides: false,
            anim: { preset, t },
        });
        const modal = document.getElementById('fullscreenModal');
        if (modal && modal.classList.contains('open')) {
            const spec = DEVICES[state.device] || DEVICES.phone;
            const aspect = spec.width / spec.height;
            let fw = Math.min(820, window.innerWidth - 48);
            let fh = fw / aspect;
            if (fh > window.innerHeight - 140) { fh = window.innerHeight - 140; fw = fh * aspect; }
            fw = Math.max(200, Math.round(fw));
            fh = Math.max(200, Math.round(fh));
            fullscreenCanvas.style.width = `${fw}px`;
            fullscreenCanvas.style.height = `${fh}px`;
            renderWallpaperToCanvas(fullscreenCanvas, fw, fh, 1.5, state.showClock, false, {
                recordCrossings: false,
                anim: { preset, t },
            });
        }
        motionRaf = requestAnimationFrame(motionLoopTick);
    }

    function startMotionLoop() {
        if (state.motionPreset === 'none') {
            state.motionPreset = 'shimmer-foil';
        }
        motionPlaying = true;
        motionStartMs = performance.now();
        syncMotionUI();
        cancelAnimationFrame(motionRaf);
        motionRaf = requestAnimationFrame(motionLoopTick);
    }

    function stopMotionLoop() {
        motionPlaying = false;
        cancelAnimationFrame(motionRaf);
        motionRaf = 0;
        syncMotionUI();
        renderLivePreviewNow();
    }

    function toggleMotionLoop() {
        if (motionPlaying) stopMotionLoop();
        else startMotionLoop();
    }

    function buildMotionPresetChips() {
        const wrap = document.getElementById('motionPresetGrid');
        if (!wrap || !window.MOTION_PRESETS) return;
        wrap.innerHTML = '';
        window.MOTION_PRESETS.forEach((p) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'motion-chip' + (p.id === state.motionPreset ? ' active' : '');
            btn.dataset.preset = p.id;
            btn.title = p.desc;
            btn.textContent = p.label;
            btn.addEventListener('click', () => {
                state.motionPreset = p.id;
                if (p.id === 'none') stopMotionLoop();
                else startMotionLoop();
            });
            wrap.appendChild(btn);
        });
    }

    function currentSnapshot() {
        return {
            v: 4,
            en: state.enText,
            ar: state.arBaseText,
            d: state.device,
            p: state.paletteId,
            bg: state.bgColor,
            ec: state.enColor,
            ac: state.arColor,
            bs: state.bgStyle,
            gr: state.grain,
            pat: state.pattern,
            po: state.patternOpacity,
            ps: state.patternScale,
            fr: state.frame,
            flr: state.flourish,
            ey: state.eyebrowText,
            ink: state.arInkStyle,
            sub: state.showSubtitle,
            st: state.subtitleText,
            scu: state.subtitleCustom,
            w: state.weave,
            lm: state.layoutMode,
            ws: state.weaveShadow,
            k: state.kashida,
            af: state.arFont,
            ef: state.enFont,
            esl: state.enStyle,
            ecs: state.enCase,
            eo: state.enOpacity,
            ag: state.arGlow,
            sc: state.scale,
            es: state.enSizeScale,
            as: state.arSizeScale,
            o: state.offsetY,
            ox: state.arOffsetX,
            ang: state.arAngle,
            tr: state.enTracking,
            fl: state.weaveFlip,
            co: state.crossingOverrides || {},
            cs: state.clockStyle,
            mp: state.motionPreset,
            md: state.motionDuration,
            pk: state.pack,
            m: state.packMeta ? state.packMeta.meaning : null,
            label: state.packMeta ? state.packMeta.label : null,
        };
    }

    function shareUrl() {
        const origin = location.origin && location.origin !== 'null' ? location.origin : '';
        return origin + location.pathname + location.search + '#k=' + base64Encode(JSON.stringify(currentSnapshot()));
    }

    function syncSlider(id, valId, value, suffix = '%', signed = false) {
        const el = document.getElementById(id);
        const vEl = document.getElementById(valId);
        if (el) el.value = value;
        if (vEl) vEl.textContent = `${signed && value > 0 ? '+' : ''}${value}${suffix}`;
    }

    function applySnapshot(s, opts = {}) {
        state.enText = s.en !== undefined ? s.en : state.enText;
        state.arBaseText = s.ar || '';
        state.weave = s.w || 'through-weave';
        state.layoutMode = s.lm || 'interlocked';
        state.flourish = s.flr || 'none';
        state.eyebrowText = s.ey || '';
        state.weaveShadow = typeof s.ws === 'number' ? s.ws : DEFAULT_STATE.weaveShadow;
        state.kashida = typeof s.k === 'number' ? s.k : 65;
        state.arFont = s.af || 'Amiri';
        state.enFont = s.ef || 'Montserrat';
        state.enStyle = s.esl || 'solid';
        state.enCase = s.ecs || 'as-typed';
        state.enOpacity = typeof s.eo === 'number' ? s.eo : DEFAULT_STATE.enOpacity;
        state.arGlow = typeof s.ag === 'number' ? s.ag : DEFAULT_STATE.arGlow;
        state.scale = s.sc || 100;
        state.enSizeScale = typeof s.es === 'number' ? s.es : 100;
        state.arSizeScale = typeof s.as === 'number' ? s.as : 100;
        state.offsetY = typeof s.o === 'number' ? s.o : -2;
        state.arOffsetX = typeof s.ox === 'number' ? s.ox : 0;
        state.arAngle = typeof s.ang === 'number' ? s.ang : 0;
        state.enTracking = typeof s.tr === 'number' ? s.tr : 0;
        state.weaveFlip = Boolean(s.fl);
        state.crossingOverrides = s.co && typeof s.co === 'object' ? { ...s.co } : {};
        state.grain = typeof s.gr === 'number' ? s.gr : DEFAULT_STATE.grain;
        state.patternOpacity = typeof s.po === 'number' ? s.po : DEFAULT_STATE.patternOpacity;
        state.patternScale = typeof s.ps === 'number' ? s.ps : DEFAULT_STATE.patternScale;
        state.clockStyle = s.cs || 'modern';
        state.motionPreset = s.mp || 'none';
        state.motionDuration = typeof s.md === 'number' ? s.md : 4;
        state.pack = s.pk || 'custom';
        state.packKey = null;
        state.packMeta = (s.m || s.label) ? { label: s.label || 'Shared Design', meaning: s.m || '', status: 'verified' } : null;

        document.getElementById('enInput').value = state.enText;
        document.getElementById('arInput').value = state.arBaseText;
        const eyeEl = document.getElementById('eyebrowInput');
        if (eyeEl) eyeEl.value = state.eyebrowText;
        const flrEl = document.getElementById('flourishSelect');
        if (flrEl) flrEl.value = state.flourish;
        syncSlider('kashidaSlider', 'kashidaVal', state.kashida, '%');
        syncSlider('weaveShadowSlider', 'weaveShadowVal', state.weaveShadow, '%');
        syncSlider('scaleSlider', 'scaleVal', state.scale, '%');
        syncSlider('enSizeSlider', 'enSizeVal', state.enSizeScale, '%');
        syncSlider('arSizeSlider', 'arSizeVal', state.arSizeScale, '%');
        syncSlider('enOpacitySlider', 'enOpacityVal', state.enOpacity, '%');
        syncSlider('arGlowSlider', 'arGlowVal', state.arGlow, '%');
        syncSlider('offsetSlider', 'offsetVal', state.offsetY, '%', true);
        syncSlider('arOffsetXSlider', 'arOffsetXVal', state.arOffsetX, '%', true);
        syncSlider('arAngleSlider', 'arAngleVal', state.arAngle, '°');
        syncSlider('enTrackingSlider', 'enTrackingVal', state.enTracking, '%', true);
        syncSlider('grainSlider', 'grainVal', state.grain, '%');
        syncSlider('patternOpacitySlider', 'patternOpacityVal', state.patternOpacity, '%');
        syncSlider('patternScaleSlider', 'patternScaleVal', state.patternScale, '%');

        document.getElementById('arFontSelect').value = state.arFont;
        document.getElementById('enFontSelect').value = state.enFont;
        syncFontPairingButtons();

        document.querySelectorAll('#layoutModeToggle .seg-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.layout === state.layoutMode);
        });
        syncMotionUI();

        document.querySelectorAll('#weaveGrid .choice-card').forEach((btn) => {
            const selected = btn.dataset.weave === state.weave;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        document.querySelectorAll('#enStyleToggle .seg-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.enStyle === state.enStyle);
        });
        document.querySelectorAll('#enCaseToggle .seg-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.enCase === state.enCase);
        });
        document.querySelectorAll('#clockStyleToggle .seg-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.clockStyle === state.clockStyle);
        });
        document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
        setKashidaLock(state.pack === 'names99' || state.pack === 'verses');

        if (PALETTES.some((p) => p.id === s.p)) {
            applyPalette(s.p, true);
        } else {
            state.paletteId = 'custom';
            state.bgColor = s.bg || state.bgColor;
            state.enColor = s.ec || state.enColor;
            state.arColor = s.ac || state.arColor;
            document.getElementById('paletteTitle').textContent = 'Custom Palette';
            syncColorPickersUI();
            document.querySelectorAll('.palette-swatch-btn').forEach((btn) => btn.classList.remove('active'));
        }

        if (s.pat) state.pattern = s.pat;
        document.getElementById('patternSelect').value = state.pattern;
        if (s.bs) state.bgStyle = s.bs;
        document.getElementById('bgStyleSelect').value = state.bgStyle;
        togglePhotoUploadBox();
        state.frame = s.fr || 'none';
        document.getElementById('frameSelect').value = state.frame;
        state.arInkStyle = s.ink || 'flat';
        document.getElementById('arInkStyleSelect').value = state.arInkStyle;

        state.showSubtitle = Boolean(s.sub);
        state.subtitleCustom = Boolean(s.scu);
        state.subtitleText = s.st || '';
        document.getElementById('showSubtitleToggle').checked = state.showSubtitle;
        const subInput = document.getElementById('subtitleInput');
        subInput.style.display = state.showSubtitle ? 'block' : 'none';
        subInput.value = state.subtitleCustom ? state.subtitleText : getAutoSubtitle();

        applyDevice(s.d && DEVICES[s.d] ? s.d : state.device, true);
        syncPackGridActive();
        updateValidationUI();
        renderLivePreview();
        if (!opts.silentHistory) lastKnownSnap = JSON.stringify(currentSnapshot());
    }

    function restoreFromHash() {
        try {
            const m = location.hash.match(/^#k=(.+)$/);
            if (!m) return false;
            const s = JSON.parse(base64Decode(m[1]));
            if (s && (s.v === 2 || s.v === 3 || s.v === 4)) {
                applySnapshot(s, { silentHistory: true });
                showToast('Design loaded from link ✨');
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    }

    async function copyShareLink() {
        const url = shareUrl();
        try {
            await navigator.clipboard.writeText(url);
            showToast('Link copied — paste it anywhere');
        } catch (e) {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            showToast('Link copied — paste it anywhere');
        }
    }

    async function nativeShare() {
        const url = shareUrl();
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Khatt Studio wallpaper',
                    text: 'A bilingual Arabic–English calligraphy wallpaper I made in Khatt Studio ✨',
                    url,
                });
            } catch (e) {
                copyShareLink();
            }
        } else {
            copyShareLink();
        }
    }

    // 11. Local Favorites & My Designs Gallery
    function loadFavorites() {
        try {
            const raw = localStorage.getItem(FAVS_KEY);
            return new Set(raw ? JSON.parse(raw) : []);
        } catch (e) {
            return new Set();
        }
    }

    function persistFavorites() {
        try {
            localStorage.setItem(FAVS_KEY, JSON.stringify(Array.from(favorites)));
        } catch (e) {
            /* ignore */
        }
    }

    function loadGallery() {
        try {
            const raw = localStorage.getItem(GALLERY_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }

    function persistGallery(list) {
        try {
            localStorage.setItem(GALLERY_KEY, JSON.stringify(list.slice(0, 18)));
        } catch (e) {
            showToast('Storage full — delete an old design first');
        }
    }

    function refreshGallery() {
        const grid = document.getElementById('galleryGrid');
        const countBadge = document.getElementById('galleryCount');
        const list = loadGallery();
        if (countBadge) countBadge.textContent = String(list.length);
        if (!grid) return;
        grid.innerHTML = '';
        if (!list.length) {
            grid.innerHTML = '<span class="gallery-empty">Nothing saved yet — press “Save Design” to build your collection. Stored locally on this device.</span>';
            return;
        }
        list.forEach((item, idx) => {
            const wrap = document.createElement('div');
            wrap.className = 'gallery-item';
            const img = document.createElement('img');
            img.src = item.thumb;
            img.alt = item.name;
            img.title = `${item.name} — click to load`;
            img.addEventListener('click', () => {
                commitUndoCheckpoint(true);
                applySnapshot(item.state);
                showToast('Design loaded');
            });
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'gallery-del';
            del.textContent = '×';
            del.title = 'Delete';
            del.addEventListener('click', (e) => {
                e.stopPropagation();
                const l2 = loadGallery();
                l2.splice(idx, 1);
                persistGallery(l2);
                refreshGallery();
            });
            wrap.appendChild(img);
            wrap.appendChild(del);
            grid.appendChild(wrap);
        });
    }

    function saveToGallery() {
        try {
            const spec = DEVICES[state.device] || DEVICES.phone;
            const thumb = document.createElement('canvas');
            const tw = Math.max(90, Math.round(spec.width / 14));
            const th = Math.max(60, Math.round(tw * (spec.height / spec.width)));
            renderWallpaperToCanvas(thumb, tw, th, 1, false, false, { recordCrossings: false });
            const item = {
                name: (state.enText || state.arBaseText || 'design').slice(0, 24),
                thumb: thumb.toDataURL('image/png'),
                state: currentSnapshot(),
                ts: Date.now(),
            };
            const list = loadGallery();
            list.unshift(item);
            persistGallery(list);
            refreshGallery();
            showToast('Saved to My Designs');
        } catch (e) {
            showToast('Could not save design');
        }
    }

    // 12. UI Synchronization & Color Harmony Helpers
    function syncColorPickersUI() {
        document.getElementById('bgColorPicker').value = state.bgColor;
        document.getElementById('enColorPicker').value = state.enColor;
        document.getElementById('arColorPicker').value = state.arColor;
        document.getElementById('bgHexText').textContent = state.bgColor;
        document.getElementById('enHexText').textContent = state.enColor;
        document.getElementById('arHexText').textContent = state.arColor;
    }

    function togglePhotoUploadBox() {
        const box = document.getElementById('photoUploadBox');
        if (box) box.style.display = state.bgStyle === 'photo' ? 'flex' : 'none';
    }

    function hexToHsl(hex) {
        const { r, g, b } = hexToRgb(hex);
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
            else if (max === gn) h = ((bn - rn) / d + 2) / 6;
            else h = ((rn - gn) / d + 4) / 6;
        }
        return { h: h * 360, s: s * 100, l: l * 100 };
    }

    function hslToHex(h, s, l) {
        const hn = ((h % 360) + 360) % 360;
        const sn = Math.max(0, Math.min(100, s)) / 100;
        const ln = Math.max(0, Math.min(100, l)) / 100;
        const a = sn * Math.min(ln, 1 - ln);
        const f = (n) => {
            const k = (n + hn / 30) % 12;
            const color = ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
            return Math.round(255 * color).toString(16).padStart(2, '0');
        };
        return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
    }

    function harmonizePaletteFromBg() {
        commitUndoCheckpoint(true);
        const { h, s, l } = hexToHsl(state.bgColor);
        const isDark = l < 50;
        const enH = (h + 24) % 360;
        const arH = (h + 195) % 360;
        state.enColor = isDark
            ? hslToHex(enH, Math.min(50, Math.max(18, s)), Math.min(55, l + 22))
            : hslToHex(enH, Math.min(60, Math.max(20, s)), Math.max(28, l - 28));
        state.arColor = isDark
            ? hslToHex(arH, Math.min(82, Math.max(48, s + 25)), 78)
            : hslToHex(arH, Math.min(78, Math.max(42, s + 25)), 24);
        state.paletteId = 'custom';
        document.getElementById('paletteTitle').textContent = 'Harmonized Custom';
        syncColorPickersUI();
        document.querySelectorAll('.palette-swatch-btn').forEach((btn) => btn.classList.remove('active'));
        renderLivePreview();
        scheduleVariantThumbs();
        showToast('Harmonized English & Arabic contrast');
    }

    function updateDownloadLabels() {
        const spec = DEVICES[state.device] || DEVICES.phone;
        const fmt = state.exportFormat === 'png-transparent' ? 'TRANSPARENT PNG' : state.exportFormat.toUpperCase();
        if (state.exportMode === 'mockup') {
            const m = getMockupExportSize(state.device);
            document.getElementById('downloadStageLabel').textContent = `Download Mockup (${m.width}×${m.height})`;
            document.getElementById('modalDownloadBtn').textContent = 'Download Mockup';
        } else {
            document.getElementById('downloadStageLabel').textContent = `Download ${fmt} (${spec.width}×${spec.height})`;
            document.getElementById('modalDownloadBtn').textContent = `Download ${fmt}`;
        }
        if (tideButton) {
            const { filename, meta } = currentExportMeta();
            tideButton.updateMeta({ fileName: filename, fileMeta: meta });
        }
    }

    function setKashidaLock(locked) {
        const slider = document.getElementById('kashidaSlider');
        const note = document.getElementById('kashidaLockNote');
        slider.disabled = locked;
        if (note) note.style.display = locked ? 'block' : 'none';
    }

    function updateValidationUI() {
        const pill = document.getElementById('statusPill');
        const meaningEl = document.getElementById('meaningText');
        const kashidaEl = document.getElementById('kashidaPreview');
        const curated = state.autoSync && state.packMeta && ['names99', 'verses', 'phrases', 'shared'].includes(state.pack);

        if (curated) {
            pill.textContent = state.packMeta.label;
            pill.className = 'status-pill ' + (state.pack === 'verses' ? 'status-phonetic' : 'status-verified');
            meaningEl.textContent = state.packMeta.meaning;
        } else {
            const analysis = analyzeInput(state.enText);
            if (state.autoSync) {
                state.arBaseText = analysis.arabic;
                document.getElementById('arInput').value = analysis.arabic;
            }
            pill.textContent = state.autoSync ? analysis.pill : 'Custom Arabic Script';
            pill.className = 'status-pill ' + (
                !state.autoSync
                    ? 'status-phonetic'
                    : analysis.status === 'verified'
                        ? 'status-verified'
                        : analysis.status === 'warning'
                            ? 'status-warning'
                            : 'status-phonetic'
            );
            meaningEl.textContent = analysis.meaning;
        }
        kashidaEl.textContent = applyKashida(state.arBaseText, state.kashida) || '—';

        const subInput = document.getElementById('subtitleInput');
        if (subInput && !state.subtitleCustom) {
            subInput.value = getAutoSubtitle();
        }
        if (tideButton) {
            const { filename, meta } = currentExportMeta();
            tideButton.updateMeta({ fileName: filename, fileMeta: meta });
        }
    }

    function applyPalette(paletteId, skipRender = false) {
        const p = PALETTES.find((item) => item.id === paletteId);
        if (!p) return;
        state.paletteId = p.id;
        state.bgColor = p.bg;
        state.enColor = p.en;
        state.arColor = p.ar;
        state.pattern = p.pattern ? 'geometric' : 'none';

        document.getElementById('paletteTitle').textContent = p.name;
        syncColorPickersUI();
        document.getElementById('patternSelect').value = state.pattern;
        document.querySelectorAll('.palette-swatch-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.palette === p.id);
        });
        if (!skipRender) {
            renderLivePreview();
            scheduleVariantThumbs();
        }
    }

    function buildPaletteGrid() {
        const grid = document.getElementById('paletteGrid');
        if (!grid) return;
        grid.innerHTML = '';
        const list = activePaletteGroup === 'all'
            ? PALETTES
            : PALETTES.filter((p) => p.group === activePaletteGroup || (activePaletteGroup === 'editorial' && p.group === 'manuscript'));
        list.forEach((p) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'palette-swatch-btn' + (p.id === state.paletteId ? ' active' : '');
            btn.dataset.palette = p.id;
            btn.innerHTML = `
              <span class="swatch-circle" style="background:${p.bg}">
                <span style="background:${p.ar}"></span>
              </span>
              <span class="swatch-name">${p.name.split(' ')[0]}</span>
            `;
            btn.addEventListener('click', () => {
                commitUndoCheckpoint(true);
                applyPalette(p.id);
            });
            grid.appendChild(btn);
        });
    }

    function applyDevice(deviceId, skipRender = false) {
        const spec = DEVICES[deviceId];
        if (!spec) return;
        state.device = deviceId;

        document.querySelectorAll('#deviceGrid .choice-card').forEach((btn) => {
            const selected = btn.dataset.device === deviceId;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });

        document.getElementById('resBadge').textContent = `${spec.width}×${spec.height}`;
        document.getElementById('stageDeviceLabel').textContent = `${spec.label} • ${spec.width}×${spec.height} px`;
        document.getElementById('modalDeviceTitle').textContent = `Fullscreen HD Preview • ${spec.width}×${spec.height} px`;

        const bezel = document.getElementById('deviceBezel');
        const screen = document.getElementById('deviceScreen');
        const notch = document.getElementById('deviceNotch');
        bezel.dataset.device = deviceId;
        bezel.style.borderRadius = spec.bezelRadius;
        screen.style.borderRadius = spec.screenRadius;
        notch.style.display = spec.notch ? 'flex' : 'none';

        updateDownloadLabels();
        if (!skipRender) renderLivePreview();
    }

    function applyPreset(preset) {
        commitUndoCheckpoint(true);
        state.enText = preset.en;
        state.arBaseText = preset.ar;
        state.autoSync = true;
        state.pack = 'quick';
        state.packKey = 'quick:' + preset.en;
        state.packMeta = null;
        state.subtitleCustom = false;
        state.weave = preset.weave;
        state.kashida = preset.kashida;
        state.arFont = preset.arFont;
        state.enFont = preset.enFont;
        state.crossingOverrides = {};

        document.getElementById('enInput').value = preset.en;
        document.getElementById('arInput').value = preset.ar;
        syncSlider('kashidaSlider', 'kashidaVal', preset.kashida, '%');
        document.getElementById('arFontSelect').value = preset.arFont;
        document.getElementById('enFontSelect').value = preset.enFont;
        syncFontPairingButtons();
        setKashidaLock(false);

        document.querySelectorAll('#weaveGrid .choice-card').forEach((btn) => {
            const selected = btn.dataset.weave === preset.weave;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        document.querySelectorAll('.preset-pill').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.preset === preset.en);
        });

        syncPackGridActive();
        updateValidationUI();
        applyPalette(preset.palette);
        preloadCanvasFonts().then(() => {
            renderLivePreview();
            scheduleVariantThumbs();
        });
    }

    function applyPackItem(pack, item, num) {
        commitUndoCheckpoint(true);
        state.pack = pack;
        state.packKey = pack === 'names99' ? ('names99:' + num) : pack === 'verses' ? ('verses:' + item.ref) : ('phrases:' + item.en);
        state.autoSync = true;
        state.subtitleCustom = false;
        state.enText = pack === 'verses' ? '' : item.en;
        state.arBaseText = item.ar;
        state.crossingOverrides = {};
        if (pack === 'names99' || pack === 'verses') state.kashida = 0;

        state.packMeta = pack === 'verses'
            ? { label: 'Quran ' + item.ref.replace('Quran ', ''), meaning: item.en, status: 'verified' }
            : pack === 'names99'
                ? { label: `99 Names • #${num} ${item.en}`, meaning: item.meaning, status: 'verified' }
                : { label: `Phrase • ${item.en}`, meaning: item.meaning, status: 'verified' };
        state.arFont = 'Amiri';

        document.getElementById('enInput').value = state.enText;
        document.getElementById('arInput').value = state.arBaseText;
        syncSlider('kashidaSlider', 'kashidaVal', state.kashida, '%');
        document.getElementById('arFontSelect').value = state.arFont;
        syncFontPairingButtons();
        setKashidaLock(pack === 'names99' || pack === 'verses');

        document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
        syncPackGridActive();
        updateValidationUI();
        preloadCanvasFonts().then(() => {
            renderLivePreview();
            scheduleVariantThumbs();
        });
    }

    // Universal Content Library
    const NAMES99_RANGES = [
        { start: 0, end: 12 }, { start: 12, end: 24 }, { start: 24, end: 36 }, { start: 36, end: 48 },
        { start: 48, end: 60 }, { start: 60, end: 72 }, { start: 72, end: 84 }, { start: 84, end: NAMES99.length },
    ];

    function buildNames99RangePills() {
        const wrap = document.getElementById('names99Ranges');
        if (!wrap) return;
        wrap.innerHTML = '';
        NAMES99_RANGES.forEach((range, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'range-pill' + (idx === names99Page ? ' active' : '');
            btn.textContent = `${range.start + 1}–${range.end}`;
            btn.addEventListener('click', () => {
                librarySearchQuery = '';
                document.getElementById('librarySearchInput').value = '';
                names99Page = idx;
                buildPackGrid();
            });
            wrap.appendChild(btn);
        });
    }

    function getAllLibraryEntries() {
        return [
            ...QUICK_PRESETS.map((p) => ({ key: 'quick:' + p.en, ar: p.ar, en: p.en, preset: p, title: p.en, search: `${p.en} ${p.ar}` })),
            ...NAMES99.map((n, i) => ({
                key: 'names99:' + (i + 1), ar: n.ar, en: n.en, num: i + 1, item: n, pack: 'names99',
                title: n.meaning, search: `${i + 1} ${n.en} ${n.ar} ${n.meaning}`,
            })),
            ...VERSES.map((v) => ({ key: 'verses:' + v.ref, ar: v.ar, en: v.ref, item: v, pack: 'verses', title: v.en, search: `${v.ref} ${v.ar} ${v.en}` })),
            ...PHRASES.map((p) => ({ key: 'phrases:' + p.en, ar: p.ar, en: p.en, item: p, pack: 'phrases', title: p.meaning, search: `${p.en} ${p.ar} ${p.meaning}` })),
        ];
    }

    function buildPackGrid() {
        const grid = document.getElementById('packGrid');
        const nav99 = document.getElementById('names99Nav');
        const statusEl = document.getElementById('names99Status');
        const prevBtn = document.getElementById('names99Prev');
        const nextBtn = document.getElementById('names99Next');
        if (!grid) return;
        grid.innerHTML = '';

        const q = librarySearchQuery.trim().toLowerCase();
        const isNames99 = activePackTab === 'names99' && !q;
        if (nav99) nav99.style.display = isNames99 ? 'flex' : 'none';

        let items = [];
        const all = getAllLibraryEntries();
        if (q) {
            items = all.filter((e) => e.search.toLowerCase().includes(q)).slice(0, 36);
        } else if (activePackTab === 'saved') {
            items = all.filter((e) => favorites.has(e.key));
        } else if (activePackTab === 'quick') {
            items = all.filter((e) => e.preset);
        } else if (activePackTab === 'names99') {
            const range = NAMES99_RANGES[names99Page] || NAMES99_RANGES[0];
            items = all.filter((e) => e.pack === 'names99').slice(range.start, range.end);
            if (statusEl) statusEl.textContent = `${range.start + 1}–${range.end} of ${NAMES99.length}`;
            if (prevBtn) prevBtn.disabled = names99Page <= 0;
            if (nextBtn) nextBtn.disabled = names99Page >= NAMES99_RANGES.length - 1;
            document.querySelectorAll('#names99Ranges .range-pill').forEach((p, i) => p.classList.toggle('active', i === names99Page));
        } else if (activePackTab === 'verses') {
            items = all.filter((e) => e.pack === 'verses');
        } else {
            items = all.filter((e) => e.pack === 'phrases');
        }

        grid.classList.toggle('is-cols-3', (activePackTab === 'quick' || isNames99) && !q);
        grid.classList.remove('is-paged');
        void grid.offsetWidth;
        grid.classList.add('is-paged');

        if (!items.length) {
            grid.innerHTML = activePackTab === 'saved' && !q
                ? '<div class="pack-empty">Star any Name, Verse, or Phrase to save it here for quick access.</div>'
                : '<div class="pack-empty">No matching item found. Try another word, Arabic text, or number.</div>';
            return;
        }

        items.forEach((entry) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pack-item';
            btn.dataset.packKey = entry.key;
            btn.title = entry.title;
            const isSaved = favorites.has(entry.key);
            btn.innerHTML = `
                ${entry.num ? `<span class="pack-num">${entry.num}</span>` : ''}
                <span class="pack-fav${isSaved ? ' is-saved' : ''}" role="button" aria-label="${isSaved ? 'Remove bookmark' : 'Bookmark item'}" title="${isSaved ? 'Remove from Saved' : 'Save to ★ Saved'}">${isSaved ? '★' : '☆'}</span>
                <span class="pack-ar">${entry.ar}</span>
                <span class="pack-en">${entry.en}</span>`;
            btn.querySelector('.pack-fav').addEventListener('click', (e) => {
                e.stopPropagation();
                if (favorites.has(entry.key)) favorites.delete(entry.key);
                else favorites.add(entry.key);
                persistFavorites();
                buildPackGrid();
            });
            btn.addEventListener('click', () => {
                if (entry.preset) applyPreset(entry.preset);
                else applyPackItem(entry.pack, entry.item, entry.num);
            });
            grid.appendChild(btn);
        });

        syncPackGridActive();
    }

    function syncPackGridActive() {
        document.querySelectorAll('#packGrid .pack-item').forEach((b) => {
            b.classList.toggle('active', b.dataset.packKey === state.packKey);
        });
    }

    // Live Mini-Canvas Thumbnails for Smart Composition Generator
    function scheduleVariantThumbs() {
        clearTimeout(variantThumbTimer);
        variantThumbTimer = setTimeout(() => {
            if (activeInspectorTab === 'weave') renderVariants();
        }, 120);
    }

    function renderVariants() {
        const grid = document.getElementById('variantsGrid');
        if (!grid || !window.KhattOptimizer) return;
        const variants = window.KhattOptimizer.generateCompositionVariants(state, variantSeed);
        grid.innerHTML = '';
        variants.forEach((v) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'variant-card' + (activeVariantId === v.id ? ' active' : '');
            const thumb = document.createElement('canvas');
            thumb.className = 'variant-thumb';
            thumb.width = 240;
            thumb.height = 152;
            const meta = document.createElement('div');
            meta.className = 'variant-meta';
            meta.innerHTML = `
                <div class="variant-top">
                    <span class="variant-title">${v.label}</span>
                    <span class="variant-score">${v.score}</span>
                </div>
                <span class="variant-sub">${v.arFont.split(' ')[0]} · ${v.enFont.split(' ')[0]}${v.enStyle === 'outline' ? ' · Outline' : ''}</span>`;
            btn.appendChild(thumb);
            btn.appendChild(meta);
            btn.addEventListener('click', () => {
                commitUndoCheckpoint(true);
                activeVariantId = v.id;
                state.weave = v.weave;
                state.arFont = v.arFont;
                state.enFont = v.enFont;
                state.enStyle = v.enStyle || 'solid';
                state.weaveShadow = typeof v.weaveShadow === 'number' ? v.weaveShadow : state.weaveShadow;
                state.enSizeScale = v.enSizeScale;
                state.arSizeScale = v.arSizeScale;
                state.offsetY = v.offsetY;
                state.arOffsetX = v.arOffsetX;
                state.arAngle = v.arAngle;
                state.enTracking = v.enTracking;
                state.kashida = v.kashida;
                state.weaveFlip = v.weaveFlip;
                state.crossingOverrides = {};
                applySnapshot(currentSnapshot());
                renderVariants();
                preloadCanvasFonts().then(renderLivePreview);
            });
            grid.appendChild(btn);

            if (typeof window.renderStateSnapshot === 'function') {
                window.renderStateSnapshot(thumb, 120, 76, 2, {
                    weave: v.weave,
                    arFont: v.arFont,
                    enFont: v.enFont,
                    enStyle: v.enStyle || 'solid',
                    weaveShadow: typeof v.weaveShadow === 'number' ? v.weaveShadow : 30,
                    enSizeScale: v.enSizeScale,
                    arSizeScale: v.arSizeScale,
                    offsetY: v.offsetY,
                    arOffsetX: v.arOffsetX,
                    arAngle: v.arAngle,
                    enTracking: v.enTracking,
                    kashida: v.kashida,
                    weaveFlip: v.weaveFlip,
                    crossingOverrides: {},
                    device: 'square',
                    showSubtitle: false,
                });
            }
        });
    }

    function applyStudioTemplate(tpl) {
        if (!tpl) return;
        commitUndoCheckpoint(true);
        const keepText = Boolean(document.getElementById('templateKeepTextToggle')?.checked);
        const pal = PALETTES.find((p) => p.id === tpl.paletteId);
        const nextSnap = {
            ...currentSnapshot(),
            v: 4,
            en: keepText ? state.enText : tpl.en,
            ar: keepText ? state.arBaseText : tpl.ar,
            d: tpl.device || state.device,
            lm: tpl.layoutMode || 'interlocked',
            w: tpl.weave || 'through-weave',
            p: tpl.paletteId || state.paletteId,
            bg: pal ? pal.bg : state.bgColor,
            ec: pal ? pal.en : state.enColor,
            ac: pal ? pal.ar : state.arColor,
            bs: tpl.bgStyle || 'solid',
            pat: tpl.pattern || 'none',
            po: typeof tpl.patternOpacity === 'number' ? tpl.patternOpacity : 45,
            fr: tpl.frame || 'none',
            flr: tpl.flourish || 'none',
            ink: tpl.arInkStyle || 'flat',
            af: tpl.arFont || 'Amiri',
            ef: tpl.enFont || 'Montserrat',
            esl: tpl.enStyle || 'solid',
            eo: typeof tpl.enOpacity === 'number' ? tpl.enOpacity : 100,
            ag: typeof tpl.arGlow === 'number' ? tpl.arGlow : 0,
            ws: typeof tpl.weaveShadow === 'number' ? tpl.weaveShadow : 35,
            gr: typeof tpl.grain === 'number' ? tpl.grain : 12,
            k: keepText ? state.kashida : (typeof tpl.kashida === 'number' ? tpl.kashida : 45),
            ang: typeof tpl.arAngle === 'number' ? tpl.arAngle : 0,
            ox: 0,
            o: -2,
            co: {},
            ey: keepText ? state.eyebrowText : (tpl.eyebrowText || ''),
            sub: keepText ? state.showSubtitle : Boolean(tpl.showSubtitle),
            scu: keepText ? state.subtitleCustom : Boolean(tpl.subtitleText),
            st: keepText ? state.subtitleText : (tpl.subtitleText || ''),
            mp: tpl.motionPreset || 'none',
            pk: 'custom',
        };
        applySnapshot(nextSnap);
        document.querySelectorAll('#templatesGrid .template-card').forEach((c) => {
            c.classList.toggle('active', c.dataset.tpl === tpl.id);
        });
        if (tpl.motionPreset && tpl.motionPreset !== 'none') startMotionLoop();
        else if (motionPlaying) stopMotionLoop();
        preloadCanvasFonts().then(renderLivePreview);
        showToast(`Applied "${tpl.name}" template`);
    }

    function buildTemplatesGrid() {
        const grid = document.getElementById('templatesGrid');
        if (!grid || !window.STUDIO_TEMPLATES) return;
        grid.innerHTML = '';
        window.STUDIO_TEMPLATES.forEach((tpl) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'template-card';
            btn.dataset.tpl = tpl.id;
            const thumb = document.createElement('canvas');
            thumb.className = 'template-thumb';
            thumb.width = 240;
            thumb.height = 164;
            const meta = document.createElement('div');
            meta.className = 'template-meta';
            meta.innerHTML = `<span class="template-name">${tpl.name}</span><span class="template-tag">${tpl.tag}</span>`;
            btn.appendChild(thumb);
            btn.appendChild(meta);
            btn.addEventListener('click', () => applyStudioTemplate(tpl));
            grid.appendChild(btn);

            const pal = PALETTES.find((p) => p.id === tpl.paletteId) || PALETTES[0];
            if (typeof window.renderStateSnapshot === 'function') {
                window.renderStateSnapshot(thumb, 120, 82, 2, {
                    enText: tpl.en,
                    arBaseText: tpl.ar,
                    layoutMode: tpl.layoutMode,
                    weave: tpl.weave,
                    bgColor: pal.bg,
                    enColor: pal.en,
                    arColor: pal.ar,
                    bgStyle: tpl.bgStyle,
                    pattern: tpl.pattern,
                    patternOpacity: tpl.patternOpacity,
                    frame: tpl.frame,
                    flourish: tpl.flourish,
                    arInkStyle: tpl.arInkStyle,
                    arFont: tpl.arFont,
                    enFont: tpl.enFont,
                    enStyle: tpl.enStyle,
                    enOpacity: tpl.enOpacity,
                    arGlow: tpl.arGlow,
                    weaveShadow: tpl.weaveShadow,
                    grain: tpl.grain,
                    kashida: tpl.kashida,
                    arAngle: tpl.arAngle,
                    arOffsetX: 0,
                    offsetY: -2,
                    eyebrowText: '',
                    showSubtitle: false,
                    device: 'square',
                    crossingOverrides: {},
                });
            }
        });
    }

    function inspireMe() {
        commitUndoCheckpoint(true);
        const r = Math.random();
        if (r < 0.35) applyPreset(QUICK_PRESETS[Math.floor(Math.random() * QUICK_PRESETS.length)]);
        else if (r < 0.6) {
            const idx = Math.floor(Math.random() * NAMES99.length);
            applyPackItem('names99', NAMES99[idx], idx + 1);
        } else if (r < 0.8) applyPackItem('verses', VERSES[Math.floor(Math.random() * VERSES.length)]);
        else applyPackItem('phrases', PHRASES[Math.floor(Math.random() * PHRASES.length)]);

        applyPalette(PALETTES[Math.floor(Math.random() * PALETTES.length)].id, true);
        if (Math.random() < 0.65) {
            const styles = ['solid', 'radial', 'linear', 'aurora', 'velvet'];
            state.bgStyle = styles[Math.floor(Math.random() * styles.length)];
            document.getElementById('bgStyleSelect').value = state.bgStyle;
            togglePhotoUploadBox();
        }
        renderLivePreview();
        scheduleVariantThumbs();
    }

    function ensureFontLoaded(weight, family) {
        if (!document.fonts || !document.fonts.load) return Promise.resolve();
        return document.fonts.load(`${weight} 32px "${family}"`).catch(() => null);
    }

    function preloadCanvasFonts() {
        const enWeight = getFontSpec(state.enFont, 'en').weight;
        const arWeight = getFontSpec(state.arFont, 'ar').weight;
        return Promise.all([
            ensureFontLoaded(enWeight, state.enFont),
            ensureFontLoaded(arWeight, state.arFont),
            window.KhattVectorEngine ? window.KhattVectorEngine.loadPair(state.arFont, state.enFont) : Promise.resolve(false),
        ]).then(() => {
            updateVectorStatus();
            return true;
        });
    }

    function updateVectorStatus() {
        const status = document.getElementById('vectorStatus');
        const vector = window.KhattVectorEngine;
        updateWeaveGuidance();
        if (!status) return;
        if (window.__khattVectorLoadFailed) {
            status.dataset.state = 'fallback';
            status.lastElementChild.textContent = 'Vector engine unavailable · canvas fallback is active';
            return;
        }
        if (!vector) {
            status.dataset.state = 'loading';
            status.lastElementChild.textContent = 'Preparing vector lettering…';
            return;
        }
        if (vector.hasFont(state.arFont) && vector.hasFont(state.enFont)) {
            const weaveReady = ['through-weave', 'alternating'].includes(state.weave);
            if (!weaveReady) {
                status.dataset.state = 'ready';
                status.lastElementChild.textContent = 'Vector fonts ready · choose a weave style to activate';
                return;
            }
            if (!(state.enText || '').trim() || !(state.arBaseText || '').trim()) {
                status.dataset.state = 'ready';
                status.lastElementChild.textContent = 'Enter both names to preview the outline weave';
                return;
            }
            const renderStatus = vector.getLastRenderStatus?.();
            if (renderStatus?.mode === 'active') {
                status.dataset.state = 'ready';
                status.lastElementChild.textContent = 'Outline weave active (supports tilt, foil & shadows)';
            } else if (renderStatus?.mode === 'fallback') {
                status.dataset.state = 'fallback';
                status.lastElementChild.textContent = 'Canvas fallback active for this text and font pair';
            } else {
                status.dataset.state = 'loading';
                status.lastElementChild.textContent = 'Preparing vector preview…';
            }
            return;
        }
        if (!vector.supportsPair(state.arFont, state.enFont)) {
            status.dataset.state = 'fallback';
            status.lastElementChild.textContent = 'Canvas fallback · use Amiri, Reem Kufi, Aref Ruqaa, Gulzar, or Scheherazade for SVG';
            return;
        }
        const failed = vector.hasFailedFont(state.arFont) || vector.hasFailedFont(state.enFont);
        status.dataset.state = failed ? 'fallback' : 'loading';
        status.lastElementChild.textContent = failed
            ? 'Outline fonts could not load · canvas fallback is active'
            : 'Loading vector outline fonts…';
    }

    function updateWeaveGuidance() {
        const title = document.getElementById('weaveGuidanceTitle');
        const text = document.getElementById('weaveGuidanceText');
        const icon = document.querySelector('.weave-guidance-icon');
        if (!title || !text) return;
        const guidance = {
            'through-weave': { title: 'Alternating crossings', text: 'Arabic strokes move over and under letters. Click Crossings to toggle any intersection.', icon: '↕' },
            alternating: { title: 'Front-first sequence', text: 'The first crossing passes in front, the next slips behind, then repeats.', icon: '⇅' },
            knockout: { title: 'Clear separation', text: 'A slim background edge keeps Arabic and English strokes crisp and distinct.', icon: '◌' },
            'arabic-front': { title: 'Calligraphy on top', text: 'Arabic strokes stay in front of English lettering. Dots remain above both.', icon: '↥' },
        }[state.weave] || { title: 'Alternating crossings', text: 'Arabic strokes weave across English letters.', icon: '↕' };
        title.textContent = guidance.title;
        text.textContent = guidance.text;
        if (icon) icon.textContent = guidance.icon;
    }

    function syncFontPairingButtons() {
        document.querySelectorAll('#fontPairingGrid .font-pair-button').forEach((btn) => {
            const selected = btn.dataset.arFont === state.arFont && btn.dataset.enFont === state.enFont;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
    }

    function buildTashkeelBar() {
        const bar = document.getElementById('tashkeelBar');
        if (!bar || typeof TASHKEEL_MARKS === 'undefined') return;
        bar.innerHTML = '';
        TASHKEEL_MARKS.forEach((mark) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tashkeel-btn';
            btn.title = `Insert ${mark.name}`;
            btn.textContent = `ـ${mark.char}`;
            btn.addEventListener('click', () => {
                const input = document.getElementById('arInput');
                if (!input) return;
                commitUndoCheckpoint(true);
                const start = input.selectionStart ?? input.value.length;
                const end = input.selectionEnd ?? input.value.length;
                input.value = input.value.slice(0, start) + mark.char + input.value.slice(end);
                state.arBaseText = input.value.replace(/ـ+/g, '');
                state.autoSync = false;
                input.focus();
                input.setSelectionRange(start + mark.char.length, start + mark.char.length);
                updateValidationUI();
                renderLivePreview();
            });
            bar.appendChild(btn);
        });
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'tashkeel-btn is-clear';
        clearBtn.textContent = 'Clear Marks';
        clearBtn.title = 'Remove all Tashkeel diacritics from Arabic text';
        clearBtn.addEventListener('click', () => {
            const input = document.getElementById('arInput');
            if (!input) return;
            commitUndoCheckpoint(true);
            input.value = input.value.replace(/[\u064B-\u065F\u0670]/g, '');
            state.arBaseText = input.value.replace(/ـ+/g, '');
            state.autoSync = false;
            updateValidationUI();
            renderLivePreview();
        });
        bar.appendChild(clearBtn);
    }

    // 13. Direct Canvas Drag & Magnetic Center Snapping
    function wireCanvasDrag() {
        let startX = 0;
        let startY = 0;
        let baseOx = 0;
        let baseOy = 0;
        let moved = false;

        previewCanvas.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || state.editCrossings) return;
            isCanvasDragging = true;
            moved = false;
            startX = e.clientX;
            startY = e.clientY;
            baseOx = state.arOffsetX || 0;
            baseOy = state.offsetY || 0;
            dragSnapGuides = { snapX: false, snapY: false };
            previewCanvas.setPointerCapture(e.pointerId);
        });

        previewCanvas.addEventListener('pointermove', (e) => {
            if (!isCanvasDragging) return;
            const rect = previewCanvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const dxPct = ((e.clientX - startX) / rect.width) * 100;
            const dyPct = ((e.clientY - startY) / rect.height) * 100;
            if (!moved && Math.hypot(dxPct, dyPct) > 0.4) {
                commitUndoCheckpoint(true);
                moved = true;
            }
            let nextX = Math.max(-20, Math.min(20, Math.round(baseOx + dxPct)));
            let nextY = Math.max(-25, Math.min(25, Math.round(baseOy + dyPct)));
            const snapX = Math.abs(nextX) <= 1;
            const snapY = Math.abs(nextY) <= 1;
            if (snapX) nextX = 0;
            if (snapY) nextY = 0;
            state.arOffsetX = nextX;
            state.offsetY = nextY;
            dragSnapGuides = { snapX, snapY };
            syncSlider('arOffsetXSlider', 'arOffsetXVal', state.arOffsetX, '%', true);
            syncSlider('offsetSlider', 'offsetVal', state.offsetY, '%', true);
            renderLivePreview();
        });

        const endDrag = () => {
            if (!isCanvasDragging) return;
            isCanvasDragging = false;
            dragSnapGuides = null;
            renderLivePreview();
        };
        previewCanvas.addEventListener('pointerup', endDrag);
        previewCanvas.addEventListener('pointercancel', endDrag);
        previewCanvas.addEventListener('dblclick', () => {
            commitUndoCheckpoint(true);
            state.arOffsetX = 0;
            state.offsetY = -2;
            syncSlider('arOffsetXSlider', 'arOffsetXVal', 0, '%', true);
            syncSlider('offsetSlider', 'offsetVal', -2, '%', true);
            renderLivePreview();
            showToast('Centered Arabic calligraphy');
        });
    }

    function loadBgPhotoFile(file) {
        if (!file || !file.type.startsWith('image/')) {
            showToast('Please select a valid image file');
            return;
        }
        if (photoObjectUrl) URL.revokeObjectURL(photoObjectUrl);
        photoObjectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            window.__khattBgPhoto = img;
            state.bgStyle = 'photo';
            document.getElementById('bgStyleSelect').value = 'photo';
            document.getElementById('photoStatus').textContent = file.name;
            document.getElementById('removePhotoBtn').style.display = 'inline-flex';
            togglePhotoUploadBox();
            renderLivePreview();
            showToast('Background photo loaded');
        };
        img.onerror = () => showToast('Could not load that image');
        img.src = photoObjectUrl;
    }

    // 14. Bootstrap & Event Wiring
    function init() {
        try {
            // Theme init
            applyTheme(loadInitialTheme());
            document.getElementById('themeToggleBtn').addEventListener('click', () => {
                const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
                applyTheme(cur === 'dark' ? 'light' : 'dark');
            });

            // 4-tab Inspector
            document.querySelectorAll('.inspector-tab').forEach((tab) => {
                tab.addEventListener('click', () => switchInspectorTab(tab.dataset.tab));
            });

            // Top Preset Pills
            const presetStrip = document.getElementById('presetStrip');
            QUICK_PRESETS.forEach((preset, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'preset-pill' + (idx === 0 ? ' active' : '');
                btn.dataset.preset = preset.en;
                btn.innerHTML = `<span>${preset.en}</span><span class="ar-mini">${preset.ar}</span>`;
                btn.addEventListener('click', () => applyPreset(preset));
                presetStrip.appendChild(btn);
            });

            buildTashkeelBar();
            buildPaletteGrid();
            buildNames99RangePills();
            buildPackGrid();

            // Palette category filters
            document.querySelectorAll('#paletteFilters .range-pill').forEach((btn) => {
                btn.addEventListener('click', () => {
                    activePaletteGroup = btn.dataset.group;
                    document.querySelectorAll('#paletteFilters .range-pill').forEach((b) => b.classList.toggle('active', b === btn));
                    buildPaletteGrid();
                });
            });

            // Color swap & harmonizer
            document.getElementById('swapColorsBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                const tmp = state.enColor;
                state.enColor = state.arColor;
                state.arColor = tmp;
                state.paletteId = 'custom';
                document.getElementById('paletteTitle').textContent = 'Swapped Palette';
                syncColorPickersUI();
                document.querySelectorAll('.palette-swatch-btn').forEach((btn) => btn.classList.remove('active'));
                renderLivePreview();
                scheduleVariantThumbs();
            });
            document.getElementById('harmonizeColorsBtn').addEventListener('click', harmonizePaletteFromBg);

            // Content Library tabs & universal search
            document.querySelectorAll('.pack-tab').forEach((tab) => {
                tab.addEventListener('click', () => {
                    activePackTab = tab.dataset.pack;
                    document.querySelectorAll('.pack-tab').forEach((t) => t.classList.toggle('active', t === tab));
                    document.getElementById('packLabel').textContent = {
                        quick: 'Quick Names', names99: '99 Names of Allah', verses: 'Quranic Verses', phrases: 'Phrases', saved: 'Saved Favorites',
                    }[activePackTab];
                    buildPackGrid();
                });
            });
            document.getElementById('librarySearchInput').addEventListener('input', (e) => {
                librarySearchQuery = e.target.value || '';
                buildPackGrid();
            });
            document.getElementById('names99Prev').addEventListener('click', () => {
                if (names99Page > 0) { names99Page -= 1; buildPackGrid(); }
            });
            document.getElementById('names99Next').addEventListener('click', () => {
                if (names99Page < NAMES99_RANGES.length - 1) { names99Page += 1; buildPackGrid(); }
            });

            // Inputs & Subtitles
            document.getElementById('enInput').addEventListener('input', (e) => {
                commitUndoCheckpoint();
                state.enText = e.target.value;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                state.crossingOverrides = {};
                setKashidaLock(false);
                document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
                scheduleVariantThumbs();
            });
            document.getElementById('arInput').addEventListener('input', (e) => {
                commitUndoCheckpoint();
                state.arBaseText = e.target.value.replace(/ـ+/g, '');
                state.autoSync = false;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                state.crossingOverrides = {};
                setKashidaLock(false);
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
                scheduleVariantThumbs();
            });
            document.getElementById('autoTranslateBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                state.autoSync = true;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                setKashidaLock(false);
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
            });
            document.getElementById('showSubtitleToggle').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.showSubtitle = e.target.checked;
                const subInput = document.getElementById('subtitleInput');
                subInput.style.display = state.showSubtitle ? 'block' : 'none';
                if (state.showSubtitle && !state.subtitleCustom) subInput.value = getAutoSubtitle();
                renderLivePreview();
            });
            document.getElementById('subtitleInput').addEventListener('input', (e) => {
                commitUndoCheckpoint();
                state.subtitleText = e.target.value;
                state.subtitleCustom = state.subtitleText.trim().length > 0;
                renderLivePreview();
            });
            document.getElementById('eyebrowInput').addEventListener('input', (e) => {
                commitUndoCheckpoint();
                state.eyebrowText = e.target.value;
                renderLivePreview();
            });

            // Stage Bar Controls (Undo/Redo, Crossings, Guides, Zoom, Clock)
            document.getElementById('undoBtn').addEventListener('click', undo);
            document.getElementById('redoBtn').addEventListener('click', redo);

            const editCrossingsBtn = document.getElementById('editCrossingsBtn');
            const toggleEditCrossings = () => {
                state.editCrossings = !state.editCrossings;
                editCrossingsBtn.classList.toggle('active', state.editCrossings);
                editCrossingsBtn.setAttribute('aria-pressed', String(state.editCrossings));
                renderLivePreview();
                showToast(state.editCrossings ? 'Click any numbered crossing dot on canvas to flip it' : 'Crossing editor off');
            };
            editCrossingsBtn.addEventListener('click', toggleEditCrossings);

            const safeGuidesBtn = document.getElementById('safeGuidesBtn');
            const toggleSafeGuides = () => {
                state.showSafeZones = !state.showSafeZones;
                safeGuidesBtn.classList.toggle('active', state.showSafeZones);
                safeGuidesBtn.setAttribute('aria-pressed', String(state.showSafeZones));
                renderLivePreview();
            };
            safeGuidesBtn.addEventListener('click', toggleSafeGuides);

            const stageZoomBtn = document.getElementById('stageZoomBtn');
            const canvasViewport = document.getElementById('canvasViewport');
            stageZoomBtn.addEventListener('click', () => {
                const zoomed = canvasViewport.classList.toggle('is-zoomed');
                stageZoomBtn.classList.toggle('active', zoomed);
                stageZoomBtn.setAttribute('aria-pressed', String(zoomed));
                stageZoomBtn.firstElementChild.textContent = zoomed ? '132%' : 'Fit';
            });

            document.getElementById('clockPreviewToggle').addEventListener('change', (e) => {
                state.showClock = e.target.checked;
                renderLivePreview();
            });

            // Motion Studio playback & duration
            buildMotionPresetChips();
            syncMotionUI();
            document.getElementById('motionPlayBtn').addEventListener('click', toggleMotionLoop);
            document.getElementById('motionCardPlayBtn').addEventListener('click', toggleMotionLoop);
            document.querySelectorAll('#motionDurationToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.motionDuration = Number(btn.dataset.duration) || 4;
                    syncMotionUI();
                });
            });

            // Layout Mode switcher (Weave / Stacked / Emblem / Vertical)
            document.querySelectorAll('#layoutModeToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    commitUndoCheckpoint(true);
                    state.layoutMode = btn.dataset.layout || 'interlocked';
                    document.querySelectorAll('#layoutModeToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                    renderLivePreview();
                    scheduleVariantThumbs();
                });
            });

            // Weave Mode & Crossings Controls
            document.querySelectorAll('#weaveGrid .choice-card').forEach((btn) => {
                btn.addEventListener('click', () => {
                    commitUndoCheckpoint(true);
                    state.weave = btn.dataset.weave;
                    document.querySelectorAll('#weaveGrid .choice-card').forEach((b) => {
                        const selected = b === btn;
                        b.classList.toggle('active', selected);
                        b.setAttribute('aria-pressed', String(selected));
                    });
                    updateVectorStatus();
                    renderLivePreview();
                });
            });
            document.getElementById('flipWeaveBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                state.weaveFlip = !state.weaveFlip;
                renderLivePreview();
                showToast(state.weaveFlip ? 'Weave flipped (under-first)' : 'Weave standard (over-first)');
            });
            document.getElementById('resetCrossingsBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                state.crossingOverrides = {};
                renderLivePreview();
                showToast('Reset individual crossing overrides');
            });

            // Bind range sliders cleanly
            const bindSlider = (id, valId, prop, suffix = '%', signed = false, after = null) => {
                const el = document.getElementById(id);
                const vEl = document.getElementById(valId);
                if (!el) return;
                el.addEventListener('input', (e) => {
                    commitUndoCheckpoint();
                    const v = Number(e.target.value);
                    state[prop] = v;
                    if (vEl) vEl.textContent = `${signed && v > 0 ? '+' : ''}${v}${suffix}`;
                    if (after) after(v);
                    renderLivePreview();
                });
            };
            bindSlider('weaveShadowSlider', 'weaveShadowVal', 'weaveShadow', '%');
            bindSlider('kashidaSlider', 'kashidaVal', 'kashida', '%', false, () => {
                document.getElementById('kashidaPreview').textContent = applyKashida(state.arBaseText, state.kashida) || '—';
            });
            bindSlider('scaleSlider', 'scaleVal', 'scale', '%');
            bindSlider('enSizeSlider', 'enSizeVal', 'enSizeScale', '%');
            bindSlider('arSizeSlider', 'arSizeVal', 'arSizeScale', '%');
            bindSlider('offsetSlider', 'offsetVal', 'offsetY', '%', true);
            bindSlider('arOffsetXSlider', 'arOffsetXVal', 'arOffsetX', '%', true);
            bindSlider('arAngleSlider', 'arAngleVal', 'arAngle', '°');
            bindSlider('enTrackingSlider', 'enTrackingVal', 'enTracking', '%', true);
            bindSlider('enOpacitySlider', 'enOpacityVal', 'enOpacity', '%');
            bindSlider('arGlowSlider', 'arGlowVal', 'arGlow', '%');
            bindSlider('grainSlider', 'grainVal', 'grain', '%');
            bindSlider('patternOpacitySlider', 'patternOpacityVal', 'patternOpacity', '%');
            bindSlider('patternScaleSlider', 'patternScaleVal', 'patternScale', '%');
            bindSlider('photoBlurSlider', 'photoBlurVal', 'photoBlur', 'px');
            bindSlider('photoDimSlider', 'photoDimVal', 'photoDim', '%');

            // English Style, English Case, Clock Style, SVG Mode
            document.querySelectorAll('#enStyleToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    commitUndoCheckpoint(true);
                    state.enStyle = btn.dataset.enStyle;
                    document.querySelectorAll('#enStyleToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                    renderLivePreview();
                });
            });
            document.querySelectorAll('#enCaseToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    commitUndoCheckpoint(true);
                    state.enCase = btn.dataset.enCase;
                    document.querySelectorAll('#enCaseToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                    renderLivePreview();
                });
            });
            document.querySelectorAll('#clockStyleToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.clockStyle = btn.dataset.clockStyle;
                    document.querySelectorAll('#clockStyleToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                    renderLivePreview();
                });
            });
            document.querySelectorAll('#svgModeToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.svgMode = btn.dataset.svgMode === 'full' ? 'full' : 'lettering';
                    document.querySelectorAll('#svgModeToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                });
            });

            // Smart Composition Generator
            document.getElementById('generateVariantsBtn').addEventListener('click', () => {
                variantSeed = (variantSeed * 1664525 + 1013904223) >>> 0;
                activeVariantId = null;
                renderVariants();
                showToast('Generated 4 new ranked compositions');
            });

            document.getElementById('resetTypeBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                state.arFont = DEFAULT_STATE.arFont;
                state.enFont = DEFAULT_STATE.enFont;
                state.enStyle = DEFAULT_STATE.enStyle;
                state.enCase = DEFAULT_STATE.enCase;
                state.scale = DEFAULT_STATE.scale;
                state.enSizeScale = DEFAULT_STATE.enSizeScale;
                state.arSizeScale = DEFAULT_STATE.arSizeScale;
                state.offsetY = DEFAULT_STATE.offsetY;
                state.arOffsetX = DEFAULT_STATE.arOffsetX;
                state.arAngle = DEFAULT_STATE.arAngle;
                state.enTracking = DEFAULT_STATE.enTracking;
                state.weaveFlip = DEFAULT_STATE.weaveFlip;
                state.crossingOverrides = {};
                applySnapshot(currentSnapshot());
            });

            document.querySelectorAll('#fontPairingGrid .font-pair-button').forEach((btn) => {
                btn.addEventListener('click', () => {
                    commitUndoCheckpoint(true);
                    state.arFont = btn.dataset.arFont;
                    state.enFont = btn.dataset.enFont;
                    document.getElementById('arFontSelect').value = state.arFont;
                    document.getElementById('enFontSelect').value = state.enFont;
                    syncFontPairingButtons();
                    preloadCanvasFonts().then(renderLivePreview);
                });
            });
            document.getElementById('arFontSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.arFont = e.target.value;
                syncFontPairingButtons();
                preloadCanvasFonts().then(renderLivePreview);
            });
            document.getElementById('enFontSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.enFont = e.target.value;
                syncFontPairingButtons();
                preloadCanvasFonts().then(renderLivePreview);
            });

            // Color Pickers
            const bindColor = (id, prop) => {
                document.getElementById(id).addEventListener('input', (e) => {
                    commitUndoCheckpoint();
                    state[prop] = e.target.value;
                    state.paletteId = 'custom';
                    document.getElementById('paletteTitle').textContent = 'Custom Palette';
                    syncColorPickersUI();
                    renderLivePreview();
                    scheduleVariantThumbs();
                });
            };
            bindColor('bgColorPicker', 'bgColor');
            bindColor('enColorPicker', 'enColor');
            bindColor('arColorPicker', 'arColor');

            // Style Selects
            document.getElementById('bgStyleSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.bgStyle = e.target.value;
                togglePhotoUploadBox();
                renderLivePreview();
            });
            document.getElementById('patternSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.pattern = e.target.value;
                renderLivePreview();
            });
            document.getElementById('frameSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.frame = e.target.value;
                renderLivePreview();
            });
            document.getElementById('arInkStyleSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.arInkStyle = e.target.value;
                renderLivePreview();
            });
            document.getElementById('flourishSelect').addEventListener('change', (e) => {
                commitUndoCheckpoint(true);
                state.flourish = e.target.value;
                renderLivePreview();
            });

            // Custom Photo Upload (click + drag & drop)
            const photoInput = document.getElementById('bgPhotoInput');
            const photoBox = document.getElementById('photoUploadBox');
            document.getElementById('choosePhotoBtn').addEventListener('click', () => photoInput.click());
            photoInput.addEventListener('change', (e) => loadBgPhotoFile(e.target.files?.[0]));
            document.getElementById('removePhotoBtn').addEventListener('click', () => {
                window.__khattBgPhoto = null;
                if (photoObjectUrl) { URL.revokeObjectURL(photoObjectUrl); photoObjectUrl = null; }
                document.getElementById('photoStatus').textContent = 'No image selected';
                document.getElementById('removePhotoBtn').style.display = 'none';
                renderLivePreview();
            });
            ['dragenter', 'dragover'].forEach((evt) => photoBox.addEventListener(evt, (e) => {
                e.preventDefault();
                photoBox.classList.add('is-dragover');
            }));
            ['dragleave', 'drop'].forEach((evt) => photoBox.addEventListener(evt, (e) => {
                e.preventDefault();
                photoBox.classList.remove('is-dragover');
                if (evt === 'drop') loadBgPhotoFile(e.dataTransfer?.files?.[0]);
            }));

            // Export Format, Mode & Devices
            document.getElementById('exportFormatSelect').addEventListener('change', (e) => {
                state.exportFormat = e.target.value;
                updateDownloadLabels();
            });
            document.getElementById('downloadSvgBtn').addEventListener('click', exportVectorSvg);
            document.querySelectorAll('#exportModeToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.exportMode = btn.dataset.mode === 'mockup' ? 'mockup' : 'wallpaper';
                    document.querySelectorAll('#exportModeToggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
                    updateDownloadLabels();
                });
            });
            document.querySelectorAll('#deviceGrid .choice-card').forEach((btn) => {
                btn.addEventListener('click', () => applyDevice(btn.dataset.device));
            });

            // Dock & Action Buttons
            document.getElementById('shuffleBtn').addEventListener('click', inspireMe);
            document.getElementById('copyLinkBtn').addEventListener('click', copyShareLink);
            document.getElementById('copyImageBtn').addEventListener('click', copyWallpaperImage);
            document.getElementById('shareBtn').addEventListener('click', nativeShare);
            document.getElementById('saveDesignBtn').addEventListener('click', saveToGallery);
            document.getElementById('saveDockBtn').addEventListener('click', saveToGallery);

            // Multi-Device ZIP Pack Exporter
            document.getElementById('exportZipBtn').addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                if (!window.KhattExporter?.exportAllDevicesZip) return;
                const orig = btn.textContent;
                btn.disabled = true;
                const wasPlaying = motionPlaying;
                if (wasPlaying) stopMotionLoop();
                try {
                    const info = await window.KhattExporter.exportAllDevicesZip(state.enText || 'khatt', (msg) => {
                        btn.textContent = msg;
                    });
                    showToast(`Downloaded ${info.filename} (${info.count} wallpapers)`);
                } catch (err) {
                    console.error('ZIP pack error:', err);
                    showToast('Could not generate ZIP pack');
                } finally {
                    btn.disabled = false;
                    btn.textContent = orig;
                    renderLivePreview();
                }
            });

            // Loop Video (.webm) Exporter
            document.getElementById('exportVideoBtn').addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                if (!window.KhattExporter?.exportMotionVideo) return;
                const orig = btn.textContent;
                btn.disabled = true;
                const wasPlaying = motionPlaying;
                if (wasPlaying) stopMotionLoop();
                try {
                    const preset = state.motionPreset !== 'none' ? state.motionPreset : 'shimmer-foil';
                    const info = await window.KhattExporter.exportMotionVideo(preset, state.motionDuration || 4, (msg) => {
                        btn.textContent = msg;
                    });
                    showToast(`Exported ${info.filename}`);
                } catch (err) {
                    console.error('Video export error:', err);
                    showToast(err.message || 'Video export unavailable in this browser');
                } finally {
                    btn.disabled = false;
                    btn.textContent = orig;
                    renderLivePreview();
                }
            });

            // Gallery Backup Export / Import & Reset Studio
            document.getElementById('exportGalleryBtn').addEventListener('click', () => {
                const list = loadGallery();
                const payload = JSON.stringify({ app: 'khatt-studio', version: 4, designs: list, favorites: Array.from(favorites) }, null, 2);
                downloadBlob(new Blob([payload], { type: 'application/json' }), 'khatt-studio-backup.json');
                showToast(`Exported ${list.length} saved designs`);
            });
            const importInput = document.getElementById('importGalleryInput');
            document.getElementById('importGalleryBtn').addEventListener('click', () => importInput.click());
            importInput.addEventListener('change', async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                    const data = JSON.parse(await file.text());
                    if (Array.isArray(data.designs)) {
                        const existing = loadGallery();
                        const merged = [...data.designs, ...existing].slice(0, 18);
                        persistGallery(merged);
                    }
                    if (Array.isArray(data.favorites)) {
                        data.favorites.forEach((k) => favorites.add(k));
                        persistFavorites();
                    }
                    refreshGallery();
                    buildPackGrid();
                    showToast('Imported backup designs & favorites');
                } catch (err) {
                    showToast('Invalid backup JSON file');
                } finally {
                    importInput.value = '';
                }
            });
            document.getElementById('resetAllBtn').addEventListener('click', () => {
                commitUndoCheckpoint(true);
                stopMotionLoop();
                Object.assign(state, DEFAULT_STATE, { crossingOverrides: {} });
                applySnapshot(currentSnapshot(), { silentHistory: true });
                lastKnownSnap = JSON.stringify(currentSnapshot());
                showToast('Reset Studio to defaults (Ctrl+Z to undo)');
            });

            // Modals
            const modal = document.getElementById('fullscreenModal');
            const shortcutsModal = document.getElementById('shortcutsModal');
            const openModal = () => { modal.classList.add('open'); renderFullscreenPreview(); };
            const closeModals = () => {
                modal.classList.remove('open');
                shortcutsModal.classList.remove('open');
            };
            document.getElementById('openModalTopBtn').addEventListener('click', openModal);
            document.getElementById('openModalDockBtn').addEventListener('click', openModal);
            document.getElementById('closeModalBtn').addEventListener('click', closeModals);
            modal.addEventListener('click', (e) => {
                if (e.target === modal || e.target.id === 'modalCanvasWrap') closeModals();
            });
            document.getElementById('shortcutsBtn').addEventListener('click', () => shortcutsModal.classList.add('open'));
            document.getElementById('closeShortcutsBtn').addEventListener('click', closeModals);
            shortcutsModal.addEventListener('click', (e) => {
                if (e.target === shortcutsModal) closeModals();
            });

            // Vector engine events
            window.addEventListener('khatt-vector-ready', () => preloadCanvasFonts().then(renderLivePreview));
            window.addEventListener('khatt-vector-error', () => { updateVectorStatus(); renderLivePreview(); });

            // Keyboard Shortcuts
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') { closeModals(); return; }
                const inField = e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
                if ((e.ctrlKey || e.metaKey) && !e.altKey && !inField) {
                    const k = e.key.toLowerCase();
                    if (k === 'z' && e.shiftKey) { e.preventDefault(); redo(); return; }
                    if (k === 'z') { e.preventDefault(); undo(); return; }
                    if (k === 'y') { e.preventDefault(); redo(); return; }
                }
                if (e.ctrlKey || e.metaKey || e.altKey || inField) return;
                const k = e.key.toLowerCase();
                if (k === '1') switchInspectorTab('text');
                else if (k === '2') switchInspectorTab('weave');
                else if (k === '3') switchInspectorTab('style');
                else if (k === '4') switchInspectorTab('export');
                else if (e.key === ' ') { e.preventDefault(); toggleMotionLoop(); }
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    commitUndoCheckpoint();
                    const step = e.shiftKey ? 5 : 1;
                    if (e.key === 'ArrowLeft') state.arOffsetX = Math.max(-20, (state.arOffsetX || 0) - step);
                    if (e.key === 'ArrowRight') state.arOffsetX = Math.min(20, (state.arOffsetX || 0) + step);
                    if (e.key === 'ArrowUp') state.offsetY = Math.max(-25, (state.offsetY || 0) - step);
                    if (e.key === 'ArrowDown') state.offsetY = Math.min(25, (state.offsetY || 0) + step);
                    syncSlider('arOffsetXSlider', 'arOffsetXVal', state.arOffsetX, '%', true);
                    syncSlider('offsetSlider', 'offsetVal', state.offsetY, '%', true);
                    renderLivePreview();
                }
                else if (k === 'f') openModal();
                else if (k === 'd') exportWallpaper();
                else if (k === 's') inspireMe();
                else if (k === 'c') copyShareLink();
                else if (k === 'x') toggleEditCrossings();
                else if (k === 'g') toggleSafeGuides();
                else if (k === 't') {
                    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
                    applyTheme(cur === 'dark' ? 'light' : 'dark');
                } else if (e.key === '?') shortcutsModal.classList.toggle('open');
            });

            // Download Buttons + Tide Animated Download Card
            document.getElementById('downloadTopBtn').addEventListener('click', exportWallpaper);
            document.getElementById('downloadStageBtn').addEventListener('click', exportWallpaper);
            document.getElementById('modalDownloadBtn').addEventListener('click', exportWallpaper);

            const tideMount = document.getElementById('tideDownloadMount');
            if (tideMount && typeof window.createTideDownloadButton === 'function') {
                const { filename, meta } = currentExportMeta();
                tideButton = window.createTideDownloadButton(tideMount, {
                    fileName: filename,
                    fileMeta: meta,
                    fileSize: 'HD',
                    durationMs: 1400,
                    holdMs: 2000,
                    theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
                    onDownload: exportWallpaper,
                });
            }

            wireCanvasDrag();

            syncTopbarHeight();
            window.addEventListener('resize', () => {
                syncTopbarHeight();
                renderLivePreview();
            });
            window.__khattClockTimer = setInterval(() => {
                if (state.showClock) renderLivePreview();
            }, 30000);

            // Initial Restore (hash > draft > defaults)
            refreshGallery();
            const restored = restoreFromHash() || restoreDraft();
            if (!restored) {
                updateValidationUI();
                applyDevice('phone', true);
                renderLivePreviewNow();
            }
            lastKnownSnap = JSON.stringify(currentSnapshot());

            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(() => {
                    buildTemplatesGrid();
                    renderLivePreview();
                    scheduleVariantThumbs();
                });
            } else {
                buildTemplatesGrid();
            }
            preloadCanvasFonts().then(() => {
                buildTemplatesGrid();
                renderLivePreview();
            });

            // Offline-Ready PWA Service Worker & Install Prompt
            if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
                navigator.serviceWorker.register('./sw.js').catch(() => {});
            }
            let deferredInstallPrompt = null;
            const installBtn = document.getElementById('installAppBtn');
            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                deferredInstallPrompt = e;
                if (installBtn) installBtn.style.display = 'inline-flex';
            });
            if (installBtn) {
                installBtn.addEventListener('click', async () => {
                    if (!deferredInstallPrompt) return;
                    deferredInstallPrompt.prompt();
                    await deferredInstallPrompt.userChoice;
                    deferredInstallPrompt = null;
                    installBtn.style.display = 'none';
                });
            }
        } catch (err) {
            console.error('Initialization error:', err);
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
