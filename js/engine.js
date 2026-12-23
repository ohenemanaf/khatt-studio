// Khatt Studio — Calligraphy, Validation & 3-Layer Weave Rendering Engine
// Depends on globals defined in js/data.js.

// 5. Kashida (Tatweel ـ) Calligraphic Elongation Engine
const NON_LEFT_JOINING = new Set([
    'ا', 'أ', 'إ', 'آ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ى', 'ء',
]);

function applyKashida(arabicText, percent) {
    const clean = (arabicText || '').replace(/ـ+/g, '').trim();
    // Sacred content (99 Names, Quranic verses) is never stretched
    if (state.pack === 'names99' || state.pack === 'verses') return clean;
    const count = Math.round((percent / 100) * 9);
    if (!clean || count <= 0) return clean;

    return clean
        .split(/\s+/)
        .map((word) => {
            const chars = Array.from(word);
            const validJoints = [];
            for (let i = 0; i < chars.length - 1; i++) {
                const curr = chars[i];
                const next = chars[i + 1];
                if (/[\u0621-\u064A]/.test(curr) && /[\u0621-\u064A]/.test(next) && !NON_LEFT_JOINING.has(curr)) {
                    validJoints.push(i);
                }
            }
            if (validJoints.length === 0) return word;

            const mainJoint = validJoints[0];
            const secondJoint = validJoints.length > 1 ? validJoints[validJoints.length - 1] : -1;
            const mainLen = secondJoint !== -1 ? Math.ceil(count * 0.68) : count;
            const secondLen = secondJoint !== -1 ? Math.floor(count * 0.32) : 0;

            let result = '';
            for (let i = 0; i < chars.length; i++) {
                result += chars[i];
                if (i === mainJoint && mainLen > 0) result += 'ـ'.repeat(mainLen);
                else if (i === secondJoint && secondLen > 0) result += 'ـ'.repeat(secondLen);
            }
            return result;
        })
        .join(' ');
}

