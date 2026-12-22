// weatherMap.js - Interactive Weather Map for WeatherWise

// Map Configuration
const MAP_CONFIG = {
    defaultCenter: [20, 0],
    defaultZoom: 2,
    minZoom: 2,
    maxZoom: 18,
    tileProviders: {
        standard: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    },
    attributions: {
        standard: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        dark: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
        satellite: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
    }
};

// Weather requests (geocoding, current conditions, reverse geocoding) and
// weather tiles go through the same-origin /api/weather proxy via
// WeatherApiClient. No API key lives in browser code.
const mapApiClient = window.WeatherApiClient;
if (!mapApiClient) {
    throw new Error('Weather API client failed to load. Check that apiClient.js is included before weatherMap.js.');
}

function getMapLang() {
    return typeof currentLang !== 'undefined' ? currentLang : 'en';
}

// Weather Map Layers
const WEATHER_LAYERS = {
    temp: {
        name: 'Temperature',
        translationKey: 'temperature',
        icon: 'fa-temperature-high',
        url: '/api/weather?type=tile&layer=temp_new&z={z}&x={x}&y={y}',
        legend: [
            { color: '#821692', label: '-40°C' },
            { color: '#0000FF', label: '-20°C' },
            { color: '#00BFFF', label: '0°C' },
            { color: '#00FF00', label: '20°C' },
            { color: '#FFFF00', label: '30°C' },
            { color: '#FF0000', label: '40°C' }
        ]
    },
    precipitation: {
        name: 'Precipitation',
        translationKey: 'precipitation',
        icon: 'fa-cloud-rain',
        url: '/api/weather?type=tile&layer=precipitation_new&z={z}&x={x}&y={y}',
        legend: [
            { color: '#E8F5FF', label: 'Light' },
            { color: '#87CEEB', label: 'Moderate' },
            { color: '#4169E1', label: 'Heavy' },
            { color: '#0000CD', label: 'Very Heavy' }
        ]
    },
    clouds: {
        name: 'Clouds',
        translationKey: 'clouds',
        icon: 'fa-cloud',
        url: '/api/weather?type=tile&layer=clouds_new&z={z}&x={x}&y={y}',
        legend: [
            { color: 'rgba(255,255,255,0.1)', label: 'Clear' },
            { color: 'rgba(255,255,255,0.5)', label: 'Partly' },
            { color: 'rgba(255,255,255,0.8)', label: 'Cloudy' },
            { color: 'rgba(200,200,200,1)', label: 'Overcast' }
        ]
    },
    wind: {
        name: 'Wind Speed',
        translationKey: 'windSpeed',
        icon: 'fa-wind',
        url: '/api/weather?type=tile&layer=wind_new&z={z}&x={x}&y={y}',
        legend: [
            { color: '#00FF00', label: '0-5 m/s' },
            { color: '#FFFF00', label: '5-10 m/s' },
            { color: '#FFA500', label: '10-20 m/s' },
            { color: '#FF0000', label: '20+ m/s' }
        ]
    },
    pressure: {
        name: 'Pressure',
        translationKey: 'pressure',
        icon: 'fa-gauge-high',
        url: '/api/weather?type=tile&layer=pressure_new&z={z}&x={x}&y={y}',
        legend: [
            { color: '#FF0000', label: 'Low' },
            { color: '#FFFF00', label: 'Normal' },
            { color: '#00FF00', label: 'High' }
        ]
    }
};

// Current active layer type for tracking
let currentLayerType = 'temp';

// Map state
let weatherMap = null;
let currentLayer = null;
let currentWeatherLayer = null;
let locationPinMarker = null;
let markers = [];
let isMapInitialized = false;
let mapInitPromise = null;
let leafletLoadPromise = null;
let mapSearchInitialized = false;
let mapControlsInitialized = false;
let currentBaseTheme = null;
let currentMapStyle = 'standard';
let lastMapLocation = null;
let activeMapRequestId = 0;
let activeMapController = null;
const MAP_SEARCH_DEBOUNCE_MS = 150;
const LEAFLET_JS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

