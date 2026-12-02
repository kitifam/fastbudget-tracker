const NAVTABLE_FUNDS = new Set(['B-INNOTECHRMF', 'BFIXED', 'KFGTECHRMF', 'TMBGQGRMF', 'B-USAlpha-RMF']);

// navtable URL slug differs from navKey for some funds
const NAVTABLE_SLUG_OVERRIDES = {
  'B-USAlpha-RMF': 'B-USALPHARMF',
};

const SCBAM_FUNDS = new Set(['SCBS&P500A', 'SCBS&P500E', 'SCBRMS&P500']);

const FETCH_HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; ExpenseTracker/1.0)' };

async function fetchNavtable(fund) {
  const slug = NAVTABLE_SLUG_OVERRIDES[fund] ?? fund;
  const url = `https://navtable.com/funds/${encodeURIComponent(slug)}/`;
  const res = await fetch(url, { headers: FETCH_HEADERS });
  const html = await res.text();
  const navMatch = html.match(/<h3[^>]*flex-grow-1[^>]*>([\d.]+)<\/h3>/);
  const dateMatch = html.match(/(\d{4}-\d{2}-\d{2})/);
  if (!navMatch) throw new Error(`NAV not found for ${fund}`);
  return {
    nav: parseFloat(navMatch[1]),
    date: dateMatch ? dateMatch[1] : null,
  };
}

// scbam.com publishes each fund's NAV history as JSON; the file name drops the "&" (SCBS&P500A -> NAVINC_SCBSP500A.json)
async function fetchScbam(fund) {
  const url = `https://www.scbam.com/funddata/navinc/NAVINC_${encodeURIComponent(fund.replace(/&/g, ''))}.json`;
  const res = await fetch(url, { headers: FETCH_HEADERS });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) throw new Error(`NAV file not available for ${fund}`);
  let latest = null;
  for (const row of await res.json()) {
    const t = Number((/Date\((\d+)\)/.exec(row.AsOfDate) || [])[1]);
    if (t && row.NAV_U > 0 && (!latest || t > latest.t)) latest = { t, nav: row.NAV_U };
  }
  if (!latest) throw new Error(`NAV not found for ${fund}`);
  // AsOfDate is midnight Bangkok time in ms
  return { nav: latest.nav, date: new Date(latest.t + 7 * 3600 * 1000).toISOString().slice(0, 10) };
}

async function fetchYahoo(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1d`;
  const res = await fetch(url, { headers: FETCH_HEADERS });
  const json = await res.json();
  const price = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
  if (price == null) throw new Error(`price not found for ${ticker}`);
  return { nav: price, date: null };
}

export default async function handler(req, res) {
  const { funds, tickers } = req.query;
  if (!funds && !tickers) return res.status(400).json({ error: 'funds or tickers param required' });

  const result = {};

  if (funds) {
    const requested = funds.split(',').map(f => f.trim()).filter(Boolean);
    await Promise.all(requested.map(async fund => {
      try {
        if (NAVTABLE_FUNDS.has(fund)) {
          result[fund] = await fetchNavtable(fund);
        } else if (SCBAM_FUNDS.has(fund)) {
          result[fund] = await fetchScbam(fund);
        } else {
          result[fund] = { nav: null, date: null, error: 'unknown fund' };
        }
      } catch (e) {
        result[fund] = { nav: null, date: null, error: e.message };
      }
    }));
  }

  if (tickers) {
    const requestedTickers = tickers.split(',').map(t => t.trim()).filter(Boolean);
    await Promise.all(requestedTickers.map(async ticker => {
      try {
        result[ticker] = await fetchYahoo(ticker);
      } catch (e) {
        result[ticker] = { nav: null, date: null, error: e.message };
      }
    }));
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
  res.status(200).json(result);
}
