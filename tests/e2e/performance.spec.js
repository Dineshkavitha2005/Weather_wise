const { test, expect } = require('@playwright/test');

const londonWeather = {
    name: 'London',
    sys: { country: 'GB', sunrise: 0, sunset: 3600 },
    main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 },
    wind: { speed: 2 },
    visibility: 10000,
    clouds: { all: 0 },
    weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }]
};

const newYorkWeather = {
    name: 'New York',
    sys: { country: 'US', sunrise: 0, sunset: 3600 },
    main: { temp: 21, feels_like: 20, humidity: 50, pressure: 1015 },
    wind: { speed: 4 },
    visibility: 10000,
    clouds: { all: 10 },
    weather: [{ icon: '02d', description: 'few clouds', main: 'Clouds', id: 801 }]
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

test('meets desktop performance targets with zero external render-blocking resources', async ({ page }) => {
    await page.addInitScript(() => {
        window.__perfAudit = { lcp: 0, cls: 0, longTasks: [] };
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) window.__perfAudit.lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) window.__perfAudit.cls += entry.value;
            }
        }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) window.__perfAudit.longTasks.push(entry.duration);
        }).observe({ type: 'longtask', buffered: true });
    });

    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        if (type === 'tile') return route.fulfill({ status: 204, body: '' });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html', { waitUntil: 'load' });
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await page.waitForTimeout(300);

    const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const paints = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, p.startTime]));
        const blocking = performance.getEntriesByType('resource')
            .filter(r => r.renderBlockingStatus === 'blocking')
            .map(r => r.name);
        const tbt = window.__perfAudit.longTasks.reduce((sum, d) => sum + Math.max(0, d - 50), 0);
        return {
            domInteractive: nav.domInteractive,
            fcp: paints['first-contentful-paint'] || 0,
            lcp: window.__perfAudit.lcp,
            cls: window.__perfAudit.cls,
            tbt,
            blocking
        };
    });

    expect(metrics.blocking.every(url => url.startsWith('http://127.0.0.1:4173/'))).toBe(true);
    expect(metrics.fcp).toBeLessThan(1500);
    expect(metrics.lcp).toBeLessThan(2000);
    expect(metrics.cls).toBeLessThanOrEqual(0.1);
    expect(metrics.tbt).toBeLessThanOrEqual(250);
});

test('verifies throttled mobile warm-cache performance targets', async ({ browser }) => {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        serviceWorkers: 'allow'
    });
    const page = await context.newPage();

    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        if (type === 'tile') return route.fulfill({ status: 204, body: '' });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    // Prime Service Worker cache
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        if (reg.active && reg.active.state === 'activating') {
            await new Promise(resolve => {
                reg.active.addEventListener('statechange', () => {
                    if (reg.active.state === 'activated') resolve();
                });
                setTimeout(resolve, 3000);
            });
        }
    });

    await page.addInitScript(() => {
        window.__mobileAudit = { lcp: 0, cls: 0 };
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) window.__mobileAudit.lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) window.__mobileAudit.cls += entry.value;
            }
        }).observe({ type: 'layout-shift', buffered: true });
    });

    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
        latency: 150
    });

    await page.goto('/index.html', { waitUntil: 'load' });
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 15000 });

    const mobileMetrics = await page.evaluate(() => {
        const paints = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, p.startTime]));
        return {
            fcp: paints['first-contentful-paint'] || 0,
            lcp: window.__mobileAudit.lcp,
            cls: window.__mobileAudit.cls
        };
    });

    expect(mobileMetrics.fcp).toBeLessThan(1500);
    expect(mobileMetrics.lcp).toBeLessThan(2500);
    expect(mobileMetrics.cls).toBeLessThanOrEqual(0.1);
    await context.close();
});

