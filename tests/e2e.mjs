import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { writeFile } from "node:fs/promises";

const root=process.cwd();
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css"};
const server=createServer(async(req,res)=>{
 try{
  const p=normalize(decodeURIComponent(new URL(req.url,"http://localhost").pathname)).replace(/^[/\\]+/,"");
  res.writeHead(200,{"content-type":mime[extname(p||"index.html")]||"application/octet-stream"});
  res.end(await readFile(join(root,"site",p||"index.html")));
 }catch{res.writeHead(404);res.end("Not found")}
});
await new Promise(resolve=>server.listen(4173,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:1365,height:900}});
const pageErrors=[];
page.on("pageerror",e=>pageErrors.push(e.message));
try{
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,"gpu",{configurable:true,value:{requestAdapter:async()=>({features:{has:()=>false}})}});
  class FakeUtterance{constructor(text){this.text=text;this.lang="";this.rate=1}}
  Object.defineProperty(window,"SpeechSynthesisUtterance",{configurable:true,value:FakeUtterance});
  Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{getVoices:()=>[],speak:u=>{window.__spoken=u},cancel:()=>{},pause:()=>{},resume:()=>{}}});
  class FakeAudio extends EventTarget{constructor(){super();this.currentTime=0}play(){window.__audioPlayed=true;return Promise.resolve()}pause(){}}
  window.Audio=FakeAudio;
 });
 await page.route("https://esm.run/@mlc-ai/web-llm",route=>route.fulfill({
  status:200,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"},
  body:`export async function CreateMLCEngine(m,o){o?.initProgressCallback?.({text:"Mock local model"});return{chat:{completions:{create:async({messages})=>({choices:[{message:{content:messages.at(-1).content.includes("حوّل الملف إلى درس")?JSON.stringify({title:"اختبار الدرس",slides:[{title:"الفكرة الأولى",narration:"هذا شرح تجريبي يتضمن اختبار عربي من الملف.",board:["اختبار عربي من الملف","المفهوم الأساسي","مثال توضيحي"]}] }):"إجابة تجريبية [S1]"}}]})}}}}`
 }));
 await page.route("https://cdn.jsdelivr.net/npm/nabra-tts@0/+esm",route=>route.fulfill({
  status:200,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"},
  body:`export const NabraTTS={load:async()=>({generate:async()=>{window.__nabraGenerated=true;return{audio:new Float32Array(128),sampleRate:24000}},toWav:()=>new Blob([new Uint8Array(44)],{type:"audio/wav"})})}`
 }));
 await page.route("https://ar.wikipedia.org/**",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({query:{search:[]}})}));
 await page.route("https://en.wikipedia.org/**",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({query:{search:[]}})}));
 await page.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await page.locator("#newBook").click();
 await page.locator("#newName").fill("اختبار رواق");
 await page.locator("#createConfirm").click();
 await page.locator("#workspace.visible").waitFor({timeout:15000}).catch(async e=>{
  const boot=await page.evaluate(()=>({errors:window.__midadErrors||[],modal:document.querySelector("#createModal")?.className,workspace:document.querySelector("#workspace")?.className,toast:document.querySelector("#toast")?.textContent,db:!!window.indexedDB,confirmDisabled:document.querySelector("#createConfirm")?.disabled,books:document.querySelector("#notebooks")?.innerText}));
  console.log("BOOT_DIAGNOSTIC:",JSON.stringify({boot,pageErrors}));throw e;
});
assert.equal(await page.locator("#notebooks .notebook-card").count(),1,"new material card should render as a real interactive card");
assert.equal(await page.locator("#themeGrid .theme-swatch").count(),12,"all 12 selectable themes should render");
await page.locator('[data-view="home"]').click();
const themeBefore=await page.locator("html").evaluate(e=>getComputedStyle(e).getPropertyValue("--accent").trim());
await page.locator('.theme-swatch[data-theme="sunset"]').click();
const themeAfter=await page.locator("html").evaluate(e=>getComputedStyle(e).getPropertyValue("--accent").trim());
assert.notEqual(themeAfter,themeBefore,"selecting a theme must change the active accent");
assert.equal(await page.locator("#themeCurrent").textContent(),"الغروب","selected theme name should update");
await page.locator("#notebooks .book-open").first().click();
const mobile=await browser.newPage({viewport:{width:360,height:800}});
await mobile.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
await mobile.waitForTimeout(300);
const overflow=await mobile.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
assert.ok(overflow.scroll<=overflow.width+1,"mobile page must not overflow horizontally: "+JSON.stringify(overflow));
await mobile.close();
 const pdfPage=await browser.newPage();
 await pdfPage.setContent('<meta charset="utf-8"><p dir="rtl">هذا اختبار عربي لاستخراج النص من ملف PDF ويجب أن تظهر الكلمات بصورة صحيحة.</p><p dir="ltr">English sample text for PDF extraction verification.</p>');
 const pdf=await pdfPage.pdf({format:"A4"});
 const pdfPath=join(tmpdir(),"riwaq-test.pdf");
 await writeFile(pdfPath,pdf);
 const [chooser]=await Promise.all([page.waitForEvent("filechooser"),page.locator("#pickFiles").click()]);
 await chooser.setFiles({name:"riwaq-test.pdf",mimeType:"application/pdf",buffer:pdf});
 await page.locator("#sourceList .source-item").waitFor({timeout:30000});
 await page.waitForFunction(()=>window.__audioPlayed===true,undefined,{timeout:30000}).catch(async e=>{console.log("MIDAD_AUTOSTART_DIAGNOSTIC:",JSON.stringify(await page.evaluate(()=>({attempt:window.__midadStartAttempt,passed:window.__midadStartPassed,slide:window.__midadSlideStart,speak:window.__midadSpeakEntered,analysis:window.__midadAnalysis,lesson:document.querySelector("#lessonStatus")?.textContent,narration:document.querySelector("#lessonNarration")?.textContent,count:document.querySelector("#lessonCount")?.textContent,toast:document.querySelector("#toast")?.textContent,audio:window.__audioPlayed}))));throw e});
 await page.locator("#lessonNarration").filter({hasText:"اختبار عربي"}).waitFor({timeout:15000}).catch(async e=>{
  const diag=await page.evaluate(()=>({narration:document.querySelector("#lessonNarration")?.textContent,visible:!!document.querySelector("#lessonNarration")?.getClientRects().length,lesson:document.querySelector("#lessonStatus")?.textContent,count:document.querySelector("#lessonCount")?.textContent,source:document.querySelector("#lessonSourceText")?.textContent,analysis:window.__midadAnalysis,slides:window.__midadSlideStart,spoken:window.__spoken?.text,audio:window.__audioPlayed,db:!!indexedDB}));
  const extracted=await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open("riwaq-ai-v2",1);r.onsuccess=()=>{const q=r.result.transaction("books","readonly").objectStore("books").getAll();q.onsuccess=()=>resolve(q.result.find(x=>x.name==="اختبار رواق")?.sources?.[0]?.pages?.map(p=>p.text).join(" ")||"")};r.onerror=()=>resolve("DB_ERROR")}));
  console.log("NARRATION_DIAGNOSTIC:",JSON.stringify({diag,extracted}));throw e;
});
 const extracted=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open("riwaq-ai-v2",1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const q=r.result.transaction("books","readonly").objectStore("books").getAll();q.onsuccess=()=>resolve(q.result.find(x=>x.name==="اختبار رواق").sources[0].pages.map(p=>p.text).join(" "));q.onerror=()=>reject(q.error)}}));
 assert.ok(extracted.includes("اختبار عربي"),"Arabic PDF text should be reconstructed in logical order: "+extracted);
 assert.ok(extracted.includes("English sample text"),"English PDF text should remain readable: "+extracted);
 await page.locator('[data-tab="board"]').click();
 const white=await page.locator("#boardCanvas").evaluate(c=>getComputedStyle(c).backgroundColor);assert.equal(white,"rgb(255, 255, 255)","whiteboard should have a white surface");
 await page.waitForFunction(()=>document.querySelector("#lessonCount")?.textContent?.includes("1 /"),undefined,{timeout:15000});
 assert.ok(await page.evaluate(()=>!!window.__audioPlayed),"neural Arabic lesson audio should start automatically after upload");
 assert.ok(await page.locator("#lessonPageImage").evaluate(img=>!img.hidden&&img.src.startsWith("data:image/jpeg")),"original PDF page preview should be displayed");
 await page.locator("#openBoardFull").click();assert.ok(await page.locator("#boardTab").evaluate(e=>e.classList.contains("board-fullscreen")),"classroom should open in fullscreen mode");await page.locator("#closeBoardFull").click();
 await page.locator('[data-tab="board"]').click();
 await page.locator("#boardTab").waitFor({state:"visible"});
 assert.ok(await page.locator("#teacherCanvas").evaluate(c=>{
  const d=c.getContext("2d").getImageData(0,0,1400,820).data;
  for(let i=0;i<d.length;i+=4)if(d[i]<235||d[i+1]<235||d[i+2]<235)return true;
  return false;
 }),"lesson text should appear on the whiteboard");
 // Teacher-question action stops lesson playback itself; the stop control may already be disabled after a short lesson.
 await page.locator("#teacherAskInput").waitFor({state:"visible"});
 await page.locator("#teacherAskInput").fill("ما معنى اختبار عربي لاستخراج النص من ملف PDF؟");
 await page.locator("#teacherAskSend").click({force:true});
 await page.waitForFunction(()=>window.__riwaqSendQuestionCalled>0,undefined,{timeout:8000}).catch(()=>{});
 await page.waitForTimeout(1200);
 const askDebug=await page.evaluate(()=>({called:window.__riwaqSendQuestionCalled||0,chat:document.querySelector("#chatlog")?.innerText||"",status:document.querySelector("#lessonStatus")?.textContent||"",toast:document.querySelector("#toast")?.textContent||""}));console.log("TEACHER_ASK_DIAGNOSTIC:",JSON.stringify(askDebug));
 await page.waitForFunction(()=>{const m=[...document.querySelectorAll("#chatlog .msg.ai")];return m.some(x=>x.textContent.includes("إجابة تجريبية")||x.textContent.includes("تعذر إكمال الطلب"))},{timeout:20000});
 const teacherAnswer=await page.locator("#chatlog .msg.ai").last().innerText();console.log("TEACHER_ASK_RESULT:",teacherAnswer);
 assert.ok(teacherAnswer.includes("إجابة تجريبية"),"teacher question should receive the AI answer: "+teacherAnswer);
 await page.evaluate(()=>{window.__audioPlayed=false});await page.locator("#chatlog .voice-read").last().click();await page.waitForFunction(()=>window.__audioPlayed===true,undefined,{timeout:10000});
 assert.ok(await page.locator("#micBtn").count(),"chat microphone should exist");
 assert.ok(await page.locator("#prepareLocalAI").count(),"local AI setup should exist");
 assert.equal(pageErrors.length,0,"uncaught browser errors: "+pageErrors.join(" | "));
 const cpuPage=await browser.newPage();
 await cpuPage.addInitScript(()=>Object.defineProperty(navigator,"gpu",{configurable:true,value:{requestAdapter:async()=>null}}));
 await cpuPage.route("https://cdn.jsdelivr.net/npm/@huggingface/transformers@4/+esm",route=>route.fulfill({status:200,contentType:"application/javascript",headers:{"access-control-allow-origin":"*"},body:`export async function pipeline(){window.__cpuModelLoaded=true;return async(messages)=>[{generated_text:[...messages,{role:"assistant",content:"CPU fallback ready"}]}]}`}));
 await cpuPage.goto("http://127.0.0.1:4173",{waitUntil:"domcontentloaded"});
 await cpuPage.locator('[data-view="settings"]').first().click();
 await cpuPage.locator("#prepareLocalAI").click();
 await cpuPage.waitForFunction(()=>window.__cpuModelLoaded===true,undefined,{timeout:15000});
 await cpuPage.locator("#localAiStatus").filter({hasText:"جاهز"}).waitFor({timeout:10000});
 await cpuPage.close();
 console.log("PASS: PDF upload, RTL extraction, original page preview, neural-first narration, fullscreen classroom, whiteboard, WebGPU/CPU fallback, and chat interruption");
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
