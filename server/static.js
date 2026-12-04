'use strict';

const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const gzip = promisify(zlib.gzip);
const COMPRESSIBLE = /^(text\/|image\/svg\+xml|application\/manifest\+json)/;
const MIN_GZIP_BYTES = 1024; // smaller files are not worth compressing

// True if Accept-Encoding allows gzip (an explicit q=0 refuses it).
function acceptsGzip(header = '') {
  return header.split(',').some(part => {
    const [name, ...params] = part.trim().toLowerCase().split(/\s*;\s*/);
    if (name !== 'gzip') return false;
    const q = params.find(p => p.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

// Weak comparison of an If-None-Match header against our ETag.
function matchesEtag(header, etag) {
  if (!header) return false;
  const bare = tag => tag.trim().replace(/^W\//, '');
  return header.split(',').some(tag => tag.trim() === '*' || bare(tag) === bare(etag));
}

// Sends a static file with revalidation (ETag / 304) and gzip for text types.
async function sendStatic(req, res, body, type) {
  const data = Buffer.from(body);
  // Weak ETag: the same value covers the plain and the gzipped representation.
  const etag = `W/"${crypto.createHash('sha256').update(data).digest('base64url').slice(0, 27)}"`;
  const compressible = COMPRESSIBLE.test(type) && data.length >= MIN_GZIP_BYTES;
  // no-cache means "keep a copy, but check it is current before using it".
  const headers = { ETag: etag, 'Cache-Control': 'no-cache' };
  if (compressible) headers.Vary = 'Accept-Encoding';

  if (matchesEtag(req.headers['if-none-match'], etag)) {
    res.writeHead(304, headers);
    return res.end();
  }

  let payload = data;
  if (compressible && acceptsGzip(req.headers['accept-encoding'])) {
    payload = await gzip(data);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': payload.length });
  res.end(payload);
}

module.exports = { sendStatic, acceptsGzip, matchesEtag };
