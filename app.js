// app.js - Main Application Logic for WeatherWise

// Every weather-related request (current weather, forecast, geocoding, chatbot)
// goes through WeatherApiClient (apiClient.js), which applies AbortController
// timeouts, response.ok checks, safe HTTP error mapping, payload validation and
// localized user-facing messages. No API keys live in browser code.
const apiClient = window.WeatherApiClient;
if (!apiClient) {
    throw new Error('Weather API client failed to load. Check that apiClient.js is included before app.js.');
}

// Global State
let currentCity = 'London';
let currentLat = 51.5074;
let currentLon = -0.1278;
let currentLang = 'en';
// Theme is owned by ThemeModule (single source of truth). currentTheme mirrors
// the resolved theme for the lifetime of the page.
let currentTheme = 'light';
let weatherData = null;
let forecastData = null;
let lastWeatherUpdate = null;
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();
let voiceMode = false;
let routeMode = false;
let routeLayer = null;
let highlightedSuggestionIndex = -1;
let currentSuggestions = [];
let recentSearches = [];
let chatRequestInProgress = false;
let chatAbortController = null;
let activeWeatherRequestId = 0;
let activeWeatherController = null;
let activeSearchQuery = '';
let searchDebounceTimer = null;
let eventListenersInitialized = false;
let authObserverInitialized = false;
let firebaseSdkPromise = null;
let citiesDbPromise = null;
let lastStatusError = null;
let firebaseAuth;
let authState = WeatherWiseAuthState.initialState;
const MAX_RECENT_SEARCHES = 5;
const SEARCH_DEBOUNCE_MS = 150;
const GEOCODE_CACHE_TTL_MS = 10 * 60 * 1000;
const WEATHER_CACHE_TTL_MS = 60 * 1000;
const ONLINE_REFRESH_MIN_AGE_MS = 15 * 1000;
const MAX_MEMORY_CACHE_ENTRIES = 25;
const geocodeMemoryCache = new Map();
const weatherMemoryCache = new Map();
const monthlyMemoryCache = new Map();
let monthlyWeatherData = null;
let activeMonthlyRequestId = 0;
const GEOCODE_STORAGE_KEY = 'weatherwise_geocode_cache_v1';

let cachedLangCode = null;
const WEATHER_CACHE_STORAGE_KEY = 'weatherwise_last_forecast_v1';
const OFFLINE_WEATHER_ICON_FALLBACK = './icons/icon-192.svg';
const FIREBASE_APP_CDN = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js';
const FIREBASE_AUTH_CDN = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js';

// DOM Elements
const elements = {
    citySearch: document.getElementById('citySearch'),
    searchBtn: document.getElementById('searchBtn'),
    voiceSearchBtn: document.getElementById('voiceSearchBtn'),
    locationBtn: document.getElementById('locationBtn'),
    languageSelect: document.getElementById('languageSelect'),
    themeToggle: document.getElementById('themeToggle'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    dataStatusBanner: document.getElementById('dataStatusBanner'),
    toastContainer: document.getElementById('toastContainer'),
    suggestionsContainer: document.getElementById('suggestionsContainer'),
    suggestionsList: document.getElementById('suggestionsList'),
    
    // Current Weather
    cityName: document.getElementById('cityName'),
    currentDate: document.getElementById('currentDate'),
    weatherIcon: document.getElementById('weatherIcon'),
    currentTemp: document.getElementById('currentTemp'),
    weatherDescription: document.getElementById('weatherDescription'),
    feelsLike: document.getElementById('feelsLike'),
    humidity: document.getElementById('humidity'),
    windSpeed: document.getElementById('windSpeed'),
    visibility: document.getElementById('visibility'),
    pressure: document.getElementById('pressure'),
    uvIndex: document.getElementById('uvIndex'),
    sunrise: document.getElementById('sunrise'),
    sunset: document.getElementById('sunset'),
    moonPhase: document.getElementById('moonPhase'),
    moonIllumination: document.getElementById('moonIllumination'),
    moonIllumArc: document.getElementById('moonIllumArc'),
    daylightDuration: document.getElementById('daylightDuration'),
    
    // Forecasts
    weeklyForecast: document.getElementById('weeklyForecast'),
    hourlyForecast: document.getElementById('hourlyForecast'),
    monthlyCalendar: document.getElementById('monthlyCalendar'),
    currentMonth: document.getElementById('currentMonth'),
    prevMonth: document.getElementById('prevMonth'),
    nextMonth: document.getElementById('nextMonth'),
    
    // Monthly Stats
    avgHighTemp: document.getElementById('avgHighTemp'),
    avgLowTemp: document.getElementById('avgLowTemp'),
    rainyDays: document.getElementById('rainyDays'),
    sunnyDays: document.getElementById('sunnyDays'),
    
    // AI Prediction
    extendedForecast: document.getElementById('extendedForecast'),
    forecastConfidence: document.getElementById('forecastConfidence'),
    weatherTrends: document.getElementById('weatherTrends'),
    weatherAlerts: document.getElementById('weatherAlerts'),
    aiRecommendations: document.getElementById('aiRecommendations'),
    
    // Chatbot
    chatbotToggle: document.getElementById('chatbotToggle'),
    chatbotWindow: document.getElementById('chatbotWindow'),
    closeChatbot: document.getElementById('closeChatbot'),
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    sendChatBtn: document.getElementById('sendChatBtn'),
    voiceChatBtn: document.getElementById('voiceChatBtn'),
    voiceModeBtn: document.getElementById('voiceModeBtn'),
    chatBadge: document.getElementById('chatBadge'),
    
    // Voice
    voiceOverlay: document.getElementById('voiceOverlay'),
    voiceStatus: document.getElementById('voiceStatus'),
    voiceTranscript: document.getElementById('voiceTranscript'),
    closeVoice: document.getElementById('closeVoice'),

    // RouteReady
    openRouteBtn: document.getElementById('openRouteBtn'),
    routeOverlay: document.getElementById('routeOverlay'),
    routeOverlayClose: document.getElementById('routeOverlayClose'),
    routeStart: document.getElementById('routeStart'),
    routeEnd: document.getElementById('routeEnd'),
    routeTime: document.getElementById('routeTime'),
    routeMode: document.getElementById('routeMode'),
    routeStartBtn: document.getElementById('routeStartBtn'),
    routeVoiceBtn: document.getElementById('routeVoiceBtn'),
    routeSamplingBadge: document.getElementById('routeSamplingBadge'),
    routeWindows: document.getElementById('routeWindows'),
    routeResults: document.getElementById('routeResults'),
    routeRecTitle: document.getElementById('routeRecTitle'),
    routeRecBody: document.getElementById('routeRecBody'),
    routeSpeakBtn: document.getElementById('routeSpeakBtn'),
    routeTimeline: document.getElementById('routeTimeline'),
    routeMapContainer: document.getElementById('routeMapContainer')
};

// Initialize Application
if (typeof window !== 'undefined' && window.WEATHERWISE_CONFIG?.firebase && !window.firebase) {
    ensureFirebaseLoaded().catch(() => {});
}
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
});

function scheduleWeatherMapInit() {
    if (typeof initWeatherMap !== 'function') return;
    const mapContainer = document.getElementById('weatherMapContainer');
    let triggered = false;
    const triggerInit = () => {
        if (triggered) return;
        triggered = true;
        initWeatherMap();
    };

    if (mapContainer && typeof IntersectionObserver === 'function') {
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting)) {
                observer.disconnect();
                triggerInit();
            }
        }, { rootMargin: '250px' });
        observer.observe(mapContainer);
    }

    // Trigger map initialization once the container is near the viewport or after initial paint.
    setTimeout(triggerInit, 550);
}

function ensureCitiesLoaded() {
    if (typeof searchCities === 'function') {
        return Promise.resolve();
    }
    if (citiesDbPromise) return citiesDbPromise;
    citiesDbPromise = loadExternalScriptOnce('cities.js').catch(error => {
        citiesDbPromise = null;
        throw error;
    });
    return citiesDbPromise;
}

function initializeApp() {
    // Check user authentication state early so auth controls are ready immediately
    checkUserAuth();

    // Load saved preferences
    loadPreferences();
    
    // Load recent searches
    loadRecentSearches();

    // Apply theme and language before rendering cached weather
    applyTheme();
    applyLanguage();

    // Restore last successful forecast for instant/offline viewing
    restoreLastWeatherCache();
    
    // Set up event listeners
    setupEventListeners();
    
    // Lazy-initialize weather map after initial render
    scheduleWeatherMapInit();
    
    // Load default or last viewed city weather immediately (no loading screen)
    fetchWeatherData(currentLat, currentLon, { cityName: currentCity });
}

// ==========================================
// Preferences Management
// ==========================================

function loadPreferences() {
    const savedLang = localStorage.getItem('weatherwise_lang');
    const savedTheme = localStorage.getItem('weatherwise_theme');
    const savedCity = localStorage.getItem('weatherwise_city');
    
    if (savedLang) {
        currentLang = savedLang;
        elements.languageSelect.value = savedLang;
    }
    
    if (savedTheme) {
        currentTheme = ThemeModule.resolveTheme(savedTheme);
    } else {
        // No saved preference: respect the system color-scheme, falling back
        // to the default ('light') theme.
        currentTheme = ThemeModule.resolveTheme(null);
    }
    
    if (savedCity) {
        currentCity = savedCity;
    }

    // Persist geocode cache across page loads to avoid repeated API calls
    loadGeocodeCache();
}

function savePreferences() {
    localStorage.setItem('weatherwise_lang', currentLang);
    localStorage.setItem('weatherwise_theme', currentTheme);
    localStorage.setItem('weatherwise_city', currentCity);
}

// ==========================================
// User Authentication Management
// ==========================================

