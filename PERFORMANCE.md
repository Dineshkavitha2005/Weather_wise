# WeatherWise Frontend Performance Targets & Audit

## Performance Targets

| Metric | Desktop Target | Mobile Target (390x844, 4x CPU, Slow 4G, Warm SW) | Rationale |
| --- | --- | --- | --- |
| First Contentful Paint (FCP) | <= 800 ms | <= 1,000 ms | Immediate visual feedback via non-blocking external CSS & deferred JS |
| Largest Contentful Paint (LCP) | <= 1,200 ms | <= 1,800 ms | Hero weather card and `#weatherIcon` prioritized (`fetchpriority="high"`) |
| Cumulative Layout Shift (CLS) | <= 0.10 | <= 0.10 | Reserved `min-height` containers and explicit image `width`/`height` |
| Total Blocking Time (TBT) | <= 100 ms | <= 600 ms | Lazy-loaded `cities.js`, `leaflet.js`, conditional Firebase, batched DOM (`DocumentFragment`) |
| External Render-Blocking Assets | 0 | 0 | Only local `styles.css` blocks initial paint; Font Awesome, Poppins, and Leaflet CSS load asynchronously |
| Redundant Repeat Weather Calls | 0 within 60s TTL | 0 within 60s TTL | Bounded in-memory geocode (10 min) and weather (60s) caches + in-flight deduplication |
| Search Input Debounce | 150 ms | 150 ms | Prevents scanning 1,700+ cities on every keystroke |

## Optimizations Applied

1. **Eliminated Render-Blocking External Resources** (`index.html`, `auth.html`)
   - Converted Font Awesome, Google Fonts (`Poppins`), and Leaflet CSS to non-blocking stylesheets (`media="print" onload="this.media='all'"` with `<noscript>` fallbacks) and added `preconnect` / `dns-prefetch` hints.
   - Added `defer` to all local scripts so HTML parsing completes immediately without blocking paint.
2. **Lazy-Loaded Noncritical Functionality** (`index.html`, `app.js`, `weatherMap.js`)
   - Deferred `cities.js` (111 KB) until `#citySearch` or `#mapSearchInput` receives focus/input.
   - Loaded `leaflet.js` asynchronously via `ensureLeafletLoaded()` when `#weatherMapContainer` nears the viewport (`IntersectionObserver`) or after initial render.
   - Loaded Firebase SDK scripts conditionally only when `WEATHERWISE_CONFIG.firebase` is configured.
3. **Removed Dead Code & Duplicate Event Listeners** (`app.js`, `weatherMap.js`, `pwa.js`)
   - Removed unused `voicePendingChat`, `speakText()`, `shortDayNames`/`shortDay`, and unused `daysInMonth`.
   - Consolidated `#citySearch` `keypress` + `keydown` into a single `keydown` handler and guarded `setupEventListeners()`, `setupMapSearch()`, `checkUserAuth()`, and `registerWeatherWiseServiceWorker()` against duplicate registrations.
   - Restricted `weatherMap.js`'s `MutationObserver` to `attributeFilter: ['data-theme']` and avoided rebuilding `L.tileLayer` when the theme is unchanged.
4. **Debouncing, Request Deduplication & Caching** (`app.js`, `weatherMap.js`, `service-worker.js`)
   - Debounced city autocomplete (`150 ms`) in both header search and map search.
   - Added bounded (`25` entries) in-memory caches for geocode (`10 min` TTL) and weather bundles (`60s` TTL), deduplicated identical in-flight search queries, skipped redundant `online` refreshes within `15s`, and skipped redundant language-change API fetches when the OWM language code is unchanged.
   - Guarded chatbot submissions (`chatRequestInProgress`, disabled `.quick-q` buttons and `#sendChatBtn`/`#chatInput` while active, `AbortController` signal support).
   - Removed empty `src=""` on monthly calendar cells, added `width`/`height`/`loading="lazy"`/`decoding="async"` on forecast icons, batched DOM updates with `DocumentFragment` + hoisted `Intl.DateTimeFormat`, and simplified `service-worker.js` `cacheFirst` to a single `caches.match()` lookup.

## Measured Results (Playwright + Chromium CDP)

| Profile | FCP | LCP | CLS | TBT | `domInteractive` | `domContentLoaded` | External Blocking Resources |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Desktop Baseline | 724 ms | 1,244 ms | 0.0513 | 0 ms | 690 ms | 698 ms | 3 (`font-awesome`, `Poppins`, `leaflet.css`) |
| Desktop After | 228 ms | 272 ms | 0.0167 | 0 ms | 33 ms | 172 ms | 0 |
| Mobile Baseline (4x CPU, Slow 4G) | 3,044 ms | 4,156 ms | 0.0007 | 224 ms | 3,184 ms | 3,202 ms | 3 (`font-awesome`, `Poppins`, `leaflet.css`) |
| Mobile Warm SW After (4x CPU, Slow 4G) | 280 ms | 968 ms | 0.0452 | 468 ms | 254 ms | 378 ms | 0 |

