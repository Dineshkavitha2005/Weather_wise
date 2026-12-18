# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive.spec.js >> responsive design - no horizontal overflow >> viewport 390px portrait does not overflow horizontally
- Location: tests\e2e\responsive.spec.js:91:9

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.goto: Test timeout of 30000ms exceeded.
Call log:
  - navigating to "http://127.0.0.1:4173/index.html", waiting until "load"

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]: 
    - navigation [ref=e5]:
      - generic [ref=e6]:
        - textbox "Search city..." [ref=e8]
        - button "" [ref=e9] [cursor=pointer]
        - button "" [ref=e11] [cursor=pointer]
        - button "" [ref=e13] [cursor=pointer]
      - generic [ref=e15]:
        - combobox [ref=e16] [cursor=pointer]:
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
        - button "" [ref=e17] [cursor=pointer]
        - button "" [ref=e20] [cursor=pointer]
  - main [ref=e22]:
    - generic [ref=e23]:
      - generic [ref=e24]:
        - generic [ref=e25]:
          - generic [ref=e26]:
            - heading "London, GB" [level=1] [ref=e27]
            - paragraph [ref=e28]: Friday, December 18, 2026 at 10:17 AM
          - generic [ref=e29]:
            - img "clear sky" [ref=e30]
            - generic [ref=e31]:
              - text: 15°C
              - generic [ref=e32]: clear sky
        - generic [ref=e33]:
          - generic [ref=e34]:
            - generic [ref=e35]: 
            - generic [ref=e36]: Feels Like
            - strong [ref=e37]: 14°C
          - generic [ref=e38]:
            - generic [ref=e39]: 
            - generic [ref=e40]: Humidity
            - strong [ref=e41]: 60%
          - generic [ref=e42]:
            - generic [ref=e43]: 
            - generic [ref=e44]: Wind
            - strong [ref=e45]: 7 km/h
          - generic [ref=e46]:
            - generic [ref=e47]: 
            - generic [ref=e48]: Visibility
            - strong [ref=e49]: 10.0 km
          - generic [ref=e50]:
            - generic [ref=e51]: 
            - generic [ref=e52]: Pressure
            - strong [ref=e53]: 1012 hPa
          - generic [ref=e54]:
            - generic [ref=e55]: 
            - generic [ref=e56]: UV Index
            - strong [ref=e57]: 8 (Very High)
      - generic [ref=e58]:
        - heading " Sun & Moon" [level=3] [ref=e59]:
          - generic [ref=e60]: 
          - generic [ref=e61]: Sun & Moon
        - generic [ref=e63]:
          - generic [ref=e64]:
            - generic [ref=e65]: Sunrise
            - strong [ref=e66]: 05:30 AM
          - generic [ref=e67]:
            - generic [ref=e68]: Sunset
            - strong [ref=e69]: 06:30 AM
    - generic [ref=e70]:
      - heading " 6-Day Forecast" [level=2] [ref=e72]:
        - generic [ref=e73]: 
        - generic [ref=e74]: 6-Day Forecast
      - generic [ref=e75]:
        - generic [ref=e76]:
          - generic [ref=e77]: Today
          - generic [ref=e78]: 18/12
          - img "Weather" [ref=e79]
          - generic [ref=e80]:
            - generic [ref=e81]: 18°
            - generic [ref=e82]: 15°
          - generic [ref=e83]: clear sky
        - generic [ref=e84]:
          - generic [ref=e85]: Saturday
          - generic [ref=e86]: 19/12
          - img "Weather" [ref=e87]
          - generic [ref=e88]:
            - generic [ref=e89]: 26°
            - generic [ref=e90]: 19°
          - generic [ref=e91]: clear sky
        - generic [ref=e92]:
          - generic [ref=e93]: Sunday
          - generic [ref=e94]: 20/12
          - img "Weather" [ref=e95]
          - generic [ref=e96]:
            - generic [ref=e97]: 34°
            - generic [ref=e98]: 27°
          - generic [ref=e99]: clear sky
        - generic [ref=e100]:
          - generic [ref=e101]: Monday
          - generic [ref=e102]: 21/12
          - img "Weather" [ref=e103]
          - generic [ref=e104]:
            - generic [ref=e105]: 42°
            - generic [ref=e106]: 35°
          - generic [ref=e107]: clear sky
        - generic [ref=e108]:
          - generic [ref=e109]: Tuesday
          - generic [ref=e110]: 22/12
          - img "Weather" [ref=e111]
          - generic [ref=e112]:
            - generic [ref=e113]: 50°
            - generic [ref=e114]: 43°
          - generic [ref=e115]: clear sky
        - generic [ref=e116]:
          - generic [ref=e117]: Wednesday
          - generic [ref=e118]: 23/12
          - img "Weather" [ref=e119]
          - generic [ref=e120]:
            - generic [ref=e121]: 54°
            - generic [ref=e122]: 51°
          - generic [ref=e123]: clear sky
    - generic [ref=e124]:
      - heading " 24-Hour Forecast" [level=2] [ref=e126]:
        - generic [ref=e127]: 
        - generic [ref=e128]: 24-Hour Forecast
      - generic [ref=e129]:
        - generic [ref=e130]:
          - generic [ref=e131]: Now
          - img "clear sky" [ref=e132]
          - generic [ref=e133]: 15°
        - generic [ref=e134]:
          - generic [ref=e135]: 04:16 PM
          - img "clear sky" [ref=e136]
          - generic [ref=e137]: 16°
        - generic [ref=e138]:
          - generic [ref=e139]: 07:16 PM
          - img "clear sky" [ref=e140]
          - generic [ref=e141]: 17°
        - generic [ref=e142]:
          - generic [ref=e143]: 10:16 PM
          - img "clear sky" [ref=e144]
          - generic [ref=e145]: 18°
        - generic [ref=e146]:
          - generic [ref=e147]: 01:16 AM
          - img "clear sky" [ref=e148]
          - generic [ref=e149]: 19°
        - generic [ref=e150]:
          - generic [ref=e151]: 04:16 AM
          - img "clear sky" [ref=e152]
          - generic [ref=e153]: 20°
        - generic [ref=e154]:
          - generic [ref=e155]: 07:16 AM
          - img "clear sky" [ref=e156]
          - generic [ref=e157]: 21°
        - generic [ref=e158]:
          - generic [ref=e159]: 10:16 AM
          - img "clear sky" [ref=e160]
          - generic [ref=e161]: 22°
    - generic [ref=e162]:
      - generic [ref=e163]:
        - heading " Monthly Weather Report" [level=2] [ref=e164]:
          - generic [ref=e165]: 
          - generic [ref=e166]: Monthly Weather Report
        - generic [ref=e167]:
          - button "" [ref=e168] [cursor=pointer]
          - generic [ref=e170]: December 2026
          - button "" [ref=e171] [cursor=pointer]
      - generic [ref=e173]:
        - generic [ref=e174]: Sun
        - generic [ref=e175]: Mon
        - generic [ref=e176]: Tue
        - generic [ref=e177]: Wed
        - generic [ref=e178]: Thu
        - generic [ref=e179]: Fri
        - generic [ref=e180]: Sat
        - generic [ref=e181] [cursor=pointer]
        - generic [ref=e182] [cursor=pointer]
        - generic [ref=e183] [cursor=pointer]:
          - generic [ref=e184]: "1"
          - img "Weather" [ref=e185]
          - generic [ref=e186]: 19°/13°
        - generic [ref=e187] [cursor=pointer]:
          - generic [ref=e188]: "2"
          - img "Weather" [ref=e189]
          - generic [ref=e190]: 19°/11°
        - generic [ref=e191] [cursor=pointer]:
          - generic [ref=e192]: "3"
          - img "Weather" [ref=e193]
          - generic [ref=e194]: 22°/12°
        - generic [ref=e195] [cursor=pointer]:
          - generic [ref=e196]: "4"
          - img "Weather" [ref=e197]
          - generic [ref=e198]: 19°/10°
        - generic [ref=e199] [cursor=pointer]:
          - generic [ref=e200]: "5"
          - img "Weather" [ref=e201]
          - generic [ref=e202]: 20°/12°
        - generic [ref=e203] [cursor=pointer]:
          - generic [ref=e204]: "6"
          - img "Weather" [ref=e205]
          - generic [ref=e206]: 23°/14°
        - generic [ref=e207] [cursor=pointer]:
          - generic [ref=e208]: "7"
          - img "Weather" [ref=e209]
          - generic [ref=e210]: 23°/14°
        - generic [ref=e211] [cursor=pointer]:
          - generic [ref=e212]: "8"
          - img "Weather" [ref=e213]
          - generic [ref=e214]: 21°/14°
        - generic [ref=e215] [cursor=pointer]:
          - generic [ref=e216]: "9"
          - img "Weather" [ref=e217]
          - generic [ref=e218]: 19°/11°
        - generic [ref=e219] [cursor=pointer]:
          - generic [ref=e220]: "10"
          - img "Weather" [ref=e221]
          - generic [ref=e222]: 18°/10°
        - generic [ref=e223] [cursor=pointer]:
          - generic [ref=e224]: "11"
          - img "Weather" [ref=e225]
          - generic [ref=e226]: 20°/10°
        - generic [ref=e227] [cursor=pointer]:
          - generic [ref=e228]: "12"
          - img "Weather" [ref=e229]
          - generic [ref=e230]: 18°/11°
        - generic [ref=e231] [cursor=pointer]:
          - generic [ref=e232]: "13"
          - img "Weather" [ref=e233]
          - generic [ref=e234]: 18°/11°
        - generic [ref=e235] [cursor=pointer]:
          - generic [ref=e236]: "14"
          - img "Weather" [ref=e237]
          - generic [ref=e238]: 19°/11°
        - generic [ref=e239] [cursor=pointer]:
          - generic [ref=e240]: "15"
          - img "Weather" [ref=e241]
          - generic [ref=e242]: 20°/11°
        - generic [ref=e243] [cursor=pointer]:
          - generic [ref=e244]: "16"
          - img "Weather" [ref=e245]
          - generic [ref=e246]: 22°/16°
        - generic [ref=e247] [cursor=pointer]:
          - generic [ref=e248]: "17"
          - img "Weather" [ref=e249]
          - generic [ref=e250]: 19°/13°
        - generic [ref=e251] [cursor=pointer]:
          - generic [ref=e252]: "18"
          - img "Weather" [ref=e253]
          - generic [ref=e254]: 21°/13°
        - generic [ref=e255] [cursor=pointer]:
          - generic [ref=e256]: "19"
          - img "Weather" [ref=e257]
          - generic [ref=e258]: 19°/10°
        - generic [ref=e259] [cursor=pointer]:
          - generic [ref=e260]: "20"
          - img "Weather" [ref=e261]
          - generic [ref=e262]: 19°/10°
        - generic [ref=e263] [cursor=pointer]:
          - generic [ref=e264]: "21"
          - img "Weather" [ref=e265]
          - generic [ref=e266]: 22°/15°
        - generic [ref=e267] [cursor=pointer]:
          - generic [ref=e268]: "22"
          - img "Weather" [ref=e269]
          - generic [ref=e270]: 18°/11°
        - generic [ref=e271] [cursor=pointer]:
          - generic [ref=e272]: "23"
          - img "Weather" [ref=e273]
          - generic [ref=e274]: 18°/9°
        - generic [ref=e275] [cursor=pointer]:
          - generic [ref=e276]: "24"
          - img "Weather" [ref=e277]
          - generic [ref=e278]: 21°/13°
        - generic [ref=e279] [cursor=pointer]:
          - generic [ref=e280]: "25"
          - img "Weather" [ref=e281]
          - generic [ref=e282]: 22°/12°
        - generic [ref=e283] [cursor=pointer]:
          - generic [ref=e284]: "26"
          - img "Weather" [ref=e285]
          - generic [ref=e286]: 20°/13°
        - generic [ref=e287] [cursor=pointer]:
          - generic [ref=e288]: "27"
          - img "Weather" [ref=e289]
          - generic [ref=e290]: 18°/12°
        - generic [ref=e291] [cursor=pointer]:
          - generic [ref=e292]: "28"
          - img "Weather" [ref=e293]
          - generic [ref=e294]: 18°/11°
        - generic [ref=e295] [cursor=pointer]:
          - generic [ref=e296]: "29"
          - img "Weather" [ref=e297]
          - generic [ref=e298]: 19°/13°
        - generic [ref=e299] [cursor=pointer]:
          - generic [ref=e300]: "30"
          - img "Weather" [ref=e301]
          - generic [ref=e302]: 20°/14°
        - generic [ref=e303] [cursor=pointer]:
          - generic [ref=e304]: "31"
          - img "Weather" [ref=e305]
          - generic [ref=e306]: 18°/11°
      - generic [ref=e307]:
        - heading "Monthly Summary" [level=3] [ref=e308]
        - generic [ref=e309]:
          - generic [ref=e310]:
            - generic [ref=e311]: 
            - generic [ref=e312]: Avg High
            - strong [ref=e313]: 20°C
          - generic [ref=e314]:
            - generic [ref=e315]: 
            - generic [ref=e316]: Avg Low
            - strong [ref=e317]: 12°C
          - generic [ref=e318]:
            - generic [ref=e319]: 
            - generic [ref=e320]: Rainy Days
            - strong [ref=e321]: "7"
          - generic [ref=e322]:
            - generic [ref=e323]: 
            - generic [ref=e324]: Sunny Days
            - strong [ref=e325]: "19"
    - generic [ref=e326]:
      - heading " AI Weather Prediction" [level=2] [ref=e328]:
        - generic [ref=e329]: 
        - generic [ref=e330]: AI Weather Prediction
      - generic [ref=e331]:
        - generic [ref=e332]:
          - generic [ref=e333]: 
          - generic [ref=e335]:
            - heading "AI Weather Insights" [level=3] [ref=e336]
            - paragraph [ref=e337]: Powered by advanced weather analysis
        - generic [ref=e338]:
          - generic [ref=e339]:
            - heading " Available Forecast (up to 5 days)" [level=4] [ref=e340]:
              - generic [ref=e341]: 
              - generic [ref=e342]: Available Forecast (up to 5 days)
            - status [ref=e343]:
              - strong [ref=e344]: High confidence
              - paragraph [ref=e345]: This label reflects forecast-data completeness and consistency, not a probability that the forecast will be correct. Future weather is uncertain; it does not mean the AI is certain.
              - group [ref=e346]:
                - generic "How confidence is assessed" [ref=e347] [cursor=pointer]
            - generic [ref=e348]:
              - generic [ref=e349]:
                - generic [ref=e350]: Fri, Dec 18
                - img "clear sky" [ref=e351]
                - generic [ref=e352]: 18°/15°
              - generic [ref=e353]:
                - generic [ref=e354]: Sat, Dec 19
                - img "clear sky" [ref=e355]
                - generic [ref=e356]: 26°/19°
              - generic [ref=e357]:
                - generic [ref=e358]: Sun, Dec 20
                - img "clear sky" [ref=e359]
                - generic [ref=e360]: 34°/27°
              - generic [ref=e361]:
                - generic [ref=e362]: Mon, Dec 21
                - img "clear sky" [ref=e363]
                - generic [ref=e364]: 42°/35°
              - generic [ref=e365]:
                - generic [ref=e366]: Tue, Dec 22
                - img "clear sky" [ref=e367]
                - generic [ref=e368]: 50°/43°
          - generic [ref=e369]:
            - heading " Weather Trends & Analysis" [level=4] [ref=e370]:
              - generic [ref=e371]: 
              - generic [ref=e372]: Weather Trends & Analysis
            - paragraph [ref=e373]: The weather looks great today! Perfect for outdoor activities.
          - generic [ref=e374]:
            - heading " Weather Alerts" [level=4] [ref=e375]:
              - generic [ref=e376]: 
              - generic [ref=e377]: Weather Alerts
            - paragraph [ref=e379]: No weather alerts at this time.
          - generic [ref=e380]:
            - heading " Recommendations" [level=4] [ref=e381]:
              - generic [ref=e382]: 
              - generic [ref=e383]: Recommendations
            - generic [ref=e384]:
              - generic [ref=e385]:
                - generic [ref=e386]: 
                - generic [ref=e387]: Comfortable casual clothing should work well. Maybe bring a light jacket.
              - generic [ref=e388]:
                - generic [ref=e389]: 
                - generic [ref=e390]: Great weather for outdoor activities!
              - generic [ref=e391]:
                - generic [ref=e392]: 
                - generic [ref=e393]: Don't forget sunscreen if going outdoors!
    - generic [ref=e394]:
      - heading " Weather Maps" [level=2] [ref=e396]:
        - generic [ref=e397]: 
        - generic [ref=e398]: Weather Maps
      - generic [ref=e399]:
        - generic [ref=e400]:
          - generic [ref=e401]:
            - textbox "Search location on map..." [ref=e403]
            - button "" [ref=e404] [cursor=pointer]
          - generic [ref=e406]:
            - button "" [ref=e407] [cursor=pointer]
            - button "" [ref=e409] [cursor=pointer]
        - generic [ref=e411]:
          - button "" [ref=e412] [cursor=pointer]
          - button "" [ref=e414] [cursor=pointer]
          - button "" [ref=e416] [cursor=pointer]
          - button "" [ref=e418] [cursor=pointer]
          - button "" [ref=e420] [cursor=pointer]
        - generic [ref=e422]:
          - button " Standard" [ref=e423] [cursor=pointer]:
            - generic [ref=e424]: 
            - generic [ref=e425]: Standard
          - button " Satellite" [ref=e426] [cursor=pointer]:
            - generic [ref=e427]: 
            - generic [ref=e428]: Satellite
          - button " Dark" [ref=e429] [cursor=pointer]:
            - generic [ref=e430]: 
            - generic [ref=e431]: Dark
        - generic [ref=e432]:
          - generic:
            - generic [ref=e433]:
              - button "Zoom in" [ref=e434] [cursor=pointer]: +
              - button "Zoom out" [disabled] [ref=e435]: −
            - generic [ref=e436]:
              - link "Leaflet" [ref=e437] [cursor=pointer]:
                - /url: https://leafletjs.com
              - text: "| ©"
              - link "OpenStreetMap" [ref=e442] [cursor=pointer]:
                - /url: https://www.openstreetmap.org/copyright
        - generic [ref=e443]:
          - heading " Temperature" [level=4] [ref=e444]:
            - generic [ref=e445]: 
            - text: Temperature
          - generic [ref=e446]:
            - generic [ref=e447]: "-40°C"
            - generic [ref=e450]: "-20°C"
            - generic [ref=e453]: 0°C
            - generic [ref=e456]: 20°C
            - generic [ref=e459]: 30°C
            - generic [ref=e462]: 40°C
  - generic [ref=e465]:
    - button "" [ref=e466] [cursor=pointer]
    - text:       
  - text: 
