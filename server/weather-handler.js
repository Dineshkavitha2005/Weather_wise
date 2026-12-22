const OWM_BASE_URL = 'https://api.openweathermap.org';
const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const OPEN_METEO_ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1';
const UPSTREAM_TIMEOUT_MS = 8000;
const TILE_LAYERS = new Set(['temp_new', 'precipitation_new', 'clouds_new', 'wind_new', 'pressure_new']);

function mapWmoWeatherCode(code) {
    const num = Number(code);
    if (num === 0) return { icon: '01d', description: 'Clear sky', category: 'sunny' };
    if (num === 1 || num === 2) return { icon: '02d', description: 'Partly cloudy', category: 'sunny' };
    if (num === 3) return { icon: '04d', description: 'Overcast', category: 'cloudy' };
    if (num === 45 || num === 48) return { icon: '50d', description: 'Fog', category: 'cloudy' };
    if (num >= 51 && num <= 57) return { icon: '09d', description: 'Drizzle', category: 'rainy' };
    if (num >= 61 && num <= 67) return { icon: '10d', description: 'Rain', category: 'rainy' };
    if (num >= 71 && num <= 77) return { icon: '13d', description: 'Snow', category: 'other' };
    if (num >= 80 && num <= 82) return { icon: '09d', description: 'Rain showers', category: 'rainy' };
    if (num === 85 || num === 86) return { icon: '13d', description: 'Snow showers', category: 'other' };
    if (num >= 95 && num <= 99) return { icon: '11d', description: 'Thunderstorm', category: 'rainy' };
    return { icon: '03d', description: 'Cloudy', category: 'cloudy' };
}

function formatIsoDate(date) {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

async function fetchOpenMeteoDaily(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw mapUpstreamError(response.status, null);
        const data = await response.json();
        if (!data || !data.daily || !Array.isArray(data.daily.time)) return [];
        const { time, temperature_2m_max: highs, temperature_2m_min: lows, weather_code: codes } = data.daily;
        return time.map((dateStr, idx) => {
            const high = Number(highs?.[idx]);
            const low = Number(lows?.[idx]);
            if (!Number.isFinite(high) || !Number.isFinite(low)) return null;
            const meta = mapWmoWeatherCode(codes?.[idx]);
            return {
                date: dateStr,
                high: Math.round(high),
                low: Math.round(low),
                icon: meta.icon,
                description: meta.description,
                category: meta.category
            };
        }).filter(Boolean);
    } catch (error) {
        if (error && typeof error.code === 'string' && Number.isFinite(error.status)) throw error;
        throw safeError(error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', 'Monthly weather service could not be reached.', error.name === 'AbortError' ? 504 : 502);
    } finally {
        clearTimeout(timeout);
    }
}

async function getMonthlyWeather(lat, lon, year, month) {
    if (!Number.isInteger(year) || year < 1940 || year > 2100) {
        throw safeError('INVALID_REQUEST', 'Invalid year.', 400);
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
        throw safeError('INVALID_REQUEST', 'Invalid month.', 400);
    }

    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0));
    const today = new Date();
    const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const maxForecastDate = new Date(todayUtc.getTime() + 15 * 24 * 60 * 60 * 1000);
    const forecastWindowStart = new Date(todayUtc.getTime() - 90 * 24 * 60 * 60 * 1000);

    if (monthStart > maxForecastDate) {
        return { year, month, days: [] };
    }

    const clampedEnd = monthEnd > maxForecastDate ? maxForecastDate : monthEnd;
    const baseQuery = `latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto`;
    const useForecastOnly = monthStart >= forecastWindowStart;

    let days = [];
    if (useForecastOnly) {
        days = await fetchOpenMeteoDaily(
            `${OPEN_METEO_FORECAST_URL}?${baseQuery}&start_date=${formatIsoDate(monthStart)}&end_date=${formatIsoDate(clampedEnd)}`
        );
    } else if (clampedEnd < todayUtc) {
        days = await fetchOpenMeteoDaily(
            `${OPEN_METEO_ARCHIVE_URL}?${baseQuery}&start_date=${formatIsoDate(monthStart)}&end_date=${formatIsoDate(clampedEnd)}`
        );
    } else {
        const archiveEnd = new Date(todayUtc.getTime() - 24 * 60 * 60 * 1000);
        const [pastDays, upcomingDays] = await Promise.all([
            fetchOpenMeteoDaily(`${OPEN_METEO_ARCHIVE_URL}?${baseQuery}&start_date=${formatIsoDate(monthStart)}&end_date=${formatIsoDate(archiveEnd)}`),
            fetchOpenMeteoDaily(`${OPEN_METEO_FORECAST_URL}?${baseQuery}&start_date=${formatIsoDate(todayUtc)}&end_date=${formatIsoDate(clampedEnd)}`)
        ]);
        const byDate = new Map();
        [...pastDays, ...upcomingDays].forEach(d => byDate.set(d.date, d));
        days = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    }

    return { year, month, days };
}

