// Khatt Studio — Deterministic Composition Optimizer & Variation Generator
// Implements J = alpha*R + beta*B + gamma*I + delta*F + epsilon*H with seeded PRNG.

(() => {
    'use strict';

    // Deterministic Mulberry32 PRNG for reproducible designs
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Objective function:
     *   J = alpha*R + beta*B + gamma*I + delta*F + epsilon*H
     * Returns total score (0-100) and breakdown.
     */
    function evaluateCompositionQuality(candidate, enText, arText) {
        const hasEn = Boolean((enText || '').trim());
        const hasAr = Boolean((arText || '').trim());
        const enScale = (candidate.enSizeScale || 100) / 100;
        const arScale = (candidate.arSizeScale || 100) / 100;
        const absY = Math.abs(candidate.offsetY || 0);
        const absX = Math.abs(candidate.arOffsetX || 0);
        const absAngle = Math.abs(candidate.arAngle || 0);

        // R: Readability (penalizes extreme clipping/overlap or tiny scale)
        const scaleMin = Math.min(enScale, arScale);
        const R = Math.max(0.4, Math.min(1, 0.95 - Math.abs(1 - scaleMin) * 0.35 - (absAngle > 14 ? 0.12 : 0)));

        // B: Visual balance (centeredness & vertical/horizontal equilibrium)
        const B = Math.max(0.35, 1 - (absY / 35) * 0.45 - (absX / 30) * 0.45);

        // I: Quality of interlacing (intentional crossings over plain stack)
        const weaveBonus = {
            'through-weave': 0.98,
            alternating: 0.92,
            knockout: 0.84,
            'arabic-front': 0.72,
        }[candidate.weave] || 0.78;
        const overlapProximity = hasEn && hasAr ? Math.max(0.4, 1 - absY / 28) : 0.65;
        const I = weaveBonus * overlapProximity;

        // F: Calligraphic flow (kashida stretch + subtle natural tilt)
        const kNorm = (candidate.kashida || 0) / 100;
        const F = Math.min(1, 0.68 + kNorm * 0.24 + (absAngle > 0 && absAngle <= 10 ? 0.08 : 0));

        // H: Cross-script scale & spacing harmony
        const ratio = enScale / Math.max(0.5, arScale);
        const H = Math.max(0.45, Math.min(1, 1 - Math.abs(1 - ratio) * 0.55));

        // Weighted sum (alpha=0.26, beta=0.20, gamma=0.24, delta=0.15, epsilon=0.15)
        const J = 0.26 * R + 0.20 * B + 0.24 * I + 0.15 * F + 0.15 * H;
        return Math.round(Math.max(55, Math.min(99, J * 100)));
    }

    /**
     * Generates 4 genuinely distinct, ranked compositions from a deterministic seed.
     */
    function generateCompositionVariants(baseState, seed) {
        const rng = mulberry32(seed);
        const pick = (arr) => arr[Math.floor(rng() * arr.length)];
        const randInt = (min, max) => Math.round(min + rng() * (max - min));
        const sacredLocked = baseState.pack === 'names99' || baseState.pack === 'verses';

        const archetypes = [
            {
                id: 'interlaced',
                label: 'Interlaced',
                weave: 'through-weave',
                arFont: pick(['Amiri', 'Reem Kufi', 'Scheherazade New', 'Aref Ruqaa']),
                enFont: pick(['Montserrat', 'Bebas Neue']),
                enStyle: 'solid',
                weaveShadow: randInt(30, 55),
                enSizeScale: randInt(95, 110),
                arSizeScale: randInt(95, 112),
                offsetY: randInt(-4, 4),
                arOffsetX: randInt(-3, 3),
                arAngle: 0,
                enTracking: randInt(0, 6),
                kashida: sacredLocked ? 0 : randInt(55, 85),
                weaveFlip: rng() > 0.5,
            },
            {
                id: 'editorial-hollow',
                label: 'Editorial Hollow',
                weave: 'through-weave',
                arFont: pick(['Amiri', 'Markazi Text']),
                enFont: pick(['Montserrat', 'Bebas Neue']),
                enStyle: 'outline',
                weaveShadow: randInt(25, 45),
                enSizeScale: randInt(108, 126),
                arSizeScale: randInt(86, 102),
                offsetY: randInt(-2, 4),
                arOffsetX: 0,
                arAngle: 0,
                enTracking: randInt(4, 12),
                kashida: sacredLocked ? 0 : randInt(65, 95),
                weaveFlip: !baseState.weaveFlip,
            },
            {
                id: 'tilted-flow',
                label: 'Flowing Tilt',
                weave: 'alternating',
                arFont: baseState.enFont === 'Playfair Display' ? 'Amiri' : pick(['Amiri', 'Scheherazade New']),
                enFont: pick(['Playfair Display', 'Montserrat', 'Bebas Neue']),
                enStyle: 'solid',
                weaveShadow: randInt(40, 65),
                enSizeScale: randInt(92, 108),
                arSizeScale: randInt(102, 120),
                offsetY: randInt(-6, 4),
                arOffsetX: randInt(-4, 4),
                arAngle: pick([-8, -6, -4, 4, 6, 8]),
                enTracking: randInt(-2, 5),
                kashida: sacredLocked ? 0 : randInt(25, 55),
                weaveFlip: rng() > 0.5,
            },
            {
                id: 'manuscript-halo',
                label: 'Manuscript Halo',
                weave: pick(['knockout', 'arabic-front']),
                arFont: pick(['Amiri', 'Gulzar', 'Scheherazade New']),
                enFont: pick(['Montserrat', 'Playfair Display', 'Bebas Neue']),
                enStyle: pick(['solid', 'shadow']),
                weaveShadow: randInt(20, 40),
                enSizeScale: randInt(100, 118),
                arSizeScale: randInt(95, 115),
                offsetY: randInt(-5, 6),
                arOffsetX: randInt(-4, 4),
                arAngle: pick([0, -4, 4]),
                enTracking: randInt(0, 8),
                kashida: sacredLocked ? 0 : randInt(35, 70),
                weaveFlip: false,
            },
        ];

        const scored = archetypes.map((variant) => ({
            ...variant,
            seed,
            score: evaluateCompositionQuality(variant, baseState.enText, baseState.arBaseText),
        }));

        scored.sort((a, b) => b.score - a.score);
        return scored;
    }

    window.KhattOptimizer = {
        mulberry32,
        evaluateCompositionQuality,
        generateCompositionVariants,
    };
})();