// 6. Smart Arabic Name & Word Validator
function analyzeInput(rawInput) {
    const trimmed = (rawInput || '').trim();
    if (!trimmed) {
        return {
            arabic: '',
            status: 'phonetic',
            pill: 'Enter a Name',
            meaning: 'Type any English or Arabic name',
        };
    }

    // Direct Arabic script check
    if (/[\u0600-\u06FF]/.test(trimmed)) {
        const base = trimmed.replace(/ـ+/g, '');
        const hit = Object.values(ARABIC_DICT).find((item) => item.ar === base);
        return {
            arabic: base,
            status: 'verified',
            pill: hit ? `Verified Arabic Name • ${hit.meaning.split(',')[0]}` : 'Direct Arabic Script',
            meaning: hit ? hit.meaning : 'Custom Arabic calligraphy text',
        };
    }

    const cleanEn = trimmed.toLowerCase().replace(/[^a-z\s'-]/g, '').trim();
    const firstWord = cleanEn.split(/\s+/)[0];

    if (ARABIC_DICT[cleanEn]) {
        const entry = ARABIC_DICT[cleanEn];
        return {
            arabic: entry.ar,
            status: 'verified',
            pill: `Verified Arabic Name • ${entry.meaning.split(',')[0]}`,
            meaning: entry.meaning,
        };
    }

    if (ARABIC_DICT[firstWord] && cleanEn.split(/\s+/).length === 1) {
        const entry = ARABIC_DICT[firstWord];
        return {
            arabic: entry.ar,
            status: 'verified',
            pill: `Verified Arabic Name • ${entry.meaning.split(',')[0]}`,
            meaning: entry.meaning,
        };
    }

    const phoneticAr = transliteratePhonetic(cleanEn);
    const looksNonArabic =
        NON_ARABIC_WORDS.has(firstWord) ||
        /(.)\1\1/.test(cleanEn) ||
        /^[^aeiouy]{4,}$/i.test(firstWord);

    if (looksNonArabic) {
        return {
            arabic: phoneticAr,
            status: 'warning',
            pill: 'Non-Arabic word — phonetic script preview',
            meaning: 'Not in Arabic name dictionary • Edit Arabic field directly if needed',
        };
    }

    return {
        arabic: phoneticAr,
        status: 'phonetic',
        pill: 'Phonetic Name Script',
        meaning: 'Phonetic Arabic transliteration • Editable below',
    };
}

function transliteratePhonetic(text) {
    return text
        .split(/\s+/)
        .map((word) => {
            if (!word) return '';
            if (ARABIC_DICT[word]) return ARABIC_DICT[word].ar;
            let res = '';
            let i = 0;
            if (word.startsWith('aa')) {
                res += 'آ';
                i = 2;
            } else if ('aei'.includes(word[0])) {
                res += 'إ';
                i = 1;
            } else if ('ou'.includes(word[0])) {
                res += 'أو';
                i = 1;
            }

            const digraphs = {
                sh: 'ش', ch: 'تش', th: 'ث', kh: 'خ', gh: 'غ', dh: 'ذ', ph: 'ف',
                ee: 'ي', oo: 'و', ou: 'و', ai: 'اي', ay: 'اي', ah: 'ة',
            };
            const singles = {
                b: 'ب', c: 'ك', d: 'د', f: 'ف', g: 'ج', h: 'ه', j: 'ج', k: 'ك',
                l: 'ل', m: 'م', n: 'ن', p: 'ب', q: 'ق', r: 'ر', s: 'س', t: 'ت',
                v: 'ف', w: 'و', x: 'كس', y: 'ي', z: 'ز', a: 'ا', e: '', i: 'ي', o: 'و', u: 'و',
            };

            while (i < word.length) {
                if (i > 0 && word[i] === word[i - 1] && !'eo'.includes(word[i])) {
                    i += 1;
                    continue;
                }
                const pair = word.slice(i, i + 2);
                if (digraphs[pair]) {
                    res += pair === 'ah' && i + 2 === word.length ? 'ة' : digraphs[pair];
                    i += 2;
                    continue;
                }
                const ch = word[i];
                if (ch === 'a' && i === word.length - 1) res += 'ا';
                else if (singles[ch] !== undefined) res += singles[ch];
                i += 1;
            }
            return res || word;
        })
        .join(' ');
}

// 7. High-DPI Canvas Rendering Engine (3-Layer Z-Depth Compositing)
function hexToRgb(hex) {
    const clean = (hex || '#ffffff').replace('#', '');
    const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16) || 0;
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r, g, b) {
    return '#' + [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
}

// Copy compact, disconnected Arabic components (dots and detached marks) from
// the shaped glyph run to a dedicated foreground canvas before weaving.
function extractArabicMarks(sourceCtx, targetCanvas, fontSize, bounds) {
    const x = Math.max(0, Math.floor(bounds.x));
    const y = Math.max(0, Math.floor(bounds.y));
    const width = Math.min(sourceCtx.canvas.width - x, Math.ceil(bounds.width));
    const height = Math.min(sourceCtx.canvas.height - y, Math.ceil(bounds.height));
    if (width <= 0 || height <= 0) return;
    const image = sourceCtx.getImageData(x, y, width, height);
    const pixels = image.data;
    const total = width * height;
    const visited = new Uint8Array(total);
    const stack = new Int32Array(total);
    const marks = new Uint8ClampedArray(pixels.length);
    const maxW = Math.max(4, fontSize * 0.34);
    const maxH = Math.max(4, fontSize * 0.38);
    const maxArea = Math.max(12, fontSize * fontSize * 0.075);

    for (let seed = 0; seed < total; seed++) {
        if (visited[seed] || pixels[seed * 4 + 3] < 40) continue;
        let top = 0;
        stack[top++] = seed;
        visited[seed] = 1;
        let count = 0;
        let left = width, right = 0, upper = height, lower = 0;
        while (top) {
            const pos = stack[--top];
            const px = pos % width;
            const py = (pos / width) | 0;
            count++;
            if (px < left) left = px;
            if (px > right) right = px;
            if (py < upper) upper = py;
            if (py > lower) lower = py;
            const neighbors = [px > 0 ? pos - 1 : -1, px + 1 < width ? pos + 1 : -1,
                py > 0 ? pos - width : -1, py + 1 < height ? pos + width : -1];
            for (const next of neighbors) {
                if (next >= 0 && !visited[next] && pixels[next * 4 + 3] >= 40) {
                    visited[next] = 1;
                    stack[top++] = next;
                }
            }
        }
        const componentW = right - left + 1;
        const componentH = lower - upper + 1;
        if (componentW <= maxW && componentH <= maxH && count <= maxArea) {
            // Include antialiased edge pixels adjacent to each selected component.
            for (let py = Math.max(0, upper - 1); py <= Math.min(height - 1, lower + 1); py++) {
                for (let px = Math.max(0, left - 1); px <= Math.min(width - 1, right + 1); px++) {
                    const i = (py * width + px) * 4;
                    if (pixels[i + 3]) marks.set(pixels.subarray(i, i + 4), i);
                }
            }
        }
    }
    const output = targetCanvas.getContext('2d').createImageData(width, height);
    output.data.set(marks);
    targetCanvas.getContext('2d').putImageData(output, x, y);
}

function shadeHex(hex, amt) {
    const { r, g, b } = hexToRgb(hex);
    const t = amt < 0 ? 0 : 255;
    const p = Math.abs(amt);
    return rgbToHex((t - r) * p + r, (t - g) * p + g, (t - b) * p + b);
}

function formatEnglishText(text, enCase) {
    const raw = (text || '').trim();
    if (!raw) return '';
    if (enCase === 'upper') return raw.toUpperCase();
    if (enCase === 'lower') return raw.toLowerCase();
    if (enCase === 'title') {
        return raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    }
    return raw;
}

function getGrainPattern(ctx) {
    if (!window.__khattGrainCanvas) {
        const size = 160;
        const tile = document.createElement('canvas');
        tile.width = size;
        tile.height = size;
        const tctx = tile.getContext('2d');
        const img = tctx.createImageData(size, size);
        let seed = 133791;
        const rand = () => {
            seed |= 0;
            seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        for (let i = 0; i < img.data.length; i += 4) {
            const v = rand() > 0.5 ? 255 : 0;
            img.data[i] = v;
            img.data[i + 1] = v;
            img.data[i + 2] = v;
            img.data[i + 3] = Math.floor(rand() * 145);
        }
        tctx.putImageData(img, 0, 0);
        window.__khattGrainCanvas = tile;
    }
    return ctx.createPattern(window.__khattGrainCanvas, 'repeat');
}

function drawFilmGrain(ctx, W, H, amount) {
    if (!amount || amount <= 0) return;
    const pat = getGrainPattern(ctx);
    if (!pat) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, amount / 100) * 0.12;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
}

function drawBackdrop(ctx, W, H) {
    if (state.bgStyle === 'photo') {
        const img = window.__khattBgPhoto;
        if (img && img.complete && img.naturalWidth > 0) {
            const imgAspect = img.naturalWidth / img.naturalHeight;
            const canvasAspect = W / H;
            let drawW = W;
            let drawH = H;
            let dx = 0;
            let dy = 0;
            if (imgAspect > canvasAspect) {
                drawH = H;
                drawW = H * imgAspect;
                dx = (W - drawW) / 2;
            } else {
                drawW = W;
                drawH = W / imgAspect;
                dy = (H - drawH) / 2;
            }
            ctx.save();
            const blurPx = Math.max(0, (state.photoBlur || 0) * (Math.min(W, H) / 700));
            if (blurPx > 0.2 && 'filter' in ctx) {
                ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
            }
            const bleed = blurPx * 2.2;
            ctx.drawImage(img, dx - bleed, dy - bleed, drawW + bleed * 2, drawH + bleed * 2);
            ctx.restore();
            const dimAlpha = Math.max(0, Math.min(0.92, (state.photoDim ?? 35) / 100));
            if (dimAlpha > 0) {
                const rgb = hexToRgb(state.bgColor);
                ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${dimAlpha.toFixed(3)})`;
                ctx.fillRect(0, 0, W, H);
            }
            return;
        }
        // Fallback to soft radial glow if no photo uploaded yet
    }
    if (state.bgStyle === 'aurora') {
        const enRgb = hexToRgb(state.enColor);
        const arRgb = hexToRgb(state.arColor);
        ctx.fillStyle = state.bgColor;
        ctx.fillRect(0, 0, W, H);

        const maxD = Math.max(W, H);
        const orbs = [
            { x: W * 0.2, y: H * 0.18, r: maxD * 0.62, c: `rgba(${arRgb.r}, ${arRgb.g}, ${arRgb.b}, 0.22)` },
            { x: W * 0.86, y: H * 0.34, r: maxD * 0.56, c: `rgba(${enRgb.r}, ${enRgb.g}, ${enRgb.b}, 0.26)` },
            { x: W * 0.38, y: H * 0.86, r: maxD * 0.64, c: `rgba(${arRgb.r}, ${arRgb.g}, ${arRgb.b}, 0.16)` },
            { x: W * 0.78, y: H * 0.82, r: maxD * 0.45, c: `rgba(255, 255, 255, 0.14)` },
        ];
        ctx.save();
        for (const orb of orbs) {
            const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
            g.addColorStop(0, orb.c);
            g.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
        return;
    }
    if (state.bgStyle === 'velvet') {
        const g = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.04, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
        g.addColorStop(0, shadeHex(state.bgColor, 0.16));
        g.addColorStop(0.45, state.bgColor);
        g.addColorStop(1, shadeHex(state.bgColor, -0.34));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        return;
    }
    if (state.bgStyle === 'parchment') {
        const g = ctx.createRadialGradient(W * 0.48, H * 0.44, Math.min(W, H) * 0.08, W * 0.5, H * 0.5, Math.max(W, H) * 0.85);
        g.addColorStop(0, shadeHex(state.bgColor, 0.22));
        g.addColorStop(0.55, state.bgColor);
        g.addColorStop(1, shadeHex(state.bgColor, -0.22));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        // Subtle warm mottled washes & fine cotton paper fibers (deterministic)
        ctx.save();
        const dots = 56;
        for (let i = 0; i < dots; i++) {
            const s1 = Math.sin(i * 12.9898) * 43758.5453;
            const s2 = Math.sin(i * 78.233) * 19341.123;
            const rx = (s1 - Math.floor(s1)) * W;
            const ry = (s2 - Math.floor(s2)) * H;
            const rad = Math.max(W, H) * (0.04 + (i % 5) * 0.015);
            const cloud = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
            cloud.addColorStop(0, i % 2 === 0 ? 'rgba(139, 98, 42, 0.036)' : 'rgba(255, 250, 238, 0.05)');
            cloud.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = cloud;
            ctx.fillRect(rx - rad, ry - rad, rad * 2, rad * 2);
        }

        // Fine vellum fiber hatch
        ctx.strokeStyle = 'rgba(120, 84, 34, 0.025)';
        ctx.lineWidth = Math.max(0.8, W * 0.0008);
        const step = Math.max(12, Math.round(Math.min(W, H) * 0.016));
        for (let i = 0; i < 90; i++) {
            const sx = ((Math.sin(i * 41.3) * 43758.5) % 1 + 1) % 1 * W;
            const sy = ((Math.sin(i * 93.7) * 21345.9) % 1 + 1) % 1 * H;
            const len = step * (1.2 + (i % 4) * 0.5);
            const ang = (i % 2 === 0 ? 0.12 : -0.14) + ((i % 5) - 2) * 0.04;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
            ctx.stroke();
        }
        ctx.restore();
        return;
    }
    if (state.bgStyle === 'radial') {
        const g = ctx.createRadialGradient(W * 0.5, H * 0.3, Math.min(W, H) * 0.08, W * 0.5, H * 0.55, Math.max(W, H) * 0.8);
        g.addColorStop(0, shadeHex(state.bgColor, 0.18));
        g.addColorStop(1, shadeHex(state.bgColor, -0.12));
        ctx.fillStyle = g;
    } else if (state.bgStyle === 'linear') {
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, shadeHex(state.bgColor, 0.14));
        g.addColorStop(0.55, state.bgColor);
        g.addColorStop(1, shadeHex(state.bgColor, -0.16));
        ctx.fillStyle = g;
    } else {
        ctx.fillStyle = state.bgColor;
    }
    ctx.fillRect(0, 0, W, H);
}

function getArabicInkFill(ctx, arCx, arCy, spanW, arSize) {
    const stops = window.INK_STYLES?.[state.arInkStyle];
    if (stops && stops.length) {
        const g = ctx.createLinearGradient(arCx - spanW * 0.45, arCy - arSize * 0.7, arCx + spanW * 0.45, arCy + arSize * 0.7);
        for (const [offset, color] of stops) g.addColorStop(offset, color);
        return g;
    }
    return state.arColor;
}

function getPatternStroke(bgLum, baseLight = 0.048, baseDark = 0.07) {
    const opacityMult = ((state.patternOpacity ?? 45) / 45);
    const alpha = Math.max(0.015, Math.min(0.32, (bgLum > 0.55 ? baseLight : baseDark) * opacityMult));
    return bgLum > 0.55 ? `rgba(15, 23, 42, ${alpha.toFixed(3)})` : `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
}

function getPatternScaleMult() {
    return Math.max(0.6, Math.min(1.6, (state.patternScale ?? 100) / 100));
}

function drawArabesquePattern(ctx, W, H, bgLum) {
    const tile = Math.max(70, Math.round(Math.min(W, H) * 0.16 * getPatternScaleMult()));
    const half = tile / 2;
    const outerR = half * 0.56;
    const innerR = outerR * 0.42;
    ctx.save();
    ctx.strokeStyle = getPatternStroke(bgLum, 0.048, 0.07);
    ctx.lineWidth = Math.max(1.2, W * 0.0014);

    for (let y = -tile; y < H + tile; y += tile) {
        for (let x = -tile; x < W + tile; x += tile) {
            const cx = x + half;
            const cy = y + half;

            // 8-pointed Khatam rosette star
            ctx.beginPath();
            for (let i = 0; i < 16; i++) {
                const ang = (i * Math.PI) / 8;
                const rad = i % 2 === 0 ? outerR : innerR;
                const px = cx + Math.cos(ang) * rad;
                const py = cy + Math.sin(ang) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();

            // Inner jewel circle
            ctx.beginPath();
            ctx.arc(cx, cy, innerR * 0.48, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawZelligePattern(ctx, W, H, bgLum) {
    const tile = Math.max(72, Math.round(Math.min(W, H) * 0.15 * getPatternScaleMult()));
    const half = tile / 2;
    const r = half * 0.62;
    ctx.save();
    ctx.strokeStyle = getPatternStroke(bgLum, 0.055, 0.078);
    ctx.lineWidth = Math.max(1.2, W * 0.0014);

    for (let y = -tile; y < H + tile; y += tile) {
        for (let x = -tile; x < W + tile; x += tile) {
            const cx = x + half;
            const cy = y + half;

            // Two interlocking squares forming Moroccan Rub el Hizb star
            ctx.beginPath();
            ctx.rect(cx - r * 0.72, cy - r * 0.72, r * 1.44, r * 1.44);
            ctx.stroke();

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(Math.PI / 4);
            ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
            ctx.restore();

            // Corner cross connectors
            ctx.beginPath();
            ctx.moveTo(x, cy);
            ctx.lineTo(cx - r, cy);
            ctx.moveTo(cx + r, cy);
            ctx.lineTo(x + tile, cy);
            ctx.moveTo(cx, y);
            ctx.lineTo(cx, cy - r);
            ctx.moveTo(cx, cy + r);
            ctx.lineTo(cx, y + tile);
            ctx.stroke();

            // Inner diamond jewel
            ctx.beginPath();
            ctx.moveTo(cx, cy - r * 0.34);
            ctx.lineTo(cx + r * 0.34, cy);
            ctx.lineTo(cx, cy + r * 0.34);
            ctx.lineTo(cx - r * 0.34, cy);
            ctx.closePath();
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawGirihPattern(ctx, W, H, bgLum) {
    const r = Math.max(36, Math.round(Math.min(W, H) * 0.075 * getPatternScaleMult()));
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    ctx.save();
    ctx.strokeStyle = getPatternStroke(bgLum, 0.052, 0.075);
    ctx.lineWidth = Math.max(1.15, W * 0.0013);

    for (let col = -1; col * dx < W + dx * 2; col++) {
        for (let row = -1; row * dy < H + dy * 2; row++) {
            const cx = col * dx;
            const cy = row * dy + (Math.abs(col) % 2 === 1 ? dy / 2 : 0);

            // Outer hexagon
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI) / 3;
                const px = cx + Math.cos(a) * r;
                const py = cy + Math.sin(a) * r;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();

            // Inner 6-point hexagram lines
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const a1 = (i * Math.PI) / 3;
                const a2 = ((i + 2) * Math.PI) / 3;
                ctx.moveTo(cx + Math.cos(a1) * r * 0.56, cy + Math.sin(a1) * r * 0.56);
                ctx.lineTo(cx + Math.cos(a2) * r * 0.56, cy + Math.sin(a2) * r * 0.56);
            }
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawIslamicPattern(ctx, W, H, bgLum) {
    const tile = Math.max(68, Math.round(Math.min(W, H) * 0.13 * getPatternScaleMult()));
    const half = tile / 2;
    const r = half * 0.42;
    ctx.save();
    ctx.strokeStyle = getPatternStroke(bgLum, 0.045, 0.065);
    ctx.lineWidth = Math.max(1.5, W * 0.0016);

    for (let y = -tile; y < H + tile; y += tile) {
        for (let x = -tile; x < W + tile; x += tile) {
            const cx = x + half;
            const cy = y + half;

            ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(Math.PI / 4);
            ctx.strokeRect(-r, -r, r * 2, r * 2);
            ctx.restore();

            ctx.beginPath();
            ctx.arc(cx, cy, half * 0.82, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawStarPattern(ctx, W, H, bgLum) {
    const tile = Math.max(76, Math.round(Math.min(W, H) * 0.17 * getPatternScaleMult()));
    const strokeCol = getPatternStroke(bgLum, 0.05, 0.07);
    const fillCol = getPatternStroke(bgLum, 0.035, 0.05);
    ctx.save();
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = fillCol;
    ctx.lineWidth = Math.max(1.2, W * 0.0012);

    for (let y = -tile; y < H + tile; y += tile) {
        for (let x = -tile; x < W + tile; x += tile) {
            const cx = x + tile / 2 + (Math.abs(Math.floor(y / tile)) % 2 === 1 ? tile / 2 : 0);
            const cy = y + tile / 2;
            const r = tile * 0.16;

            ctx.beginPath();
            ctx.moveTo(cx, cy - r);
            ctx.lineTo(cx + r * 0.08, cy - r * 0.08);
            ctx.lineTo(cx + r, cy);
            ctx.lineTo(cx + r * 0.08, cy + r * 0.08);
            ctx.lineTo(cx, cy + r);
            ctx.lineTo(cx - r * 0.08, cy + r * 0.08);
            ctx.lineTo(cx - r, cy);
            ctx.lineTo(cx - r * 0.08, cy - r * 0.08);
            ctx.closePath();
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

function drawOrnamentalFrame(ctx, W, H, bgLum) {
    if (state.frame === 'none') return;
    const rgb = hexToRgb(state.arColor);
    const baseStroke = bgLum > 0.55
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.24)`
        : 'rgba(255, 255, 255, 0.24)';
    const softStroke = bgLum > 0.55
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`
        : 'rgba(255, 255, 255, 0.12)';
    const margin = Math.round(Math.min(W, H) * 0.055);
    const lw = Math.max(1.2, Math.min(W, H) * 0.0022);

    ctx.save();
    ctx.strokeStyle = baseStroke;
    ctx.lineWidth = lw;

    if (state.frame === 'hairline') {
        const inset = margin;
        const inner = inset + Math.max(8, Math.round(Math.min(W, H) * 0.014));
        ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
        ctx.strokeStyle = softStroke;
        ctx.lineWidth = lw * 0.75;
        ctx.strokeRect(inner, inner, W - inner * 2, H - inner * 2);

        // Corner diamond accents
        const d = Math.max(4, Math.round(Math.min(W, H) * 0.01));
        ctx.fillStyle = baseStroke;
        [
            [inset, inset],
            [W - inset, inset],
            [inset, H - inset],
            [W - inset, H - inset],
        ].forEach(([cx, cy]) => {
            ctx.beginPath();
            ctx.moveTo(cx, cy - d);
            ctx.lineTo(cx + d, cy);
            ctx.lineTo(cx, cy + d);
            ctx.lineTo(cx - d, cy);
            ctx.closePath();
            ctx.fill();
        });
    } else if (state.frame === 'double-arch') {
        const left = margin;
        const right = W - margin;
        const bottom = H - margin;
        const top = margin;
        const archW = right - left;
        const archR = Math.min(archW * 0.5, (bottom - top) * 0.28);
        const shoulderY = top + archR * 1.18;

        const traceArch = (pad) => {
            const l = left + pad;
            const r = right - pad;
            const b = bottom - pad;
            const t = top + pad;
            const sy = shoulderY + pad * 0.6;
            const mid = W / 2;
            ctx.beginPath();
            ctx.moveTo(l, b);
            ctx.lineTo(l, sy);
            ctx.quadraticCurveTo(l, t + (sy - t) * 0.28, mid, t);
            ctx.quadraticCurveTo(r, t + (sy - t) * 0.28, r, sy);
            ctx.lineTo(r, b);
            ctx.closePath();
        };

        traceArch(0);
        ctx.stroke();
        ctx.strokeStyle = softStroke;
        ctx.lineWidth = lw * 0.75;
        traceArch(Math.max(10, Math.round(Math.min(W, H) * 0.016)));
        ctx.stroke();

        // Subtle apex finial diamond at the top of the Mihrab arch
        const d = Math.max(4, Math.round(Math.min(W, H) * 0.01));
        ctx.fillStyle = baseStroke;
        ctx.beginPath();
        ctx.moveTo(W / 2, top - d * 1.4);
        ctx.lineTo(W / 2 + d, top);
        ctx.lineTo(W / 2, top + d * 1.4);
        ctx.lineTo(W / 2 - d, top);
        ctx.closePath();
        ctx.fill();
    } else if (state.frame === 'corners') {
        const inset = margin;
        const arm = Math.max(24, Math.round(Math.min(W, H) * 0.095));
        const inner = inset + Math.max(7, Math.round(Math.min(W, H) * 0.012));
        const d = Math.max(3.5, Math.round(Math.min(W, H) * 0.008));

        const drawCorner = (cx, cy, dx, dy) => {
            ctx.strokeStyle = baseStroke;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(cx + dx * arm, cy);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx, cy + dy * arm);
            ctx.stroke();

            ctx.strokeStyle = softStroke;
            ctx.lineWidth = lw * 0.75;
            ctx.beginPath();
            ctx.moveTo(cx + dx * (arm * 0.72), cy + dy * (inner - inset));
            ctx.lineTo(cx + dx * (inner - inset), cy + dy * (inner - inset));
            ctx.lineTo(cx + dx * (inner - inset), cy + dy * (arm * 0.72));
            ctx.stroke();

            ctx.fillStyle = baseStroke;
            ctx.beginPath();
            ctx.moveTo(cx, cy - d);
            ctx.lineTo(cx + d, cy);
            ctx.lineTo(cx, cy + d);
            ctx.lineTo(cx - d, cy);
            ctx.closePath();
            ctx.fill();
        };

        drawCorner(inset, inset, 1, 1);
        drawCorner(W - inset, inset, -1, 1);
        drawCorner(inset, H - inset, 1, -1);
        drawCorner(W - inset, H - inset, -1, -1);
    } else if (state.frame === 'manuscript') {
        const inset = margin;
        const inner = inset + Math.max(9, Math.round(Math.min(W, H) * 0.015));
        const inner2 = inner + Math.max(5, Math.round(Math.min(W, H) * 0.008));

        ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
        ctx.strokeStyle = softStroke;
        ctx.lineWidth = lw * 0.7;
        ctx.strokeRect(inner, inner, W - inner * 2, H - inner * 2);
        ctx.strokeStyle = baseStroke;
        ctx.lineWidth = lw * 0.9;
        ctx.strokeRect(inner2, inner2, W - inner2 * 2, H - inner2 * 2);

        // Top & bottom Shamsa diamond-lotus medallions
        const medR = Math.max(10, Math.round(Math.min(W, H) * 0.022));
        const drawMedallion = (mx, my) => {
            ctx.save();
            ctx.translate(mx, my);
            ctx.fillStyle = state.bgColor;
            ctx.beginPath();
            ctx.arc(0, 0, medR * 0.95, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = baseStroke;
            ctx.lineWidth = lw * 0.9;
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                const rad = i % 2 === 0 ? medR * 1.15 : medR * 0.56;
                const px = Math.cos(a) * rad;
                const py = Math.sin(a) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.fillStyle = baseStroke;
            ctx.beginPath();
            ctx.arc(0, 0, medR * 0.22, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };
        drawMedallion(W / 2, inner);
        drawMedallion(W / 2, H - inner);
    }

    ctx.restore();
}

function wrapTextLines(ctx, text, maxWidth) {
    const words = (text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
        const next = `${current} ${words[i]}`;
        if (ctx.measureText(next).width <= maxWidth) {
            current = next;
        } else {
            lines.push(current);
            current = words[i];
        }
    }
    lines.push(current);
    return lines;
}

function getAutoSubtitle() {
    if (state.pack === 'verses' && state.packMeta) {
        const ref = state.packMeta.label.replace('Quran ', '');
        return `${state.packMeta.meaning} — Quran ${ref}`;
    }
    if (state.packMeta && state.packMeta.meaning) {
        return state.packMeta.meaning;
    }
    const analysis = analyzeInput(state.enText);
    if (analysis.status === 'verified' && analysis.meaning) {
        return analysis.meaning;
    }
    return '';
}

function drawSubtitle(ctx, cx, startY, maxWidth, W, H, bgLum) {
    const text = (state.subtitleCustom ? state.subtitleText : getAutoSubtitle()).trim();
    if (!text) return;

    const fontSize = Math.max(11, Math.round(Math.min(W, H) * 0.025));
    const lineH = fontSize * 1.45;
    ctx.save();
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const rgb = hexToRgb(state.arColor);
    ctx.fillStyle = bgLum > 0.55
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.72)`
        : 'rgba(255, 255, 255, 0.78)';

    const lines = wrapTextLines(ctx, text, maxWidth).slice(0, 3);

    // Subtle ornamental rule above subtitle
    const ruleW = Math.min(maxWidth * 0.22, fontSize * 3.8);
    ctx.strokeStyle = bgLum > 0.55
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.28)`
        : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1, fontSize * 0.06);
    ctx.beginPath();
    ctx.moveTo(cx - ruleW / 2, startY - fontSize * 0.9);
    ctx.lineTo(cx + ruleW / 2, startY - fontSize * 0.9);
    ctx.stroke();

    lines.forEach((line, idx) => {
        ctx.fillText(line, cx, startY + idx * lineH);
    });
    ctx.restore();
}

// Live clock + approximate Hijri (Umm al-Qura-style) date
const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];

function toArabicIndic(str) {
    return str.replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
}

function gregorianToHijri(date) {
    const localDay = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000) + 2440588;
    let L = localDay - 1948440 + 10632;
    const n = Math.floor((L - 1) / 10631);
    L = L - 10631 * n + 354;
    const j = Math.floor((10985 - L) / 5316) * Math.floor((50 * L) / 17719) + Math.floor(L / 5670) * Math.floor((43 * L) / 15238);
    L = L - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
    const month = Math.floor((24 * L) / 709);
    const day = L - Math.floor((709 * month) / 24);
    const year = 30 * n + j - 30;
    return { day: day, month: month - 1, year: year };
}

function drawLockscreenClock(ctx, W, H, bgLum) {
    if (state.device === 'square' || state.device === 'poster') return;
    const now = new Date();
    const isLandscape = W > H;
    const topY = isLandscape ? H * 0.19 : H * 0.165;
    const dateSize = Math.round(Math.min(W, H) * 0.028);
    const timeSize = Math.round(Math.min(W, H) * (state.clockStyle === 'editorial' ? 0.155 : 0.145));

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let h = now.getHours();
    const m = now.getMinutes();
    h = h % 12;
    if (h === 0) h = 12;
    const timeStr = `${h}:${String(m).padStart(2, '0')}`;

    const hij = gregorianToHijri(now);
    const dateStr = `${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]} • ${toArabicIndic(String(hij.day))} ${HIJRI_MONTHS[hij.month]} ${toArabicIndic(String(hij.year))} هـ`;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isLightBg = bgLum > 0.58;
    ctx.fillStyle = isLightBg ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.9)';

    const timeFont = state.clockStyle === 'editorial'
        ? `700 ${timeSize}px "Playfair Display", Georgia, serif`
        : state.clockStyle === 'minimal'
            ? `400 ${timeSize}px "Plus Jakarta Sans", -apple-system, sans-serif`
            : `800 ${timeSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;

    ctx.font = `600 ${dateSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillText(dateStr, W / 2, topY - timeSize * 0.68);

    ctx.font = timeFont;
    ctx.fillText(timeStr, W / 2, topY);

    // Subtle bottom iOS flashlight / camera quick-action icons on phone preview
    if (state.device === 'phone') {
        const btnR = Math.max(10, W * 0.056);
        const btnY = H * 0.905;
        const insetX = W * 0.145;
        const drawQuickCircle = (bx) => {
            ctx.beginPath();
            ctx.arc(bx, btnY, btnR, 0, Math.PI * 2);
            ctx.fillStyle = isLightBg ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)';
            ctx.fill();
            ctx.strokeStyle = isLightBg ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.25)';
            ctx.lineWidth = Math.max(1, W * 0.0025);
            ctx.stroke();
        };
        drawQuickCircle(insetX);
        drawQuickCircle(W - insetX);
    }
    ctx.restore();
}

function drawSafeZones(ctx, W, H, bgLum) {
    ctx.save();
    const color = bgLum > 0.55 ? 'rgba(3, 105, 161, 0.45)' : 'rgba(125, 211, 252, 0.55)';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, Math.min(W, H) * 0.003);
    ctx.setLineDash([6, 5]);

    const mx = W * 0.08;
    const my = H * 0.06;
    ctx.strokeRect(mx, my, W - mx * 2, H - my * 2);

    // Lockscreen clock clearance zone on phone/tablet/story
    if (state.device === 'phone' || state.device === 'story') {
        ctx.fillStyle = bgLum > 0.55 ? 'rgba(3, 105, 161, 0.06)' : 'rgba(125, 211, 252, 0.08)';
        ctx.fillRect(W * 0.12, H * 0.08, W * 0.76, H * 0.18);
        ctx.strokeRect(W * 0.12, H * 0.08, W * 0.76, H * 0.18);
    }

    // Center axis crosshairs
    ctx.strokeStyle = bgLum > 0.55 ? 'rgba(3, 105, 161, 0.22)' : 'rgba(125, 211, 252, 0.26)';
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.restore();
}

function drawSnapGuides(ctx, W, H, guides) {
    if (!guides || (!guides.snapX && !guides.snapY)) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 72, 153, 0.85)';
    ctx.lineWidth = Math.max(1.2, Math.min(W, H) * 0.004);
    ctx.setLineDash([4, 4]);
    if (guides.snapX) {
        ctx.beginPath();
        ctx.moveTo(W / 2, 0);
        ctx.lineTo(W / 2, H);
        ctx.stroke();
    }
    if (guides.snapY) {
        const cy = state.device === 'phone' ? H * 0.53 : H * 0.50;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(W, cy);
        ctx.stroke();
    }
    ctx.restore();
}

function escapeXml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
    }[ch]));
}

function buildSvgExtras(W, H, bgLum, subtitleY, maxSubW) {
    let backdrop = '';
    const bg = state.bgColor;
    if (state.bgStyle === 'radial') {
        backdrop = `<defs><radialGradient id="ks-bg-grad" cx="50%" cy="30%" r="80%"><stop offset="0%" stop-color="${shadeHex(bg, 0.18)}"/><stop offset="100%" stop-color="${shadeHex(bg, -0.12)}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#ks-bg-grad)"/>`;
    } else if (state.bgStyle === 'linear') {
        backdrop = `<defs><linearGradient id="ks-bg-grad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${shadeHex(bg, 0.14)}"/><stop offset="55%" stop-color="${bg}"/><stop offset="100%" stop-color="${shadeHex(bg, -0.16)}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#ks-bg-grad)"/>`;
    } else if (state.bgStyle === 'velvet') {
        backdrop = `<defs><radialGradient id="ks-bg-grad" cx="50%" cy="48%" r="78%"><stop offset="0%" stop-color="${shadeHex(bg, 0.16)}"/><stop offset="45%" stop-color="${bg}"/><stop offset="100%" stop-color="${shadeHex(bg, -0.34)}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#ks-bg-grad)"/>`;
    } else if (state.bgStyle === 'aurora') {
        backdrop = `<defs>
            <radialGradient id="ks-orb-1" cx="20%" cy="18%" r="60%"><stop offset="0%" stop-color="${state.arColor}" stop-opacity="0.22"/><stop offset="100%" stop-color="${bg}" stop-opacity="0"/></radialGradient>
            <radialGradient id="ks-orb-2" cx="86%" cy="34%" r="55%"><stop offset="0%" stop-color="${state.enColor}" stop-opacity="0.26"/><stop offset="100%" stop-color="${bg}" stop-opacity="0"/></radialGradient>
            <radialGradient id="ks-orb-3" cx="38%" cy="86%" r="62%"><stop offset="0%" stop-color="${state.arColor}" stop-opacity="0.16"/><stop offset="100%" stop-color="${bg}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect width="${W}" height="${H}" fill="url(#ks-orb-1)"/>
        <rect width="${W}" height="${H}" fill="url(#ks-orb-2)"/>
        <rect width="${W}" height="${H}" fill="url(#ks-orb-3)"/>`;
    } else {
        backdrop = `<rect width="${W}" height="${H}" fill="${bg}"/>`;
    }

    if (state.pattern && state.pattern !== 'none') {
        const stroke = getPatternStroke(bgLum, 0.05, 0.075);
        const lw = Math.max(1.2, W * 0.0014);
        const scaleMult = getPatternScaleMult();
        const tile = Math.max(70, Math.round(Math.min(W, H) * 0.14 * scaleMult));
        const half = tile / 2;
        const r = half * 0.48;
        let patContent = '';
        if (state.pattern === 'arabesque') {
            const outerR = half * 0.56, innerR = outerR * 0.42;
            const pts = Array.from({ length: 16 }, (_, i) => {
                const a = (i * Math.PI) / 8;
                const rad = i % 2 === 0 ? outerR : innerR;
                return `${(half + Math.cos(a) * rad).toFixed(1)},${(half + Math.sin(a) * rad).toFixed(1)}`;
            }).join(' ');
            patContent = `<polygon points="${pts}"/><circle cx="${half}" cy="${half}" r="${(innerR * 0.48).toFixed(1)}"/>`;
        } else if (state.pattern === 'stars') {
            const sr = tile * 0.16;
            patContent = `<polygon points="${half},${half - sr} ${half + sr * 0.1},${half - sr * 0.1} ${half + sr},${half} ${half + sr * 0.1},${half + sr * 0.1} ${half},${half + sr} ${half - sr * 0.1},${half + sr * 0.1} ${half - sr},${half} ${half - sr * 0.1},${half - sr * 0.1}"/>`;
        } else {
            patContent = `<rect x="${half - r}" y="${half - r}" width="${r * 2}" height="${r * 2}"/><rect x="${half - r}" y="${half - r}" width="${r * 2}" height="${r * 2}" transform="rotate(45 ${half} ${half})"/><circle cx="${half}" cy="${half}" r="${(half * 0.82).toFixed(1)}"/>`;
        }
        backdrop += `<defs><pattern id="ks-pat" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse"><g fill="none" stroke="${stroke}" stroke-width="${lw.toFixed(2)}">${patContent}</g></pattern></defs><rect width="${W}" height="${H}" fill="url(#ks-pat)"/>`;
    }

    let frame = '';
    if (state.frame && state.frame !== 'none') {
        const rgb = hexToRgb(state.arColor);
        const stroke = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.24)` : 'rgba(255,255,255,0.24)';
        const soft = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.12)` : 'rgba(255,255,255,0.12)';
        const margin = Math.round(Math.min(W, H) * 0.055);
        const lw = Math.max(1.2, Math.min(W, H) * 0.0022);
        const inner = margin + Math.max(8, Math.round(Math.min(W, H) * 0.014));
        if (state.frame === 'hairline' || state.frame === 'manuscript') {
            frame = `<g fill="none"><rect x="${margin}" y="${margin}" width="${W - margin * 2}" height="${H - margin * 2}" stroke="${stroke}" stroke-width="${lw.toFixed(2)}"/><rect x="${inner}" y="${inner}" width="${W - inner * 2}" height="${H - inner * 2}" stroke="${soft}" stroke-width="${(lw * 0.75).toFixed(2)}"/></g>`;
        } else if (state.frame === 'double-arch') {
            const left = margin, right = W - margin, bottom = H - margin, top = margin;
            const archR = Math.min((right - left) * 0.5, (bottom - top) * 0.28);
            const sy = top + archR * 1.18;
            const d = `M ${left} ${bottom} L ${left} ${sy} Q ${left} ${top + (sy - top) * 0.28} ${W / 2} ${top} Q ${right} ${top + (sy - top) * 0.28} ${right} ${sy} L ${right} ${bottom} Z`;
            frame = `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${lw.toFixed(2)}"/>`;
        } else if (state.frame === 'corners') {
            const arm = Math.max(24, Math.round(Math.min(W, H) * 0.095));
            const i = margin;
            frame = `<g fill="none" stroke="${stroke}" stroke-width="${lw.toFixed(2)}"><path d="M${i + arm} ${i}H${i}V${i + arm}"/><path d="M${W - i - arm} ${i}H${W - i}V${i + arm}"/><path d="M${i + arm} ${H - i}H${i}V${H - i - arm}"/><path d="M${W - i - arm} ${H - i}H${W - i}V${H - i - arm}"/></g>`;
        }
    }

    let subtitle = '';
    if (state.showSubtitle) {
        const text = (state.subtitleCustom ? state.subtitleText : getAutoSubtitle()).trim();
        if (text) {
            const fontSize = Math.max(11, Math.round(Math.min(W, H) * 0.025));
            const rgb = hexToRgb(state.arColor);
            const fill = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.72)` : 'rgba(255,255,255,0.78)';
            const ruleW = Math.min(maxSubW * 0.22, fontSize * 3.8);
            subtitle = `<g id="subtitle-layer"><line x1="${(W / 2 - ruleW / 2).toFixed(1)}" y1="${(subtitleY - fontSize * 0.9).toFixed(1)}" x2="${(W / 2 + ruleW / 2).toFixed(1)}" y2="${(subtitleY - fontSize * 0.9).toFixed(1)}" stroke="${fill}" stroke-opacity="0.38" stroke-width="${Math.max(1, fontSize * 0.06).toFixed(1)}"/><text x="${W / 2}" y="${subtitleY.toFixed(1)}" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-weight="600" font-size="${fontSize}" fill="${fill}">${escapeXml(text)}</text></g>`;
        }
    }

    if (state.layoutMode === 'emblem') {
        const rad = Math.min(W, H) * 0.34;
        const rgb = hexToRgb(state.arColor);
        const col = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.28)` : 'rgba(255,255,255,0.32)';
        const lw = Math.max(1.2, Math.min(W, H) * 0.0024);
        const cyM = state.device === 'phone' ? H * 0.53 : H * 0.50;
        frame += `<g id="emblem-seal" fill="none" stroke="${col}"><circle cx="${W / 2}" cy="${cyM}" r="${rad.toFixed(1)}" stroke-width="${lw.toFixed(2)}"/><circle cx="${W / 2}" cy="${cyM}" r="${(rad * 0.93).toFixed(1)}" stroke-width="${(lw * 0.65).toFixed(2)}" stroke-dasharray="6 6"/></g>`;
    }

    const eyeText = (state.eyebrowText || '').trim();
    if (eyeText) {
        const eyeSize = Math.max(10, Math.round(Math.min(W, H) * 0.02));
        const rgb = hexToRgb(state.arColor);
        const fill = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.65)` : 'rgba(255,255,255,0.75)';
        const eyeY = state.device === 'phone' ? H * 0.32 : H * 0.21;
        subtitle += `<text id="eyebrow-layer" x="${W / 2}" y="${eyeY.toFixed(1)}" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" letter-spacing="${(eyeSize * 0.22).toFixed(1)}" font-size="${eyeSize}" fill="${fill}">${escapeXml(eyeText.toUpperCase())}</text>`;
    }

    return { backdrop, frame, subtitle };
}

// WCAG 2.1 Contrast Ratio Helpers
function srgbLinear(c) {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return 0.2126 * srgbLinear(r) + 0.7152 * srgbLinear(g) + 0.0722 * srgbLinear(b);
}

function getContrastRatio(hexA, hexB) {
    const l1 = relativeLuminance(hexA);
    const l2 = relativeLuminance(hexB);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
}

function getContrastGrade(ratio) {
    if (ratio >= 7) return { grade: 'AAA', level: 'good' };
    if (ratio >= 4.5) return { grade: 'AA', level: 'good' };
    if (ratio >= 3) return { grade: 'AA Large', level: 'ok' };
    return { grade: 'Low', level: 'low' };
}
window.getContrastRatio = getContrastRatio;
window.getContrastGrade = getContrastGrade;

function easeMotion(t) {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function drawEmblemMedallion(ctx, cx, cy, rad, bgLum) {
    const rgb = hexToRgb(state.arColor);
    const stroke = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.32)` : 'rgba(255,255,255,0.34)';
    const soft = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.14)` : 'rgba(255,255,255,0.16)';
    const lw = Math.max(1.2, rad * 0.0085);

    ctx.save();
    // Soft translucent disc fill
    const g = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
    g.addColorStop(0, bgLum > 0.55 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    // Outer double seal ring
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = soft;
    ctx.lineWidth = lw * 0.7;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.94, 0, Math.PI * 2);
    ctx.stroke();

    // 16 subtle compass notches
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw * 0.75;
    for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const r0 = i % 2 === 0 ? rad * 0.92 : rad * 0.955;
        const r1 = rad * 1.025;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
    }

    // 4 cardinal diamond studs
    ctx.fillStyle = stroke;
    const d = Math.max(3, rad * 0.025);
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
        const sx = cx + Math.cos(a) * rad * 1.025;
        const sy = cy + Math.sin(a) * rad * 1.025;
        ctx.beginPath();
        ctx.moveTo(sx, sy - d);
        ctx.lineTo(sx + d, sy);
        ctx.lineTo(sx, sy + d);
        ctx.lineTo(sx - d, sy);
        ctx.closePath();
        ctx.fill();
    });
    ctx.restore();
}

function drawFlourish(ctx, cx, cy, spanW, blockH, W, H, bgLum, layer = 'front') {
    const mode = state.flourish || 'none';
    if (mode === 'none') return;
    const rgb = hexToRgb(state.arColor);
    const col = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)` : 'rgba(255,255,255,0.38)';
    const soft = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.16)` : 'rgba(255,255,255,0.18)';
    const lw = Math.max(1.1, Math.min(W, H) * 0.0024);

    if (mode === 'shamsa-halo') {
        if (layer !== 'back') return;
        const rOuter = Math.max(spanW, blockH) * 0.62;
        const rInner = rOuter * 0.72;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = soft;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i < 32; i++) {
            const a = (i * Math.PI) / 16;
            const r = i % 2 === 0 ? rOuter : rInner;
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, rInner * 0.86, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
    }

    if (layer !== 'front') return;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = lw;

    if (mode === 'diamond-rule') {
        const halfRule = Math.min(W * 0.28, Math.max(40, spanW * 0.36));
        const d = Math.max(3, lw * 2.2);
        const yTop = cy - blockH * 0.56 - Math.max(14, H * 0.02);
        const yBot = cy + blockH * 0.56 + Math.max(14, H * 0.02);
        [yTop, yBot].forEach((y) => {
            ctx.beginPath();
            ctx.moveTo(cx - halfRule, y);
            ctx.lineTo(cx - d * 2.2, y);
            ctx.moveTo(cx + d * 2.2, y);
            ctx.lineTo(cx + halfRule, y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx, y - d);
            ctx.lineTo(cx + d, y);
            ctx.lineTo(cx, y + d);
            ctx.lineTo(cx - d, y);
            ctx.closePath();
            ctx.fill();
        });
    } else if (mode === 'crescent-star') {
        const r = Math.max(10, Math.min(W, H) * 0.036);
        const oy = cy - blockH * 0.62 - r * 1.3;
        ctx.save();
        ctx.translate(cx, oy);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0.35 * Math.PI, 1.75 * Math.PI, false);
        ctx.arc(r * 0.32, -r * 0.08, r * 0.78, 1.68 * Math.PI, 0.42 * Math.PI, true);
        ctx.closePath();
        ctx.fill();
        // Tiny 8-point star beside crescent
        const sx = r * 0.68;
        const sy = -r * 0.36;
        const sr = r * 0.28;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            const rad = i % 2 === 0 ? sr : sr * 0.38;
            if (i === 0) ctx.moveTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
            else ctx.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    } else if (mode === 'brackets') {
        const padX = Math.min(W * 0.43, spanW * 0.54 + Math.max(18, W * 0.025));
        const halfH = Math.min(H * 0.24, Math.max(28, blockH * 0.48));
        const tick = Math.max(10, halfH * 0.22);
        const d = Math.max(2.5, lw * 1.8);
        [-1, 1].forEach((dir) => {
            const x = cx + dir * padX;
            ctx.beginPath();
            ctx.moveTo(x - dir * tick, cy - halfH);
            ctx.lineTo(x, cy - halfH);
            ctx.lineTo(x, cy + halfH);
            ctx.lineTo(x - dir * tick, cy + halfH);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x, cy - d);
            ctx.lineTo(x + dir * d, cy);
            ctx.lineTo(x, cy + d);
            ctx.lineTo(x - dir * d, cy);
            ctx.closePath();
            ctx.fill();
        });
    }
    ctx.restore();
}