function loadExternalScriptOnce(src, ordered = false) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing) {
            if (existing.dataset.loaded === 'true') {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', reject, { once: true });
            return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = !ordered;
        script.onload = () => {
            script.dataset.loaded = 'true';
            resolve();
        };
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

function ensureFirebaseLoaded() {
    if (window.firebase) return Promise.resolve(window.firebase);
    if (firebaseSdkPromise) return firebaseSdkPromise;
    firebaseSdkPromise = Promise.all([
        loadExternalScriptOnce(FIREBASE_APP_CDN, true),
        loadExternalScriptOnce(FIREBASE_AUTH_CDN, true)
    ])
        .then(() => window.firebase)
        .catch(error => {
            firebaseSdkPromise = null;
            throw error;
        });
    return firebaseSdkPromise;
}

async function checkUserAuth() {
    const firebaseConfig = window.WEATHERWISE_CONFIG?.firebase;
    if (!firebaseConfig) {
        updateAuthUI(null);
        return;
    }
    try {
        await ensureFirebaseLoaded();
        if (!window.firebase) {
            updateAuthUI(null);
            return;
        }
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
        firebaseAuth = firebase.auth();
        if (authObserverInitialized) return;
        authObserverInitialized = true;
        firebaseAuth.onAuthStateChanged(user => {
            authState = WeatherWiseAuthState.reduceAuthState(authState, user
                ? { type: 'AUTHENTICATED', user }
                : { type: 'UNAUTHENTICATED' });
            updateAuthUI(WeatherWiseAuthState.isAuthenticated(authState) ? user : null);
        }, () => {
            authState = WeatherWiseAuthState.reduceAuthState(authState, { type: 'AUTH_ERROR' });
            updateAuthUI(null);
        });
    } catch (error) {
        updateAuthUI(null);
    }
}

function updateAuthUI(user) {
    const userDisplayName = document.getElementById('userDisplayName');
    const loginBtn = document.getElementById('loginBtn');
    const signupBtn = document.getElementById('signupBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const userAvatarBtn = document.getElementById('userAvatarBtn');
    
    if (user) {
        // User is logged in
        if (userDisplayName) {
            userDisplayName.textContent = user.displayName || user.email || 'User';
        }
        if (loginBtn) loginBtn.style.display = 'none';
        if (signupBtn) signupBtn.style.display = 'none';
        if (logoutBtn) logoutBtn.style.display = 'flex';
        
        // Update avatar icon
        if (userAvatarBtn) {
            const initial = document.createElement('span');
            initial.className = 'user-initial';
            initial.textContent = (user.displayName || user.email || 'U').charAt(0).toUpperCase();
            userAvatarBtn.replaceChildren(initial);
            userAvatarBtn.style.background = 'var(--accent-gradient)';
            userAvatarBtn.style.color = 'white';
            userAvatarBtn.style.fontWeight = '600';
        }
        
        // If user has default city, use it
    } else {
        // User is not logged in
        if (userDisplayName) {
            userDisplayName.textContent = 'Guest';
        }
        if (loginBtn) loginBtn.style.display = 'flex';
        if (signupBtn) signupBtn.style.display = 'flex';
        if (logoutBtn) logoutBtn.style.display = 'none';
    }
}

async function handleLogout() {
    if (!firebaseAuth && window.WEATHERWISE_CONFIG?.firebase) {
        await checkUserAuth();
    }
    if (!firebaseAuth) return;
    try {
        await firebaseAuth.signOut();
        recentSearches = [];
        localStorage.removeItem('recentSearches');
        showToast(translations[currentLang].logoutSuccess || 'Logged out successfully!', 'success');
    } catch (error) {
        showToast('Unable to log out right now. Please try again.', 'error');
    }
}

// ==========================================
// Theme Management
// ==========================================

function applyTheme() {
    document.documentElement.setAttribute('data-theme', currentTheme);
    const icon = elements.themeToggle.querySelector('i');
    icon.className = currentTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
}

function toggleTheme() {
    currentTheme = ThemeModule.toggle(currentTheme);
    applyTheme();
    savePreferences();
    // Map tiles are synced automatically via the theme MutationObserver
    // in weatherMap.js (watches data-theme on document.documentElement).
}

// ==========================================
// Language Management
// ==========================================

function applyLanguage() {
    // Resolve the active translation bundle; every known key is guaranteed to
    // exist in every language (English inheritance fills gaps), and
    // getTranslation() adds the universal fallback: language → English → key.
    
    // Update all translatable elements
    document.querySelectorAll('[data-translate]').forEach(el => {
        const key = el.getAttribute('data-translate');
        const value = typeof getTranslation === 'function'
            ? getTranslation(key, currentLang)
            : (translations[currentLang] || {})[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') {
            el.textContent = value;
        }
    });
    
    // Update placeholders
    document.querySelectorAll('[data-translate-placeholder]').forEach(el => {
        const key = el.getAttribute('data-translate-placeholder');
        const value = typeof getTranslation === 'function'
            ? getTranslation(key, currentLang)
            : (translations[currentLang] || {})[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') {
            el.placeholder = value;
        }
    });
    
    // Update HTML lang attribute
    document.documentElement.lang = currentLang;
    
    // Handle RTL languages
    if (currentLang === 'ar') {
        document.documentElement.dir = 'rtl';
    } else {
        document.documentElement.dir = 'ltr';
    }
    
    // Announce language change to screen readers
    const langName = document.querySelector(`#languageSelect option[value="${currentLang}"]`)?.textContent || currentLang;
    announceToScreenReader(`Language changed to ${langName}`, 'polite');
    
    // Update weather map translations (layer buttons and legend)
    if (typeof updateMapTranslations === 'function') {
        updateMapTranslations();
    }

    if (elements.dataStatusBanner && !elements.dataStatusBanner.hidden) {
        renderDataStatus(lastStatusError);
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('weatherwise:languagechange', { detail: { lang: currentLang } }));
    }
}

function changeLanguage(lang) {
    const previousApiLang = typeof getOwmLangCode === 'function' ? getOwmLangCode(currentLang) : currentLang;
    const nextApiLang = typeof getOwmLangCode === 'function' ? getOwmLangCode(lang) : lang;

    currentLang = lang;
    invalidateLangCodeCache();
    applyLanguage();
    savePreferences();

    if (weatherData && forecastData) {
        updateCurrentWeather();
        updateHourlyForecast();
        updateWeeklyForecast();
        updateMonthlyCalendar();
        updateAIPrediction();
    }

    const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    const hasFreshCompatibleData = previousApiLang === nextApiLang && weatherData && !lastStatusError;
    if (!isOfflineNow && !hasFreshCompatibleData && currentLat != null && currentLon != null) {
        fetchWeatherData(currentLat, currentLon, { cityName: currentCity });
    }
}

// ==========================================
// Event Listeners
// ==========================================

function setupEventListeners() {
    if (eventListenersInitialized) return;
    eventListenersInitialized = true;

    // Search
    elements.searchBtn.addEventListener('click', handleSearch);

    // Autocomplete suggestions & Enter search (single keydown handler avoids duplicate keypress work)
    elements.citySearch.addEventListener('input', handleSearchInput);
    elements.citySearch.addEventListener('keydown', handleSearchKeydown);
    elements.citySearch.addEventListener('focus', () => {
        ensureCitiesLoaded().catch(() => {});
        const query = elements.citySearch.value.trim();
        if (query.length >= 2) {
            showSuggestions(query);
        } else if (recentSearches.length > 0) {
            showSuggestions('');
        }
    });
    
    // Close suggestions when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-input-wrapper')) {
            hideSuggestions();
        }
    });
    
    // Location
    elements.locationBtn.addEventListener('click', getUserLocation);
    
    // Voice Search
    elements.voiceSearchBtn.addEventListener('click', startVoiceSearch);
    
    // Theme Toggle
    elements.themeToggle.addEventListener('click', toggleTheme);
    
    // Language Select
    elements.languageSelect.addEventListener('change', (e) => {
        changeLanguage(e.target.value);
    });

    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', handleLogout);
    }
    
    // Monthly Navigation
    elements.prevMonth.addEventListener('click', () => navigateMonth(-1));
    elements.nextMonth.addEventListener('click', () => navigateMonth(1));
    
    // Chatbot
    elements.chatbotToggle.addEventListener('click', toggleChatbot);
    elements.closeChatbot.addEventListener('click', closeChatbot);
    elements.sendChatBtn.addEventListener('click', sendChatMessage);
    elements.chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            sendChatMessage();
        }
    });
    elements.voiceChatBtn.addEventListener('click', startVoiceChat);
    elements.voiceModeBtn.addEventListener('click', toggleVoiceMode);

    // RouteReady
    if (elements.openRouteBtn) {
        elements.openRouteBtn.addEventListener('click', openRouteOverlay);
    }
    if (elements.routeStartBtn) {
        elements.routeStartBtn.addEventListener('click', startRoutePlanning);
    }
    if (elements.routeVoiceBtn) {
        elements.routeVoiceBtn.addEventListener('click', startRouteVoiceCommand);
    }
    if (elements.routeOverlayClose) {
        elements.routeOverlayClose.addEventListener('click', closeRouteOverlay);
    }
    if (elements.routeSpeakBtn) {
        elements.routeSpeakBtn.addEventListener('click', speakRouteSummary);
    }
    if (elements.routeOverlay) {
        elements.routeOverlay.addEventListener('click', (e) => {
            if (e.target === elements.routeOverlay) closeRouteOverlay();
        });
    }
    
    // Quick Questions
    document.querySelectorAll('.quick-q').forEach(btn => {
        btn.addEventListener('click', () => {
            if (chatRequestInProgress) return;
            const question = btn.getAttribute('data-question');
            elements.chatInput.value = question;
            sendChatMessage();
        });
    });
    
    // Voice Overlay
    elements.closeVoice.addEventListener('click', closeVoiceOverlay);

    // Global Escape key: close voice overlay, chatbot window, and route planner
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (elements.voiceOverlay.classList.contains('active')) {
                closeVoiceOverlay();
            }
            if (elements.chatbotWindow.classList.contains('active')) {
                closeChatbot();
            }
            if (elements.routeOverlay && elements.routeOverlay.classList.contains('active')) {
                closeRouteOverlay();
            }
        }
    });

    // Connectivity: surface offline state and auto-refresh when back online.
    window.addEventListener('offline', () => {
        renderDataStatus({ code: 'OFFLINE' });
        showToast(apiClient.getLocalizedMessage('OFFLINE', currentLang), 'error');
    });
    window.addEventListener('online', () => {
        showToast(apiClient.getLocalizedMessage('RECONNECTED', currentLang), 'success');
        const isFresh = !lastStatusError && weatherData && lastWeatherUpdate
            && (Date.now() - lastWeatherUpdate.getTime() < ONLINE_REFRESH_MIN_AGE_MS);
        if (!isFresh && currentLat != null && currentLon != null) {
            fetchWeatherData(currentLat, currentLon, { cityName: currentCity, force: true });
        }
    });
}

// ==========================================
// API Functions
// ==========================================

// Country name to code mapping
const countryNameToCode = {
    'india': 'IN', 'usa': 'US', 'united states': 'US', 'america': 'US',
    'uk': 'GB', 'united kingdom': 'GB', 'england': 'GB', 'britain': 'GB',
    'canada': 'CA', 'australia': 'AU', 'germany': 'DE', 'france': 'FR',
    'italy': 'IT', 'spain': 'ES', 'japan': 'JP', 'china': 'CN',
    'brazil': 'BR', 'russia': 'RU', 'mexico': 'MX', 'south korea': 'KR',
    'netherlands': 'NL', 'switzerland': 'CH', 'sweden': 'SE', 'norway': 'NO',
    'denmark': 'DK', 'finland': 'FI', 'ireland': 'IE', 'new zealand': 'NZ',
    'singapore': 'SG', 'malaysia': 'MY', 'thailand': 'TH', 'indonesia': 'ID',
    'philippines': 'PH', 'vietnam': 'VN', 'pakistan': 'PK', 'bangladesh': 'BD',
    'sri lanka': 'LK', 'nepal': 'NP', 'uae': 'AE', 'united arab emirates': 'AE',
    'saudi arabia': 'SA', 'egypt': 'EG', 'south africa': 'ZA', 'nigeria': 'NG',
    'kenya': 'KE', 'argentina': 'AR', 'chile': 'CL', 'colombia': 'CO',
    'peru': 'PE', 'poland': 'PL', 'ukraine': 'UA', 'turkey': 'TR',
    'greece': 'GR', 'portugal': 'PT', 'belgium': 'BE', 'austria': 'AT',
    'czech republic': 'CZ', 'hungary': 'HU', 'israel': 'IL', 'qatar': 'QA'
};

function normalizeSearchQuery(query) {
    // Check if query contains a comma (city, country format)
    if (query.includes(',')) {
        const parts = query.split(',').map(p => p.trim());
        const city = parts[0];
        const countryPart = parts[parts.length - 1].toLowerCase();
        
        // Convert country name to code if needed
        const countryCode = countryNameToCode[countryPart] || countryPart.toUpperCase();
        
        return `${city},${countryCode}`;
    }
    return query;
}

function setBoundedCacheEntry(cacheMap, key, value) {
    if (cacheMap.size >= MAX_MEMORY_CACHE_ENTRIES && !cacheMap.has(key)) {
        const oldestKey = cacheMap.keys().next().value;
        if (oldestKey !== undefined) cacheMap.delete(oldestKey);
    }
    cacheMap.set(key, value);
}

function getFreshCacheEntry(cacheMap, key, ttlMs) {
    const entry = cacheMap.get(key);
    if (!entry) return null;
    if (Date.now() - entry.cachedAt > ttlMs) {
        cacheMap.delete(key);
        return null;
    }
    return entry.value;
}

