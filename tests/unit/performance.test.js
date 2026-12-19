const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

describe('Frontend performance audit checks', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const authHtml = fs.readFileSync(path.join(ROOT, 'auth.html'), 'utf8');
    const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const mapSource = fs.readFileSync(path.join(ROOT, 'weatherMap.js'), 'utf8');
    const pwaSource = fs.readFileSync(path.join(ROOT, 'pwa.js'), 'utf8');
    const swSource = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');

    it('eliminates render-blocking external stylesheets and synchronous heavy scripts in index.html and auth.html', () => {
        for (const html of [indexHtml, authHtml]) {
            const withoutNoscript = html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');
            expect(withoutNoscript).not.toMatch(/<link[^>]+href="https:\/\/[^"]+"(?![^>]*media="print")[^>]*rel="stylesheet"/);
            expect(html).toContain('rel="preconnect" href="https://fonts.googleapis.com"');
        }

        // index.html defers local scripts and lazy-loads cities.js, leaflet.js, and firebase SDKs
        expect(indexHtml).toContain('<script defer src="app.js"></script>');
        expect(indexHtml).not.toContain('src="cities.js"');
        expect(indexHtml).not.toContain('leaflet.js');
        expect(indexHtml).not.toContain('firebase-app-compat.js');
        expect(indexHtml).toContain('id="weatherIcon" src="icons/icon-192.svg"');
        expect(indexHtml).toContain('fetchpriority="high"');
    });

    it('removes dead code and avoids empty src="" attributes on weather images', () => {
        expect(appSource).not.toContain('voicePendingChat');
        expect(appSource).not.toContain('function speakText(');
        expect(appSource).not.toContain('shortDayNames');
        expect(appSource).not.toMatch(/<img[^>]+src=""/);
    });

    it('debounces search inputs and guards duplicate event listeners', () => {
        expect(appSource).toContain('SEARCH_DEBOUNCE_MS');
        expect(appSource).toContain('clearTimeout(searchDebounceTimer)');
        expect(appSource).toContain('eventListenersInitialized');
        expect(appSource).toContain('authObserverInitialized');
        expect(mapSource).toContain('MAP_SEARCH_DEBOUNCE_MS');
        expect(mapSource).toContain('mapSearchInitialized');
        expect(pwaSource).toContain('swListenersAttached');
    });

    it('caches non-sensitive geocode/weather data, prevents duplicate chatbot calls, and keeps map init idempotent', () => {
        expect(appSource).toContain('GEOCODE_CACHE_TTL_MS');
        expect(appSource).toContain('WEATHER_CACHE_TTL_MS');
        expect(appSource).toContain('setQuickQuestionsDisabled');
        expect(appSource).toContain('chatRequestInProgress');
        expect(mapSource).toContain('mapInitPromise');
        expect(mapSource).toContain('currentBaseTheme');
        expect(mapSource).toContain("attributeFilter: ['data-theme']");
    });

    it('uses single-lookup cacheFirst in service-worker.js', () => {
        const cacheFirstBody = swSource.match(/async function cacheFirst[\s\S]*?\n\}/);
        expect(cacheFirstBody).not.toBeNull();
        expect(cacheFirstBody[0]).not.toContain('staticCache.match');
        expect(cacheFirstBody[0]).toContain('caches.match(request)');
    });
});
