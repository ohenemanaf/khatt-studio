import * as hb from '../vendor/harfbuzzjs/dist/index.mjs';

const FONT_FILES = {
    'Noto Kufi Arabic': { url: '../fonts/NotoKufiArabic-VF.ttf', weight: 800, variable: true, script: 'Arab' },
    Montserrat: { url: '../fonts/Montserrat-VF.ttf', weight: 800, variable: true, script: 'Latn' },
    'Aref Ruqaa': { url: '../fonts/ArefRuqaa-Bold.ttf', weight: 700, variable: false, script: 'Arab' },
    'Bebas Neue': { url: '../fonts/BebasNeue-Regular.ttf', weight: 400, variable: false, script: 'Latn' },
    Amiri: { url: '../fonts/Amiri-Bold.ttf', weight: 700, variable: false, script: 'Arab' },
    'Playfair Display': { url: '../fonts/PlayfairDisplay-VF.ttf', weight: 900, variable: true, script: 'Latn' },
};

const loadedFonts = new Map();
const fontLoads = new Map();
const outlineCache = new Map();
const shapedRunCache = new Map();
const pathObjectCache = new Map();
const failedFonts = new Set();
let latestSvgMarkup = null;

async function loadFont(family) {
    if (loadedFonts.has(family)) return loadedFonts.get(family);
    if (fontLoads.has(family)) return fontLoads.get(family);
    const spec = FONT_FILES[family];
    if (!spec) throw new Error(`No vector font asset for ${family}`);

    const promise = fetch(new URL(spec.url, import.meta.url))
        .then((response) => {
            if (!response.ok) throw new Error(`Unable to load ${family} outline font (${response.status})`);
            return response.arrayBuffer();
        })
        .then((bytes) => {
            const blob = new hb.Blob(bytes);
            const face = new hb.Face(blob);
            const font = new hb.Font(face);
            font.setScale(face.upem, face.upem);
            if (spec.variable) font.setVariations([hb.Variation.fromString(`wght=${spec.weight}`)]);
            const record = { blob, face, font, upem: face.upem, spec, extents: font.hExtents() };
            loadedFonts.set(family, record);
            failedFonts.delete(family);
            return record;
        })
        .catch((error) => {
            failedFonts.add(family);
            throw error;
        })
        .finally(() => fontLoads.delete(family));
    fontLoads.set(family, promise);
    return promise;
}

async function loadPair(arabicFamily, englishFamily) {
    try {
        await Promise.all([loadFont(arabicFamily), loadFont(englishFamily)]);
        return true;
    } catch (error) {
        console.warn('Vector font pair unavailable; using the canvas renderer.', error);
        return false;
    }
}

function pathData(commands) {
    return commands.map((command) => `${command.type}${command.values.length ? command.values.join(' ') : ''}`).join('');
}

function measureContour(commands) {
    const points = [];
    let current = [0, 0];
    let start = [0, 0];
    const steps = 12;
    for (const command of commands) {
        const v = command.values;
        if (command.type === 'M') {
            current = [v[0], v[1]];
            start = current;
            points.push(current);
        } else if (command.type === 'L') {
            current = [v[0], v[1]];
            points.push(current);
        } else if (command.type === 'Q') {
            const from = current;
            const control = [v[0], v[1]];
            const to = [v[2], v[3]];
            for (let step = 1; step <= steps; step++) {
                const t = step / steps, mt = 1 - t;
                points.push([
                    mt * mt * from[0] + 2 * mt * t * control[0] + t * t * to[0],
                    mt * mt * from[1] + 2 * mt * t * control[1] + t * t * to[1],
                ]);
            }
            current = to;
        } else if (command.type === 'C') {
            const from = current;
            const c1 = [v[0], v[1]], c2 = [v[2], v[3]], to = [v[4], v[5]];
            for (let step = 1; step <= steps; step++) {
                const t = step / steps, mt = 1 - t;
                points.push([
                    mt ** 3 * from[0] + 3 * mt ** 2 * t * c1[0] + 3 * mt * t ** 2 * c2[0] + t ** 3 * to[0],
                    mt ** 3 * from[1] + 3 * mt ** 2 * t * c1[1] + 3 * mt * t ** 2 * c2[1] + t ** 3 * to[1],
                ]);
            }
            current = to;
        } else if (command.type === 'Z') {
            current = start;
        }
    }

    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    let signedArea = 0;
    for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        signedArea += a[0] * b[1] - b[0] * a[1];
    }
    const width = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
    const height = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
    return { width, height, bboxArea: width * height, areaSign: Math.sign(signedArea) };
}

