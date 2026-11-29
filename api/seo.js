/* GET /robots.txt and /sitemap.xml (one function, to stay within Vercel Hobby's 12-function limit). */
const site = require('../lib/site');
module.exports = (req, res) => {
  const f = new URL(req.url, 'http://x').searchParams.get('f');
  const base = site.siteUrl(req);
  res.setHeader('Cache-Control', 'public, s-maxage=3600');
  if (f === 'robots') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('User-agent: *\nAllow: /\nDisallow: /manage\nDisallow: /api/\n\nSitemap: ' + base + '/sitemap.xml\n');
  }
  const today = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.end('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    '<url><loc>' + base + '/</loc><lastmod>' + today + '</lastmod><priority>1.0</priority></url>' +
    '<url><loc>' + base + '/terms</loc><lastmod>' + today + '</lastmod><priority>0.3</priority></url></urlset>');
};
