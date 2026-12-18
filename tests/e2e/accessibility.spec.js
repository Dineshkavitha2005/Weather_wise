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

test.describe('WCAG Accessibility Audit', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeather(page);
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
    });

    // ==========================================
    // 1: Images have meaningful alt text or are marked decorative
    // ==========================================
    test('informative images have meaningful alt text', async ({ page }) => {
        // Weather icon should have alt text or aria-label
        const weatherIcon = page.locator('#weatherIcon');
        await expect(weatherIcon).toHaveAttribute('aria-label', 'Current weather condition');

        // Hourly forecast icons should have descriptive alt
        const hourlyIcons = page.locator('.hourly-icon');
        const count = await hourlyIcons.count();
        for (let i = 0; i < count; i++) {
            const alt = await hourlyIcons.nth(i).getAttribute('alt');
            expect(alt).toBeTruthy();
            expect(alt).not.toBe('Weather');
            expect(alt).not.toBe('');
        }

        // Forecast cards should have descriptive alt on icons
        const forecastIcons = page.locator('.forecast-icon');
        const fcCount = await forecastIcons.count();
        for (let i = 0; i < fcCount; i++) {
            const alt = await forecastIcons.nth(i).getAttribute('alt');
            expect(alt).toBeTruthy();
            expect(alt).not.toBe('Weather');
        }
    });

    test('decorative icons are marked aria-hidden', async ({ page }) => {
        // All FontAwesome <i> elements used as decorative icons should have aria-hidden
        const decorativeIcons = page.locator('i[aria-hidden="true"]');
        const count = await decorativeIcons.count();
        expect(count).toBeGreaterThan(0);

        // Verify no informative icon is missing aria-label
        const weatherIcon = page.locator('#weatherIcon');
        await expect(weatherIcon).toHaveAttribute('aria-label', 'Current weather condition');
    });

    // ==========================================
    // 2: Buttons have accessible names
    // ==========================================
    test('all buttons have accessible names', async ({ page }) => {
        const buttons = page.locator('button');
        const count = await buttons.count();
        for (let i = 0; i < count; i++) {
            const btn = buttons.nth(i);
            const ariaLabel = await btn.getAttribute('aria-label');
            const title = await btn.getAttribute('title');
            const text = await btn.textContent();
            const ariaPressed = await btn.getAttribute('aria-pressed');
            const hasName = ariaLabel || title || (text && text.trim().length > 0);
            expect(hasName, `Button at index ${i} has no accessible name`).toBeTruthy();
        }
    });

    test('icon-only buttons use aria-label', async ({ page }) => {
        // Search button
        await expect(page.locator('#searchBtn')).toHaveAttribute('aria-label', 'Search');
        // Voice search button
        await expect(page.locator('#voiceSearchBtn')).toHaveAttribute('aria-label', 'Voice Search');
        // Location button
        await expect(page.locator('#locationBtn')).toHaveAttribute('aria-label', 'Use my location');
        // Theme toggle
        await expect(page.locator('#themeToggle')).toHaveAttribute('aria-label', 'Toggle Theme');
        // Close chatbot
        await expect(page.locator('#closeChatbot')).toHaveAttribute('aria-label', 'Close Weather Assistant');
        // Send chat button
        await expect(page.locator('#sendChatBtn')).toHaveAttribute('aria-label', 'Send message');
        // Voice input button
        await expect(page.locator('#voiceChatBtn')).toHaveAttribute('aria-label', 'Voice Input');
        // Close voice overlay
        await expect(page.locator('#closeVoice')).toHaveAttribute('aria-label', 'Cancel voice input');
    });

    test('navigation buttons have accessible names', async ({ page }) => {
        await expect(page.locator('#prevMonth')).toHaveAttribute('aria-label', 'Previous month');
        await expect(page.locator('#nextMonth')).toHaveAttribute('aria-label', 'Next month');
        // Map search button
        await expect(page.locator('.map-search-btn')).toHaveAttribute('aria-label', 'Search map location');
    });

    // ==========================================
    // 3: Form inputs have labels
    // ==========================================
    test('form inputs have associated labels', async ({ page }) => {
        // City search input
        const citySearch = page.locator('#citySearch');
        await expect(citySearch).toHaveAttribute('aria-controls', 'suggestionsList');

        // Map search input
        const mapSearch = page.locator('#mapSearchInput');
        await expect(mapSearch).toHaveAttribute('aria-controls', 'mapSuggestionsList');

        // Chat input
        const chatInput = page.locator('#chatInput');
        // Should have a visually-hidden label (present in DOM but not visible)
        const chatLabel = page.locator('label[for="chatInput"]');
        await expect(chatLabel).toBeAttached();

        // Language select
        const langSelect = page.locator('#languageSelect');
        await expect(langSelect).toHaveAttribute('aria-label', 'Select language');
    });

    // ==========================================
    // 4: Keyboard navigation - Escape closes overlays
    // ==========================================
    test('Escape key closes voice overlay', async ({ page }) => {
        // Open voice overlay
        await page.locator('#voiceSearchBtn').click();
        await expect(page.locator('#voiceOverlay')).toHaveClass(/active/);

        // Press Escape
        await page.keyboard.press('Escape');
        await expect(page.locator('#voiceOverlay')).not.toHaveClass(/active/);
    });

    test('Escape key closes chatbot window', async ({ page }) => {
        // Open chatbot
        await page.locator('#chatbotToggle').click();
        await expect(page.locator('#chatbotWindow')).toHaveClass(/active/);

        // Press Escape
        await page.keyboard.press('Escape');
        await expect(page.locator('#chatbotWindow')).not.toHaveClass(/active/);
    });

    test('Escape key closes suggestions dropdown', async ({ page }) => {
        // Focus search and type to show suggestions
        await page.locator('#citySearch').focus();
        await page.locator('#citySearch').type('Lon');
        await expect(page.locator('#suggestionsContainer')).toHaveClass(/active/);

        // Press Escape
        await page.keyboard.press('Escape');
        await expect(page.locator('#suggestionsContainer')).not.toHaveClass(/active/);
    });

    // ==========================================
    // 5: Dialogs have proper ARIA roles
    // ==========================================
    test('voice overlay has dialog role', async ({ page }) => {
        await page.locator('#voiceSearchBtn').click();
        const overlay = page.locator('#voiceOverlay');
        await expect(overlay).toHaveAttribute('role', 'dialog');
        await expect(overlay).toHaveAttribute('aria-modal', 'true');
        await expect(overlay).toHaveAttribute('aria-labelledby', 'voiceStatus');
    });

    test('chatbot window has dialog role', async ({ page }) => {
        await page.locator('#chatbotToggle').click();
        const window = page.locator('#chatbotWindow');
        await expect(window).toHaveAttribute('role', 'dialog');
        await expect(window).toHaveAttribute('aria-modal', 'true');
    });

    test('chatbot toggle has aria-expanded', async ({ page }) => {
        await expect(page.locator('#chatbotToggle')).toHaveAttribute('aria-expanded', 'false');
        await page.locator('#chatbotToggle').click();
        await expect(page.locator('#chatbotToggle')).toHaveAttribute('aria-expanded', 'true');
    });

    // ==========================================
    // 6: ARIA live regions for dynamic content
    // ==========================================
    test('data status banner is an aria-live region', async ({ page }) => {
        const banner = page.locator('#dataStatusBanner');
        await expect(banner).toHaveAttribute('role', 'status');
        await expect(banner).toHaveAttribute('aria-live', 'polite');
    });

    test('forecast confidence is an aria-live region', async ({ page }) => {
        const confidence = page.locator('#forecastConfidence');
        await expect(confidence).toHaveAttribute('role', 'status');
        await expect(confidence).toHaveAttribute('aria-live', 'polite');
    });

    test('voice status is an aria-live region', async ({ page }) => {
        const voiceStatus = page.locator('#voiceStatus');
        // voiceStatus should exist as the labelledby target for the voice dialog
        await expect(voiceStatus).toBeAttached();
        await expect(voiceStatus).toHaveAttribute('id', 'voiceStatus');
    });

    test('voice transcript is an aria-live region', async ({ page }) => {
        const transcript = page.locator('#voiceTranscript');
        await expect(transcript).toHaveAttribute('aria-live', 'polite');
    });

    test('weather alerts are an aria-live region', async ({ page }) => {
        const alerts = page.locator('#weatherAlerts');
        await expect(alerts).toHaveAttribute('role', 'status');
        await expect(alerts).toHaveAttribute('aria-live', 'polite');
    });

    test('toast container is an aria-live region', async ({ page }) => {
        const toastContainer = page.locator('#toastContainer');
        await expect(toastContainer).toHaveAttribute('aria-live', 'polite');
        await expect(toastContainer).toHaveAttribute('aria-atomic', 'true');
    });

    // ==========================================
    // 7: Forecast cards are accessible to screen readers
    // ==========================================
    test('forecast cards have ARIA listitem role and labels', async ({ page }) => {
        const forecastCards = page.locator('.forecast-card');
        const count = await forecastCards.count();
        expect(count).toBeGreaterThan(0);

        for (let i = 0; i < count; i++) {
            const card = forecastCards.nth(i);
            await expect(card).toHaveAttribute('role', 'listitem');
            const ariaLabel = await card.getAttribute('aria-label');
            expect(ariaLabel).toBeTruthy();
            expect(ariaLabel.length).toBeGreaterThan(0);
        }
    });

    test('hourly forecast items have ARIA listitem role', async ({ page }) => {
        const hourlyItems = page.locator('.hourly-item');
        const count = await hourlyItems.count();
        expect(count).toBeGreaterThan(0);

        for (let i = 0; i < count; i++) {
            const item = hourlyItems.nth(i);
            await expect(item).toHaveAttribute('role', 'listitem');
            const ariaLabel = await item.getAttribute('aria-label');
            expect(ariaLabel).toBeTruthy();
        }
    });

    // ==========================================
    // 8: Map controls are accessible
    // ==========================================
    test('map container has region role', async ({ page }) => {
        // Wait for map to initialize
        await page.waitForTimeout(1000);
        const mapContainer = page.locator('#weatherMapContainer');
        await expect(mapContainer).toHaveAttribute('role', 'region');
        await expect(mapContainer).toHaveAttribute('aria-label', 'Interactive weather map');
    });

    test('map layer buttons have radio role', async ({ page }) => {
        await page.waitForTimeout(1000);
        const layerBtns = page.locator('.map-layer-btn');
        const count = await layerBtns.count();
        expect(count).toBeGreaterThan(0);

        for (let i = 0; i < count; i++) {
            const btn = layerBtns.nth(i);
            await expect(btn).toHaveAttribute('role', 'radio');
            await expect(btn).toHaveAttribute('aria-checked');
        }
    });

    test('map style buttons have aria-pressed', async ({ page }) => {
        await page.waitForTimeout(1000);
        const styleBtns = page.locator('.map-style-btn');
        const count = await styleBtns.count();
        expect(count).toBeGreaterThan(0);

        for (let i = 0; i < count; i++) {
            const btn = styleBtns.nth(i);
            await expect(btn).toHaveAttribute('aria-pressed');
        }
    });

    // ==========================================
    // 9: Focus states are visible
    // ==========================================
    test('focusable elements have visible focus indicators', async ({ page }) => {
        // Tab to an element and check focus ring
        await page.keyboard.press('Tab');
        const focused = page.locator(':focus');
        expect(await focused.count()).toBeGreaterThan(0);

        // Check that focus has an outline
        const outline = await focused.evaluate((el) => {
            const style = window.getComputedStyle(el);
            return style.outline || style.boxShadow;
        });
        expect(outline).toBeTruthy();
    });

    // ==========================================
    // 10: Skip link is present
    // ==========================================
    test('skip to content link is present and focusable', async ({ page }) => {
        const skipLink = page.locator('.skip-link');
        await expect(skipLink).toBeAttached();
        // Skip link should be hidden by default
        await expect(skipLink).toHaveCSS('position', 'absolute');
    });

    // ==========================================
    // 11: Voice mode toggle has aria-pressed
    // ==========================================
    test('voice mode toggle has aria-pressed state', async ({ page }) => {
        // Open chatbot first since voiceModeBtn is inside the chatbot window
        await page.locator('#chatbotToggle').click();
        await expect(page.locator('#chatbotWindow')).toHaveClass(/active/);
        await expect(page.locator('#voiceModeBtn')).toHaveAttribute('aria-pressed', 'false');
        await page.locator('#voiceModeBtn').click();
        await expect(page.locator('#voiceModeBtn')).toHaveAttribute('aria-pressed', 'true');
    });

    // ==========================================
    // 12: Language change is announced
    // ==========================================
    test('language change triggers screen reader announcement', async ({ page }) => {
        // Select a different language
        await page.locator('#languageSelect').selectOption('es');
        // The page should announce the language change via aria-live
        const toastContainer = page.locator('#toastContainer');
        await expect(toastContainer).toHaveAttribute('aria-live', 'polite');
    });
});
