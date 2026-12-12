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

function shadeHex(hex, amt) {
    const { r, g, b } = hexToRgb(hex);
    const t = amt < 0 ? 0 : 255;
    const p = Math.abs(amt);
    return rgbToHex((t - r) * p + r, (t - g) * p + g, (t - b) * p + b);
}

function drawBackdrop(ctx, W, H) {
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

function drawIslamicPattern(ctx, W, H, bgLum) {
    const tile = Math.max(80, Math.round(Math.min(W, H) * 0.13));
    const half = tile / 2;
    const r = half * 0.42;
    ctx.save();
    ctx.strokeStyle = bgLum > 0.55 ? 'rgba(15, 23, 42, 0.045)' : 'rgba(255, 255, 255, 0.065)';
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
    const tile = Math.max(90, Math.round(Math.min(W, H) * 0.17));
    ctx.save();
    ctx.strokeStyle = bgLum > 0.55 ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.07)';
    ctx.fillStyle = bgLum > 0.55 ? 'rgba(15, 23, 42, 0.035)' : 'rgba(255, 255, 255, 0.05)';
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
    if (state.device === 'square') return;
    const now = new Date();
    const isLandscape = W > H;
    const topY = isLandscape ? H * 0.19 : H * 0.165;
    const dateSize = Math.round(Math.min(W, H) * 0.028);
    const timeSize = Math.round(Math.min(W, H) * 0.145);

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
    ctx.fillStyle = bgLum > 0.58 ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.9)';

    ctx.font = `600 ${dateSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillText(dateStr, W / 2, topY - timeSize * 0.68);

    ctx.font = `800 ${timeSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillText(timeStr, W / 2, topY);
    ctx.restore();
}

/**
 * Renders the bilingual wallpaper onto any HTML5 Canvas at exact logical dimensions (W x H)
 * with high-DPI supersampling and anti-aliased clipping paths.
 */