function ensureLeafletLoaded() {
    if (typeof window !== 'undefined' && typeof window.L !== 'undefined') {
        return Promise.resolve(window.L);
    }
    if (leafletLoadPromise) return leafletLoadPromise;

    leafletLoadPromise = new Promise((resolve, reject) => {
        if (typeof document === 'undefined') {
            reject(new Error('Document unavailable'));
            return;
        }
        const existing = document.querySelector(`script[src="${LEAFLET_JS_URL}"]`);
        if (existing) {
            existing.addEventListener('load', () => resolve(window.L), { once: true });
            existing.addEventListener('error', reject, { once: true });
            return;
        }
        const script = document.createElement('script');
        script.src = LEAFLET_JS_URL;
        script.async = true;
        script.onload = () => resolve(window.L);
        script.onerror = (err) => {
            leafletLoadPromise = null;
            reject(err);
        };
        document.head.appendChild(script);
    });
    return leafletLoadPromise;
}

// Initialize Weather Map (idempotent; loads Leaflet lazily when needed)
async function initWeatherMap() {
    if (isMapInitialized) return weatherMap;
    if (mapInitPromise) return mapInitPromise;

    const mapContainer = document.getElementById('weatherMapContainer');
    if (!mapContainer) return null;

    if (!mapControlsInitialized) {
        setupLayerControls();
        updateLegend(WEATHER_LAYERS[currentLayerType], currentLayerType);
        mapControlsInitialized = true;
    }
    setupMapSearch();

    mapInitPromise = (async () => {
        try {
            await ensureLeafletLoaded();
            if (isMapInitialized || mapContainer._leaflet_id || typeof L === 'undefined') {
                isMapInitialized = Boolean(weatherMap || mapContainer._leaflet_id);
                return weatherMap;
            }

            weatherMap = L.map('weatherMapContainer', {
                center: MAP_CONFIG.defaultCenter,
                zoom: MAP_CONFIG.defaultZoom,
                minZoom: MAP_CONFIG.minZoom,
                maxZoom: MAP_CONFIG.maxZoom,
                zoomControl: true,
                attributionControl: true
            });

            if (typeof currentLat !== 'undefined' && typeof currentLon !== 'undefined'
                && Number.isFinite(Number(currentLat)) && Number.isFinite(Number(currentLon))) {
                rememberMapLocation(Number(currentLat), Number(currentLon),
                    typeof currentCity !== 'undefined' ? currentCity : '', '', 12);
                if (lastMapLocation) {
                    weatherMap.setView([lastMapLocation.lat, lastMapLocation.lon], lastMapLocation.zoom);
                }
            }

            updateBaseLayer();
            setWeatherLayer(currentLayerType || 'temp');

            // Prefer the active/searched city over automatic browser geolocation
            // so the map always matches the city shown in the weather card.
            if (lastMapLocation) {
                weatherMap.setView([lastMapLocation.lat, lastMapLocation.lon], lastMapLocation.zoom || 10);
                addWeatherMarker(lastMapLocation.lat, lastMapLocation.lon, lastMapLocation.name, lastMapLocation.country);
            } else {
                getMapLocation();
            }

            isMapInitialized = true;
            return weatherMap;
        } catch (error) {
            console.warn('Weather map unavailable:', error);
            return null;
        } finally {
            mapInitPromise = null;
        }
    })();

    return mapInitPromise;
}

function setMapLocationTitle(name, country) {
    const titleEl = document.getElementById('mapLocationTitle');
    if (!titleEl) return;
    const label = [name, country].filter(Boolean).join(', ');
    const fallback = typeof getTranslation === 'function'
        ? getTranslation('approximateLocation', getMapLang())
        : 'Approximate Location';
    titleEl.textContent = label || fallback;
}

function updateLocationPin(lat, lon) {
    if (!weatherMap || typeof L === 'undefined') return;

    if (locationPinMarker) {
        weatherMap.removeLayer(locationPinMarker);
        locationPinMarker = null;
    }

    const iconHtml = `
        <div class="weather-marker location-pin-only" aria-hidden="true">
            <span class="location-pin-target"></span>
            <svg class="location-pin" viewBox="0 0 384 512" role="img" aria-label="Location pin">
                <path fill="#2f80ed" d="M172.268 501.67C26.97 291.031 0 269.413 0 192 0 85.961 85.961 0 192 0s192 85.961 192 192c0 77.413-26.97 99.031-172.268 309.67-9.535 13.774-29.93 13.774-39.464 0z"/>
                <circle cx="192" cy="192" r="82" fill="#fff"/>
            </svg>
        </div>
    `;

    locationPinMarker = L.marker([lat, lon], {
        icon: L.divIcon({
            html: iconHtml,
            className: 'weather-marker-container',
            iconSize: [64, 64],
            iconAnchor: [32, 50]
        }),
        interactive: false,
        keyboard: false
    }).addTo(weatherMap);
}