function drawEyebrow(ctx, cx, y, maxWidth, W, H, bgLum) {
    const raw = (state.eyebrowText || '').trim();
    if (!raw) return;
    const text = raw.toUpperCase();
    const fontSize = Math.max(10, Math.round(Math.min(W, H) * 0.021));
    const rgb = hexToRgb(state.arColor);
    ctx.save();
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.65)` : 'rgba(255,255,255,0.74)';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(fontSize * 0.24).toFixed(1)}px`;
    const clipped = text.slice(0, 60);
    ctx.fillText(clipped, cx, y, maxWidth);
    ctx.restore();
}

function drawMotionShimmer(ctx, W, H, t) {
    const pos = -0.35 + t * 1.7;
    const cx = pos * W;
    const band = Math.max(W, H) * 0.22;
    const g = ctx.createLinearGradient(cx - band, 0, cx + band, H * 0.45);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.06)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
}

/**
 * Renders the bilingual wallpaper onto any HTML5 Canvas at exact logical dimensions (W x H)
 * with high-DPI supersampling, multi-layout compositor, flourishes, and optional motion frame.
 */
function renderWallpaperToCanvas(canvas, logicalW, logicalH, renderScale, includeClock, transparent = false, options = null) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pixelW = Math.max(1, Math.round(logicalW * renderScale));
    const pixelH = Math.max(1, Math.round(logicalH * renderScale));

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
    }

    const skipVector = Boolean(options?.skipVector);
    const recordCrossings = options?.recordCrossings !== false;
    const includeGuides = Boolean(options?.includeGuides);
    const snapGuides = options?.snapGuides || null;
    const anim = options?.anim || null;
    const tAnim = anim ? Math.max(0, Math.min(1, anim.t)) : 0;
    const isRise = Boolean(anim && anim.preset === 'kinetic-rise');
    const isShimmer = Boolean(anim && (anim.preset === 'shimmer-foil' || anim.preset === 'ink-reveal'));
    const riseProgress = isRise ? easeMotion(Math.min(1, tAnim / 0.55)) : 1;

    ctx.save();
    ctx.scale(renderScale, renderScale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const W = logicalW;
    const H = logicalH;

    if (recordCrossings) window.__khattFallbackCrossings = [];

    let bgLum = 0.85;
    if (transparent) {
        ctx.clearRect(0, 0, W, H);
    } else {
        drawBackdrop(ctx, W, H);
        const rgb = hexToRgb(state.bgColor);
        bgLum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;

        if (state.pattern === 'geometric') drawIslamicPattern(ctx, W, H, bgLum);
        else if (state.pattern === 'stars') drawStarPattern(ctx, W, H, bgLum);
        else if (state.pattern === 'arabesque') drawArabesquePattern(ctx, W, H, bgLum);
        else if (state.pattern === 'zellige') drawZelligePattern(ctx, W, H, bgLum);
        else if (state.pattern === 'girih') drawGirihPattern(ctx, W, H, bgLum);
        drawOrnamentalFrame(ctx, W, H, bgLum);
    }

    const layoutMode = state.layoutMode || 'interlocked';
    const enStr = formatEnglishText(state.enText, state.enCase);
    const arStr = applyKashida(state.arBaseText, state.kashida);

    if (enStr || arStr) {
        const isLandscape = W > H;
        const scaleMult = state.scale / 100;
        const enSizeMult = (state.enSizeScale || 100) / 100;
        const arSizeMult = (state.arSizeScale || 100) / 100;
        const cx = W / 2;
        const cy = state.device === 'phone' ? H * 0.53 : H * 0.50;

        // Emblem seal constrains calligraphy neatly inside concentric circle
        const emblemRad = Math.min(W, H) * 0.34;
        if (layoutMode === 'emblem') {
            drawEmblemMedallion(ctx, cx, cy, emblemRad, bgLum);
        }

        const maxSpanW = layoutMode === 'emblem'
            ? emblemRad * 1.48
            : (isLandscape ? W * 0.66 : W * 0.80);

        const arOffsetXPx = W * ((state.arOffsetX || 0) / 100);
        const arOffsetYPx = H * (state.offsetY / 100);
        const arAngleRad = ((state.arAngle || 0) * Math.PI) / 180;
        const flipOffset = state.weaveFlip ? 1 : 0;
        const enOpacity = Math.max(20, Math.min(100, state.enOpacity ?? 100));
        const arGlow = Math.max(0, Math.min(100, state.arGlow ?? 0));

        // Optional kinetic rise offset
        const riseOffsetY = isRise ? (1 - riseProgress) * Math.min(W, H) * 0.08 : 0;

        // Measure & fit English typography
        const enSpec = getFontSpec(state.enFont, 'en');
        const enBaseRatio = layoutMode === 'stacked'
            ? (isLandscape ? H * 0.11 : W * 0.105)
            : layoutMode === 'vertical'
                ? (isLandscape ? H * 0.13 : W * 0.145)
                : (isLandscape ? H * 0.22 : W * 0.21);
        let enSize = Math.round(enBaseRatio * scaleMult * enSizeMult);
        const enWeight = enSpec.weight;
        const baseTracking = layoutMode === 'stacked' ? enSpec.tracking + 0.16 : enSpec.tracking;
        const letterSpacing = enSize * (baseTracking + ((state.enTracking || 0) / 100));

        const measureEnLetters = (fontSize, spacing) => {
            ctx.font = `${enWeight} ${fontSize}px "${state.enFont}", sans-serif`;
            ctx.textBaseline = 'middle';
            const chars = Array.from(enStr);
            const metrics = chars.map((ch) => ctx.measureText(ch));
            const widths = metrics.map((m) => m.width);
            const totalW = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * spacing;
            let maxAsc = fontSize * 0.36;
            let maxDesc = fontSize * 0.36;
            metrics.forEach((m, i) => {
                if (chars[i].trim()) {
                    if (typeof m.actualBoundingBoxAscent === 'number' && m.actualBoundingBoxAscent > 0) {
                        maxAsc = Math.max(maxAsc, m.actualBoundingBoxAscent);
                    }
                    if (typeof m.actualBoundingBoxDescent === 'number' && m.actualBoundingBoxDescent > 0) {
                        maxDesc = Math.max(maxDesc, m.actualBoundingBoxDescent);
                    }
                }
            });
            return { chars, widths, totalW, maxAsc, maxDesc };
        };

        let enMetrics = { chars: [], widths: [], totalW: 0, maxAsc: 0, maxDesc: 0 };
        if (enStr) {
            enMetrics = measureEnLetters(enSize, letterSpacing);
            if (layoutMode === 'vertical') {
                const maxColH = isLandscape ? H * 0.64 : H * 0.56;
                const estColH = enMetrics.chars.length * enSize * 1.02;
                if (estColH > maxColH) {
                    const ratio = maxColH / estColH;
                    enSize = Math.max(14, Math.floor(enSize * ratio));
                    enMetrics = measureEnLetters(enSize, letterSpacing * ratio);
                }
            } else if (enMetrics.totalW > maxSpanW) {
                const ratio = maxSpanW / enMetrics.totalW;
                enSize = Math.max(14, Math.floor(enSize * ratio));
                enMetrics = measureEnLetters(enSize, letterSpacing * ratio);
            }
        }

        // Measure & fit Arabic calligraphy
        const arSpec = getFontSpec(state.arFont, 'ar');
        const arWeight = arSpec.weight;
        let arSize = Math.round((
            layoutMode === 'stacked'
                ? (isLandscape ? H * 0.19 : W * 0.17) * scaleMult
                : layoutMode === 'vertical'
                    ? (isLandscape ? H * 0.21 : W * 0.19) * scaleMult
                    : (enStr ? enSize * 1.24 : (isLandscape ? H * 0.18 : W * 0.15) * scaleMult)
        ) * arSizeMult);
        let arWidth = 0;
        let arLines = arStr ? [arStr] : [];
        const maxArW = maxSpanW * (enStr && layoutMode !== 'emblem' ? 1.12 : 1.0);
        const shouldWrapAr = Boolean(arStr && (!enStr || arStr.split(/\s+/).length >= 4));

        if (arStr) {
            ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
            if (shouldWrapAr) {
                arLines = wrapTextLines(ctx, arStr, maxArW);
                const maxLines = isLandscape ? 3 : 4;
                while (arLines.length > maxLines && arSize > 18) {
                    arSize = Math.max(18, Math.floor(arSize * 0.9));
                    ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
                    arLines = wrapTextLines(ctx, arStr, maxArW);
                }
                arWidth = Math.max(...arLines.map((line) => ctx.measureText(line).width), 0);
                if (arWidth > maxArW) {
                    arSize = Math.max(16, Math.floor(arSize * (maxArW / arWidth)));
                    ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
                    arLines = wrapTextLines(ctx, arStr, maxArW);
                    arWidth = Math.max(...arLines.map((line) => ctx.measureText(line).width), 0);
                }
            } else {
                arWidth = ctx.measureText(arStr).width;
                if (arWidth > maxArW) {
                    arSize = Math.max(16, Math.floor(arSize * (maxArW / arWidth)));
                    ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
                    arWidth = ctx.measureText(arStr).width;
                }
                arLines = [arStr];
            }
        }

        const arLineHeight = arSize * 1.38;
        let arBlockH = arLines.length > 1 ? (arLines.length - 1) * arLineHeight + arSize : arSize;
        if (layoutMode === 'emblem' && arBlockH > emblemRad * 1.25) {
            const hRatio = (emblemRad * 1.25) / arBlockH;
            arSize = Math.max(16, Math.floor(arSize * hRatio));
            ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
            arWidth = Math.max(...arLines.map((line) => ctx.measureText(line).width), 0);
            arBlockH = arLines.length > 1 ? (arLines.length - 1) * (arSize * 1.38) + arSize : arSize;
        }
        const fittedArLineHeight = arSize * 1.38;

        // Determine layout centers
        const stackGap = layoutMode === 'stacked' ? Math.max(arBlockH * 0.42, enSize * 0.95) + Math.max(14, H * 0.018) : 0;
        const enCenterY = layoutMode === 'stacked' && arStr ? cy + stackGap * 0.56 : cy;
        const arCx = cx + arOffsetXPx;
        const arCy = (layoutMode === 'stacked' && enStr ? cy - stackGap * 0.54 : cy) + arOffsetYPx;

        // Build English letter boxes (horizontal or vertical spine)
        const actualSpacing = enMetrics.chars.length > 1
            ? (enMetrics.totalW - enMetrics.widths.reduce((a, b) => a + b, 0)) / (enMetrics.chars.length - 1)
            : 0;
        const letterBoxes = [];
        if (enMetrics.chars.length > 0) {
            if (layoutMode === 'vertical') {
                const nonSpace = enMetrics.chars.filter((c) => c.trim());
                const stepY = enSize * 0.96;
                const totalH = (nonSpace.length - 1) * stepY;
                let idxV = 0;
                enMetrics.chars.forEach((ch, idx) => {
                    const isSpace = !ch.trim();
                    if (isSpace) return;
                    const w = enMetrics.widths[idx];
                    const letterY = cy - totalH / 2 + idxV * stepY;
                    letterBoxes.push({
                        char: ch,
                        x: cx - w / 2,
                        centerX: cx,
                        centerY: letterY,
                        width: w,
                        height: enSize,
                        isSpace: false,
                        ordinal: idxV++,
                    });
                });
            } else {
                let cursorX = cx - enMetrics.totalW / 2;
                let letterOrdinal = 0;
                enMetrics.chars.forEach((ch, idx) => {
                    const w = enMetrics.widths[idx];
                    const isSpace = !ch.trim();
                    letterBoxes.push({
                        char: ch,
                        x: cursorX,
                        centerX: cursorX + w / 2,
                        centerY: enCenterY,
                        width: w,
                        height: enSize,
                        isSpace,
                        ordinal: isSpace ? -1 : letterOrdinal++,
                    });
                    cursorX += w + actualSpacing;
                });
            }
        }

        // Compute visual composition bounds for flourishes, eyebrow, subtitle
        const compSpanW = Math.max(arWidth, layoutMode === 'vertical' ? enSize * 1.4 : enMetrics.totalW, arSize * 2);
        const compBlockH = layoutMode === 'stacked'
            ? (arBlockH + enSize + stackGap)
            : layoutMode === 'vertical'
                ? Math.max(arBlockH, letterBoxes.length * enSize * 0.96)
                : Math.max(arBlockH, enSize * 1.1);

        // Background-layer flourish (e.g. Shamsa sunburst behind typography)
        drawFlourish(ctx, cx, cy, compSpanW, compBlockH, W, H, bgLum, 'back');

        ctx.save();
        if (isRise) {
            ctx.globalAlpha = riseProgress;
            ctx.translate(0, riseOffsetY);
        }

        const enStyle = state.enStyle || 'solid';
        const enOutlineW = Math.max(1.5, enSize * 0.048);
        const enAlpha = enOpacity / 100;

        const isInkRevealFallback = Boolean(anim && anim.preset === 'ink-reveal');
        const isBreathFallback = Boolean(anim && anim.preset === 'weave-breath');
        const fbEnAlpha = isInkRevealFallback ? enAlpha * easeMotion(tAnim / 0.28) : enAlpha;
        const fbArRevealLeft = isInkRevealFallback ? W * (1 - easeMotion((tAnim - 0.18) / 0.56)) : 0;
        const fbBreathArY = isBreathFallback ? Math.sin(tAnim * Math.PI * 2 + Math.PI / 2) * (arSize * 0.035) : 0;

        const paintEnglishChars = (targetCtx, charsToDraw, alphaOverride = fbEnAlpha) => {
            targetCtx.save();
            targetCtx.globalAlpha = alphaOverride;
            targetCtx.font = `${enWeight} ${enSize}px "${state.enFont}", sans-serif`;
            targetCtx.textAlign = 'center';
            targetCtx.textBaseline = 'middle';
            if (enStyle === 'shadow') {
                targetCtx.shadowColor = 'rgba(0, 0, 0, 0.24)';
                targetCtx.shadowBlur = Math.max(2, enSize * 0.085);
                targetCtx.shadowOffsetY = Math.max(1.5, enSize * 0.032);
            }
            if (enStyle === 'outline') {
                targetCtx.strokeStyle = state.enColor;
                targetCtx.lineWidth = enOutlineW;
                targetCtx.lineJoin = 'round';
                for (const box of charsToDraw) targetCtx.strokeText(box.char, box.centerX, box.centerY);
            } else {
                targetCtx.fillStyle = state.enColor;
                for (const box of charsToDraw) targetCtx.fillText(box.char, box.centerX, box.centerY);
            }
            targetCtx.restore();
        };

        const drawEnglishAll = () => {
            if (!letterBoxes.length) return;
            paintEnglishChars(ctx, letterBoxes);
        };

        const drawEnglishSubset = (predicate) => {
            if (!letterBoxes.length) return;
            paintEnglishChars(ctx, letterBoxes.filter((box, idx) => predicate(idx, box)));
        };

        const arInkFill = getArabicInkFill(ctx, arCx, arCy, Math.max(arWidth, enMetrics.totalW, arSize * 2), arSize);

        const drawArabic = (withKnockoutHalo) => {
            if (!arLines.length) return;
            ctx.save();
            ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.direction = 'rtl';

            if (arAngleRad !== 0) {
                ctx.translate(arCx, arCy);
                ctx.rotate(arAngleRad);
                ctx.translate(-arCx, -arCy);
            }
            if (isInkRevealFallback) {
                const prevTransform = ctx.getTransform();
                ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
                ctx.beginPath();
                ctx.rect(fbArRevealLeft, 0, Math.max(0, W - fbArRevealLeft), H);
                ctx.clip();
                ctx.setTransform(prevTransform);
            }
            if (fbBreathArY) {
                ctx.translate(0, fbBreathArY);
            }

            const firstLineY = arLines.length > 1
                ? arCy - ((arLines.length - 1) * fittedArLineHeight) / 2
                : arCy;

            if (arGlow > 0) {
                ctx.save();
                ctx.shadowColor = state.arColor;
                ctx.shadowBlur = Math.max(4, arSize * 0.34 * (arGlow / 100));
                ctx.globalAlpha = Math.min(0.8, 0.6 * (arGlow / 100));
                ctx.fillStyle = state.arColor;
                arLines.forEach((line, idx) => ctx.fillText(line, arCx, firstLineY + idx * arLineHeight));
                ctx.restore();
            }

            if (withKnockoutHalo) {
                ctx.lineJoin = 'round';
                ctx.miterLimit = 2;
                ctx.strokeStyle = transparent ? 'rgba(0,0,0,0)' : state.bgColor;
                ctx.lineWidth = Math.max(4, Math.round(arSize * 0.08));
                if (!transparent) {
                    arLines.forEach((line, idx) => ctx.strokeText(line, arCx, firstLineY + idx * arLineHeight));
                }
            }

            ctx.fillStyle = arInkFill;
            arLines.forEach((line, idx) => ctx.fillText(line, arCx, firstLineY + idx * arLineHeight));
            ctx.restore();
        };

        const contentBottomForSub = Math.max(
            enStr ? enCenterY + (layoutMode === 'vertical' ? (letterBoxes.length * enSize * 0.48) : enSize * 0.55) : -Infinity,
            arLines.length ? arCy + arBlockH * 0.52 : -Infinity
        );
        const computedSubtitleY = Math.min(
            H * (isLandscape ? 0.88 : 0.86),
            contentBottomForSub + Math.max(24, Math.min(W, H) * 0.065)
        );
        const computedMaxSubW = isLandscape ? W * 0.62 : W * 0.78;
        const svgExtras = (!skipVector && recordCrossings)
            ? buildSvgExtras(W, H, bgLum, computedSubtitleY, computedMaxSubW)
            : { backdrop: '', frame: '', subtitle: '' };

        // Stacked layout renders clean non-overlapping lockup with delicate divider
        const allowWeave = layoutMode !== 'stacked';

        // Save layout parameters for universal SVG export (knockout / arabic-front / stacked / Arabic-only)
        const svgRenderOpts = {
            W, H, cx, cy, arCx, arCy, enSize, arSize, arLines, arLineHeight: fittedArLineHeight,
            letterBoxes, enFont: state.enFont, arFont: state.arFont,
            enColor: state.enColor, arColor: state.arColor, maxArW,
            bgColor: state.bgColor,
            weaveMode: !allowWeave ? 'stacked' : state.weave,
            weaveFlip: Boolean(state.weaveFlip),
            crossingOverrides: state.crossingOverrides || null,
            arAngleRad,
            arAngleDeg: state.arAngle || 0,
            arInkStyle: state.arInkStyle || 'flat',
            enStyle,
            enOpacity,
            arGlow,
            weaveShadow: Number(state.weaveShadow || 0),
            anim,
            svgBackdropMarkup: svgExtras.backdrop,
            svgFrameMarkup: svgExtras.frame,
            svgSubtitleMarkup: svgExtras.subtitle,
        };
        if (recordCrossings) window.__khattLastRenderSvgOpts = svgRenderOpts;

        const vectorRendered = Boolean(
            allowWeave && !skipVector && enStr && arStr &&
            ['through-weave', 'alternating'].includes(state.weave) &&
            window.KhattVectorEngine?.renderWeave(ctx, svgRenderOpts)
        );

        if (vectorRendered) {
            // Composited by HarfBuzz vector engine
        } else if (!allowWeave) {
            drawEnglishAll();
            drawArabic(false);
            if (enStr && arStr) {
                const rgb = hexToRgb(state.arColor);
                const divCol = bgLum > 0.55 ? `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)` : 'rgba(255,255,255,0.38)';
                const divW = Math.min(maxSpanW * 0.36, 120);
                ctx.save();
                ctx.strokeStyle = divCol;
                ctx.fillStyle = divCol;
                ctx.lineWidth = Math.max(1, Math.min(W, H) * 0.0022);
                const dy = cy + 2;
                ctx.beginPath();
                ctx.moveTo(cx - divW, dy);
                ctx.lineTo(cx - 8, dy);
                ctx.moveTo(cx + 8, dy);
                ctx.lineTo(cx + divW, dy);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx, dy - 4);
                ctx.lineTo(cx + 4, dy);
                ctx.lineTo(cx, dy + 4);
                ctx.lineTo(cx - 4, dy);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        } else if (state.weave === 'arabic-front') {
            drawEnglishAll();
            drawArabic(false);
        } else if (state.weave === 'knockout') {
            drawEnglishAll();
            drawArabic(true);
        } else if (state.weave === 'alternating') {
            drawEnglishSubset((_, box) => !box.isSpace && !isCrossingFront(box.ordinal, flipOffset, state.crossingOverrides));
            drawArabic(false);
            drawEnglishSubset((_, box) => !box.isSpace && isCrossingFront(box.ordinal, flipOffset, state.crossingOverrides));
        } else {
            drawArabic(false);
            drawEnglishAll();
            if (enStr && arStr) {
                const arabicMask = document.createElement('canvas');
                const englishMask = document.createElement('canvas');
                const frontZone = document.createElement('canvas');
                [arabicMask, englishMask, frontZone].forEach((c) => { c.width = W; c.height = H; });
                const am = arabicMask.getContext('2d');
                const em = englishMask.getContext('2d');
                const zm = frontZone.getContext('2d');
                am.save();
                am.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
                am.textAlign = 'center'; am.textBaseline = 'middle'; am.direction = 'rtl';
                am.fillStyle = getArabicInkFill(am, arCx, arCy, Math.max(arWidth, enMetrics.totalW, arSize * 2), arSize);
                if (arAngleRad !== 0) {
                    am.translate(arCx, arCy);
                    am.rotate(arAngleRad);
                    am.translate(-arCx, -arCy);
                }
                const firstLineY = arLines.length > 1 ? arCy - ((arLines.length - 1) * arLineHeight) / 2 : arCy;
                arLines.forEach((line, idx) => am.fillText(line, arCx, firstLineY + idx * arLineHeight));
                am.restore();
                const intersectionMarks = document.createElement('canvas');
                intersectionMarks.width = W; intersectionMarks.height = H;
                extractArabicMarks(am, intersectionMarks, arSize, {
                    x: Math.max(0, arCx - Math.max(arWidth, enMetrics.totalW) / 2 - arSize),
                    y: Math.max(0, firstLineY - arSize * 1.6),
                    width: Math.min(W, Math.max(arWidth, enMetrics.totalW) + arSize * 2),
                    height: Math.min(H, arBlockH + arSize * 3.2),
                });
                em.font = `${enWeight} ${enSize}px "${state.enFont}", sans-serif`;
                em.textAlign = 'center'; em.textBaseline = 'middle';
                if (enStyle === 'outline') {
                    em.strokeStyle = '#fff';
                    em.lineWidth = enOutlineW;
                    em.lineJoin = 'round';
                    letterBoxes.forEach((box) => { if (!box.isSpace) em.strokeText(box.char, box.centerX, box.centerY); });
                } else {
                    em.fillStyle = '#fff';
                    letterBoxes.forEach((box) => { if (!box.isSpace) em.fillText(box.char, box.centerX, box.centerY); });
                }
                const overlapBoundsTop = layoutMode === 'vertical' ? 0 : Math.max(0, Math.floor(Math.min(cy - enMetrics.maxAsc, arCy - arBlockH / 2) - arSize * 0.4));
                const overlapBoundsBottom = layoutMode === 'vertical' ? H : Math.min(H, Math.ceil(Math.max(cy + enMetrics.maxDesc, arCy + arBlockH / 2) + arSize * 0.4));
                const intersectedLetters = [];
                letterBoxes.filter((box) => !box.isSpace).forEach((box) => {
                    const left = Math.max(0, Math.floor(box.x));
                    const right = Math.min(W, Math.ceil(box.x + box.width));
                    const top = overlapBoundsTop;
                    const height = overlapBoundsBottom - top;
                    if (right <= left || height <= 0) return;
                    const a = am.getImageData(left, top, right - left, height).data;
                    const e = em.getImageData(left, top, right - left, height).data;
                    const d = intersectionMarks.getContext('2d').getImageData(left, top, right - left, height).data;
                    let overlap = 0;
                    for (let p = 3; p < a.length; p += 4) {
                        if (a[p] > 80 && e[p] > 80 && d[p] < 40) overlap++;
                    }
                    if (overlap >= Math.max(8, Math.floor(arSize * enSize * 0.00012))) {
                        intersectedLetters.push(box);
                    }
                });
                intersectedLetters.sort((a, b) => b.centerX - a.centerX || a.centerY - b.centerY);
                const fallbackCrossings = [];
                intersectedLetters.forEach((box, crossingIndex) => {
                    const isFront = isCrossingFront(crossingIndex, flipOffset, state.crossingOverrides);
                    fallbackCrossings.push({ index: crossingIndex, x: box.centerX, y: box.centerY, isFront });
                    if (isFront) {
                        zm.fillStyle = '#fff';
                        zm.fillRect(box.x, layoutMode === 'vertical' ? box.centerY - enSize * 0.6 : 0, box.width, layoutMode === 'vertical' ? enSize * 1.2 : H);
                    }
                });
                if (recordCrossings) window.__khattFallbackCrossings = fallbackCrossings;
                am.globalCompositeOperation = 'destination-in';
                am.drawImage(englishMask, 0, 0);
                am.globalCompositeOperation = 'destination-in';
                am.drawImage(frontZone, 0, 0);

                if (state.weaveShadow > 0) {
                    const shAlpha = (Math.min(100, state.weaveShadow) / 100) * 0.35;
                    ctx.save();
                    ctx.shadowColor = `rgba(0,0,0,${shAlpha.toFixed(3)})`;
                    ctx.shadowBlur = Math.max(2, arSize * 0.06);
                    ctx.shadowOffsetY = Math.max(1.5, arSize * 0.02);
                    ctx.drawImage(arabicMask, 0, 0);
                    ctx.restore();
                } else {
                    ctx.drawImage(arabicMask, 0, 0);
                }
            }
        }

        // Restore detached Arabic marks on top when fallback ran
        if (!vectorRendered && arStr && arLines.length) {
            const markSource = document.createElement('canvas');
            markSource.width = W; markSource.height = H;
            const markCtx = markSource.getContext('2d');
            markCtx.save();
            markCtx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
            markCtx.textAlign = 'center'; markCtx.textBaseline = 'middle'; markCtx.direction = 'rtl';
            markCtx.fillStyle = getArabicInkFill(markCtx, arCx, arCy, Math.max(arWidth, enMetrics.totalW, arSize * 2), arSize);
            if (arAngleRad !== 0) {
                markCtx.translate(arCx, arCy);
                markCtx.rotate(arAngleRad);
                markCtx.translate(-arCx, -arCy);
            }
            const markTopY = arLines.length > 1 ? arCy - ((arLines.length - 1) * arLineHeight) / 2 : arCy;
            arLines.forEach((line, idx) => markCtx.fillText(line, arCx, markTopY + idx * arLineHeight));
            markCtx.restore();
            const markLayer = document.createElement('canvas');
            markLayer.width = W; markLayer.height = H;
            extractArabicMarks(markCtx, markLayer, arSize, {
                x: Math.max(0, arCx - Math.max(arWidth, enMetrics.totalW) / 2 - arSize),
                y: Math.max(0, markTopY - arSize * 1.6),
                width: Math.min(W, Math.max(arWidth, enMetrics.totalW) + arSize * 2),
                height: Math.min(H, arBlockH + arSize * 3.2),
            });
            ctx.drawImage(markLayer, 0, 0);
        }

        // Foreground flourishes, eyebrow header, and subtitle
        drawFlourish(ctx, cx, cy, compSpanW, compBlockH, W, H, bgLum, 'front');
        if (state.eyebrowText && state.eyebrowText.trim()) {
            const eyeY = Math.max(
                includeClock && (state.device === 'phone' || state.device === 'story') ? H * 0.295 : H * 0.12,
                cy - compBlockH * 0.56 - Math.max(26, H * 0.04)
            );
            drawEyebrow(ctx, cx, eyeY, isLandscape ? W * 0.65 : W * 0.80, W, H, bgLum);
        }
        if (state.showSubtitle) {
            drawSubtitle(ctx, cx, computedSubtitleY, computedMaxSubW, W, H, bgLum);
        }

        ctx.restore();
    }

    // Diagonal light shimmer overlay (for foil shimmer & ink reveal animations)
    if (isShimmer) {
        const st = anim.preset === 'ink-reveal' ? Math.max(0, (tAnim - 0.62) / 0.38) : tAnim;
        if (st > 0) drawMotionShimmer(ctx, W, H, st);
    }

    // Tactile Film / Paper Grain (never on transparent export)
    if (!transparent && state.grain > 0) {
        drawFilmGrain(ctx, W, H, state.grain);
    }

    // Lockscreen Clock Guide (Preview Only)
    if (includeClock) {
        drawLockscreenClock(ctx, W, H, bgLum);
    }

    // Preview-only Safe Zones & Drag Snap Centerlines
    if (includeGuides && state.showSafeZones) {
        drawSafeZones(ctx, W, H, bgLum);
    }
    if (includeGuides && snapGuides) {
        drawSnapGuides(ctx, W, H, snapGuides);
    }

    ctx.restore();
}

