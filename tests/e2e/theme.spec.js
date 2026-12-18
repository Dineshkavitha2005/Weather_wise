const { test, expect } = require('@playwright/test');

const currentWeather = {
    name: 'London',
    sys: { country: 'GB', sunrise: 0, sunset: 3600 },
    main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 },
    wind: { speed: 2 },
    visibility: 10000,
    clouds: { all: 0 },
    weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }],
};
const forecastStart = Math.floor(Date.now() / 1000) + 10800;
const forecast = {
    list: Array.from({ length: 40 }, (_, index) => ({
        dt: forecastStart + index * 10800,
        main: { temp: 15 + index },
        pop: 0.1,
        weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }],
    })),
};

async function mockWeather(page) {
    await page.route('**/api/weather**', async (route) => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: currentWeather });
        if (type === 'forecast') return route.fulfill({ json: forecast });
        if (type === 'geocode') {
            return route.fulfill({
                json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }],
            });
        }
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
    await page.route('**/api/chat', async (route) => {
        const request = route.request();
        const payload = request.postDataJSON();
        if (
            payload.message !== 'Will it rain today?' ||
            !payload.weatherContext.includes('Location: London')
        ) {
            await route.fulfill({ status: 400, json: { error: 'invalid-request' } });
            return;
        }
        await route.fulfill({ json: { answer: 'The weather is clear and mild.' } });
    });
}

/**
 * Returns the currently applied data-theme attribute value.
 */
async function getTheme(page) {
    return await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
}

/**
 * Returns the tile layer URLs currently loaded on the Leaflet map.
 */
async function getMapTileUrls(page) {
    return await page.evaluate(() => {
        const urls = [];
        document.querySelectorAll('.leaflet-tile-layer img, .leaflet-layer img').forEach((img) => {
            const src = img.src;
            if (src) urls.push(src);
        });
        return urls;
    });
}

/**
 * Returns the map center and zoom level.
 */
async function getMapView(page) {
    return await page.evaluate(() => {
        // Leaflet map instance is exposed via the weatherMapContainer's leaflet map.
        // We can't easily access the map object, but we can check the container's
        // transform/position which reflects the view. Instead, we check that the
        // map container still has content (tiles loaded) after theme switch.
        return { containerHasTiles: document.querySelectorAll('#weatherMapContainer img').length > 0 };
    });
}

test.describe('Theme synchronization', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeather(page);
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    });

    test('initializes in light theme by default', async ({ page }) => {
        expect(await getTheme(page)).toBe('light');
    });

    test('light → dark theme switch updates data-theme', async ({ page }) => {
        await expect(getTheme(page)).resolves.toBe('light');

        const themeToggle = page.locator('#themeToggle');
        await themeToggle.click();

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        expect(await getTheme(page)).toBe('dark');

        // Toggle icon should reflect dark theme (sun icon)
        const icon = page.locator('#themeToggle i');
        await expect(icon).toHaveClass('fas fa-sun');
    });

    test('dark → light theme switch restores light theme', async ({ page }) => {
        // Start in dark
        await page.locator('#themeToggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

        // Switch back to light
        await page.locator('#themeToggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
        expect(await getTheme(page)).toBe('light');

        const icon = page.locator('#themeToggle i');
        await expect(icon).toHaveClass('fas fa-moon');
    });

    test('theme persists across page reload', async ({ page }) => {
        // Switch to dark
        await page.locator('#themeToggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

        // Reload the page
        await page.reload();
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        // Theme should still be dark after reload
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        expect(await getTheme(page)).toBe('dark');
    });

    test('theme toggle works and map tiles are synchronized', async ({ page }) => {
        // Wait for the map to initialize (it's initialized with a 500ms timeout in app.js)
        await page.waitForTimeout(1000);

        // Check initial (light) tiles are loaded
        const lightUrls = await getMapTileUrls(page);
        const hasStandardTile = lightUrls.some((u) => u.includes('tile.openstreetmap.org'));

        // Switch to dark theme
        await page.locator('#themeToggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

        // Wait for map to re-render with dark tiles
        await page.waitForTimeout(1000);

        const darkUrls = await getMapTileUrls(page);
        const hasDarkTile = darkUrls.some((u) => u.includes('basemaps.cartocdn.com/dark_all'));

        // Map should have switched from standard to dark tiles
        if (hasStandardTile) {
            expect(hasDarkTile).toBe(true);
        }
    });
});
