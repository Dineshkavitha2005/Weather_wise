const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleWeatherRequest } = require('./server/weather-handler');
const { handleChatRequest } = require('./server/chat-handler');

const PORT = process.env.PORT || 4173;
const PUBLIC_DIR = __dirname;

const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.eot': 'application/vnd.ms-fontobject',
};

function serveStatic(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    fs.readFile(filePath, (err, data) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.statusCode = 404;
                res.end('404 Not Found');
            } else {
                res.statusCode = 500;
                res.end('500 Internal Server Error');
            }
        } else {
            res.statusCode = 200;
            res.setHeader('Content-Type', contentType);
            res.end(data);
        }
    });
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
    }

    // API routes
    if (pathname.startsWith('/api/weather')) {
        handleWeatherRequest(req, res);
        return;
    }

    if (pathname.startsWith('/api/chat')) {
        handleChatRequest(req, res);
        return;
    }

    // Serve static files
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? '/index.html' : pathname);
    serveStatic(res, filePath);
});

server.listen(PORT, () => {
    console.log(`WeatherWise server running at http://localhost:${PORT}/`);
    console.log(`OpenWeatherMap API key: ${process.env.OPENWEATHER_API_KEY ? 'SET' : 'NOT SET'}`);
    if (!process.env.OPENWEATHER_API_KEY) {
        console.log('WARNING: Weather data will fail without OPENWEATHER_API_KEY');
    }
});
