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

async function mockWeather(page) {
    await page.route('**/api/weather**', async (route) => {
        const url = new URL(route.request().url());
        const type = url.searchParams.get('type');
        if (type === 'current') return route.fulfill({ json: currentWeather });
        if (type === 'forecast') return route.fulfill({ json: forecast });
        if (type === 'geocode') return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
        return route.fulfill({ status: 404, json: { error: 'not-found' } });
    });
}

async function mockChatFailure(page) {
    await page.route('**/api/chat', async (route) => {
        // Simulate chat API failure
        await route.fulfill({ status: 500, json: { error: 'internal server error', message: 'private backend detail' } });
    });
}

async function mockChatNetworkFailure(page) {
    await page.route('**/api/chat', async (route) => {
        // Simulate network failure
        await route.abort('failed');
    });
}

test.describe('Chatbot API failure handling', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeather(page);
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
    });

    test('shows safe error message when chat API returns 500', async ({ page }) => {
        await mockChatFailure(page);
        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        const chatMessages = page.locator('#chatMessages');
        await expect(chatMessages).toContainText(/unavailable|error|try again/i, { timeout: 10000 });
        await expect(chatMessages).not.toContainText('private backend detail');
        await expect(chatMessages).not.toContainText('internal server error');
    });

    test('shows safe error message when chat API times out', async ({ page }) => {
        await page.route('**/api/chat', async (route) => {
            // Simulate a stalled request that times out
            await new Promise((resolve) => setTimeout(resolve, 5000));
            await route.fulfill({ status: 504, json: { error: 'gateway timeout' } });
        });

        await page.goto('/index.html');
        await page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });

        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        const chatMessages = page.locator('#chatMessages');
        await expect(chatMessages).toContainText(/unavailable|error|try again|timeout/i, { timeout: 10000 });
    });

    test('chat input remains usable after API failure', async ({ page }) => {
        await mockChatFailure(page);
        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        await page.locator('#chatMessages').toContainText(/unavailable|error|try again/i, { timeout: 10000 });

        // Input should still be usable for a new message
        await page.locator('#chatInput').fill('Is it sunny?');
        await page.locator('#sendChatBtn').click();
        await expect(page.locator('#chatMessages')).toContainText('Is it sunny?', { timeout: 10000 });
    });

    test('send button is disabled while chat request is in flight', async ({ page }) => {
        await page.route('**/api/chat', async (route) => {
            // Delay the response to keep request in flight
            await new Promise((resolve) => setTimeout(resolve, 2000));
            await route.fulfill({ json: { answer: 'Delayed response' } });
        });

        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        // Button should be disabled while request is in flight
        await expect(page.locator('#sendChatBtn')).toBeDisabled();

        await expect(page.locator('#chatMessages')).toContainText('Delayed response', { timeout: 5000 });
        await expect(page.locator('#sendChatBtn')).toBeEnabled();
    });

    test('quick questions are disabled while chat request is in flight', async ({ page }) => {
        await page.route('**/api/chat', async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            await route.fulfill({ json: { answer: 'Delayed response' } });
        });

        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        await expect(page.locator('.quick-q').first()).toBeDisabled();
        await expect(page.locator('#chatMessages')).toContainText('Delayed response', { timeout: 5000 });
        await expect(page.locator('.quick-q').first()).toBeEnabled();
    });

    test('multiple rapid chat submissions are deduplicated', async ({ page }) => {
        let requestCount = 0;
        await page.route('**/api/chat', async (route) => {
            requestCount += 1;
            await new Promise((resolve) => setTimeout(resolve, 500));
            await route.fulfill({ json: { answer: 'Response ' + requestCount } });
        });

        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Question 1');
        await page.locator('#sendChatBtn').click();

        // Attempt to send again while first request is in flight
        await page.locator('#chatInput').fill('Question 2');
        await page.locator('#sendChatBtn').click();

        await expect(page.locator('#chatMessages')).toContainText('Response 1', { timeout: 5000 });
        expect(requestCount).toBe(1);
    });

    test('chatbot UI recovers after failed request', async ({ page }) => {
        await mockChatFailure(page);
        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();

        await page.locator('#chatMessages').toContainText(/unavailable|error|try again/i, { timeout: 10000 });

        // Now mock a successful response
        await page.route('**/api/chat', async (route) => {
            await route.fulfill({ json: { answer: 'The weather is clear.' } });
        });

        await page.locator('#chatInput').fill('Is it sunny?');
        await page.locator('#sendChatBtn').click();
        await expect(page.locator('#chatMessages')).toContainText('The weather is clear.', { timeout: 10000 });
    });
});
