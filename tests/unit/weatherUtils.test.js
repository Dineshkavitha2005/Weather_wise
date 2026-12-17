const { fetchWeatherData, parseForecastData, generateWeatherSummary, getForecastConfidence } = require('../../weatherUtils');

function forecastItem(timestamp, temperature, condition, rainChance = 0) {
    return { dt: timestamp, main: { temp: temperature }, pop: rainChance, weather: [{ id: condition === 'Clear' ? 800 : 500, main: condition, description: condition.toLowerCase(), icon: '01d' }] };
}

describe('parseForecastData', () => {
    it('groups forecast intervals by day and calculates daily values', () => {
        const start = Date.UTC(2026, 0, 1, 10) / 1000;
        const result = parseForecastData({ list: [forecastItem(start, 12, 'Clear', 0.1), forecastItem(start + 3600, 18, 'Clear', 0.6), forecastItem(start + 86400, 8, 'Rain', 0.8)] });
        expect(result).toHaveLength(2);
        expect(result[0]).toMatchObject({ high: 18, low: 12, rainChance: 60 });
        expect(result[1]).toMatchObject({ high: 8, low: 8, rainChance: 80, description: 'rain' });
    });
});

describe('fetchWeatherData', () => {
    const currentPayload = {
        main: { temp: 15, feels_like: 14, humidity: 70, pressure: 1013 },
        wind: { speed: 4 },
        weather: [{ icon: '01d', description: 'clear sky', main: 'Clear' }],
        sys: { country: 'GB', sunrise: 1, sunset: 2 },
        visibility: 10000,
        clouds: { all: 10 }
    };
    const forecastPayload = {
        list: [{ dt: 1, main: { temp: 16 }, weather: [{ icon: '01d', description: 'clear sky' }] }]
    };

    it('fetches current conditions and forecast with shared query parameters', async () => {
        const requests = [];
        const fetchImpl = async url => {
            requests.push(url);
            return {
                ok: true,
                status: 200,
                json: async () => (url.includes('type=forecast') ? forecastPayload : currentPayload)
            };
        };
        const result = await fetchWeatherData(51.5, -0.1, { fetchImpl });
        expect(result.current).toEqual(currentPayload);
        expect(result.forecast).toEqual(forecastPayload);
        expect(requests).toHaveLength(2);
        expect(requests[0]).toContain('lat=51.5');
        expect(requests[0]).toContain('type=current');
    });

    it('rejects incomplete payloads instead of returning partial data', async () => {
        const fetchImpl = async url => ({
            ok: true,
            status: 200,
            json: async () => (url.includes('type=forecast') ? { list: [] } : {})
        });
        await expect(fetchWeatherData(51.5, -0.1, { fetchImpl })).rejects.toMatchObject({ code: 'INCOMPLETE_PAYLOAD' });
    });

    it('maps HTTP errors to safe codes without leaking server text', async () => {
        const fetchImpl = async () => ({
            ok: false,
            status: 401,
            json: async () => ({ message: 'Invalid API key aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })
        });
        await expect(fetchWeatherData(51.5, -0.1, { fetchImpl })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    });
});

describe('generateWeatherSummary', () => {
    it('describes current temperature, tomorrow trend, and rain chance', () => {
        const start = Date.UTC(2026, 0, 1, 10) / 1000;
        const summary = generateWeatherSummary({ main: { temp: 10 } }, { list: [forecastItem(start, 12, 'Clear', 0.1), forecastItem(start + 86400, 17, 'Rain', 0.7)] });
        expect(summary).toContain('Current temperature is 10°C.');
        expect(summary).toContain('Tomorrow will be warmer');
        expect(summary).toContain('Rain chances reach 70%.');
    });
});

describe('getForecastConfidence', () => {
    const now = Date.UTC(2026, 0, 1) ;
    const currentWeather = { main: { temp: 12 } };

    function forecastAtHours(hours, options = {}) {
        return {
            list: hours.map((hour, index) => ({
                dt: now / 1000 + hour * 3600,
                main: { temp: 10 + index },
                ...(options.omitProbabilityAt !== index ? { pop: 0.2 } : {}),
                weather: [{ id: 800, main: 'Clear' }]
            }))
        };
    }

    it('reports high confidence when all six data checks pass', () => {
        const forecast = forecastAtHours(Array.from({ length: 40 }, (_, index) => 3 + index * 3));
        expect(getForecastConfidence(currentWeather, forecast, now)).toMatchObject({
            level: 'high',
            label: 'High confidence'
        });
    });

    it('reports moderate confidence when one data check is not met', () => {
        const forecast = forecastAtHours(Array.from({ length: 25 }, (_, index) => 3 + index * 3), { omitProbabilityAt: 0 });
        expect(getForecastConfidence(currentWeather, forecast, now)).toMatchObject({
            level: 'moderate',
            label: 'Moderate confidence'
        });
    });

    it('reports limited confidence when only three data checks pass', () => {
        const forecast = forecastAtHours([3, 6, 9, 12, 15, 18, 21, 45, 48]);
        forecast.list.forEach(item => { delete item.pop; });
        expect(getForecastConfidence(currentWeather, forecast, now)).toMatchObject({
            level: 'limited',
            label: 'Limited confidence'
        });
    });

    it('marks confidence unavailable when there is not enough forecast data', () => {
        expect(getForecastConfidence(currentWeather, { list: [] }, now)).toMatchObject({
            level: 'unavailable',
            message: 'Confidence unavailable because forecast data is incomplete.'
        });
        expect(getForecastConfidence({}, forecastAtHours([3, 6, 9, 12]), now)).toMatchObject({
            level: 'unavailable',
            message: 'Confidence unavailable because forecast data is incomplete.'
        });
    });
});