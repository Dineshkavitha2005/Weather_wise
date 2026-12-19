const { test, expect } = require('@playwright/test');

const firebaseMock = `
(function () {
    const users = { 'test@example.com': { uid: 'test-user', email: 'test@example.com', displayName: 'Test User' } };
    let currentUser = null;
    const callbacks = [];
    const persistenceKey = 'firebase:authUser';
    const readStoredUser = () => {
        const raw = (auth.persistence === 'session' ? sessionStorage : localStorage).getItem(persistenceKey);
        return raw ? JSON.parse(raw) : null;
    };
    const notify = () => callbacks.forEach(callback => callback(currentUser));
    const auth = {
        setPersistence: async persistence => { auth.persistence = persistence; },
        onAuthStateChanged: (callback, onError) => { callbacks.push(callback); setTimeout(() => callback(currentUser || readStoredUser()), 0); return () => callbacks.splice(callbacks.indexOf(callback), 1); },
        signInWithEmailAndPassword: async (email, password) => {
            if (email !== 'test@example.com' || password !== 'CorrectPassword1') throw { code: 'auth/wrong-password' };
            currentUser = users[email];
            (auth.persistence === 'session' ? sessionStorage : localStorage).setItem(persistenceKey, JSON.stringify(currentUser));
            notify();
            return { user: currentUser };
        },
        createUserWithEmailAndPassword: async (email, password) => {
            if (users[email]) throw { code: 'auth/email-already-in-use' };
            if (password.length < 8) throw { code: 'auth/weak-password' };
            currentUser = { uid: 'new-user', email, displayName: null };
            users[email] = currentUser;
            localStorage.setItem(persistenceKey, JSON.stringify(currentUser));
            notify();
            return { user: { ...currentUser, updateProfile: async profile => { currentUser.displayName = profile.displayName; } } };
        },
        sendPasswordResetEmail: async email => { if (email === 'invalid@example.com') throw { code: 'auth/invalid-email' }; },
        signOut: async () => { currentUser = null; localStorage.removeItem(persistenceKey); sessionStorage.removeItem(persistenceKey); notify(); }
    };
    window.firebase = { apps: [], initializeApp: () => window.firebase.apps.push({}), auth: () => auth };
    window.firebase.auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session' } };
}());`;

