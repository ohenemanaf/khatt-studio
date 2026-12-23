// Khatt Studio v4.0 — Zero-Dependency Multi-Device ZIP Pack & Motion Video Exporter
// Pure-JS IEEE CRC-32 + Store-mode ZIP archive builder + MediaRecorder WebM loop exporter.

(() => {
    'use strict';

    // Precompute IEEE CRC-32 lookup table
    const CRC_TABLE = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        CRC_TABLE[i] = c >>> 0;
    }

    function crc32(bytes) {
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) {
            crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
        }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function dosDateTime(date = new Date()) {
        const time = ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((date.getSeconds() >> 1) & 0x1F);
        const dosDate = (((Math.max(1980, date.getFullYear()) - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0x0F) << 5) | (date.getDate() & 0x1F);
        return { time, dosDate };
    }

    /**
     * Pure-JS Store-mode (.zip) builder — ideal for already-compressed PNG assets.
     * @param {Array<{name: string, data: Uint8Array}>} files
     * @returns {Blob}
     */
    function buildZipBlob(files) {
        const encoder = new TextEncoder();
        const { time, dosDate } = dosDateTime();
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const file of files) {
            const nameBytes = encoder.encode(file.name);
            const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
            const crc = crc32(data);

            // Local file header (30 bytes + name)
            const lh = new Uint8Array(30 + nameBytes.length);
            const lhv = new DataView(lh.buffer);
            lhv.setUint32(0, 0x04034B50, true);
            lhv.setUint16(4, 20, true); // version needed
            lhv.setUint16(6, 0x0800, true); // UTF-8 filename flag
            lhv.setUint16(8, 0, true); // method = Store
            lhv.setUint16(10, time, true);
            lhv.setUint16(12, dosDate, true);
            lhv.setUint32(14, crc, true);
            lhv.setUint32(18, data.length, true);
            lhv.setUint32(22, data.length, true);
            lhv.setUint16(26, nameBytes.length, true);
            lhv.setUint16(28, 0, true);
            lh.set(nameBytes, 30);

            localParts.push(lh, data);

            // Central directory header (46 bytes + name)
            const ch = new Uint8Array(46 + nameBytes.length);
            const chv = new DataView(ch.buffer);
            chv.setUint32(0, 0x02014B50, true);
            chv.setUint16(4, 20, true);
            chv.setUint16(6, 20, true);
            chv.setUint16(8, 0x0800, true);
            chv.setUint16(10, 0, true);
            chv.setUint16(12, time, true);
            chv.setUint16(14, dosDate, true);
            chv.setUint32(16, crc, true);
            chv.setUint32(20, data.length, true);
            chv.setUint32(24, data.length, true);
            chv.setUint16(28, nameBytes.length, true);
            chv.setUint16(30, 0, true);
            chv.setUint16(32, 0, true);
            chv.setUint16(34, 0, true);
            chv.setUint16(36, 0, true);
            chv.setUint32(38, 0, true);
            chv.setUint32(42, offset, true);
            ch.set(nameBytes, 46);

            centralParts.push(ch);
            offset += lh.length + data.length;
        }

        let centralSize = 0;
        for (const p of centralParts) centralSize += p.length;

        // End of central directory (22 bytes)
        const eocd = new Uint8Array(22);
        const ev = new DataView(eocd.buffer);
        ev.setUint32(0, 0x06054B50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, files.length, true);
        ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
    }

    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    function canvasToBytes(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (!blob) {
                    reject(new Error('Could not encode PNG'));
                    return;
                }
                blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
            }, 'image/png');
        });
    }

    const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

    async function exportAllDevicesZip(slug, onProgress) {
        const targets = ['phone', 'tablet', 'desktop', 'square'];
        const prevDevice = state.device;
        const files = [];
        const safeSlug = (slug || 'khatt').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'khatt';

        try {
            for (let i = 0; i < targets.length; i++) {
                const id = targets[i];
                const spec = DEVICES[id];
                if (!spec) continue;
                if (typeof onProgress === 'function') onProgress(`Rendering ${spec.label} (${i + 1}/${targets.length})…`);
                await yieldFrame();

                const canvas = document.createElement('canvas');
                state.device = id;
                renderWallpaperToCanvas(canvas, spec.width, spec.height, 1, false, false, {
                    recordCrossings: false,
                    includeGuides: false,
                });
                const bytes = await canvasToBytes(canvas);
                files.push({
                    name: `${safeSlug}-${id}-${spec.width}x${spec.height}.png`,
                    data: bytes,
                });
            }
        } finally {
            state.device = prevDevice;
        }

        if (typeof onProgress === 'function') onProgress('Packaging ZIP…');
        await yieldFrame();
        const zipBlob = buildZipBlob(files);
        const filename = `${safeSlug}-khatt-wallpaper-pack.zip`;
        triggerDownload(zipBlob, filename);
        return { filename, count: files.length, size: zipBlob.size };
    }

    function pickVideoMime() {
        if (typeof MediaRecorder === 'undefined') return '';
        const candidates = [
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
        ];
        for (const mime of candidates) {
            if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime)) return mime;
        }
        return '';
    }

    function exportMotionVideo(preset, durationSec, onProgress) {
        return new Promise((resolve, reject) => {
            const mime = pickVideoMime();
            if (!mime) {
                reject(new Error('Video recording (MediaRecorder WebM) is not supported in this browser.'));
                return;
            }
            const spec = DEVICES[state.device] || DEVICES.phone;
            const aspect = spec.width / spec.height;
            const shortMax = 720;
            let W = aspect >= 1 ? Math.round(shortMax * aspect) : shortMax;
            let H = aspect >= 1 ? shortMax : Math.round(shortMax / aspect);
            // Force even dimensions for VP8/VP9 encoders
            W = Math.min(1920, W + (W % 2));
            H = Math.min(1920, H + (H % 2));

            const canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = H;
            const stream = canvas.captureStream(30);
            const recorder = new MediaRecorder(stream, {
                mimeType: mime,
                videoBitsPerSecond: 6_000_000,
            });
            const chunks = [];
            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunks.push(e.data);
            };
            recorder.onerror = (e) => reject(e.error || new Error('Video recording failed'));

            const activePreset = preset && preset !== 'none' ? preset : 'shimmer-foil';
            const totalMs = Math.max(1500, (durationSec || 4) * 1000);
            const slug = (state.enText || 'khatt').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'khatt';
            const filename = `${slug}-${state.device}-${activePreset}.webm`;

            recorder.onstop = () => {
                stream.getTracks().forEach((tr) => tr.stop());
                const blob = new Blob(chunks, { type: mime.split(';')[0] });
                triggerDownload(blob, filename);
                resolve({ filename, size: blob.size });
            };

            const drawFrame = (t) => {
                renderWallpaperToCanvas(canvas, W, H, 1, false, false, {
                    recordCrossings: false,
                    includeGuides: false,
                    anim: { preset: activePreset, t },
                });
            };

            drawFrame(0);
            recorder.start();
            const start = performance.now();

            const tick = (now) => {
                const elapsed = now - start;
                const t = Math.min(1, elapsed / totalMs);
                drawFrame(t);
                if (typeof onProgress === 'function') {
                    onProgress(`Recording ${Math.round(t * 100)}%`);
                }
                if (elapsed < totalMs) {
                    requestAnimationFrame(tick);
                } else {
                    recorder.stop();
                }
            };
            requestAnimationFrame(tick);
        });
    }

    window.KhattExporter = {
        crc32,
        buildZipBlob,
        exportAllDevicesZip,
        exportMotionVideo,
        supportsVideoExport: () => Boolean(pickVideoMime()),
    };
})();
