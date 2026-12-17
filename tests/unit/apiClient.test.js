const api = require('../../apiClient');

const LANGS = ['en', 'es', 'fr', 'de', 'hi', 'ta', 'zh', 'ar', 'pt', 'ja'];

const validCurrent = {
    name: 'London',
    main: { temp: 12, feels_like: 11, humidity: 70, pressure: 1013 },
    wind: { speed: 4 },
    weather: [{ icon: '01d', description: 'clear sky', main: 'Clear' }],
    sys: { country: 'GB', sunrise: 1, sunset: 2 },
    visibility: 10000,
    clouds: { all: 10 }
};

const validForecast = {
    cod: '200',
    list: [
        { dt: 1700000000, main: { temp: 14, feels_like: 13, humidity: 60, pressure: 1015 }, weather: [{ icon: '02d', description: 'few clouds', main: 'Clouds' }] },
        { dt: 1700003600, main: { temp: 15, feels_like: 14, humidity: 55, pressure: 1014 }, weather: [{ icon: '01d', description: 'clear sky', main: 'Clear' }] }
    ]
};

function jsonResponse(body, { ok = true, status = 200 } = {}) {
    return { ok, status, json: async () => body };
}

describe('apiClient success paths', () => {
    it('fetches and validates current weather through the proxy URL', async () => {
        const requests = [];
        const fetchImpl = async (url, init) => {
            requests.push({ url, init });
            return jsonResponse(validCurrent);
        };
        const data = await api.getCurrentWeather(51.5, -0.1, { fetchImpl, lang: 'fr' });
        expect(data).toEqual(validCurrent);
        expect(requests).toHaveLength(1);
        expect(requests[0].url).toContain('/api/weather?type=current');
        expect(requests[0].url).toContain('lat=51.5');
        expect(requests[0].url).toContain('lang=fr');
        expect(requests[0].init.signal).toBeInstanceOf(AbortSignal);
    });

    it('fetches and validates the forecast', async () => {
        const fetchImpl = async () => jsonResponse(validForecast);
        const data = await api.getForecast(51.5, -0.1, { fetchImpl });
        expect(data).toEqual(validForecast);
    });

    it('returns current and forecast together from getWeatherBundle', async () => {
        const fetchImpl = async url => jsonResponse(url.includes('type=forecast') ? validForecast : validCurrent);
        const bundle = await api.getWeatherBundle(51.5, -0.1, { fetchImpl });
        expect(bundle.current).toEqual(validCurrent);
        expect(bundle.forecast).toEqual(validForecast);
    });

    it('geocodes a city and reports NOT_FOUND for an empty result', async () => {
        const fetchImpl = async () => jsonResponse([{ lat: 51.5, lon: -0.1, name: 'London', country: 'GB' }]);
        const place = await api.geocodeCity('London', { fetchImpl });
        expect(place).toEqual({ lat: 51.5, lon: -0.1, name: 'London', country: 'GB' });

        const emptyFetch = async () => jsonResponse([]);
        await expect(api.geocodeCity('Nowhere', { fetchImpl: emptyFetch })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('returns null from reverseGeocode when nothing matches', async () => {
        const fetchImpl = async () => jsonResponse([]);
        await expect(api.reverseGeocode(10, 20, { fetchImpl })).resolves.toBeNull();
    });

    it('builds proxy tile URLs without any API key', () => {
        const url = api.getTileUrl('temp_new', 5, 10, 12);
        expect(url).toContain('/api/weather?type=tile');
        expect(url).toContain('layer=temp_new');
        expect(url).not.toMatch(/appid=/i);
    });

    it('returns the trimmed chatbot answer', async () => {
        const fetchImpl = async () => jsonResponse({ answer: '  Wear a jacket today.  ' });
        const answer = await api.getChatAnswer({ message: 'What should I wear?', weatherContext: 'Location: London' }, { fetchImpl });
        expect(answer).toBe('Wear a jacket today.');
    });
});

describe('apiClient error categories', () => {
    it('fails fast with OFFLINE when the browser is offline', async () => {
        let called = false;
        const fetchImpl = async () => { called = true; return jsonResponse(validCurrent); };
        await expect(api.getCurrentWeather(1, 2, { fetchImpl, offline: true })).rejects.toMatchObject({ code: 'OFFLINE' });
        expect(called).toBe(false);
    });

    it('maps network failures to NETWORK_ERROR', async () => {
        const fetchImpl = async () => { throw new TypeError('fetch failed'); };
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    });

    it('aborts hung requests with TIMEOUT using AbortController', async () => {
        const hangFetch = (url, init) => new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
            });
        });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: hangFetch, timeoutMs: 15 })).rejects.toMatchObject({ code: 'TIMEOUT' });
    });

    it('keeps the timeout active while consuming the response body', async () => {
        const slowBodyFetch = async (url, init) => ({
            ok: true,
            status: 200,
            json: () => new Promise((resolve, reject) => {
                init.signal.addEventListener('abort', () => {
                    const error = new Error('aborted');
                    error.name = 'AbortError';
                    reject(error);
                });
            })
        });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: slowBodyFetch, timeoutMs: 15 })).rejects.toMatchObject({ code: 'TIMEOUT' });
    });

    it('reads the configured requestTimeoutMs from WEATHERWISE_CONFIG', async () => {
        const previous = globalThis.WEATHERWISE_CONFIG;
        globalThis.WEATHERWISE_CONFIG = { requestTimeoutMs: 25 };
        const hangFetch = (url, init) => new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
            });
        });
        try {
            await expect(api.getCurrentWeather(1, 2, { fetchImpl: hangFetch })).rejects.toMatchObject({ code: 'TIMEOUT' });
        } finally {
            if (previous === undefined) delete globalThis.WEATHERWISE_CONFIG;
            else globalThis.WEATHERWISE_CONFIG = previous;
        }
    });

    const statusCases = [
        [400, 'BAD_REQUEST'],
        [401, 'UNAUTHORIZED'],
        [403, 'FORBIDDEN'],
        [404, 'NOT_FOUND'],
        [429, 'RATE_LIMITED'],
        [500, 'SERVER_ERROR'],
        [502, 'BAD_GATEWAY'],
        [503, 'SERVICE_UNAVAILABLE'],
        [418, 'API_ERROR']
    ];

    it.each(statusCases)('maps HTTP %i to %s', async (status, code) => {
        const fetchImpl = async () => jsonResponse({ message: 'server detail' }, { ok: false, status });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code });
    });

    it('does not let a generic server code override an HTTP 403', async () => {
        const fetchImpl = async () => jsonResponse({ error: 'UPSTREAM_ERROR' }, { ok: false, status: 403 });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('maps HTTP 504 to TIMEOUT', async () => {
        const fetchImpl = async () => jsonResponse({}, { ok: false, status: 504 });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: 'TIMEOUT' });
    });

    it('maps server-supplied error codes from the body', async () => {
        const cases = [
            [{ error: 'INVALID_API_KEY' }, 500, 'UNAUTHORIZED'],
            [{ error: 'CITY_NOT_FOUND' }, 404, 'NOT_FOUND'],
            [{ code: 'RATE_LIMIT' }, 429, 'RATE_LIMITED']
        ];
        for (const [body, status, expected] of cases) {
            const fetchImpl = async () => jsonResponse(body, { ok: false, status });
            await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: expected });
        }
    });

    it('maps OWM-style error payloads returned with HTTP 200', async () => {
        const fetchImpl = async () => jsonResponse({ cod: '404', message: 'city not found' });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: 'NOT_FOUND' });

        const keyFetch = async () => jsonResponse({ cod: 401, message: 'Invalid API key' });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: keyFetch })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    });

    it('rejects malformed JSON bodies with MALFORMED_JSON', async () => {
        const brokenFetch = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: brokenFetch })).rejects.toMatchObject({ code: 'MALFORMED_JSON' });

        const nullFetch = async () => jsonResponse(null);
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: nullFetch })).rejects.toMatchObject({ code: 'MALFORMED_JSON' });
    });

    it('rejects responses marked not-ok even when the status is successful', async () => {
        const fetchImpl = async () => jsonResponse(validCurrent, { ok: false, status: 200 });
        await expect(api.getCurrentWeather(1, 2, { fetchImpl })).rejects.toMatchObject({ code: 'API_ERROR' });
    });

    it('rejects incomplete weather payloads with INCOMPLETE_PAYLOAD', async () => {
        const missingWind = { ...validCurrent };
        delete missingWind.wind;
        const currentFetch = async () => jsonResponse(missingWind);
        await expect(api.getCurrentWeather(1, 2, { fetchImpl: currentFetch })).rejects.toMatchObject({ code: 'INCOMPLETE_PAYLOAD' });

        const emptyForecast = async () => jsonResponse({ list: [] });
        await expect(api.getForecast(1, 2, { fetchImpl: emptyForecast })).rejects.toMatchObject({ code: 'INCOMPLETE_PAYLOAD' });

        const badItem = async () => jsonResponse({ list: [{ dt: 'x', main: {}, weather: [] }] });
        await expect(api.getForecast(1, 2, { fetchImpl: badItem })).rejects.toMatchObject({ code: 'INCOMPLETE_PAYLOAD' });
    });

    it('rejects non-array geocode payloads with MALFORMED_JSON', async () => {
        const fetchImpl = async () => jsonResponse({ unexpected: true });
        await expect(api.geocodeCity('x', { fetchImpl })).rejects.toMatchObject({ code: 'MALFORMED_JSON' });
    });
});

