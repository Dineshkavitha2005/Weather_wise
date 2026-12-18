const WEATHERWISE_SERVICE_WORKER = './service-worker.js';
const INSTALL_DISMISSED_SESSION_KEY = 'weatherwise_install_dismissed';
const INSTALL_DISMISSED_AT_KEY = 'weatherwise_install_dismissed_at';
const INSTALL_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

let deferredInstallPrompt = null;
let swRegistration = null;
let swReloading = false;
let swListenersAttached = false;
let hasActiveController = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? Boolean(navigator.serviceWorker.controller)
    : false;
let userTriggeredUpdate = false;
let installPromptEl = null;
let updateBannerEl = null;
let updateBannerDismissed = false;

function resolvePwaLang() {
    try {
        return localStorage.getItem('weatherwise_lang') || document.documentElement.lang || 'en';
    } catch (error) {
        return document.documentElement.lang || 'en';
    }
}

function tPwa(key, fallback) {
    const lang = resolvePwaLang();
    if (typeof getTranslation === 'function') {
        const value = getTranslation(key, lang);
        if (value && value !== key) return value;
    }
    return fallback;
}

function isMobileDevice() {
    const ua = navigator.userAgent || '';
    return /Android|iPhone|iPad|iPod/i.test(ua)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isIosDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandaloneMode() {
    const standaloneMatch = typeof window.matchMedia === 'function'
        && window.matchMedia('(display-mode: standalone)').matches;
    return standaloneMatch || window.navigator.standalone === true;
}

function isInstallDismissed() {
    try {
        if (sessionStorage.getItem(INSTALL_DISMISSED_SESSION_KEY) === 'true') return true;
        const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISSED_AT_KEY));
        if (Number.isFinite(dismissedAt) && dismissedAt > 0) {
            if (Date.now() - dismissedAt < INSTALL_DISMISS_COOLDOWN_MS) return true;
            localStorage.removeItem(INSTALL_DISMISSED_AT_KEY);
        }
    } catch (error) {
        // Storage may be unavailable in restricted contexts.
    }
    return false;
}

function markInstallDismissed() {
    try {
        sessionStorage.setItem(INSTALL_DISMISSED_SESSION_KEY, 'true');
        localStorage.setItem(INSTALL_DISMISSED_AT_KEY, String(Date.now()));
    } catch (error) {
        // Ignore storage errors.
    }
}

function updateInstallPromptText() {
    if (!installPromptEl) return;
    const isIos = isIosDevice();
    const titleEl = installPromptEl.querySelector('.install-prompt-title');
    const copyEl = installPromptEl.querySelector('.install-prompt-copy');
    const installBtn = installPromptEl.querySelector('.install-prompt-install');
    const dismissBtn = installPromptEl.querySelector('.install-prompt-dismiss');

    if (titleEl) titleEl.textContent = tPwa('installTitle', 'Install WeatherWise');
    if (copyEl) {
        copyEl.textContent = tPwa(
            isIos ? 'installIphoneCopy' : 'installCopy',
            isIos ? 'Tap Share, then Add to Home Screen.' : 'Keep your forecast one tap away, even offline.'
        );
    }
    if (installBtn) installBtn.textContent = tPwa('installButton', 'Install');
    if (dismissBtn) {
        dismissBtn.textContent = isIos ? tPwa('installGotIt', 'Got it') : tPwa('installLater', 'Later');
        dismissBtn.setAttribute('aria-label', tPwa('dismissInstall', 'Dismiss install prompt'));
    }
}

function renderInstallPrompt() {
    if (installPromptEl) return installPromptEl;
    const isIos = isIosDevice();
    const prompt = document.createElement('aside');
    prompt.className = 'install-prompt';
    prompt.setAttribute('aria-live', 'polite');

    const content = document.createElement('div');
    content.className = 'install-prompt-content';
    const titleEl = document.createElement('strong');
    titleEl.className = 'install-prompt-title';
    const copyEl = document.createElement('span');
    copyEl.className = 'install-prompt-copy';
    content.append(titleEl, copyEl);

    const actions = document.createElement('div');
    actions.className = 'install-prompt-actions';

    if (!isIos) {
        const installButton = document.createElement('button');
        installButton.className = 'install-prompt-install';
        installButton.type = 'button';
        installButton.addEventListener('click', async () => {
            if (!deferredInstallPrompt) return;
            installButton.disabled = true;
            try {
                deferredInstallPrompt.prompt();
                const choice = await deferredInstallPrompt.userChoice;
                if (!choice || choice.outcome === 'dismissed') {
                    markInstallDismissed();
                }
            } catch (error) {
                // Ignore prompt rejection errors.
            } finally {
                deferredInstallPrompt = null;
                prompt.remove();
                installPromptEl = null;
            }
        });
        actions.appendChild(installButton);
    }

    const dismissButton = document.createElement('button');
    dismissButton.className = 'install-prompt-dismiss';
    dismissButton.type = 'button';
    dismissButton.addEventListener('click', () => {
        markInstallDismissed();
        prompt.remove();
        installPromptEl = null;
    });
    actions.appendChild(dismissButton);

    prompt.append(content, actions);
    document.body.appendChild(prompt);
    installPromptEl = prompt;
    updateInstallPromptText();
    return prompt;
}

