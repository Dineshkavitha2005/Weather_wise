const { test, expect } = require('@playwright/test');

const transparentPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
);

const currentWeather = {
    name: 'London',
    sys: { country: 'GB', sunrise: 0, sunset: 3600 },
    main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 },
    wind: { speed: 2 },
    visibility: 10000,
    clouds: { all: 0 },
    weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }]
};
const forecastStart = Math.floor(Date.now() / 1000) + 10800;
const forecast = {
    list: Array.from({ length: 40 }, (_, index) => ({
        dt: forecastStart + index * 10800,
        main: { temp: 15 + index },
        pop: 0.1,
        weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }]
    }))
};

async function mockMapApis(page) {
    await page.route('**/api/weather**', async (route) => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: currentWeather });
        if (type === 'forecast') return route.fulfill({ json: forecast });
        if (type === 'tile') return route.fulfill({ status: 204, body: '' });
        if (type === 'geocode') {
            return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        }
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });

    // Deterministic tile responses (no external network dependency).
    for (const pattern of [
        '**tile.openstreetmap.org**',
        '**basemaps.cartocdn.com**',
        '**arcgisonline.com**'
    ]) {
        await page.route(pattern, async (route) => {
            await route.fulfill({ status: 200, contentType: 'image/png', body: transparentPng });
        });
    }
}

async function openInitializedMap(page) {
    await mockMapApis(page);
    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await page.locator('.maps-section').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.initWeatherMap());
    await expect(page.locator('.leaflet-control-zoom-in')).toBeVisible({ timeout: 15000 });
}

test.describe('Reference-style Leaflet map', () => {
    test('has one top-left zoom control, bottom-right attribution, title, and location pin', async ({ page }) => {
        await openInitializedMap(page);

        await expect(page.locator('.leaflet-control-zoom')).toHaveCount(1);
        await expect(page.locator('#mapLocationTitle')).toHaveText('London');
        await expect(page.locator('.location-pin')).toBeVisible();
        await expect(page.locator('.location-pin-target')).toBeVisible();

        const geometry = await page.evaluate(() => {
            const map = document.getElementById('weatherMapContainer').getBoundingClientRect();
            const zoom = document.querySelector('.leaflet-control-zoom').getBoundingClientRect();
            const attribution = document.querySelector('.leaflet-control-attribution').getBoundingClientRect();
            return {
                zoomLeft: zoom.left - map.left,
                zoomTop: zoom.top - map.top,
                attributionRightGap: map.right - attribution.right,
                attributionBottomGap: map.bottom - attribution.bottom
            };
        });

        expect(geometry.zoomLeft).toBeLessThan(40);
        expect(geometry.zoomTop).toBeLessThan(40);
        expect(geometry.attributionRightGap).toBeLessThanOrEqual(1);
        expect(geometry.attributionBottomGap).toBeLessThanOrEqual(1);
        await expect(page.locator('.leaflet-control-attribution')).toContainText('Leaflet');
        await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    });

    test('Street and Satellite segmented controls switch base tiles and pressed state', async ({ page }) => {
        await openInitializedMap(page);

        await page.locator('[data-style="satellite"]').click();
        await expect(page.locator('[data-style="satellite"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-style="standard"]')).toHaveAttribute('aria-pressed', 'false');
        await expect.poll(async () => page.evaluate(() => {
            return Array.from(document.querySelectorAll('#weatherMapContainer img'))
                .some((img) => img.src.includes('arcgisonline.com'));
        })).toBe(true);

        await page.locator('[data-style="standard"]').click();
        await expect(page.locator('[data-style="standard"]')).toHaveAttribute('aria-pressed', 'true');
        await expect.poll(async () => page.evaluate(() => {
            return Array.from(document.querySelectorAll('#weatherMapContainer img'))
                .some((img) => img.src.includes('tile.openstreetmap.org'));
        })).toBe(true);
    });

    test('zoom in increments once and Reset Location restores the current location', async ({ page }) => {
        await openInitializedMap(page);

        const before = await page.evaluate(() => ({
            zoom: weatherMap.getZoom(),
            lat: weatherMap.getCenter().lat,
            lng: weatherMap.getCenter().lng
        }));

        await page.locator('.leaflet-control-zoom-in').click();
        await expect.poll(async () => page.evaluate(() => weatherMap.getZoom())).toBe(before.zoom + 1);
        // Let Leaflet's zoom animation finish before panning away; calling
        // setView mid-animation can be ignored by Leaflet.
        await page.waitForTimeout(700);

        await page.evaluate(() => { weatherMap.setView([40, -74], 5, { animate: false }); });
        await expect.poll(async () => page.evaluate(() => Math.round(weatherMap.getZoom()))).toBe(5);

        await page.locator('#resetMapBtn').click();
        await expect.poll(async () => page.evaluate(() => ({
            lat: weatherMap.getCenter().lat,
            lng: weatherMap.getCenter().lng,
            zoom: weatherMap.getZoom()
        }))).toMatchObject({ zoom: 12 });

        const after = await page.evaluate(() => ({
            lat: weatherMap.getCenter().lat,
            lng: weatherMap.getCenter().lng
        }));
        expect(Math.abs(after.lat - before.lat)).toBeLessThan(0.001);
        expect(Math.abs(after.lng - before.lng)).toBeLessThan(0.001);
    });

    test('dark app theme switches Street tiles to the dark provider', async ({ page }) => {
        await openInitializedMap(page);

        await page.locator('#themeToggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await expect.poll(async () => page.evaluate(() => {
            return Array.from(document.querySelectorAll('#weatherMapContainer img'))
                .some((img) => img.src.includes('basemaps.cartocdn.com/dark_all'));
        })).toBe(true);
    });
});
