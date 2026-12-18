// voice.js - Centralized voice input and speech output for WeatherWise.
//
// This module is the SINGLE source of truth for:
//   - Language-to-speech locale mapping (VOICE_LANGUAGE_CODES)
//   - SpeechRecognition (voice input) management
//   - speechSynthesis (text-to-speech) management
//
// Every voice-related component reads locale data from here. The map is
// frozen (immutable) so nothing can accidentally mutate it.

(function (root, factory) {
    'use strict';

    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.VoiceModule = factory();
    }
}(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    // ==========================================
    // Centralized language-to-speech locale map
    // ==========================================
    // UI language code -> BCP-47 speech locale.
    // This is the ONLY definition. Do not duplicate elsewhere.
    const VOICE_LANGUAGE_CODES = Object.freeze({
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
    });

    /**
     * Resolve a UI language code to a BCP-47 speech locale.
     * Falls back to en-US for unknown / missing codes.
     *
     * @param {string|undefined|null} lang UI language code (e.g. 'hi')
     * @returns {string} BCP-47 locale (e.g. 'hi-IN')
     */
    function getSpeechLocale(lang) {
        if (!lang || typeof lang !== 'string') {
            return VOICE_LANGUAGE_CODES.en;
        }
        return VOICE_LANGUAGE_CODES[lang] || VOICE_LANGUAGE_CODES.en;
    }

    // ==========================================
    // VoiceController
    // ==========================================
    // Manages SpeechRecognition (input) and speechSynthesis (output) with
    // start/stop/cancel states, exact-match voice selection with regional
    // and browser-default fallbacks, and defensive error handling so that
    // voice errors can never crash the application.
    //
    // All Web Speech API calls are wrapped in try/catch. All callbacks are
    // invoked inside try/catch. The controller never throws.

    function VoiceController(options = {}) {
        const defaults = {
            onResult: () => {},      // (transcript, isFinal)
            onStart: () => {},       // recognition start / utterance start
            onEnd: () => {},         // recognition end / utterance end
            onError: () => {},       // (errorCode)
            onLangChange: () => {}   // (resolvedLocale)
        };
        this.options = Object.assign({}, defaults, options);

        // Safe detection in non-browser environments (Node/vitest)
        const hasWindow = typeof window !== 'undefined' && window !== null;
        this._win = hasWindow ? window : null;

        this.supportedRecognition = hasWindow &&
            ('SpeechRecognition' in this._win || 'webkitSpeechRecognition' in this._win);
        this.supportedSynthesis = hasWindow && 'speechSynthesis' in this._win;
        this.synthesis = this.supportedSynthesis ? this._win.speechSynthesis : null;

        this.recognition = null;
        this.currentLang = 'en';
        this.isListening = false;
        this.isSpeaking = false;
        this.isPaused = false;
        this.utterance = null;

        this._initRecognition();
    }

    VoiceController.prototype._initRecognition = function () {
        if (!this.supportedRecognition) {
            return;
        }
        try {
            const SpeechRecognition = this._win.SpeechRecognition || this._win.webkitSpeechRecognition;
            this.recognition = new SpeechRecognition();
            this.recognition.continuous = false;
            this.recognition.interimResults = true;
            this._applyLang();

            const self = this;
            this.recognition.onstart = function () {
                self.isListening = true;
                safeCallback(self.options.onStart);
            };
            this.recognition.onresult = function (event) {
                try {
                    const transcript = event.results[0][0].transcript;
                    const isFinal = Boolean(event.results[0].isFinal);
                    safeCallback(self.options.onResult, transcript, isFinal);
                } catch (err) {
                    safeCallback(self.options.onError, 'recognition-result-error');
                }
            };
            this.recognition.onerror = function (event) {
                self.isListening = false;
                safeCallback(self.options.onError, event.error || 'recognition-error');
            };
            this.recognition.onend = function () {
                self.isListening = false;
                safeCallback(self.options.onEnd);
            };
        } catch (err) {
            // Browser threw while constructing recognition — treat as unsupported
            this.supportedRecognition = false;
            this.recognition = null;
            safeCallback(this.options.onError, 'recognition-init-error');
        }
    };

    VoiceController.prototype._applyLang = function () {
        const locale = getSpeechLocale(this.currentLang);
        if (this.recognition) {
            try {
                this.recognition.lang = locale;
            } catch (err) {
                // Browser may reject the locale; continue with default
            }
        }
        if (this.utterance) {
            try {
                this.utterance.lang = locale;
            } catch (err) {
                // ignore
            }
        }
        safeCallback(this.options.onLangChange, locale);
    };

    VoiceController.prototype.setLanguage = function (lang) {
        this.currentLang = lang || 'en';
        this._applyLang();
    };

    VoiceController.prototype.getLocale = function () {
        return getSpeechLocale(this.currentLang);
    };

    VoiceController.prototype.isRecognitionSupported = function () {
        return Boolean(this.supportedRecognition);
    };

    VoiceController.prototype.isSynthesisSupported = function () {
        return Boolean(this.supportedSynthesis);
    };

    // ---- Recognition (voice input) ----

    /**
     * Start a recognition session. Returns false (and does not start) if a
     * session is already active, preventing multiple simultaneous sessions.
     * @returns {boolean}
     */
    VoiceController.prototype.startListening = function () {
        if (!this.supportedRecognition) {
            safeCallback(this.options.onError, 'voiceNotSupported');
            return false;
        }
        if (this.isListening) {
            // Already listening — prevent duplicate sessions
            return false;
        }
        if (!this.recognition) {
            safeCallback(this.options.onError, 'recognition-unavailable');
            return false;
        }
        try {
            this.recognition.start();
            return true;
        } catch (err) {
            safeCallback(this.options.onError, err.message || 'recognition-start-error');
            return false;
        }
    };

    VoiceController.prototype.stopListening = function () {
        if (this.recognition && this.isListening) {
            try {
                this.recognition.stop();
            } catch (err) {
                // ignore — stop may throw if already stopping
            }
        }
        this.isListening = false;
    };

    VoiceController.prototype.cancelListening = function () {
        if (this.recognition) {
            try {
                if (typeof this.recognition.abort === 'function') {
                    this.recognition.abort();
                } else {
                    this.recognition.stop();
                }
            } catch (err) {
                // ignore
            }
        }
        this.isListening = false;
    };

    // ---- Synthesis (speech output) ----

    /**
     * Speak text. Cancels any ongoing utterance first.
     * @param {string} text
     * @param {object} opts { rate, pitch, volume }
     * @returns {boolean}
     */
    VoiceController.prototype.speak = function (text, opts = {}) {
        if (!this.supportedSynthesis) {
            safeCallback(this.options.onError, 'speakNotSupported');
            return false;
        }
        if (!text || String(text).trim().length === 0) {
            return false;
        }

        // Cancel any ongoing speech before starting new
        this.cancelSpeech();

        try {
            const utterance = new SpeechSynthesisUtterance(String(text));
            utterance.lang = getSpeechLocale(this.currentLang);
            utterance.rate = opts.rate != null ? opts.rate : 0.9;
            utterance.pitch = opts.pitch != null ? opts.pitch : 1;
            utterance.volume = opts.volume != null ? opts.volume : 1;

            // Voice selection: exact -> regional -> browser default
            const voice = this._selectVoice(utterance.lang);
            if (voice) {
                utterance.voice = voice;
            }

            const self = this;
            utterance.onstart = function () {
                self.isSpeaking = true;
                safeCallback(self.options.onStart);
            };
            utterance.onend = function () {
                self.isSpeaking = false;
                self.utterance = null;
                safeCallback(self.options.onEnd);
            };
            utterance.onerror = function (event) {
                self.isSpeaking = false;
                self.utterance = null;
                safeCallback(self.options.onError, event.error || 'speech-error');
            };

            this.utterance = utterance;
            this.synthesis.speak(utterance);
            return true;
        } catch (err) {
            this.isSpeaking = false;
            this.utterance = null;
            safeCallback(this.options.onError, err.message || 'speak-error');
            return false;
        }
    };

    /**
     * Select the best available voice for a locale.
     * 1. Exact full-locale match (e.g. 'en-US')
     * 2. Regional language-subtag match (e.g. 'en' matches 'en-GB')
     * 3. null -> browser default (utterance.lang alone)
     */
    VoiceController.prototype._selectVoice = function (lang) {
        if (!this.synthesis) return null;
        let voices = [];
        try {
            voices = this.synthesis.getVoices() || [];
        } catch (err) {
            return null;
        }
        if (!voices.length) return null;

        // 1. Exact match
        let match = voices.find(function (v) { return v.lang === lang; });
        if (match) return match;

        // 2. Regional match (language subtag only)
        const primary = String(lang).split('-')[0];
        match = voices.find(function (v) {
            return String(v.lang).split('-')[0] === primary;
        });
        if (match) return match;

        // 3. No match — browser default
        return null;
    };

    VoiceController.prototype.cancelSpeech = function () {
        if (this.synthesis) {
            try {
                this.synthesis.cancel();
            } catch (err) {
                // ignore
            }
        }
        this.isSpeaking = false;
        this.isPaused = false;
        this.utterance = null;
    };

    VoiceController.prototype.pauseSpeech = function () {
        if (this.synthesis && this.isSpeaking && !this.isPaused) {
            try {
                if (typeof this.synthesis.pause === 'function') {
                    this.synthesis.pause();
                    this.isPaused = true;
                }
            } catch (err) {
                // ignore
            }
        }
    };

    VoiceController.prototype.resumeSpeech = function () {
        if (this.synthesis && this.isPaused) {
            try {
                if (typeof this.synthesis.resume === 'function') {
                    this.synthesis.resume();
                    this.isPaused = false;
                }
            } catch (err) {
                // ignore
            }
        }
    };

    // ---- Lifecycle ----

    VoiceController.prototype.destroy = function () {
        this.cancelListening();
        this.cancelSpeech();
        this.recognition = null;
        this.utterance = null;
    };

    // ==========================================
    // Internal helpers
    // ==========================================

    function safeCallback(fn) {
        if (typeof fn !== 'function') return;
        try {
            fn.apply(null, Array.prototype.slice.call(arguments, 1));
        } catch (err) {
            // Never let a voice callback crash the application
        }
    }

    return {
        VOICE_LANGUAGE_CODES,
        getSpeechLocale,
        VoiceController
    };
}));
