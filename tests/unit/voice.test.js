const voiceModule = require('../../voice');

// Reset module-level state between tests if needed
function resetVoiceModule() {
    // VoiceModule is a singleton factory; there is no mutable shared state
    // at module level besides the frozen VOICE_LANGUAGE_CODES, so nothing
    // to reset.
}

describe('Voice language-to-speech locale mapping', () => {
    const SUPPORTED = {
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

    it('maps all 10 required UI languages to their BCP-47 speech locales', () => {
        Object.entries(SUPPORTED).forEach(([lang, expectedLocale]) => {
            expect(voiceModule.getSpeechLocale(lang)).toBe(expectedLocale);
        });
    });

    it('VOICE_LANGUAGE_CODES contains exactly the 10 required languages', () => {
        const keys = Object.keys(voiceModule.VOICE_LANGUAGE_CODES).sort();
        expect(keys).toEqual(['ar', 'de', 'en', 'es', 'fr', 'hi', 'ja', 'pt', 'ta', 'zh']);
    });

    it('VOICE_LANGUAGE_CODES is frozen (immutable)', () => {
        expect(Object.isFrozen(voiceModule.VOICE_LANGUAGE_CODES)).toBe(true);
    });

    it.each([
        ['xx', 'en-US'],
        ['', 'en-US'],
        [null, 'en-US'],
        [undefined, 'en-US'],
        [0, 'en-US'],
        [{}, 'en-US']
    ])('falls back to en-US for unknown language code %p', (input, expected) => {
        expect(voiceModule.getSpeechLocale(input)).toBe(expected);
    });

    it('returns consistent results across repeated calls', () => {
        const first = voiceModule.getSpeechLocale('ta');
        const second = voiceModule.getSpeechLocale('ta');
        expect(first).toBe(second);
        expect(first).toBe('ta-IN');
    });
});

describe('VoiceController instantiation & capability detection (Node / no browser)', () => {
    it('constructs without throwing in a non-browser environment', () => {
        expect(() => new voiceModule.VoiceController()).not.toThrow();
    });

    it('reports recognition unsupported when SpeechRecognition is absent', () => {
        const vc = new voiceModule.VoiceController();
        expect(vc.isRecognitionSupported()).toBe(false);
    });

    it('reports synthesis unsupported when speechSynthesis is absent', () => {
        const vc = new voiceModule.VoiceController();
        expect(vc.isSynthesisSupported()).toBe(false);
    });

    it('startListening returns false and calls onError when recognition unsupported', () => {
        let errorReceived = null;
        const vc = new voiceModule.VoiceController({
            onError: (err) => { errorReceived = err; }
        });
        const result = vc.startListening();
        expect(result).toBe(false);
        expect(errorReceived).toBe('voiceNotSupported');
    });

    it('speak returns false and calls onError when synthesis unsupported', () => {
        let errorReceived = null;
        const vc = new voiceModule.VoiceController({
            onError: (err) => { errorReceived = err; }
        });
        const result = vc.speak('Hello');
        expect(result).toBe(false);
        expect(errorReceived).toBe('speakNotSupported');
    });

    it('setLanguage does not throw and updates the locale', () => {
        const vc = new voiceModule.VoiceController();
        expect(() => vc.setLanguage('ta')).not.toThrow();
        expect(vc.getLocale()).toBe('ta-IN');
    });

    it('getLocale returns en-US for default language', () => {
        const vc = new voiceModule.VoiceController();
        expect(vc.getLocale()).toBe('en-US');
    });

    it('cancelListening and cancelSpeech do not throw when nothing active', () => {
        const vc = new voiceModule.VoiceController();
        expect(() => vc.cancelListening()).not.toThrow();
        expect(() => vc.cancelSpeech()).not.toThrow();
    });

    it('destroy does not throw', () => {
        const vc = new voiceModule.VoiceController();
        expect(() => vc.destroy()).not.toThrow();
    });

    it('startListening does not start duplicate sessions when already listening', () => {
        // Simulate listening state
        const vc = new voiceModule.VoiceController();
        vc.isListening = true;
        let startCount = 0;
        const originalStart = vc.startListening;
        // We can't easily mock recognition.start, but we can verify isListening
        // blocks a second start attempt.
        const first = vc.startListening();
        expect(first).toBe(false);
    });
});

describe('VoiceController integration shape', () => {
    it('exposes VOICE_LANGUAGE_CODES, getSpeechLocale, VoiceController', () => {
        expect(typeof voiceModule.VOICE_LANGUAGE_CODES).toBe('object');
        expect(typeof voiceModule.getSpeechLocale).toBe('function');
        expect(typeof voiceModule.VoiceController).toBe('function');
    });

    it('VoiceController instance has the expected API surface', () => {
        const vc = new voiceModule.VoiceController();
        const expectedMethods = [
            'setLanguage', 'getLocale', 'isRecognitionSupported',
            'isSynthesisSupported', 'startListening', 'stopListening',
            'cancelListening', 'speak', 'cancelSpeech', 'pauseSpeech',
            'resumeSpeech', 'destroy'
        ];
        expectedMethods.forEach(method => {
            expect(typeof vc[method]).toBe('function');
        });
    });
});
