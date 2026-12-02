const FEED = "https://trends.google.com/trending/rss?geo=IQ";
let cached = null;
let cachedAt = 0;
const TTL = 5 * 60 * 1000;

function clean(value = "") {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
}

function tag(block, name) {
  const pattern = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i");
  const match = block.match(pattern);
  return match ? clean(match[1]) : "";
}

export default async () => {
  if (cached && Date.now() - cachedAt < TTL) {
    return Response.json({ ...cached, cached: true }, { headers: { "cache-control": "public, max-age=120" } });
  }
  try {
    const response = await fetch(FEED, {
      headers: { "user-agent": "TrendAIStudio/1.0 (+https://trend-ai-studio.netlify.app)" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error("Google Trends returned HTTP " + response.status);
    const xml = await response.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match, index) => {
      const block = match[1];
      const title = tag(block, "title");
      const traffic = tag(block, "ht:approx_traffic");
      const link = tag(block, "link");
      const pubDate = tag(block, "pubDate");
      const news = [...block.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/gi)].slice(0, 3).map(n => ({
        title: tag(n[1], "ht:news_item_title"),
        source: tag(n[1], "ht:news_item_source"),
        url: tag(n[1], "ht:news_item_url")
      }));
      return { id: String(index) + "-" + title, title, traffic, link, pubDate, news };
    }).filter(item => item.title);
    cached = { ok: true, source: "Google Trends RSS", region: "IQ", fetchedAt: new Date().toISOString(), trends: items };
    cachedAt = Date.now();
    return Response.json(cached, { headers: { "cache-control": "public, max-age=120" } });
  } catch (error) {
    return Response.json({ ok: false, source: "Google Trends RSS", error: "تعذر جلب الترندات حالياً", details: String(error?.message || error), trends: [] }, { status: 502, headers: { "cache-control": "no-store" } });
  }
};
