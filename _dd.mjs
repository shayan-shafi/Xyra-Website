import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import { classifySource, sourceKey } from "./src/lib/classifySource.ts";
import { startKind } from "./src/lib/startPress.ts";
const SINCE = process.argv[2] || "2026-11-01";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,"")]}));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false}});
const rows=[]; for(let f=0;;f+=1000){const {data,error}=await db.from("analytics_events").select("visitor_id,session_id,event_name,path,referrer,utm_source,utm_medium,utm_content,metadata,created_at").order("id").range(f,f+999); if(error) throw error; rows.push(...data); if(data.length<1000)break;}
const host=r=>{try{return r?new URL(r.startsWith("http")?r:"https://"+r).hostname.replace(/^www\./,""):null}catch{return null}};
const self=h=>h&&/xyra\.dev$/.test(h);
const srcOf=e=>{const h=host(e.referrer);return sourceKey(classifySource({utmSource:e.utm_source,utmMedium:e.utm_medium,referrer:self(h)?null:h,inApp:e.metadata?.inapp??null,clickIds:e.metadata?.clid??null}));};
const V=new Map();
for(const e of rows){ if((e.path||"").startsWith("/admin")) continue;
  let v=V.get(e.visitor_id); if(!v){v={id:e.visitor_id,first:e,ev:[],press:null,pressKind:null,sources:new Set()};V.set(e.visitor_id,v);}
  v.ev.push(e); v.sources.add(srcOf(e));
  const k=startKind(e); if(k&&!v.press){v.press=e;v.pressKind=k;}
}
const by=(arr,f)=>{const m={};for(const x of arr){const k=f(x);m[k]=(m[k]||0)+1}return Object.entries(m).sort((a,b)=>b[1]-a[1])};
const all=[...V.values()].filter(v=>v.first.created_at>=SINCE);
const firstSrc=v=>srcOf(v.first);
const pressers=all.filter(v=>v.press);
console.log("since",SINCE,"visitors",all.length,"pressers",pressers.length);
console.log("first source of pressers:",JSON.stringify(by(pressers,firstSrc).slice(0,10)));
const dp=pressers.filter(v=>firstSrc(v)==="direct");
const dn=all.filter(v=>firstSrc(v)==="direct"&&!v.press);
console.log("DIRECT pressers",dp.length,"of",dp.length+dn.length,"direct visitors; rate",(dp.length/(dp.length+dn.length)*100).toFixed(1)+"%; others",((pressers.length-dp.length)/(all.length-dp.length-dn.length)*100).toFixed(1)+"%");
console.log(" device:",JSON.stringify(by(dp,v=>v.first.metadata?.device??"?")));
console.log(" landing:",JSON.stringify(by(dp,v=>v.first.path)));
console.log(" press kind:",JSON.stringify(by(dp,v=>v.pressKind)));
console.log(" sessions up to press:",JSON.stringify(by(dp,v=>new Set(v.ev.filter(e=>e.created_at<=v.press.created_at).map(e=>e.session_id)).size)));
console.log(" first visit→press:",JSON.stringify(by(dp,v=>{const m=(Date.parse(v.press.created_at)-Date.parse(v.first.created_at))/60000;return m<2?"<2m":m<10?"2-10m":m<60?"10-60m":m<1440?"1-24h":">1d"})));
console.log(" pages seen before press:",JSON.stringify(by(dp,v=>v.ev.filter(e=>e.event_name==="section_view"&&e.created_at<=v.press.created_at).length>3?"scrolled (4+ sections)":"barely scrolled")));
console.log(" other sources ever:",JSON.stringify(by(dp,v=>[...v.sources].filter(s=>s!=="direct").join("+")||"only direct")));
console.log(" day:",by(dp,v=>v.press.created_at.slice(5,10)).sort().map(x=>x.join("=")).join(" "));
// non-direct pressers' days, to compare spikes
console.log(" ALL pressers day:",by(pressers,v=>v.press.created_at.slice(5,10)).sort().map(x=>x.join("=")).join(" "));
console.log(" X-tagged visitors by day:",by(all.filter(v=>firstSrc(v)==="x"),v=>v.first.created_at.slice(5,10)).sort().map(x=>x.join("=")).join(" "));
console.log("direct non-pressers device:",JSON.stringify(by(dn,v=>v.first.metadata?.device??"?")), "1-event:",dn.filter(v=>v.ev.length===1).length);
