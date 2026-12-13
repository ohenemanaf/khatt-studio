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
let lastRenderMode = 'idle';
let lastRenderError = '';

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

function contourParts(font, face, glyphId, upem, extractDetachedMarks) {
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

    const isMarkGlyph = face.getGlyphClass(glyphId) === hb.GlyphClass.MARK;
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
            contours: contourParts(record.font, record.face, info.codepoint, record.upem, record.spec.script === 'Arab'),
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
        if (!outline?.strokeOnly) ctx.fill(path);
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

function buildSvgMarkup(options, arabicLayouts, englishLetters, crossingEvents, enBaseline, enScale) {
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
    const frontEvents = crossingEvents.filter((_, index) => index % 2 === 0);
    const backEvents = crossingEvents.filter((_, index) => index % 2 !== 0);
    const crossingDefs = frontEvents.map(({ box, run, bounds }, index) => {
        const x = box.centerX - (run.width * enScale) / 2;
        const letterClip = svgGlyphGroup(run, x, enBaseline, enScale, enScale, 'body', null);
        const rect = `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}"/>`;
        const pad = options.arSize * 0.035;
        const haloRect = `<rect x="${bounds.x - pad}" y="${bounds.y - pad}" width="${bounds.width + pad * 2}" height="${bounds.height + pad * 2}"/>`;
        return `<clipPath id="front-letter-${index}" clipPathUnits="userSpaceOnUse">${letterClip}</clipPath><clipPath id="front-window-${index}" clipPathUnits="userSpaceOnUse">${rect}</clipPath><clipPath id="front-keyline-window-${index}" clipPathUnits="userSpaceOnUse">${haloRect}</clipPath>`;
    }).join('');
    const backWindows = backEvents.map(({ bounds }, index) => {
        const pad = options.arSize * 0.035;
        return `<clipPath id="back-window-${index}" clipPathUnits="userSpaceOnUse"><rect x="${bounds.x - pad}" y="${bounds.y - pad}" width="${bounds.width + pad * 2}" height="${bounds.height + pad * 2}"/></clipPath>`;
    }).join('');
    const backLetterOutlines = backEvents.map(({ box, run }, index) => {
        const x = box.centerX - (run.width * enScale) / 2;
        const strokeWidth = (options.arSize * 0.07) / Math.max(0.001, enScale);
        const paths = svgGlyphGroup(run, x, enBaseline, enScale, enScale, 'body', null);
        return `<g clip-path="url(#back-window-${index})" fill="black" stroke="black" stroke-width="${strokeWidth}" stroke-linejoin="round">${paths}</g>`;
    }).join('');
    const underpassMask = `<mask id="arabic-underpass-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" style="mask-type:luminance"><rect width="${W}" height="${H}" fill="white"/>${backLetterOutlines}</mask>`;
    const frontKeyline = frontEvents.map((_, index) => `<g clip-path="url(#front-letter-${index})"><g clip-path="url(#front-keyline-window-${index})">${arabicBody}</g></g>`).join('');
    const frontArabic = frontEvents.map((_, index) => `<g clip-path="url(#front-letter-${index})"><g clip-path="url(#front-window-${index})">${arabicBody}</g></g>`).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="art-title art-description">
<title id="art-title">Arabic and English interwoven lettering</title>
<desc id="art-description">Transparent vector artwork. Arabic strokes weave in front of and behind the English letters; Arabic marks are on top.</desc>
<metadata>Arabic typeface: ${arFont}; Latin typeface: ${enFont}. Glyphs are converted to editable paths.</metadata>
<defs>${crossingDefs}${backWindows}${underpassMask}</defs>
<g id="arabic-strokes" fill="${arColor}" mask="url(#arabic-underpass-mask)">${arabicBody}</g>
<g id="english-letterforms" fill="${enColor}">${englishPaths}</g>
<g id="arabic-front-keyline" fill="none" stroke="${enColor}" stroke-width="${keylineWidth}" stroke-linejoin="round">${frontKeyline}</g>
<g id="arabic-front-layer" fill="${arColor}">${frontArabic}</g>
<g id="arabic-dots-and-marks" fill="${arColor}">${arabicMarks}</g>
</svg>`;
}

function renderWeave(ctx, options) {
    latestSvgMarkup = null;
    lastRenderMode = 'fallback';
    lastRenderError = '';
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
        lastRenderError = error.message || String(error);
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
    const keylineZones = createCanvas(width, height);
    const frontKeyline = createCanvas(width, height);
    const backZones = createCanvas(width, height);
    const frontLayer = createCanvas(width, height);
    const letterMask = createCanvas(width, height);
    const bodyCtx = arabicBody.getContext('2d');
    const englishCtx = englishLayer.getContext('2d');
    const marksCtx = markLayer.getContext('2d');
    const zoneCtx = frontZones.getContext('2d');
    const keylineZoneCtx = keylineZones.getContext('2d');
    const keylineCtx = frontKeyline.getContext('2d');
    const backZoneCtx = backZones.getContext('2d');
    const letterCtx = letterMask.getContext('2d');
    [bodyCtx, englishCtx, marksCtx, zoneCtx, keylineZoneCtx, keylineCtx, backZoneCtx, letterCtx].forEach((layerCtx) => layerCtx.translate(-x0, -y0));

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
        const overlapMask = new Uint8Array(cropWidth * height);
        let overlap = 0;
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < cropWidth; col++) {
                const localPixel = row * cropWidth + col;
                const globalAlpha = (row * width + localX + col) * 4 + 3;
                const letterAlpha = localPixel * 4 + 3;
                if (arabicPixels[globalAlpha] > 64 && letterPixels[letterAlpha] > 64) {
                    overlapMask[localPixel] = 1;
                    overlap++;
                }
            }
        }
        const meaningfulArea = Math.max(5, Math.floor(arSize * enSize * 0.00006));
        if (overlap < meaningfulArea) continue;

        // Separate disconnected overlap regions inside one Latin glyph. Each
        // region is an individual crossing event for the depth sequence.
        const visited = new Uint8Array(overlapMask.length);
        for (let start = 0; start < overlapMask.length; start++) {
            if (!overlapMask[start] || visited[start]) continue;
            const stack = [start];
            const pixels = [];
            visited[start] = 1;
            let minX = cropWidth, minY = height, maxX = -1, maxY = -1;
            while (stack.length) {
                const pixel = stack.pop();
                pixels.push(pixel);
                const px = pixel % cropWidth, py = Math.floor(pixel / cropWidth);
                minX = Math.min(minX, px); minY = Math.min(minY, py);
                maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
                for (let dy = -1; dy <= 1; dy++) {
                    const ny = py + dy;
                    if (ny < 0 || ny >= height) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        if (dx === 0 && dy === 0) continue;
                        const nx = px + dx;
                        if (nx < 0 || nx >= cropWidth) continue;
                        const next = ny * cropWidth + nx;
                        if (!overlapMask[next] || visited[next]) continue;
                        visited[next] = 1;
                        stack.push(next);
                    }
                }
            }
            if (pixels.length < meaningfulArea) continue;
            const sumX = pixels.reduce((sum, pixel) => sum + pixel % cropWidth, 0);
            const sumY = pixels.reduce((sum, pixel) => sum + Math.floor(pixel / cropWidth), 0);
            intersected.push({
                box, run, pixels, localX, cropWidth,
                centerX: left + sumX / pixels.length,
                centerY: y0 + sumY / pixels.length,
                bounds: {
                    x: left + minX,
                    y: y0 + minY,
                    width: maxX - minX + 1,
                    height: maxY - minY + 1,
                },
            });
        }
    }

    intersected.sort((a, b) => b.centerX - a.centerX || a.centerY - b.centerY);
    const frontZonePixels = zoneCtx.createImageData(width, height);
    intersected.forEach(({ pixels, localX, cropWidth }, crossingIndex) => {
        if (crossingIndex % 2 !== 0) return; // First, third, fifth overlap regions are FRONT.
        for (const pixel of pixels) {
            const x = localX + pixel % cropWidth;
            const y = Math.floor(pixel / cropWidth);
            frontZonePixels.data[(y * width + x) * 4 + 3] = 255;
        }
    });
    zoneCtx.putImageData(frontZonePixels, 0, 0);
    const keylinePad = Math.max(2, arSize * 0.035);
    intersected.forEach(({ box, run, bounds }, crossingIndex) => {
        const originX = box.centerX - (run.width * enScale) / 2;
        if (crossingIndex % 2 === 0) {
            keylineZoneCtx.save();
            keylineZoneCtx.beginPath();
            keylineZoneCtx.rect(bounds.x - x0 - keylinePad, bounds.y - y0 - keylinePad,
                bounds.width + keylinePad * 2, bounds.height + keylinePad * 2);
            keylineZoneCtx.clip();
            drawRun(keylineZoneCtx, run, originX, enBaseline, enScale, enScale, '#fff', 'body');
            keylineZoneCtx.restore();
        } else {
            backZoneCtx.save();
            backZoneCtx.beginPath();
            backZoneCtx.rect(bounds.x - x0 - keylinePad, bounds.y - y0 - keylinePad,
                bounds.width + keylinePad * 2, bounds.height + keylinePad * 2);
            backZoneCtx.clip();
            drawRun(backZoneCtx, run, originX, enBaseline, enScale, enScale, '#fff', 'body', {
                color: '#fff',
                width: keylinePad * 2,
            });
            backZoneCtx.restore();
        }
    });

    const frontCtx = frontLayer.getContext('2d');
    for (const layout of arabicLayouts) {
        drawRun(keylineCtx, layout.run, layout.x, layout.baseline, layout.xScale, layout.yScale, arColor, 'body', {
            color: enColor,
            width: Math.max(1.5, arSize * 0.035),
            strokeOnly: true,
        });
    }
    keylineCtx.globalCompositeOperation = 'destination-in';
    keylineCtx.drawImage(englishLayer, 0, 0);
    keylineCtx.globalCompositeOperation = 'destination-in';
    keylineCtx.drawImage(keylineZones, 0, 0);
    frontCtx.drawImage(arabicBody, 0, 0);
    frontCtx.globalCompositeOperation = 'destination-in';
    frontCtx.drawImage(englishLayer, 0, 0);
    frontCtx.globalCompositeOperation = 'destination-in';
    frontCtx.drawImage(frontZones, 0, 0);

    // At BACK crossings, cut a narrow breathing gap around the local English
    // glyph region. The wallpaper/background already painted on the main
    // canvas shows through; the independent Arabic mark layer is unaffected.
    const bodyEraseCtx = arabicBody.getContext('2d');
    bodyEraseCtx.save();
    bodyEraseCtx.setTransform(1, 0, 0, 1, 0, 0);
    bodyEraseCtx.globalCompositeOperation = 'destination-out';
    bodyEraseCtx.drawImage(backZones, 0, 0);
    bodyEraseCtx.restore();

    ctx.drawImage(arabicBody, x0, y0);
    ctx.drawImage(englishLayer, x0, y0);
    ctx.drawImage(frontKeyline, x0, y0);
    ctx.drawImage(frontLayer, x0, y0);
    ctx.drawImage(markLayer, x0, y0);
    latestSvgMarkup = buildSvgMarkup(options, arabicLayouts, englishLetters, intersected, enBaseline, enScale);
    lastRenderMode = 'active';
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
    getLastRenderStatus: () => ({ mode: lastRenderMode, error: lastRenderError }),
};

window.KhattVectorEngine = engine;
window.dispatchEvent(new CustomEvent('khatt-vector-ready'));
