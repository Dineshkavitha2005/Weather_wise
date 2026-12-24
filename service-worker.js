const CACHE_VERSION = 'v17';
const STATIC_CACHE = `weatherwise-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `weatherwise-runtime-${CACHE_VERSION}`;

const APP_SHELL = [
    './',
    './index.html',
    './offline.html',
    './auth.html',
    './styles.css',
    './theme-redesign.css',
    './auth.css',
    './app.js',
    './apiClient.js',
    './auth.js',
    './auth-state.js',
    './cities.js',
    './translations.js',
    './voice.js',
    './weatherMap.js',
    './weatherUtils.js',
    './theme.js',
    './pwa.js',
    './manifest.json',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-192.png',
    './icons/icon-maskable-512.png',
    './icons/apple-touch-icon.png',
    './icons/icon-192.svg',
    './icons/icon-512.svg'
];

const OPTIONAL_SHELL = [
    './config.js'
];

const SENSITIVE_PARAM_NAMES = new Set([
    'appid',
    'apikey',
    'api_key',
    'token',
    'access_token',
    'id_token',
    'refresh_token',
    'secret',
    'password',
    'code',
    'state',
    'oobcode'
]);

const SENSITIVE_PATH_PATTERNS = [
    /\/\.netlify\/functions\//i,
    /\/netlify\/functions\//i,
    /\/__\/auth\//i,
    /\/oauth/i,
    /\/token/i,
    /\/session/i
];

// Weather API endpoints are not cached (they contain sensitive/fresh data),
// but map tile requests under /api/weather?type=tile are safe to cache:
// they're public, cacheable, and benefit from offline map viewing.
const WEATHER_TILE_PATTERN = /\/api\/weather\?.*type=tile/i;

function isWeatherTileRequest(requestUrl) {
    return WEATHER_TILE_PATTERN.test(requestUrl.search);
}

function isSensitiveRequest(request, requestUrl) {
    if (requestUrl.origin !== self.location.origin) return true;
    // Weather map tiles are public, cacheable, and benefit from offline caching.
    // Do NOT treat /api/weather?type=tile requests as sensitive.
    if (requestUrl.pathname.startsWith('/api/') && !isWeatherTileRequest(requestUrl)) return true;
    if (SENSITIVE_PATH_PATTERNS.some(pattern => pattern.test(requestUrl.pathname))) return true;

    if (request.headers) {
        if (request.headers.has('authorization') || request.headers.has('x-api-key') || request.headers.has('x-auth-token')) {
            return true;
        }
    }

    for (const [key] of requestUrl.searchParams.entries()) {
        if (SENSITIVE_PARAM_NAMES.has(key.toLowerCase())) {
            return true;
        }
    }

    return false;
}

function isCacheableResponse(response) {
    if (!response || !response.ok) return false;
    if (response.type !== 'basic') return false;
    if (response.headers) {
        const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
        if (cacheControl.includes('no-store') || cacheControl.includes('private')) return false;
        if (response.headers.has('set-cookie')) return false;
    }
    return true;
}

async function precacheAppShell() {
    const cache = await caches.open(STATIC_CACHE);
    const requests = APP_SHELL.map(url => new Request(url, { cache: 'reload' }));
    await cache.addAll(requests);

    await Promise.all(OPTIONAL_SHELL.map(async url => {
        try {
            const response = await fetch(new Request(url, { cache: 'reload' }));
            if (response && response.ok && response.type === 'basic'
                && !(response.headers && response.headers.has('set-cookie'))) {
                await cache.put(url, response);
            }
        } catch (error) {
            // Optional files such as gitignored config.js may not exist in all environments.
        }
    }));
}

self.addEventListener('install', event => {
    event.waitUntil(precacheAppShell());
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.filter(key => ![STATIC_CACHE, RUNTIME_CACHE].includes(key))
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);
    if (requestUrl.origin !== self.location.origin) return;
    if (requestUrl.pathname.startsWith('/api/')) return;
    if (isSensitiveRequest(event.request, requestUrl)) return;

    if (event.request.mode === 'navigate') {
        event.respondWith(networkFirstNavigation(event.request, requestUrl));
        return;
    }

    event.respondWith(cacheFirst(event.request));
});

async function networkFirstNavigation(request, requestUrl) {
    const runtimeCache = await caches.open(RUNTIME_CACHE);
    try {
        const response = await fetch(request);
        if (isCacheableResponse(response)) {
            await runtimeCache.put(request, response.clone());
        }
        return response;
    } catch (error) {
        const cachedExact = await caches.match(request);
        if (cachedExact) return cachedExact;

        if (requestUrl.pathname === '/' || requestUrl.pathname.endsWith('/index.html')) {
            const indexFallback = await caches.match('./index.html');
            if (indexFallback) return indexFallback;
        }
        if (requestUrl.pathname.endsWith('/auth.html')) {
            const authFallback = await caches.match('./auth.html');
            if (authFallback) return authFallback;
        }

        const offlineFallback = await caches.match('./offline.html');
        if (offlineFallback) return offlineFallback;

        return new Response('Offline', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
    }
}

async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
        const response = await fetch(request);
        if (isCacheableResponse(response)) {
            const runtimeCache = await caches.open(RUNTIME_CACHE);
            await runtimeCache.put(request, response.clone());
        }
        return response;
    } catch (error) {
        return new Response('Offline', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
    }
}
