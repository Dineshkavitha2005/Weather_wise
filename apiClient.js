// apiClient.js - Centralized HTTP client for every weather-related request.
// All browser requests (current weather, forecast, geocoding, map data, chatbot)
// must go through this module so that every request gets:
//   - an AbortController timeout
//   - a response.ok check
//   - safe mapping of HTTP/network failures to stable error codes
//   - payload validation (malformed JSON / incomplete weather data)
//   - user-friendly localized messages that never expose API keys or raw server errors.

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.WeatherApiClient = factory();
    }
}(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    const DEFAULT_TIMEOUT_MS = 10000;
    const DEFAULT_WEATHER_BASE_URL = '/api/weather';
    const DEFAULT_CHAT_BASE_URL = '/api/chat';

    const ERROR_CODES = Object.freeze([
        'OFFLINE',
        'NETWORK_ERROR',
        'TIMEOUT',
        'BAD_REQUEST',
        'UNAUTHORIZED',
        'FORBIDDEN',
        'NOT_FOUND',
        'RATE_LIMITED',
        'SERVER_ERROR',
        'BAD_GATEWAY',
        'SERVICE_UNAVAILABLE',
        'MALFORMED_JSON',
        'INCOMPLETE_PAYLOAD',
        'API_ERROR',
        'CHAT_UNAVAILABLE',
        'CHAT_WEATHER_LOADING',
        'STALE_DATA',
        'OFFLINE_DATA',
        'ABORTED'
    ]);

    // Static, localized, user-facing messages. Server responses are never
    // interpolated here, so raw server errors and credentials can leak nowhere.
    const MESSAGES = {
        OFFLINE: {
            en: 'You appear to be offline. Reconnect and try again.',
            es: 'Parece que no tienes conexion. Reconectate e intenta de nuevo.',
            fr: 'Vous semblez hors ligne. Reconnectez-vous et reessayez.',
            de: 'Sie scheinen offline zu sein. Verbinden Sie sich erneut und versuchen Sie es noch einmal.',
            hi: 'आप ऑफ़लाइन प्रतीत होते हैं। फिर से कनेक्ट करके पुनः प्रयास करें।',
            ta: 'நீங்கள் ஆஃப்லைனில் இருப்பது போல் தெரிகிறது. மீண்டும் இணைத்து முயற்சிக்கவும்.',
            zh: '您似乎处于离线状态。请重新连接后重试。',
            ar: 'يبدو أنك غير متصل بالإنترنت. أعد الاتصال وحاول مرة أخرى.',
            pt: 'Voce parece estar offline. Reconecte e tente novamente.',
            ja: 'オフラインのようです。接続してからもう一度お試しください。'
        },
        RECONNECTED: {
            en: 'Back online. Refreshing the latest weather.',
            es: 'Conexion restablecida. Actualizando el ultimo clima.',
            fr: 'Connexion retablie. Actualisation de la derniere meteo.',
            de: 'Wieder online. Die neuesten Wetterdaten werden aktualisiert.',
            hi: 'वापस ऑनलाइन। नवीनतम मौसम ताज़ा किया जा रहा है।',
            ta: 'மீண்டும் இணைப்பில். சமீபத்திய வானிலை புதுப்பிக்கப்படுகிறது.',
            zh: '已恢复联网，正在刷新最新天气。',
            ar: 'عاد الاتصال بالإنترنت. يتم تحديث أحدث بيانات الطقس.',
            pt: 'Conexao restabelecida. Atualizando o clima mais recente.',
            ja: 'オンラインに復帰しました。最新の天気を更新しています。'
        },
        NETWORK_ERROR: {
            en: 'Unable to reach the weather service. Check your connection and try again.',
            es: 'No se puede conectar con el servicio del clima. Comprueba tu conexion e intenta de nuevo.',
            fr: 'Impossible de joindre le service meteo. Verifiez votre connexion et reessayez.',
            de: 'Der Wetterdienst ist nicht erreichbar. Prufen Sie Ihre Verbindung und versuchen Sie es erneut.',
            hi: 'मौसम सेवा तक नहीं पहुंचा जा सका। अपना कनेक्शन जांचें और फिर से प्रयास करें।',
            ta: 'வானிலை சேவையை அணுக முடியவில்லை. உங்கள் இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
            zh: '无法连接天气服务。请检查网络连接后重试。',
            ar: 'تعذر الوصول إلى خدمة الطقس. تحقق من اتصالك وحاول مرة أخرى.',
            pt: 'Nao foi possivel acessar o servico de clima. Verifique sua conexao e tente novamente.',
            ja: '気象サービスに接続できません。通信環境を確認して再試行してください。'
        },
        TIMEOUT: {
            en: 'The request took too long. Please try again.',
            es: 'La solicitud tardo demasiado. Intentalo de nuevo.',
            fr: 'La requete a pris trop de temps. Veuillez reessayer.',
            de: 'Die Anfrage hat zu lange gedauert. Bitte versuchen Sie es erneut.',
            hi: 'अनुरोध में बहुत अधिक समय लगा। कृपया पुनः प्रयास करें।',
            ta: 'கோரிக்கைக்கு அதிக நேரம் ஆயிற்று. மீண்டும் முயற்சிக்கவும்.',
            zh: '请求超时，请重试。',
            ar: 'استغرق الطلب وقتاً طويلاً. يرجى المحاولة مرة أخرى.',
            pt: 'A requisicao demorou muito. Tente novamente.',
            ja: 'リクエストに時間がかかりすぎました。もう一度お試しください。'
        },
        BAD_REQUEST: {
            en: 'The request could not be processed. Please try again.',
            es: 'No se pudo procesar la solicitud. Intentalo de nuevo.',
            fr: 'La requete n\'a pas pu etre traitee. Veuillez reessayer.',
            de: 'Die Anfrage konnte nicht verarbeitet werden. Bitte versuchen Sie es erneut.',
            hi: 'अनुरोध संसाधित नहीं हो सका। कृपया पुनः प्रयास करें।',
            ta: 'கோரிக்கையை செயல்படுத்த முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
            zh: '无法处理该请求，请重试。',
            ar: 'تعالجت معالجة الطلب. يرجى المحاولة مرة أخرى.',
            pt: 'A requisicao nao pôde ser processada. Tente novamente.',
            ja: 'リクエストを処理できませんでした。もう一度お試しください。'
        },
        UNAUTHORIZED: {
            en: 'The weather service rejected our credentials. The API key may be invalid or expired.',
            es: 'El servicio del clima rechazo nuestras credenciales. La clave API puede ser invalida o haber caducado.',
            fr: 'Le service meteo a rejete nos informations d\'identification. La cle API est peut-etre invalide ou expiree.',
            de: 'Der Wetterdienst hat unsere Zugangsdaten abgelehnt. Der API-Schluessel ist micht gueltig oder abgelaufen.',
            hi: 'मौसम सेवा ने हमारे क्रेडेंशियल अस्वीकार कर दिए। API कुंजी अमान्य या समाप्त हो सकती है।',
            ta: 'வானிலை சேவை எங்கள் நற்சான்றுகளை நிராகரித்தது. API விசை செல்லாததாகவோ காலாவதியானதாகவோ இருக்கலாம்.',
            zh: '天气服务拒绝了我们的凭据。API 密钥可能无效或已过期。',
            ar: 'رفضت خدمة الطقس بيانات الاعتماد الخاصة بنا. قد تكون مفتاح API غير صالح أو منتهي الصلاحية.',
            pt: 'O servico de clima rejeitou nossas credenciais. A chave da API pode ser invalida ou ter expirado.',
            ja: '気象サービスが認証情報を拒否しました。APIキーが無効か期限切れの可能性があります。'
        },
        FORBIDDEN: {
            en: 'You do not have permission to access this weather data.',
            es: 'No tienes permiso para acceder a estos datos del clima.',
            fr: 'Vous n\'avez pas la permission d\'acceder a ces donnees meteo.',
            de: 'Sie haben keine Berechtigung, auf diese Wetterdaten zuzugreifen.',
            hi: 'आपको इन मौसम डेटा तक पहुंचने की अनुमति नहीं है।',
            ta: 'இந்த வானிலை தரவை அணுக உங்களுக்கு அனுமதி இல்லை.',
            zh: '您没有权限访问此天气数据。',
            ar: 'ليس لديك إذن للوصول إلى بيانات الطقس هذه.',
            pt: 'Voce nao tem permissao para acessar estes dados de clima.',
            ja: 'この気象データにアクセスする権限がありません。'
        },
        NOT_FOUND: {
            en: 'City not found. Check the spelling and try again.',
            es: 'Ciudad no encontrada. Revisa la ortografia e intenta de nuevo.',
            fr: 'Ville introuvable. Verifiez l\'orthographe et reessayez.',
            de: 'Stadt nicht gefunden. Prufen Sie die Schreibweise und versuchen Sie es erneut.',
            hi: 'शहर नहीं मिला। वर्तनी जांचें और फिर से प्रयास करें।',
            ta: 'நகரம் கிடைக்கவில்லை. எழுத்துப்பிழையைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
            zh: '未找到该城市。请检查拼写后重试。',
            ar: 'المدينة غير موجودة. تحقق من الإملاء وحاول مرة أخرى.',
            pt: 'Cidade nao encontrada. Verifique a ortografia e tente novamente.',
            ja: '都市が見つかりません。スペルを確認して再試行してください。'
        },
        RATE_LIMITED: {
            en: 'Too many requests right now. Wait a moment and try again.',
            es: 'Demasiadas solicitudes ahora. Espera un momento e intenta de nuevo.',
            fr: 'Trop de requetes pour le moment. Attendez un instant et reessayez.',
            de: 'Zu viele Anfragen im Moment. Warten Sie einen Moment und versuchen Sie es erneut.',
            hi: 'अभी बहुत अधिक अनुरोध हैं। एक क्षण प्रतीक्षा करें और फिर से प्रयास करें।',
            ta: 'இப்போது அதிக கோரிக்கைகள். சிறிது நேரம் காத்திருந்து மீண்டும் முயற்சிக்கவும்。',
            zh: '当前请求过多。请稍候后重试。',
            ar: 'هناك طلبات كثيرة حالياً. انتظر قليلاً وحاول مرة أخرى.',
            pt: 'Muitas requisicoes no momento. Aguarde um instante e tente novamente.',
            ja: '現在リクエストが多すぎます。しばらく待ってから再試行してください。'
        },
        SERVER_ERROR: {
            en: 'Something went wrong on the server. Please try again later.',
            es: 'Algo salio mal en el servidor. Intentalo mas tarde.',
            fr: 'Une erreur est survenue sur le serveur. Veuillez reessayer plus tard.',
            de: 'Auf dem Server ist ein Fehler aufgetreten. Bitte versuchen Sie es spaeter erneut.',
            hi: 'सर्वर में कुछ गलत हो गया। कृपया बाद में पुनः प्रयास करें।',
            ta: 'சேவையகத்தில் ஏதோ தவறு நடந்தது. பின்னர் மீண்டும் முயற்சிக்கவும்.',
            zh: '服务器出现错误，请稍后重试。',
            ar: 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
            pt: 'Algo deu errado no servidor. Tente novamente mais tarde.',
            ja: 'サーバーでエラーが発生しました。後でもう一度お試しください。'
        },
        BAD_GATEWAY: {
            en: 'The weather service returned an invalid response. Please try again later.',
            es: 'El servicio del clima devolvio una respuesta invalida. Intentalo mas tarde.',
            fr: 'Le service meteo a renvoye une reponse invalide. Veuillez reessayer plus tard.',
            de: 'Der Wetterdienst hat eine ungultige Antwort zuruckgegeben. Bitte versuchen Sie es spaeter erneut.',
            hi: 'मौसम सेवा ने अमान्य प्रतिक्रिया लौटाई। कृपया बाद में पुनः प्रयास करें।',
            ta: 'வானிலை சேவை செல்லாத பதிலை அளித்தது. பின்னர் மீண்டும் முயற்சிக்கவும்.',
            zh: '天气服务返回了无效响应，请稍后重试。',
            ar: 'أعادت خدمة الطقس استجابة غير صالحة. يرجى المحاولة لاحقاً.',
            pt: 'O servico de clima retornou uma resposta invalida. Tente novamente mais tarde.',
            ja: '気象サービスから無効な応答がありました。後でもう一度お試しください。'
        },
        SERVICE_UNAVAILABLE: {
            en: 'The weather service is temporarily unavailable. Please try again later.',
            es: 'El servicio del clima no esta disponible temporalmente. Intentalo mas tarde.',
            fr: 'Le service meteo est temporairement indisponible. Veuillez reessayer plus tard.',
            de: 'Der Wetterdienst ist voruebergehend nicht verfugbar. Bitte versuchen Sie es spaeter erneut.',
            hi: 'मौसम सेवा अस्थायी रूप से उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।',
            ta: 'வானிலை சேவை தற்காலிகமாகக் கிடைக்கவில்லை. பின்னர் மீண்டும் முயற்சிக்கவும்.',
            zh: '天气服务暂时不可用，请稍后重试。',
            ar: 'خدمة الطقس غير متاحة مؤقتاً. يرجى المحاولة لاحقاً.',
            pt: 'O servico de clima esta temporariamente indisponivel. Tente novamente mais tarde.',
            ja: '気象サービスは一時的に利用できません。後でもう一度お試しください。'
        },
        MALFORMED_JSON: {
            en: 'The weather service sent data we could not read. Please try again later.',
            es: 'El servicio del clima envio datos que no pudimos leer. Intentalo mas tarde.',
            fr: 'Le service meteo a envoye des donnees illisibles. Veuillez reessayer plus tard.',
            de: 'Der Wetterdienst hat Daten gesendet, die wir nicht lesen konnten. Bitte versuchen Sie es spaeter erneut.',
            hi: 'मौसम सेवा ने ऐसे डेटा भेजे जिन्हें हम पढ़ नहीं सके। कृपया बाद में पुनः प्रयास करें।',
            ta: 'வானிலை சேவை எங்களால் படிக்க முடியாத தரவை அனுப்பியது. பின்னர் மீண்டும் முயற்சிக்கவும்.',
            zh: '天气服务发送了无法解析的数据，请稍后重试。',
            ar: 'أرسلت خدمة الطقس بيانات لا يمكننا قراءتها. يرجى المحاولة لاحقاً。',
            pt: 'O servico de clima enviou dados que nao pudemos ler. Tente novamente mais tarde.',
            ja: '気象サービスから読み取れないデータが届きました。後でもう一度お試しください。'
        },
        INCOMPLETE_PAYLOAD: {
            en: 'The weather service sent incomplete weather data. Please try again later.',
            es: 'El servicio del clima envio datos meteorologicos incompletos. Intentalo mas tarde.',
            fr: 'Le service meteo a envoye des donnees meteo incompletes. Veuillez reessayer plus tard.',
            de: 'Der Wetterdienst hat unvollstandige Wetterdaten gesendet. Bitte versuchen Sie es spaeter erneut.',
            hi: 'मौसम सेवा ने अधूरा मौसम डेटा भेजा। कृपया बाद में पुनः प्रयास करें।',
            ta: 'வானிலை சேவை முழுமையற்ற வானிலைத் தரவை அனுப்பியது. பின்னர் மீண்டும் முயற்சிக்கவும்.',
            zh: '天气服务发送了不完整的天气数据，请稍后重试。',
            ar: 'أرسلت خدمة الطقس بيانات طقس غير مكتملة. يرجى المحاولة لاحقاً。',
            pt: 'O servico de clima enviou dados meteorologicos incompletos. Tente novamente mais tarde.',
            ja: '気象サービスから不完全な気象データが届きました。後でもう一度お試しください。'
        },
        API_ERROR: {
            en: 'The weather request failed. Please try again.',
            es: 'La solicitud del clima fallo. Intentalo de nuevo.',
            fr: 'La requete meteo a echoue. Veuillez reessayer.',
            de: 'Die Wetteranfrage ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
            hi: 'मौसम अनुरोध विफल रहा। कृपया पुनः प्रयास करें।',
            ta: 'வானிலைக் கோரிக்கை தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.',
            zh: '天气请求失败，请重试。',
            ar: 'فشل طلب الطقس. يرجى المحاولة مرة أخرى.',
            pt: 'A requisicao de clima falhou. Tente novamente.',
            ja: '気象リクエストに失敗しました。もう一度お試しください。'
        },
        CHAT_UNAVAILABLE: {
            en: 'I could not reach the AI assistant right now. Please try again.',
            es: 'No pude conectar con el asistente de IA ahora. Intentalo de nuevo.',
            fr: 'Je n\'ai pas pu joindre l\'assistant IA pour le moment. Veuillez reessayer.',
            de: 'Ich kann den KI-Assistenten gerade nicht erreichen. Bitte versuchen Sie es erneut.',
            hi: 'मैं अभी AI सहायक तक नहीं पहुंच सका। कृपया पुनः प्रयास करें।',
            ta: 'இப்போது AI உதவியாளரை அணுக முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
            zh: '目前无法连接 AI 助手，请重试。',
            ar: 'تعذر الوصول إلى المساعد الذكي الآن. يرجى المحاولة مرة أخرى.',
            pt: 'Nao foi possivel acessar o assistente de IA agora. Tente novamente.',
            ja: '今はAIアシスタントに接続できませんでした。もう一度お試しください。'
        },
        CHAT_WEATHER_LOADING: {
            en: 'Weather data is not available yet. Wait a moment and try again.',
            es: 'Los datos del clima aun no estan disponibles. Espera un momento e intenta de nuevo.',
            fr: 'Les donnees meteo ne sont pas encore disponibles. Attendez un instant et reessayez.',
            de: 'Die Wetterdaten sind noch nicht verfugbar. Warten Sie einen Moment und versuchen Sie es erneut.',
            hi: 'मौसम डेटा अभी उपलब्ध नहीं है। एक क्षण प्रतीक्षा करें और फिर से प्रयास करें।',
            ta: 'வானிலைத் தரவு இன்னும் கிடைக்கவில்லை. சிறிது நேரம் காத்திருந்து மீண்டும் முயற்சிக்கவும்.',
            zh: '天气数据尚不可用，请稍候后重试。',
            ar: 'بيانات الطقس غير متاحة بعد. انتظر قليلاً وحاول مرة أخرى.',
            pt: 'Os dados de clima ainda nao estao disponiveis. Aguarde um instante e tente novamente.',
            ja: '気象データはまだ利用できません。少し待ってから再試行してください。'
        },
        STALE_DATA: {
            en: 'Showing saved weather data from {time}. The refresh failed.',
            es: 'Mostrando datos del clima guardados de las {time}. La actualizacion fallo.',
            fr: 'Affichage des donnees meteo enregistrees de {time}. L\'actualisation a echoue.',
            de: 'Gespeicherte Wetterdaten von {time} werden angezeigt. Die Aktualisierung ist fehlgeschlagen.',
            hi: '{time} के सहेजे गए मौसम डेटा दिखाए जा रहे हैं। रिफ्रेश विफल रहा।',
            ta: '{time} நேரத்தில் சேமிக்கப்பட்ட வானிலைத் தரவு காட்டப்படுகிறது. புதுப்பிப்பு தோல்வியடைந்தது.',
            zh: '正在显示 {time} 保存的天气数据。刷新失败。',
            ar: 'عرض بيانات الطقس المحفوظة من {time}. فشل التحديث.',
            pt: 'Exibindo dados de clima salvos de {time}. A atualizacao falhou.',
            ja: '{time} の保存済み気象データを表示しています。更新に失敗しました。'
        },
        OFFLINE_DATA: {
            en: 'You are offline. Showing saved weather data.',
            es: 'Estas sin conexion. Se muestran los datos del clima guardados.',
            fr: 'Vous etes hors ligne. Affichage des donnees meteo enregistrees.',
            de: 'Sie sind offline. Gespeicherte Wetterdaten werden angezeigt.',
            hi: 'आप ऑफ़लाइन हैं। सहेजा गया मौसम डेटा दिखाया जा रहा है।',
            ta: 'நீங்கள் ஆஃப்லைனில் உள்ளீர்கள். சேமிக்கப்பட்ட வானிலைத் தரவு காட்டப்படுகிறது.',
            zh: '您处于离线状态，正在显示保存的天气数据。',
            ar: 'أنت غير متصل. يتم عرض بيانات الطقس المحفوظة.',
            pt: 'Voce esta offline. Exibindo dados de clima salvos.',
            ja: 'オフラインです。保存済みの気象データを表示しています。'
        }
    };

    // Server-supplied error codes (never shown to users) mapped to stable codes.
    const SERVER_CODE_MAP = {
        INVALID_API_KEY: 'UNAUTHORIZED',
        UNAUTHORIZED: 'UNAUTHORIZED',
        CITY_NOT_FOUND: 'NOT_FOUND',
        NOT_FOUND: 'NOT_FOUND',
        RATE_LIMIT: 'RATE_LIMITED',
        RATE_LIMITED: 'RATE_LIMITED',
        TIMEOUT: 'TIMEOUT',
        NETWORK_ERROR: 'NETWORK_ERROR',
        MALFORMED_RESPONSE: 'MALFORMED_JSON',
        INVALID_RESPONSE: 'MALFORMED_JSON',
        INVALID_REQUEST: 'BAD_REQUEST',
        UPSTREAM_SERVER_ERROR: 'SERVER_ERROR',
        UPSTREAM_ERROR: 'SERVER_ERROR',
        SERVER_ERROR: 'SERVER_ERROR',
        CONFIGURATION_ERROR: 'SERVICE_UNAVAILABLE',
        SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
        'invalid-api-key': 'UNAUTHORIZED',
        'rate-limited': 'RATE_LIMITED',
        timeout: 'TIMEOUT',
        'invalid-response': 'MALFORMED_JSON',
        'invalid-request': 'BAD_REQUEST',
        'network-error': 'NETWORK_ERROR',
        'service-error': 'SERVER_ERROR',
        'service-unavailable': 'SERVICE_UNAVAILABLE',
        'method-not-allowed': 'BAD_REQUEST'
    };

    // Chat endpoints surface upstream (OpenAI) failures as generic statuses;
    // translate them into assistant-specific wording for the user.
    const CHAT_CODE_REMAP = {
        NETWORK_ERROR: 'CHAT_UNAVAILABLE',
        FORBIDDEN: 'CHAT_UNAVAILABLE',
        NOT_FOUND: 'CHAT_UNAVAILABLE',
        UNAUTHORIZED: 'CHAT_UNAVAILABLE',
        SERVER_ERROR: 'CHAT_UNAVAILABLE',
        BAD_GATEWAY: 'CHAT_UNAVAILABLE',
        SERVICE_UNAVAILABLE: 'CHAT_UNAVAILABLE',
        MALFORMED_JSON: 'CHAT_UNAVAILABLE'
    };

    const GENERIC_SERVER_CODES = new Set([
        'UPSTREAM_ERROR',
        'UPSTREAM_SERVER_ERROR',
        'SERVER_ERROR',
        'SERVICE_UNAVAILABLE',
        'BAD_GATEWAY'
    ]);

    class WeatherApiError extends Error {
        constructor(code, options = {}) {
            const finalCode = ERROR_CODES.includes(code) ? code : 'API_ERROR';
            super(finalCode);
            this.name = 'WeatherApiError';
            this.code = finalCode;
            this.status = Number.isFinite(options.status) ? options.status : null;
        }
    }

    function getClientConfig() {
        const scope = typeof window !== 'undefined' ? window : globalThis;
        return (scope && scope.WEATHERWISE_CONFIG) || {};
    }

    function resolveTimeoutMs(explicit) {
        const configured = Number(getClientConfig().requestTimeoutMs);
        const value = Number(explicit);
        if (Number.isFinite(value) && value > 0) return value;
        if (Number.isFinite(configured) && configured > 0) return configured;
        return DEFAULT_TIMEOUT_MS;
    }

    function isOffline() {
        return typeof navigator !== 'undefined' && navigator.onLine === false;
    }

    function resolveOfflineFlag(option) {
        if (typeof option === 'function') return Boolean(option());
        if (typeof option === 'boolean') return option;
        return isOffline();
    }

    function getLocalizedMessage(code, lang, params) {
        const table = Object.prototype.hasOwnProperty.call(MESSAGES, code) ? MESSAGES[code] : MESSAGES.API_ERROR;
        let text = (lang && table[lang]) || table.en;
        if (params) {
            Object.keys(params).forEach(key => {
                text = text.split(`{${key}}`).join(String(params[key]));
            });
        }
        return text;
    }

    function getErrorMessage(error, lang) {
        const code = error && typeof error.code === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, error.code)
            ? error.code
            : 'API_ERROR';
        return getLocalizedMessage(code, lang);
    }

    function mapStatusToCode(status, serverCode) {
        const mappedServerCode = serverCode && SERVER_CODE_MAP[serverCode];
        if (mappedServerCode && !GENERIC_SERVER_CODES.has(serverCode)) return mappedServerCode;
        if (status === 400) return 'BAD_REQUEST';
        if (status === 401) return 'UNAUTHORIZED';
        if (status === 403) return 'FORBIDDEN';
        if (status === 404) return 'NOT_FOUND';
        if (status === 429) return 'RATE_LIMITED';
        if (status === 500) return 'SERVER_ERROR';
        if (status === 502) return 'BAD_GATEWAY';
        if (status === 503) return 'SERVICE_UNAVAILABLE';
        if (status === 504) return 'TIMEOUT';
        if (status >= 500) return 'SERVER_ERROR';
        if (status >= 400) return 'API_ERROR';
        if (mappedServerCode) return mappedServerCode;
        return 'API_ERROR';
    }

    function pickServerCode(body) {
        if (!body || typeof body !== 'object') return undefined;
        if (typeof body.error === 'string') return body.error;
        if (body.error && typeof body.error.code === 'string') return body.error.code;
        if (typeof body.code === 'string') return body.code;
        return undefined;
    }

    async function requestJson(url, options = {}) {
        const {
            method = 'GET',
            body,
            headers = {},
            timeoutMs,
            signal,
            fetchImpl,
            offline
        } = options;

        if (resolveOfflineFlag(offline)) throw new WeatherApiError('OFFLINE');

        const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
        if (!doFetch) throw new WeatherApiError('NETWORK_ERROR');

        const controller = new AbortController();
        let timedOut = false;
        let outerAborted = false;
        const timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
        }, resolveTimeoutMs(timeoutMs));

        const onOuterAbort = () => {
            outerAborted = true;
            controller.abort();
        };
        if (signal) {
            if (signal.aborted) {
                outerAborted = true;
                controller.abort();
            } else if (typeof signal.addEventListener === 'function') {
                signal.addEventListener('abort', onOuterAbort);
            }
        }

        const requestInit = { method, signal: controller.signal };
        if (body !== undefined) {
            requestInit.headers = Object.assign({ 'Content-Type': 'application/json' }, headers);
            requestInit.body = JSON.stringify(body);
        } else if (Object.keys(headers).length > 0) {
            requestInit.headers = headers;
        }

        try {
            let response;
            try {
                response = await doFetch(url, requestInit);
            } catch (error) {
                if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
                if (timedOut || (error && error.name === 'AbortError')) throw new WeatherApiError('TIMEOUT');
                throw new WeatherApiError(resolveOfflineFlag(offline) ? 'OFFLINE' : 'NETWORK_ERROR');
            }
            if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
            if (timedOut) throw new WeatherApiError('TIMEOUT');

            const status = response && Number(response.status);
            const ok = Boolean(response && response.ok);

            if (!ok || !Number.isFinite(status) || status >= 400) {
                let bodyData = null;
                try {
                    bodyData = await response.json();
                } catch (parseError) {
                    if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
                    if (timedOut || (parseError && parseError.name === 'AbortError')) {
                        throw new WeatherApiError('TIMEOUT');
                    }
                }
                if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
                if (timedOut) throw new WeatherApiError('TIMEOUT');
                throw new WeatherApiError(mapStatusToCode(status, pickServerCode(bodyData)), { status: Number.isFinite(status) ? status : null });
            }

            let data;
            try {
                data = await response.json();
            } catch (parseError) {
                if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
                if (timedOut || (parseError && parseError.name === 'AbortError')) {
                    throw new WeatherApiError('TIMEOUT');
                }
                throw new WeatherApiError('MALFORMED_JSON', { status });
            }
            if (outerAborted && !timedOut) throw new WeatherApiError('ABORTED');
            if (timedOut) throw new WeatherApiError('TIMEOUT');
            if (data === null || data === undefined) {
                throw new WeatherApiError('MALFORMED_JSON', { status });
            }
            if (typeof data === 'object' && !Array.isArray(data) && Number(data.cod) >= 400) {
                throw new WeatherApiError(mapStatusToCode(Number(data.cod), pickServerCode(data)), { status });
            }

            return data;
        } finally {
            clearTimeout(timer);
            if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onOuterAbort);
        }
    }

    function validateCurrentWeather(data) {
        const complete = Boolean(data)
            && typeof data === 'object'
            && data.main
            && Number.isFinite(Number(data.main.temp))
            && Number.isFinite(Number(data.main.feels_like))
            && Number.isFinite(Number(data.main.humidity))
            && Number.isFinite(Number(data.main.pressure))
            && data.wind
            && Number.isFinite(Number(data.wind.speed))
            && Array.isArray(data.weather)
            && data.weather[0]
            && typeof data.weather[0].icon === 'string'
            && typeof data.weather[0].description === 'string'
            && typeof data.weather[0].main === 'string'
            && data.sys
            && typeof data.sys.country === 'string'
            && Number.isFinite(Number(data.sys.sunrise))
            && Number.isFinite(Number(data.sys.sunset))
            && Number.isFinite(Number(data.visibility))
            && data.clouds
            && Number.isFinite(Number(data.clouds.all));
        if (!complete) throw new WeatherApiError('INCOMPLETE_PAYLOAD');
        return data;
    }

    function validateForecast(data) {
        const complete = Boolean(data)
            && typeof data === 'object'
            && Array.isArray(data.list)
            && data.list.length > 0
            && data.list.every(item => Boolean(item)
                && Number.isFinite(Number(item.dt))
                && item.main
                && Number.isFinite(Number(item.main.temp))
                && Array.isArray(item.weather)
                && item.weather[0]
                && typeof item.weather[0].icon === 'string'
                && typeof item.weather[0].description === 'string');
        if (!complete) throw new WeatherApiError('INCOMPLETE_PAYLOAD');
        return data;
    }

    function weatherBaseUrl(options = {}) {
        return options.baseUrl || DEFAULT_WEATHER_BASE_URL;
    }

    function buildWeatherUrl(type, params, options) {
        const query = Object.keys(params)
            .filter(key => params[key] !== undefined && params[key] !== null && params[key] !== '')
            .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
            .join('&');
        return `${weatherBaseUrl(options)}?type=${encodeURIComponent(type)}${query ? `&${query}` : ''}`;
    }

    async function getCurrentWeather(lat, lon, options = {}) {
        const data = await requestJson(buildWeatherUrl('current', { lat, lon, lang: options.lang }, options), options);
        return validateCurrentWeather(data);
    }

    async function getForecast(lat, lon, options = {}) {
        const data = await requestJson(buildWeatherUrl('forecast', { lat, lon, lang: options.lang }, options), options);
        return validateForecast(data);
    }

    async function getWeatherBundle(lat, lon, options = {}) {
        const [current, forecast] = await Promise.all([
            getCurrentWeather(lat, lon, options),
            getForecast(lat, lon, options)
        ]);
        return { current, forecast };
    }

    async function geocodeCity(query, options = {}) {
        const data = await requestJson(
            buildWeatherUrl('geocode', { q: query, limit: options.limit || 5 }, options),
            options
        );
        if (!Array.isArray(data)) throw new WeatherApiError('MALFORMED_JSON');
        if (data.length === 0) throw new WeatherApiError('NOT_FOUND');
        const place = data[0];
        if (!place || !Number.isFinite(Number(place.lat)) || !Number.isFinite(Number(place.lon)) || typeof place.name !== 'string') {
            throw new WeatherApiError('INCOMPLETE_PAYLOAD');
        }
        return {
            lat: Number(place.lat),
            lon: Number(place.lon),
            name: place.name,
            country: typeof place.country === 'string' ? place.country : ''
        };
    }

    async function reverseGeocode(lat, lon, options = {}) {
        const data = await requestJson(
            buildWeatherUrl('reverse-geocode', { lat, lon, limit: options.limit || 1 }, options),
            options
        );
        if (!Array.isArray(data)) throw new WeatherApiError('MALFORMED_JSON');
        if (data.length === 0) return null;
        const place = data[0];
        if (!place || typeof place.name !== 'string') throw new WeatherApiError('INCOMPLETE_PAYLOAD');
        return {
            lat: Number.isFinite(Number(place.lat)) ? Number(place.lat) : lat,
            lon: Number.isFinite(Number(place.lon)) ? Number(place.lon) : lon,
            name: place.name,
            country: typeof place.country === 'string' ? place.country : ''
        };
    }

    function getTileUrl(layer, z, x, y) {
        return buildWeatherUrl('tile', { layer, z, x, y });
    }

    async function getChatAnswer(payload, options = {}) {
        const chatUrl = options.baseUrl || DEFAULT_CHAT_BASE_URL;
        try {
            const data = await requestJson(chatUrl, {
                ...options,
                method: 'POST',
                body: {
                    message: payload.message,
                    weatherContext: payload.weatherContext
                }
            });
            if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
                throw new WeatherApiError('MALFORMED_JSON');
            }
            return data.answer.trim();
        } catch (error) {
            if (error instanceof WeatherApiError && CHAT_CODE_REMAP[error.code]) {
                throw new WeatherApiError(CHAT_CODE_REMAP[error.code], { status: error.status });
            }
            throw error;
        }
    }

    async function getMonthlyWeather(lat, lon, year, month, options = {}) {
        const data = await requestJson(
            buildWeatherUrl('monthly', { lat, lon, year, month }, options),
            options
        );
        if (!data || !Array.isArray(data.days)) {
            throw new WeatherApiError('INCOMPLETE_PAYLOAD');
        }
        return data;
    }

    async function getRouteWeather(startLat, startLon, endLat, endLon, options = {}) {
        const data = await requestJson(
            buildWeatherUrl('route', {
                startLat,
                startLon,
                endLat,
                endLon,
                lang: options.lang,
                steps: options.steps,
                departureTime: options.departureTime,
                mode: options.mode
            }),
            options
        );
        return data;
    }

    return {
        ERROR_CODES,
        MESSAGES,
        WeatherApiError,
        DEFAULT_TIMEOUT_MS,
        getLocalizedMessage,
        getErrorMessage,
        mapStatusToCode,
        requestJson,
        validateCurrentWeather,
        validateForecast,
        getCurrentWeather,
        getForecast,
        getWeatherBundle,
        geocodeCity,
        reverseGeocode,
        getTileUrl,
        getMonthlyWeather,
        getRouteWeather,
        getChatAnswer,
        resolveTimeoutMs
    };
}));
