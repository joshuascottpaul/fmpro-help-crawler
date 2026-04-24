'use strict';
const path = require('path');
const { URL } = require('url');

function urlToFilePath(url, outputDir) {
    const u = new URL(url);
    let filePath = u.pathname.replace(/^\//, '');
    if (filePath.endsWith('/') || !path.extname(filePath))
        filePath = filePath.replace(/\/$/, '') + '/index.html';
    return path.join(outputDir, filePath);
}

module.exports = { urlToFilePath };
