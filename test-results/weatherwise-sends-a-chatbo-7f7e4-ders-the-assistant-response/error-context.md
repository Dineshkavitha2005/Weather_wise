# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: weatherwise.spec.js >> sends a chatbot query and renders the assistant response
- Location: tests\e2e\weatherwise.spec.js:39:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('#chatMessages')
Timeout: 5000ms
- Expected substring  -  1
+ Received string     + 13

- The weather is clear and mild.
+
+                 
+                     
+                         
+                     
+                     
+                         Hello! I'm your AI Weather Assistant. Ask me anything about the weather - current conditions, forecasts, or advice on what to wear!
+                         
+                             
+                         
+                     
+                 
+             Will it rain today?The AI assistant is not configured. Add an OpenAI API key to config.js and try again.

Call log:
  - Expect "toContainText" locator('#chatMessages') with timeout 5000ms
  - waiting for locator('#chatMessages')
    14 × locator resolved to <div id="chatMessages" class="chatbot-messages">…</div>
       - unexpected value "
                
                    
                        
                    
                    
                        Hello! I'm your AI Weather Assistant. Ask me anything about the weather - current conditions, forecasts, or advice on what to wear!
                        
                            
                        
                    
                
            Will it rain today?The AI assistant is not configured. Add an OpenAI API key to config.js and try again."

```

```yaml
- text: 
- paragraph: Hello! I'm your AI Weather Assistant. Ask me anything about the weather - current conditions, forecasts, or advice on what to wear!
- button ""
- text: 
- paragraph: Will it rain today?
- text: 
- paragraph: The AI assistant is not configured. Add an OpenAI API key to config.js and try again.
- button ""
```

# Test source

```ts
  1  | const { test, expect } = require('@playwright/test');
  2  | 
  3  | const currentWeather = { name: 'London', sys: { country: 'GB', sunrise: 0, sunset: 3600 }, main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 }, wind: { speed: 2 }, visibility: 10000, clouds: { all: 0 }, weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }] };
  4  | const forecastStart = Math.floor(Date.now() / 1000) + 10800;
  5  | const forecast = { list: Array.from({ length: 40 }, (_, index) => ({ dt: forecastStart + index * 10800, main: { temp: 15 + index }, pop: 0.1, weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }] })) };
  6  | 
  7  | async function mockWeather(page) {
  8  |     await page.route('**/api/weather**', async route => {
  9  |         const url = new URL(route.request().url());
  10 |         const type = url.searchParams.get('type');
  11 |         if (type === 'current') return route.fulfill({ json: currentWeather });
  12 |         if (type === 'forecast') return route.fulfill({ json: forecast });
  13 |         if (type === 'geocode') return route.fulfill({ json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }] });
  14 |         return route.fulfill({ status: 404, json: { error: 'not-found' } });
  15 |     });
  16 |     await page.route('**/api/chat', async route => {
  17 |         const request = route.request();
  18 |         const payload = request.postDataJSON();
  19 |         if (payload.message !== 'Will it rain today?' || !payload.weatherContext.includes('Location: London')) {
  20 |             await route.fulfill({ status: 400, json: { error: 'invalid-request' } });
  21 |             return;
  22 |         }
  23 |         await route.fulfill({ json: { answer: 'The weather is clear and mild.' } });
  24 |     });
  25 | }
  26 | 
  27 | test.beforeEach(async ({ page }) => {
  28 |     await mockWeather(page);
  29 |     await page.goto('/index.html');
  30 |     await expect(page.locator('#cityName')).not.toHaveText('Loading...', { timeout: 10000 });
  31 | });
  32 | 
  33 | test('searches for a city and refreshes the weather view', async ({ page }) => {
  34 |     await page.locator('#citySearch').fill('New York');
  35 |     await page.locator('#searchBtn').click();
  36 |     await expect(page.locator('#cityName')).toContainText('New York');
  37 | });
  38 | 
  39 | test('sends a chatbot query and renders the assistant response', async ({ page }) => {
  40 |     await page.locator('#chatbotToggle').click();
  41 |     await page.locator('#chatInput').fill('Will it rain today?');
  42 |     await page.locator('#sendChatBtn').click();
> 43 |     await expect(page.locator('#chatMessages')).toContainText('The weather is clear and mild.');
     |                                                 ^ Error: expect(locator).toContainText(expected) failed
  44 | });
  45 | 
  46 | test('switches the interface language', async ({ page }) => {
  47 |     await page.locator('#languageSelect').selectOption('es');
  48 |     await expect(page.locator('[data-translate="hourlyForecast"]')).toHaveText('Pronóstico de 24 horas');
  49 |     await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  50 | });
  51 | 
  52 | test('displays a transparent forecast confidence label', async ({ page }) => {
  53 |     const confidence = page.locator('#forecastConfidence');
  54 |     await expect(confidence).toHaveAttribute('data-confidence-level', 'high');
  55 |     await expect(confidence).toContainText('High confidence');
  56 |     await expect(confidence).toContainText('not a probability that the forecast will be correct');
  57 |     await expect(confidence.locator('details summary')).toHaveText('How confidence is assessed');
  58 | });
  59 | 
  60 | test('refreshes confidence when forecast data changes', async ({ page }) => {
  61 |     const confidence = page.locator('#forecastConfidence');
  62 |     await expect(confidence).toHaveAttribute('data-confidence-level', 'high');
  63 |     await page.evaluate(() => {
  64 |         forecastData = { list: [] };
  65 |         updateAIPrediction();
  66 |     });
  67 | 
  68 |     await expect(confidence).toHaveAttribute('data-confidence-level', 'unavailable');
  69 |     await expect(confidence).toContainText('Confidence unavailable because forecast data is incomplete.');
  70 | });
```