function contourParts(font, glyphId, upem, extractDetachedMarks) {
    const cacheKey = `${font.ptr}:${glyphId}`;
    if (outlineCache.has(cacheKey)) return outlineCache.get(cacheKey);

    const commands = font.glyphToJson(glyphId);
    const contours = [];
    let contour = [];
    for (const command of commands) {
        if (command.type === 'M' && contour.length) {
            contours.push(contour);
            contour = [];
        }
        contour.push(command);
    }
    if (contour.length) contours.push(contour);

    const isMarkGlyph = font.getGlyphClass(glyphId) === hb.GlyphClass.MARK;
    const contourMetrics = contours.map(measureContour);
    const mainContourSign = contourMetrics.reduce((largest, metric) => metric.bboxArea > largest.bboxArea ? metric : largest, { bboxArea: 0, areaSign: 0 }).areaSign;
    const bodyContours = [];
    const markContours = [];
    for (let i = 0; i < contours.length; i++) {
        const part = contours[i];
        const metric = contourMetrics[i];
        const compactDetachedContour = extractDetachedMarks && !isMarkGlyph && mainContourSign !== 0 && metric.areaSign !== 0 &&
            metric.width < upem * 0.34 && metric.height < upem * 0.34 &&
            metric.bboxArea < upem * upem * 0.075 && metric.areaSign === mainContourSign;
        if (isMarkGlyph || compactDetachedContour) markContours.push(part);
        else bodyContours.push(part);
    }

    const result = {
        body: pathData(bodyContours.flat()),
        marks: pathData(markContours.flat()),
    };
    if (!isMarkGlyph && !result.body) result.body = pathData(commands);
    outlineCache.set(cacheKey, result);
    return result;
}

function shapeText(family, text, direction) {
    const cacheKey = `${family}\u0000${direction}\u0000${text}`;
    if (shapedRunCache.has(cacheKey)) return shapedRunCache.get(cacheKey);
    const record = loadedFonts.get(family);
    if (!record) throw new Error(`Vector font ${family} has not finished loading`);
    const buffer = new hb.Buffer();
    buffer.addText(text);
    buffer.setDirection(direction === 'rtl' ? hb.Direction.RTL : hb.Direction.LTR);
    buffer.setScript(direction === 'rtl' ? 'Arab' : 'Latn');
    buffer.setLanguage(direction === 'rtl' ? 'ar' : 'en');
    buffer.guessSegmentProperties();
    hb.shape(record.font, buffer);

    const infos = buffer.getGlyphInfosAndPositions();
    if (infos.some((info) => info.codepoint === 0 && !/^\s*$/.test(text))) {
        throw new Error(`${family} does not contain every glyph in this text`);
    }
    let penX = 0, penY = 0;
    const raw = infos.map((info) => {
        const glyph = {
            id: info.codepoint,
            x: penX + info.xOffset,
            y: penY + info.yOffset,
            advanceX: info.xAdvance,
            advanceY: info.yAdvance,
            contours: contourParts(record.font, info.codepoint, record.upem, record.spec.script === 'Arab'),
            extents: record.font.glyphExtents(info.codepoint),
        };
        penX += info.xAdvance;
        penY += info.yAdvance;
        return glyph;
    });
    const minAdvance = Math.min(0, penX);
    const width = Math.abs(penX);
    const glyphs = raw.map((glyph) => ({ ...glyph, x: glyph.x - minAdvance }));
    const run = { family, text, direction, width, glyphs, upem: record.upem, extents: record.extents };
    if (shapedRunCache.size > 600) shapedRunCache.clear();
    shapedRunCache.set(cacheKey, run);
    return run;
}

