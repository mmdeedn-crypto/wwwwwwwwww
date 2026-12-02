export default async () => {
  return Response.json({
    ok: true,
    service: "TREND AI STUDIO",
    status: "backend-online",
    integrations: {
      trends: "google-trends-rss",
      script_generation: "requires-server-api-key",
      voice: "not-configured",
      video_rendering: "not-configured"
    },
    timestamp: new Date().toISOString()
  }, { headers: { "cache-control": "no-store" } });
};
