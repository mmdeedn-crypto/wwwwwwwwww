const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function cleanText(value, max = 4000) {
  return String(value ?? "").replace(/[\x00-\x1F\x7F]/g, " ").trim().slice(0, max);
}

export default async (request) => {
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
  let input;
  try { input = await request.json(); } catch { return json({ ok: false, error: "طلب غير صالح" }, 400); }
  const topic = cleanText(input.topic, 240);
  const language = ["ar-IQ", "ar", "en"].includes(input.language) ? input.language : "ar-IQ";
  const duration = [30, 45, 60].includes(Number(input.duration)) ? Number(input.duration) : 45;
  const style = cleanText(input.style, 80) || "مشوق وسريع";
  const audience = cleanText(input.audience, 80) || "عام";
  const notes = cleanText(input.notes, 700);
  if (!topic) return json({ ok: false, error: "اكتب موضوع الفيديو أولاً" }, 400);

  const openaiKey = Netlify.env.get("OPENAI_API_KEY");
  const anthropicKey = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!openaiKey && !anthropicKey) {
    return json({ ok: false, error: "مفاتيح API غير مضافة إلى إعدادات Netlify بعد" }, 503);
  }

  const languageInstruction = language === "ar-IQ" ? "اكتب باللهجة العراقية الطبيعية المفهومة، من دون مبالغة أو ألفاظ مصطنعة." : language === "ar" ? "اكتب بالعربية الفصحى السهلة." : "Write in natural English.";
  const prompt = [
    "You are a professional short-form video scriptwriter.",
    "Create a compelling vertical social video script, not a generic template.",
    "Return ONLY valid JSON with exactly two string properties: title and script.",
    "The script must include a strong opening hook, useful factual body, and concise call to action.",
    "Do not invent statistics, quotes, breaking news, or sources. If facts are uncertain, phrase carefully and mark what needs verification.",
    languageInstruction,
    "Target duration: " + duration + " seconds.",
    "Presentation style: " + style + ". Audience: " + audience + ".",
    "Topic: " + topic,
    notes ? "Creator notes: " + notes : ""
  ].filter(Boolean).join("\n");

  try {
    if (openaiKey) {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "authorization": "Bearer " + openaiKey, "content-type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.75,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "Return valid JSON only. Never include markdown fences." },
            { role: "user", content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(45000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message || "OpenAI API request failed");
      const content = data?.choices?.[0]?.message?.content || "{}";
      const parsed = JSON.parse(content);
      const title = cleanText(parsed.title || topic, 180);
      const script = cleanText(parsed.script, 10000);
      if (!script) throw new Error("لم يرجع النموذج نص السيناريو");
      return json({ ok: true, provider: "OpenAI", title, script });
    }

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1800,
        temperature: 0.7,
        system: "Return valid JSON only with title and script string properties. No markdown fences.",
        messages: [{ role: "user", content: prompt }]
      }),
      signal: AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || "Anthropic API request failed");
    const content = (data?.content || []).filter(x => x.type === "text").map(x => x.text).join("\n");
    const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(cleaned);
    const title = cleanText(parsed.title || topic, 180);
    const script = cleanText(parsed.script, 10000);
    if (!script) throw new Error("لم يرجع النموذج نص السيناريو");
    return json({ ok: true, provider: "Claude", title, script });
  } catch (error) {
    return json({ ok: false, error: "فشل توليد السيناريو: " + cleanText(error?.message || "خطأ غير معروف", 300) }, 502);
  }
};
