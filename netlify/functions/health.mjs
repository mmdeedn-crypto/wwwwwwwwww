export default async () => {
  const openai = Boolean(Netlify.env.get("OPENAI_API_KEY"));
  const claude = Boolean(Netlify.env.get("ANTHROPIC_API_KEY"));
  return Response.json({
    ok: true,
    service: "TREND AI STUDIO",
    status: "backend-online",
    integrations: {
      trends: "google-trends-rss",
      script_generation: openai || claude ? "configured" : "requires-api-key",
      openai: openai ? "configured" : "missing",
      claude: claude ? "configured" : "missing",
      voice: openai ? "configured" : "requires-api-key",
      video_rendering: "browser-renderer"
    },
    timestamp: new Date().toISOString()
  }, { headers: { "cache-control": "no-store" } });
};