function rememberMapLocation(lat, lon, name, country, zoom) {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return;
    lastMapLocation = {
        lat: Number(lat),
        lon: Number(lon),
        name: name || '',
        country: country || '',
        zoom: Number.isFinite(Number(zoom)) && Number(zoom) > 0
            ? Number(zoom)
            : (weatherMap ? weatherMap.getZoom() : MAP_CONFIG.defaultZoom)
    };
    setMapLocationTitle(name, country);
    updateLocationPin(lastMapLocation.lat, lastMapLocation.lon);
}

// Resolve the active base tiles: Street follows the app theme (light/dark),
// while Satellite is always the satellite provider.
function getBaseTileConfig() {
    if (currentMapStyle === 'satellite') {
        return {
            key: 'satellite',
            url: MAP_CONFIG.tileProviders.satellite,
            attribution: MAP_CONFIG.attributions.satellite
        };
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return isDark
        ? {
            key: 'dark',
            url: MAP_CONFIG.tileProviders.dark,
            attribution: MAP_CONFIG.attributions.dark
        }
        : {
            key: 'standard',
            url: MAP_CONFIG.tileProviders.standard,
            attribution: MAP_CONFIG.attributions.standard
        };
}

// Update base layer based on the selected style and application theme.
function updateBaseLayer(force = false) {
    if (!weatherMap) return;

    const config = getBaseTileConfig();
    if (!force && currentLayer && currentBaseTheme === config.key) return;

    // Preserve map center and zoom across base-layer changes.
    const center = weatherMap.getCenter();
    const zoom = weatherMap.getZoom();

    if (currentLayer) {
        weatherMap.removeLayer(currentLayer);
    }

    currentLayer = L.tileLayer(config.url, {
        attribution: config.attribution,
        maxZoom: MAP_CONFIG.maxZoom
    }).addTo(weatherMap);
    currentBaseTheme = config.key;

    // Keep the weather overlay above the replacement base tiles.
    if (currentWeatherLayer && typeof currentWeatherLayer.bringToFront === 'function') {
        currentWeatherLayer.bringToFront();
    }

    weatherMap.setView(center, zoom);
}

// Set weather layer
function setWeatherLayer(layerType) {
    if (!weatherMap) return;
    
    const layer = WEATHER_LAYERS[layerType];
    if (!layer) return;
    
    // Track current layer type for translation updates
    currentLayerType = layerType;
    
    // Remove current weather layer
    if (currentWeatherLayer) {
        weatherMap.removeLayer(currentWeatherLayer);
    }
    
    // Add new weather layer
    currentWeatherLayer = L.tileLayer(layer.url, {
        opacity: 0.7,
        maxZoom: 18
    }).addTo(weatherMap);
    
    // Update active button
    document.querySelectorAll('.map-layer-btn').forEach(btn => {
        const isActive = btn.dataset.layer === layerType;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-checked', isActive);
    });
    
    // Update legend
    updateLegend(layer, layerType);
}

// Get translated layer name
function getLayerName(layer) {
    if (typeof getTranslation === 'function') {
        const value = getTranslation(layer.translationKey, currentLang);
        if (value !== layer.translationKey) {
            return value;
        }
    }
    return layer.name;
}

// Update legend
function updateLegend(layer, layerType) {
    const legendContainer = document.getElementById('mapLegend');
    if (!legendContainer) return;
    
    const layerName = getLayerName(layer);
    
    legendContainer.innerHTML = `
        <h4><i class="fas ${layer.icon}" aria-hidden="true"></i> ${layerName}</h4>
        <div class="legend-items">
            ${layer.legend.map(item => `
                <div class="legend-item" role="listitem" aria-label="${item.label}, ${item.color}">
                    <span class="legend-color" style="background: ${item.color}" aria-hidden="true"></span>
                    <span class="legend-label">${item.label}</span>
                </div>
            `).join('')}
        </div>
    `;
}

// Setup layer controls
function setupLayerControls() {
    const controlsContainer = document.getElementById('mapLayerControls');
    if (!controlsContainer) return;
    
    controlsContainer.innerHTML = Object.entries(WEATHER_LAYERS).map(([key, layer]) => {
        const layerName = getLayerName(layer);
        const isActive = key === currentLayerType;
        return `
            <button class="map-layer-btn ${isActive ? 'active' : ''}" 
                    data-layer="${key}"
                    data-translate-key="${layer.translationKey}"
                    onclick="setWeatherLayer('${key}')"
                    role="radio"
                    aria-checked="${isActive}"
                    aria-label="${layerName}">
                <i class="fas ${layer.icon}" aria-hidden="true"></i>
                <span>${layerName}</span>
            </button>
        `;
    }).join('');
}

// Update map translations when language changes
function updateMapTranslations() {
    if (lastMapLocation) {
        setMapLocationTitle(lastMapLocation.name, lastMapLocation.country);
    }

    // Update layer control buttons
    setupLayerControls();
    
    // Update current legend
    if (currentLayerType && WEATHER_LAYERS[currentLayerType]) {
        updateLegend(WEATHER_LAYERS[currentLayerType], currentLayerType);
    }
}

// Setup map search
function setupMapSearch() {
    if (mapSearchInitialized) return;
    const searchInput = document.getElementById('mapSearchInput');
    if (!searchInput) return;
    mapSearchInitialized = true;

    let highlightedIndex = -1;
    let mapSearchDebounceTimer = null;

    // Input event for autocomplete (debounced to avoid scanning cities on every keystroke)
    searchInput.addEventListener('focus', () => {
        if (typeof citiesDatabase === 'undefined' && typeof ensureCitiesLoaded === 'function') {
            ensureCitiesLoaded().catch(() => {});
        }
    });

    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.trim();
        highlightedIndex = -1;
        clearTimeout(mapSearchDebounceTimer);
        if (query.length >= 2) {
            mapSearchDebounceTimer = setTimeout(() => {
                showMapSuggestions(query);
            }, MAP_SEARCH_DEBOUNCE_MS);
        } else {
            hideMapSuggestions();
        }
    });
    
    // Keyboard navigation
    searchInput.addEventListener('keydown', (e) => {
        const suggestionsList = document.getElementById('mapSuggestionsList');
        const items = suggestionsList?.querySelectorAll('.suggestion-item') || [];
        
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            highlightedIndex = Math.min(highlightedIndex + 1, items.length - 1);
            updateMapHighlight(items, highlightedIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            highlightedIndex = Math.max(highlightedIndex - 1, 0);
            updateMapHighlight(items, highlightedIndex);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (highlightedIndex >= 0 && items[highlightedIndex]) {
                items[highlightedIndex].click();
            } else {
                const query = searchInput.value.trim();
                if (query) {
                    searchLocation(query);
                    hideMapSuggestions();
                }
            }
        } else if (e.key === 'Escape') {
            hideMapSuggestions();
        }
    });
    
    // Hide suggestions on click outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.map-search')) {
            hideMapSuggestions();
        }
    });
}

