const WEATHERWISE_SERVICE_WORKER = './service-worker.js';

function registerWeatherWiseServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    window.addEventListener('load', () => {
        navigator.serviceWorker.register(WEATHERWISE_SERVICE_WORKER)
            .catch(error => console.warn('WeatherWise offline support is unavailable.', error));
    });
}

function setupInstallPrompt() {
    let deferredPrompt = null;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    if (!isMobile || isStandalone || sessionStorage.getItem('weatherwise_install_dismissed')) return;

    // Resolve the UI language the same way app.js does (localStorage, default en)
    // so the install prompt matches the selected language even though it may
    // render before app.js has finished loading preferences.
    const savedLang = (typeof localStorage !== 'undefined' && localStorage.getItem('weatherwise_lang')) || 'en';
    const lang = savedLang;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const title = typeof getTranslation === 'function' ? getTranslation('installTitle', lang) : 'Install WeatherWise';
    const copy = typeof getTranslation === 'function'
        ? getTranslation(isIos ? 'installIphoneCopy' : 'installCopy', lang)
        : (isIos ? 'Tap Share, then Add to Home Screen.' : 'Keep your forecast one tap away, even offline.');
    const installLabel = typeof getTranslation === 'function' ? getTranslation('installButton', lang) : 'Install';
    const laterLabel = typeof getTranslation === 'function' ? getTranslation('installLater', lang) : 'Later';
    const dismissAria = typeof getTranslation === 'function' ? getTranslation('dismissInstall', lang) : 'Dismiss install prompt';
    const prompt = document.createElement('aside');
    prompt.className = 'install-prompt';
    prompt.setAttribute('aria-live', 'polite');
    prompt.innerHTML = `
        <div class="install-prompt-content">
            <strong class="install-prompt-title">${title}</strong>
            <span class="install-prompt-copy">${copy}</span>
        </div>
        <div class="install-prompt-actions">
            <button class="install-prompt-install" type="button">${installLabel}</button>
            <button class="install-prompt-dismiss" type="button" aria-label="${dismissAria}">${laterLabel}</button>
        </div>`;
    document.body.appendChild(prompt);

    const installButton = prompt.querySelector('.install-prompt-install');
    const dismissButton = prompt.querySelector('.install-prompt-dismiss');

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        deferredPrompt = event;
        prompt.hidden = false;
    });

    installButton.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        prompt.remove();
    });

    dismissButton.addEventListener('click', () => {
        sessionStorage.setItem('weatherwise_install_dismissed', 'true');
        prompt.remove();
    });

    if (!/iPhone|iPad|iPod/i.test(navigator.userAgent)) prompt.hidden = true;
    window.addEventListener('appinstalled', () => prompt.remove());
}

registerWeatherWiseServiceWorker();
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupInstallPrompt, { once: true });
} else {
    setupInstallPrompt();
}
