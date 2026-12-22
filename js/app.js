// Khatt Studio — UI Controller, Export, Share Links & Local Gallery
// Depends on globals defined in js/data.js and js/engine.js.

(() => {
    'use strict';

    // 8. Responsive Sizing & Live Preview Controller
    const previewCanvas = document.getElementById('previewCanvas');
    const fullscreenCanvas = document.getElementById('fullscreenCanvas');

    function syncTopbarHeight() {
        const bar = document.querySelector('.topbar');
        if (!bar) return;
        const h = Math.ceil(bar.getBoundingClientRect().height);
        if (h > 0) {
            document.documentElement.style.setProperty('--topbar-h', `${h}px`);
        }
    }

    function computePreviewDisplaySize() {
        const spec = DEVICES[state.device];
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
                // Subtract bezel padding (18px) + generous shadow margin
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

    const DRAFT_KEY = 'khatt-studio-draft-v1';
    let draftSaveTimer = null;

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
            if (s && s.v === 2) {
                applySnapshot(s);
                return true;
            }
            return false;
        } catch (e) {
            return false;
        }
    }

    function renderLivePreview() {
        try {
            const { width, height } = computePreviewDisplaySize();
            const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));

            previewCanvas.style.width = `${width}px`;
            previewCanvas.style.height = `${height}px`;
            renderWallpaperToCanvas(previewCanvas, width, height, dpr, state.showClock);
            scheduleDraftSave();
            updateVectorStatus();

            const modal = document.getElementById('fullscreenModal');
            if (modal && modal.classList.contains('open')) {
                renderFullscreenPreview();
            }
        } catch (err) {
            console.error('Preview render error:', err);
        }
    }

    function renderFullscreenPreview() {
        try {
            const spec = DEVICES[state.device];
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

    // 9. Native-Resolution Download Exporter (PNG / JPG / WebP)
    let tideButton = null;

    function currentExportMeta() {
        const spec = DEVICES[state.device];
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
                const spec = DEVICES[state.device];
                const fmt = state.exportFormat;
                const exportCanvas = document.createElement('canvas');
                const isTransparent = fmt === 'png-transparent';
                if (state.exportMode === 'mockup') {
                    renderMockupToCanvas(exportCanvas);
                } else {
                    // Render at exact native resolution (e.g. 1290x2796 or 3840x2160) with zero clock overlay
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
                    if (exportCanvas.toBlob) {
                        exportCanvas.toBlob((blob) => {
                            savePdf(blob).catch((error) => {
                                console.error('PDF export error:', error);
                                showToast('PDF export failed — please try again');
                                resolve({ filename: '', sizeLabel: 'HD' });
                            });
                        }, 'image/jpeg', 0.96);
                    } else {
                        fetch(exportCanvas.toDataURL('image/jpeg', 0.96))
                            .then((response) => response.blob())
                            .then(savePdf)
                            .catch((error) => {
                                console.error('PDF export error:', error);
                                showToast('PDF export failed — please try again');
                                resolve({ filename: '', sizeLabel: 'HD' });
                            });
                    }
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
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = filename;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        setTimeout(() => URL.revokeObjectURL(url), 1500);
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
        if (!vector || !vector.supportsPair(state.arFont, state.enFont) ||
            !['through-weave', 'alternating'].includes(state.weave)) {
            showToast('SVG lettering needs a recommended font pair and an alternating weave');
            return;
        }
        if (!(state.enText || '').trim() || !(state.arBaseText || '').trim()) {
            showToast('Enter both English and Arabic text before exporting SVG');
            return;
        }

        const button = document.getElementById('downloadSvgBtn');
        if (button) {
            button.disabled = true;
            button.textContent = 'Preparing…';
        }
        try {
            const loaded = await vector.loadPair(state.arFont, state.enFont);
            if (!loaded) throw new Error('Outline fonts could not be loaded');
            const spec = DEVICES[state.device];
            const layoutCanvas = document.createElement('canvas');
            renderWallpaperToCanvas(layoutCanvas, spec.width, spec.height, 1, false);
            const markup = vector.getLatestSvg();
            if (!markup) throw new Error('This composition could not be converted to SVG');
            const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const slug = (state.enText || 'khatt')
                .trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'khatt';
            const link = document.createElement('a');
            link.href = url;
            link.download = `${slug}-${spec.id}-lettering.svg`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            showToast('Downloaded editable vector lettering');
        } catch (error) {
            console.error('SVG export error:', error);
            showToast('SVG export failed — try a recommended font pairing');
        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = 'Download SVG';
            }
        }
    }

    function copyWallpaperImage() {
        try {
            const spec = DEVICES[state.device];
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
                    await navigator.clipboard.write([
                        new ClipboardItem({ 'image/png': blob }),
                    ]);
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

    // 10. Shareable Design Links (URL hash encoding)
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

    function currentSnapshot() {
        return {
            v: 2,
            en: state.enText,
            ar: state.arBaseText,
            d: state.device,
            p: state.paletteId,
            bg: state.bgColor,
            ec: state.enColor,
            ac: state.arColor,
            bs: state.bgStyle,
            pat: state.pattern,
            fr: state.frame,
            ink: state.arInkStyle,
            sub: state.showSubtitle,
            st: state.subtitleText,
            scu: state.subtitleCustom,
            w: state.weave,
            k: state.kashida,
            af: state.arFont,
            ef: state.enFont,
            sc: state.scale,
            es: state.enSizeScale,
            as: state.arSizeScale,
            o: state.offsetY,
            ox: state.arOffsetX,
            ang: state.arAngle,
            tr: state.enTracking,
            fl: state.weaveFlip,
            pk: state.pack,
            m: state.packMeta ? state.packMeta.meaning : null,
            label: state.packMeta ? state.packMeta.label : null,
        };
    }

    function shareHash() {
        return '#k=' + base64Encode(JSON.stringify(currentSnapshot()));
    }

    function shareUrl() {
        const origin = location.origin && location.origin !== 'null' ? location.origin : '';
        return origin + location.pathname + location.search + shareHash();
    }

    function applySnapshot(s) {
        state.enText = s.en !== undefined ? s.en : state.enText;
        state.arBaseText = s.ar || '';
        state.weave = s.w || 'through-weave';
        state.kashida = typeof s.k === 'number' ? s.k : 65;
        state.arFont = s.af || 'Amiri';
        state.enFont = s.ef || 'Montserrat';
        state.scale = s.sc || 100;
        state.enSizeScale = typeof s.es === 'number' ? s.es : 100;
        state.arSizeScale = typeof s.as === 'number' ? s.as : 100;
        state.offsetY = typeof s.o === 'number' ? s.o : -2;
        state.arOffsetX = typeof s.ox === 'number' ? s.ox : 0;
        state.arAngle = typeof s.ang === 'number' ? s.ang : 0;
        state.enTracking = typeof s.tr === 'number' ? s.tr : 0;
        state.weaveFlip = Boolean(s.fl);
        state.pack = s.pk || 'custom';
        state.packKey = null;
        state.packMeta = (s.m || s.label) ? { label: s.label || 'Shared Design', meaning: s.m || '', status: 'verified' } : null;

        document.getElementById('enInput').value = state.enText;
        document.getElementById('arInput').value = state.arBaseText;
        document.getElementById('kashidaSlider').value = state.kashida;
        document.getElementById('kashidaVal').textContent = `${state.kashida}%`;
        document.getElementById('scaleSlider').value = state.scale;
        document.getElementById('scaleVal').textContent = `${state.scale}%`;
        document.getElementById('enSizeSlider').value = state.enSizeScale;
        document.getElementById('enSizeVal').textContent = `${state.enSizeScale}%`;
        document.getElementById('arSizeSlider').value = state.arSizeScale;
        document.getElementById('arSizeVal').textContent = `${state.arSizeScale}%`;
        document.getElementById('offsetSlider').value = state.offsetY;
        document.getElementById('offsetVal').textContent = `${state.offsetY > 0 ? '+' : ''}${state.offsetY}%`;
        const oxEl = document.getElementById('arOffsetXSlider');
        if (oxEl) {
            oxEl.value = state.arOffsetX;
            document.getElementById('arOffsetXVal').textContent = `${state.arOffsetX > 0 ? '+' : ''}${state.arOffsetX}%`;
        }
        const angEl = document.getElementById('arAngleSlider');
        if (angEl) {
            angEl.value = state.arAngle;
            document.getElementById('arAngleVal').textContent = `${state.arAngle}°`;
        }
        const trEl = document.getElementById('enTrackingSlider');
        if (trEl) {
            trEl.value = state.enTracking;
            document.getElementById('enTrackingVal').textContent = `${state.enTracking > 0 ? '+' : ''}${state.enTracking}%`;
        }
        document.getElementById('arFontSelect').value = state.arFont;
        document.getElementById('enFontSelect').value = state.enFont;
        syncFontPairingButtons();

        document.querySelectorAll('#weaveGrid .choice-card').forEach((btn) => {
            const selected = btn.dataset.weave === state.weave;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));

        const locked = state.pack === 'names99' || state.pack === 'verses';
        setKashidaLock(locked);

        if (PALETTES.some((p) => p.id === s.p)) {
            applyPalette(s.p);
        } else {
            state.paletteId = 'custom';
            state.bgColor = s.bg || state.bgColor;
            state.enColor = s.ec || state.enColor;
            state.arColor = s.ac || state.arColor;
            document.getElementById('paletteTitle').textContent = 'Custom Palette';
            document.getElementById('bgColorPicker').value = state.bgColor;
            document.getElementById('enColorPicker').value = state.enColor;
            document.getElementById('arColorPicker').value = state.arColor;
            document.getElementById('bgHexText').textContent = state.bgColor;
            document.getElementById('enHexText').textContent = state.enColor;
            document.getElementById('arHexText').textContent = state.arColor;
            document.querySelectorAll('.palette-swatch-btn').forEach((btn) => btn.classList.remove('active'));
        }

        if (s.pat) state.pattern = s.pat;
        document.getElementById('patternSelect').value = state.pattern;
        if (s.bs) state.bgStyle = s.bs;
        document.getElementById('bgStyleSelect').value = state.bgStyle;
        state.frame = s.fr || 'none';
        document.getElementById('frameSelect').value = state.frame;
        state.arInkStyle = s.ink || 'flat';
        const inkEl = document.getElementById('arInkStyleSelect');
        if (inkEl) inkEl.value = state.arInkStyle;
        state.showSubtitle = Boolean(s.sub);
        state.subtitleCustom = Boolean(s.scu);
        state.subtitleText = s.st || '';
        document.getElementById('showSubtitleToggle').checked = state.showSubtitle;
        const subInput = document.getElementById('subtitleInput');
        subInput.style.display = state.showSubtitle ? 'block' : 'none';
        subInput.value = state.subtitleCustom ? state.subtitleText : getAutoSubtitle();

        if (s.d) applyDevice(s.d);

        syncPackGridActive();
        updateValidationUI();
        renderLivePreview();
    }

    function restoreFromHash() {
        try {
            const m = location.hash.match(/^#k=(.+)$/);
            if (!m) return false;
            const s = JSON.parse(base64Decode(m[1]));
            if (s && s.v === 2) {
                applySnapshot(s);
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
            legacyCopyText(url);
        }
    }

    function legacyCopyText(text) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToast('Link copied — paste it anywhere');
        } catch (err) {
            showToast('Copy needs a hosted page (HTTPS) — download & share the PNG instead');
        }
    }

    async function nativeShare() {
        const url = shareUrl();
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Khatt Studio wallpaper',
                    text: 'A bilingual Arabic–English calligraphy wallpaper I made in Khatt Studio ✨',
                    url: url,
                });
            } catch (e) {
                copyShareLink();
            }
        } else {
            copyShareLink();
        }
    }

    // 11. My Designs — local gallery with restore
    const GALLERY_KEY = 'khatt-studio-designs-v2';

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
            localStorage.setItem(GALLERY_KEY, JSON.stringify(list.slice(0, 12)));
        } catch (e) {
            showToast('Storage full — delete an old design first');
        }
    }

    function refreshGallery() {
        const grid = document.getElementById('galleryGrid');
        if (!grid) return;
        const list = loadGallery();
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
            img.title = item.name + ' — click to load';
            img.addEventListener('click', () => {
                try {
                    applySnapshot(item.state);
                    showToast('Design loaded');
                } catch (e) {
                    showToast('Could not load design');
                }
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
            const spec = DEVICES[state.device];
            const thumb = document.createElement('canvas');
            const tw = Math.max(90, Math.round(spec.width / 14));
            const th = Math.max(60, Math.round(tw * (spec.height / spec.width)));
            renderWallpaperToCanvas(thumb, tw, th, 1, false);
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

    // 12. UI Synchronization Helpers
    function updateDownloadLabels() {
        const spec = DEVICES[state.device];
        const fmt = state.exportFormat === 'png-transparent' ? 'TRANSPARENT PNG' : state.exportFormat.toUpperCase();
        if (state.exportMode === 'mockup') {
            const m = getMockupExportSize(state.device);
            document.getElementById('downloadStageLabel').textContent = `Download Mockup (${m.width}×${m.height})`;
            document.getElementById('modalDownloadBtn').textContent = `Download Mockup`;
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

    function applyPalette(paletteId) {
        const p = PALETTES.find((item) => item.id === paletteId);
        if (!p) return;
        state.paletteId = p.id;
        state.bgColor = p.bg;
        state.enColor = p.en;
        state.arColor = p.ar;
        state.pattern = p.pattern ? 'geometric' : 'none';

        document.getElementById('paletteTitle').textContent = p.name;
        document.getElementById('bgColorPicker').value = p.bg;
        document.getElementById('enColorPicker').value = p.en;
        document.getElementById('arColorPicker').value = p.ar;
        document.getElementById('bgHexText').textContent = p.bg;
        document.getElementById('enHexText').textContent = p.en;
        document.getElementById('arHexText').textContent = p.ar;
        document.getElementById('patternSelect').value = state.pattern;

        document.querySelectorAll('.palette-swatch-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.palette === p.id);
        });

        renderLivePreview();
    }

    function applyDevice(deviceId) {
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
        renderLivePreview();
    }

    function applyPreset(preset) {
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

        document.getElementById('enInput').value = preset.en;
        document.getElementById('arInput').value = preset.ar;
        document.getElementById('kashidaSlider').value = preset.kashida;
        document.getElementById('kashidaVal').textContent = `${preset.kashida}%`;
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
        preloadCanvasFonts().then(renderLivePreview);
    }

    function applyPackItem(pack, item, num) {
        state.pack = pack;
        state.packKey = pack === 'names99' ? ('names99:' + num) : pack === 'verses' ? ('verses:' + item.ref) : ('phrases:' + item.en);
        state.autoSync = true;
        state.subtitleCustom = false;
        state.enText = pack === 'verses' ? '' : item.en;
        state.arBaseText = item.ar;
        if (pack === 'names99' || pack === 'verses') state.kashida = 0;

        state.packMeta = pack === 'verses'
            ? { label: 'Quran ' + item.ref.replace('Quran ', ''), meaning: item.en, status: 'verified' }
            : pack === 'names99'
                ? { label: `99 Names • #${num} ${item.en}`, meaning: item.meaning, status: 'verified' }
                : { label: `Phrase • ${item.en}`, meaning: item.meaning, status: 'verified' };

        if (pack === 'verses') state.arFont = 'Amiri';
        else if (pack === 'names99') state.arFont = 'Amiri';
        else state.arFont = 'Amiri';

        document.getElementById('enInput').value = state.enText;
        document.getElementById('arInput').value = state.arBaseText;
        document.getElementById('kashidaSlider').value = state.kashida;
        document.getElementById('kashidaVal').textContent = `${state.kashida}%`;
        document.getElementById('arFontSelect').value = state.arFont;
        syncFontPairingButtons();
        setKashidaLock(pack === 'names99' || pack === 'verses');

        document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
        syncPackGridActive();
        updateValidationUI();
        preloadCanvasFonts().then(renderLivePreview);
    }

    let activePackTab = 'quick';
    let names99SearchQuery = '';
    let names99Page = 0;

    // 8 balanced ranges -> crisp 2×4 jump grid with zero scrolling
    const NAMES99_RANGES = [
        { start: 0, end: 12 },
        { start: 12, end: 24 },
        { start: 24, end: 36 },
        { start: 36, end: 48 },
        { start: 48, end: 60 },
        { start: 60, end: 72 },
        { start: 72, end: 84 },
        { start: 84, end: NAMES99.length },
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
                names99SearchQuery = '';
                const input = document.getElementById('names99SearchInput');
                if (input) input.value = '';
                names99Page = idx;
                buildPackGrid();
            });
            wrap.appendChild(btn);
        });
    }

    function buildPackGrid() {
        const grid = document.getElementById('packGrid');
        const nav99 = document.getElementById('names99Nav');
        const pager = document.getElementById('names99Pager');
        const rangesEl = document.getElementById('names99Ranges');
        const statusEl = document.getElementById('names99Status');
        const prevBtn = document.getElementById('names99Prev');
        const nextBtn = document.getElementById('names99Next');
        if (!grid) return;
        grid.innerHTML = '';

        const isNames99 = activePackTab === 'names99';
        if (nav99) nav99.style.display = isNames99 ? 'flex' : 'none';

        let items = [];
        if (activePackTab === 'quick') {
            items = QUICK_PRESETS.map((p) => ({ key: 'quick:' + p.en, ar: p.ar, en: p.en, preset: p, title: p.en }));
        } else if (isNames99) {
            const all99 = NAMES99.map((n, i) => ({
                key: 'names99:' + (i + 1),
                ar: n.ar,
                en: n.en,
                num: i + 1,
                item: n,
                pack: 'names99',
                title: n.meaning,
                search: `${i + 1} ${n.en} ${n.ar} ${n.meaning}`,
            }));
            const q = names99SearchQuery.trim().toLowerCase();
            if (q) {
                items = all99.filter((entry) => entry.search.toLowerCase().includes(q));
                if (pager) pager.style.display = 'flex';
                if (rangesEl) rangesEl.style.display = 'none';
                if (statusEl) statusEl.textContent = `${items.length} found`;
                if (prevBtn) prevBtn.disabled = true;
                if (nextBtn) nextBtn.disabled = true;
            } else {
                const range = NAMES99_RANGES[names99Page] || NAMES99_RANGES[0];
                items = all99.slice(range.start, range.end);
                if (pager) pager.style.display = 'flex';
                if (rangesEl) rangesEl.style.display = 'grid';
                if (statusEl) statusEl.textContent = `${range.start + 1}–${range.end} of ${NAMES99.length}`;
                if (prevBtn) prevBtn.disabled = names99Page <= 0;
                if (nextBtn) nextBtn.disabled = names99Page >= NAMES99_RANGES.length - 1;
                document.querySelectorAll('#names99Ranges .range-pill').forEach((p, i) => {
                    p.classList.toggle('active', i === names99Page);
                });
            }
        } else if (activePackTab === 'verses') {
            items = VERSES.map((v) => ({ key: 'verses:' + v.ref, ar: v.ar, en: v.ref, item: v, pack: 'verses', title: v.en }));
        } else {
            items = PHRASES.map((p) => ({ key: 'phrases:' + p.en, ar: p.ar, en: p.en, item: p, pack: 'phrases', title: p.meaning }));
        }

        // Compact 3-column grid for short names (12 items = 4 neat rows, zero scroll)
        grid.classList.toggle('is-cols-3', activePackTab === 'quick' || isNames99);

        // Smooth subtle fade when switching pages
        grid.classList.remove('is-paged');
        void grid.offsetWidth;
        grid.classList.add('is-paged');

        if (!items.length) {
            grid.innerHTML = '<div class="pack-empty">No matching Name found. Try another number (1–99), word, or meaning.</div>';
            return;
        }

        items.forEach((entry) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pack-item';
            btn.dataset.packKey = entry.key;
            btn.title = entry.title;
            btn.innerHTML = `${entry.num ? `<span class="pack-num">${entry.num}</span>` : ''}<span class="pack-ar">${entry.ar}</span><span class="pack-en">${entry.en}</span>`;
            btn.addEventListener('click', () => {
                if (entry.preset) {
                    applyPreset(entry.preset);
                } else {
                    applyPackItem(entry.pack, entry.item, entry.num);
                }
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

    function inspireMe() {
        const r = Math.random();
        if (r < 0.35) {
            const p = QUICK_PRESETS[Math.floor(Math.random() * QUICK_PRESETS.length)];
            applyPreset(p);
        } else if (r < 0.6) {
            const idx = Math.floor(Math.random() * NAMES99.length);
            applyPackItem('names99', NAMES99[idx], idx + 1);
        } else if (r < 0.8) {
            const v = VERSES[Math.floor(Math.random() * VERSES.length)];
            applyPackItem('verses', v);
        } else {
            const ph = PHRASES[Math.floor(Math.random() * PHRASES.length)];
            applyPackItem('phrases', ph);
        }
        const pal = PALETTES[Math.floor(Math.random() * PALETTES.length)];
        applyPalette(pal.id);

        if (Math.random() < 0.5) {
            const styles = ['solid', 'radial', 'linear'];
            state.bgStyle = styles[Math.floor(Math.random() * styles.length)];
            document.getElementById('bgStyleSelect').value = state.bgStyle;
        }
        renderLivePreview();
    }

    // Canvas does not reliably trigger webfont loads — preload the active pair, then render.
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
            window.KhattVectorEngine
                ? window.KhattVectorEngine.loadPair(state.arFont, state.enFont)
                : Promise.resolve(false),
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
                status.lastElementChild.textContent = 'Outline weave active for this preview';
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
            status.lastElementChild.textContent = 'Canvas fallback · use Geometric, Flowing or Classic for vector paths';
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
            'through-weave': {
                title: 'Alternating crossings',
                text: 'Arabic strokes move in front of one letter and behind the next. Dots stay in front.',
                icon: '↕',
            },
            alternating: {
                title: 'Front-first sequence',
                text: 'The first crossing passes in front, the next slips behind, then the order repeats.',
                icon: '⇅',
            },
            knockout: {
                title: 'Clear separation',
                text: 'A slim background edge keeps the Arabic and English strokes distinct.',
                icon: '◌',
            },
            'arabic-front': {
                title: 'Calligraphy on top',
                text: 'Arabic strokes stay in front of the English lettering. Dots stay visible above both.',
                icon: '↥',
            },
        }[state.weave] || {
            title: 'Alternating crossings',
            text: 'Arabic strokes weave across the English letters. Dots stay in front.',
            icon: '↕',
        };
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

    // 13. Bootstrap & Event Wiring
    function init() {
        try {
            // Build Top Preset Pills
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

            // Build Palette Swatch Grid
            const paletteGrid = document.getElementById('paletteGrid');
            PALETTES.forEach((p) => {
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
                btn.addEventListener('click', () => applyPalette(p.id));
                paletteGrid.appendChild(btn);
            });

            // Content Library tabs & grid
            document.querySelectorAll('.pack-tab').forEach((tab) => {
                tab.addEventListener('click', () => {
                    activePackTab = tab.dataset.pack;
                    document.querySelectorAll('.pack-tab').forEach((t) => t.classList.toggle('active', t === tab));
                    document.getElementById('packLabel').textContent = {
                        quick: 'Quick Names',
                        names99: '99 Names of Allah',
                        verses: 'Quranic Verses',
                        phrases: 'Phrases',
                    }[activePackTab];
                    buildPackGrid();
                });
            });
            buildNames99RangePills();
            buildPackGrid();

            // Dedicated 99 Names Search & Pager (no scrolling required)
            document.getElementById('names99SearchInput').addEventListener('input', (e) => {
                names99SearchQuery = e.target.value || '';
                buildPackGrid();
            });

            document.getElementById('names99Prev').addEventListener('click', () => {
                if (names99Page > 0) {
                    names99Page -= 1;
                    buildPackGrid();
                }
            });

            document.getElementById('names99Next').addEventListener('click', () => {
                if (names99Page < NAMES99_RANGES.length - 1) {
                    names99Page += 1;
                    buildPackGrid();
                }
            });

            // Subtitle toggle & custom text
            document.getElementById('showSubtitleToggle').addEventListener('change', (e) => {
                state.showSubtitle = e.target.checked;
                const subInput = document.getElementById('subtitleInput');
                subInput.style.display = state.showSubtitle ? 'block' : 'none';
                if (state.showSubtitle && !state.subtitleCustom) {
                    subInput.value = getAutoSubtitle();
                }
                renderLivePreview();
            });

            document.getElementById('subtitleInput').addEventListener('input', (e) => {
                state.subtitleText = e.target.value;
                state.subtitleCustom = state.subtitleText.trim().length > 0;
                renderLivePreview();
            });

            // English Name Input
            document.getElementById('enInput').addEventListener('input', (e) => {
                state.enText = e.target.value;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                setKashidaLock(false);
                document.querySelectorAll('.preset-pill').forEach((b) => b.classList.remove('active'));
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
            });

            // Direct Arabic Input
            document.getElementById('arInput').addEventListener('input', (e) => {
                state.arBaseText = e.target.value.replace(/ـ+/g, '');
                state.autoSync = false;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                setKashidaLock(false);
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
            });

            // Auto-Translate Button
            document.getElementById('autoTranslateBtn').addEventListener('click', () => {
                state.autoSync = true;
                state.pack = 'custom';
                state.packKey = null;
                state.packMeta = null;
                setKashidaLock(false);
                syncPackGridActive();
                updateValidationUI();
                renderLivePreview();
            });

            // Weave Mode Cards
            document.querySelectorAll('#weaveGrid .choice-card').forEach((btn) => {
                btn.addEventListener('click', () => {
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

            window.addEventListener('khatt-vector-ready', () => {
                preloadCanvasFonts().then(renderLivePreview);
            });
            window.addEventListener('khatt-vector-error', () => {
                updateVectorStatus();
                renderLivePreview();
            });

            // Sliders
            document.getElementById('kashidaSlider').addEventListener('input', (e) => {
                state.kashida = Number(e.target.value);
                document.getElementById('kashidaVal').textContent = `${state.kashida}%`;
                document.getElementById('kashidaPreview').textContent = applyKashida(state.arBaseText, state.kashida) || '—';
                renderLivePreview();
            });

            document.getElementById('scaleSlider').addEventListener('input', (e) => {
                state.scale = Number(e.target.value);
                document.getElementById('scaleVal').textContent = `${state.scale}%`;
                renderLivePreview();
            });

            document.getElementById('enSizeSlider').addEventListener('input', (e) => {
                state.enSizeScale = Number(e.target.value);
                document.getElementById('enSizeVal').textContent = `${state.enSizeScale}%`;
                renderLivePreview();
            });

            document.getElementById('arSizeSlider').addEventListener('input', (e) => {
                state.arSizeScale = Number(e.target.value);
                document.getElementById('arSizeVal').textContent = `${state.arSizeScale}%`;
                renderLivePreview();
            });

            document.getElementById('offsetSlider').addEventListener('input', (e) => {
                state.offsetY = Number(e.target.value);
                document.getElementById('offsetVal').textContent = `${state.offsetY > 0 ? '+' : ''}${state.offsetY}%`;
                renderLivePreview();
            });

            document.getElementById('arOffsetXSlider').addEventListener('input', (e) => {
                state.arOffsetX = Number(e.target.value);
                document.getElementById('arOffsetXVal').textContent = `${state.arOffsetX > 0 ? '+' : ''}${state.arOffsetX}%`;
                renderLivePreview();
            });

            document.getElementById('arAngleSlider').addEventListener('input', (e) => {
                state.arAngle = Number(e.target.value);
                document.getElementById('arAngleVal').textContent = `${state.arAngle}°`;
                renderLivePreview();
            });

            document.getElementById('enTrackingSlider').addEventListener('input', (e) => {
                state.enTracking = Number(e.target.value);
                document.getElementById('enTrackingVal').textContent = `${state.enTracking > 0 ? '+' : ''}${state.enTracking}%`;
                renderLivePreview();
            });

            document.getElementById('flipWeaveBtn').addEventListener('click', () => {
                recordHistory();
                state.weaveFlip = !state.weaveFlip;
                renderLivePreview();
                showToast(state.weaveFlip ? 'Weave crossing flipped (under-first)' : 'Weave crossing standard (over-first)');
            });

            // Undo / Redo history stack
            const undoStack = [];
            const redoStack = [];
            let historyLocked = false;

            function syncHistoryButtons() {
                const u = document.getElementById('undoBtn');
                const r = document.getElementById('redoBtn');
                if (u) u.disabled = undoStack.length === 0;
                if (r) r.disabled = redoStack.length === 0;
            }

            function recordHistory() {
                if (historyLocked) return;
                const snap = JSON.stringify(currentSnapshot());
                if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
                undoStack.push(snap);
                if (undoStack.length > 30) undoStack.shift();
                redoStack.length = 0;
                syncHistoryButtons();
            }

            function undo() {
                if (!undoStack.length) return;
                redoStack.push(JSON.stringify(currentSnapshot()));
                const prev = JSON.parse(undoStack.pop());
                historyLocked = true;
                applySnapshot(prev);
                historyLocked = false;
                syncHistoryButtons();
                showToast('Undid change');
            }

            function redo() {
                if (!redoStack.length) return;
                undoStack.push(JSON.stringify(currentSnapshot()));
                const next = JSON.parse(redoStack.pop());
                historyLocked = true;
                applySnapshot(next);
                historyLocked = false;
                syncHistoryButtons();
                showToast('Redid change');
            }

            document.getElementById('undoBtn').addEventListener('click', undo);
            document.getElementById('redoBtn').addEventListener('click', redo);

            // Smart Composition Generator (4 ranked variations)
            let variantSeed = 2026;
            let activeVariantId = null;

            function renderVariants() {
                const grid = document.getElementById('variantsGrid');
                if (!grid || !window.KhattOptimizer) return;
                const variants = window.KhattOptimizer.generateCompositionVariants(state, variantSeed);
                grid.innerHTML = '';
                variants.forEach((v) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'variant-card' + (activeVariantId === v.id ? ' active' : '');
                    btn.innerHTML = `
                        <div class="variant-top">
                            <span class="variant-title">${v.label}</span>
                            <span class="variant-score">${v.score}</span>
                        </div>
                        <span class="variant-sub">${v.arFont.split(' ')[0]} · ${v.enFont.split(' ')[0]}</span>
                    `;
                    btn.addEventListener('click', () => {
                        recordHistory();
                        activeVariantId = v.id;
                        state.weave = v.weave;
                        state.arFont = v.arFont;
                        state.enFont = v.enFont;
                        state.enSizeScale = v.enSizeScale;
                        state.arSizeScale = v.arSizeScale;
                        state.offsetY = v.offsetY;
                        state.arOffsetX = v.arOffsetX;
                        state.arAngle = v.arAngle;
                        state.enTracking = v.enTracking;
                        state.kashida = v.kashida;
                        state.weaveFlip = v.weaveFlip;
                        applySnapshot(currentSnapshot());
                        renderVariants();
                        preloadCanvasFonts().then(renderLivePreview);
                    });
                    grid.appendChild(btn);
                });
            }

            document.getElementById('generateVariantsBtn').addEventListener('click', () => {
                variantSeed = (variantSeed * 1664525 + 1013904223) >>> 0;
                activeVariantId = null;
                renderVariants();
                showToast('Generated 4 new ranked compositions');
            });
            renderVariants();

            document.getElementById('resetTypeBtn').addEventListener('click', () => {
                recordHistory();
                state.arFont = DEFAULT_STATE.arFont;
                state.enFont = DEFAULT_STATE.enFont;
                state.scale = DEFAULT_STATE.scale;
                state.enSizeScale = DEFAULT_STATE.enSizeScale;
                state.arSizeScale = DEFAULT_STATE.arSizeScale;
                state.offsetY = DEFAULT_STATE.offsetY;
                state.arOffsetX = DEFAULT_STATE.arOffsetX;
                state.arAngle = DEFAULT_STATE.arAngle;
                state.enTracking = DEFAULT_STATE.enTracking;
                state.weaveFlip = DEFAULT_STATE.weaveFlip;
                document.getElementById('arFontSelect').value = state.arFont;
                document.getElementById('enFontSelect').value = state.enFont;
                document.getElementById('scaleSlider').value = state.scale;
                document.getElementById('scaleVal').textContent = '100%';
                document.getElementById('enSizeSlider').value = state.enSizeScale;
                document.getElementById('enSizeVal').textContent = '100%';
                document.getElementById('arSizeSlider').value = state.arSizeScale;
                document.getElementById('arSizeVal').textContent = '100%';
                document.getElementById('offsetSlider').value = state.offsetY;
                document.getElementById('offsetVal').textContent = '-2%';
                document.getElementById('arOffsetXSlider').value = 0;
                document.getElementById('arOffsetXVal').textContent = '0%';
                document.getElementById('arAngleSlider').value = 0;
                document.getElementById('arAngleVal').textContent = '0°';
                document.getElementById('enTrackingSlider').value = 0;
                document.getElementById('enTrackingVal').textContent = '0%';
                syncFontPairingButtons();
                preloadCanvasFonts().then(renderLivePreview);
            });

            document.querySelectorAll('#fontPairingGrid .font-pair-button').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.arFont = btn.dataset.arFont;
                    state.enFont = btn.dataset.enFont;
                    document.getElementById('arFontSelect').value = state.arFont;
                    document.getElementById('enFontSelect').value = state.enFont;
                    syncFontPairingButtons();
                    preloadCanvasFonts().then(renderLivePreview);
                });
            });

            // Font Selectors
            document.getElementById('arFontSelect').addEventListener('change', (e) => {
                state.arFont = e.target.value;
                syncFontPairingButtons();
                preloadCanvasFonts().then(renderLivePreview);
            });

            document.getElementById('enFontSelect').addEventListener('change', (e) => {
                state.enFont = e.target.value;
                syncFontPairingButtons();
                preloadCanvasFonts().then(renderLivePreview);
            });

            // Custom Color Pickers
            document.getElementById('bgColorPicker').addEventListener('input', (e) => {
                state.bgColor = e.target.value;
                document.getElementById('bgHexText').textContent = state.bgColor;
                document.getElementById('paletteTitle').textContent = 'Custom Palette';
                renderLivePreview();
            });

            document.getElementById('enColorPicker').addEventListener('input', (e) => {
                state.enColor = e.target.value;
                document.getElementById('enHexText').textContent = state.enColor;
                document.getElementById('paletteTitle').textContent = 'Custom Palette';
                renderLivePreview();
            });

            document.getElementById('arColorPicker').addEventListener('input', (e) => {
                state.arColor = e.target.value;
                document.getElementById('arHexText').textContent = state.arColor;
                document.getElementById('paletteTitle').textContent = 'Custom Palette';
                renderLivePreview();
            });

            // Backdrop style & pattern
            document.getElementById('bgStyleSelect').addEventListener('change', (e) => {
                state.bgStyle = e.target.value;
                renderLivePreview();
            });

            document.getElementById('patternSelect').addEventListener('change', (e) => {
                state.pattern = e.target.value;
                renderLivePreview();
            });

            document.getElementById('frameSelect').addEventListener('change', (e) => {
                state.frame = e.target.value;
                renderLivePreview();
            });

            document.getElementById('arInkStyleSelect').addEventListener('change', (e) => {
                state.arInkStyle = e.target.value;
                renderLivePreview();
            });

            // Export format & download type (Wallpaper vs Device Mockup)
            document.getElementById('exportFormatSelect').addEventListener('change', (e) => {
                state.exportFormat = e.target.value;
                updateDownloadLabels();
            });
            document.getElementById('downloadSvgBtn').addEventListener('click', exportVectorSvg);

            document.querySelectorAll('#exportModeToggle .seg-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    state.exportMode = btn.dataset.mode === 'mockup' ? 'mockup' : 'wallpaper';
                    document.querySelectorAll('#exportModeToggle .seg-btn').forEach((b) => {
                        b.classList.toggle('active', b === btn);
                    });
                    updateDownloadLabels();
                });
            });

            // Clock Toggle
            document.getElementById('clockPreviewToggle').addEventListener('change', (e) => {
                state.showClock = e.target.checked;
                renderLivePreview();
            });

            // Device Cards
            document.querySelectorAll('#deviceGrid .choice-card').forEach((btn) => {
                btn.addEventListener('click', () => applyDevice(btn.dataset.device));
            });

            // Shuffle / Inspire Me
            document.getElementById('shuffleBtn').addEventListener('click', inspireMe);

            // Share / Copy / Save
            document.getElementById('copyLinkBtn').addEventListener('click', copyShareLink);
            document.getElementById('copyImageBtn').addEventListener('click', copyWallpaperImage);
            document.getElementById('shareBtn').addEventListener('click', nativeShare);
            document.getElementById('saveDesignBtn').addEventListener('click', saveToGallery);
            const saveDockBtn = document.getElementById('saveDockBtn');
            if (saveDockBtn) saveDockBtn.addEventListener('click', saveToGallery);

            // Fullscreen Modal
            const modal = document.getElementById('fullscreenModal');
            const openModal = () => {
                modal.classList.add('open');
                renderFullscreenPreview();
            };
            const closeModal = () => modal.classList.remove('open');

            document.getElementById('openModalTopBtn').addEventListener('click', openModal);
            document.getElementById('openModalStageBtn').addEventListener('click', openModal);
            const openModalDockBtn = document.getElementById('openModalDockBtn');
            if (openModalDockBtn) openModalDockBtn.addEventListener('click', openModal);
            document.getElementById('closeModalBtn').addEventListener('click', closeModal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal || e.target.id === 'modalCanvasWrap') closeModal();
            });

            // Keyboard shortcuts (skip while typing or holding modifiers except Undo/Redo)
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    closeModal();
                    return;
                }
                const inField = e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
                if ((e.ctrlKey || e.metaKey) && !e.altKey && !inField) {
                    const k = e.key.toLowerCase();
                    if (k === 'z' && e.shiftKey) {
                        e.preventDefault();
                        redo();
                        return;
                    }
                    if (k === 'z') {
                        e.preventDefault();
                        undo();
                        return;
                    }
                    if (k === 'y') {
                        e.preventDefault();
                        redo();
                        return;
                    }
                }
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                if (inField) return;
                const k = e.key.toLowerCase();
                if (k === 'f') openModal();
                else if (k === 'd') exportWallpaper();
                else if (k === 's') inspireMe();
                else if (k === 'c') copyShareLink();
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
                    theme: 'light',
                    onDownload: exportWallpaper,
                });
            }

            // Resize & Font Load Re-renders
            syncTopbarHeight();
            window.addEventListener('resize', () => {
                syncTopbarHeight();
                renderLivePreview();
            });

            // Live clock keeps the preview honest (re-render every 30s)
            window.__khattClockTimer = setInterval(() => {
                if (state.showClock) renderLivePreview();
            }, 30000);

            // Immediate Initial Render (shared link > saved draft > default)
            refreshGallery();
            const restored = restoreFromHash() || restoreDraft();
            if (!restored) {
                updateValidationUI();
                applyDevice('phone');
                renderLivePreview();
            }

            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(() => {
                    renderLivePreview();
                });
            }

            preloadCanvasFonts().then(() => {
                renderLivePreview();
            });

            // First-visit welcome
            try {
                if (!localStorage.getItem('khatt-seen-v2')) {
                    setTimeout(() => showToast('Welcome! Type your name ✨ or tap Inspire Me'), 900);
                    localStorage.setItem('khatt-seen-v2', '1');
                }
            } catch (e) {
                /* ignore */
            }
        } catch (err) {
            console.error('Initialization error:', err);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