// Show map suggestions
async function showMapSuggestions(query) {
    const container = document.getElementById('mapSuggestionsContainer');
    const list = document.getElementById('mapSuggestionsList');
    if (!container || !list) return;
    if (typeof citiesDatabase === 'undefined' && typeof ensureCitiesLoaded === 'function') {
        try {
            await ensureCitiesLoaded();
        } catch (error) {
            return;
        }
    }
    if (typeof citiesDatabase === 'undefined') return;
    
    const queryLower = query.toLowerCase();
    
    // Filter cities from database
    const matchingCities = citiesDatabase.filter(city => {
        const cityName = city.name.toLowerCase();
        const stateName = city.state ? city.state.toLowerCase() : '';
        const countryName = city.country.toLowerCase();
        return cityName.includes(queryLower) || 
               stateName.includes(queryLower) || 
               countryName.includes(queryLower);
    }).slice(0, 8);
    
    if (matchingCities.length === 0) {
        list.innerHTML = `
            <li class="no-suggestions">
                <i class="fas fa-search"></i>
                No cities found
            </li>
        `;
    } else {
        list.innerHTML = matchingCities.map((city, index) => `
            <li class="suggestion-item" data-index="${index}" 
                onclick="selectMapSuggestion('${city.name}', '${city.state || ''}', '${city.country}')">
                <i class="fas fa-map-marker-alt"></i>
                <div class="suggestion-text">
                    <span class="suggestion-main">${city.name}</span>
                    <span class="suggestion-sub">${city.state ? city.state + ', ' : ''}${city.country}</span>
                </div>
            </li>
        `).join('');
    }
    
    container.classList.add('active');
}

// Hide map suggestions
function hideMapSuggestions() {
    const container = document.getElementById('mapSuggestionsContainer');
    if (container) {
        container.classList.remove('active');
    }
}

// Update highlight for keyboard navigation
function updateMapHighlight(items, index) {
    items.forEach((item, i) => {
        item.classList.toggle('highlighted', i === index);
    });
}

