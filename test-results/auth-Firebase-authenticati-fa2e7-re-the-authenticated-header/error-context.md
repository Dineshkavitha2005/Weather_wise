# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.js >> Firebase authentication >> logs out and does not restore the authenticated header
- Location: tests\e2e\auth.spec.js:74:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator:  locator('#loginBtn')
Expected: visible
Received: hidden
Timeout:  5000ms

Call log:
  - Expect "toBeVisible" locator('#loginBtn') with timeout 5000ms
  - waiting for locator('#loginBtn')
    13 × locator resolved to <a id="loginBtn" href="auth.html" class="dropdown-item">…</a>
       - unexpected value "hidden"

```

```yaml
- banner:
  - text:  WeatherWise
  - navigation:
    - textbox "Search city..."
    - button ""
    - button ""
    - button ""
    - combobox:
      - option "English" [selected]
      - option "Español"
      - option "Français"
      - option "Deutsch"
      - option "हिंदी"
      - option "தமிழ்"
      - option "中文"
      - option "العربية"
      - option "Português"
      - option "日本語"
    - button ""
    - button "T"
- main:
  - heading "Loading..." [level=1]
  - paragraph
  - img "Weather"
  - text: "--° --  Feels Like"
  - strong: "--°"
  - text:  Humidity
  - strong: "--%"
  - text:  Wind
  - strong: "-- km/h"
  - text:  Visibility
  - strong: "-- km"
  - text:  Pressure
  - strong: "-- hPa"
  - text:  UV Index
  - strong: "--"
  - heading " Sun & Moon" [level=3]
  - text: Sunrise
  - strong: "--:--"
  - text: Sunset
  - strong: "--:--"
  - heading " 6-Day Forecast" [level=2]
  - heading " 24-Hour Forecast" [level=2]
  - heading " Monthly Weather Report" [level=2]
  - button ""
  - text: "--"
  - button ""
  - heading "Monthly Summary" [level=3]
  - text:  Avg High
  - strong: "--°"
  - text:  Avg Low
  - strong: "--°"
  - text:  Rainy Days
  - strong: "--"
  - text:  Sunny Days
  - strong: "--"
  - heading " AI Weather Prediction" [level=2]
  - text: 
  - heading "AI Weather Insights" [level=3]
  - paragraph: Powered by advanced weather analysis
  - heading " Available Forecast (up to 5 days)" [level=4]
  - status:
    - paragraph: Confidence unavailable because forecast data is incomplete.
  - heading " Weather Trends & Analysis" [level=4]
  - paragraph: Analyzing weather patterns...
  - heading " Weather Alerts" [level=4]
  - paragraph: No weather alerts at this time.
  - heading " Recommendations" [level=4]
  - heading " Weather Maps" [level=2]
  - textbox "Search location on map..."
  - button ""
  - button ""
  - button ""
  - button " Temperature"
  - button " Precipitation"
  - button " Clouds"
  - button " Wind Speed"
  - button " Pressure"
  - button " Standard"
  - button " Satellite"
  - button " Dark"
  - button "Zoom in"
  - button "Zoom out" [disabled]
  - link "Leaflet":
    - /url: https://leafletjs.com
  - text: ©
  - link "OpenStreetMap":
    - /url: https://www.openstreetmap.org/copyright
  - heading " Temperature" [level=4]
  - text: "-40°C -20°C 0°C 20°C 30°C 40°C"