function drawRun(ctx, run, originX, baselineY, scaleX, scaleY, fill, layer, outline = null) {
    if (!run || !run.glyphs.length) return;
    ctx.save();
    ctx.translate(originX, baselineY);
    ctx.scale(scaleX, -scaleY);
    ctx.fillStyle = fill;
    for (const glyph of run.glyphs) {
        const d = layer === 'marks' ? glyph.contours.marks : layer === 'body' ? glyph.contours.body : '';
        if (!d) continue;
        ctx.save();
        ctx.translate(glyph.x, glyph.y);
        let path = pathObjectCache.get(d);
        if (!path) {
            path = new Path2D(d);
            pathObjectCache.set(d, path);
        }
        if (outline) {
            ctx.strokeStyle = outline.color;
            ctx.lineWidth = outline.width / Math.max(0.001, (Math.abs(scaleX) + Math.abs(scaleY)) / 2);
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.stroke(path);
        }
        ctx.fill(path);
        ctx.restore();
    }
    ctx.restore();
}

function createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
    return canvas;
}

function svgGlyphGroup(run, originX, baselineY, scaleX, scaleY, layer, groupId) {
    const glyphPaths = run.glyphs.map((glyph) => {
        const d = layer === 'marks' ? glyph.contours.marks : layer === 'body' ? glyph.contours.body : '';
        if (!d) return '';
        return `<path d="${d}" transform="translate(${glyph.x} ${glyph.y})"/>`;
    }).join('');
    if (!glyphPaths) return '';
    return `<g${groupId ? ` id="${groupId}"` : ''} transform="translate(${originX} ${baselineY}) scale(${scaleX} ${-scaleY})">${glyphPaths}</g>`;
}

