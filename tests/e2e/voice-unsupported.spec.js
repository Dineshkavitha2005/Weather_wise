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
 * Mocks a browser without SpeechRecognition and speechSynthesis support.
 * This simulates browsers (e.g., older Firefox, older Safari) that do not
 * provide the Web Speech API.
 */
async function mockUnsupportedVoice(page) {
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

    // Remove SpeechRecognition and webkitSpeechRecognition from the page
    await page.addInitScript(() => {
        delete window.SpeechRecognition;
        delete window.webkitSpeechRecognition;
        delete window.speechSynthesis;
    });
}

test.describe('Voice input - unsupported browser fallback', () => {
    test.beforeEach(async ({ page }) => {
        await mockUnsupportedVoice(page);
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', { timeout: 10000 });
        await expect(page.locator('#cityName')).toContainText('London');
    });

    test('voice search button is disabled when SpeechRecognition is absent', async ({ page }) => {
        const voiceSearchBtn = page.locator('#voiceSearchBtn');
        await expect(voiceSearchBtn).toBeVisible();
        await expect(voiceSearchBtn).toBeDisabled();
    });

    test('voice chat button is disabled when SpeechRecognition is absent', async ({ page }) => {
        const voiceChatBtn = page.locator('#voiceChatBtn');
        await expect(voiceChatBtn).toBeVisible();
        await expect(voiceChatBtn).toBeDisabled();
    });

    test('voice mode toggle is disabled when SpeechRecognition is absent', async ({ page }) => {
        const voiceModeBtn = page.locator('#voiceModeBtn');
        await expect(voiceModeBtn).toBeVisible();
        await expect(voiceModeBtn).toBeDisabled();
    });

    test('voice overlay does not open when clicking voice search', async ({ page }) => {
        await page.locator('#voiceSearchBtn').click();
        await expect(page.locator('#voiceOverlay')).not.toHaveClass(/active/);
    });

    test('voice overlay does not open when clicking voice chat button', async ({ page }) => {
        await page.locator('#voiceChatBtn').click();
        await expect(page.locator('#voiceOverlay')).not.toHaveClass(/active/);
    });

    test('voice mode toast shows unsupported message when clicking voice mode button', async ({ page }) => {
        await page.locator('#voiceModeBtn').click();
        // The toast may take a moment to appear
        const toast = page.locator('#toastContainer .toast');
        await expect(toast).toBeVisible({ timeout: 5000 });
        await expect(toast).toContainText(/not supported|not available|unavailable/i);
    });

    test('keyboard shortcuts do not activate voice overlay', async ({ page }) => {
        // The overlay should not open via any keyboard interaction
        await page.keyboard.press('v');
        await page.keyboard.press('m');
        await expect(page.locator('#voiceOverlay')).not.toHaveClass(/active/);
    });

    test('non-voice functionality still works when voice is unsupported', async ({ page }) => {
        // Search still works
        await page.locator('#citySearch').fill('New York');
        await page.locator('#searchBtn').click();
        await expect(page.locator('#cityName')).toContainText('New York');

        // Chatbot still works (without voice input)
        await page.locator('#chatbotToggle').click();
        await page.locator('#chatInput').fill('Will it rain today?');
        await page.locator('#sendChatBtn').click();
        await expect(page.locator('#chatMessages')).toContainText('The weather is clear and mild.');
    });
});