// Render an arbitrary temporary state snapshot (used for live mini-canvas variant thumbnails)
function renderStateSnapshot(canvas, logicalW, logicalH, renderScale, tempState) {
    const backup = {};
    const keys = Object.keys(tempState);
    for (const k of keys) {
        backup[k] = state[k];
        state[k] = tempState[k];
    }
    try {
        renderWallpaperToCanvas(canvas, logicalW, logicalH, renderScale, false, false, {
            skipVector: true,
            recordCrossings: false,
            includeGuides: false,
        });
    } finally {
        for (const k of keys) state[k] = backup[k];
    }
}
window.renderStateSnapshot = renderStateSnapshot;

// 7b. Studio Device Mockup Exporter (Modern iPhone Dynamic Island, iPad, MacBook, Square)
function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function getMockupExportSize(deviceId) {
    if (deviceId === 'desktop') return { width: 1920, height: 1200 };
    if (deviceId === 'tablet') return { width: 1440, height: 1800 };
    if (deviceId === 'square') return { width: 1440, height: 1440 };
    if (deviceId === 'story') return { width: 1080, height: 1920 };
    if (deviceId === 'poster') return { width: 1600, height: 2000 };
    return { width: 1440, height: 1800 }; // phone portrait mockup (4:5 social-ready)
}

