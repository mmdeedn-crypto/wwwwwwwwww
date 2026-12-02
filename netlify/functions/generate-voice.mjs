const json=(body,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
const clean=(value,max=5000)=>String(value??"").replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]/g," ").trim().slice(0,max);
export default async(request)=>{
 if(request.method!=="POST")return json({ok:false,error:"Method not allowed"},405);
 let body;try{body=await request.json()}catch{return json({ok:false,error:"طلب غير صالح"},400)}
 const input=clean(body.text,4200),voice=["alloy","echo","fable","onyx","nova","shimmer"].includes(body.voice)?body.voice:"nova";
 if(!input)return json({ok:false,error:"اكتب نص التعليق الصوتي أولاً"},400);
 const key=Netlify.env.get("OPENAI_API_KEY");
 if(!key)return json({ok:false,error:"مفتاح OPENAI_API_KEY غير مضاف إلى خادم Netlify"},503);
 try{
  const response=await fetch("https://api.openai.com/v1/audio/speech",{
   method:"POST",
   headers:{"authorization":"Bearer "+key,"content-type":"application/json"},
   body:JSON.stringify({model:"tts-1",voice,input:input.slice(0,4000),response_format:"mp3"}),
   signal:AbortSignal.timeout(55000)
  });
  if(!response.ok){let message="فشل إنشاء الصوت";try{const e=await response.json();message=e?.error?.message||message}catch{}return json({ok:false,error:message},response.status>=500?502:response.status)}
  return new Response(response.body,{status:200,headers:{"content-type":"audio/mpeg","cache-control":"no-store","content-disposition":"inline; filename=trend-narration.mp3"}});
 }catch(error){return json({ok:false,error:"تعذر الاتصال بخدمة الصوت: "+clean(error?.message,220)},502)}
};