function loadGeocodeCache() {
    try {
        const raw = localStorage.getItem(GEOCODE_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        for (const [key, value] of Object.entries(parsed)) {
            if (value && typeof value === 'object' && value.cachedAt && value.value) {
                if (Date.now() - value.cachedAt <= GEOCODE_CACHE_TTL_MS) {
                    geocodeMemoryCache.set(key, value);
                }
            }
        }
    } catch (error) {
        // Ignore cache load errors; memory cache starts empty.
    }
}

function saveGeocodeCache() {
    try {
        const payload = {};
        for (const [key, value] of geocodeMemoryCache.entries()) {
            if (value && typeof value === 'object' && value.cachedAt && value.value) {
                if (Date.now() - value.cachedAt <= GEOCODE_CACHE_TTL_MS) {
                    payload[key] = value;
                }
            }
        }
        localStorage.setItem(GEOCODE_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
        // Ignore storage errors; geocode cache remains memory-only.
    }
}

async function searchCity(cityName, options = {}) {
    // Normalize the search query
    const normalizedQuery = normalizeSearchQuery(cityName);
    const cacheKey = normalizedQuery.toLowerCase();
    if (!options.force) {
        const cachedPlace = getFreshCacheEntry(geocodeMemoryCache, cacheKey, GEOCODE_CACHE_TTL_MS);
        if (cachedPlace) return cachedPlace;
    }

    let place;
    try {
        place = await apiClient.geocodeCity(normalizedQuery, options);
    } catch (error) {
        // Retry with just the city name when a "city, country" query found nothing
        const cityOnly = cityName.split(',')[0].trim();
        if (error.code === 'NOT_FOUND' && cityOnly && cityOnly.toLowerCase() !== normalizedQuery.toLowerCase()) {
            place = await apiClient.geocodeCity(cityOnly, options);
        } else {
            throw error;
        }
    }

    setBoundedCacheEntry(geocodeMemoryCache, cacheKey, { cachedAt: Date.now(), value: place });
    // Debounced persist to localStorage; avoid writing on every keystroke-driven search.
    clearTimeout(window._geocodeSaveTimer);
    window._geocodeSaveTimer = setTimeout(saveGeocodeCache, 1000);
    return place;
}

function startWeatherRequest() {
    activeWeatherRequestId += 1;
    if (activeWeatherController) {
        activeWeatherController.abort();
    }
    activeWeatherController = typeof AbortController === 'function' ? new AbortController() : null;
    return {
        requestId: activeWeatherRequestId,
        signal: activeWeatherController ? activeWeatherController.signal : undefined
    };
}

function sanitizeCurrentWeatherForCache(data) {
    if (!data || typeof data !== 'object') return null;
    return {
        name: typeof data.name === 'string' ? data.name : '',
        sys: {
            country: data.sys?.country || '',
            sunrise: Number(data.sys?.sunrise),
            sunset: Number(data.sys?.sunset)
        },
        main: {
            temp: Number(data.main?.temp),
            feels_like: Number(data.main?.feels_like),
            humidity: Number(data.main?.humidity),
            pressure: Number(data.main?.pressure)
        },
        wind: {
            speed: Number(data.wind?.speed)
        },
        visibility: Number(data.visibility),
        clouds: {
            all: Number(data.clouds?.all)
        },
        weather: Array.isArray(data.weather) && data.weather[0]
            ? [{
                id: data.weather[0].id,
                main: String(data.weather[0].main || ''),
                description: String(data.weather[0].description || ''),
                icon: String(data.weather[0].icon || '01d')
            }]
            : []
    };
}

function sanitizeForecastForCache(data) {
    if (!data || !Array.isArray(data.list)) return null;
    return {
        list: data.list.map(item => ({
            dt: Number(item.dt),
            pop: Number.isFinite(Number(item.pop)) ? Number(item.pop) : undefined,
            main: {
                temp: Number(item.main?.temp)
            },
            weather: Array.isArray(item.weather) && item.weather[0]
                ? [{
                    id: item.weather[0].id,
                    main: String(item.weather[0].main || ''),
                    description: String(item.weather[0].description || ''),
                    icon: String(item.weather[0].icon || '01d')
                }]
                : []
        }))
    };
}

function saveLastWeatherCache() {
    if (!weatherData || !forecastData || !lastWeatherUpdate) return;
    try {
        const sanitizedCurrent = sanitizeCurrentWeatherForCache(weatherData);
        const sanitizedForecast = sanitizeForecastForCache(forecastData);
        if (!sanitizedCurrent || !sanitizedForecast) return;

        // Store only public display weather data—never auth state, tokens, or API credentials.
        const payload = {
            city: currentCity,
            lat: currentLat,
            lon: currentLon,
            updatedAt: lastWeatherUpdate.toISOString(),
            current: sanitizedCurrent,
            forecast: sanitizedForecast
        };
        localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
        console.warn('Unable to persist last weather forecast:', error);
    }
}

function restoreLastWeatherCache() {
    try {
        const raw = localStorage.getItem(WEATHER_CACHE_STORAGE_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return false;

        const current = apiClient.validateCurrentWeather(parsed.current);
        const forecast = apiClient.validateForecast(parsed.forecast);
        const updatedAt = parsed.updatedAt ? new Date(parsed.updatedAt) : null;
        if (!updatedAt || Number.isNaN(updatedAt.getTime())) return false;

        weatherData = current;
        forecastData = forecast;
        lastWeatherUpdate = updatedAt;
        if (typeof parsed.city === 'string' && parsed.city.trim()) currentCity = parsed.city;
        if (Number.isFinite(Number(parsed.lat))) currentLat = Number(parsed.lat);
        if (Number.isFinite(Number(parsed.lon))) currentLon = Number(parsed.lon);

        updateCurrentWeather();
        updateHourlyForecast();
        updateWeeklyForecast();
        updateMonthlyCalendar();
        updateAIPrediction();

        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOfflineNow) {
            renderDataStatus({ code: 'OFFLINE' });
        }
        return true;
    } catch (error) {
        try {
            localStorage.removeItem(WEATHER_CACHE_STORAGE_KEY);
        } catch (storageError) {
            // Ignore storage cleanup failure.
        }
        return false;
    }
}

async function fetchWeatherData(lat, lon, options = {}) {
    const hasOwnRequest = Number.isInteger(options.requestId);
    const apiLang = typeof getOwmLangCode === 'function' ? getOwmLangCode(currentLang) : currentLang;
    const weatherCacheKey = `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}:${apiLang}`;

    if (!options.force && !lastStatusError) {
        const cachedBundle = getFreshCacheEntry(weatherMemoryCache, weatherCacheKey, WEATHER_CACHE_TTL_MS);
        if (cachedBundle) {
            currentLat = lat;
            currentLon = lon;
            if (typeof options.cityName === 'string' && options.cityName.trim()) {
                currentCity = options.cityName.trim();
            } else if (typeof cachedBundle.current.name === 'string' && cachedBundle.current.name.trim()) {
                currentCity = cachedBundle.current.name.trim();
            }
            weatherData = cachedBundle.current;
            forecastData = cachedBundle.forecast;
            lastWeatherUpdate = new Date(cachedBundle.fetchedAt);
            updateCurrentWeather();
            updateHourlyForecast();
            updateWeeklyForecast();
            updateMonthlyCalendar();
            updateAIPrediction();
            if (typeof window.focusMapOnLocation === 'function') {
                window.focusMapOnLocation(currentLat, currentLon, currentCity, cachedBundle.current.sys?.country || '');
            }
            hideDataStatus();
            return true;
        }
    }

    const requestContext = hasOwnRequest
        ? { requestId: options.requestId, signal: options.signal }
        : startWeatherRequest();
    const { requestId, signal } = requestContext;

    showLoading();

    try {
        // Both payloads are fetched and validated before any state is replaced,
        // so a failed or superseded refresh never destroys the last valid weather data.
        const { current, forecast } = await apiClient.getWeatherBundle(lat, lon, { lang: apiLang, signal });
        if (requestId !== activeWeatherRequestId || (signal && signal.aborted)) return false;

        const fetchedAt = Date.now();
        setBoundedCacheEntry(weatherMemoryCache, weatherCacheKey, {
            cachedAt: fetchedAt,
            value: { current, forecast, fetchedAt }
        });

        currentLat = lat;
        currentLon = lon;
        if (typeof options.cityName === 'string' && options.cityName.trim()) {
            currentCity = options.cityName.trim();
        } else if (typeof current.name === 'string' && current.name.trim()) {
            currentCity = current.name.trim();
        }

        weatherData = current;
        forecastData = forecast;
        lastWeatherUpdate = new Date(fetchedAt);
        saveLastWeatherCache();

        // Update UI
        updateCurrentWeather();
        updateHourlyForecast();
        updateWeeklyForecast();
        updateMonthlyCalendar();
        updateAIPrediction();
        loadMonthlyWeather(currentLat, currentLon, currentYear, currentMonth);

        if (typeof window.focusMapOnLocation === 'function') {
            window.focusMapOnLocation(currentLat, currentLon, currentCity, current.sys?.country || '');
        }

        hideDataStatus();
        return true;
    } catch (error) {
        if (requestId !== activeWeatherRequestId || error.code === 'ABORTED' || (signal && signal.aborted)) {
            return false;
        }
        console.error('Weather refresh failed:', error.code || error);
        showToast(apiClient.getErrorMessage(error, currentLang), 'error');
        renderDataStatus(error);
        if (!weatherData) {
            markWeatherUnavailable();
        }
        return false;
    } finally {
        if (requestId === activeWeatherRequestId) hideLoading();
    }
}

// ==========================================
// Stale / Offline Data Indicators
// ==========================================

function renderDataStatus(error) {
    const banner = elements.dataStatusBanner;
    if (!banner) return;

    lastStatusError = error || null;
    const offline = (error && error.code === 'OFFLINE')
        || (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (!weatherData) {
        if (offline || (error && error.code)) {
            banner.dataset.status = 'unavailable';
            banner.textContent = apiClient.getErrorMessage(
                error && error.code ? error : { code: 'OFFLINE' },
                currentLang
            );
            banner.hidden = false;
        } else {
            banner.hidden = true;
        }
        return;
    }

    const time = lastWeatherUpdate
        ? lastWeatherUpdate.toLocaleTimeString(getLangCode(), { hour: '2-digit', minute: '2-digit' })
        : '';

    if (offline) {
        banner.dataset.status = 'offline';
        const offlineText = apiClient.getLocalizedMessage('OFFLINE_DATA', currentLang);
        banner.textContent = time ? `${offlineText} (${time})` : offlineText;
    } else {
        banner.dataset.status = 'stale';
        banner.textContent = apiClient.getLocalizedMessage('STALE_DATA', currentLang, { time });
    }
    banner.hidden = false;
}

function hideDataStatus() {
    lastStatusError = null;
    const banner = elements.dataStatusBanner;
    if (banner) {
        banner.hidden = true;
        delete banner.dataset.status;
    }
}

function markWeatherUnavailable() {
    if (weatherData || !elements.cityName) return;
    const displayCity = typeof getCityName === 'function' ? getCityName(currentCity, currentLang) : currentCity;
    elements.cityName.textContent = displayCity;
    elements.currentTemp.textContent = '--°';
    elements.weatherDescription.textContent = '--';
    if (elements.weatherTrends) {
        elements.weatherTrends.textContent = apiClient.getLocalizedMessage(
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'OFFLINE' : 'NETWORK_ERROR',
            currentLang
        );
    }
}

// ==========================================
// UI Update Functions
// ==========================================

function updateCurrentWeather() {
    if (!weatherData) return;
    
    const t = translations[currentLang];
    
    // City name and date - Use the searched city name if available, otherwise use API response
    const displayCity = currentCity || weatherData.name;
    const translatedCity = getCityName(displayCity, currentLang);
    elements.cityName.textContent = `${translatedCity}, ${weatherData.sys.country}`;
    savePreferences();
    
    // Format date
    const now = new Date();
    const options = { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    };
    elements.currentDate.textContent = now.toLocaleDateString(getLangCode(), options);
    
    // Weather icon
    const iconCode = weatherData.weather[0].icon;
    elements.weatherIcon.onerror = () => {
        elements.weatherIcon.onerror = null;
        elements.weatherIcon.src = OFFLINE_WEATHER_ICON_FALLBACK;
    };
    elements.weatherIcon.src = `https://openweathermap.org/img/wn/${iconCode}@4x.png`;
    elements.weatherIcon.alt = weatherData.weather[0].description;
    
    // Temperature
    elements.currentTemp.textContent = `${Math.round(weatherData.main.temp)}°C`;
    
    // Translate weather description for unsupported languages
    let weatherDesc = weatherData.weather[0].description;
    if (typeof getWeatherDescription === 'function') {
        weatherDesc = getWeatherDescription(weatherDesc, currentLang);
    }
    elements.weatherDescription.textContent = weatherDesc;
    
    // Details
    elements.feelsLike.textContent = `${Math.round(weatherData.main.feels_like)}°C`;
    elements.humidity.textContent = `${weatherData.main.humidity}%`;
    elements.windSpeed.textContent = `${Math.round(weatherData.wind.speed * 3.6)} km/h`;
    elements.visibility.textContent = `${(weatherData.visibility / 1000).toFixed(1)} km`;
    elements.pressure.textContent = `${weatherData.main.pressure} hPa`;
    
    // UV Index (estimated based on conditions)
    const uvEstimate = estimateUVIndex(weatherData);
    elements.uvIndex.textContent = uvEstimate;
    
    // Sunrise/Sunset
    const sunriseTime = new Date(weatherData.sys.sunrise * 1000);
    const sunsetTime = new Date(weatherData.sys.sunset * 1000);
    elements.sunrise.textContent = sunriseTime.toLocaleTimeString(getLangCode(), { hour: '2-digit', minute: '2-digit' });
    elements.sunset.textContent = sunsetTime.toLocaleTimeString(getLangCode(), { hour: '2-digit', minute: '2-digit' });

    // Daylight duration
    if (elements.daylightDuration && Number.isFinite(weatherData.sys.sunrise) && Number.isFinite(weatherData.sys.sunset)) {
        const diffMin = Math.max(0, Math.round((weatherData.sys.sunset - weatherData.sys.sunrise) / 60));
        const hrs = Math.floor(diffMin / 60);
        const mins = diffMin % 60;
        elements.daylightDuration.textContent = `${hrs}h ${String(mins).padStart(2, '0')}m`;
    }

    // Moon phase & illumination (synodic lunar cycle calculation)
    updateMoonDetails(now);
}

function getMoonInfo(date = new Date()) {
    const SYNODIC_MONTH = 29.530588853;
    const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
    const daysSinceNew = (date.getTime() - KNOWN_NEW_MOON_MS) / 86400000;
    const cyclePos = ((daysSinceNew % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
    const fraction = cyclePos / SYNODIC_MONTH;
    const illumination = Math.round(((1 - Math.cos(2 * Math.PI * fraction)) / 2) * 100);

    let phase = 'New Moon';
    if (fraction < 0.03 || fraction >= 0.97) phase = 'New Moon';
    else if (fraction < 0.22) phase = 'Waxing Crescent';
    else if (fraction < 0.28) phase = 'First Quarter';
    else if (fraction < 0.47) phase = 'Waxing Gibbous';
    else if (fraction < 0.53) phase = 'Full Moon';
    else if (fraction < 0.72) phase = 'Waning Gibbous';
    else if (fraction < 0.78) phase = 'Last Quarter';
    else phase = 'Waning Crescent';

    return { phase, illumination, fraction };
}

function updateMoonDetails(date = new Date()) {
    const { phase, illumination } = getMoonInfo(date);
    if (elements.moonPhase) elements.moonPhase.textContent = phase;
    if (elements.moonIllumination) elements.moonIllumination.textContent = `${illumination}%`;
    if (elements.moonIllumArc) {
        const arcLength = 69;
        const offset = arcLength * (1 - illumination / 100);
        elements.moonIllumArc.setAttribute('stroke-dashoffset', offset.toFixed(1));
    }
}

function updateHourlyForecast() {
    if (!forecastData) return;
    
    const t = translations[currentLang];
    const timeFmt = new Intl.DateTimeFormat(getLangCode(), { hour: '2-digit', minute: '2-digit' });
    const fragment = document.createDocumentFragment();
    
    // Get next 24 hours (8 * 3-hour intervals)
    const hourlyItems = forecastData.list.slice(0, 8);
    
    hourlyItems.forEach((item, index) => {
        const time = new Date(item.dt * 1000);
        const isNow = index === 0;
        
        // Translate weather description for unsupported languages
        let hourlyDesc = item.weather[0].description;
        if (typeof getWeatherDescription === 'function') {
            hourlyDesc = getWeatherDescription(hourlyDesc, currentLang);
        }
        
        const hourlyItem = document.createElement('div');
        const hourLabel = isNow ? t.now : timeFmt.format(time);
        hourlyItem.className = `hourly-item ${isNow ? 'now' : ''}`;
        hourlyItem.setAttribute('role', 'listitem');
        hourlyItem.setAttribute('aria-label', `${hourLabel}: ${hourlyDesc}, ${Math.round(item.main.temp)}°`);
        hourlyItem.innerHTML = `
            <div class="hourly-time">${hourLabel}</div>
            <img class="hourly-icon" src="https://openweathermap.org/img/wn/${item.weather[0].icon}@2x.png" alt="${hourlyDesc}" width="40" height="40" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${OFFLINE_WEATHER_ICON_FALLBACK}'">
            <div class="hourly-temp">${Math.round(item.main.temp)}°</div>
        `;
        fragment.appendChild(hourlyItem);
    });
    elements.hourlyForecast.replaceChildren(fragment);
}

function updateWeeklyForecast() {
    if (!forecastData) return;
    
    const t = translations[currentLang];
    const fragment = document.createDocumentFragment();
    
    // Group forecast by day
    const dailyData = {};
    forecastData.list.forEach(item => {
        const date = new Date(item.dt * 1000).toDateString();
        if (!dailyData[date]) {
            dailyData[date] = {
                temps: [],
                icons: [],
                descriptions: [],
                date: new Date(item.dt * 1000)
            };
        }
        dailyData[date].temps.push(item.main.temp);
        dailyData[date].icons.push(item.weather[0].icon);
        dailyData[date].descriptions.push(item.weather[0].description);
    });
    
    // Get unique days
    const days = Object.values(dailyData).slice(0, 7);
    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

    days.forEach((day, index) => {
        const maxTemp = Math.round(Math.max(...day.temps));
        const minTemp = Math.round(Math.min(...day.temps));
        
        // Get most common icon
        const iconCounts = {};
        day.icons.forEach(icon => {
            iconCounts[icon] = (iconCounts[icon] || 0) + 1;
        });
        const mainIcon = Object.keys(iconCounts).reduce((a, b) => iconCounts[a] > iconCounts[b] ? a : b);
        
        const dayName = index === 0 ? t.today : t[dayNames[day.date.getDay()]];
        
        // Translate weather description for unsupported languages
        let forecastDesc = day.descriptions[0];
        if (typeof getWeatherDescription === 'function') {
            forecastDesc = getWeatherDescription(forecastDesc, currentLang);
        }
        
        const card = document.createElement('div');
        card.className = `forecast-card ${index === 0 ? 'today' : ''}`;
        card.setAttribute('role', 'listitem');
        card.setAttribute('aria-label', `${dayName}: ${forecastDesc}, high ${maxTemp}°, low ${minTemp}°`);
        card.innerHTML = `
            <div class="forecast-day">${dayName}</div>
            <div class="forecast-date">${day.date.getDate()}/${day.date.getMonth() + 1}</div>
            <img class="forecast-icon" src="https://openweathermap.org/img/wn/${mainIcon}@2x.png" alt="${forecastDesc}" width="50" height="50" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${OFFLINE_WEATHER_ICON_FALLBACK}'">
            <div class="forecast-temp">
                <span class="temp-high">${maxTemp}°</span>
                <span class="temp-low">${minTemp}°</span>
            </div>
            <div class="forecast-condition">${forecastDesc}</div>
        `;
        fragment.appendChild(card);
    });
    elements.weeklyForecast.replaceChildren(fragment);
}

function updateMonthlyCalendar() {
    const t = translations[currentLang];
    const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 
                        'july', 'august', 'september', 'october', 'november', 'december'];
    const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    
    // Update month display
    elements.currentMonth.textContent = `${t[monthNames[currentMonth]]} ${currentYear}`;
    
    const fragment = document.createDocumentFragment();
    
    // Add day headers
    dayNames.forEach(day => {
        const header = document.createElement('div');
        header.className = 'calendar-header';
        header.textContent = t[day];
        fragment.appendChild(header);
    });
    
    // Get first day of month and number of days
    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const today = new Date();
    const dateFmt = new Intl.DateTimeFormat(getLangCode(), { weekday: 'long', month: 'long', day: 'numeric' });
    
    // Add empty cells for days before first of month
    for (let i = 0; i < firstDay; i++) {
        const emptyDay = document.createElement('div');
        emptyDay.className = 'calendar-day empty';
        fragment.appendChild(emptyDay);
    }
    
    // Merge real Open-Meteo monthly history/forecast days first, then overlay
    // OpenWeatherMap's current/5-day forecast days so the calendar stays consistent.
    const forecastByDay = new Map();
    const summaryDays = [];
    if (monthlyWeatherData
        && monthlyWeatherData.year === currentYear
        && monthlyWeatherData.month === currentMonth + 1
        && Array.isArray(monthlyWeatherData.days)) {
        monthlyWeatherData.days.forEach(entry => {
            if (!entry || typeof entry.date !== 'string') return;
            const parts = entry.date.split('-').map(Number);
            if (parts.length !== 3) return;
            const entryDate = new Date(parts[0], parts[1] - 1, parts[2]);
            if (entryDate.getMonth() === currentMonth && entryDate.getFullYear() === currentYear) {
                forecastByDay.set(entryDate.toDateString(), {
                    date: entryDate,
                    high: Math.round(entry.high),
                    low: Math.round(entry.low),
                    description: entry.description || '',
                    icon: entry.icon || '03d',
                    category: entry.category || 'cloudy'
                });
            }
        });
    }
    if (typeof WeatherUtils !== 'undefined' && forecastData) {
        WeatherUtils.parseForecastData(forecastData).forEach(entry => {
            if (entry.date.getMonth() === currentMonth && entry.date.getFullYear() === currentYear) {
                const desc = (entry.description || '').toLowerCase();
                const category = /rain|drizzle|thunder|storm|shower/.test(desc)
                    ? 'rainy'
                    : /clear|sun/.test(desc)
                        ? 'sunny'
                        : 'cloudy';
                forecastByDay.set(entry.date.toDateString(), { ...entry, category });
            }
        });
    }
    if (weatherData && weatherData.main && Array.isArray(weatherData.weather) && weatherData.weather[0]) {
        const todayKey = today.toDateString();
        if (!forecastByDay.has(todayKey) && today.getMonth() === currentMonth && today.getFullYear() === currentYear) {
            const temp = Math.round(weatherData.main.temp);
            const desc = (weatherData.weather[0].description || '').toLowerCase();
            forecastByDay.set(todayKey, {
                date: today,
                high: temp,
                low: temp,
                description: weatherData.weather[0].description || '',
                icon: weatherData.weather[0].icon || '01d',
                category: /rain|drizzle|thunder|storm|shower/.test(desc) ? 'rainy' : /clear|sun/.test(desc) ? 'sunny' : 'cloudy'
            });
        }
    }
    forecastByDay.forEach(value => summaryDays.push(value));

    // Render available provider data for matching days and clean placeholders
    // (no empty <img> tags) for dates outside the forecast horizon.
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(currentYear, currentMonth, day);
        const dateKey = date.toDateString();
        const isToday = dateKey === today.toDateString();
        const dayData = forecastByDay.get(dateKey);

        const dayCell = document.createElement('div');
        dayCell.className = `calendar-day ${isToday ? 'today' : ''}${dayData ? '' : ' no-data'}`;
        dayCell.setAttribute(
            'aria-label',
            dayData
                ? `${dateFmt.format(date)}: ${dayData.description}, ${dayData.high}°/${dayData.low}°`
                : `${dateFmt.format(date)}: no forecast data`
        );

        const dayNumber = document.createElement('div');
        dayNumber.className = 'day-number';
        dayNumber.textContent = String(day);
        dayCell.appendChild(dayNumber);

        if (dayData) {
            const iconEl = document.createElement('img');
            iconEl.className = 'day-icon';
            iconEl.width = 25;
            iconEl.height = 25;
            iconEl.loading = 'lazy';
            iconEl.decoding = 'async';
            iconEl.alt = dayData.description || '';
            iconEl.onerror = () => {
                iconEl.onerror = null;
                iconEl.src = OFFLINE_WEATHER_ICON_FALLBACK;
            };
            iconEl.src = `https://openweathermap.org/img/wn/${dayData.icon}@2x.png`;
            dayCell.appendChild(iconEl);

            const tempEl = document.createElement('div');
            tempEl.className = 'day-temp';
            tempEl.textContent = `${dayData.high}° / ${dayData.low}°`;
            dayCell.appendChild(tempEl);
        } else {
            const tempEl = document.createElement('div');
            tempEl.className = 'day-temp';
            tempEl.textContent = '--';
            dayCell.appendChild(tempEl);
        }

        fragment.appendChild(dayCell);
    }

    elements.monthlyCalendar.replaceChildren(fragment);
    
    // Update monthly summary from real available days for this month
    updateMonthlySummary(summaryDays);
}

function updateMonthlySummary(days = []) {
    if (!Array.isArray(days) || days.length === 0) {
        elements.avgHighTemp.textContent = '--°';
        elements.avgLowTemp.textContent = '--°';
        elements.rainyDays.textContent = '--';
        elements.sunnyDays.textContent = '--';
        return;
    }

    const avgHigh = Math.round(days.reduce((sum, d) => sum + d.high, 0) / days.length);
    const avgLow = Math.round(days.reduce((sum, d) => sum + d.low, 0) / days.length);
    const rainyCount = days.filter(d => d.category === 'rainy').length;
    const sunnyCount = days.filter(d => d.category === 'sunny').length;

    elements.avgHighTemp.textContent = `${avgHigh}°`;
    elements.avgLowTemp.textContent = `${avgLow}°`;
    elements.rainyDays.textContent = String(rainyCount);
    elements.sunnyDays.textContent = String(sunnyCount);
}

async function loadMonthlyWeather(lat, lon, year, monthIndex) {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const month = monthIndex + 1;
    const cacheKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}:${year}-${month}`;
    const cached = getFreshCacheEntry(monthlyMemoryCache, cacheKey, GEOCODE_CACHE_TTL_MS);
    if (cached) {
        monthlyWeatherData = cached;
        if (currentYear === year && currentMonth === monthIndex) updateMonthlyCalendar();
        return;
    }

    const requestId = ++activeMonthlyRequestId;
    try {
        const result = await apiClient.getMonthlyWeather(lat, lon, year, month);
        if (requestId !== activeMonthlyRequestId) return;
        setBoundedCacheEntry(monthlyMemoryCache, cacheKey, { cachedAt: Date.now(), value: result });
        monthlyWeatherData = result;
        if (currentYear === year && currentMonth === monthIndex) {
            updateMonthlyCalendar();
        }
    } catch (error) {
        // Keep whatever forecast/current data is already displayed without disturbing the page.
        console.warn('Monthly weather unavailable:', error.code || error);
    }
}

function navigateMonth(direction) {
    currentMonth += direction;
    if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
    } else if (currentMonth < 0) {
        currentMonth = 11;
        currentYear--;
    }
    updateMonthlyCalendar();
    loadMonthlyWeather(currentLat, currentLon, currentYear, currentMonth);
}

// ==========================================
// AI Prediction Functions
// ==========================================

function updateAIPrediction() {
    updateForecastConfidence();
    if (!weatherData || !forecastData) return;
    
    // Render only provider forecast data; simulated dates are not forecasts.
    generateExtendedForecast();
    
    // Generate weather trends analysis
    generateWeatherTrends();
    
    // Generate weather alerts
    generateWeatherAlerts();
    
    // Generate recommendations
    generateRecommendations();
}

function updateForecastConfidence() {
    const confidence = WeatherUtils.getForecastConfidence(weatherData, forecastData);
    const container = elements.forecastConfidence;
    container.replaceChildren();
    container.dataset.confidenceLevel = confidence.level;

    const label = document.createElement('strong');
    label.className = 'forecast-confidence-label';
    label.textContent = confidence.label;
    container.appendChild(label);

    const explanation = document.createElement('p');
    explanation.textContent = confidence.message
        || 'This label reflects forecast-data completeness and consistency, not a probability that the forecast will be correct. Future weather is uncertain; it does not mean the AI is certain.';
    container.appendChild(explanation);

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'How confidence is assessed';
    details.appendChild(summary);

    const list = document.createElement('ul');
    confidence.factors.forEach(factor => {
        const item = document.createElement('li');
        item.textContent = `${factor.label}: ${factor.passed ? 'Met. ' : 'Not met. '}${factor.detail}`;
        list.appendChild(item);
    });
    details.appendChild(list);
    container.appendChild(details);
}

function generateExtendedForecast() {
    elements.extendedForecast.innerHTML = '';

    const days = WeatherUtils.parseForecastData(forecastData).slice(0, 5);
    if (!days.length) {
        const unavailable = document.createElement('p');
        unavailable.textContent = 'No forecast records are available.';
        elements.extendedForecast.appendChild(unavailable);
        return;
    }

    days.forEach(day => {
        const dayEl = document.createElement('div');
        dayEl.className = 'extended-day';
        const dateEl = document.createElement('div');
        dateEl.className = 'ext-date';
        dateEl.textContent = day.date.toLocaleDateString(currentLang, { weekday: 'short', day: 'numeric', month: 'short' });

        const iconEl = document.createElement('img');
        iconEl.className = 'ext-icon';
        iconEl.width = 40;
        iconEl.height = 40;
        iconEl.loading = 'lazy';
        iconEl.decoding = 'async';
        iconEl.onerror = () => {
            iconEl.onerror = null;
            iconEl.src = OFFLINE_WEATHER_ICON_FALLBACK;
        };
        iconEl.src = `https://openweathermap.org/img/wn/${day.icon}@2x.png`;
        iconEl.alt = day.description || 'Forecast';

        const temperatureEl = document.createElement('div');
        temperatureEl.className = 'ext-temp';
        temperatureEl.textContent = `${day.high}°/${day.low}°`;

        dayEl.append(dateEl, iconEl, temperatureEl);
        elements.extendedForecast.appendChild(dayEl);
    });
}

