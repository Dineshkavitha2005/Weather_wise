// theme.js - Single source of truth for application theme.
//
// Provides pure, DOM-free theme logic that can be unit-tested in Node:
//   - resolveTheme(savedTheme): saved > system-preference > default('light')
//   - getSystemTheme(): reads window.matchMedia('(prefers-color-scheme: dark)')
//   - toggle(theme): light <-> dark
//   - isDark(theme)
//
// DOM effects (setting data-theme, updating the toggle icon, syncing the map)
// live in app.js and weatherMap.js and consume this module via window.ThemeModule.

(function (root, factory) {
    'use strict';

    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ThemeModule = factory();
    }
}(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    const STORAGE_KEY = 'weatherwise_theme';
    const DEFAULT_THEME = 'light';

    // Detect the operating-system color-scheme preference.
    // Returns 'dark', 'light', or null when there is no preference / no matchMedia.
    function getSystemTheme() {
        if (typeof window !== 'undefined' && window.matchMedia) {
            if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
                return 'dark';
            }
            if (window.matchMedia('(prefers-color-scheme: light)').matches) {
                return 'light';
            }
        }
        return null;
    }

    // Resolve the effective theme following the precedence:
    //   1. Explicitly saved user preference (localStorage)
    //   2. System color-scheme preference
    //   3. Default ('light')
    function resolveTheme(savedTheme) {
        if (savedTheme === 'light' || savedTheme === 'dark') {
            return savedTheme;
        }
        const system = getSystemTheme();
        if (system === 'light' || system === 'dark') {
            return system;
        }
        return DEFAULT_THEME;
    }

    // Toggle between the two themes.
    function toggle(theme) {
        return theme === 'dark' ? 'light' : 'dark';
    }

    function isDark(theme) {
        return theme === 'dark';
    }

    return {
        STORAGE_KEY,
        DEFAULT_THEME,
        getSystemTheme,
        resolveTheme,
        toggle,
        isDark
    };
}));
