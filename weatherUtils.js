(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.WeatherUtils = factory();
    }
}(typeof window !== 'undefined' ? window : globalThis, function () {
    // Single source of truth for weather HTTP requests: timeouts, response.ok
    // checks, safe status mapping and payload validation all live in apiClient.
    function resolveApiClient() {
        const scope = typeof window !== 'undefined' ? window : globalThis;
        if (scope && scope.WeatherApiClient) return scope.WeatherApiClient;
        if (typeof require === 'function') {
            try {
                return require('./apiClient');
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    async function fetchWeatherData(lat, lon, options = {}) {
        const client = resolveApiClient();
        if (!client) {
            const error = new Error('Weather API client is not available.');
            error.code = 'API_ERROR';
            throw error;
        }
        const { language, baseUrl, fetchImpl, timeoutMs, offline, signal } = options;
        return client.getWeatherBundle(lat, lon, {
            lang: language,
            baseUrl,
            fetchImpl,
            timeoutMs,
            offline,
            signal
        });
    }

    function parseForecastData(forecast) {
        const items = Array.isArray(forecast) ? forecast : forecast?.list;
        if (!items?.length) return [];
        const grouped = new Map();
        items.forEach(item => {
            const date = new Date(item.dt * 1000);
            const key = date.toDateString();
            if (!grouped.has(key)) grouped.set(key, { date, items: [] });
            grouped.get(key).items.push(item);
        });
        return Array.from(grouped.values()).map(({ date, items: dayItems }) => {
            const conditions = {};
            dayItems.forEach(item => {
                const condition = item.weather?.[0] || {};
                const key = condition.id ?? condition.main ?? 'unknown';
                conditions[key] = conditions[key] || { count: 0, description: condition.description || '', icon: condition.icon || '01d' };
                conditions[key].count++;
            });
            const dominant = Object.values(conditions).sort((a, b) => b.count - a.count)[0];
            return {
                date,
                high: Math.round(Math.max(...dayItems.map(item => item.main.temp))),
                low: Math.round(Math.min(...dayItems.map(item => item.main.temp))),
                rainChance: Math.round(Math.max(...dayItems.map(item => item.pop || 0)) * 100),
                description: dominant.description,
                icon: dominant.icon
            };
        });
    }

    function getForecastConfidence(currentWeather, forecastData, now = Date.now()) {
        const items = Array.isArray(forecastData) ? forecastData : forecastData?.list;
        const records = Array.isArray(items) ? items : [];
        const nowSeconds = now / 1000;
        const isValidRecord = item => Number.isFinite(item?.dt)
            && Number.isFinite(item?.main?.temp)
            && ((typeof item?.weather?.[0]?.main === 'string' && item.weather[0].main.trim().length > 0)
                || Number.isFinite(item?.weather?.[0]?.id));
        const validRecords = records.filter(isValidRecord);
        const futureRecords = validRecords.filter(item => item.dt >= nowSeconds);
        const recordsWithin48Hours = futureRecords.filter(item => item.dt <= nowSeconds + 48 * 60 * 60);
        const recordsWithin24Hours = recordsWithin48Hours.filter(item => item.dt <= nowSeconds + 24 * 60 * 60);
        const recordsInSecond24Hours = recordsWithin48Hours.filter(item => item.dt > nowSeconds + 24 * 60 * 60);
        const rawRecordsWithin48Hours = records.filter(item =>
            Number.isFinite(item?.dt) && item.dt >= nowSeconds && item.dt <= nowSeconds + 48 * 60 * 60
        );
        const hasCurrentTemperature = Number.isFinite(currentWeather?.main?.temp);
        const forecastHorizonHours = futureRecords.length
            ? (Math.max(...futureRecords.map(item => item.dt)) - nowSeconds) / 3600
            : 0;
        const timestampsAreOrdered = records.length > 0 && records.every((item, index) => {
            if (!Number.isFinite(item?.dt)) return false;
            if (index === 0) return true;
            return item.dt > records[index - 1].dt;
        });
        const largestTimestampGapHours = records.reduce((largestGap, item, index) => {
            if (index === 0 || !Number.isFinite(item?.dt) || !Number.isFinite(records[index - 1]?.dt)) return largestGap;
            return Math.max(largestGap, (item.dt - records[index - 1].dt) / 3600);
        }, 0);
        const isChronologicalAndContinuous = timestampsAreOrdered && largestTimestampGapHours <= 6;
        const validRecordRatio = records.length ? validRecords.length / records.length : 0;
        const recordsWithPrecipitationProbability = rawRecordsWithin48Hours.filter(item =>
            Number.isFinite(item?.pop) && item.pop >= 0 && item.pop <= 1
        ).length;
        const hasPrecipitationProbabilities = rawRecordsWithin48Hours.length >= 4
            && recordsWithPrecipitationProbability === rawRecordsWithin48Hours.length;
        const reliableTemperatureComparison = hasCurrentTemperature
            && recordsWithin24Hours.length >= 2
            && recordsInSecond24Hours.length >= 2;

        const factors = [
            {
                label: 'Forecast availability',
                passed: recordsWithin48Hours.length >= 8,
                detail: `${recordsWithin48Hours.length} valid records in the next 48 hours; at least 8 are needed.`
            },
            {
                label: 'Forecast horizon',
                passed: forecastHorizonHours >= 72,
                detail: `Forecast extends ${Math.max(0, Math.floor(forecastHorizonHours))} hours ahead; at least 72 are needed.`
            },
            {
                label: 'Record consistency',
                passed: isChronologicalAndContinuous,
                detail: `${timestampsAreOrdered ? 'Timestamps are ordered' : 'Timestamps are out of order or invalid'}; the largest gap is ${largestTimestampGapHours.toFixed(1)} hours (limit 6).`
            },
            {
                label: 'Precipitation probability',
                passed: hasPrecipitationProbabilities,
                detail: `${recordsWithPrecipitationProbability} of ${rawRecordsWithin48Hours.length} records have a valid probability from 0 to 1; all are required.`
            },
            {
                label: 'Temperature comparison',
                passed: reliableTemperatureComparison,
                detail: `Current temperature ${hasCurrentTemperature ? 'is available' : 'is missing'}; ${recordsWithin24Hours.length} records in the first 24 hours and ${recordsInSecond24Hours.length} in the next (at least 2 in each are needed).`
            },
            {
                label: 'API data completeness',
                passed: validRecordRatio >= 0.9,
                detail: `${validRecords.length} of ${records.length} returned records have a valid timestamp, temperature, and condition; at least 90% are needed.`
            }
        ];

        // Confidence is a data-quality tier, not a probability of forecast accuracy:
        // each of six measurable checks contributes one point; 6 = high, 4-5 = moderate,
        // and 1-3 = limited. Fewer than 4 usable records in 48 hours or no current
        // temperature means there is not enough evidence to assign a tier.
        if (recordsWithin48Hours.length < 4 || !hasCurrentTemperature) {
            return {
                level: 'unavailable',
                label: 'Confidence unavailable',
                message: 'Confidence unavailable because forecast data is incomplete.',
                factors
            };
        }

        const passedCount = factors.filter(factor => factor.passed).length;
        const level = passedCount === 6 ? 'high' : passedCount >= 4 ? 'moderate' : 'limited';
        const labels = {
            high: 'High confidence',
            moderate: 'Moderate confidence',
            limited: 'Limited confidence'
        };

        return { level, label: labels[level], factors };
    }

    function generateWeatherSummary(currentWeather, dailyForecasts) {
        const days = parseForecastData(dailyForecasts);
        if (!currentWeather && !days.length) return 'Weather data is unavailable.';
        const current = currentWeather?.main?.temp == null ? '' : `Current temperature is ${Math.round(currentWeather.main.temp)}°C.`;
        if (days.length < 2) return current || 'Weather data is available.';
        const difference = days[1].high - days[0].high;
        const trend = difference >= 2 ? 'warmer' : difference <= -2 ? 'cooler' : 'similar';
        const rain = Math.max(...days.slice(0, 3).map(day => day.rainChance));
        return `${current} Tomorrow will be ${trend} with a high of ${days[1].high}°C. Rain chances reach ${rain}%.`.trim();
    }

    return { fetchWeatherData, parseForecastData, generateWeatherSummary, getForecastConfidence };
}));