// Select map suggestion
function selectMapSuggestion(cityName, state, country) {
    const searchInput = document.getElementById('mapSearchInput');
    const searchTerm = state ? `${cityName}, ${state}, ${country}` : `${cityName}, ${country}`;
    
    if (searchInput) {
        searchInput.value = searchTerm;
    }
    
    hideMapSuggestions();
    searchLocation(searchTerm);
}

// Search location on map
async function searchLocation(query) {
    activeMapRequestId += 1;
    const requestId = activeMapRequestId;
    if (activeMapController) activeMapController.abort();
    activeMapController = typeof AbortController === 'function' ? new AbortController() : null;
    const signal = activeMapController ? activeMapController.signal : undefined;

    try {
        const place = await mapApiClient.geocodeCity(query, { signal });
        if (requestId !== activeMapRequestId || (signal && signal.aborted)) return;

        const { lat, lon, name, country } = place;

        // Pan to location
        weatherMap.setView([lat, lon], 10);

        // Add marker with weather info
        await addWeatherMarker(lat, lon, name, country, { requestId, signal });
    } catch (error) {
        if (requestId !== activeMapRequestId || error.code === 'ABORTED' || (signal && signal.aborted)) return;
        console.error('Map search failed:', error.code || error);
        showMapToast(mapApiClient.getErrorMessage(error, getMapLang()), 'error');
    }
}

// Add weather marker
async function addWeatherMarker(lat, lon, name, country, options = {}) {
    const requestId = options.requestId ?? ++activeMapRequestId;
    const signal = options.signal;
    try {
        // Get weather data (validated by the API client)
        const weather = await mapApiClient.getCurrentWeather(lat, lon, { signal });
        if (requestId !== activeMapRequestId || (signal && signal.aborted)) return;
        
        rememberMapLocation(lat, lon, name, country);

        // Create custom icon: blue location pin, red target ring, and weather badge.
        const iconHtml = `
            <div class="weather-marker" aria-hidden="true">
                <span class="location-pin-target"></span>
                <svg class="location-pin" viewBox="0 0 384 512" role="img" aria-label="Location pin">
                    <path fill="#2f80ed" d="M172.268 501.67C26.97 291.031 0 269.413 0 192 0 85.961 85.961 0 192 0s192 85.961 192 192c0 77.413-26.97 99.031-172.268 309.67-9.535 13.774-29.93 13.774-39.464 0z"/>
                    <circle cx="192" cy="192" r="82" fill="#fff"/>
                </svg>
                <span class="marker-temp">
                    <img class="marker-weather-icon" src="https://openweathermap.org/img/wn/${weather.weather[0].icon}@2x.png" alt="${weather.weather[0].description || 'weather'}">
                    ${Math.round(weather.main.temp)}°
                </span>
            </div>
        `;

        const customIcon = L.divIcon({
            html: iconHtml,
            className: 'weather-marker-container',
            iconSize: [64, 92],
            iconAnchor: [32, 52]
        });
        
        // Remove existing markers (the weather marker includes its own pin)
        markers.forEach(m => weatherMap.removeLayer(m));
        markers = [];
        if (locationPinMarker) {
            weatherMap.removeLayer(locationPinMarker);
            locationPinMarker = null;
        }
        
        // Add new marker
        const marker = L.marker([lat, lon], { icon: customIcon })
            .addTo(weatherMap)
            .bindPopup(`
                <div class="map-popup">
                    <h3>${name}, ${country}</h3>
                    <div class="popup-weather">
                        <img src="https://openweathermap.org/img/wn/${weather.weather[0].icon}@2x.png" alt="${weather.weather[0].description || 'weather'}">
                        <div class="popup-details">
                            <span class="popup-temp">${Math.round(weather.main.temp)}°C</span>
                            <span class="popup-desc">${weather.weather[0].description}</span>
                        </div>
                    </div>
                    <div class="popup-stats">
                        <div><i class="fas fa-tint"></i> ${weather.main.humidity}%</div>
                        <div><i class="fas fa-wind"></i> ${weather.wind.speed} m/s</div>
                        <div><i class="fas fa-gauge-high"></i> ${weather.main.pressure} hPa</div>
                    </div>
                </div>
            `)
            .openPopup();
        
        markers.push(marker);
        
    } catch (error) {
        console.error('Weather marker error:', error.code || error);
        showMapToast(mapApiClient.getErrorMessage(error, getMapLang()), 'error');
    }
}

