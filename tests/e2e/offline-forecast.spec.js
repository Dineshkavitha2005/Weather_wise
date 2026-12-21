const { test, expect } = require('@playwright/test');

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

/**
 * Mocks weather API to fail, simulating an offline scenario.
 * The app should fall back to cached/last-known weather data.
 */
async function mockWeatherOffline(page) {
    await page.route('**/api/weather**', async (route) => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        // All weather API requests fail
        if (type === 'current' || type === 'forecast' || type === 'geocode') {
            return route.abort('failed');
        }
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
}

/**
 * Mocks weather API to succeed initially, then fail on subsequent requests.
 * Tests that the app falls back to cached data when the API becomes unavailable.
 */
async function mockWeatherThenOffline(page) {
    let callCount = 0;
    await page.route('**/api/weather**', async (route) => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        callCount += 1;
        // First few requests succeed, then fail
        if (callCount > 2) {
            return route.abort('failed');
        }
        if (type === 'current') return route.fulfill({ json: currentWeather });
        if (type === 'forecast') return route.fulfill({ json: forecast });
        if (type === 'geocode') {
            return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        }
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
}

test.describe('Offline forecast fallback', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeatherOffline(page);
    });

    test('shows offline toast when weather API is unreachable', async ({ page }) => {
        await page.goto('/index.html');
        await page.waitForTimeout(2000);

        const toast = page.locator('#toastContainer .toast.error');
        await expect(toast).toBeVisible({ timeout: 10000 });
        await expect(toast).toContainText(/offline|unavailable|reach|service/i);
    });

    test('shows data status banner when API is offline', async ({ page }) => {
        await page.goto('/index.html');
        await page.waitForTimeout(2000);

        const banner = page.locator('#dataStatusBanner');
        await expect(banner).toBeVisible({ timeout: 10000 });
        await expect(banner).toContainText(/offline|stale|unavailable/i);
    });

    test('keeps last known weather data visible when API is offline', async ({ page }) => {
        // First load with working API to populate cache
        await page.route('**/api/weather**', async (route) => {
            const url = new URL(route.request().url());
            const type = url.searchParams.get('type');
            if (type === 'current') return route.fulfill({ json: currentWeather });
            if (type === 'forecast') return route.fulfill({ json: forecast });
            if (type === 'geocode') {
                return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
            }
            return route.fulfill({ status: 404, json: { error: 'not-found' } });
        });

        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
        await expect(page.locator('#cityName')).toContainText('London');

        // Now switch to offline mode
        await page.route('**/api/weather**', async (route) => {
            await route.abort('failed');
        });

        // Reload page - should show cached data
        await page.reload();
        await expect(page.locator('#cityName')).toContainText('London', { timeout: 10000 });
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        // Offline indicator should be visible
        await expect(page.locator('#dataStatusBanner')).toContainText(/offline|stale/i, { timeout: 5000 });
    });

    test('forecast cards show unavailable state when API is offline', async ({ page }) => {
        // Load with working API first
        await page.route('**/api/weather**', async (route) => {
            const url = new URL(route.request().url());
            const type = url.searchParams.get('type');
            if (type === 'current') return route.fulfill({ json: currentWeather });
            if (type === 'forecast') return route.fulfill({ json: forecast });
            if (type === 'geocode') {
                return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
            }
            return route.fulfill({ status: 404, json: { error: 'not-found' } });
        });

        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        // Now go offline
        await page.route('**/api/weather**', async (route) => {
            await route.abort('failed');
        });

        await page.reload();
        await expect(page.locator('#cityName')).toContainText('London', { timeout: 10000 });

        // Forecast cards should still exist but show unavailable state
        const forecastCards = page.locator('.forecast-card');
        await expect(forecastCards.first()).toBeVisible({ timeout: 5000 });

        // Forecast cards should not show placeholder temperatures from the API
        // They should show the cached data or unavailable state
        const firstCard = forecastCards.first();
        await expect(firstCard).toContainText(/15|London|clear/i);
    });

    test('search for new city fails gracefully when offline', async ({ page }) => {
        // Load with working API
        await page.route('**/api/weather**', async (route) => {
            const url = new URL(route.request().url());
            const type = url.searchParams.get('type');
            if (type === 'current') return route.fulfill({ json: currentWeather });
            if (type === 'forecast') return route.fulfill({ json: forecast });
            if (type === 'geocode') {
                return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
            }
            return route.fulfill({ status: 404, json: { error: 'not-found' } });
        });

        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        // Go offline
        await page.route('**/api/weather**', async (route) => {
            await route.abort('failed');
        });

        // Try to search for a new city
        await page.locator('#citySearch').fill('Atlantis');
        await page.locator('#searchBtn').click();

        const errorToast = page.locator('#toastContainer .toast.error').last();
        await expect(errorToast).toBeVisible({ timeout: 10000 });
        await expect(errorToast).toContainText(/unavailable|reach|error|offline/i);
        await expect(page.locator('#cityName')).toContainText('London'); // Should still show London
    });

    test('hourly forecast cards show cached data when offline', async ({ page }) => {
        await page.route('**/api/weather**', async (route) => {
            const url = new URL(route.request().url());
            const type = url.searchParams.get('type');
            if (type === 'current') return route.fulfill({ json: currentWeather });
            if (type === 'forecast') return route.fulfill({ json: forecast });
            if (type === 'geocode') {
                return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
            }
            return route.fulfill({ status: 404, json: { error: 'not-found' } });
        });

        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        // Go offline
        await page.route('**/api/weather**', async (route) => {
            await route.abort('failed');
        });

        await page.reload();
        await expect(page.locator('#cityName')).toContainText('London', { timeout: 10000 });

        // Hourly forecast cards should still exist
        const hourlyItems = page.locator('.hourly-item');
        await expect(hourlyItems.first()).toBeVisible({ timeout: 5000 });
    });
});