function generateWeatherTrends() {
    const t = translations[currentLang];
    const temp = weatherData.main.temp;
    const humidity = weatherData.main.humidity;
    const description = weatherData.weather[0].main.toLowerCase();
    
    let analysis = '';
    
    // Temperature trend
    if (temp > 30) {
        analysis += t.weatherHot + ' ';
    } else if (temp < 10) {
        analysis += t.weatherCold + ' ';
    } else {
        analysis += t.weatherGood + ' ';
    }
    
    // Precipitation trend
    if (description.includes('rain') || description.includes('drizzle')) {
        analysis += t.weatherRain;
    }
    
    // Add humidity info
    if (humidity > 80) {
        analysis += ` ${t.humidity}: ${humidity}% (High)`;
    }
    
    elements.weatherTrends.textContent = analysis || t.weatherGood;
}

function generateWeatherAlerts() {
    const t = translations[currentLang];
    const alerts = [];
    
    const temp = weatherData.main.temp;
    const wind = weatherData.wind.speed;
    const description = weatherData.weather[0].main.toLowerCase();
    
    // Temperature alerts
    if (temp > 35) {
        alerts.push({ type: 'danger', icon: 'fa-temperature-high', message: 'Extreme heat warning! Stay hydrated and avoid prolonged sun exposure.' });
    } else if (temp < 0) {
        alerts.push({ type: 'warning', icon: 'fa-temperature-low', message: 'Freezing temperatures! Watch out for ice and dress warmly.' });
    }
    
    // Wind alerts
    if (wind > 15) {
        alerts.push({ type: 'warning', icon: 'fa-wind', message: 'Strong winds expected. Secure loose objects outdoors.' });
    }
    
    // Storm alerts
    if (description.includes('thunder') || description.includes('storm')) {
        alerts.push({ type: 'danger', icon: 'fa-bolt', message: 'Thunderstorm warning! Stay indoors and away from windows.' });
    }
    
    // Rain alerts
    if (description.includes('rain') || description.includes('drizzle')) {
        alerts.push({ type: 'info', icon: 'fa-umbrella', message: 'Rain expected. Don\'t forget your umbrella!' });
    }
    
    if (alerts.length === 0) {
        elements.weatherAlerts.innerHTML = `<p>${t.noAlerts}</p>`;
    } else {
        elements.weatherAlerts.innerHTML = alerts.map(alert => `
            <div class="alert-item ${alert.type}">
                <i class="fas ${alert.icon}"></i>
                <span>${alert.message}</span>
            </div>
        `).join('');
    }
}

