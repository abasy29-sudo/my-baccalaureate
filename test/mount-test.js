// Mimics Express app.use('/lecture-exams', handler): the prefix is stripped from
// req.url before the mounted handler sees it. Verifies the engine works mounted.
const http = require('http');
const createLectureExams = require('../src/lecture-exams');
const PREFIX = '/lecture-exams';
const handler = createLectureExams({
  basePath: PREFIX,
  examsDir: require('path').join(__dirname, '..', 'exams'),
  dataDir: '/tmp/lex-mount-data',
  assetBase: 'https://my-baccalaureate-production.up.railway.app',
  testHooks: true,
});
http.createServer((req, res) => {
  if (req.url === PREFIX || req.url.startsWith(PREFIX + '/')) {
    req.url = req.url.slice(PREFIX.length) || '/';
    return handler(req, res, () => { res.writeHead(404); res.end('next'); });
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('outside mount');
}).listen(8099, () => console.log('mounted on', PREFIX));
