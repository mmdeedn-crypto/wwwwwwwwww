import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { writeFile } from "node:fs/promises";

const root=process.cwd();
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".json":"application/json"};
const server=createServer(async(req,res)=>{
 try{
  const path=normalize(decodeURIComponent(new URL(req.url,"http://localhost").pathname)).replace(/^[/\\]+/,"");
  const file=join(root,"site",path||"index.html");
  const body=await readFile(file);
  res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream"});
  res.end(body);
 }catch{res.writeHead(404);res.end("Not found")}
});
await new Promise(resolve=>server.listen(4173,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:1365,height:900}});
const pageErrors=[],consoleErrors=[];
page.on("pageerror",e=>pageErrors.push(e.message));
page.on("console",m=>{if(m.type()==="error")consoleErrors.push(m.text())});
try{
 await page.goto("http://127.0.0.1:4173",{waitUntil:"networkidle",timeout:60000});
 assert.match(await page.title(),/رِواق AI/);
 await page.locator("#newBook").click();
 await page.locator("#newName").fill("اختبار Playwright");
 await page.locator("#createConfirm").click();
 await page.locator("#workspace.visible").waitFor();
 const pdfPage=await browser.newPage();
 await pdfPage.setContent(`<!doctype html><html lang="ar"><meta charset="utf-8"><style>body{font-family:"Noto Naskh Arabic","Noto Sans Arabic",sans-serif;font-size:20px}p{margin:30px}</style><p dir="rtl">هذا اختبار عربي لاستخراج النص من ملف PDF ويجب أن تظهر الكلمات بصورة صحيحة.</p><p dir="ltr">English sample text for PDF extraction verification.</p>`);
 await pdfPage.evaluate(()=>document.fonts.ready);
 const pdf=await pdfPage.pdf({format:"A4",printBackground:true});
 const pdfPath=join(tmpdir(),"riwaq-arabic-english-test.pdf");
 await writeFile(pdfPath,pdf);
 const [chooser]=await Promise.all([page.waitForEvent("filechooser"),page.locator('label[for="sourceFiles"]').click()]);
 await chooser.setFiles({name:"riwaq-arabic-english-test.pdf",mimeType:"application/pdf",buffer:pdf});
 await page.locator("#sourceList .source-item").waitFor({timeout:30000});
 await page.waitForFunction(()=>document.querySelector("#uploadProgress").style.display==="none",{timeout:30000});
 const books=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open("riwaq-ai-v2",1);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const db=req.result,tx=db.transaction("books","readonly"),q=tx.objectStore("books").getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)};
 }));
 const book=books.find(x=>x.name==="اختبار Playwright");
 assert.ok(book,"created notebook must be stored");
 const extracted=book.sources[0].pages.map(x=>x.text).join(" ").normalize("NFKC");
 assert.ok(extracted.includes("English sample text"),"English PDF text must be extracted");
 console.log("PDF extracted text:",JSON.stringify(extracted));
 assert.ok(extracted.includes("اختبار عربي"),"Arabic PDF text must be extracted");
 await page.locator('[data-tab="board"]').click();
 const canvas=page.locator("#boardCanvas");
 await canvas.waitFor({state:"visible"});
 const rect=await canvas.boundingBox();
 await page.mouse.move(rect.x+40,rect.y+40);
 await page.mouse.down();
 await page.mouse.move(rect.x+220,rect.y+120,{steps:8});
 await page.mouse.up();
 await page.waitForTimeout(650);
 const afterBoard=await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open("riwaq-ai-v2",1);r.onsuccess=()=>{const q=r.result.transaction("books").objectStore("books").getAll();q.onsuccess=()=>resolve(q.result)}}));
 assert.ok(afterBoard.find(x=>x.name==="اختبار Playwright").boardImage?.length>100,"board drawing must persist");
 await page.locator('[data-tab="notes"]').click();
 await page.locator("#notes").fill("ملاحظة محفوظة للاختبار");
 await page.waitForTimeout(650);
 const afterNotes=await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open("riwaq-ai-v2",1);r.onsuccess=()=>{const q=r.result.transaction("books").objectStore("books").getAll();q.onsuccess=()=>resolve(q.result)}}));
 assert.equal(afterNotes.find(x=>x.name==="اختبار Playwright").notes,"ملاحظة محفوظة للاختبار");
 await page.route("https://dulcet-mandazi-0eba88.netlify.app/.netlify/functions/notebook",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({ok:true,provider:"Playwright mock",content:"هذه معلومة من المصدر [S1]"})}));
 await page.locator("#question").fill("ما المعلومة الأساسية؟");
 await page.locator("#sendBtn").click();
 await page.locator("#chatlog .msg.ai").filter({hasText:"هذه معلومة من المصدر"}).waitFor({timeout:10000});
 await page.locator('[data-view="settings"]').first().click();
 await page.locator("#settingsView").waitFor({state:"visible"});
 await page.locator("#userApiKey").waitFor({state:"visible"});
 await page.locator("#userApiKey").fill("sk-playwright-test");
 await page.locator("#saveUserApiKey").click();
 assert.equal(await page.evaluate(()=>localStorage.getItem("riwaq_user_api_key")),"sk-playwright-test");
 await page.locator("#clearUserApiKey").click();
 assert.equal(await page.evaluate(()=>localStorage.getItem("riwaq_user_api_key")),"");
 assert.equal(pageErrors.length,0,"browser must not throw uncaught page errors: "+pageErrors.join(" | "));
 assert.equal(consoleErrors.length,0,"browser console must not contain errors: "+consoleErrors.join(" | "));
 console.log("PASS: Arabic+English PDF extraction, notebook persistence, board drawing and notes, settings UI.");
} finally {
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