function generateRecommendations() {
    const t = translations[currentLang];
    const recommendations = [];
    
    const temp = weatherData.main.temp;
    const description = weatherData.weather[0].main.toLowerCase();
    const humidity = weatherData.main.humidity;
    
    // Clothing recommendations
    if (temp < 10) {
        recommendations.push({ icon: 'fa-jacket', message: t.wearCold });
    } else if (temp > 28) {
        recommendations.push({ icon: 'fa-shirt', message: t.wearHot });
    } else if (description.includes('rain')) {
        recommendations.push({ icon: 'fa-umbrella', message: t.wearRain });
    } else {
        recommendations.push({ icon: 'fa-shirt', message: t.wearMild });
    }
    
    // Activity recommendations
    if (temp >= 15 && temp <= 28 && !description.includes('rain')) {
        recommendations.push({ icon: 'fa-person-walking', message: t.outdoorActivities || 'Great weather for outdoor activities!' });
    }
    
    // Health recommendations
    if (temp > 30 || humidity > 80) {
        recommendations.push({ icon: 'fa-bottle-water', message: t.stayHydrated || 'Stay hydrated! Drink plenty of water.' });
    }
    
    // UV recommendations
    if (description.includes('clear') || description.includes('sun')) {
        recommendations.push({ icon: 'fa-sun', message: t.wearSunscreen || 'Don\'t forget sunscreen if going outdoors!' });
    }
    
    elements.aiRecommendations.innerHTML = recommendations.map(rec => `
        <div class="recommendation-item">
            <i class="fas ${rec.icon}"></i>
            <span>${rec.message}</span>
        </div>
    `).join('');
}

// ==========================================
// Search Functions
// ==========================================

async function handleSearch() {
    const query = elements.citySearch.value.trim();
    if (!query) return;

    clearTimeout(searchDebounceTimer);
    hideSuggestions();

    const normalizedKey = query.toLowerCase();
    if (activeSearchQuery && activeSearchQuery === normalizedKey && activeWeatherController && !activeWeatherController.signal.aborted) {
        return;
    }
    activeSearchQuery = normalizedKey;

    const { requestId, signal } = startWeatherRequest();
    elements.searchBtn.disabled = true;
    showLoading();
    try {
        const location = await searchCity(query, { signal });
        if (requestId !== activeWeatherRequestId || (signal && signal.aborted)) return;

        const refreshed = await fetchWeatherData(location.lat, location.lon, {
            requestId,
            signal,
            cityName: location.name
        });
        if (!refreshed || requestId !== activeWeatherRequestId) return;

        // Save to recent searches
        saveRecentSearch({
            name: location.name,
            country: location.country,
            lat: location.lat,
            lon: location.lon
        });
    } catch (error) {
        if (requestId !== activeWeatherRequestId || error.code === 'ABORTED' || (signal && signal.aborted)) return;
        console.error('City search failed:', error.code || error);
        showToast(apiClient.getErrorMessage(error, currentLang), 'error');
    } finally {
        if (requestId === activeWeatherRequestId) activeSearchQuery = '';
        // The search control is always re-enabled so a failed request
        // can never leave the UI permanently disabled.
        if (requestId === activeWeatherRequestId) elements.searchBtn.disabled = false;
        if (requestId === activeWeatherRequestId) hideLoading();
    }
}

// ==========================================
// Autocomplete Suggestions Functions
// ==========================================

function handleSearchInput(e) {
    const query = e.target.value.trim();
    clearTimeout(searchDebounceTimer);

    if (query.length >= 2) {
        searchDebounceTimer = setTimeout(() => {
            showSuggestions(query);
        }, SEARCH_DEBOUNCE_MS);
    } else if (query.length === 0 && recentSearches.length > 0) {
        showSuggestions('');
    } else {
        hideSuggestions();
    }
}

function handleSearchKeydown(e) {
    const isSuggestionsOpen = elements.suggestionsContainer.classList.contains('active');
    if (e.key === 'Enter') {
        e.preventDefault();
        if (isSuggestionsOpen && highlightedSuggestionIndex >= 0 && currentSuggestions[highlightedSuggestionIndex]) {
            selectSuggestion(currentSuggestions[highlightedSuggestionIndex]);
        } else {
            hideSuggestions();
            handleSearch();
        }
        return;
    }

    if (!isSuggestionsOpen) return;

    const items = elements.suggestionsList.querySelectorAll('.suggestion-item');

    switch (e.key) {
        case 'ArrowDown':
            e.preventDefault();
            highlightedSuggestionIndex = Math.min(highlightedSuggestionIndex + 1, items.length - 1);
            updateHighlight(items);
            break;

        case 'ArrowUp':
            e.preventDefault();
            highlightedSuggestionIndex = Math.max(highlightedSuggestionIndex - 1, 0);
            updateHighlight(items);
            break;

        case 'Escape':
            hideSuggestions();
            break;
    }
}

function updateHighlight(items) {
    items.forEach((item, index) => {
        if (index === highlightedSuggestionIndex) {
            item.classList.add('highlighted');
            item.scrollIntoView({ block: 'nearest' });
        } else {
            item.classList.remove('highlighted');
        }
    });
}

async function showSuggestions(query) {
    if (query.length >= 2 && typeof searchCities !== 'function') {
        try {
            await ensureCitiesLoaded();
        } catch (error) {
            return;
        }
        if (elements.citySearch.value.trim() !== query) return;
    }

    const results = typeof searchCities === 'function' ? searchCities(query) : [];
    currentSuggestions = results;
    highlightedSuggestionIndex = -1;
    
    let html = '';
    
    // Show recent searches if no query or short query
    if (query.length < 2 && recentSearches.length > 0) {
        html += `<li class="suggestions-header"><i class="fas fa-history"></i> Recent Searches</li>`;
        html += recentSearches.map((item, index) => `
            <li class="suggestion-item recent-item" data-recent-index="${index}">
                <i class="fas fa-history"></i>
                <div class="suggestion-text">
                    <span class="suggestion-main">${getCityName(item.name, currentLang)}</span>
                    <span class="suggestion-sub">${item.country}</span>
                </div>
                <button class="remove-recent" data-index="${index}" title="Remove">
                    <i class="fas fa-times"></i>
                </button>
            </li>
        `).join('');
        elements.suggestionsList.innerHTML = html;
        addRecentSearchHandlers();
        elements.suggestionsContainer.classList.add('active');
        return;
    }
    
    if (results.length === 0) {
        // Show recent searches even when no results found
        if (recentSearches.length > 0) {
            html += `<li class="no-suggestions">
                <i class="fas fa-search"></i>
                <span>No cities found for "${query}"</span>
            </li>`;
            html += `<li class="suggestions-header"><i class="fas fa-history"></i> Recent Searches</li>`;
            html += recentSearches.map((item, index) => `
                <li class="suggestion-item recent-item" data-recent-index="${index}">
                    <i class="fas fa-history"></i>
                    <div class="suggestion-text">
                        <span class="suggestion-main">${getCityName(item.name, currentLang)}</span>
                        <span class="suggestion-sub">${item.country}</span>
                    </div>
                    <button class="remove-recent" data-index="${index}" title="Remove">
                        <i class="fas fa-times"></i>
                    </button>
                </li>
            `).join('');
            elements.suggestionsList.innerHTML = html;
            addRecentSearchHandlers();
        } else {
            elements.suggestionsList.innerHTML = `
                <li class="no-suggestions">
                    <i class="fas fa-search"></i>
                    <span>No cities found. Try a different search.</span>
                </li>
            `;
        }
    } else {
        elements.suggestionsList.innerHTML = results.map((item, index) => {
            const parts = item.display.split(', ');
            const mainText = parts[0];
            const subText = parts.slice(1).join(', ');
            const icon = item.type === 'state' ? 'fa-map' : 'fa-city';
            
            return `
                <li class="suggestion-item" data-index="${index}">
                    <i class="fas ${icon}"></i>
                    <div class="suggestion-text">
                        <span class="suggestion-main">${highlightMatch(mainText, query)}</span>
                        <span class="suggestion-sub">${subText}</span>
                    </div>
                    <span class="suggestion-type">${item.type}</span>
                </li>
            `;
        }).join('');
        
        // Add click handlers to suggestion items
        elements.suggestionsList.querySelectorAll('.suggestion-item').forEach((item, index) => {
            item.addEventListener('click', () => {
                selectSuggestion(currentSuggestions[index]);
            });
            
            item.addEventListener('mouseenter', () => {
                highlightedSuggestionIndex = index;
                updateHighlight(elements.suggestionsList.querySelectorAll('.suggestion-item'));
            });
        });
    }
    
    elements.suggestionsContainer.classList.add('active');
}