async function mockFirebase(page) {
    await page.route('**/config.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.WEATHERWISE_CONFIG = { openWeatherApiKey: 'test', openAiApiKey: 'test', firebase: { apiKey: 'test', authDomain: 'test.firebaseapp.com', projectId: 'test', appId: 'test' } };` }));
    await page.route('**/firebase-app-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: firebaseMock }));
    await page.route('**/firebase-auth-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
}

async function clickCheckbox(page, selector) {
    // Checkboxes are visually hidden (display: none) so set checked directly
    await page.locator(selector).evaluate(el => {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
    });
}

test.describe('Firebase authentication', () => {
    test('signs up a new user', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('[data-tab="signup"]').click();
        await page.locator('#firstName').fill('New');
        await page.locator('#lastName').fill('User');
        await page.locator('#signupEmail').fill('new@example.com');
        await page.locator('#signupPassword').fill('StrongPass1');
        await page.locator('#confirmPassword').fill('StrongPass1');
        await clickCheckbox(page, '#agreeTerms');
        await page.locator('#signupForm button[type="submit"]').click();
        await expect(page).toHaveURL(/index\.html/);
        // Verify default city was saved
        await expect(page.locator('#cityName')).toContainText('London');
    });

    test('signs up a new user with default city persisted', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('[data-tab="signup"]').click();
        await page.locator('#firstName').fill('City');
        await page.locator('#lastName').fill('Test');
        await page.locator('#signupEmail').fill('city@example.com');
        await page.locator('#signupPassword').fill('StrongPass1');
        await page.locator('#confirmPassword').fill('StrongPass1');
        await clickCheckbox(page, '#agreeTerms');
        await page.locator('#defaultCity').fill('Paris');
        await page.locator('#signupForm button[type="submit"]').click();
        await expect(page).toHaveURL(/index\.html/);
        await expect(page.locator('#cityName')).toContainText('Paris');
    });

    test('rejects signup with email already in use', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('[data-tab="signup"]').click();
        await page.locator('#firstName').fill('Duplicate');
        await page.locator('#lastName').fill('User');
        await page.locator('#signupEmail').fill('test@example.com');
        await page.locator('#signupPassword').fill('StrongPass1');
        await page.locator('#confirmPassword').fill('StrongPass1');
        await clickCheckbox(page, '#agreeTerms');
        await page.locator('#signupForm button[type="submit"]').click();
        await expect(page.locator('.toast.error')).toContainText('An account with this email already exists.');
        await expect(page).toHaveURL(/auth\.html/);
    });

    test('rejects signup with weak password', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('[data-tab="signup"]').click();
        await page.locator('#firstName').fill('Weak');
        await page.locator('#lastName').fill('User');
        await page.locator('#signupEmail').fill('weak@example.com');
        // 'shortpass' passes HTML5 minlength="8" but fails isStrongPassword (no uppercase, no digit)
        await page.locator('#signupPassword').fill('shortpass');
        await page.locator('#confirmPassword').fill('shortpass');
        await clickCheckbox(page, '#agreeTerms');
        await page.locator('#signupForm button[type="submit"]').click();
        await expect(page.locator('.toast.error')).toContainText('Choose a stronger password');
        await expect(page).toHaveURL(/auth\.html/);
    });

    test('logs in with correct credentials', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('#loginEmail').fill('test@example.com');
        await page.locator('#loginPassword').fill('CorrectPassword1');
        await page.locator('#loginForm button[type="submit"]').click();
        await expect(page).toHaveURL(/index\.html/);
    });

    test('rejects login with wrong password', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('#loginEmail').fill('test@example.com');
        await page.locator('#loginPassword').fill('WrongPassword1');
        await page.locator('#loginForm button[type="submit"]').click();
        await expect(page.locator('.toast.error')).toContainText('Incorrect password.');
        await expect(page).toHaveURL(/auth\.html/);
    });

    test('rejects login with non-existent user', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('#loginEmail').fill('nonexistent@example.com');
        await page.locator('#loginPassword').fill('CorrectPassword1');
        await page.locator('#loginForm button[type="submit"]').click();
        await expect(page.locator('.toast.error')).toContainText('Incorrect password.');
        await expect(page).toHaveURL(/auth\.html/);
    });

    test('sends a password reset request', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('.forgot-link').click();
        await page.locator('#forgotEmail').fill('test@example.com');
        await page.locator('#forgotForm button[type="submit"]').click();
        await expect(page.locator('#successTitle')).toHaveText('Check Your Email');
    });

    test('rejects password reset with invalid email', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('.forgot-link').click();
        await page.locator('#forgotEmail').fill('invalid@example.com');
        await page.locator('#forgotForm button[type="submit"]').click();
        // Firebase throws auth/invalid-email, mapped to "Enter a valid email address."
        await expect(page.locator('.toast.error')).toContainText('Enter a valid email address.');
        await expect(page).toHaveURL(/auth\.html/);
    });

    test('restores Firebase session on page reload with remember me', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('#loginEmail').fill('test@example.com');
        await page.locator('#loginPassword').fill('CorrectPassword1');
        await clickCheckbox(page, '#rememberMe');
        await page.locator('#loginForm button[type="submit"]').click();
        await expect(page).toHaveURL(/index\.html/);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('#userProfileSection').hover();
        await expect(page.locator('#userDisplayName')).toHaveText('Test User');
    });

    test('does not restore session on page reload without remember me', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        await page.locator('#loginEmail').fill('test@example.com');
        await page.locator('#loginPassword').fill('CorrectPassword1');
        // Don't click rememberMe - session persistence means not restored after reload
        await page.locator('#loginForm button[type="submit"]').click();
        await expect(page).toHaveURL(/index\.html/);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('#userProfileSection').hover();
        await expect(page.locator('#userDisplayName')).toHaveText('Guest');
    });

    test('social login buttons are not present in the DOM', async ({ page }) => {
        await mockFirebase(page);
        await page.goto('/auth.html');
        // Google button should not exist
        await expect(page.locator('.google-btn')).toHaveCount(0);
        await expect(page.locator('.facebook-btn')).toHaveCount(0);
        await expect(page.locator('.twitter-btn')).toHaveCount(0);
        await expect(page.locator('.apple-btn')).toHaveCount(0);
        // Disabled message should be present
        await expect(page.locator('.social-login-disabled').first()).toBeVisible();
    });

    test('shows disabled state when Firebase is not configured', async ({ page }) => {
        // No Firebase config - auth should show unavailable message
        await page.route('**/config.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.WEATHERWISE_CONFIG = { openWeatherApiKey: 'test', openAiApiKey: 'test' };` }));
        await page.route('**/firebase-app-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
        await page.route('**/firebase-auth-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
        await page.goto('/auth.html');
        await page.waitForTimeout(500);
        await expect(page.locator('.toast.warning, .toast.error, .toast.info')).toContainText('Authentication is temporarily unavailable');
    });
});
