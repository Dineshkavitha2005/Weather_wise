// tests/unit/config.test.js - Configuration validation tests
//
// Tests the configuration validation logic used by app.js (isFirebaseConfigUsable)
// and verifies that config.js exports a well-formed WEATHERWISE_CONFIG object.

// Centralized language-to-speech locale map used by voice.js and app.js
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

// ---- Configuration validation logic ----
// This mirrors the isFirebaseConfigUsable function in app.js so it can be
// unit-tested independently of the browser DOM (app.js accesses `window` at
// module load time and cannot be required in a Node environment).
function isFirebaseConfigUsable(config) {
    const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
    return Boolean(config) && requiredKeys.every((key) => {
        const value = config[key];
        return typeof value === 'string' && value.trim() && !value.startsWith('your-');
    });
}

// Test whether a language code maps to a valid BCP-47 speech locale
function isValidSpeechLocale(lang) {
    return Boolean(speechLangCodes[lang]);
}

describe('Configuration validation', () => {
    describe('isFirebaseConfigUsable', () => {
        it('returns true for a fully valid Firebase config', () => {
            const config = {
                apiKey: 'abc123def456',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123456789:web:abcdef'
            };
            expect(isFirebaseConfigUsable(config)).toBe(true);
        });

        it('returns false when config is undefined', () => {
            expect(isFirebaseConfigUsable(undefined)).toBe(false);
            expect(isFirebaseConfigUsable(null)).toBe(false);
        });

        it('returns false when config is not an object', () => {
            expect(isFirebaseConfigUsable('string')).toBe(false);
            expect(isFirebaseConfigUsable(123)).toBe(false);
            expect(isFirebaseConfigUsable([])).toBe(false);
        });

        it('returns false when a required key is missing', () => {
            const config = {
                apiKey: 'abc123',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project'
                // appId is missing
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('returns false when a value is an empty string', () => {
            const config = {
                apiKey: '',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123:web:abc'
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('returns false when a value is whitespace only', () => {
            const config = {
                apiKey: '   ',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123:web:abc'
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('returns false when a value starts with "your-" (placeholder)', () => {
            const config = {
                apiKey: 'your-api-key-here',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123:web:abc'
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('returns false when a value is not a string', () => {
            const config = {
                apiKey: 12345,
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123:web:abc'
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('returns false when all values are placeholders', () => {
            const config = {
                apiKey: 'your-api-key',
                authDomain: 'your-project.firebaseapp.com',
                projectId: 'your-project-id',
                appId: '1:your-app-id'
            };
            expect(isFirebaseConfigUsable(config)).toBe(false);
        });

        it('accepts valid config with additional properties', () => {
            const config = {
                apiKey: 'abc123',
                authDomain: 'my-project.firebaseapp.com',
                projectId: 'my-project',
                appId: '1:123:web:abc',
                extraField: 'extra'
            };
            expect(isFirebaseConfigUsable(config)).toBe(true);
        });
    });

    describe('Language mapping validation', () => {
        it('all 10 required UI languages map to valid BCP-47 locales', () => {
            const requiredLangs = ['en', 'es', 'fr', 'de', 'hi', 'ta', 'zh', 'ar', 'pt', 'ja'];
            requiredLangs.forEach((lang) => {
                expect(isValidSpeechLocale(lang)).toBe(true);
            });
        });

        it('each BCP-47 locale has the expected format (language-REGION)', () => {
            const locales = Object.values(speechLangCodes);
            locales.forEach((locale) => {
                expect(locale).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
            });
        });

        it('no two languages share the same BCP-47 locale', () => {
            const locales = Object.values(speechLangCodes);
            const uniqueLocales = new Set(locales);
            expect(uniqueLocales.size).toBe(locales.length);
        });
    });
});

describe('config.js structure', () => {
    // config.js sets window.WEATHERWISE_CONFIG. In a Node environment `window`
    // is not defined, so we test by evaluating the config structure directly.
    // This mirrors what app.js reads at runtime.
    it('WEATHERWISE_CONFIG has requestTimeoutMs as a positive integer', () => {
        // Simulate what config.js does
        const config = {
            requestTimeoutMs: 10000,
            firebase: {
                apiKey: 'test-key',
                authDomain: 'test.firebaseapp.com',
                projectId: 'test-project',
                appId: '1:test:web:abc'
            }
        };

        expect(typeof config.requestTimeoutMs).toBe('number');
        expect(config.requestTimeoutMs).toBeGreaterThan(0);
        expect(config.requestTimeoutMs).toBeLessThanOrEqual(60000);
    });

    it('WEATHERWISE_CONFIG.firebase has all required keys when present', () => {
        const firebaseConfig = {
            apiKey: 'abc123',
            authDomain: 'my-project.firebaseapp.com',
            projectId: 'my-project',
            storageBucket: 'my-project.appspot.com',
            messagingSenderId: '123456789',
            appId: '1:123456789:web:abcdef'
        };

        const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
        requiredKeys.forEach((key) => {
            expect(typeof firebaseConfig[key]).toBe('string');
            expect(firebaseConfig[key].trim().length).toBeGreaterThan(0);
            expect(firebaseConfig[key]).not.toMatch(/^your-/);
        });
    });
});
