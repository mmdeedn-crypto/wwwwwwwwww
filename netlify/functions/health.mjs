export default async () => {
  const openai = Boolean(Netlify.env.get("OPENAI_API_KEY"));
  const claude = Boolean(Netlify.env.get("ANTHROPIC_API_KEY"));
  return Response.json({
    ok: true,
    service: "SMART STUDY AI",
    status: "backend-online",
    integrations: {
      ai_teacher: openai || claude ? "configured" : "requires-api-key",
      openai: openai ? "configured" : "missing",
      claude: claude ? "configured" : "missing",
      voice: "browser-speech-or-ai-voice",
      pdf: "browser-pdfjs",
      storage: "local-device"
    },
    timestamp: new Date().toISOString()
  }, { headers: { "cache-control": "no-store" } });
};