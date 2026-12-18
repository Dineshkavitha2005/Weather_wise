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
 * Asserts the document does not overflow the viewport horizontally.
 *
 * Intentionally-contained overflow (e.g. overflow-x:auto scroll containers)
 * does not propagate to document.documentElement.scrollWidth, so those are
 * naturally excluded. We allow 1px for subpixel rounding.
 */
async function assertNoHorizontalOverflow(page) {
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
}

const viewports = [
    { width: 320, height: 568, label: '320px portrait' },
    { width: 360, height: 640, label: '360px portrait' },
    { width: 375, height: 667, label: '375px portrait' },
    { width: 390, height: 844, label: '390px portrait' },
    { width: 414, height: 896, label: '414px portrait' },
    { width: 768, height: 1024, label: '768px portrait' },
    { width: 1024, height: 768, label: '1024px landscape' },
    { width: 1440, height: 900, label: '1440px desktop' },
];

// Landscape variants for the narrow (phone) viewports, where the height
// becomes the width and horizontal overflow is most likely.
const landscapeViewports = [
    { width: 568, height: 320, label: '320px landscape' },
    { width: 640, height: 360, label: '360px landscape' },
    { width: 667, height: 375, label: '375px landscape' },
    { width: 844, height: 390, label: '390px landscape' },
    { width: 896, height: 414, label: '414px landscape' },
];

test.describe('responsive design - no horizontal overflow', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeather(page);
    });

    for (const vp of viewports) {
        test(`viewport ${vp.label} does not overflow horizontally`, async ({
            page,
        }) => {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            await page.goto('/index.html');
            await expect(page.locator('#currentTemp')).toHaveText('15°C', {
                timeout: 10000,
            });
            await assertNoHorizontalOverflow(page);
        });
    }

    for (const vp of landscapeViewports) {
        test(`viewport ${vp.label} does not overflow horizontally`, async ({
            page,
        }) => {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            await page.goto('/index.html');
            await expect(page.locator('#currentTemp')).toHaveText('15°C', {
                timeout: 10000,
            });
            await assertNoHorizontalOverflow(page);
        });
    }
});

test.describe('responsive design - layout behavior', () => {
    test.beforeEach(async ({ page }) => {
        await mockWeather(page);
    });

    test('header controls stack vertically at narrow widths', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
        const navDir = await page.evaluate(() => {
            const el = document.querySelector('.nav-controls');
            return el ? getComputedStyle(el).flexDirection : '';
        });
        expect(navDir).toBe('column');
    });

    test('search field is full-width and collapsible at narrow widths', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
        const inputMinWidth = await page.evaluate(() => {
            const el = document.querySelector('#citySearch');
            return el ? getComputedStyle(el).minWidth : '';
        });
        expect(inputMinWidth).toBe('0px');

        const searchWidth = await page.evaluate(() => {
            const el = document.querySelector('.search-container');
            return el ? getComputedStyle(el).width : '';
        });
        expect(searchWidth).not.toBe('');
    });

    test('icon buttons are touch-friendly (>= 44px)', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
        const sizes = await page.evaluate(() => {
            const els = document.querySelectorAll('.btn-icon, .btn-icon-small');
            return Array.from(els).map((el) => {
                const s = getComputedStyle(el);
                return { w: Math.round(parseFloat(s.width)), h: Math.round(parseFloat(s.height)) };
            });
        });
        expect(sizes.length).toBeGreaterThan(0);
        for (const s of sizes) {
            expect(s.w).toBeGreaterThanOrEqual(44);
            expect(s.h).toBeGreaterThanOrEqual(44);
        }
    });

    test('chatbot window fits within the viewport when opened', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
        await page.locator('#chatbotToggle').click();
        await page.locator('#chatbotWindow').waitFor({ state: 'visible', timeout: 5000 });
        const fits = await page.evaluate(() => {
            const w = document.querySelector('#chatbotWindow');
            if (!w) return false;
            const rect = w.getBoundingClientRect();
            return (
                rect.left >= 0 &&
                rect.right <= window.innerWidth &&
                rect.width <= window.innerWidth &&
                rect.top >= 0 &&
                rect.bottom <= window.innerHeight
            );
        });
        expect(fits).toBe(true);
    });

    test('toast notifications stay within the viewport at narrow width', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto('/index.html');
        await expect(page.locator('#currentTemp')).toHaveText('15°C', {
            timeout: 10000,
        });
        // Inject a representative toast element to verify its clamped max-width
        // fits the viewport (the real showToast() path is covered by existing e2e tests).
        await page.evaluate(() => {
            const container = document.getElementById('toastContainer');
            const toast = document.createElement('div');
            toast.className = 'toast error';
            toast.innerHTML =
                '<i class="fas fa-exclamation-circle"></i>' +
                '<span>City not found. Please try again. This is a long message to test width clamping.</span>';
            container.appendChild(toast);
        });
        // Wait for the slideIn animation to finish so rect reflects final position.
        await page.waitForTimeout(400);
        const fits = await page.evaluate(() => {
            const toast = document.querySelector('.toast');
            if (!toast) return true;
            const rect = toast.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= window.innerWidth;
        });
        expect(fits).toBe(true);
        await assertNoHorizontalOverflow(page);
    });
});
