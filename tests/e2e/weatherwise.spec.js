const { test, expect } = require('@playwright/test');

const currentWeather = { name: 'London', sys: { country: 'GB', sunrise: 0, sunset: 3600 }, main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 }, wind: { speed: 2 }, visibility: 10000, clouds: { all: 0 }, weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }] };
const forecastStart = Math.floor(Date.now() / 1000) + 10800;
const forecast = { list: Array.from({ length: 40 }, (_, index) => ({ dt: forecastStart + index * 10800, main: { temp: 15 + index }, pop: 0.1, weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }] })) };

async function mockWeather(page) {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: currentWeather });
        if (type === 'forecast') return route.fulfill({ json: forecast });
        if (type === 'geocode') return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
    await page.route('**/api/chat', async route => {
        const request = route.request();
        const payload = request.postDataJSON();
        if (payload.message !== 'Will it rain today?' || !payload.weatherContext.includes('Location: London')) {
            await route.fulfill({ status: 400, json: { error: 'invalid-request' } });
            return;
        }
        await route.fulfill({ json: { answer: 'The weather is clear and mild.' } });
    });
}

test.beforeEach(async ({ page }) => {
    await mockWeather(page);
    await page.goto('/index.html');
    await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    await expect(page.locator('#cityName')).toContainText('London');
});

test('searches for a city and refreshes the weather view', async ({ page }) => {
    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#cityName')).toContainText('New York');
});

test('sends a chatbot query and renders the assistant response', async ({ page }) => {
    await page.locator('#chatbotToggle').click();
    await page.locator('#chatInput').fill('Will it rain today?');
    await page.locator('#sendChatBtn').click();
    await expect(page.locator('#chatMessages')).toContainText('The weather is clear and mild.');
});

test('switches the interface language', async ({ page }) => {
    await page.locator('#languageSelect').selectOption('es');
    await expect(page.locator('[data-translate="hourlyForecast"]')).toHaveText('Pronóstico de 24 horas');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('displays a transparent forecast confidence label', async ({ page }) => {
    const confidence = page.locator('#forecastConfidence');
    await expect(confidence).toHaveAttribute('data-confidence-level', 'high');
    await expect(confidence).toContainText('High confidence');
    await expect(confidence).toContainText('not a probability that the forecast will be correct');
    await expect(confidence.locator('details summary')).toHaveText('How confidence is assessed');
});

test('refreshes confidence when forecast data changes', async ({ page }) => {
    const confidence = page.locator('#forecastConfidence');
    await expect(confidence).toHaveAttribute('data-confidence-level', 'high');
    await page.evaluate(() => {
        forecastData = { list: [] };
        updateAIPrediction();
    });

    await expect(confidence).toHaveAttribute('data-confidence-level', 'unavailable');
    await expect(confidence).toContainText('Confidence unavailable because forecast data is incomplete.');
});

test('shows a localized city-not-found message', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        if (url.searchParams.get('type') === 'geocode') {
            return route.fulfill({ status: 404, json: { error: 'CITY_NOT_FOUND', message: 'private upstream detail' } });
        }
        return route.fallback();
    });

    await page.locator('#citySearch').fill('Atlantis');
    await page.locator('#searchBtn').click();
    const errorToast = page.locator('#toastContainer .toast.error').last();
    await expect(errorToast).toContainText('City not found.');
    await expect(errorToast).not.toContainText('private upstream detail');
    await expect(page.locator('#cityName')).toContainText('London');
    await expect(page.locator('#searchBtn')).toBeEnabled();
    await expect(page.locator('#loadingOverlay')).not.toHaveClass(/active/);
});

test('keeps valid weather visible when the API key is rejected', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        if (['current', 'forecast'].includes(url.searchParams.get('type'))) {
            return route.fulfill({ status: 502, json: { error: 'INVALID_API_KEY', message: 'secret key detail' } });
        }
        return route.fallback();
    });

    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    const errorToast = page.locator('#toastContainer .toast.error').last();
    await expect(errorToast).toContainText('API key may be invalid or expired.');
    await expect(errorToast).not.toContainText('secret key detail');
    await expect(page.locator('#dataStatusBanner')).toContainText('Showing saved weather data');
    await expect(page.locator('#cityName')).toContainText('London');
    await expect(page.locator('#currentTemp')).toHaveText('15°C');
});

test('shows a safe network error and keeps the previous weather', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        if (['current', 'forecast'].includes(url.searchParams.get('type'))) return route.abort('failed');
        return route.fallback();
    });

    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#toastContainer .toast.error').last()).toContainText('Unable to reach the weather service');
    await expect(page.locator('#dataStatusBanner')).toContainText('Showing saved weather data');
    await expect(page.locator('#cityName')).toContainText('London');
    await expect(page.locator('#currentTemp')).toHaveText('15°C');
    await expect(page.locator('#searchBtn')).toBeEnabled();
});

test('shows a safe server error and keeps the previous weather', async ({ page }) => {
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        if (['current', 'forecast'].includes(url.searchParams.get('type'))) {
            return route.fulfill({ status: 503, json: { error: 'SERVICE_UNAVAILABLE', message: 'private server detail' } });
        }
        return route.fallback();
    });

    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    const errorToast = page.locator('#toastContainer .toast.error').last();
    await expect(errorToast).toContainText('temporarily unavailable');
    await expect(errorToast).not.toContainText('private server detail');
    await expect(page.locator('#dataStatusBanner')).toContainText('Showing saved weather data');
    await expect(page.locator('#cityName')).toContainText('London');
    await expect(page.locator('#currentTemp')).toHaveText('15°C');
});

test('times out a stalled request and re-enables search', async ({ page }) => {
    await page.evaluate(() => {
        window.WEATHERWISE_CONFIG = { ...window.WEATHERWISE_CONFIG, requestTimeoutMs: 1200 };
    });
    await page.route('**/api/weather**', async route => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'geocode') {
            return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        }
        if (!['current', 'forecast'].includes(type)) return route.fallback();
        await new Promise(resolve => setTimeout(resolve, 1500));
        try {
            await route.fulfill({ json: currentWeather });
        } catch (error) {
            // The browser has already aborted the timed-out request.
        }
    });

    await page.locator('#citySearch').fill('New York');
    await page.locator('#searchBtn').click();
    await expect(page.locator('#toastContainer .toast.error').last()).toContainText('request took too long');
    await expect(page.locator('#dataStatusBanner')).toContainText('Showing saved weather data');
    await expect(page.locator('#cityName')).toContainText('London');
    await expect(page.locator('#searchBtn')).toBeEnabled();
    await expect(page.locator('#loadingOverlay')).not.toHaveClass(/active/);
});