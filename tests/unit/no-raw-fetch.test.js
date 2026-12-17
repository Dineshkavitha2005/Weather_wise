const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

// Every browser-loaded script must route weather/chat HTTP traffic through
// apiClient.js. Only the centralized client and the service worker (which has
// its own caching fetch handler) are allowed to call fetch directly.
const ALLOWED_RAW_FETCH = new Set(['apiClient.js', 'service-worker.js']);

function browserScripts() {
    return fs.readdirSync(ROOT)
        .filter(name => name.endsWith('.js') || name.endsWith('.html'))
        .filter(name => !ALLOWED_RAW_FETCH.has(name));
}

describe('centralized fetch handling', () => {
    it('never calls fetch() outside apiClient.js in browser code', () => {
        const offenders = [];
        browserScripts().forEach(name => {
            const source = fs.readFileSync(path.join(ROOT, name), 'utf8');
            const matches = source.match(/\bfetch\s*\(/g);
            if (matches) offenders.push(`${name} (${matches.length} call(s))`);
        });
        expect(offenders).toEqual([]);
    });

    it('wires app.js, weatherMap.js and weatherUtils.js through WeatherApiClient', () => {
        const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
        expect(appSource).toContain('window.WeatherApiClient');
        expect(appSource).toContain('apiClient.getWeatherBundle');
        expect(appSource).toContain('apiClient.geocodeCity');
        expect(appSource).toContain('apiClient.getChatAnswer');

        const mapSource = fs.readFileSync(path.join(ROOT, 'weatherMap.js'), 'utf8');
        expect(mapSource).toContain('window.WeatherApiClient');
        expect(mapSource).toContain('mapApiClient.geocodeCity');
        expect(mapSource).toContain('mapApiClient.getCurrentWeather');
        expect(mapSource).toContain('mapApiClient.reverseGeocode');

        const utilsSource = fs.readFileSync(path.join(ROOT, 'weatherUtils.js'), 'utf8');
        expect(utilsSource).toContain('WeatherApiClient');
        expect(utilsSource).toContain('getWeatherBundle');
    });

    it('loads apiClient.js before every consumer in index.html', () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const clientIndex = html.indexOf('src="apiClient.js"');
        const mapIndex = html.indexOf('src="weatherMap.js"');
        const utilsIndex = html.indexOf('src="weatherUtils.js"');
        const appIndex = html.indexOf('src="app.js"');
        expect(clientIndex).toBeGreaterThan(-1);
        expect(clientIndex).toBeLessThan(mapIndex);
        expect(clientIndex).toBeLessThan(utilsIndex);
        expect(clientIndex).toBeLessThan(appIndex);
    });

    it('keeps loading and controls recoverable on failure (finally blocks)', () => {
        const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
        expect(appSource).toMatch(/finally\s*{[^}]*hideLoading\(\)/s);
        expect(appSource).toMatch(/finally\s*{[^}]*searchBtn\.disabled = false/s);
        expect(appSource).toMatch(/finally\s*{[^}]*sendChatBtn\.disabled = false/s);
    });

    it('keeps the service worker out of the /api cache path', () => {
        const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
        expect(sw).toContain("'./apiClient.js'");
        expect(sw).toContain("pathname.startsWith('/api/')");
    });
});