function setupInstallPrompt() {
    if (!isMobileDevice() || isStandaloneMode() || isInstallDismissed()) return;

    const isIos = isIosDevice();
    if (isIos) {
        const prompt = renderInstallPrompt();
        prompt.hidden = false;
    } else if (deferredInstallPrompt) {
        const prompt = renderInstallPrompt();
        prompt.hidden = false;
    }
}

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;

    if (!isMobileDevice() || isStandaloneMode() || isInstallDismissed()) return;
    const ensurePrompt = () => {
        const prompt = renderInstallPrompt();
        prompt.hidden = false;
    };
    if (document.body) {
        ensurePrompt();
    } else {
        document.addEventListener('DOMContentLoaded', ensurePrompt, { once: true });
    }
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    markInstallDismissed();
    if (installPromptEl) {
        installPromptEl.remove();
        installPromptEl = null;
    }
});

function updateUpdateBannerText() {
    if (!updateBannerEl) return;
    const titleEl = updateBannerEl.querySelector('.sw-update-title');
    const copyEl = updateBannerEl.querySelector('.sw-update-copy');
    const applyBtn = updateBannerEl.querySelector('.sw-update-apply');
    const dismissBtn = updateBannerEl.querySelector('.sw-update-dismiss');

    if (titleEl) titleEl.textContent = tPwa('updateTitle', 'Update available');
    if (copyEl) copyEl.textContent = tPwa('updateCopy', 'A new version of WeatherWise is ready.');
    if (applyBtn) applyBtn.textContent = tPwa('updateButton', 'Refresh');
    if (dismissBtn) dismissBtn.textContent = tPwa('updateLater', 'Later');
}

function applyServiceWorkerUpdate(registration = swRegistration) {
    const waiting = registration && registration.waiting;
    if (!waiting) return false;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
}

function notifyUpdateAvailable(registration) {
    if (updateBannerDismissed || !registration || !registration.waiting) return;
    if (updateBannerEl) {
        updateBannerEl.hidden = false;
        updateUpdateBannerText();
        return;
    }

    const mountBanner = () => {
        if (updateBannerEl || updateBannerDismissed) return;
        const banner = document.createElement('aside');
        banner.className = 'sw-update-banner';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');

        const content = document.createElement('div');
        content.className = 'sw-update-content';
        const titleEl = document.createElement('strong');
        titleEl.className = 'sw-update-title';
        const copyEl = document.createElement('span');
        copyEl.className = 'sw-update-copy';
        content.append(titleEl, copyEl);

        const actions = document.createElement('div');
        actions.className = 'sw-update-actions';

        const applyButton = document.createElement('button');
        applyButton.className = 'sw-update-apply';
        applyButton.type = 'button';
        applyButton.addEventListener('click', () => {
            applyButton.disabled = true;
            userTriggeredUpdate = true;
            if (!applyServiceWorkerUpdate(registration)) {
                window.location.reload();
            }
        });

        const dismissButton = document.createElement('button');
        dismissButton.className = 'sw-update-dismiss';
        dismissButton.type = 'button';
        dismissButton.addEventListener('click', () => {
            updateBannerDismissed = true;
            banner.remove();
            updateBannerEl = null;
        });

        actions.append(applyButton, dismissButton);
        banner.append(content, actions);
        document.body.appendChild(banner);
        updateBannerEl = banner;
        updateUpdateBannerText();
    };

    if (document.body) {
        mountBanner();
    } else {
        document.addEventListener('DOMContentLoaded', mountBanner, { once: true });
    }
}

function trackInstallingWorker(registration, worker) {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            updateBannerDismissed = false;
            notifyUpdateAvailable(registration);
        }
    });
}

async function registerWeatherWiseServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;

    hasActiveController = Boolean(navigator.serviceWorker.controller);

    if (!swListenersAttached) {
        swListenersAttached = true;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!hasActiveController && !userTriggeredUpdate) {
                hasActiveController = true;
                return;
            }
            if (swReloading) return;
            swReloading = true;
            window.location.reload();
        });

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && swRegistration) {
                swRegistration.update().catch(() => {});
            }
        });
    }

    try {
        const registration = await navigator.serviceWorker.register(WEATHERWISE_SERVICE_WORKER, { scope: './' });
        if (!registration) return null;
        if (swRegistration === registration) return registration;
        swRegistration = registration;

        if (registration.waiting && navigator.serviceWorker.controller) {
            notifyUpdateAvailable(registration);
        }

        if (registration.installing) {
            trackInstallingWorker(registration, registration.installing);
        }

        registration.addEventListener('updatefound', () => {
            trackInstallingWorker(registration, registration.installing);
        });

        return registration;
    } catch (error) {
        console.warn('WeatherWise offline support is unavailable.', error);
        return null;
    }
}

function initPwa() {
    if (document.readyState === 'complete') {
        registerWeatherWiseServiceWorker();
    } else {
        window.addEventListener('load', () => {
            registerWeatherWiseServiceWorker();
        }, { once: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setupInstallPrompt, { once: true });
    } else {
        setupInstallPrompt();
    }

    window.addEventListener('weatherwise:languagechange', () => {
        updateInstallPromptText();
        updateUpdateBannerText();
    });
}

window.WeatherWisePWA = {
    registerServiceWorker: registerWeatherWiseServiceWorker,
    applyUpdate: applyServiceWorkerUpdate,
    getRegistration: () => swRegistration,
    canInstall: () => Boolean(deferredInstallPrompt)
};

initPwa();
