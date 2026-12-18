const fs = require('fs');
const path = require('path');
const vm = require('vm');
const api = require('../../apiClient');

const ROOT = path.join(__dirname, '..', '..');

function readPngDimensions(buffer) {
    const pngSignature = '89504e470d0a1a0a';
    if (buffer.subarray(0, 8).toString('hex') !== pngSignature) {
        return null;
    }
    return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20)
    };
}

describe('PWA manifest.json and icons audit', () => {
    const manifestPath = path.join(ROOT, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    it('defines all required web app manifest metadata fields', () => {
        expect(typeof manifest.name).toBe('string');
        expect(manifest.name.trim().length).toBeGreaterThan(0);
        expect(manifest.short_name).toBe('WeatherWise');
        expect(typeof manifest.description).toBe('string');
        expect(manifest.description.trim().length).toBeGreaterThan(10);
        expect(manifest.start_url).toBe('./index.html');
        expect(manifest.scope).toBe('./');
        expect(manifest.display).toBe('standalone');
        expect(manifest.theme_color).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(manifest.background_color).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(Array.isArray(manifest.icons)).toBe(true);
        expect(manifest.icons.length).toBeGreaterThanOrEqual(4);
    });

    it('includes separate any and maskable PNG icons of 192x192 and 512x512', () => {
        const pngIcons = manifest.icons.filter(icon => icon.type === 'image/png');
        expect(pngIcons.some(i => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
        expect(pngIcons.some(i => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
        expect(pngIcons.some(i => i.sizes === '192x192' && i.purpose === 'maskable')).toBe(true);
        expect(pngIcons.some(i => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
        expect(manifest.icons.some(i => i.purpose === 'any maskable')).toBe(false);
    });

    it('verifies all manifest icon files exist and are valid PNG or SVG assets', () => {
        for (const icon of manifest.icons) {
            const filePath = path.join(ROOT, icon.src);
            expect(fs.existsSync(filePath)).toBe(true);
            const buf = fs.readFileSync(filePath);
            expect(buf.length).toBeGreaterThan(0);

            if (icon.type === 'image/png') {
                const dims = readPngDimensions(buf);
                expect(dims).not.toBeNull();
                const [expectedW, expectedH] = icon.sizes.split('x').map(Number);
                expect(dims.width).toBe(expectedW);
                expect(dims.height).toBe(expectedH);
            } else if (icon.type === 'image/svg+xml') {
                const text = buf.toString('utf8');
                expect(text).toContain('<svg');
                expect(text).toContain('</svg>');
                expect(text).toContain('viewBox=');
            }
        }

        const appleIcon = path.join(ROOT, 'icons', 'apple-touch-icon.png');
        expect(fs.existsSync(appleIcon)).toBe(true);
        expect(readPngDimensions(fs.readFileSync(appleIcon))).toEqual({ width: 180, height: 180 });
    });

    it('links manifest.json, theme-color, and icons in index.html and auth.html', () => {
        for (const htmlFile of ['index.html', 'auth.html']) {
            const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
            expect(html).toContain('<link rel="manifest" href="manifest.json">');
            expect(html).toContain('<meta name="theme-color" content="#0277bd">');
            expect(html).toContain('icons/icon-192.png');
            expect(html).toContain('icons/apple-touch-icon.png');
        }
    });
});

describe('Service worker app-shell, security, and update lifecycle', () => {
    const swSource = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');

    function loadServiceWorkerHelpers() {
        const listeners = {};
        const context = {
            URL,
            Set,
            RegExp,
            Promise,
            Request: function Request(url) { this.url = url; },
            Response: function Response() {},
            self: {
                location: { origin: 'https://weatherwise.example' },
                addEventListener: (name, fn) => { listeners[name] = fn; },
                skipWaiting: () => {},
                clients: { claim: () => Promise.resolve() }
            },
            caches: {
                open: async () => ({ addAll: async () => {}, put: async () => {}, match: async () => null }),
                keys: async () => [],
                match: async () => null,
                delete: async () => true
            },
            fetch: async () => ({ ok: true })
        };
        const exports = vm.runInNewContext(`${swSource}\n;({ APP_SHELL, OPTIONAL_SHELL, isSensitiveRequest, isCacheableResponse });`, context);
        return exports;
    }

    it('precaches every required app-shell file and verifies each exists on disk', () => {
        const ctx = loadServiceWorkerHelpers();
        const shell = Array.from(ctx.APP_SHELL);
        expect(shell).toContain('./index.html');
        expect(shell).toContain('./offline.html');
        expect(shell).toContain('./voice.js');
        expect(shell).toContain('./theme.js');
        expect(shell).toContain('./pwa.js');
        expect(shell).toContain('./apiClient.js');
        expect(shell).toContain('./manifest.json');

        for (const entry of shell) {
            const rel = entry === './' ? 'index.html' : entry.replace(/^\.\//, '');
            expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
        }

        // Verify every local script and stylesheet/manifest/icon in index.html & auth.html is cached
        const covered = new Set([...shell, ...Array.from(ctx.OPTIONAL_SHELL)].map(s => s.replace(/^\.\//, '')));
        for (const htmlFile of ['index.html', 'auth.html']) {
            const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
            const matches = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
            for (const asset of matches) {
                if (/^https?:\/\//i.test(asset) || asset.startsWith('#')) continue;
                expect(covered.has(asset)).toBe(true);
            }
        }
    });

    it('never caches API routes, auth tokens, or private credentials', () => {
        const ctx = loadServiceWorkerHelpers();
        const makeReq = (url, headers = {}) => ({
            url,
            headers: { has: key => Object.keys(headers).some(h => h.toLowerCase() === key.toLowerCase()) }
        });

        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/api/weather?type=current'), new URL('https://weatherwise.example/api/weather?type=current'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/api/chat'), new URL('https://weatherwise.example/api/chat'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/.netlify/functions/weather'), new URL('https://weatherwise.example/.netlify/functions/weather'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/index.html?appid=secret123'), new URL('https://weatherwise.example/index.html?appid=secret123'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/index.html?token=abc'), new URL('https://weatherwise.example/index.html?token=abc'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/app.js', { Authorization: 'Bearer secret' }), new URL('https://weatherwise.example/app.js'))).toBe(true);
        expect(ctx.isSensitiveRequest(makeReq('https://identitytoolkit.googleapis.com/v1/accounts'), new URL('https://identitytoolkit.googleapis.com/v1/accounts'))).toBe(true);

        // Normal static shell requests remain cacheable
        expect(ctx.isSensitiveRequest(makeReq('https://weatherwise.example/app.js'), new URL('https://weatherwise.example/app.js'))).toBe(false);

        // Response-level protection against no-store, private, Set-Cookie, and non-basic
        const makeRes = ({ ok = true, type = 'basic', headers = {} } = {}) => ({
            ok,
            type,
            headers: {
                get: k => headers[k.toLowerCase()] || null,
                has: k => Object.prototype.hasOwnProperty.call(headers, k.toLowerCase())
            }
        });
        expect(ctx.isCacheableResponse(makeRes())).toBe(true);
        expect(ctx.isCacheableResponse(makeRes({ headers: { 'cache-control': 'no-store' } }))).toBe(false);
        expect(ctx.isCacheableResponse(makeRes({ headers: { 'cache-control': 'private, max-age=60' } }))).toBe(false);
        expect(ctx.isCacheableResponse(makeRes({ headers: { 'set-cookie': 'sid=123' } }))).toBe(false);
        expect(ctx.isCacheableResponse(makeRes({ type: 'cors' }))).toBe(false);
    });

    it('supports explicit SKIP_WAITING message for controlled updates instead of skipping wait in install', () => {
        expect(swSource).toContain("event.data.type === 'SKIP_WAITING'");
        const installBlock = swSource.match(/addEventListener\('install'[\s\S]*?\}\);/);
        expect(installBlock).not.toBeNull();
        expect(installBlock[0]).not.toContain('skipWaiting');
    });
});

describe('apiClient outer abort vs timeout distinction', () => {
    it('throws ABORTED when cancelled via outer signal instead of TIMEOUT', async () => {
        const controller = new AbortController();
        const hangFetch = (url, init) => new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
            });
        });
        const promise = api.getCurrentWeather(1, 2, { fetchImpl: hangFetch, timeoutMs: 5000, signal: controller.signal });
        controller.abort();
        await expect(promise).rejects.toMatchObject({ name: 'WeatherApiError', code: 'ABORTED' });
    });
});
