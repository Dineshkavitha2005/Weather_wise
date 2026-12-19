const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'allow' });

const londonWeather = {
    name: 'London',
    sys: { country: 'GB', sunrise: 0, sunset: 3600 },
    main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 },
    wind: { speed: 2 },
    visibility: 10000,
    clouds: { all: 0 },
    weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }]
};

const tokyoWeather = {
    name: 'Tokyo',
    sys: { country: 'JP', sunrise: 0, sunset: 3600 },
    main: { temp: 22, feels_like: 21, humidity: 55, pressure: 1016 },
    wind: { speed: 3 },
    visibility: 10000,
    clouds: { all: 10 },
    weather: [{ icon: '02d', description: 'few clouds', main: 'Clouds', id: 801 }]
};

const parisWeather = {
    name: 'Paris',
    sys: { country: 'FR', sunrise: 0, sunset: 3600 },
    main: { temp: 9, feels_like: 7, humidity: 80, pressure: 1008 },
    wind: { speed: 5 },
    visibility: 8000,
    clouds: { all: 75 },
    weather: [{ icon: '10d', description: 'light rain', main: 'Rain', id: 500 }]
};

function makeForecast(baseTemp) {
    const start = Math.floor(Date.now() / 1000) + 10800;
    return {
        list: Array.from({ length: 40 }, (_, index) => ({
            dt: start + index * 10800,
            main: { temp: baseTemp + (index % 5) },
            pop: 0.1,
            weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }]
        }))
    };
}

async function waitForActiveServiceWorker(page) {
    return page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        if (reg.active && reg.active.state === 'activating') {
            await new Promise(resolve => {
                reg.active.addEventListener('statechange', () => {
                    if (reg.active.state === 'activated') resolve();
                });
                setTimeout(resolve, 4000);
            });
        }
        if (!navigator.serviceWorker.controller) {
            await new Promise(resolve => {
                navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
                setTimeout(resolve, 4000);
            });
        }
        return {
            scope: reg.scope,
            activeState: reg.active ? reg.active.state : null,
            hasController: Boolean(navigator.serviceWorker.controller)
        };
    });
}

test('loads manifest.json and validates all declared icons over HTTP', async ({ page, request }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBe('manifest.json');

    const manifestRes = await request.get('/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();

    expect(manifest.name).toBe('WeatherWise - AI Weather Companion');
    expect(manifest.short_name).toBe('WeatherWise');
    expect(manifest.description).toBeTruthy();
    expect(manifest.start_url).toBe('./index.html');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#0277bd');
    expect(manifest.background_color).toBe('#e0f7fa');
    expect(Array.isArray(manifest.icons) && manifest.icons.length).toBeGreaterThanOrEqual(4);

    for (const icon of manifest.icons) {
        const iconRes = await request.get(`/${icon.src}`);
        expect(iconRes.status()).toBe(200);
        const body = await iconRes.body();
        expect(body.length).toBeGreaterThan(0);
    }
});

test('registers service worker, precaches app shell, and keeps API/auth data out of CacheStorage', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

    const swInfo = await waitForActiveServiceWorker(page);
    expect(swInfo.activeState).toBe('activated');
    expect(swInfo.hasController).toBe(true);

    const cacheAudit = await page.evaluate(async () => {
        const keys = await caches.keys();
        const cachedUrls = [];
        for (const name of keys) {
            const cache = await caches.open(name);
            const requests = await cache.keys();
            requests.forEach(req => cachedUrls.push(req.url));
        }
        return { keys, cachedUrls };
    });

    expect(cacheAudit.keys.some(k => k.startsWith('weatherwise-static-'))).toBe(true);
    expect(cacheAudit.cachedUrls.some(u => u.endsWith('/index.html'))).toBe(true);
    expect(cacheAudit.cachedUrls.some(u => u.endsWith('/offline.html'))).toBe(true);
    expect(cacheAudit.cachedUrls.some(u => u.endsWith('/manifest.json'))).toBe(true);
    expect(cacheAudit.cachedUrls.some(u => u.includes('/api/'))).toBe(false);
    expect(cacheAudit.cachedUrls.some(u => /appid=|token=|password=/i.test(u))).toBe(false);
});

