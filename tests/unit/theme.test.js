const { resolveTheme, toggle, isDark, getSystemTheme, DEFAULT_THEME, STORAGE_KEY } = require('../../theme');

describe('ThemeModule - single source of truth for application theme', () => {
    describe('resolveTheme (saved > system > default)', () => {
        it('uses the saved user preference when present', () => {
            expect(resolveTheme('dark')).toBe('dark');
            expect(resolveTheme('light')).toBe('light');
        });

        it('falls back to system preference when no saved theme', () => {
            // In the Node test environment, matchMedia is unavailable,
            // so getSystemTheme() returns null and the default is used.
            expect(resolveTheme(null)).toBe(DEFAULT_THEME);
            expect(resolveTheme(undefined)).toBe(DEFAULT_THEME);
            expect(resolveTheme('')).toBe(DEFAULT_THEME);
        });

        it('defaults to light when saved value is invalid', () => {
            expect(resolveTheme('invalid')).toBe(DEFAULT_THEME);
            expect(resolveTheme(null)).toBe(DEFAULT_THEME);
        });
    });

    describe('toggle', () => {
        it('switches light to dark', () => {
            expect(toggle('light')).toBe('dark');
        });

        it('switches dark to light', () => {
            expect(toggle('dark')).toBe('light');
        });
    });

    describe('isDark', () => {
        it('returns true for dark theme', () => {
            expect(isDark('dark')).toBe(true);
        });

        it('returns false for light theme', () => {
            expect(isDark('light')).toBe(false);
        });
    });

    describe('constants', () => {
        it('exports DEFAULT_THEME as light', () => {
            expect(DEFAULT_THEME).toBe('light');
        });

        it('exports STORAGE_KEY', () => {
            expect(STORAGE_KEY).toBe('weatherwise_theme');
        });
    });

    describe('getSystemTheme (graceful in non-browser environments)', () => {
        it('returns null when matchMedia is unavailable (Node)', () => {
            // Node/vitest environment has no window.matchMedia
            expect(getSystemTheme()).toBeNull();
        });
    });
});
