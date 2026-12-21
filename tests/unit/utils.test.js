// tests/unit/utils.test.js - Utility function tests
//
// Tests pure utility functions from app.js that cannot be required directly
// in a Node environment because app.js accesses `window` at module load time.
// The logic below mirrors app.js exactly; tests verify the same business
// rules the application uses.

// ---- Language code resolution (mirrors app.js getLangCode) ----
const speechLangCodes = {
    en: 'en-US',
    es: 'es-ES',
    fr: 'fr-FR',
    de: 'de-DE',
    hi: 'hi-IN',
    ta: 'ta-IN',
    zh: 'zh-CN',
    ar: 'ar-SA',
    pt: 'pt-BR',
    ja: 'ja-JP'
};

function getSpeechLocale(lang) {
    if (!lang || typeof lang !== 'string') {
        return speechLangCodes.en;
    }
    return speechLangCodes[lang] || speechLangCodes.en;
}

function getLangCode(lang, VoiceModule) {
    if (typeof VoiceModule !== 'undefined' && VoiceModule) {
        return VoiceModule.getSpeechLocale(lang);
    }
    return getSpeechLocale(lang);
}

// ---- UV index estimation (mirrors app.js estimateUVIndex) ----
const uvLabels = {
    en: { uvLow: 'Low', uvModerate: 'Moderate', uvHigh: 'High', uvVeryHigh: 'Very High', uvExtreme: 'Extreme' },
    es: { uvLow: 'Bajo', uvModerate: 'Moderado', uvHigh: 'Alto', uvVeryHigh: 'Muy Alto', uvExtreme: 'Extremo' },
    fr: { uvLow: 'Bas', uvModerate: 'Modéré', uvHigh: 'Élevé', uvVeryHigh: 'Très élevé', uvExtreme: 'Extrême' },
    de: { uvLow: 'Niedrig', uvModerate: 'Mild', uvHigh: 'Hoch', uvVeryHigh: 'Sehr hoch', uvExtreme: 'Extrem' },
    hi: { uvLow: 'कम', uvModerate: 'मध्यम', uvHigh: 'उच्च', uvVeryHigh: 'बहुत उच्च', uvExtreme: 'अत्यधिक' },
    ta: { uvLow: 'குறைவு', uvModerate: 'மிதமான', uvHigh: 'அதிகம்', uvVeryHigh: 'மிக அதிகம்', uvExtreme: 'தீவிரம்' },
    zh: { uvLow: '低', uvModerate: '中等', uvHigh: '高', uvVeryHigh: '非常高', uvExtreme: '极端' },
    ar: { uvLow: 'منخفض', uvModerate: 'معتدل', uvHigh: 'مرتفع', uvVeryHigh: 'مرتفع جداً', uvExtreme: 'شديد' },
    pt: { uvLow: 'Baixo', uvModerate: 'Moderado', uvHigh: 'Alto', uvVeryHigh: 'Muito Alto', uvExtreme: 'Extremo' },
    ja: { uvLow: '低', uvModerate: '中程度', uvHigh: '高', uvVeryHigh: '非常に高い', uvExtreme: '極端' }
};

function estimateUVIndex(data, translations = {}) {
    const clouds = data.clouds.all;
    const hour = new Date().getHours();
    const t = translations;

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

describe('getLangCode / getSpeechLocale', () => {
    it('maps all 10 UI languages to their BCP-47 speech locale', () => {
        const expected = {
            en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE',
            hi: 'hi-IN', ta: 'ta-IN', zh: 'zh-CN', ar: 'ar-SA',
            pt: 'pt-BR', ja: 'ja-JP'
        };
        Object.entries(expected).forEach(([lang, expectedLocale]) => {
            expect(getSpeechLocale(lang)).toBe(expectedLocale);
        });
    });

    it('falls back to en-US for unknown language codes', () => {
        expect(getSpeechLocale('xx')).toBe('en-US');
        expect(getSpeechLocale('')).toBe('en-US');
        expect(getSpeechLocale(null)).toBe('en-US');
        expect(getSpeechLocale(undefined)).toBe('en-US');
        expect(getSpeechLocale(123)).toBe('en-US');
    });

    it('prefers VoiceModule.getSpeechLocale when available', () => {
        const VoiceModule = { getSpeechLocale: (lang) => `custom-${lang}` };
        expect(getLangCode('en', VoiceModule)).toBe('custom-en');
        expect(getLangCode('es', VoiceModule)).toBe('custom-es');
    });

    it('falls back to speechLangCodes when VoiceModule is absent', () => {
        expect(getLangCode('ta', undefined)).toBe('ta-IN');
        expect(getLangCode('ja', null)).toBe('ja-JP');
    });
});

describe('estimateUVIndex', () => {
    it('returns UV 0 at night with clear skies', () => {
        // hour = 2 (2 AM), no clouds -> baseUV = 0
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 2, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const result = estimateUVIndex({ clouds: { all: 0 } }, uvLabels.en);
            expect(result).toMatch(/^0 \(Low\)$/);
        } finally {
            global.Date = originalDate;
        }
    });

    it('returns UV 8 at midday with clear skies (Very High)', () => {
        // hour = 12, no clouds -> baseUV = 8, cloudFactor = 1.0, uv = 8
        // uv <= 10 so returns "Very High" tier
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 12, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const result = estimateUVIndex({ clouds: { all: 0 } }, uvLabels.en);
            expect(result).toMatch(/^8 \(Very High\)$/);
        } finally {
            global.Date = originalDate;
        }
    });

    it('reduces UV based on cloud cover', () => {
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 12, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const clear = estimateUVIndex({ clouds: { all: 0 } }, uvLabels.en);
            const overcast = estimateUVIndex({ clouds: { all: 100 } }, uvLabels.en);
            const clearUV = parseInt(clear, 10);
            const overcastUV = parseInt(overcast, 10);
            expect(overcastUV).toBeLessThan(clearUV);
        } finally {
            global.Date = originalDate;
        }
    });

    it('returns labels in English by default', () => {
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 12, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const result = estimateUVIndex({ clouds: { all: 0 } }, uvLabels.en);
            expect(result).toMatch(/^8 \(Very High\)$/);
        } finally {
            global.Date = originalDate;
        }
    });

    it('returns labels in Spanish when provided', () => {
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 12, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const result = estimateUVIndex({ clouds: { all: 0 } }, uvLabels.es);
            expect(result).toMatch(/^8 \(Muy Alto\)$/);
        } finally {
            global.Date = originalDate;
        }
    });

    it('falls back to English labels when translation key is missing', () => {
        const emptyTranslations = {};
        const originalDate = global.Date;
        global.Date = class extends Date {
            constructor(...args) {
                if (args.length === 0) {
                    const d = new originalDate(2026, 0, 1, 12, 0, 0);
                    return d;
                }
                return new originalDate(...args);
            }
        };
        try {
            const result = estimateUVIndex({ clouds: { all: 0 } }, emptyTranslations);
            expect(result).toMatch(/^8 \(Very High\)$/);
        } finally {
            global.Date = originalDate;
        }
    });
});
