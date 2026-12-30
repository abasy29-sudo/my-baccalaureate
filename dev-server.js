'use strict';
/**
 * Local dev server for the lecture-exam engine.
 *
 *   node dev-server.js
 *   -> http://localhost:8099/lecture-exams
 *
 * ASSET_BASE points at the live site so the page loads the real app.css,
 * logo and app.js while the engine itself runs locally. Set ASSET_BASE= to use
 * a local copy of the assets instead.
 */
const http = require('http');
const path = require('path');
const createLectureExams = require('./src/lecture-exams');

const PORT = Number(process.env.PORT || 8099);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const EXAMS_DIR = process.env.EXAMS_DIR || path.join(__dirname, 'exams');
const MODELS_DIR = process.env.MODELS_DIR || path.join(__dirname, 'models');
const ASSET_BASE = process.env.ASSET_BASE === undefined
  ? 'https://my-baccalaureate-production.up.railway.app'
  : process.env.ASSET_BASE;

const lectureExams = createLectureExams({
  basePath: '/lecture-exams',
  dataDir: DATA_DIR,
  examsDir: EXAMS_DIR,
  modelsDir: MODELS_DIR,
  assetBase: ASSET_BASE,
  testHooks: process.env.LEX_TEST_HOOKS === '1',
});

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '') {
    res.writeHead(302, { location: '/lecture-exams' });
    res.end();
    return;
  }
  lectureExams(req, res, (err) => {
    if (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('server error: ' + err.message);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });
});

server.listen(PORT, () => {
  console.log(`lecture-exams dev server on http://localhost:${PORT}/lecture-exams`);
  console.log(`data dir: ${DATA_DIR}`);
  console.log(`assets from: ${ASSET_BASE || '(local)'}`);
});
