window.WEATHERWISE_CONFIG = {
    // Client-side request timeout in milliseconds for weather and chat requests.
    // API keys are NOT configured here: they live on the server as environment
    // variables used by the /api/weather and /api/chat endpoints. Never put
    // API keys in browser-loaded files.
    requestTimeoutMs: 10000,
    firebase: {
        apiKey: 'your-firebase-web-api-key',
        authDomain: 'your-project.firebaseapp.com',
        projectId: 'your-project-id',
        storageBucket: 'your-project.firebasestorage.app',
        messagingSenderId: 'your-messaging-sender-id',
        appId: 'your-firebase-app-id'
    }
};