// Get user's location
function getMapLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                
                // Get location name
                try {
                    const place = await mapApiClient.reverseGeocode(latitude, longitude);
                    if (place) {
                        const { name, country } = place;
                        weatherMap.setView([latitude, longitude], 8);
                        await addWeatherMarker(latitude, longitude, name, country);
                    }
                } catch (error) {
                    console.error('Reverse geocoding error:', error.code || error);
                    showMapToast(mapApiClient.getErrorMessage(error, getMapLang()), 'error');
                }
            },
            (error) => {
                // Geolocation not available - user can still use map manually
            }
        );
    }
}

// Show map toast
function showMapToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `map-toast ${type}`;
    toast.textContent = message;
    
    const mapContainer = document.querySelector('.weather-map-wrapper');
    if (mapContainer) {
        mapContainer.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
}

// Toggle fullscreen
function toggleMapFullscreen() {
    const mapWrapper = document.querySelector('.weather-map-wrapper');
    if (!mapWrapper) return;
    
    if (!document.fullscreenElement) {
        mapWrapper.requestFullscreen().then(() => {
            setTimeout(() => weatherMap.invalidateSize(), 100);
        });
    } else {
        document.exitFullscreen().then(() => {
            setTimeout(() => weatherMap.invalidateSize(), 100);
        });
    }
}

// Recenter map
function recenterMap() {
    if (weatherMap) {
        getMapLocation();
    }
}

// Change map style (Street follows the app theme; Satellite is independent)
function changeMapStyle(style) {
    if (!weatherMap) return;
    if (!Object.prototype.hasOwnProperty.call(MAP_CONFIG.tileProviders, style)) return;

    currentMapStyle = style;
    updateBaseLayer(true);

    // Update style buttons
    document.querySelectorAll('.map-style-btn').forEach(btn => {
        const isActive = btn.dataset.style === style;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive);
    });
}

// Reset the map to the last searched/geolocated position (or request it again)
function resetMapLocation() {
    if (!weatherMap) {
        initWeatherMap();
        return;
    }

    const target = lastMapLocation
        || (typeof currentLat !== 'undefined' && typeof currentLon !== 'undefined'
            && Number.isFinite(Number(currentLat)) && Number.isFinite(Number(currentLon))
            ? {
                lat: Number(currentLat),
                lon: Number(currentLon),
                name: typeof currentCity !== 'undefined' ? currentCity : '',
                country: '',
                zoom: 12
            }
            : null);

    if (target) {
        rememberMapLocation(target.lat, target.lon, target.name, target.country, target.zoom || 12);
        weatherMap.setView([target.lat, target.lon], target.zoom || 12);
        return;
    }

    getMapLocation();
}

// Listen for theme changes (theme is stored as data-theme on documentElement)
const themeObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
        if (mutation.attributeName === 'data-theme') {
            updateBaseLayer();
        }
    });
});

// Start observing documentElement for theme changes and render map controls early
document.addEventListener('DOMContentLoaded', () => {
    themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
    });
    if (!mapControlsInitialized && document.getElementById('mapLayerControls')) {
        setupLayerControls();
        updateLegend(WEATHER_LAYERS[currentLayerType], currentLayerType);
        mapControlsInitialized = true;
    }
    setupMapSearch();
});

// Focus the map on a specific searched or selected location (cancels any
// pending geolocation/search request so the map stays synced with the card).
async function focusMapOnLocation(lat, lon, name, country, zoom = 10) {
    const numLat = Number(lat);
    const numLon = Number(lon);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) return;

    activeMapRequestId += 1;
    const requestId = activeMapRequestId;
    if (activeMapController) activeMapController.abort();
    activeMapController = typeof AbortController === 'function' ? new AbortController() : null;
    const signal = activeMapController ? activeMapController.signal : undefined;

    rememberMapLocation(numLat, numLon, name || '', country || '', zoom);

    if (!weatherMap) {
        return;
    }

    weatherMap.setView([numLat, numLon], zoom);
    await addWeatherMarker(numLat, numLon, name || '', country || '', { requestId, signal });
}

// Export functions
window.initWeatherMap = initWeatherMap;
window.setWeatherLayer = setWeatherLayer;
window.toggleMapFullscreen = toggleMapFullscreen;
window.recenterMap = recenterMap;
window.changeMapStyle = changeMapStyle;
window.resetMapLocation = resetMapLocation;
window.searchLocation = searchLocation;
window.focusMapOnLocation = focusMapOnLocation;