function hideSuggestions() {
    elements.suggestionsContainer.classList.remove('active');
    highlightedSuggestionIndex = -1;
    currentSuggestions = [];
}

function selectSuggestion(suggestion) {
    elements.citySearch.value = suggestion.searchTerm;
    hideSuggestions();
    handleSearch();
}

function highlightMatch(text, query) {
    const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
    return text.replace(regex, '<strong>$1</strong>');
}

function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ==========================================
// Recent Searches Functions
// ==========================================

function loadRecentSearches() {
    try {
        const saved = localStorage.getItem('recentSearches');
        if (saved) {
            recentSearches = JSON.parse(saved);
        }
    } catch (e) {
        console.error('Error loading recent searches:', e);
        recentSearches = [];
    }
}

function saveRecentSearch(cityData) {
    // Check if already exists
    const existingIndex = recentSearches.findIndex(
        item => item.name.toLowerCase() === cityData.name.toLowerCase() && 
                item.country === cityData.country
    );
    
    // Remove if exists (to move to top)
    if (existingIndex !== -1) {
        recentSearches.splice(existingIndex, 1);
    }
    
    // Add to beginning
    recentSearches.unshift({
        name: cityData.name,
        country: cityData.country,
        lat: cityData.lat,
        lon: cityData.lon
    });
    
    // Keep only last MAX_RECENT_SEARCHES
    if (recentSearches.length > MAX_RECENT_SEARCHES) {
        recentSearches = recentSearches.slice(0, MAX_RECENT_SEARCHES);
    }
    
    // Save to localStorage
    try {
        localStorage.setItem('recentSearches', JSON.stringify(recentSearches));
    } catch (e) {
        console.error('Error saving recent searches:', e);
    }
}

function removeRecentSearch(index) {
    recentSearches.splice(index, 1);
    try {
        localStorage.setItem('recentSearches', JSON.stringify(recentSearches));
    } catch (e) {
        console.error('Error saving recent searches:', e);
    }
    // Refresh suggestions
    showSuggestions(elements.citySearch.value.trim());
}

function addRecentSearchHandlers() {
    // Use event delegation instead of attaching listeners to every item.
    // Prevents duplicate listener accumulation on repeated showSuggestions() calls.
    const list = elements.suggestionsList;
    if (list.dataset.handlersAttached === 'true') return;
    list.dataset.handlersAttached = 'true';

    list.addEventListener('click', async (e) => {
        const removeBtn = e.target.closest('.remove-recent');
        if (removeBtn) {
            removeBtn.stopPropagation ? removeBtn.stopPropagation() : null;
            e.stopPropagation();
            const index = parseInt(removeBtn.dataset.index);
            removeRecentSearch(index);
            return;
        }

        const item = e.target.closest('.recent-item');
        if (!item) return;

        const index = parseInt(item.dataset.recentIndex);
        const recentCity = recentSearches[index];
        if (recentCity) {
            elements.citySearch.value = recentCity.name;
            hideSuggestions();
            await fetchWeatherData(recentCity.lat, recentCity.lon, { cityName: recentCity.name });
        }
    });
}

function getUserLocation() {
    if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const latitude = position.coords.latitude;
                const longitude = position.coords.longitude;
                const refreshed = await fetchWeatherData(latitude, longitude);
                if (refreshed) {
                    showToast(translations[currentLang].successLocation, 'success');
                }
            },
            (error) => {
                // Silently fail - user can search manually
            },
            { timeout: 10000 }
        );
    }
}

// ==========================================
// Voice Recognition & Speech Output Functions
// ==========================================
// All voice functionality is centralized in voice.js (VoiceModule).
// app.js wires UI events to VoiceController and manages visual states.

let voiceController = null;

function initVoiceController() {
    if (voiceController) return true;
    if (typeof VoiceModule === 'undefined' || !VoiceModule) {
        return false;
    }
    voiceController = new VoiceModule.VoiceController({
        onResult: (transcript, isFinal) => {
            elements.voiceTranscript.textContent = transcript;
            if (isFinal) {
                handleVoiceResult(transcript);
            }
        },
        onStart: () => {
            setVoiceListening(true);
        },
        onEnd: () => {
            setVoiceListening(false);
        },
        onError: (error) => {
            handleVoiceError(error);
        },
        onLangChange: (locale) => {
            // Locale changed; visual feedback handled by setVoiceListening
        }
    });
    return true;
}

function setVoiceListening(listening) {
    const active = Boolean(listening);
    elements.voiceOverlay.classList.toggle('listening', active);
    if (active) {
        elements.voiceOverlay.classList.add('active');
        elements.voiceOverlay.classList.remove('speaking');
    } else {
        elements.voiceOverlay.classList.remove('speaking');
    }

    // Update microphone icons on voice buttons
    const searchIcon = elements.voiceSearchBtn && elements.voiceSearchBtn.querySelector('i');
    const chatIcon = elements.voiceChatBtn && elements.voiceChatBtn.querySelector('i');
    if (searchIcon) {
        searchIcon.className = active ? 'fas fa-microphone-slash' : 'fas fa-microphone';
        searchIcon.setAttribute('aria-label', active ? 'Listening...' : 'Voice Search');
    }
    if (chatIcon) {
        chatIcon.className = active ? 'fas fa-microphone-slash' : 'fas fa-microphone';
        chatIcon.setAttribute('aria-label', active ? 'Listening...' : 'Voice Input');
    }

    // Update status text
    if (elements.voiceStatus) {
        elements.voiceStatus.textContent = active ? translations[currentLang].listening : '';
    }
}

function setVoiceSpeaking(speaking) {
    elements.voiceOverlay.classList.toggle('speaking', speaking);
    if (speaking) {
        elements.voiceOverlay.classList.add('active');
        elements.voiceOverlay.classList.remove('listening');
    }
    if (elements.voiceStatus) {
        elements.voiceStatus.textContent = speaking ? translations[currentLang].listening : '';
    }
}

function handleVoiceError(error) {
    closeVoiceOverlay();
    switch (error) {
        case 'voiceNotSupported':
            showToast(translations[currentLang].voiceNotSupported, 'warning');
            break;
        case 'speakNotSupported':
            showToast(translations[currentLang].speakNotSupported, 'warning');
            break;
        case 'not-allowed':
        case 'audio-capture':
        case 'service-not-allowed':
            showToast(translations[currentLang].voiceNotSupported || 'Microphone access denied.', 'warning');
            break;
        case 'aborted':
        case 'no-speech':
            // Benign cancellations — no user-facing toast needed
            break;
        default:
            console.error('Voice error:', error);
            showToast(translations[currentLang].voiceNotSupported || 'Voice unavailable.', 'warning');
    }
}

function closeVoiceOverlay() {
    if (!voiceController) return;
    voiceController.cancelListening();
    voiceController.cancelSpeech();
    setVoiceListening(false);
    setVoiceSpeaking(false);
    elements.voiceOverlay.classList.remove('active');
    elements.voiceOverlay.classList.remove('listening');
    elements.voiceOverlay.classList.remove('speaking');
}

function startVoiceSearch() {
    if (!initVoiceController()) {
        showToast(translations[currentLang].voiceNotSupported, 'warning');
        return;
    }
    elements.voiceTranscript.textContent = '';
    elements.voiceOverlay.classList.add('active');
    setVoiceListening(true);

    // Override result handler for search flow (intercepts natural-language RouteReady commands)
    voiceController.options.onResult = (transcript, isFinal) => {
        elements.voiceTranscript.textContent = transcript;
        if (isFinal) {
            closeVoiceOverlay();
            const parsedRoute = parseRouteVoiceCommand(transcript);
            if (parsedRoute) {
                applyParsedRouteVoiceCommand(parsedRoute);
                return;
            }
            elements.citySearch.value = transcript;
            handleSearch();
        }
    };

    if (!voiceController.startListening()) {
        setVoiceListening(false);
        elements.voiceOverlay.classList.remove('active');
    }
}

function startVoiceChat() {
    if (!initVoiceController()) {
        showToast(translations[currentLang].voiceNotSupported, 'warning');
        return;
    }
    elements.voiceTranscript.textContent = '';
    elements.voiceOverlay.classList.add('active');
    setVoiceListening(true);

    // Override result handler for chat flow
    voiceController.options.onResult = (transcript, isFinal) => {
        elements.voiceTranscript.textContent = transcript;
        if (isFinal) {
            closeVoiceOverlay();
            elements.chatInput.value = transcript;
            sendChatMessage();
        }
    };

    if (!voiceController.startListening()) {
        setVoiceListening(false);
        elements.voiceOverlay.classList.remove('active');
    }
}

function handleVoiceResult(transcript) {
    // Default fallback: populate search
    closeVoiceOverlay();
    elements.citySearch.value = transcript;
    handleSearch();
}

// ==========================================
// Text-to-Speech Functions
// ==========================================

function speakMessage(button) {
    if (!initVoiceController()) {
        showToast(translations[currentLang].speakNotSupported, 'warning');
        return;
    }
    const messageContent = button.parentElement.querySelector('p');
    const text = messageContent ? messageContent.textContent : '';
    if (!text) return;
    voiceController.speak(text);
}

function toggleVoiceMode() {
    if (!initVoiceController()) {
        showToast(translations[currentLang].voiceNotSupported, 'warning');
        return;
    }
    voiceMode = !voiceMode;
    elements.voiceModeBtn.classList.toggle('active', voiceMode);
    elements.voiceModeBtn.setAttribute('aria-pressed', voiceMode);
    
    if (voiceMode) {
        showToast(translations[currentLang].voiceModeEnabled || 'Voice mode enabled - I will speak responses', 'info');
    }
}

// Speak the latest chatbot response when voice mode is on
function speakCurrentChatResponse(text) {
    if (!voiceMode || !initVoiceController()) return;
    if (!text) return;
    voiceController.speak(text);
}

// ==========================================
// RouteReady Journey Weather Planner
// ==========================================

let routeMiniMap = null;
let routeOverlayLayers = [];
let lastRouteSummaryText = '';

const ROUTE_MODE_SPEED_KMH = {
    walking: 5,
    cycling: 15,
    motorbike: 35,
    driving: 40
};

function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = deg => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getRouteSegmentColor(point) {
    if (!point || point.error) return '#94a3b8';
    const pop = Number(point.pop) || 0;
    const wind = Number(point.wind_speed) || 0;
    if (pop >= 0.55 || wind >= 14) return '#ef4444';
    if (pop >= 0.25 || wind >= 8) return '#f59e0b';
    return '#22c55e';
}

function buildRouteRecommendation(route, mode, departureDate) {
    const valid = route.filter(p => !p.error);
    if (!valid.length) {
        return {
            title: 'Weather unavailable',
            body: 'Could not retrieve forecast points along this route. Try again shortly.'
        };
    }

    const maxPop = Math.max(...valid.map(p => Number(p.pop) || 0));
    const maxWind = Math.max(...valid.map(p => Number(p.wind_speed) || 0));
    const modeLabel = mode === 'motorbike' ? 'motorbike ride' : mode === 'cycling' ? 'cycle' : mode === 'driving' ? 'drive' : 'walk';
    const departLabel = departureDate.toLocaleTimeString(getLangCode(), { hour: '2-digit', minute: '2-digit' });

    if (maxPop >= 0.55) {
        const gear = mode === 'driving'
            ? 'Expect wet roads and reduced visibility — allow extra braking time.'
            : 'Carry an umbrella or waterproof jacket and consider delaying your departure if possible.';
        return {
            title: `Leave at ${departLabel} — rain likely (${Math.round(maxPop * 100)}%)`,
            body: `Wet conditions along parts of your ${modeLabel}. ${gear}`
        };
    }

    if (maxPop >= 0.25 || maxWind >= 8) {
        const windNote = maxWind >= 8 ? ` Breezy gusts up to ${Math.round(maxWind * 3.6)} km/h.` : '';
        const gear = mode === 'driving'
            ? 'Watch for slick patches.'
            : 'Pack a light rain jacket just in case.';
        return {
            title: `Leave at ${departLabel} — moderate conditions`,
            body: `Some cloud or light rain possible during your ${modeLabel} (up to ${Math.round(maxPop * 100)}% chance).${windNote} ${gear}`
        };
    }

    return {
        title: `Leave at ${departLabel} — good window`,
        body: `Conditions look mostly dry and calm along your ${modeLabel} (max rain chance ${Math.round(maxPop * 100)}%).`
    };
}