test('lazy-loads cities.js on search focus and skips unconfigured Firebase SDKs on initial load', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

    const initialLoaded = await page.evaluate(() => ({
        hasCitiesDb: typeof citiesDatabase !== 'undefined',
        hasFirebase: typeof window.firebase !== 'undefined'
    }));
    expect(initialLoaded.hasCitiesDb).toBe(false);
    expect(initialLoaded.hasFirebase).toBe(false);

    await page.locator('#citySearch').focus();
    await page.locator('#citySearch').fill('Lon');
    await expect(page.locator('#suggestionsContainer')).toHaveClass(/active/, { timeout: 5000 });
    expect(await page.evaluate(() => typeof citiesDatabase !== 'undefined')).toBe(true);
});

test('debounces search autocomplete and prevents repeated geocode/weather API requests within TTL', async ({ page }) => {
    const apiCounts = { geocode: 0, current: 0, forecast: 0 };

    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'geocode') {
            apiCounts.geocode += 1;
            return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        }
        if (type === 'current') {
            apiCounts.current += 1;
            const lat = Number(url.searchParams.get('lat'));
            return route.fulfill({ json: Math.abs(lat - 40.7) < 0.1 ? newYorkWeather : londonWeather });
        }
        if (type === 'forecast') {
            apiCounts.forecast += 1;
            return route.fulfill({ json: makeForecast(21) });
        }
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

    // Rapid typing should debounce searchCities instead of invoking it on every keystroke
    await page.locator('#citySearch').focus();
    await page.evaluate(() => ensureCitiesLoaded());
    await page.evaluate(() => {
        window.__searchCitiesCalls = 0;
        const orig = window.searchCities;
        window.searchCities = function (q) {
            window.__searchCitiesCalls += 1;
            return orig(q);
        };
    });
    await page.locator('#citySearch').type('Lond', { delay: 20 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__searchCitiesCalls)).toBe(1);

    // Search New York twice within cache TTL -> API should only be hit once for NY
    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#cityName')).toContainText('New York');
    const afterFirstSearch = { ...apiCounts };

    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#cityName')).toContainText('New York');
    expect(apiCounts).toEqual(afterFirstSearch);
});

test('prevents duplicate chatbot requests while one is in flight', async ({ page }) => {
    let chatPostCount = 0;

    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
    await page.route('**/api/chat', async route => {
        chatPostCount += 1;
        await new Promise(r => setTimeout(r, 1500));
        await route.fulfill({ json: { answer: 'Clear and 15°C.' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

    await page.locator('#chatbotToggle').click();
    await page.locator('#chatInput').fill('Today weather?');
    await page.locator('#sendChatBtn').click();

    await expect(page.locator('#sendChatBtn')).toBeDisabled();
    await expect(page.locator('.quick-q').first()).toBeDisabled();
    const stillDisabled = await page.evaluate(() => {
        document.getElementById('sendChatBtn').click();
        document.querySelector('.quick-q').click();
        return document.getElementById('sendChatBtn').disabled;
    });
    expect(stillDisabled).toBe(true);

    await expect(page.locator('#chatMessages')).toContainText('Clear and 15°C.', { timeout: 5000 });
    expect(chatPostCount).toBe(1);
    await expect(page.locator('#sendChatBtn')).toBeEnabled();
});

test('ensures map initialization is idempotent and not repeated on concurrent calls', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: londonWeather });
        if (type === 'forecast') return route.fulfill({ json: makeForecast(15) });
        if (type === 'tile') return route.fulfill({ status: 204, body: '' });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

    await page.evaluate(async () => {
        await Promise.all([initWeatherMap(), initWeatherMap(), initWeatherMap()]);
    });

    const mapInfo = await page.evaluate(() => ({
        layerBtnCount: document.querySelectorAll('#mapLayerControls .map-layer-btn').length,
        hasLeafletId: Boolean(document.getElementById('weatherMapContainer')._leaflet_id)
    }));
    expect(mapInfo.hasLeafletId).toBe(true);
    expect(mapInfo.layerBtnCount).toBe(5);
});
