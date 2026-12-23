// Khatt Studio — Tide Animated Download Button (Vanilla JS port)
// Exact 1:1 port of the single-stroke morphing arrow -> wave -> pip -> ring -> check engine.

(() => {
    'use strict';

    const TAU = Math.PI * 2;
    const R = 47.6;
    const CIRC = TAU * R;

    const ARROW = [[-15.9, 3.4], [0, 22], [15.9, 3.4]];
    const SURF = [[-25.8, 4], [0, 4], [25.8, 4]];
    const CHECK = [[-18, -0.3], [-3.8, 13.1], [20.4, -9.8]];

    const STEM_LEN = 45.4;
    const WAVE_LEN = 43;
    const AMP_MAX = 4;
    const CREST_G = 3;
    const CREST_AT = 0.3;
    const SEG = 30;
    const PIP_R = 1.85;
    const PIP_SWELL = 1.25;

    const T = { dive: 420, pip: 290, seal: 400, rise: 460 };

    const easeOut = (t) => 1 - (1 - t) ** 3;
    const easeInC = (t) => t * t * t;
    const easeIO = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
    const easeOut25 = (t) => 1 - (1 - t) ** 2.5;

    const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
    const mix = (a, b, t) => a + (b - a) * t;
    const mixPt = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
    const mixSh = (A, B, t) =>
        t <= 0 ? A : t >= 1 ? B : [mixPt(A[0], B[0], t), mixPt(A[1], B[1], t), mixPt(A[2], B[2], t)];

    class Channel {
        constructor(v) {
            this.v = this.a = this.b = v;
            this.t = 1;
            this.d = 0;
            this.e = easeOut;
        }
        to(b, d, e, instant) {
            this.a = this.v;
            this.b = b;
            this.d = d;
            this.e = e;
            if (d > 0 && !instant) this.t = 0;
            else {
                this.t = 1;
                this.v = b;
            }
        }
        set(v) {
            this.v = this.a = this.b = v;
            this.t = 1;
        }
        tick(dt) {
            if (this.t >= 1) return false;
            this.t = Math.min(1, this.t + dt / this.d);
            this.v = this.a + (this.b - this.a) * this.e(this.t);
            return true;
        }
    }

    function bladePath(sh, amp, phase) {
        const [p0, p1, p2] = sh;
        let d = 'M';
        const put = ([x, y]) => {
            const yy = amp ? y + amp * Math.sin((TAU * x) / WAVE_LEN - phase) : y;
            d += `${x.toFixed(2)} ${yy.toFixed(2)}L`;
        };
        for (let j = 0; j <= SEG; j++) put(mixPt(p0, p1, j / SEG));
        for (let j = 1; j <= SEG; j++) put(mixPt(p1, p2, j / SEG));
        return d.slice(0, -1);
    }

    function stemPath(apexY, k, dy) {
        if (k <= 0.012) return '';
        const mid = apexY + dy - STEM_LEN / 2;
        const half = (STEM_LEN * k) / 2;
        return `M0 ${(mid - half).toFixed(2)}L0 ${(mid + half).toFixed(2)}`;
    }

    const prefersReduced = () =>
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function createTideDownloadButton(container, options = {}) {
        if (!container) return null;

        let fileName = options.fileName || 'wallpaper.png';
        let fileMeta = options.fileMeta || 'Ready to export';
        let fileSize = options.fileSize || 'HD';
        const durationMs = options.durationMs || 1500;
        const holdMs = options.holdMs || 2000;
        const onDownload = options.onDownload || null;

        container.classList.add('td-root', options.theme === 'dark' ? 'td-dark' : 'td-light');
        container.innerHTML = `
            <div class="td-card">
                <div class="td-file">
                    <p class="td-name"></p>
                    <p class="td-meta"></p>
                </div>
                <div class="td-tide" data-state="idle">
                    <button type="button" class="td-btn" aria-label="Download ${fileName}">
                        <svg class="td-dial" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
                            <circle class="td-track" cx="0" cy="0" r="${R}" />
                            <circle class="td-arc" cx="0" cy="0" r="${R}" transform="rotate(-90)" />
                            <circle class="td-pip" cx="0" cy="4" r="${PIP_R}" opacity="0" />
                            <path class="td-stem" d="M0 -23.4L0 22" />
                            <path class="td-blade" d="M-15.9 3.4L0 22L15.9 3.4" />
                            <text class="td-pct" x="0" y="25.9" text-anchor="middle"></text>
                        </svg>
                    </button>
                    <span class="td-sr" role="progressbar" aria-label="Downloading ${fileName}" aria-valuemin="0" aria-valuemax="100" hidden></span>
                    <span class="td-status" role="status" aria-live="polite">Press to download</span>
                </div>
            </div>
        `;

        const nameEl = container.querySelector('.td-name');
        const metaEl = container.querySelector('.td-meta');
        const tideEl = container.querySelector('.td-tide');
        const btnEl = container.querySelector('.td-btn');
        const bladeEl = container.querySelector('.td-blade');
        const stemEl = container.querySelector('.td-stem');
        const arcEl = container.querySelector('.td-arc');
        const pipEl = container.querySelector('.td-pip');
        const pctEl = container.querySelector('.td-pct');
        const meterEl = container.querySelector('.td-sr');
        const statusEl = container.querySelector('.td-status');

        nameEl.textContent = fileName;
        metaEl.textContent = fileMeta;

        const open = new Channel(0);
        const fold = new Channel(0);
        const stemK = new Channel(1);
        const stemY = new Channel(0);
        const stemO = new Channel(1);
        const arc = new Channel(0);
        const amp = new Channel(0);
        const pip = new Channel(0);
        const all = [open, fold, stemK, stemY, stemO, arc, amp, pip];

        let state = 'idle';
        let bead = false;
        let flying = false;
        let sealing = false;
        let reduced = false;
        let phaseW = 0;
        let raf = 0;
        let last = 0;
        let runT0 = 0;
        let shown = 0;
        let rateS = 0;
        let splash = 0;
        let said = -1;
        let timers = [];
        let lastSavedLabel = fileSize;

        const later = (ms, fn) => {
            const id = window.setTimeout(() => {
                timers = timers.filter((t) => t !== id);
                fn();
            }, reduced ? 0 : Math.max(0, ms));
            timers.push(id);
        };

        const setState = (next) => {
            state = next;
            tideEl.setAttribute('data-state', next);
            const busy = next !== 'idle' && next !== 'done';
            if (busy) btnEl.setAttribute('aria-busy', 'true');
            else btnEl.removeAttribute('aria-busy');
            btnEl.setAttribute('aria-label', next === 'done' ? `Downloaded ${fileName}. Press to reset` : `Download ${fileName}`);
            kick();
        };

        const setStatus = (text) => {
            statusEl.textContent = text;
        };

        const pace = (x) => 1 - (1 - clamp(x)) ** 1.8;
        const net = (u) => 1 - (1 - clamp(u)) ** 1.7;

        function advance(dt) {
            if (state !== 'run') return;
            const dur = Math.max(600, durationMs);
            const el = performance.now() - runT0;
            const ratio = net(el / (dur * 0.87));
            const prev = shown;
            shown = Math.max(shown, Math.min(ratio, pace(el / dur)));
            arc.set(shown);

            const inst = dt > 0 ? ((shown - prev) / dt) * 1000 : 0;
            rateS += (inst - rateS) * (inst > rateS ? 0.14 : 0.1);
            splash *= 0.94;
            amp.set(reduced ? 0 : Math.min(AMP_MAX, AMP_MAX * clamp(rateS / CREST_AT) ** CREST_G + splash));

            const pc = Math.round(shown * 100);
            if (pc !== said && meterEl) {
                meterEl.setAttribute('aria-valuenow', String(pc));
                said = pc;
            }
            if (shown >= 0.999 && !sealing) seal();
        }

        function draw(dt) {
            let moving = false;
            for (const c of all) moving = c.tick(dt) || moving;

            const a = amp.v;
            if (a > 0.01) {
                phaseW += (0.9 + 2.6 * (a / AMP_MAX)) * dt * 0.001 * TAU;
                moving = true;
            }

            const sh = mixSh(mixSh(ARROW, SURF, open.v), CHECK, fold.v);
            bladeEl.setAttribute('d', bladePath(sh, a, phaseW));
            stemEl.setAttribute('d', stemPath(sh[1][1], stemK.v, stemY.v));
            stemEl.setAttribute('opacity', stemO.v.toFixed(3));

            const drawn = bead ? Math.max(arc.v, 0.0035) : arc.v;
            arcEl.setAttribute('stroke-dashoffset', (CIRC * (1 - drawn)).toFixed(3));

            pipEl.setAttribute('opacity', flying ? '1' : '0');
            if (flying) {
                pipEl.setAttribute('cy', mix(SURF[1][1], -R, pip.v).toFixed(2));
                const bulge = Math.pow(Math.sin(Math.PI * pip.v), 0.55);
                pipEl.setAttribute('r', (PIP_R + PIP_SWELL * bulge).toFixed(2));
            }
            pctEl.textContent = `${Math.round(arc.v * 100)}%`;
            return moving;
        }

        function loop(t) {
            const dt = last ? Math.min(64, t - last) : 16.7;
            last = t;
            advance(dt);
            const moving = draw(dt);
            if (moving || (state !== 'idle' && state !== 'done')) raf = requestAnimationFrame(loop);
            else {
                raf = 0;
                last = 0;
            }
        }

        function kick() {
            if (!raf) {
                last = 0;
                raf = requestAnimationFrame(loop);
            }
        }

        function press() {
            if (state === 'done') {
                timers.forEach(clearTimeout);
                timers = [];
                rise();
                return;
            }
            if (state !== 'idle') return;

            reduced = prefersReduced();
            shown = 0;
            rateS = 0;
            said = -1;
            sealing = false;
            flying = false;
            bead = false;
            lastSavedLabel = fileSize;

            arc.set(0);
            fold.set(0);
            pip.set(0);
            stemY.set(0);
            stemO.set(1);
            meterEl.hidden = false;
            meterEl.setAttribute('aria-valuenow', '0');

            setState('dive');
            setStatus('Preparing…');
            splash = reduced ? 0 : 2.8;
            stemK.to(0, T.dive * 0.62, easeInC, reduced);
            open.to(1, T.dive, easeOut, reduced);

            // Kick off real export in parallel so the browser downloads & reports exact file size
            if (typeof onDownload === 'function') {
                Promise.resolve(onDownload())
                    .then((info) => {
                        if (info && info.sizeLabel) lastSavedLabel = info.sizeLabel;
                        if (info && info.filename) {
                            fileName = info.filename;
                            nameEl.textContent = fileName;
                        }
                    })
                    .catch(() => {});
            }

            const startRun = () => {
                flying = false;
                bead = true;
                runT0 = performance.now();
                setStatus('Exporting…');
                setState('run');
            };
            if (reduced) {
                startRun();
                return;
            }

            later(T.dive * 0.82, () => {
                flying = true;
                pip.set(0);
                pip.to(1, T.pip, easeOut25, false);
                kick();
                later(T.pip, startRun);
            });
        }

        function seal() {
            sealing = true;
            setState('seal');
            amp.to(0, 260, easeOut, reduced);
            arc.to(1, 200, easeOut, reduced);
            meterEl.hidden = true;
            later(300, () => {
                fold.to(1, T.seal, easeOut, reduced);
                setStatus(`Saved · ${lastSavedLabel}`);
                kick();
                later(T.seal, () => {
                    setState('done');
                    later(holdMs, rise);
                });
            });
        }

        function rise() {
            setState('rise');
            bead = false;
            arc.to(0, T.rise * 0.95, easeIO, reduced);
            fold.to(0, T.rise * 0.55, easeOut, reduced);
            later(T.rise * 0.42, () => {
                stemY.set(reduced ? 0 : -18);
                stemK.set(1);
                stemO.set(reduced ? 1 : 0);
                stemO.to(1, 180, easeOut, reduced);
                open.to(0, T.rise * 0.72, easeOut, reduced);
                stemY.to(0, T.rise * 0.78, easeOut, reduced);
                kick();
                later(T.rise * 0.86, () => {
                    setStatus('Press to download');
                    setState('idle');
                });
            });
        }

        btnEl.addEventListener('click', press);
        arcEl.setAttribute('stroke-dasharray', CIRC.toFixed(3));
        draw(0);

        return {
            press,
            setTheme(theme) {
                const isDark = theme === 'dark';
                container.classList.toggle('td-dark', isDark);
                container.classList.toggle('td-light', !isDark);
            },
            updateMeta(meta) {
                if (meta.fileName) {
                    fileName = meta.fileName;
                    nameEl.textContent = fileName;
                    meterEl.setAttribute('aria-label', `Downloading ${fileName}`);
                    if (state === 'idle') btnEl.setAttribute('aria-label', `Download ${fileName}`);
                }
                if (meta.fileMeta) {
                    fileMeta = meta.fileMeta;
                    metaEl.textContent = fileMeta;
                }
                if (meta.fileSize) {
                    fileSize = meta.fileSize;
                }
            },
        };
    }

    window.createTideDownloadButton = createTideDownloadButton;
})();