function formatLocalDateTimeInput(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function openRouteOverlay() {
    const container = elements.routeOverlay;
    if (!container) return;
    if (elements.routeTime && !elements.routeTime.value) {
        elements.routeTime.value = formatLocalDateTimeInput(new Date());
    }
    if (elements.routeStart && !elements.routeStart.value && currentCity) {
        elements.routeStart.value = currentCity;
    }
    container.classList.add('active');
    container.setAttribute('aria-hidden', 'false');
    if (elements.routeStart) elements.routeStart.focus();
}

function closeRouteOverlay() {
    const container = elements.routeOverlay;
    if (!container) return;
    container.classList.remove('active');
    container.setAttribute('aria-hidden', 'true');
}

function parseRouteVoiceCommand(transcript) {
    if (!transcript || typeof transcript !== 'string') return null;
    const text = transcript.trim();
    const looksLikeRoute = /\b(on my way to|route from|way to|walk to|cycle to|bike to|drive to|ride to|travel to|go to)\b/i.test(text);
    if (!looksLikeRoute) return null;

    let mode = null;
    if (/\b(walk|walking)\b/i.test(text)) mode = 'walking';
    else if (/\b(cycle|cycling|bike|bicycle)\b/i.test(text)) mode = 'cycling';
    else if (/\b(motorbike|motorcycle|scooter)\b/i.test(text)) mode = 'motorbike';
    else if (/\b(drive|driving|car)\b/i.test(text)) mode = 'driving';

    let departureTime = null;
    const timeMatch = text.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
    if (timeMatch) {
        let hour = parseInt(timeMatch[1], 10);
        const minute = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        const meridiem = timeMatch[3] ? timeMatch[3].toLowerCase() : null;
        if (meridiem === 'pm' && hour < 12) hour += 12;
        if (meridiem === 'am' && hour === 12) hour = 0;
        if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
            const candidate = new Date();
            candidate.setHours(hour, minute, 0, 0);
            if (candidate.getTime() < Date.now() - 5 * 60 * 1000) {
                candidate.setDate(candidate.getDate() + 1);
            }
            departureTime = candidate;
        }
    }

    const cleaned = text.replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i, '').replace(/[?.!]+$/g, '').trim();
    let start = '';
    let end = '';
    const fromToMatch = cleaned.match(/\bfrom\s+(.+?)\s+to\s+(.+)$/i);
    if (fromToMatch) {
        start = fromToMatch[1].trim();
        end = fromToMatch[2].trim();
    } else {
        const toMatch = cleaned.match(/\b(?:way to|walk to|cycle to|bike to|drive to|ride to|travel to|go to)\s+(.+)$/i);
        if (toMatch) {
            start = currentCity || '';
            end = toMatch[1].trim();
        }
    }

    if (!end) return null;
    return { start, end, mode, departureTime };
}

function applyParsedRouteVoiceCommand(parsed) {
    openRouteOverlay();
    if (parsed.start && elements.routeStart) elements.routeStart.value = parsed.start;
    if (parsed.end && elements.routeEnd) elements.routeEnd.value = parsed.end;
    if (parsed.mode && elements.routeMode) elements.routeMode.value = parsed.mode;
    if (parsed.departureTime && elements.routeTime) {
        elements.routeTime.value = formatLocalDateTimeInput(parsed.departureTime);
    }
    startRoutePlanning();
}

function startRouteVoiceCommand() {
    if (!initVoiceController()) {
        showToast(translations[currentLang].voiceNotSupported, 'warning');
        return;
    }
    elements.voiceTranscript.textContent = '';
    elements.voiceOverlay.classList.add('active');
    setVoiceListening(true);

    voiceController.options.onResult = (transcript, isFinal) => {
        elements.voiceTranscript.textContent = transcript;
        if (isFinal) {
            closeVoiceOverlay();
            const parsed = parseRouteVoiceCommand(transcript);
            if (!parsed) {
                showToast('Try saying: "Will it rain on my way to Tambaram at 5 PM?"', 'warning');
                return;
            }
            applyParsedRouteVoiceCommand(parsed);
        }
    };

    if (!voiceController.startListening()) {
        setVoiceListening(false);
        elements.voiceOverlay.classList.remove('active');
    }
}

function speakRouteSummary() {
    if (!lastRouteSummaryText) return;
    if (!initVoiceController()) {
        showToast(translations[currentLang].speakNotSupported, 'warning');
        return;
    }
    voiceController.speak(lastRouteSummaryText);
}

async function startRoutePlanning() {
    const startInput = elements.routeStart;
    const endInput = elements.routeEnd;
    const routeTimeInput = elements.routeTime;
    const modeInput = elements.routeMode;

    const start = startInput.value.trim();
    const end = endInput.value.trim();
    if (!start || !end) {
        showToast('Enter both a start location and a destination.', 'warning');
        return;
    }

    const departureValue = routeTimeInput?.value || '';
    const departureDate = departureValue ? new Date(departureValue) : new Date();
    const validDeparture = Number.isNaN(departureDate.getTime()) ? new Date() : departureDate;
    const mode = modeInput?.value || 'walking';

    if (elements.routeStartBtn) elements.routeStartBtn.disabled = true;
    showLoading();

    try {
        const [startPlace, endPlace] = await Promise.all([
            apiClient.geocodeCity(start),
            apiClient.geocodeCity(end)
        ]);

        const steps = (mode === 'walking' || mode === 'cycling') ? 5 : 4;
        const routeResponse = await apiClient.getRouteWeather(
            startPlace.lat, startPlace.lon,
            endPlace.lat, endPlace.lon,
            { lang: currentLang, steps, departureTime: validDeparture.toISOString(), mode }
        );

        await renderRouteOverlay(startPlace, endPlace, routeResponse, mode, validDeparture);
    } catch (error) {
        console.error('Route planning failed:', error);
        showToast(apiClient.getErrorMessage(error, currentLang), 'error');
    } finally {
        if (elements.routeStartBtn) elements.routeStartBtn.disabled = false;
        hideLoading();
    }
}

async function renderRouteOverlay(start, end, routeResponse, mode, departureDate) {
    const container = elements.routeOverlay;
    const resultsEl = elements.routeResults;
    const list = elements.routeTimeline;
    const mapContainer = elements.routeMapContainer;

    if (!container || !list || !mapContainer) return;

    // Support both Phase 2 object payload and legacy array payloads
    const isArrayPayload = Array.isArray(routeResponse);
    const route = isArrayPayload ? routeResponse : (Array.isArray(routeResponse?.points) ? routeResponse.points : []);
    const sampling = isArrayPayload ? (route[0]?.sampling || 'straight-line') : (routeResponse?.sampling || 'straight-line');
    const distanceKm = isArrayPayload ? null : routeResponse?.distanceKm;
    const durationMin = isArrayPayload ? null : routeResponse?.durationMin;
    const routeGeometry = (!isArrayPayload && Array.isArray(routeResponse?.routeGeometry) && routeResponse.routeGeometry.length >= 2)
        ? routeResponse.routeGeometry
        : route.map(p => [p.lat, p.lon]);
    const departureWindows = (!isArrayPayload && Array.isArray(routeResponse?.departureWindows))
        ? routeResponse.departureWindows
        : [];

    container.classList.add('active');
    container.setAttribute('aria-hidden', 'false');
    if (resultsEl) resultsEl.style.display = 'flex';

    // Sampling & routing badge
    if (elements.routeSamplingBadge) {
        const icon = document.createElement('i');
        icon.className = 'fas fa-circle-info';
        icon.setAttribute('aria-hidden', 'true');
        const label = sampling === 'osrm'
            ? ` Real road route (OSRM)${distanceKm != null ? ` · ${distanceKm} km` : ''}${durationMin != null ? ` · ~${durationMin} min` : ''}`
            : ' Straight-line sampling (road routing temporarily unavailable).';
        elements.routeSamplingBadge.replaceChildren(icon, document.createTextNode(label));
    }

    // Departure window comparison chips (now vs +30m vs +60m)
    if (elements.routeWindows) {
        const windowsFrag = document.createDocumentFragment();
        const timeFmtWin = new Intl.DateTimeFormat(getLangCode(), { hour: '2-digit', minute: '2-digit' });
        departureWindows.forEach(win => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `route-window-chip${win.recommended ? ' route-window-best' : ''}`;
            const label = win.offsetMin === 0 ? 'Now' : `+${win.offsetMin} min`;
            const timeText = timeFmtWin.format(new Date(win.departureTime));
            const titleEl = document.createElement('strong');
            titleEl.textContent = `${label} (${timeText})${win.recommended ? ' · Best' : ''}`;
            const metaEl = document.createElement('span');
            metaEl.textContent = `Rain ${Math.round((win.maxPop || 0) * 100)}% · ${win.avgTemp != null ? `${win.avgTemp}°C` : '--'}`;
            btn.append(titleEl, metaEl);
            btn.addEventListener('click', () => {
                if (elements.routeTime) {
                    elements.routeTime.value = formatLocalDateTimeInput(new Date(win.departureTime));
                    startRoutePlanning();
                }
            });
            windowsFrag.appendChild(btn);
        });
        elements.routeWindows.replaceChildren(windowsFrag);
        elements.routeWindows.style.display = departureWindows.length ? 'flex' : 'none';
    }

    // Recommendation banner (enhanced with best departure window when later is drier)
    const rec = buildRouteRecommendation(route, mode, departureDate);
    const bestWindow = departureWindows.find(w => w.recommended);
    if (bestWindow && bestWindow.offsetMin > 0) {
        const timeFmtBest = new Intl.DateTimeFormat(getLangCode(), { hour: '2-digit', minute: '2-digit' });
        const bestTimeLabel = timeFmtBest.format(new Date(bestWindow.departureTime));
        rec.body += ` Driest window: ${bestTimeLabel} (+${bestWindow.offsetMin} min, ${Math.round(bestWindow.maxPop * 100)}% rain).`;
    }
    if (elements.routeRecTitle) elements.routeRecTitle.textContent = rec.title;
    if (elements.routeRecBody) elements.routeRecBody.textContent = rec.body;
    lastRouteSummaryText = `${rec.title}. ${rec.body}`;

    // Build timeline safely with DOM nodes (no innerHTML XSS)
    const speedKmh = ROUTE_MODE_SPEED_KMH[mode] || 15;
    let cumulativeKm = 0;
    const timeFmt = new Intl.DateTimeFormat(getLangCode(), { hour: '2-digit', minute: '2-digit' });
    const fragment = document.createDocumentFragment();

    route.forEach((point, index) => {
        if (index > 0) {
            cumulativeKm += haversineKm(route[index - 1].lat, route[index - 1].lon, point.lat, point.lon);
        }
        const etaMs = durationMin != null && route.length > 1
            ? departureDate.getTime() + (index / (route.length - 1)) * durationMin * 60 * 1000
            : departureDate.getTime() + (cumulativeKm / speedKmh) * 60 * 60 * 1000;
        const etaLabel = timeFmt.format(new Date(etaMs));

        const isStart = index === 0;
        const isEnd = index === route.length - 1;
        const placeLabel = isStart
            ? (start.name || 'Start')
            : isEnd
                ? (end.name || 'Destination')
                : (point.name || `Stop ${index}`);

        const stepEl = document.createElement('div');
        stepEl.className = `route-step${isStart ? ' start' : ''}${isEnd ? ' end' : ''}`;
        stepEl.setAttribute('role', 'listitem');
        stepEl.style.borderLeftColor = getRouteSegmentColor(point);

        const timeEl = document.createElement('div');
        timeEl.className = 'step-time';
        const strongTime = document.createElement('strong');
        strongTime.textContent = etaLabel;
        const labelSpan = document.createElement('span');
        labelSpan.className = 'step-place';
        labelSpan.textContent = placeLabel;
        timeEl.append(strongTime, labelSpan);

        const iconWrap = document.createElement('div');
        iconWrap.className = 'step-icon';
        const iconImg = document.createElement('img');
        iconImg.src = `https://openweathermap.org/img/wn/${point.weather?.icon || '01d'}@2x.png`;
        iconImg.alt = point.weather?.description || 'Weather';
        iconImg.width = 40;
        iconImg.height = 40;
        iconImg.loading = 'lazy';
        iconImg.decoding = 'async';
        iconImg.onerror = () => {
            iconImg.onerror = null;
            iconImg.src = OFFLINE_WEATHER_ICON_FALLBACK;
        };
        iconWrap.appendChild(iconImg);

        const tempEl = document.createElement('div');
        tempEl.className = 'step-temp';
        tempEl.textContent = point.temp != null ? `${Math.round(point.temp)}°C` : '--';

        const condEl = document.createElement('div');
        condEl.className = 'step-condition';
        condEl.textContent = point.weather?.description || 'Unknown';

        const metaEl = document.createElement('div');
        metaEl.className = 'step-rain';
        const rainPct = point.pop != null ? `${Math.round(point.pop * 100)}%` : '--';
        const windKmh = point.wind_speed != null ? `${Math.round(point.wind_speed * 3.6)} km/h` : '--';
        metaEl.textContent = `Rain ${rainPct} · Wind ${windKmh}`;

        const confEl = document.createElement('span');
        const confLevel = point.confidence || 'unavailable';
        confEl.className = `route-conf-badge route-conf-${confLevel}`;
        confEl.textContent = confLevel === 'high' ? 'High' : confLevel === 'moderate' ? 'Moderate' : confLevel === 'limited' ? 'Limited' : 'N/A';

        stepEl.append(timeEl, iconWrap, tempEl, condEl, metaEl, confEl);
        fragment.appendChild(stepEl);
    });

    list.replaceChildren(fragment);

    // Render dedicated color-coded Leaflet map using real OSRM road geometry when available
    try {
        if (typeof ensureLeafletLoaded === 'function') {
            await ensureLeafletLoaded();
        }
        if (typeof L === 'undefined') return;

        if (!routeMiniMap) {
            routeMiniMap = L.map('routeMapContainer', { zoomControl: true, attributionControl: true });
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; OpenStreetMap contributors',
                maxZoom: 18
            }).addTo(routeMiniMap);
        }

        routeOverlayLayers.forEach(layer => routeMiniMap.removeLayer(layer));
        routeOverlayLayers = [];

        const bounds = [];
        const segmentCount = Math.max(1, route.length - 1);
        for (let i = 0; i < segmentCount; i++) {
            const startIdx = Math.floor((i / segmentCount) * (routeGeometry.length - 1));
            const endIdx = Math.floor(((i + 1) / segmentCount) * (routeGeometry.length - 1));
            const segCoords = routeGeometry.slice(startIdx, Math.max(startIdx + 2, endIdx + 1));
            if (segCoords.length >= 2) {
                const seg = L.polyline(segCoords, {
                    color: getRouteSegmentColor(route[i]),
                    weight: 6,
                    opacity: 0.9,
                    lineJoin: 'round'
                }).addTo(routeMiniMap);
                routeOverlayLayers.push(seg);
            }
        }
        routeGeometry.forEach(pt => bounds.push(pt));

        const startMarker = L.marker([start.lat, start.lon]).addTo(routeMiniMap);
        const startPopup = document.createElement('strong');
        startPopup.textContent = start.name || 'Start';
        startMarker.bindPopup(startPopup);
        routeOverlayLayers.push(startMarker);

        const endMarker = L.marker([end.lat, end.lon]).addTo(routeMiniMap);
        const endPopup = document.createElement('strong');
        endPopup.textContent = end.name || 'Destination';
        endMarker.bindPopup(endPopup);
        routeOverlayLayers.push(endMarker);

        if (bounds.length) {
            routeMiniMap.fitBounds(bounds, { padding: [24, 24] });
        }
        setTimeout(() => routeMiniMap.invalidateSize(), 120);
    } catch (error) {
        console.warn('Route mini-map unavailable:', error);
    }
}