function buildSvgMarkup(options, arabicLayouts, englishLetters, frontLetters, enBaseline, enScale) {
    const { W, H, enFont, arFont, enColor, arColor } = options;
    const arabicUpem = arabicLayouts[0]?.run.upem || 1000;
    const keylineWidth = Math.max(1, arabicUpem * 0.035);
    const arabicBody = arabicLayouts.map((layout) => svgGlyphGroup(
        layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, 'body', null,
    )).join('');
    const arabicMarks = arabicLayouts.map((layout) => svgGlyphGroup(
        layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, 'marks', null,
    )).join('');
    const englishPaths = englishLetters.map(({ box, run }, index) => {
        const x = box.centerX - (run.width * enScale) / 2;
        return svgGlyphGroup(run, x, enBaseline, enScale, enScale, 'body', `english-letter-${index}`);
    }).join('');
    const crossingClip = frontLetters.map(({ box, run }, index) => {
        const x = box.centerX - (run.width * enScale) / 2;
        return svgGlyphGroup(run, x, enBaseline, enScale, enScale, 'body', `front-crossing-${index}`);
    }).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="art-title art-description">
<title id="art-title">Arabic and English interwoven lettering</title>
<desc id="art-description">Transparent vector artwork. Arabic strokes weave in front of and behind the English letters; Arabic marks are on top.</desc>
<metadata>Arabic typeface: ${arFont}; Latin typeface: ${enFont}. Glyphs are converted to editable paths.</metadata>
<defs><clipPath id="arabic-front-crossings" clipPathUnits="userSpaceOnUse">${crossingClip}</clipPath></defs>
<g id="arabic-strokes" fill="${arColor}">${arabicBody}</g>
<g id="english-letterforms" fill="${enColor}">${englishPaths}</g>
<g id="arabic-front-keyline" fill="none" stroke="${enColor}" stroke-width="${keylineWidth}" stroke-linejoin="round" clip-path="url(#arabic-front-crossings)">${arabicBody}</g>
<g id="arabic-front-layer" fill="${arColor}" clip-path="url(#arabic-front-crossings)">${arabicBody}</g>
<g id="arabic-dots-and-marks" fill="${arColor}">${arabicMarks}</g>
</svg>`;
}

function renderWeave(ctx, options) {
    latestSvgMarkup = null;
    const {
        W, H, cx, cy, arCy, enSize, arSize, arLines, arLineHeight,
        letterBoxes, enFont, arFont, enColor, arColor, maxArW,
    } = options;
    if (!loadedFonts.has(enFont) || !loadedFonts.has(arFont) || !letterBoxes.some((box) => !box.isSpace) || !arLines.length) return false;

    let arabicRuns;
    let englishLetters;
    try {
        arabicRuns = arLines.map((line) => shapeText(arFont, line, 'rtl'));
        englishLetters = letterBoxes.filter((box) => !box.isSpace).map((box) => ({ box, run: shapeText(enFont, box.char, 'ltr') }));
    } catch (error) {
        console.warn('Could not outline this text; using the canvas renderer.', error);
        return false;
    }

    const enRecord = loadedFonts.get(enFont);
    const arRecord = loadedFonts.get(arFont);
    const enScale = enSize / enRecord.upem;
    const arScale = arSize / arRecord.upem;
    const baselineOffset = (record, scale) => ((record.extents.ascender + record.extents.descender) / 2) * scale;
    const enBaseline = cy + baselineOffset(enRecord, enScale);
    const arFirstY = arabicRuns.length > 1 ? arCy - ((arabicRuns.length - 1) * arLineHeight) / 2 : arCy;

    const arabicLayouts = arabicRuns.map((run, index) => {
        const naturalWidth = run.width * arScale;
        const xScale = naturalWidth > maxArW ? (maxArW / Math.max(1, run.width)) : arScale;
        const width = run.width * xScale;
        const baseline = arFirstY + index * arLineHeight + baselineOffset(arRecord, arScale);
        return { run, x: cx - width / 2, baseline, xScale, yScale: arScale, width };
    });

    const englishLeft = Math.min(...englishLetters.map(({ box }) => box.x));
    const englishRight = Math.max(...englishLetters.map(({ box }) => box.x + box.width));
    const maxTextWidth = Math.max(...arabicLayouts.map((layout) => layout.width), englishRight - englishLeft, enSize);
    const pad = Math.max(12, Math.min(enSize, arSize) * 0.18);
    const x0 = Math.max(0, Math.floor(cx - maxTextWidth / 2 - pad));
    const x1 = Math.min(W, Math.ceil(cx + maxTextWidth / 2 + pad));
    const arTop = Math.min(...arabicLayouts.map((layout) => layout.baseline - arRecord.extents.ascender * layout.yScale));
    const arBottom = Math.max(...arabicLayouts.map((layout) => layout.baseline - arRecord.extents.descender * layout.yScale));
    const enTop = enBaseline - enRecord.extents.ascender * enScale;
    const enBottom = enBaseline - enRecord.extents.descender * enScale;
    const y0 = Math.max(0, Math.floor(Math.min(arTop, enTop) - pad));
    const y1 = Math.min(H, Math.ceil(Math.max(arBottom, enBottom) + pad));
    const width = Math.max(1, x1 - x0);
    const height = Math.max(1, y1 - y0);

    const arabicBody = createCanvas(width, height);
    const englishLayer = createCanvas(width, height);
    const markLayer = createCanvas(width, height);
    const frontZones = createCanvas(width, height);
    const frontKeyline = createCanvas(width, height);
    const frontLayer = createCanvas(width, height);
    const letterMask = createCanvas(width, height);
    const bodyCtx = arabicBody.getContext('2d');
    const englishCtx = englishLayer.getContext('2d');
    const marksCtx = markLayer.getContext('2d');
    const zoneCtx = frontZones.getContext('2d');
    const keylineCtx = frontKeyline.getContext('2d');
    const letterCtx = letterMask.getContext('2d');
    [bodyCtx, englishCtx, marksCtx, zoneCtx, keylineCtx, letterCtx].forEach((layerCtx) => layerCtx.translate(-x0, -y0));

    for (const layout of arabicLayouts) {
        drawRun(bodyCtx, layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, arColor, 'body');
        drawRun(marksCtx, layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, arColor, 'marks');
    }
    for (const { box, run } of englishLetters) {
        const originX = box.centerX - (run.width * enScale) / 2;
        drawRun(englishCtx, run, originX, enBaseline, enScale, enScale, enColor, 'body');
    }

    // Measure real path overlap one Latin glyph at a time. Marks have their own
    // layer, so a dot crossing cannot affect the stroke crossing sequence.
    const arabicPixels = bodyCtx.getImageData(0, 0, width, height).data;
    const intersected = [];
    for (const { box, run } of englishLetters) {
        letterCtx.save();
        letterCtx.setTransform(1, 0, 0, 1, 0, 0);
        letterCtx.clearRect(0, 0, width, height);
        letterCtx.restore();
        const originX = box.centerX - (run.width * enScale) / 2;
        drawRun(letterCtx, run, originX, enBaseline, enScale, enScale, '#fff', 'body');
        const padX = Math.max(2, enSize * 0.08);
        const left = Math.max(x0, Math.floor(box.x - padX));
        const right = Math.min(x1, Math.ceil(box.x + box.width + padX));
        if (right <= left) continue;
        const localX = left - x0;
        const cropWidth = right - left;
        const letterPixels = letterCtx.getImageData(localX, 0, cropWidth, height).data;
        let overlap = 0;
        for (let pixel = 0; pixel < arabicPixels.length / 4; pixel++) {
            const alphaIndex = pixel * 4 + 3;
            const x = pixel % width;
            if (x < localX || x >= localX + cropWidth) continue;
            const letterAlpha = letterPixels[(Math.floor(pixel / width) * cropWidth + x - localX) * 4 + 3];
            if (arabicPixels[alphaIndex] > 64 && letterAlpha > 64) overlap++;
        }
        const meaningfulArea = Math.max(5, Math.floor(arSize * enSize * 0.00006));
        if (overlap >= meaningfulArea) intersected.push({ box, run });
    }

    intersected.sort((a, b) => b.box.centerX - a.box.centerX);
    const frontLetters = intersected.filter((_, crossingIndex) => crossingIndex % 2 === 0);
    intersected.forEach(({ box, run }, crossingIndex) => {
        if (crossingIndex % 2 !== 0) return; // Z(i)=(-1)^i; even indices are FRONT.
        const originX = box.centerX - (run.width * enScale) / 2;
        drawRun(zoneCtx, run, originX, enBaseline, enScale, enScale, '#fff', 'body');
    });

    const frontCtx = frontLayer.getContext('2d');
    for (const layout of arabicLayouts) {
        drawRun(keylineCtx, layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, arColor, 'body', {
            color: enColor,
            width: Math.max(1.5, arSize * 0.035),
        });
    }
    keylineCtx.globalCompositeOperation = 'destination-in';
    keylineCtx.drawImage(frontZones, 0, 0);
    frontCtx.drawImage(arabicBody, 0, 0);
    frontCtx.globalCompositeOperation = 'destination-in';
    frontCtx.drawImage(englishLayer, 0, 0);
    frontCtx.globalCompositeOperation = 'destination-in';
    frontCtx.drawImage(frontZones, 0, 0);

    ctx.drawImage(arabicBody, x0, y0);
    ctx.drawImage(englishLayer, x0, y0);
    ctx.drawImage(frontKeyline, x0, y0);
    ctx.drawImage(frontLayer, x0, y0);
    ctx.drawImage(markLayer, x0, y0);
    latestSvgMarkup = buildSvgMarkup(options, arabicLayouts, englishLetters, frontLetters, enBaseline, enScale);
    return true;
}

const engine = {
    ready: true,
    hasFont: (family) => loadedFonts.has(family),
    supportsPair: (arabicFamily, englishFamily) => Boolean(FONT_FILES[arabicFamily] && FONT_FILES[englishFamily]),
    hasFailedFont: (family) => failedFonts.has(family),
    loadPair,
    renderWeave,
    getLatestSvg: () => latestSvgMarkup,
};

window.KhattVectorEngine = engine;
window.dispatchEvent(new CustomEvent('khatt-vector-ready'));