test('preserves last forecast offline with clear stale/offline label and serves offline fallback page for uncached routes', async ({ page, context }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await waitForActiveServiceWorker(page);

    const savedStorage = await page.evaluate(() => localStorage.getItem('weatherwise_last_forecast_v1'));
    expect(savedStorage).toBeTruthy();
    expect(savedStorage).not.toMatch(/apiKey|password|refreshToken|Bearer/i);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.locator('#cityName')).toContainText('London', { timeout: 10000 });
    await expect(page.locator('#currentTemp')).toHaveText('15°C');
    const forecastCardCount = await page.locator('#weeklyForecast .forecast-card').count();
    expect(forecastCardCount).toBeGreaterThanOrEqual(5);
    await expect(page.locator('#dataStatusBanner')).toBeVisible();
    await expect(page.locator('#dataStatusBanner')).toHaveAttribute('data-status', 'offline');
    await expect(page.locator('#dataStatusBanner')).toContainText('You are offline. Showing saved weather data.');

    // Uncached navigation route falls back to offline.html
    await page.goto('/nonexistent-route.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toHaveText("You're Offline");

    // Empty-cache offline state on index.html surfaces unavailable state gracefully
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.removeItem('weatherwise_last_forecast_v1'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#dataStatusBanner')).toBeVisible();
    await expect(page.locator('#dataStatusBanner')).toHaveAttribute('data-status', 'unavailable');
    await expect(page.locator('#currentTemp')).toHaveText('--°');

    await context.setOffline(false);
});

test('prevents stale slow city responses from overwriting a newer city search', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const lat = Number(url.searchParams.get('lat'));

        if (type === 'geocode') {
            if (q.includes('paris')) {
                await new Promise(r => setTimeout(r, 900));
                try {
                    return await route.fulfill({ json: [{ lat: 48.85, lon: 2.35, name: 'Paris', country: 'FR' }] });
                } catch {
                    return;
                }
            }
            if (q.includes('tokyo')) {
                return route.fulfill({ json: [{ lat: 35.68, lon: 139.76, name: 'Tokyo', country: 'JP' }] });
            }
        }

        if (type === 'current') {
            if (Math.abs(lat - 48.85) < 0.1) {
                await new Promise(r => setTimeout(r, 900));
                try {
                    return await route.fulfill({ json: parisWeather });
                } catch {
                    return;
                }
            }
            if (Math.abs(lat - 35.68) < 0.1) {
                return route.fulfill({ json: tokyoWeather });
            }
            return route.fulfill({ json: londonWeather });
        }

        if (type === 'forecast') {
            if (Math.abs(lat - 48.85) < 0.1) {
                await new Promise(r => setTimeout(r, 900));
                try {
                    return await route.fulfill({ json: makeForecast(9) });
                } catch {
                    return;
                }
            }
            if (Math.abs(lat - 35.68) < 0.1) {
                return route.fulfill({ json: makeForecast(22) });
            }
            return route.fulfill({ json: makeForecast(15) });
        }

        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#cityName')).toContainText('London', { timeout: 10000 });

    // Start slow search for Paris
    await page.locator('#citySearch').fill('Paris');
    await page.locator('#searchBtn').click();

    // Immediately supersede with fast search for Tokyo via Enter key
    await page.locator('#citySearch').fill('Tokyo');
    await page.locator('#citySearch').press('Enter');

    await expect(page.locator('#cityName')).toContainText('Tokyo', { timeout: 10000 });
    await expect(page.locator('#currentTemp')).toHaveText('22°C');

    // Wait longer than Paris's delayed response and confirm Paris never overwrites Tokyo
    await page.waitForTimeout(1200);
    await expect(page.locator('#cityName')).toContainText('Tokyo');
    await expect(page.locator('#currentTemp')).toHaveText('22°C');
    await expect(page.locator('#dataStatusBanner')).toBeHidden();
});

test('notifies user when a service worker update is available and activates on refresh', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await waitForActiveServiceWorker(page);

    // Registering a distinct script URL for the same scope triggers the real browser
    // updatefound -> installed (waiting) -> SKIP_WAITING -> controllerchange -> reload lifecycle.
    await page.evaluate(async () => {
        await navigator.serviceWorker.register('./service-worker.js?v=test-update', { scope: './' });
    });

    const updateBanner = page.locator('.sw-update-banner');
    await expect(updateBanner).toBeVisible({ timeout: 10000 });
    await expect(updateBanner).toContainText('Update available');

    const [reloaded] = await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        updateBanner.locator('.sw-update-apply').click()
    ]);
    expect(reloaded).toBeTruthy();
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    const activeScriptUrl = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        return reg && reg.active ? reg.active.scriptURL : '';
    });
    expect(activeScriptUrl).toContain('service-worker.js?v=test-update');
});

test('improves mobile install prompt behavior on Android and iOS', async ({ browser }) => {
    // Android Chromium flow: hidden until beforeinstallprompt fires, clickable without horizontal overflow
    const androidContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
    });
    const androidPage = await androidContext.newPage();
    await androidPage.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await androidPage.goto('/index.html');
    await expect(androidPage.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await expect(androidPage.locator('.install-prompt')).toHaveCount(0);

    await androidPage.evaluate(() => {
        window.__promptCalled = false;
        const evt = new Event('beforeinstallprompt', { cancelable: true });
        evt.prompt = () => { window.__promptCalled = true; };
        evt.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
        window.dispatchEvent(evt);
    });

    const installBanner = androidPage.locator('.install-prompt');
    await expect(installBanner).toBeVisible();
    const layout = await androidPage.evaluate(() => {
        const banner = document.querySelector('.install-prompt').getBoundingClientRect();
        const chat = document.querySelector('#chatbotToggle').getBoundingClientRect();
        const overlapsChat = !(banner.right <= chat.left || banner.left >= chat.right || banner.bottom <= chat.top || banner.top >= chat.bottom);
        return {
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            overlapsChat,
            installHeight: document.querySelector('.install-prompt-install').getBoundingClientRect().height
        };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.overlapsChat).toBe(false);
    expect(layout.installHeight).toBeGreaterThanOrEqual(44);

    await installBanner.locator('.install-prompt-install').click();
    expect(await androidPage.evaluate(() => window.__promptCalled)).toBe(true);
    await expect(installBanner).toHaveCount(0);
    await androidContext.close();

    // iOS Safari flow: shows Share instructions without a dead Install button, persists dismissal
    const iosContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    });
    const iosPage = await iosContext.newPage();
    await iosPage.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await iosPage.goto('/index.html');
    await expect(iosPage.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    const iosBanner = iosPage.locator('.install-prompt');
    await expect(iosBanner).toBeVisible();
    await expect(iosBanner).toContainText('Tap Share, then Add to Home Screen.');
    await expect(iosBanner.locator('.install-prompt-install')).toHaveCount(0);
    await iosBanner.locator('.install-prompt-dismiss').click();
    await expect(iosBanner).toHaveCount(0);

    await iosPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(iosPage.locator('.install-prompt')).toHaveCount(0);
    await iosContext.close();
});
