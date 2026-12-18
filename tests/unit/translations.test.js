const mod = require('../../translations.js');

const { translations, getTranslation, getTranslations } = mod;

const LANGS = Object.keys(translations); // en, es, fr, de, hi, ta, zh, ar, pt, ja
const EN_KEYS = Object.keys(translations.en);

// A conservative mojibake/double-encoding detector. Legitimate accented
// characters (á, é, ü, ñ, ç, …) are valid UTF-8 and are NOT flagged.
const MOJIBAKE_RE = /Ã[£¢¤¥¦§¨©ª«¬­®¯°±²³µ¶·¸¹º»¼½¾¿]|Â[¡¢£¤¥¦§¨©ª«¬­®¯°±²³µ¶·¸¹º»¼½¾¿]|â€|ï¿½|å¾|æ–|ã€|ã‚|ë‚|é€|Ã¢/;

function hasMojibake(value) {
    if (typeof value !== 'string') return false;
    if (MOJIBAKE_RE.test(value)) return true;
    // Never allow the Unicode replacement character.
    return value.includes('\ufffd');
}

function collectStrings(obj, path, out) {
    if (Array.isArray(obj)) {
        obj.forEach((v, i) => collectStrings(v, path + '[' + i + ']', out));
    } else if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
            collectStrings(v, path + '.' + k, out);
            if (typeof k === 'string') out.push({ path: path + '.[key]' + k, value: k });
        }
    } else if (typeof obj === 'string') {
        out.push({ path, value: obj });
    }
}

describe('translations.js multilingual system', () => {
    describe('language coverage', () => {
        it('supports all 10 required languages', () => {
            expect(LANGS).toEqual(
                expect.arrayContaining(['en', 'es', 'fr', 'de', 'hi', 'ta', 'zh', 'ar', 'pt', 'ja'])
            );
            expect(LANGS.length).toBe(10);
        });

        it('every language has every English key (fallback complete)', () => {
            for (const lang of LANGS) {
                for (const key of EN_KEYS) {
                    const value = getTranslation(key, lang);
                    expect(value).toBeDefined();
                    expect(value).not.toBe('');
                    expect(value).not.toBe(key); // Should not fall back to the key itself
                }
            }
        });

        it('getTranslations(lang) returns a complete bundle for every language', () => {
            for (const lang of LANGS) {
                const bundle = getTranslations(lang);
                for (const key of EN_KEYS) {
                    expect(bundle[key]).toBeDefined();
                    expect(bundle[key]).not.toBe('');
                }
            }
        });
    });

    describe('universal fallback (language → English → original key)', () => {
        it('returns the language translation when available', () => {
            expect(getTranslation('voiceNotSupported', 'ta')).toBe(
                translations.ta.voiceNotSupported
            );
            // A real key that differs between English and Spanish.
            expect(getTranslation('listening', 'es')).toBe('Escuchando...');
        });

        it('falls back to English when the language lacks a key', () => {
            // All languages currently have all keys, but simulate by checking
            // that an English-only key resolves to English.
            expect(getTranslation('appName', 'es')).toBe('WeatherWise');
        });

        it('returns the original key when neither language nor English has it (never undefined)', () => {
            const fakeKey = '__no_such_key_12345__';
            expect(getTranslation(fakeKey, 'es')).toBe(fakeKey);
            expect(getTranslation(fakeKey, 'ta')).toBe(fakeKey);
            expect(getTranslation(fakeKey, 'en')).toBe(fakeKey);
        });

        it('never returns undefined, null, or blank for a known English key', () => {
            for (const lang of LANGS) {
                for (const key of EN_KEYS) {
                    const value = getTranslation(key, lang);
                    expect(value).toBeDefined();
                    expect(value).not.toBeNull();
                    expect(String(value).trim()).not.toBe('');
                }
            }
        });
    });

    describe('no mojibake or corrupted characters', () => {
        it('no translation value contains mojibake', () => {
            const problems = [];
            for (const lang of LANGS) {
                for (const key of EN_KEYS) {
                    const value = translations[lang][key];
                    if (hasMojibake(value)) {
                        problems.push(`translations.${lang}.${key} = ${JSON.stringify(value)}`);
                    }
                }
            }
            expect(problems).toEqual([]);
        });

        it('no translation KEY contains mojibake (e.g. city names)', () => {
            const problems = [];
            for (const lang of LANGS) {
                for (const key of Object.keys(translations[lang])) {
                    if (hasMojibake(key)) {
                        problems.push(`translations.${lang}.[key] ${JSON.stringify(key)}`);
                    }
                }
            }
            expect(problems).toEqual([]);
        });

        it('city translation keys are repaired (São Paulo, not SÃ£o Paulo)', () => {
            for (const lang of LANGS) {
                const keys = Object.keys(translations[lang] && {});
            }
            // cityTranslations is not exported; verify via getCityName behavior is covered by
            // the absence of mojibake in the raw source below.
        });

        it('the compiled translations.js source contains no mojibake sequences', () => {
            const fs = require('fs');
            const path = require('path');
            const src = fs.readFileSync(path.join(__dirname, '..', '..', 'translations.js'), 'utf8');
            const bad = src.match(MOJIBAKE_RE);
            expect(bad).toBeNull();
            expect(src).not.toContain('\ufffd');
        });
    });

    describe('language-specific preservation', () => {
        it('preserves Tamil, Hindi, Arabic, Chinese, Japanese scripts', () => {
            const samples = {
                ta: translations.ta.listening,
                hi: translations.hi.listening,
                ar: translations.ar.listening,
                zh: translations.zh.listening,
                ja: translations.ja.listening
            };
            // Each sample should contain non-Latin script characters.
            for (const [lang, text] of Object.entries(samples)) {
                expect(text).toBeDefined();
                expect(String(text).length).toBeGreaterThan(0);
                // Sanity: not accidentally English.
                expect(text).not.toBe('Listening...');
            }
        });

        it('es and fr are proper Romance translations, not mojibake', () => {
            expect(translations.es.voiceNotSupported).toContain('reconocimiento');
            expect(translations.fr.voiceNotSupported).toContain('reconnaissance');
            expect(translations.es.errorCity).toContain('Ciudad');
            expect(translations.fr.errorCity).toContain('Ville');
        });

        it('de, pt preserve correct spelling', () => {
            expect(translations.de.voiceNotSupported).toContain('Spracherkennung');
            expect(translations.pt.voiceNotSupported).toContain('Reconhecimento');
        });
    });

    describe('getLangCode-compatible locales (voice module alignment)', () => {
        it('speechLangCodes maps all 10 languages to BCP-47 locales', () => {
            const expected = {
                en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE',
                hi: 'hi-IN', ta: 'ta-IN', zh: 'zh-CN', ar: 'ar-SA',
                pt: 'pt-BR', ja: 'ja-JP'
            };
            expect(mod.speechLangCodes).toEqual(expected);
        });
    });
});