function renderMockupToCanvas(canvas) {
    const spec = DEVICES[state.device];
    const out = getMockupExportSize(state.device);
    const W = out.width;
    const H = out.height;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return out;

    // 1. Complementary soft studio backdrop
    const rgb = hexToRgb(state.bgColor);
    const bgLum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.36, W * 0.08, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    if (bgLum > 0.55) {
        bgGrad.addColorStop(0, shadeHex(state.bgColor, 0.32));
        bgGrad.addColorStop(0.65, shadeHex(state.bgColor, 0.04));
        bgGrad.addColorStop(1, shadeHex(state.bgColor, -0.16));
    } else {
        bgGrad.addColorStop(0, shadeHex(state.bgColor, 0.18));
        bgGrad.addColorStop(0.6, '#141923');
        bgGrad.addColorStop(1, '#090c12');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Gallery-framed poster mockup for A4 Print Poster
    if (state.device === 'poster') {
        const posterW = Math.round(W * 0.64);
        const posterH = Math.round(posterW * (spec.height / spec.width));
        const px = Math.round((W - posterW) / 2);
        const py = Math.round((H - posterH) / 2);
        const mat = Math.round(posterW * 0.06);
        const frame = Math.round(posterW * 0.028);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.28)';
        ctx.shadowBlur = 70;
        ctx.shadowOffsetY = 28;
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(px - mat - frame, py - mat - frame, posterW + (mat + frame) * 2, posterH + (mat + frame) * 2);
        ctx.restore();

        ctx.fillStyle = '#faf8f5';
        ctx.fillRect(px - mat, py - mat, posterW + mat * 2, posterH + mat * 2);

        const offPoster = document.createElement('canvas');
        renderWallpaperToCanvas(offPoster, spec.width, spec.height, 1, false);
        ctx.drawImage(offPoster, px, py, posterW, posterH);
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, posterW, posterH);
        return out;
    }

    // 2. Compute screen & bezel geometry
    const aspect = spec.width / spec.height;
    const maxScreenH = state.device === 'desktop' ? H * 0.62 : state.device === 'square' ? H * 0.72 : H * 0.78;
    const maxScreenW = state.device === 'desktop' ? W * 0.76 : W * 0.74;

    let screenW = maxScreenW;
    let screenH = screenW / aspect;
    if (screenH > maxScreenH) {
        screenH = maxScreenH;
        screenW = screenH * aspect;
    }

    const bezelPad = state.device === 'phone'
        ? Math.round(screenW * 0.042)
        : state.device === 'tablet'
            ? Math.round(screenW * 0.036)
            : Math.round(screenW * 0.02);
    const bezelBottomExtra = state.device === 'desktop' ? Math.round(bezelPad * 0.7) : 0;

    const screenX = (W - screenW) / 2;
    const screenY = (H - screenH) / 2 - (state.device === 'desktop' ? H * 0.025 : 0);
    const frameX = screenX - bezelPad;
    const frameY = screenY - bezelPad;
    const frameW = screenW + bezelPad * 2;
    const frameH = screenH + bezelPad * 2 + bezelBottomExtra;

    const screenR = state.device === 'phone'
        ? Math.round(screenW * 0.135)
        : state.device === 'tablet'
            ? Math.round(screenW * 0.042)
            : Math.round(screenW * 0.012);
    const frameR = screenR + bezelPad;

    // 3. Soft studio shadow beneath device
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = Math.round(Math.min(W, H) * 0.065);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.round(Math.min(W, H) * 0.032);
    roundRectPath(ctx, frameX, frameY, frameW, frameH, frameR);
    ctx.fillStyle = '#181b21';
    ctx.fill();
    ctx.restore();

    // 4. Side hardware buttons (modern iPhone titanium)
    if (state.device === 'phone') {
        const bw = Math.max(6, Math.round(bezelPad * 0.34));
        const btnGrad = ctx.createLinearGradient(0, frameY, 0, frameY + frameH);
        btnGrad.addColorStop(0, '#5a5f68');
        btnGrad.addColorStop(0.5, '#2b2f36');
        btnGrad.addColorStop(1, '#4c515a');
        ctx.fillStyle = btnGrad;

        // Action, Volume Up, Volume Down (left)
        roundRectPath(ctx, frameX - bw + 2, frameY + frameH * 0.16, bw, frameH * 0.042, bw / 2);
        ctx.fill();
        roundRectPath(ctx, frameX - bw + 2, frameY + frameH * 0.24, bw, frameH * 0.072, bw / 2);
        ctx.fill();
        roundRectPath(ctx, frameX - bw + 2, frameY + frameH * 0.33, bw, frameH * 0.072, bw / 2);
        ctx.fill();

        // Power button (right)
        roundRectPath(ctx, frameX + frameW - 2, frameY + frameH * 0.27, bw, frameH * 0.105, bw / 2);
        ctx.fill();
    }

    // 5. Outer titanium frame
    const rimGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
    rimGrad.addColorStop(0, '#4a4f59');
    rimGrad.addColorStop(0.35, '#191c22');
    rimGrad.addColorStop(0.7, '#2d3139');
    rimGrad.addColorStop(1, '#414650');
    roundRectPath(ctx, frameX, frameY, frameW, frameH, frameR);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Crisp inner bezel hairline
    ctx.save();
    roundRectPath(ctx, frameX + 2, frameY + 2, frameW - 4, frameH - 4, Math.max(4, frameR - 2));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(1.5, bezelPad * 0.08);
    ctx.stroke();
    ctx.restore();

    // Inner black bezel edge
    roundRectPath(ctx, screenX - bezelPad * 0.45, screenY - bezelPad * 0.45, screenW + bezelPad * 0.9, screenH + bezelPad * 0.9, screenR + bezelPad * 0.42);
    ctx.fillStyle = '#07080b';
    ctx.fill();

    // 6. Render crisp wallpaper (with lockscreen clock if enabled) onto offscreen canvas
    const off = document.createElement('canvas');
    renderWallpaperToCanvas(off, spec.width, spec.height, 1, state.showClock);

    ctx.save();
    roundRectPath(ctx, screenX, screenY, screenW, screenH, screenR);
    ctx.clip();
    ctx.drawImage(off, screenX, screenY, screenW, screenH);
    ctx.restore();

    // 7. Dynamic Island (phone) & home indicator bar
    if (state.device === 'phone') {
        const islandW = screenW * 0.30;
        const islandH = islandW * 0.28;
        const islandX = screenX + (screenW - islandW) / 2;
        const islandY = screenY + screenH * 0.022;
        roundRectPath(ctx, islandX, islandY, islandW, islandH, islandH / 2);
        ctx.fillStyle = '#05070b';
        ctx.fill();

        // Subtle camera lens reflection inside Dynamic Island
        const lensR = islandH * 0.21;
        const lensX = islandX + islandW - islandH * 0.55;
        const lensY = islandY + islandH / 2;
        const lensGrad = ctx.createRadialGradient(lensX - lensR * 0.3, lensY - lensR * 0.3, lensR * 0.1, lensX, lensY, lensR);
        lensGrad.addColorStop(0, '#4568a8');
        lensGrad.addColorStop(0.55, '#131d30');
        lensGrad.addColorStop(1, '#05070b');
        ctx.beginPath();
        ctx.arc(lensX, lensY, lensR, 0, Math.PI * 2);
        ctx.fillStyle = lensGrad;
        ctx.fill();

        // Bottom iOS home indicator
        const barW = screenW * 0.35;
        const barH = Math.max(6, Math.round(screenW * 0.015));
        roundRectPath(ctx, screenX + (screenW - barW) / 2, screenY + screenH - barH * 2.4, barW, barH, barH / 2);
        ctx.fillStyle = bgLum > 0.55 ? 'rgba(15, 23, 42, 0.45)' : 'rgba(255, 255, 255, 0.72)';
        ctx.fill();
    } else if (state.device === 'tablet' || state.device === 'desktop') {
        // Tiny front camera dot on bezel
        ctx.beginPath();
        ctx.arc(W / 2, frameY + bezelPad * 0.5, Math.max(4, bezelPad * 0.18), 0, Math.PI * 2);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
    }

    // 8. MacBook aluminum base lip (desktop mode)
    if (state.device === 'desktop') {
        const baseW = frameW * 1.18;
        const baseX = (W - baseW) / 2;
        const baseY = frameY + frameH - 3;
        const baseH = Math.max(22, Math.round(H * 0.024));
        const baseGrad = ctx.createLinearGradient(0, baseY, 0, baseY + baseH);
        baseGrad.addColorStop(0, '#d5dae2');
        baseGrad.addColorStop(0.55, '#9ea5b1');
        baseGrad.addColorStop(1, '#6f7682');
        roundRectPath(ctx, baseX, baseY, baseW, baseH, Math.round(baseH * 0.45));
        ctx.fillStyle = baseGrad;
        ctx.fill();

        // Center thumb indentation
        const notchW = baseW * 0.14;
        const notchH = Math.round(baseH * 0.36);
        roundRectPath(ctx, (W - notchW) / 2, baseY, notchW, notchH, Math.round(notchH * 0.5));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.fill();
    }

    return out;
}