describe('apiClient chatbot errors', () => {
    it('remaps upstream failures to CHAT_UNAVAILABLE', async () => {
        const fetchImpl = async () => jsonResponse({ error: 'upstream exploded' }, { ok: false, status: 500 });
        await expect(api.getChatAnswer({ message: 'hi' }, { fetchImpl })).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });
    });

    it('remaps chat authentication failures to CHAT_UNAVAILABLE', async () => {
        const fetchImpl = async () => jsonResponse({}, { ok: false, status: 401 });
        await expect(api.getChatAnswer({ message: 'hi' }, { fetchImpl })).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });
    });

    it('shows a chatbot-specific message for malformed or missing answers', async () => {
        const empty = async () => jsonResponse({ answer: '   ' });
        await expect(api.getChatAnswer({ message: 'hi' }, { fetchImpl: empty })).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });

        const missing = async () => jsonResponse({});
        await expect(api.getChatAnswer({ message: 'hi' }, { fetchImpl: missing })).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });
    });

    it('shows a chatbot-specific message for network failures', async () => {
        const fetchImpl = async () => { throw new TypeError('fetch failed'); };
        await expect(api.getChatAnswer({ message: 'hi' }, { fetchImpl })).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });
    });
});

describe('apiClient localized messages', () => {
    const messageCodes = [
        'OFFLINE', 'NETWORK_ERROR', 'TIMEOUT', 'BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN',
        'NOT_FOUND', 'RATE_LIMITED', 'SERVER_ERROR', 'BAD_GATEWAY', 'SERVICE_UNAVAILABLE',
        'MALFORMED_JSON', 'INCOMPLETE_PAYLOAD', 'API_ERROR', 'CHAT_UNAVAILABLE',
        'CHAT_WEATHER_LOADING', 'STALE_DATA', 'OFFLINE_DATA', 'RECONNECTED'
    ];

    it('exposes every error code used by the app', () => {
        messageCodes.forEach(code => {
            expect(api.MESSAGES).toHaveProperty(code);
        });
        messageCodes.filter(code => code !== 'RECONNECTED').forEach(code => {
            expect(api.ERROR_CODES).toContain(code);
        });
    });

    it('translates every message into all supported languages', () => {
        messageCodes.forEach(code => {
            LANGS.forEach(lang => {
                const text = api.getLocalizedMessage(code, lang);
                expect(typeof text).toBe('string');
                expect(text.length).toBeGreaterThan(0);
            });
        });
    });

    it('returns localized text for known codes and a safe fallback otherwise', () => {
        expect(api.getLocalizedMessage('TIMEOUT', 'es')).not.toBe(api.getLocalizedMessage('TIMEOUT', 'en'));
        expect(api.getErrorMessage({ code: 'RATE_LIMITED' }, 'fr')).toBe(api.getLocalizedMessage('RATE_LIMITED', 'fr'));
        expect(api.getErrorMessage({ code: 'NOT_A_REAL_CODE' }, 'en')).toBe(api.getLocalizedMessage('API_ERROR', 'en'));
        expect(api.getErrorMessage(null, 'en')).toBe(api.getLocalizedMessage('API_ERROR', 'en'));
        expect(api.getErrorMessage(undefined, 'de')).toBe(api.getLocalizedMessage('API_ERROR', 'de'));
    });

    it('substitutes the {time} placeholder in the stale-data message', () => {
        const text = api.getLocalizedMessage('STALE_DATA', 'en', { time: '10:30' });
        expect(text).toContain('10:30');
        expect(text).not.toContain('{time}');
    });

    it('never leaks raw server error text into user-facing messages', async () => {
        const secret = 'stack trace: /var/secrets/openai-key-abc123xyz';
        const fetchImpl = async () => jsonResponse({ message: secret }, { ok: false, status: 500 });
        let caught;
        try {
            await api.getCurrentWeather(1, 2, { fetchImpl });
        } catch (error) {
            caught = error;
        }
        expect(caught).toBeDefined();
        expect(caught.message).not.toMatch(/secrets|openai-key|stack trace/i);
        const userMessage = api.getErrorMessage(caught, 'en');
        expect(userMessage).not.toMatch(/secrets|openai-key|stack trace/i);
        expect(userMessage).toBe(api.getLocalizedMessage('SERVER_ERROR', 'en'));
    });

    it('never leaks credentials embedded in unauthorized responses', async () => {
        const fetchImpl = async () => jsonResponse({ error: 'Invalid API key: 56557251d5db2189c685db5c677e77a9' }, { ok: false, status: 401 });
        let caught;
        try {
            await api.getCurrentWeather(1, 2, { fetchImpl });
        } catch (error) {
            caught = error;
        }
        expect(caught.code).toBe('UNAUTHORIZED');
        const userMessage = api.getErrorMessage(caught, 'en');
        expect(userMessage).not.toMatch(/56557251|56557251d5db2189c685db5c677e77a9/);
    });
});

describe('apiClient request contract', () => {
    it('always sends a JSON content type for chat requests', async () => {
        let captured;
        const fetchImpl = async (url, init) => {
            captured = { url, init };
            return jsonResponse({ answer: 'ok' });
        };
        await api.getChatAnswer({ message: 'hi', weatherContext: 'ctx' }, { fetchImpl });
        expect(captured.url).toBe('/api/chat');
        expect(captured.init.method).toBe('POST');
        expect(captured.init.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(captured.init.body)).toEqual({ message: 'hi', weatherContext: 'ctx' });
    });

    it('supports cancelling an in-flight request via an outer signal', async () => {
        const controller = new AbortController();
        const hangFetch = (url, init) => new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
            });
        });
        const promise = api.getCurrentWeather(1, 2, { fetchImpl: hangFetch, timeoutMs: 5000, signal: controller.signal });
        controller.abort();
        await expect(promise).rejects.toMatchObject({ name: 'WeatherApiError' });
    });
});