function renderWallpaperToCanvas(canvas, logicalW, logicalH, renderScale, includeClock) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pixelW = Math.max(1, Math.round(logicalW * renderScale));
    const pixelH = Math.max(1, Math.round(logicalH * renderScale));

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
    }

    ctx.save();
    ctx.scale(renderScale, renderScale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const W = logicalW;
    const H = logicalH;

    // 1. Backdrop (solid / radial / linear)
    drawBackdrop(ctx, W, H);

    const rgb = hexToRgb(state.bgColor);
    const bgLum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;

    // 2. Optional Geometric / Starfield Pattern & Ornamental Frame
    if (state.pattern === 'geometric') {
        drawIslamicPattern(ctx, W, H, bgLum);
    } else if (state.pattern === 'stars') {
        drawStarPattern(ctx, W, H, bgLum);
    }
    drawOrnamentalFrame(ctx, W, H, bgLum);

    const enStr = (state.enText || '').trim();
    const arStr = applyKashida(state.arBaseText, state.kashida);

    if (enStr || arStr) {
        const isLandscape = W > H;
        const scaleMult = state.scale / 100;
        const maxSpanW = isLandscape ? W * 0.66 : W * 0.80;

        const cx = W / 2;
        const cy = state.device === 'phone' ? H * 0.53 : H * 0.50;
        const arCy = cy + (H * (state.offsetY / 100));

        // Measure & fit English typography (including real glyph cap/baseline metrics)
        let enSize = Math.round((isLandscape ? H * 0.22 : W * 0.21) * scaleMult);
        const enWeight = SINGLE_WEIGHT_FONTS.has(state.enFont) ? '400' : (state.enFont === 'Playfair Display' ? '900' : '800');
        const letterSpacing = state.enFont === 'Montserrat' ? enSize * 0.035 : enSize * 0.015;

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
            if (enMetrics.totalW > maxSpanW) {
                const ratio = maxSpanW / enMetrics.totalW;
                enSize = Math.max(14, Math.floor(enSize * ratio));
                enMetrics = measureEnLetters(enSize, letterSpacing * ratio);
            }
        }

        // Measure & fit Arabic calligraphy (supports balanced multi-line wrap for long verses)
        const arWeight = SINGLE_WEIGHT_FONTS.has(state.arFont) ? '400' : '700';
        let arSize = Math.round((enStr ? enSize * 1.24 : (isLandscape ? H * 0.18 : W * 0.15) * scaleMult));
        let arWidth = 0;
        let arLines = arStr ? [arStr] : [];
        const maxArW = maxSpanW * (enStr ? 1.12 : 1.0);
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
        const arBlockH = arLines.length > 1 ? (arLines.length - 1) * arLineHeight + arSize : arSize;

        const actualSpacing = enMetrics.chars.length > 1
            ? (enMetrics.totalW - enMetrics.widths.reduce((a, b) => a + b, 0)) / (enMetrics.chars.length - 1)
            : 0;

        // Compute bounding boxes for every individual English letter
        // Track non-space letter index so spaces never break alternating weave parity
        const letterBoxes = [];
        if (enMetrics.chars.length > 0) {
            let cursorX = cx - enMetrics.totalW / 2;
            let letterOrdinal = 0;
            enMetrics.chars.forEach((ch, idx) => {
                const w = enMetrics.widths[idx];
                const isSpace = !ch.trim();
                letterBoxes.push({
                    char: ch,
                    x: cursorX,
                    centerX: cursorX + w / 2,
                    width: w,
                    height: enSize,
                    isSpace,
                    ordinal: isSpace ? -1 : letterOrdinal++,
                });
                cursorX += w + actualSpacing;
            });
        }

        const drawEnglishAll = () => {
            if (!letterBoxes.length) return;
            ctx.save();
            ctx.font = `${enWeight} ${enSize}px "${state.enFont}", sans-serif`;
            ctx.fillStyle = state.enColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const box of letterBoxes) {
                ctx.fillText(box.char, box.centerX, cy);
            }
            ctx.restore();
        };

        const drawEnglishSubset = (predicate) => {
            if (!letterBoxes.length) return;
            ctx.save();
            ctx.font = `${enWeight} ${enSize}px "${state.enFont}", sans-serif`;
            ctx.fillStyle = state.enColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            letterBoxes.forEach((box, idx) => {
                if (predicate(idx, box)) {
                    ctx.fillText(box.char, box.centerX, cy);
                }
            });
            ctx.restore();
        };

        const drawArabic = (withKnockoutHalo) => {
            if (!arLines.length) return;
            ctx.save();
            ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.direction = 'rtl';

            const firstLineY = arLines.length > 1
                ? arCy - ((arLines.length - 1) * arLineHeight) / 2
                : arCy;

            if (withKnockoutHalo) {
                ctx.lineJoin = 'round';
                ctx.miterLimit = 2;
                ctx.strokeStyle = state.bgColor;
                ctx.lineWidth = Math.max(4, Math.round(arSize * 0.08));
                arLines.forEach((line, idx) => {
                    ctx.strokeText(line, cx, firstLineY + idx * arLineHeight);
                });
            }

            ctx.fillStyle = state.arColor;
            arLines.forEach((line, idx) => {
                ctx.fillText(line, cx, firstLineY + idx * arLineHeight);
            });
            ctx.restore();
        };

        // 3-Layer Z-Depth Weaving Compositor
        if (state.weave === 'arabic-front') {
            drawEnglishAll();
            drawArabic(false);
        } else if (state.weave === 'knockout') {
            drawEnglishAll();
            drawArabic(true);
        } else if (state.weave === 'alternating') {
            // Odd letters (1st, 3rd, ...) in front, even letters (2nd, 4th, ...) behind Arabic
            drawEnglishSubset((_, box) => !box.isSpace && box.ordinal % 2 === 1);
            drawArabic(false);
            drawEnglishSubset((_, box) => !box.isSpace && box.ordinal % 2 === 0);
        } else {
            // Signature 'through-weave' 3-Layer Interlace:
            // Layer 1 (Back): Full Arabic calligraphy
            drawArabic(false);

            // Layer 2 (Middle): All English letters
            drawEnglishAll();

            // Layer 3 (Front): Selective clipping paths anchored to REAL English glyph bounds (cy)
            //   and REAL Arabic Kashida baseline bounds (measured from 'ـ' in the active Arabic font)
            if (enStr && arStr) {
                const spanW = Math.max(enMetrics.totalW, arWidth, W * 0.25) * 1.24;
                const startX = cx - spanW / 2;

                // Real English top & bottom anchored to cy (not arCy!)
                const enTop = cy - enMetrics.maxAsc;
                const enBottom = cy + enMetrics.maxDesc;
                const outerTop = Math.min(enTop, arCy - arBlockH * 1.25) - arSize * 0.6;
                const outerBottom = Math.max(enBottom, arCy + arBlockH * 1.25) + arSize * 0.6;

                // Measure actual Kashida bar height/position for the active Arabic font
                ctx.save();
                ctx.font = `${arWeight} ${arSize}px "${state.arFont}", "Amiri", serif`;
                ctx.textBaseline = 'middle';
                const tatweelM = ctx.measureText('ـــ');
                ctx.restore();

                const hasTatweelBounds =
                    typeof tatweelM.actualBoundingBoxAscent === 'number' &&
                    typeof tatweelM.actualBoundingBoxDescent === 'number' &&
                    (tatweelM.actualBoundingBoxAscent + tatweelM.actualBoundingBoxDescent) > 0;

                // Center the weave ribbon on the real Tatweel/Kashida bar of the Arabic font
                // (clamped cleanly inside the English vertical span so the weave always stays visible)
                const rawRibbonTop = hasTatweelBounds
                    ? arCy - tatweelM.actualBoundingBoxAscent
                    : arCy - arSize * 0.08;
                const rawRibbonBottom = hasTatweelBounds
                    ? arCy + tatweelM.actualBoundingBoxDescent
                    : arCy + arSize * 0.12;
                const padY = Math.max(2, enSize * 0.03);
                const minRibbonH = Math.max(6, enSize * 0.19);
                const measuredCenter = (rawRibbonTop + rawRibbonBottom) / 2;
                const halfH = Math.max(minRibbonH / 2, (rawRibbonBottom - rawRibbonTop) / 2 + padY);
                const ribbonY = Math.max(enTop + padY, Math.min(enBottom - halfH * 2 - padY, measuredCenter - halfH));
                const ribbonH = Math.max(minRibbonH, Math.min(enMetrics.maxAsc + enMetrics.maxDesc, halfH * 2));

                // Only weave across actual visible letters (skip spaces)
                const visibleBoxes = letterBoxes.filter((b) => !b.isSpace);

                ctx.save();
                ctx.beginPath();

                // Upper diacritic & ascender zone (strictly above English cap-height)
                if (enTop > outerTop) {
                    ctx.rect(startX, outerTop, spanW, enTop - outerTop);
                }

                // Lower diacritic & descender zone (strictly below English baseline)
                if (outerBottom > enBottom) {
                    ctx.rect(startX, enBottom, spanW, outerBottom - enBottom);
                }

                // Side wings (Arabic strokes extending cleanly past left/right of English word)
                if (visibleBoxes.length > 0) {
                    const firstBox = visibleBoxes[0];
                    const lastBox = visibleBoxes[visibleBoxes.length - 1];
                    if (firstBox.x > startX) {
                        ctx.rect(startX, enTop, firstBox.x - startX, enBottom - enTop);
                    }
                    if (startX + spanW > lastBox.x + lastBox.width) {
                        ctx.rect(lastBox.x + lastBox.width, enTop, (startX + spanW) - (lastBox.x + lastBox.width), enBottom - enTop);
                    }

                    // Through-letter central Kashida ribbon: alternates over/under each letter
                    visibleBoxes.forEach((box, idx) => {
                        const nextX = idx < visibleBoxes.length - 1 ? visibleBoxes[idx + 1].x : box.x + box.width;
                        const gapAfter = Math.max(0, nextX - (box.x + box.width));
                        if (idx === 0) {
                            // Full bar across 1st letter and gap into 2nd
                            ctx.rect(box.x, ribbonY, box.width + gapAfter, ribbonH);
                        } else if (idx % 2 === 1) {
                            // Over left 56% of letter, dips behind right 44%
                            ctx.rect(box.x, ribbonY, box.width * 0.56, ribbonH);
                        } else {
                            // Behind left 48% of letter, emerges over right 52% + gap
                            ctx.rect(box.x + box.width * 0.48, ribbonY, box.width * 0.52 + gapAfter, ribbonH);
                        }
                    });
                } else {
                    ctx.rect(startX, ribbonY, spanW, ribbonH);
                }

                ctx.clip();
                drawArabic(false);
                ctx.restore();
            }
        }

        // 3b. Optional Meaning / Verse Reference Subtitle
        if (state.showSubtitle) {
            const contentBottom = Math.max(
                enStr ? cy + enSize * 0.55 : -Infinity,
                arLines.length ? arCy + arBlockH * 0.52 : -Infinity
            );
            const subtitleY = Math.min(
                H * (isLandscape ? 0.86 : 0.84),
                contentBottom + Math.max(24, Math.min(W, H) * 0.065)
            );
            drawSubtitle(ctx, cx, subtitleY, isLandscape ? W * 0.62 : W * 0.78, W, H, bgLum);
        }
    }

    // 4. Optional Lockscreen Clock Guide (Preview Only)
    if (includeClock) {
        drawLockscreenClock(ctx, W, H, bgLum);
    }

    ctx.restore();
}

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