- button ""
```

# Test source

```ts
  1   | const { test, expect } = require('@playwright/test');
  2   | 
  3   | const firebaseMock = `
  4   | (function () {
  5   |     const users = { 'test@example.com': { uid: 'test-user', email: 'test@example.com', displayName: 'Test User' } };
  6   |     let currentUser = null;
  7   |     const callbacks = [];
  8   |     const persistenceKey = 'firebase:authUser';
  9   |     const readStoredUser = () => {
  10  |         const raw = localStorage.getItem(persistenceKey) || sessionStorage.getItem(persistenceKey);
  11  |         return raw ? JSON.parse(raw) : null;
  12  |     };
  13  |     const notify = () => callbacks.forEach(callback => callback(currentUser));
  14  |     const auth = {
  15  |         setPersistence: async persistence => { auth.persistence = persistence; },
  16  |         onAuthStateChanged: (callback, onError) => { callbacks.push(callback); setTimeout(() => callback(currentUser || readStoredUser()), 0); return () => callbacks.splice(callbacks.indexOf(callback), 1); },
  17  |         signInWithEmailAndPassword: async (email, password) => {
  18  |             if (email !== 'test@example.com' || password !== 'CorrectPassword1') throw { code: 'auth/wrong-password' };
  19  |             currentUser = users[email];
  20  |             (auth.persistence === 'session' ? sessionStorage : localStorage).setItem(persistenceKey, JSON.stringify(currentUser));
  21  |             notify();
  22  |             return { user: currentUser };
  23  |         },
  24  |         createUserWithEmailAndPassword: async (email, password) => {
  25  |             if (users[email]) throw { code: 'auth/email-already-in-use' };
  26  |             if (password.length < 8) throw { code: 'auth/weak-password' };
  27  |             currentUser = { uid: 'new-user', email, displayName: null };
  28  |             users[email] = currentUser;
  29  |             localStorage.setItem(persistenceKey, JSON.stringify(currentUser));
  30  |             notify();
  31  |             return { user: { ...currentUser, updateProfile: async profile => { currentUser.displayName = profile.displayName; } } };
  32  |         },
  33  |         sendPasswordResetEmail: async email => { if (email === 'bad-email') throw { code: 'auth/invalid-email' }; },
  34  |         signOut: async () => { currentUser = null; localStorage.removeItem(persistenceKey); sessionStorage.removeItem(persistenceKey); notify(); }
  35  |     };
  36  |     window.firebase = { apps: [], initializeApp: () => window.firebase.apps.push({}), auth: () => auth };
  37  |     window.firebase.auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session' } };
  38  | }());`;
  39  | 
  40  | async function mockFirebase(page) {
  41  |     await page.route('**/config.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.WEATHERWISE_CONFIG = { openWeatherApiKey: 'test', openAiApiKey: 'test', firebase: { apiKey: 'test', authDomain: 'test.firebaseapp.com', projectId: 'test', appId: 'test' } };` }));
  42  |     await page.route('**/firebase-app-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: firebaseMock }));
  43  |     await page.route('**/firebase-auth-compat.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  44  | }
  45  | 
  46  | test.describe('Firebase authentication', () => {
  47  |     test('signs up a new user', async ({ page }) => {
  48  |         await mockFirebase(page);
  49  |         await page.goto('/auth.html');
  50  |         await page.locator('[data-tab="signup"]').click();
  51  |         await page.locator('#firstName').fill('New');
  52  |         await page.locator('#lastName').fill('User');
  53  |         await page.locator('#signupEmail').fill('new@example.com');
  54  |         await page.locator('#signupPassword').fill('StrongPass1');
  55  |         await page.locator('#confirmPassword').fill('StrongPass1');
  56  |         await page.locator('label[for="agreeTerms"], #agreeTerms + .checkmark').first().click();
  57  |         await page.locator('#signupForm button[type="submit"]').click();
  58  |         await expect(page).toHaveURL(/index\.html/);
  59  |     });
  60  | 
  61  |     test('logs in with Firebase and rejects a failed login', async ({ page }) => {
  62  |         await mockFirebase(page);
  63  |         await page.goto('/auth.html');
  64  |         await page.locator('#loginEmail').fill('test@example.com');
  65  |         await page.locator('#loginPassword').fill('WrongPassword1');
  66  |         await page.locator('#loginForm button[type="submit"]').click();
  67  |         await expect(page.locator('.toast.error')).toContainText('Invalid email or password.');
  68  |         await expect(page).toHaveURL(/auth\.html/);
  69  |         await page.locator('#loginPassword').fill('CorrectPassword1');
  70  |         await page.locator('#loginForm button[type="submit"]').click();
  71  |         await expect(page).toHaveURL(/index\.html/);
  72  |     });
  73  | 
  74  |     test('logs out and does not restore the authenticated header', async ({ page }) => {
  75  |         await mockFirebase(page);
  76  |         await page.goto('/auth.html');
  77  |         await page.locator('#loginEmail').fill('test@example.com');
  78  |         await page.locator('#loginPassword').fill('CorrectPassword1');
  79  |         await page.locator('#loginForm button[type="submit"]').click();
  80  |         await expect(page).toHaveURL(/index\.html/);
  81  |         await page.locator('#userProfileSection').hover();
  82  |         await page.locator('#logoutBtn').click({ force: true });
> 83  |         await expect(page.locator('#loginBtn')).toBeVisible();
      |                                                 ^ Error: expect(locator).toBeVisible() failed
  84  |         await expect(page.locator('#logoutBtn')).toBeHidden();
  85  |     });
  86  | 
  87  |     test('sends a password reset request without exposing account existence', async ({ page }) => {
  88  |         await mockFirebase(page);
  89  |         await page.goto('/auth.html');
  90  |         await page.locator('.forgot-link').click();
  91  |         await page.locator('#forgotEmail').fill('test@example.com');
  92  |         await page.locator('#forgotForm button[type="submit"]').click();
  93  |         await expect(page.locator('#successTitle')).toHaveText('Check Your Email');
  94  |     });
  95  | 
  96  |     test('restores a Firebase session without a hand-written user record', async ({ page }) => {
  97  |         await mockFirebase(page);
  98  |         await page.goto('/auth.html');
  99  |         await page.locator('#loginEmail').fill('test@example.com');
  100 |         await page.locator('#loginPassword').fill('CorrectPassword1');
  101 |         await page.locator('label[for="rememberMe"], #rememberMe + .checkmark').first().click();
  102 |         await page.locator('#loginForm button[type="submit"]').click();
  103 |         await expect(page).toHaveURL(/index\.html/);
  104 |         await page.reload({ waitUntil: 'domcontentloaded' });
  105 |         await page.locator('#userProfileSection').hover();
  106 |         await expect(page.locator('#userDisplayName')).toHaveText('Test User');
  107 |     });
  108 | });
  109 | 
```