function safeError(code, message, status = 502) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function sendJson(res, status, body) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
}

function getQuery(req) {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams;
}

function requireNumber(value, name) {
    const number = Number(value);
    if (!Number.isFinite(number)) throw safeError('INVALID_REQUEST', `Invalid ${name}.`, 400);
    return number;
}

async function fetchUpstream(path, options = {}) {
    if (!process.env.OPENWEATHER_API_KEY) {
        throw safeError('CONFIGURATION_ERROR', 'Weather service is not configured.', 503);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    const separator = path.includes('?') ? '&' : '?';
    const url = `${OWM_BASE_URL}${path}${separator}appid=${encodeURIComponent(process.env.OPENWEATHER_API_KEY)}`;

    try {
        let response;
        try {
            response = await fetch(url, { ...options, signal: controller.signal });
        } catch (error) {
            throw safeError(error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', 'Weather service could not be reached.', error.name === 'AbortError' ? 504 : 502);
        }

        if (options.binary) {
            if (!response.ok) throw mapUpstreamError(response.status, null);
            return { body: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get('content-type') || 'image/png' };
        }

        let data;
        try {
            data = await response.json();
        } catch (error) {
            if (controller.signal.aborted || (error && error.name === 'AbortError')) {
                throw safeError('TIMEOUT', 'Weather service request timed out.', 504);
            }
            data = null;
        }
        if (controller.signal.aborted) throw safeError('TIMEOUT', 'Weather service request timed out.', 504);
        if (!response.ok || (data && Number(data.cod) >= 400)) throw mapUpstreamError(response.status, data);
        if (data === null || typeof data !== 'object') throw safeError('MALFORMED_RESPONSE', 'Weather service returned an invalid response.', 502);
        return data;
    } catch (error) {
        if (error && typeof error.code === 'string' && Number.isFinite(error.status)) throw error;
        if (controller.signal.aborted || error.name === 'AbortError') {
            throw safeError('TIMEOUT', 'Weather service request timed out.', 504);
        }
        throw safeError('NETWORK_ERROR', 'Weather service could not be reached.', 502);
    } finally {
        clearTimeout(timeout);
    }
}

async function fetchForecastAtPoint(lat, lon, lang) {
    const path = `/data/2.5/forecast?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&units=metric&lang=${encodeURIComponent(lang || 'en')}`;
    return fetchUpstream(path);
}

function pickClosestForecastRecord(list, targetMs) {
    if (!Array.isArray(list) || !list.length) return null;
    const targetSec = targetMs / 1000;
    let best = list[0];
    let bestDiff = Math.abs(best.dt - targetSec);
    for (let i = 1; i < list.length; i++) {
        const diff = Math.abs(list[i].dt - targetSec);
        if (diff < bestDiff) {
            best = list[i];
            bestDiff = diff;
        }
    }
    return best;
}

function assessPointConfidence(record, targetMs) {
    if (!record || !Number.isFinite(record.dt)) return 'unavailable';
    const hasTemp = Number.isFinite(record.main?.temp);
    const hasPop = Number.isFinite(record.pop) && record.pop >= 0 && record.pop <= 1;
    const hasWeather = Boolean(record.weather?.[0]?.main);
    const diffHours = Math.abs(record.dt - targetMs / 1000) / 3600;
    if (hasTemp && hasPop && hasWeather && diffHours <= 3) return 'high';
    if (hasTemp && hasWeather && diffHours <= 6) return 'moderate';
    return 'limited';
}

function mapOsrmProfile(mode) {
    if (mode === 'walking') return 'foot';
    if (mode === 'cycling') return 'bike';
    return 'driving';
}

async function fetchOsrmRoute(startLat, startLon, endLat, endLon, mode) {
    const profile = mapOsrmProfile(mode);
    const url = `${OSRM_BASE_URL}/${profile}/${encodeURIComponent(startLon)},${encodeURIComponent(startLat)};${encodeURIComponent(endLon)},${encodeURIComponent(endLat)}?overview=simplified&geometries=geojson`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return null;
        const data = await response.json();
        const route = data?.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return null;
        return {
            // Convert GeoJSON [lon, lat] -> Leaflet [lat, lon]
            coordinates: coords.map(([lon, lat]) => [lat, lon]),
            distanceKm: Number((route.distance / 1000).toFixed(1)),
            durationMin: Math.max(1, Math.round(route.duration / 60))
        };
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}

function samplePolyline(coords, stepCount) {
    if (!Array.isArray(coords) || coords.length < 2) return [];
    const total = coords.length - 1;
    const sampled = [];
    for (let i = 0; i <= stepCount; i++) {
        const idx = Math.round((i / stepCount) * total);
        sampled.push({
            lat: coords[idx][0],
            lon: coords[idx][1],
            progress: Math.round((i / stepCount) * 100)
        });
    }
    return sampled;
}

function buildDepartureWindows(forecasts, baseMs, durationMin) {
    const offsets = [0, 30, 60];
    const validForecasts = forecasts.filter(item => Array.isArray(item?.list) && item.list.length > 0);
    if (!validForecasts.length) return [];

    const windows = offsets.map(offsetMin => {
        const departMs = baseMs + offsetMin * 60 * 1000;
        let maxPop = 0;
        let maxWind = 0;
        let sumTemp = 0;
        let count = 0;

        validForecasts.forEach((forecast, index) => {
            const t = validForecasts.length === 1 ? 0 : index / (validForecasts.length - 1);
            const targetMs = departMs + t * durationMin * 60 * 1000;
            const record = pickClosestForecastRecord(forecast.list, targetMs);
            if (!record) return;
            const pop = Number.isFinite(record.pop) ? record.pop : 0;
            const wind = Number.isFinite(record.wind?.speed) ? record.wind.speed : 0;
            if (pop > maxPop) maxPop = pop;
            if (wind > maxWind) maxWind = wind;
            if (Number.isFinite(record.main?.temp)) {
                sumTemp += record.main.temp;
                count++;
            }
        });

        return {
            offsetMin,
            departureTime: new Date(departMs).toISOString(),
            maxPop: Number(maxPop.toFixed(2)),
            maxWind: Number(maxWind.toFixed(1)),
            avgTemp: count ? Math.round(sumTemp / count) : null
        };
    });

    // Pick driest window (tie-break by calmest wind, then earliest departure)
    let bestIndex = 0;
    for (let i = 1; i < windows.length; i++) {
        if (windows[i].maxPop < windows[bestIndex].maxPop
            || (windows[i].maxPop === windows[bestIndex].maxPop && windows[i].maxWind < windows[bestIndex].maxWind)) {
            bestIndex = i;
        }
    }
    return windows.map((w, i) => ({ ...w, recommended: i === bestIndex }));
}

async function getRouteWeather(startLat, startLon, endLat, endLon, steps, lang, departureTime, mode = 'driving') {
    const stepCount = Math.min(Math.max(Number(steps) || 5, 2), 8);
    const parsedDeparture = departureTime ? Date.parse(departureTime) : NaN;
    const baseMs = Number.isFinite(parsedDeparture) ? parsedDeparture : Date.now();

    const osrm = await fetchOsrmRoute(startLat, startLon, endLat, endLon, mode);
    const sampling = osrm ? 'osrm' : 'straight-line';
    const sampleCoords = osrm
        ? samplePolyline(osrm.coordinates, stepCount)
        : Array.from({ length: stepCount + 1 }, (_, i) => {
            const t = i / stepCount;
            return {
                lat: startLat + (endLat - startLat) * t,
                lon: startLon + (endLon - startLon) * t,
                progress: Math.round(t * 100)
            };
        });

    const durationMin = osrm ? osrm.durationMin : 60;
    // Limit returned geometry points so payloads stay lightweight
    let routeGeometry = sampleCoords.map(p => [p.lat, p.lon]);
    if (osrm && osrm.coordinates.length > 0) {
        const stride = Math.max(1, Math.floor(osrm.coordinates.length / 80));
        routeGeometry = osrm.coordinates.filter((_, idx) => idx % stride === 0 || idx === osrm.coordinates.length - 1);
    }

    const forecastResults = await Promise.all(
        sampleCoords.map(async (coord, i) => {
            const t = sampleCoords.length === 1 ? 0 : i / (sampleCoords.length - 1);
            const targetMs = baseMs + Math.round(t * durationMin * 60 * 1000);
            try {
                const forecast = await fetchForecastAtPoint(coord.lat, coord.lon, lang);
                const record = pickClosestForecastRecord(forecast.list, targetMs);
                if (!record) throw new Error('empty forecast');
                return {
                    forecast,
                    point: {
                        lat: coord.lat,
                        lon: coord.lon,
                        progress: coord.progress,
                        name: forecast.city?.name || '',
                        dt: record.dt,
                        temp: record.main?.temp,
                        feels_like: record.main?.feels_like,
                        humidity: record.main?.humidity,
                        wind_speed: record.wind?.speed,
                        weather: record.weather?.[0] || { main: 'Unknown', description: 'Unknown', icon: '01d' },
                        pop: Number.isFinite(record.pop) ? record.pop : 0,
                        confidence: assessPointConfidence(record, targetMs),
                        sampling
                    }
                };
            } catch {
                return {
                    forecast: null,
                    point: {
                        lat: coord.lat,
                        lon: coord.lon,
                        progress: coord.progress,
                        name: '',
                        temp: null,
                        weather: { main: 'Unknown', description: 'Data unavailable', icon: '01d' },
                        pop: null,
                        confidence: 'unavailable',
                        sampling,
                        error: true
                    }
                };
            }
        })
    );

    const points = forecastResults.map(r => r.point);
    const departureWindows = buildDepartureWindows(
        forecastResults.map(r => r.forecast),
        baseMs,
        durationMin
    );

    return {
        sampling,
        distanceKm: osrm ? osrm.distanceKm : null,
        durationMin: osrm ? osrm.durationMin : null,
        routeGeometry,
        departureWindows,
        points
    };
}

function mapUpstreamError(status, data) {
    if (status === 401 || Number(data?.cod) === 401) return safeError('INVALID_API_KEY', 'Weather service authorization failed.', 502);
    if (status === 404 || Number(data?.cod) === 404) return safeError('CITY_NOT_FOUND', 'City not found.', 404);
    if (status === 429 || Number(data?.cod) === 429) return safeError('RATE_LIMIT', 'Weather service rate limit reached.', 429);
    if (status >= 500) return safeError('UPSTREAM_SERVER_ERROR', 'Weather service is temporarily unavailable.', 502);
    return safeError('UPSTREAM_ERROR', 'Weather service request failed.', 502);
}

async function handleWeatherRequest(req, res) {
    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
    }
    if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' });
        return;
    }

    try {
        const query = getQuery(req);
        const type = query.get('type');
        let data;
        if (type === 'current' || type === 'forecast') {
            const lat = requireNumber(query.get('lat'), 'latitude');
            const lon = requireNumber(query.get('lon'), 'longitude');
            const path = `/data/2.5/${type === 'current' ? 'weather' : 'forecast'}?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&units=metric&lang=${encodeURIComponent(query.get('lang') || 'en')}`;
            data = await fetchUpstream(path);
        } else if (type === 'geocode' || type === 'reverse-geocode') {
            const path = type === 'geocode'
                ? `/geo/1.0/direct?q=${encodeURIComponent(query.get('q') || '')}&limit=${encodeURIComponent(query.get('limit') || '5')}`
                : `/geo/1.0/reverse?lat=${encodeURIComponent(requireNumber(query.get('lat'), 'latitude'))}&lon=${encodeURIComponent(requireNumber(query.get('lon'), 'longitude'))}&limit=${encodeURIComponent(query.get('limit') || '1')}`;
            if (type === 'geocode' && !query.get('q')?.trim()) throw safeError('INVALID_REQUEST', 'A city query is required.', 400);
            data = await fetchUpstream(path);
        } else if (type === 'tile') {
            const layer = query.get('layer');
            const z = requireNumber(query.get('z'), 'zoom');
            const x = requireNumber(query.get('x'), 'tile x');
            const y = requireNumber(query.get('y'), 'tile y');
            if (!TILE_LAYERS.has(layer) || ![z, x, y].every(Number.isInteger) || z < 0 || z > 18 || x < 0 || y < 0) throw safeError('INVALID_REQUEST', 'Invalid map tile request.', 400);
            const tile = await fetchUpstream(`/map/${layer}/${z}/${x}/${y}.png`, { binary: true });
            res.statusCode = 200;
            res.setHeader('Content-Type', tile.contentType);
            res.setHeader('Cache-Control', 'public, max-age=300');
            res.end(tile.body);
            return;
        } else if (type === 'monthly') {
            const lat = requireNumber(query.get('lat'), 'latitude');
            const lon = requireNumber(query.get('lon'), 'longitude');
            const year = requireNumber(query.get('year'), 'year');
            const month = requireNumber(query.get('month'), 'month');
            data = await getMonthlyWeather(lat, lon, year, month);
        } else if (type === 'route') {
            const startLat = requireNumber(query.get('startLat'), 'start latitude');
            const startLon = requireNumber(query.get('startLon'), 'start longitude');
            const endLat = requireNumber(query.get('endLat'), 'end latitude');
            const endLon = requireNumber(query.get('endLon'), 'end longitude');
            const steps = Math.min(Math.max(Number(query.get('steps') || 5), 2), 8);
            const departureTime = query.get('departureTime') || '';
            const mode = query.get('mode') || 'driving';
            data = await getRouteWeather(startLat, startLon, endLat, endLon, steps, query.get('lang') || 'en', departureTime, mode);
        } else {
            throw safeError('INVALID_REQUEST', 'Unsupported weather operation.', 400);
        }
        sendJson(res, 200, data);
    } catch (error) {
        const status = error.status || 500;
        sendJson(res, status, { error: error.code || 'SERVER_ERROR', message: status >= 500 ? 'Weather service is temporarily unavailable.' : error.message });
    }
}

module.exports = { handleWeatherRequest, fetchUpstream, getRouteWeather, getMonthlyWeather };