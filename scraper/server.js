const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch'); // v2 for CommonJS require support
const cheerio = require('cheerio');

const app = express();
app.use(cors()); // allows YOUR local frontend to call THIS server

const PORT = 5000;

async function scrapePage(url) {
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    }
  });

  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${url}`);
  }

  const html = await resp.text();
  const $ = cheerio.load(html);

  $('script, style, noscript').remove();
  const text = $('body').text().replace(/\n\s*\n/g, '\n').trim();

  const links = new Set();
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    try {
      const abs = new URL(href, url).href;
      if (new URL(abs).origin === new URL(url).origin) {
        links.add(abs);
      }
    } catch (_) { /* ignore malformed hrefs */ }
  });

  const membershipMatch = /(annual|year[-\s]?long|yearly)\s+membership/i.test(text);

  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: $('title').text().trim(),
    mentionsAnnualMembership: membershipMatch,
    text,
    internalLinks: Array.from(links)
  };
}

app.get('/api/scrape', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) {
    return res.status(400).json({ error: 'Missing ?url= parameter' });
  }

  try {
    const data = await scrapePage(targetUrl);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/crawl', async (req, res) => {
  const baseUrl = req.query.url;
  if (!baseUrl) {
    return res.status(400).json({ error: 'Missing ?url= parameter' });
  }

  try {
    const home = await scrapePage(baseUrl);
    const results = [home];

    const subpages = home.internalLinks.slice(0, 20);
    for (const link of subpages) {
      try {
        const page = await scrapePage(link);
        results.push(page);
        await new Promise(r => setTimeout(r, 500));
      } catch (e) {
        results.push({ url: link, error: e.message });
      }
    }

    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Proxy server running at http://localhost:${PORT}`);
  console.log(`Try: http://localhost:${PORT}/api/crawl?url=https://www.kravmagarenton.com`);
});