// ==========================================
// Chatbot Functions
// ==========================================

function toggleChatbot() {
    const isOpen = !elements.chatbotWindow.classList.contains('active');
    elements.chatbotWindow.classList.toggle('active');
    elements.chatbotToggle.setAttribute('aria-expanded', isOpen);
    elements.chatBadge.style.display = 'none';
    
    // Focus chat input when opening
    if (isOpen) {
        elements.chatInput.focus();
    }
}

function closeChatbot() {
    elements.chatbotWindow.classList.remove('active');
    elements.chatbotToggle.setAttribute('aria-expanded', 'false');
}

function setQuickQuestionsDisabled(disabled) {
    document.querySelectorAll('.quick-q').forEach(btn => {
        btn.disabled = disabled;
    });
}

async function sendChatMessage() {
    if (chatRequestInProgress) return;

    const message = elements.chatInput.value.trim();
    if (!message) return;
    
    // Add user message
    addChatMessage(message, 'user');
    elements.chatInput.value = '';

    if (!weatherData || !forecastData?.list?.length) {
        addChatMessage(apiClient.getLocalizedMessage('CHAT_WEATHER_LOADING', currentLang), 'bot');
        return;
    }

    chatRequestInProgress = true;
    elements.sendChatBtn.disabled = true;
    elements.chatInput.disabled = true;
    setQuickQuestionsDisabled(true);
    chatAbortController = typeof AbortController === 'function' ? new AbortController() : null;
    const loadingMessage = addChatMessage('Thinking', 'bot', true);

    try {
        const answer = await apiClient.getChatAnswer({
            message,
            weatherContext: formatWeatherContext()
        }, {
            signal: chatAbortController ? chatAbortController.signal : undefined
        });

        loadingMessage.remove();
        addChatMessage(answer, 'bot');
        if (voiceMode) speakCurrentChatResponse(answer);
    } catch (error) {
        if (error.code === 'ABORTED') return;
        console.error('Chat request failed:', error.code || error);
        loadingMessage.remove();
        addChatMessage(apiClient.getErrorMessage(error, currentLang), 'bot');
    } finally {
        // The chat controls are always re-enabled so a failed request
        // can never leave the UI permanently disabled.
        chatRequestInProgress = false;
        chatAbortController = null;
        elements.sendChatBtn.disabled = false;
        elements.chatInput.disabled = false;
        setQuickQuestionsDisabled(false);
        elements.chatInput.focus();
    }
}

function formatWeatherContext() {
    if (!weatherData) return '';

    const lines = [];
    lines.push(`Location: ${currentCity || weatherData.name}`);
    lines.push(`Current: ${Math.round(weatherData.main.temp)} C, ${weatherData.weather[0].description}`);
    lines.push(`Humidity: ${weatherData.main.humidity}%, Wind: ${Math.round(weatherData.wind.speed * 3.6)} km/h`);

    if (typeof WeatherUtils !== 'undefined' && forecastData) {
        const days = WeatherUtils.parseForecastData(forecastData).slice(0, 3);
        if (days.length) {
            lines.push(`Forecast: ${days.map(day =>
                `${day.date.toDateString()}: ${day.low} to ${day.high} C, ${day.description}`
            ).join('; ')}`);
        }
    }

    return lines.join('\n');
}

function addChatMessage(message, type, isLoading = false) {
    const messageEl = document.createElement('div');
    messageEl.className = `chat-message ${type}-message${isLoading ? ' loading-message' : ''}`;
    messageEl.setAttribute('role', type === 'user' ? 'listitem' : 'listitem');
    messageEl.setAttribute('aria-label', `${type === 'user' ? 'You' : 'Weather Assistant'}: ${message}`);
    messageEl.innerHTML = `<div class="message-avatar"><i class="fas fa-${type === 'bot' ? 'robot' : 'user'}" aria-hidden="true"></i></div>`;

    const content = document.createElement('div');
    content.className = 'message-content';
    const paragraph = document.createElement('p');
    paragraph.textContent = message;
    content.appendChild(paragraph);

    if (type === 'bot' && !isLoading) {
        const speakButton = document.createElement('button');
        speakButton.className = 'speak-btn';
        speakButton.title = 'Read aloud';
        speakButton.setAttribute('aria-label', 'Read message aloud');
        speakButton.innerHTML = '<i class="fas fa-volume-up" aria-hidden="true"></i>';
        speakButton.addEventListener('click', () => speakMessage(speakButton));
        content.appendChild(speakButton);
    }

    messageEl.appendChild(content);
    elements.chatMessages.appendChild(messageEl);
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    return messageEl;
}

// ==========================================
// Utility Functions
// ==========================================

function getLangCode() {
    if (cachedLangCode) return cachedLangCode;
    let result;
    if (typeof VoiceModule !== 'undefined' && VoiceModule) {
        result = VoiceModule.getSpeechLocale(currentLang);
    } else if (typeof speechLangCodes !== 'undefined' && speechLangCodes[currentLang]) {
        result = speechLangCodes[currentLang];
    } else {
        result = 'en-US';
    }
    cachedLangCode = result;
    return result;
}

// Invalidate cached lang code when language changes (called from changeLanguage)
function invalidateLangCodeCache() {
    cachedLangCode = null;
}

function estimateUVIndex(data) {
    const clouds = data.clouds.all;
    const hour = new Date().getHours();
    const t = translations[currentLang];
    
    // Base UV based on time of day
    let baseUV;
    if (hour < 6 || hour > 20) baseUV = 0;
    else if (hour < 8 || hour > 18) baseUV = 2;
    else if (hour < 10 || hour > 16) baseUV = 5;
    else baseUV = 8;
    
    // Adjust for clouds
    const cloudFactor = 1 - (clouds / 100) * 0.5;
    const uv = Math.round(baseUV * cloudFactor);
    
    if (uv <= 2) return `${uv} (${t.uvLow || 'Low'})`;
    if (uv <= 5) return `${uv} (${t.uvModerate || 'Moderate'})`;
    if (uv <= 7) return `${uv} (${t.uvHigh || 'High'})`;
    if (uv <= 10) return `${uv} (${t.uvVeryHigh || 'Very High'})`;
    return `${uv} (${t.uvExtreme || 'Extreme'})`;
}

function showLoading() {
    elements.loadingOverlay.classList.add('active');
}

function hideLoading() {
    elements.loadingOverlay.classList.remove('active');
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: 'fa-check-circle',
        error: 'fa-exclamation-circle',
        warning: 'fa-exclamation-triangle',
        info: 'fa-info-circle'
    };
    
    const icon = document.createElement('i');
    icon.className = `fas ${icons[type] || icons.info}`;
    const text = document.createElement('span');
    // textContent keeps arbitrary message text inert (no HTML injection).
    text.textContent = String(message ?? '');
    toast.append(icon, text);
    
    elements.toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100px)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

/**
 * Announce a message to screen readers via an aria-live region.
 * Falls back to creating a temporary live region if none exists.
 */
function announceToScreenReader(message, politeness = 'polite') {
    if (!message) return;
    // Use the toast container as an aria-live region (already has aria-live="polite")
    const container = elements.toastContainer;
    if (container) {
        container.setAttribute('aria-live', politeness);
        container.setAttribute('aria-atomic', 'true');
    }
    // Create a temporary hidden element for the announcement
    const live = document.createElement('div');
    live.setAttribute('aria-live', politeness);
    live.setAttribute('aria-atomic', 'true');
    live.style.position = 'absolute';
    live.style.left = '-10000px';
    live.style.width = '1px';
    live.style.height = '1px';
    live.style.overflow = 'hidden';
    live.textContent = message;
    document.body.appendChild(live);
    setTimeout(() => {
        if (live.parentNode) live.parentNode.removeChild(live);
    }, 1000);
}

// Make speakMessage globally available
window.speakMessage = speakMessage;

// ==========================================
// Scroll Reveal Animations (Progressive)
// ==========================================
function initScrollReveal() {
    if (typeof window === 'undefined' || typeof IntersectionObserver !== 'function') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const targets = document.querySelectorAll(
        '.forecast-section, .hourly-section, .monthly-section, .ai-prediction-section, .route-ready-section, .maps-section'
    );
    if (!targets.length) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('ww-revealed');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });

    targets.forEach(el => {
        el.classList.add('ww-reveal');
        observer.observe(el);
    });
}

    if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initScrollReveal, { once: true });
} else {
    initScrollReveal();
}

// ==========================================
// Sidebar Navigation Wiring
// ==========================================
function initSidebarNav() {
    const promoBtn = document.getElementById('sidebarRouteBtn');
    if (promoBtn) {
        promoBtn.addEventListener('click', openRouteOverlay);
    }

    const navLinks = Array.from(document.querySelectorAll('.ww-sidebar-nav .ww-nav-link'));
    const setActive = (activeLink) => {
        navLinks.forEach(item => item.classList.toggle('active', item === activeLink));
    };

    navLinks.forEach(link => {
        link.addEventListener('click', () => setActive(link));
    });

    // Automatically highlight the active sidebar link while scrolling
    const sectionMap = navLinks
        .map(link => {
            const href = link.getAttribute('href');
            const target = href && href.startsWith('#') ? document.querySelector(href) : null;
            return target ? { link, target } : null;
        })
        .filter(Boolean);

    if (sectionMap.length && typeof IntersectionObserver === 'function') {
        const observer = new IntersectionObserver((entries) => {
            const visible = entries
                .filter(entry => entry.isIntersecting)
                .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            if (!visible.length) return;
            const match = sectionMap.find(item => item.target === visible[0].target);
            if (match) setActive(match.link);
        }, { rootMargin: '-18% 0px -65% 0px', threshold: 0 });

        sectionMap.forEach(item => observer.observe(item.target));
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSidebarNav, { once: true });
} else {
    initSidebarNav();
}
