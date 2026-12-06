const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const clean = (v, max = 18000) => String(v ?? "").replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]/g, " ").trim().slice(0, max);
const modes = ["teach", "ask", "quiz", "summary", "plan"];
function parseJSON(text) {
  const value = String(text || "").trim().replace(/^\x60\x60\x60(?:json)?/i, "").replace(/\x60\x60\x60$/, "").trim();
  const start = value.indexOf("{"), end = value.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("لم يرجع النموذج نتيجة منظمة");
  return JSON.parse(value.slice(start, end + 1));
}
export default async (request) => {
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
  let input;
  try { input = await request.json(); } catch { return json({ ok: false, error: "الطلب غير صالح" }, 400); }
  const mode = modes.includes(input.mode) ? input.mode : "teach";
  const text = clean(input.text, 18000);
  const question = clean(input.question, 1200);
  const title = clean(input.title, 180) || "الدرس";
  const level = clean(input.level, 80) || "طالب";
  if (!text) return json({ ok: false, error: "ارفع كتاباً يحتوي على نص قابل للقراءة أولاً" }, 400);
  if (mode === "ask" && !question) return json({ ok: false, error: "اكتب سؤالك أولاً" }, 400);
  const openaiKey = Netlify.env.get("OPENAI_API_KEY");
  const anthropicKey = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!openaiKey && !anthropicKey) return json({ ok: false, error: "خدمة الذكاء الاصطناعي تحتاج إضافة OPENAI_API_KEY أو ANTHROPIC_API_KEY إلى متغيرات Netlify السرية." }, 503);
  const task = {
    teach: "حوّل محتوى المصدر إلى شرح تعليمي دقيق ومناسب للطالب. أنشئ 4 إلى 7 شرائح متسلسلة، كل شريحة فيها عنوان قصير، شرح واضح باللهجة العراقية المفهومة، 2 إلى 4 نقاط سبورة، وكلمات مفتاحية. اجعل narration قابلاً للقراءة الصوتية. لا تضف حقائق غير موجودة في المصدر.",
    ask: "أجب عن سؤال الطالب بالاعتماد حصراً على المصدر. إذا لم تجد الإجابة بوضوح قل ذلك ولا تخترع. أضف مرجع الصفحة إن وجد ضمن النص. اجعل الإجابة مفهومة.",
    quiz: "أنشئ 5 أسئلة اختيار من متعدد مستندة حصراً إلى المصدر، أربعة خيارات لكل سؤال، إجابة صحيحة واحدة، وتفسير قصير. وزّع الصعوبة.",
    summary: "اكتب ملخصاً منظماً ودقيقاً للمصدر مع أهم الأفكار والتعريفات والنقاط التي يجب حفظها.",
    plan: "أنشئ خطة مذاكرة عملية للمحتوى مقسمة إلى جلسات قصيرة، مع أهداف ومراجعة واختبار ذاتي."
  }[mode];
  const schema = mode === "teach"
    ? '{"title":"عنوان الدرس","overview":"تمهيد قصير","slides":[{"title":"عنوان الشريحة","narration":"نص الشرح","board":["نقطة 1","نقطة 2"],"keywords":["كلمة"]}]}'
    : mode === "ask" ? '{"answer":"الإجابة","evidence":"النص أو الفكرة التي استندت إليها","confidence":"high|medium|low"}'
    : mode === "quiz" ? '{"questions":[{"question":"السؤال","options":["أ","ب","ج","د"],"correct":0,"explanation":"التفسير"}]}'
    : mode === "summary" ? '{"title":"العنوان","summary":"الملخص","keyPoints":["نقطة"],"terms":[{"term":"مصطلح","definition":"تعريف"}]}'
    : '{"title":"خطة المذاكرة","sessions":[{"name":"الجلسة","duration":"25 دقيقة","tasks":["مهمة"],"goal":"الهدف"}]}';
  const prompt = "أنت مدرس خصوصي خبير. مستوى الطالب: " + level + ". عنوان المادة: " + title + ".\nالمهمة: " + task + "\nأعد JSON صالحاً فقط وبالبنية التالية: " + schema + "\nقواعد: اعتمد حصراً على المصدر المرفق؛ لا تخترع معلومات أو أرقاماً أو صفحات؛ اشرح بالعربية الواضحة مع لمسة عراقية طبيعية دون مبالغة؛ إذا كانت المعلومة ناقصة صرّح بذلك.\n" + (question ? "سؤال الطالب: " + question + "\n" : "") + "المصدر:\n" + text;
  try {
    if (openaiKey) {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST", headers: { authorization: "Bearer " + openaiKey, "content-type": "application/json" },
        body: JSON.stringify({ model: "gpt-4o-mini", temperature: 0.35, response_format: { type: "json_object" }, messages: [{ role: "system", content: "أنت مدرس دقيق. أخرج JSON فقط." }, { role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(50000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message || "تعذر الاتصال بمزود الذكاء الاصطناعي");
      const result = parseJSON(data?.choices?.[0]?.message?.content);
      return json({ ok: true, mode, provider: "OpenAI", result });
    }
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "x-api-key": anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-haiku-4-5-20251001", max_tokens: 3500, temperature: 0.35, system: "أخرج JSON صالحاً فقط. أنت مدرس دقيق ولا تخترع معلومات خارج المصدر.", messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(50000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || "تعذر الاتصال بمزود الذكاء الاصطناعي");
    const content = (data?.content || []).filter(x => x.type === "text").map(x => x.text).join("\n");
    return json({ ok: true, mode, provider: "Claude", result: parseJSON(content) });
  } catch (error) {
    return json({ ok: false, error: "تعذر إكمال الطلب: " + clean(error?.message || "خطأ غير معروف", 260) }, 502);
  }
};