```

# Test source

```ts
  1   | const { test, expect } = require('@playwright/test');
  2   | 
  3   | const currentWeather = {
  4   |     name: 'London',
  5   |     sys: { country: 'GB', sunrise: 0, sunset: 3600 },
  6   |     main: { temp: 15, feels_like: 14, humidity: 60, pressure: 1012 },
  7   |     wind: { speed: 2 },
  8   |     visibility: 10000,
  9   |     clouds: { all: 0 },
  10  |     weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }],
  11  | };
  12  | const forecastStart = Math.floor(Date.now() / 1000) + 10800;
  13  | const forecast = {
  14  |     list: Array.from({ length: 40 }, (_, index) => ({
  15  |         dt: forecastStart + index * 10800,
  16  |         main: { temp: 15 + index },
  17  |         pop: 0.1,
  18  |         weather: [{ icon: '01d', description: 'clear sky', main: 'Clear', id: 800 }],
  19  |     })),
  20  | };
  21  | 
  22  | async function mockWeather(page) {
  23  |     await page.route('**/api/weather**', async (route) => {
  24  |         const url = new URL(route.request().url());
  25  |         const type = url.searchParams.get('type');
  26  |         if (type === 'current') return route.fulfill({ json: currentWeather });
  27  |         if (type === 'forecast') return route.fulfill({ json: forecast });
  28  |         if (type === 'geocode') {
  29  |             return route.fulfill({
  30  |                 json: [{ lat: 40.7, lon: -74, name: 'New York', country: 'US' }],
  31  |             });
  32  |         }
  33  |         return route.fulfill({ status: 404, json: { error: 'not-found' } });
  34  |     });
  35  |     await page.route('**/api/chat', async (route) => {
  36  |         const request = route.request();
  37  |         const payload = request.postDataJSON();
  38  |         if (
  39  |             payload.message !== 'Will it rain today?' ||
  40  |             !payload.weatherContext.includes('Location: London')
  41  |         ) {
  42  |             await route.fulfill({ status: 400, json: { error: 'invalid-request' } });
  43  |             return;
  44  |         }
  45  |         await route.fulfill({ json: { answer: 'The weather is clear and mild.' } });
  46  |     });
  47  | }
  48  | 
  49  | /**
  50  |  * Asserts the document does not overflow the viewport horizontally.
  51  |  *
  52  |  * Intentionally-contained overflow (e.g. overflow-x:auto scroll containers)
  53  |  * does not propagate to document.documentElement.scrollWidth, so those are
  54  |  * naturally excluded. We allow 1px for subpixel rounding.
  55  |  */
  56  | async function assertNoHorizontalOverflow(page) {
  57  |     const { scrollWidth, innerWidth } = await page.evaluate(() => ({
  58  |         scrollWidth: document.documentElement.scrollWidth,
  59  |         innerWidth: window.innerWidth,
  60  |     }));
  61  |     expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
  62  | }
  63  | 
  64  | const viewports = [
  65  |     { width: 320, height: 568, label: '320px portrait' },
  66  |     { width: 360, height: 640, label: '360px portrait' },
  67  |     { width: 375, height: 667, label: '375px portrait' },
  68  |     { width: 390, height: 844, label: '390px portrait' },
  69  |     { width: 414, height: 896, label: '414px portrait' },
  70  |     { width: 768, height: 1024, label: '768px portrait' },
  71  |     { width: 1024, height: 768, label: '1024px landscape' },
  72  |     { width: 1440, height: 900, label: '1440px desktop' },
  73  | ];
  74  | 
  75  | // Landscape variants for the narrow (phone) viewports, where the height
  76  | // becomes the width and horizontal overflow is most likely.
  77  | const landscapeViewports = [
  78  |     { width: 568, height: 320, label: '320px landscape' },
  79  |     { width: 640, height: 360, label: '360px landscape' },
  80  |     { width: 667, height: 375, label: '375px landscape' },
  81  |     { width: 844, height: 390, label: '390px landscape' },
  82  |     { width: 896, height: 414, label: '414px landscape' },
  83  | ];
  84  | 
  85  | test.describe('responsive design - no horizontal overflow', () => {
  86  |     test.beforeEach(async ({ page }) => {
  87  |         await mockWeather(page);
  88  |     });
  89  | 
  90  |     for (const vp of viewports) {
  91  |         test(`viewport ${vp.label} does not overflow horizontally`, async ({
  92  |             page,
  93  |         }) => {
  94  |             await page.setViewportSize({ width: vp.width, height: vp.height });
> 95  |             await page.goto('/index.html');
      |                        ^ Error: page.goto: Test timeout of 30000ms exceeded.
  96  |             await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  97  |                 timeout: 10000,
  98  |             });
  99  |             await assertNoHorizontalOverflow(page);
  100 |         });
  101 |     }
  102 | 
  103 |     for (const vp of landscapeViewports) {
  104 |         test(`viewport ${vp.label} does not overflow horizontally`, async ({
  105 |             page,
  106 |         }) => {
  107 |             await page.setViewportSize({ width: vp.width, height: vp.height });
  108 |             await page.goto('/index.html');
  109 |             await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  110 |                 timeout: 10000,
  111 |             });
  112 |             await assertNoHorizontalOverflow(page);
  113 |         });
  114 |     }
  115 | });
  116 | 
  117 | test.describe('responsive design - layout behavior', () => {
  118 |     test.beforeEach(async ({ page }) => {
  119 |         await mockWeather(page);
  120 |     });
  121 | 
  122 |     test('header controls stack vertically at narrow widths', async ({ page }) => {
  123 |         await page.setViewportSize({ width: 320, height: 568 });
  124 |         await page.goto('/index.html');
  125 |         await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  126 |             timeout: 10000,
  127 |         });
  128 |         const navDir = await page.evaluate(() => {
  129 |             const el = document.querySelector('.nav-controls');
  130 |             return el ? getComputedStyle(el).flexDirection : '';
  131 |         });
  132 |         expect(navDir).toBe('column');
  133 |     });
  134 | 
  135 |     test('search field is full-width and collapsible at narrow widths', async ({
  136 |         page,
  137 |     }) => {
  138 |         await page.setViewportSize({ width: 320, height: 568 });
  139 |         await page.goto('/index.html');
  140 |         await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  141 |             timeout: 10000,
  142 |         });
  143 |         const inputMinWidth = await page.evaluate(() => {
  144 |             const el = document.querySelector('#citySearch');
  145 |             return el ? getComputedStyle(el).minWidth : '';
  146 |         });
  147 |         expect(inputMinWidth).toBe('0px');
  148 | 
  149 |         const searchWidth = await page.evaluate(() => {
  150 |             const el = document.querySelector('.search-container');
  151 |             return el ? getComputedStyle(el).width : '';
  152 |         });
  153 |         expect(searchWidth).not.toBe('');
  154 |     });
  155 | 
  156 |     test('icon buttons are touch-friendly (>= 44px)', async ({ page }) => {
  157 |         await page.setViewportSize({ width: 320, height: 568 });
  158 |         await page.goto('/index.html');
  159 |         await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  160 |             timeout: 10000,
  161 |         });
  162 |         const sizes = await page.evaluate(() => {
  163 |             const els = document.querySelectorAll('.btn-icon, .btn-icon-small');
  164 |             return Array.from(els).map((el) => {
  165 |                 const s = getComputedStyle(el);
  166 |                 return { w: Math.round(parseFloat(s.width)), h: Math.round(parseFloat(s.height)) };
  167 |             });
  168 |         });
  169 |         expect(sizes.length).toBeGreaterThan(0);
  170 |         for (const s of sizes) {
  171 |             expect(s.w).toBeGreaterThanOrEqual(44);
  172 |             expect(s.h).toBeGreaterThanOrEqual(44);
  173 |         }
  174 |     });
  175 | 
  176 |     test('chatbot window fits within the viewport when opened', async ({
  177 |         page,
  178 |     }) => {
  179 |         await page.setViewportSize({ width: 320, height: 568 });
  180 |         await page.goto('/index.html');
  181 |         await expect(page.locator('#currentTemp')).toHaveText('15°C', {
  182 |             timeout: 10000,
  183 |         });
  184 |         await page.locator('#chatbotToggle').click();
  185 |         await page.locator('#chatbotWindow').waitFor({ state: 'visible', timeout: 5000 });
  186 |         const fits = await page.evaluate(() => {
  187 |             const w = document.querySelector('#chatbotWindow');
  188 |             if (!w) return false;
  189 |             const rect = w.getBoundingClientRect();
  190 |             return (
  191 |                 rect.left >= 0 &&
  192 |                 rect.right <= window.innerWidth &&
  193 |                 rect.width <= window.innerWidth &&
  194 |                 rect.top >= 0 &&
  195 |                 rect.bottom <= window.innerHeight
```