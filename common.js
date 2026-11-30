/* ===== سجل الأخطاء: بدل ما الأخطاء تتبلع بصمت، بتتسجل (آخر 60) وتظهر للمدير في الإعدادات › الواجهة ===== */
function logErr(e,ctx){
  try{
    const m=String((e&&(e.message||e.error_description))||e||"").slice(0,300);
    if(!m||/AbortError|ResizeObserver|Failed to fetch|NetworkError|Load failed/i.test(m)){return}
    console.warn("[MAS]",ctx||"",e);
    const L=JSON.parse(localStorage.getItem("mas_errlog")||"[]");
    L.push({t:new Date().toISOString(),p:location.pathname.split("/").pop()||"index",m,c:ctx||""});
    localStorage.setItem("mas_errlog",JSON.stringify(L.slice(-60)));
    // إرسال الخطأ للمدير (حد أقصى 5 في الجلسة، وبدون تكرار)
    const n=+(sessionStorage.getItem("mas_errsent")||0),seen=sessionStorage.getItem("mas_errlast")||"";
    if(n<5&&seen.indexOf(m)<0&&window.db&&navigator.onLine){
      sessionStorage.setItem("mas_errsent",n+1);sessionStorage.setItem("mas_errlast",(seen+"|"+m).slice(-1500));
      const q=db.from("app_errors").insert({page:(location.pathname.split("/").pop()||"index").slice(0,60),message:m.slice(0,400),ctx:(ctx||"").slice(0,100)});
      if(q&&q.then)q.then(()=>{},()=>{});
    }
  }catch(_){}
}
try{
  addEventListener("error",ev=>logErr(ev.error||ev.message,"window.onerror"));
  addEventListener("unhandledrejection",ev=>logErr(ev.reason,"promise"));
}catch(_){}

/* ===== إعدادات الجهاز: الخط والحجم والأرقام والطباعة (محفوظة على الجهاز) ===== */
const SET={get(k,d){try{const v=localStorage.getItem("set_"+k);return v===null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem("set_"+k,JSON.stringify(v))}catch(e){logErr(e)}}};
// [اسم الخط, استعلام جوجل, الاسم بالعربي]
const FONTS={tajawal:["Tajawal","Tajawal:wght@400;500;700;800","تجوال"],cairo:["Cairo","Cairo:wght@400;500;600;700;800","القاهرة"],plex:["IBM Plex Sans Arabic","IBM+Plex+Sans+Arabic:wght@400;500;600;700","آي بي إم بلكس"],almarai:["Almarai","Almarai:wght@400;700;800","المراعي"],kufi:["Noto Kufi Arabic","Noto+Kufi+Arabic:wght@400;500;600;700","نوتو كوفي"]};
function loadFont(k){
  const f=FONTS[k];if(!f||document.getElementById("fl-"+k))return;
  const l=document.createElement("link");l.id="fl-"+k;l.rel="stylesheet";l.href="https://fonts.googleapis.com/css2?family="+f[1]+"&display=swap";document.head.appendChild(l);
}
function applyLook(){
  const k=FONTS[SET.get("font","tajawal")]?SET.get("font","tajawal"):"tajawal";
  loadFont(k);const r=document.documentElement;
  r.style.setProperty("--font",'"'+FONTS[k][0]+'"');
  r.style.setProperty("--fs",SET.get("size",100)+"%");
  r.classList.toggle("calm",!!SET.get("calm",matchMedia("(max-width:700px)").matches)); // الافتراضي: تقليل الحركة على الموبايل
  r.classList.toggle("bigbtn",!!SET.get("bigbtn",false));
}
applyLook();
// الأرقام: "latn" = تواريخ بأرقام إنجليزية | "arab" = كله عربي | غير كده الوضع الافتراضي
(function(){
  const fix=l=>(l==="ar-EG"&&SET.get("digits","mix")==="latn")?"ar-EG-u-nu-latn":l;
  ["toLocaleDateString","toLocaleString"].forEach(m=>{const o=Date.prototype[m];Date.prototype[m]=function(l,...a){return o.call(this,fix(l),...a)}});
})();

/* ===== الصوت والاهتزاز (نغمات متولّدة بـ Web Audio — من غير ملفات) ===== */
const Snd=(()=>{
  let ctx=null,last=0;
  const PACKS={soft:{w:"sine",g:1,m:1},classic:{w:"triangle",g:1,m:1},digital:{w:"square",g:.4,m:1.25}};
  const ac=()=>{try{if(!ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ctx=new C()}if(ctx.state==="suspended")ctx.resume();return ctx}catch(e){return null}};
  function note(f,at,dur,g){
    const c=ac();if(!c)return;
    const p=PACKS[SET.get("pack","soft")]||PACKS.soft,v=Math.pow(SET.get("vol",60)/100,1.6);
    const o=c.createOscillator(),gn=c.createGain(),t=c.currentTime+at;
    o.type=p.w;o.frequency.setValueAtTime(f*p.m,t);
    gn.gain.setValueAtTime(.0001,t);
    gn.gain.exponentialRampToValueAtTime(Math.max(.0002,g*p.g*v),t+.008);
    gn.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(gn);gn.connect(c.destination);o.start(t);o.stop(t+dur+.03);
  }
  // [التردد, التأخير, المدة, الشدة]
  const SEQ={
    tap:[[700,0,.05,.1]],
    open:[[440,0,.08,.1],[660,.05,.1,.1]],
    success:[[523.25,0,.12,.22],[659.25,.09,.12,.22],[783.99,.18,.22,.22]],
    error:[[220,0,.14,.26],[165,.12,.26,.26]],
    warn:[[587,0,.1,.2],[587,.15,.1,.2]],
    login:[[523.25,0,.14,.22],[659.25,.1,.14,.22],[783.99,.2,.14,.22],[1046.5,.3,.32,.2]],
    logout:[[783.99,0,.12,.18],[523.25,.1,.26,.18]]
  };
  const VIB={tap:8,open:6,success:[12,40,12],error:[40,50,40],warn:[20,40,20],login:[15,30,15,30,25]};
  function play(k,force){
    const ui=k==="tap"||k==="open";
    if(SET.get("snd",true)&&(force||!ui||SET.get("sndtap",true)))(SEQ[k]||[]).forEach(a=>note(...a));
    if(SET.get("hap",true)&&navigator.vibrate&&VIB[k]&&!document.hidden&&(!navigator.userActivation||navigator.userActivation.hasBeenActive)){try{navigator.vibrate(VIB[k])}catch(e){logErr(e)}}
  }
  return{play,warm:ac,tap(){const n=performance.now();if(n-last>40){last=n;play("tap")}}};
})();
document.addEventListener("pointerdown",()=>Snd.warm(),{once:true,passive:true,capture:true});
document.addEventListener("pointerdown",e=>{
  const t=e.target.closest&&e.target.closest(".btn,.tile,.chip,.sh,.tabs button,.iconbtn,.avatar,.fopt,.seg button,.tabbar a,.sub a,.umenu a,.umenu button");
  if(!t||t.disabled)return;
  Snd.tap();
  if(t.matches(".btn,.tile,.chip")&&!document.documentElement.classList.contains("calm")){
    const r=t.getBoundingClientRect(),d=Math.max(r.width,r.height)*1.5,x=document.createElement("span");
    x.className="rip";x.style.cssText="width:"+d+"px;height:"+d+"px;left:"+(e.clientX-r.left-d/2)+"px;top:"+(e.clientY-r.top-d/2)+"px";
    t.appendChild(x);setTimeout(()=>x.remove(),600);
  }
},{passive:true,capture:true});

/* ===== الأيقونات (SVG) ===== */
const ICONS={
  flask:'<path d="M9 3h6M10 3v6L5 18.2A2 2 0 0 0 6.8 21h10.4a2 2 0 0 0 1.8-2.8L14 9V3"/><path d="M7.5 14.5h9"/>',
  spark:'<path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3z"/><path d="M19 3v4M17 5h4"/>',
  checksq:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12.5l3 3 5.5-6.5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  clip:'<rect class="f" width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11v6M9 14h6"/>',
  tag:'<path class="f" d="M20 12l-8 8-9-9V3h8z"/><path d="M7.5 7.5h.01"/>',
  pkg:'<path class="f" d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m7.5 4.27 9 5.15M3.3 7 12 12l8.7-5M12 22V12"/>',
  log:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v5l3 2"/>',
  pulse:'<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  home:'<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path class="f" d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  glaze:'<path class="f" d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  deco:'<path class="f" d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6 17.46 2 12 2z"/><circle cx="13.5" cy="6.5" r=".6"/><circle cx="17.5" cy="10.5" r=".6"/><circle cx="8.5" cy="7.5" r=".6"/><circle cx="6.5" cy="12.5" r=".6"/>',
  spray:'<path d="M3 3h.01M7 5h.01M11 3h.01M3 7h.01M7 9h.01M3 11h.01"/><rect class="f" width="4" height="4" x="15" y="5"/><path class="f" d="m19 9 2 2v10c0 .6-.4 1-1 1h-6c-.6 0-1-.4-1-1V11l2-2"/><path d="m13 14 8-2M13 19l8-2"/>',
  repair:'<path class="f" d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  casting:'<path d="M8 2h8"/><path class="f" d="M9 2v4c0 1.4-4 2.6-4 8a7 7 0 0 0 14 0c0-5.4-4-6.6-4-8V2"/><path d="M5.5 13h13"/>',
  chart:'<path d="M3 3v16a2 2 0 0 0 2 2h16"/><rect class="f" x="7" y="11" width="3" height="6" rx=".6"/><rect class="f" x="12" y="6" width="3" height="11" rx=".6"/><rect class="f" x="17" y="13" width="3" height="4" rx=".6"/>',
  sun:'<circle class="f" cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path class="f" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  search:'<circle class="f" cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  cog:'<circle class="f" cx="12" cy="12" r="3"/><path class="f" d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  user:'<circle class="f" cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle class="f" cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  hat:'<path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M14 6a6 6 0 0 1 6 6v3M4 15v-3a6 6 0 0 1 6-6"/><rect class="f" x="2" y="15" width="20" height="4" rx="1"/>',
  shield:'<path class="f" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  lock:'<rect class="f" width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  brush:'<path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path class="f" d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
  finish:'<path class="f" d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  sortx:'<path d="M3 6h18M6 12h12M10 18h4"/><circle class="f" cx="19" cy="18" r="2"/>',
  fire:'<path class="f" d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  out:'<path d="M15 3h3a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-3"/><g class="arw"><path d="M10 7l-5 5 5 5"/><path d="M5 12h11"/></g>'
};
const ico=k=>`<svg class="ic ic-${k}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
/* أيقونات الأزرار والتقارير (خطية، بتاخد لون النص) */
const UIC={
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  hourglass:'<path d="M5 22h14M5 2h14"/><path d="M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22"/><path d="M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/>',
  wifioff:'<path d="M2 2l20 20"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8"/><path d="M5 12.9a10 10 0 0 1 5.2-2.7M13.7 10.3A10 10 0 0 1 19 12.9"/><path d="M12 20h.01"/>',
  lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  x:'<path d="M18 6 6 18M6 6l12 12"/>',
  check:'<path d="m5 12 5 5L20 7"/>',
  checksq:'<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash:'<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  print:'<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sparkles:'<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  alert:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  checkc:'<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  bulb:'<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
  download:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'
};
const ui=k=>`<svg class="ui" viewBox="0 0 24 24" aria-hidden="true">${UIC[k]}</svg>`;
const ib=(k,t)=>ui(k)+"<span>"+t+"</span>";
// [الملف, الاسم, الأيقونة, اللون]
const PROD=["production.html","تسجيل الإنتاج","clip","#2e8b57"];
const REPORTS=["reports.html","التقارير","chart","#2a7f9e"];
const SMART=["smart.html","التنبيهات الذكية","spark","#b7791f"];
const ORDERS=["orders.html","الطلبيات","checksq","#7a4f9e"];
const CATALOG=["catalog.html","الأصناف والأكواد","pkg","#8a6d3b"];
const SEARCH=["search.html","بحث شامل","search","#3b6fd0"];
const WORKERS=["workers.html","العمال","hat","#c76a2b"];const WSEARCH=["worker-search.html","بحث عن عامل","search","#c76a2b"];
const ACTIVITY=["activity.html","سجل النشاط والنسخ","pulse","#5b6b8c"];
const PROFILE=["profile.html","ملفي الشخصي","user","#642631"];
const SETTINGS=["settings.html","الإعدادات","cog","#5b6b8c"];
const AI=["ai.html","المساعد الذكي","spark","#642631"];
const LAB=["Mas-Sample-Lab/","المختبر","flask","#B8862B"];
const USERS=["users.html","المستخدمين والصلاحيات","shield","#7a5ea8"];
const SEC_AR={glaze:"جليز",deco:"زخرفة",spray:"رش",repair:"تصليح",casting:"الصب اليدوي",brush:"البرشر",finish:"الفنش",fire:"الحريق"};
const ROLE_DESC={admin:"صلاحية كاملة: كل الأقسام والتقارير والمستخدمين",owner:"صاحب المصنع: يشوف كل الأقسام والطلبيات والتقارير (عرض فقط، من غير إدارة المستخدمين)",manager:"مسؤول عن قسم أو أكتر: يشوف ويدير أقسامه بس",worker:"يسجّل الإنتاج في قسمه بس"};
// تخصصات قسم الحريق والشحن (profiles.fire_role) — كل تخصص ليه صلاحيات مهمته بس
const FIRE_ROLE_AR={biscuit_kiln:"متخصص أفران البسكوت",glaze_kiln:"متخصص أفران الجليز",biscuit_loader:"مسؤول شحن البسكوت",glaze_loader:"مسؤول شحن الجليز",fire_supervisor:"مشرف قسم الحريق والشحن"};
const FIRE_ROLE_GRANTS={
 biscuit_kiln:["يبدأ ويسجّل حريق البسكوت ويطفّي العملية ويصوّر العداد","يشوف سجلات الحريق والشحن","يعدّل سجلاته هو في نفس اليوم بس","مفيش حذف ولا تعديل لسجلات غيره ولا شحن ولا حريق الجليز"],
 glaze_kiln:["يبدأ ويسجّل حريق الجليز ويطفّي العملية ويصوّر العداد","يشوف سجلات الحريق والشحن","يعدّل سجلاته هو في نفس اليوم بس","مفيش حذف ولا تعديل لسجلات غيره ولا شحن ولا حريق البسكوت"],
 biscuit_loader:["يسجّل شحن عربيات البسكوت (مرتبط بأفران البسكوت بس)","يشوف سجلات الحريق والشحن","يعدّل شحناته هو في نفس اليوم بس","مفيش حذف ولا حريق ولا شحن الجليز"],
 glaze_loader:["يسجّل شحن عربيات الجليز (مرتبط بأفران الجليز بس)","يشوف سجلات الحريق والشحن","يعدّل شحناته هو في نفس اليوم بس","مفيش حذف ولا حريق ولا شحن البسكوت"],
 fire_supervisor:["يسجّل ويعدّل ويحذف أي عملية حريق أو شحن (بسكوت وجليز) في أي وقت","يدير الأفران ويحدد نوعها","يشوف سجل المراجعة (مين أضاف وعدّل وحذف)","صلاحياته في قسم الحريق والشحن بس — مفيش إدارة مستخدمين ولا باقي الأقسام"]};
const FIRE_ROLE_LEGACY=["عامل في قسم الحريق من غير تخصص: بيسجّل كل أنواع الحريق والشحن (الوضع القديم)","حدد له تخصص عشان تقيّد صلاحياته بمهمته"];
const fireGrantsOf=r=>{if(!r||!secList(r).includes("fire"))return null;if(r.role==="admin")return["مدير: كل الصلاحيات"];if(r.role==="owner")return["عرض فقط"];if(r.fire_role&&FIRE_ROLE_GRANTS[r.fire_role])return FIRE_ROLE_GRANTS[r.fire_role];if(r.role==="manager")return["مسؤول قسم الحريق: كل العمليات + تعديل وحذف + إدارة الأفران"];return FIRE_ROLE_LEGACY};
// صلاحيات تفصيلية: الافتراضي حسب الدور، والمدير يقدر يخصصها لكل مستخدم
const PERM_LBL={view:["عرض صفحة القسم والطلبيات","فتح صفحة القسم ومشاهدة الطلبيات. لو مقفولة يقدر يسجّل إنتاج بس من صفحة «تسجيل الإنتاج»"],edit:["تعديل الطلبيات والسجلات","تعديل بيانات الطلبية واللون والهالك والتصليح"],delete:["الحذف","حذف الطلبيات والألوان وسجلات الإنتاج والهالك"],increase:["زيادة وتأجيل الطلبيات","زيادة الكمية وتأجيل تاريخ التسليم"],reports:["تقارير القسم","فتح تبويب التقارير داخل القسم"],editown:["تعديل إنتاجه في نفس اليوم","يعدّل تسجيلات الإنتاج اللي سجّلها هو بس، وما دام اليوم لسه ما خلصش. بعد انتهاء اليوم التعديل بيتقفل"]};
const PERM_DEF={owner:{view:true,edit:false,delete:false,increase:false,reports:true,editown:false},manager:{view:true,edit:true,delete:false,increase:true,reports:true,editown:true},worker:{view:true,edit:false,delete:false,increase:false,reports:false,editown:true}};
const can=k=>{if(!ME||!ME.role)return false;if(ME.role==="admin")return true;const v=(ME.perms||{})[k];return typeof v==="boolean"?v:!!(PERM_DEF[ME.role]||{})[k]};
// مسجّل الإنتاج (مش مدير ومعاه صلاحية التعديل مقفولة) ما بيشوفش الطلبيات المكتملة
const seesAll=()=>!!ME&&(ME.role==="admin"||ME.role==="owner");
// صاحب المصنع: عرض فقط. الواجهة بتخفي أزرار التسجيل والتعديل (body.ro) وبتمنع الكتابة هنا كشبكة أمان،
// والحماية الحقيقية في قاعدة البيانات: setup_owner_readonly.sql
const isOwner=()=>!!ME&&ME.role==="owner";
// مسؤول القسم اللي معاه «يشوف باقي الأقسام»: بيشوف كل الأقسام والتقارير، ويسجّل ويدير أقسامه بس
const viewsAll=()=>seesAll()||(!!ME&&ME.role==="manager"&&!!ME.view_all);
const SEC_OF_TBL=t=>/^glaze_/.test(t)?"glaze":/^deco_/.test(t)?"deco":/^spray_/.test(t)?"spray":t==="repair_log"?"repair":/^casting_/.test(t)?"casting":/^brush_/.test(t)?"brush":/^finish_/.test(t)?"finish":/^firing_/.test(t)?"fire":"";
const roTbl=t=>{const k=SEC_OF_TBL(t);return !!k&&!!ME&&ME.role==="manager"&&!!ME.view_all&&!secList(ME).includes(k)};
// صفحة قسم مش من أقسام المستخدم (وهو بيشوفها بصلاحية «يشوف باقي الأقسام») = عرض فقط
const roPage=()=>{const k=KEY[location.pathname.split("/").pop()];return !!k&&!!ME&&ME.role==="manager"&&!!ME.view_all&&!secList(ME).includes(k)};
const roBlock=()=>{if(isOwner()){toast("صاحب المصنع: عرض فقط — التسجيل والتعديل للمدير ومسؤول القسم ومسجّل الإنتاج","warn");return true}if(roPage()){toast("ده قسم مش من أقسامك: عرض فقط","warn");return true}return false};
(()=>{
  const from=db.from.bind(db),OK=new Set(["profiles","push_subs","push_subscriptions","activity_log"]);
  const dead=()=>new Proxy(function(){},{get:(_,k)=>k==="then"?(a,b)=>Promise.resolve({data:null,error:{message:"صاحب المصنع: عرض فقط"}}).then(a,b):dead(),apply:()=>dead()});
  db.from=t=>{
    const q=from(t);if(OK.has(t))return q;
    for(const m of["insert","update","delete","upsert"]){const o=q[m].bind(q);q[m]=(...a)=>(isOwner()||roTbl(t))?dead():o(...a)}
    return q;
  };
})();
const hideDone=()=>!!ME&&!seesAll()&&!can("edit");
const fireSupMe=()=>!!ME&&(ME.role==="admin"||((ME.role==="manager"||ME.fire_role==="fire_supervisor")&&secList(ME).includes("fire")&&(ME.role==="manager"||ME.fire_role==="fire_supervisor")));
const subsOf=f=>(SUBS[f]||[]).filter(x=>(x[1]!=="prod"||can("reports"))&&(x[1]!=="done"||!hideDone())&&(x[1]!=="aud"||fireSupMe()||isOwner()||(!!ME&&!!ME.view_all)));
// ===== تعديل الإنتاج في نفس اليوم فقط =====
// اليوم بيعتبر منتهي لو تاريخ التسجيل أقدم من تاريخ السيرفر أو من تاريخ الجهاز (الأحدث فيهم) — عشان لو الصفحة فضلت مفتوحة بعد نص الليل.
const localToday=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const dayClosed=d=>{const t=[today(),localToday()].sort().pop();return !d||String(d).slice(0,10)<t};
// e = تسجيل إنتاج: {date, by}. المدير/اللي معاه صلاحية «تعديل» بيعدّل أي وقت. غيره: تسجيلاته هو بس وفي نفس اليوم.
const canEditEntry=e=>{
  if(!ME||!ME.role||!e)return false;
  if(can("edit"))return true;
  if(!can("editown")||dayClosed(e.date))return false;
  if(e.by&&ME.id&&e.by!==ME.id)return false;
  return true;
};
function applyPerms(){Object.keys(PERM_LBL).forEach(k=>document.body.classList.toggle("np-"+k,!can(k)));document.body.classList.toggle("ro",isOwner()||roPage())}
/* أقسام لسه هتتنشأ (بتظهر للمدير ومسؤول القسم كإعلان، من غير صفحة ولا صلاحيات) */
const SOON=[["الفرز","sortx","#6B5B95"]];
const soonSections=()=>canReports()?SOON:[];
const SECTIONS=[["glaze.html","جليز","glaze","#2E6F80"],["decoration.html","زخرفة","deco","#5E5A8C"],["spray.html","رش","spray","#B8862B"],["repair.html","تصليح","repair","#5D6B7A"],["casting.html","الصب اليدوي","casting","#8A5A3C"],["brush.html","البرشر","brush","#A0522D"],["finish.html","الفنش","finish","#3E7C6B"],["fire.html","الحريق","fire","#C0502B"]];

/* ===== بريد داخلي (للمستخدم بالاسم فقط) + صورة الملف الشخصي ===== */
const NOMAIL=/@(noemail\.mas\.app|example\.com)$/i;
const realEmail=e=>e&&!NOMAIL.test(e)?e:"";
const safeAv=u=>typeof u==="string"&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(u)&&u.length<400000?u:"";
// صورة دائرية: لو فيه صورة تظهر، وإلا الحرف الأول
const avAttr=(u,cls)=>safeAv(u)?`class="${cls} has" style="background-image:url('${safeAv(u)}')"`:`class="${cls}"`;
const avText=(u,t)=>safeAv(u)?"":esc(t);
// تصغير الصورة وقصّها مربع 320px ثم JPEG صغير (بتتخزن في عمود avatar)
function photoToData(file,size=320,q=.82){return new Promise((res,rej)=>{
  if(!file||!/^image\//.test(file.type))return rej(new Error("اختار ملف صورة"));
  const url=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{try{
    const c=document.createElement("canvas");c.width=c.height=size;const x=c.getContext("2d");
    const m=Math.min(im.width,im.height),sx=(im.width-m)/2,sy=(im.height-m)/2;
    x.fillStyle="#fff";x.fillRect(0,0,size,size);x.drawImage(im,sx,sy,m,m,0,0,size,size);
    URL.revokeObjectURL(url);res(c.toDataURL("image/jpeg",q));
  }catch(e){rej(e)}};
  im.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("الصورة غير صالحة"))};
  im.src=url;
})}

/* ===== الجلسة والتنقل ===== */
const KEY={"glaze.html":"glaze","decoration.html":"deco","spray.html":"spray","repair.html":"repair","casting.html":"casting","brush.html":"brush","finish.html":"finish","fire.html":"fire"};
let ME=null,_today=null;
// يجيب دور المستخدم وقسمه + تاريخ السيرفر. لو جدول profiles لسه مش متعمل (قبل تشغيل setup_roles_v2.sql) بيشتغل كمدير عشان البرنامج ما يقفش.
// جلسة الدخول: لو مفيش نت والتوكن منتهي نكمل بآخر جلسة محفوظة بدل ما نرجّع المستخدم لصفحة الدخول
async function getSess(){
  let s=null;try{s=(await db.auth.getSession()).data.session}catch(e){logErr(e)}
  if(s)return s;
  if(!navigator.onLine){try{const o=JSON.parse(localStorage.getItem("sb-bzhxdikcyxkdojwlswhq-auth-token")||"null");if(o&&o.user&&o.user.id)return o}catch(e){logErr(e)}}
  return null;
}
async function loadMe(){
  const session=await getSess();if(!session)return null;
  // لو عمود active لسه مش موجود (قبل تشغيل setup_users.sql) نرجع للاستعلام القديم
  const getP=async()=>{
    let cols=["full_name","role","section","sections","active","perms","avatar","phone","whatsapp","view_all","fire_role"],r;
    for(let i=0;i<8;i++){
      r=await db.from("profiles").select(cols.join(",")).eq("id",session.user.id).maybeSingle();
      const bad=r.error&&["perms","active","avatar","sections","phone","whatsapp","view_all","fire_role"].find(c=>cols.includes(c)&&(r.error.message||"").includes(c));
      if(!bad)break;cols=cols.filter(c=>c!==bad);
    }
    return r};
  const[p,t,lm]=await Promise.all([getP(),db.rpc("server_today"),Promise.resolve(db.rpc("lab_me")).then(r=>r,()=>({data:null}))]);
  // آخر ظهور (مرة كل جلسة) — بيتجاهل الخطأ لو العمود لسه مش موجود
  try{if(!p.error&&navigator.onLine&&!sessionStorage.getItem("seen")){sessionStorage.setItem("seen","1");db.from("profiles").update({last_seen:new Date().toISOString()}).eq("id",session.user.id).then(()=>{},()=>{})}}catch(e){logErr(e)}
  if(!t.error&&t.data)_today=String(t.data).slice(0,10);
  // Deny by default: a failed profiles lookup must never grant an admin role
  // or trust a cached role for protected operations.
  // أوفلاين: لو فشل جلب الصلاحيات بسبب انقطاع النت بس (مش رفض من السيرفر) نستخدم آخر نسخة محفوظة من صلاحيات نفس المستخدم.
  // ده بيأثر على شكل الواجهة بس؛ أي تسجيل بيتبعت للسيرفر بعد رجوع النت والسيرفر (RLS + created_by) هو اللي بيقرر يقبله ولا لأ.
  const cachedMe=(()=>{
    if(!p.error||!(!navigator.onLine||/fetch|network|load failed/i.test(String(p.error.message||""))))return null;
    try{const o=JSON.parse(localStorage.getItem("me_"+session.user.id)||"null");return o&&String(o.id)===String(session.user.id)&&o.role&&o.active!==false?o:null}catch(e){return null}
  })();
  ME=cachedMe?{...cachedMe,offline_cached:true}:p.error
    ?{id:session.user.id,name:"",email:session.user.email||"",role:null,section:null,sections:[],active:false,perms:{},avatar:"",phone:"",whatsapp:"",profile_error:true}
    :{id:session.user.id,name:p.data?.full_name||"",email:session.user.email||"",role:p.data?.role||null,section:p.data?.section||null,sections:secList(p.data),active:p.data?.active!==false,perms:p.data?.perms||{},avatar:safeAv(p.data?.avatar),phone:p.data?.phone||"",whatsapp:p.data?.whatsapp||"",fire_role:p.data?.fire_role||""};
  // صلاحية المختبر (view/edit أو null): بتحدد ظهور رابط المختبر في القائمة
  ME.lab=(lm&&lm.data&&lm.data.level)||(cachedMe&&cachedMe.lab)||null;
  if(!p.error)try{localStorage.setItem("me_"+session.user.id,JSON.stringify(ME))}catch(e){logErr(e)}
  return ME;
}
// كل الأقسام اللي المستخدم متابعها (القسم الأساسي + الأقسام الإضافية)
const secList=r=>{const a=[];if(r&&Array.isArray(r.sections))r.sections.forEach(x=>{if(SEC_AR[x]&&!a.includes(x))a.push(x)});if(r&&r.section&&SEC_AR[r.section]&&!a.includes(r.section))a.unshift(r.section);return a};
const mySecs=()=>ME?(seesAll()?Object.keys(SEC_AR):secList(ME)):[];
const secNames=l=>(l||[]).map(k=>SEC_AR[k]).filter(Boolean).join("، ");
const canSee=f=>!!ME&&!!ME.role&&(f==="index.html"||f==="production.html"||f==="profile.html"||f==="settings.html"||ME.role==="admin"||(ME.role==="owner"&&f!=="users.html"&&f!=="dev.html")||(KEY[f]&&ME.role==="manager"&&ME.view_all&&can("view"))||(KEY[f]&&mySecs().includes(KEY[f])&&(f==="repair.html"||f==="fire.html"||f==="finish.html"||(can("view")&&!((f==="casting.html"||f==="brush.html")&&ME.role==="worker")))));
const visibleSections=()=>SECTIONS.filter(s=>canSee(s[0]));
const canReports=()=>viewsAll();
function noAccess(){
  const off=ME&&ME.active===false;
  document.body.innerHTML='<div class="wrap"><div class="card empty" style="margin-top:40px">'+(off?'حسابك موقوف.<br>كلّم المدير لو محتاج تفعّله تاني.':'حسابك لسه مش متفعّل على قسم.<br>كلّم المدير عشان يدّيك صلاحية.')+'<br><button class="btn" id="o" style="margin-top:14px">خروج</button></div></div>';
  document.getElementById("o").onclick=async()=>{Snd.play("logout");await db.auth.signOut();location.href="index.html"};
}
async function requireAuth(file){
  const session=await getSess();
  if(!session){location.href="index.html";return null}
  await loadMe();
  if(!ME.role||ME.active===false){noAccess();return null}
  if(file&&file!=="index.html"&&!((file==="reports.html"||file==="smart.html"||file==="search.html"||file==="orders.html"||file==="worker-search.html")?canReports():file===AI[0]?(ME.role==="admin"||ME.role==="owner"||(ME.role==="manager"&&canReports())):canSee(file))){location.replace("index.html");return null}
  if(hideDone()){ // إخفاء تبويبات «المكتملة» عن مسجّل الإنتاج
    ["t-done","o-closed"].forEach(i=>{const b=document.getElementById(i);if(b)b.style.display="none"});
    if(location.hash==="#done")history.replaceState(null,"",location.pathname+location.search);
  }
  try{masAiMount()}catch(e){logErr(e)}
  return session;
}
/* المساعد العائم: بيتحمّل مرة واحدة بعد الدخول، لمن يملك صلاحية التقارير فقط (نفس شرط الخادم) */
function masAiMount(){
  if(window.__masAiMounting||!ME||!ME.role||ME.active===false)return;
  if(!(ME.role==="admin"||ME.role==="owner"||(ME.role==="manager"&&canReports())))return;
  window.__masAiMounting=1;
  const load=src=>new Promise(res=>{const s=document.createElement("script");s.src=src;s.onload=s.onerror=()=>res();document.body.appendChild(s)});
  (async()=>{
    if(typeof masAi!=="function")await load("ai.js");
    await load("ai-print.js"); /* الزر العائم متوقف: لا تحميل لـ mas-ai-core.js و mas-ai.js */
    if(!/(^|\/)ai\.html$/.test(location.pathname))await load("ai-import-tray.js"); /* شريط تعبئة التسجيل من مركز الذكاء الاصطناعي */
  })();
}
const SUBS={
 "glaze.html":[["الطلبيات المفتوحة","open"],["الطلبيات المكتملة","done"],["الهالك","rep"],["تقارير القسم","prod"]],
 "decoration.html":[["الطلبيات المفتوحة","open"],["الطلبيات المكتملة","done"],["إنتاج العمال","wk"],["تقارير القسم","prod"]],
 "spray.html":[["الطلبيات المفتوحة","open"],["الطلبيات المكتملة","done"],["تقارير القسم","prod"]],
 "repair.html":[["سجل التصليح","log"],["تقارير القسم","prod"]],
 "casting.html":[["سجل الصب","log"],["تقارير القسم","prod"]],
 "brush.html":[["سجل البرشر","log"],["تقارير القسم","prod"]],
 "finish.html":[["سجل الفنش","log"],["تقارير القسم","prod"]],
 "fire.html":[["لوحة التحكم","dash","الرئيسية"],["حريق البسكوت","bf","الحريق"],["حريق الجليز","gf","الحريق"],["عمليات جارية","run","الحريق"],["عمليات مكتملة","dn","الحريق"],["شحن عربيات البسكوت","bl","الشحن"],["شحن عربيات الجليز","gl","الشحن"],["الأفران","kil","الأفران"],["سجل العمليات","log","السجلات"],["التقارير والطباعة","prt","السجلات"],["تقارير القسم","prod","السجلات"],["سجل المراجعة","aud","السجلات"]],
 "orders.html":[["الطلبيات المفتوحة","open"],["الطلبيات المكتملة","done"]],
 "reports.html":[["التقرير اليومي","daily"],["حسب القسم","sections"],["تقرير الطلبيات","orders"],["العمال","workers"],["العملاء","customers"],["التقارير العامة","general"]]};
const ROLE_AR={admin:"مدير",owner:"صاحب المصنع",manager:"مسؤول قسم",worker:"مسجّل إنتاج"};
const initialOf=()=>((ME&&(ME.name||ME.email))||"?").trim().charAt(0).toUpperCase();
const MENU='<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
/* ===== اختصارات الكيبورد (للّاب والكمبيوتر) =====
   بتشتغل بمكان الحرف على الكيبورد (e.code) فتمشي مع الكيبورد العربي والإنجليزي من غير تبديل لغة.
   مفيش أي اختصار بيشتغل وانت بتكتب في خانة، أو وفيه نافذة مفتوحة (غير Ctrl+Enter للحفظ). */
// جهاز بماوس/تاتش باد (لاب أو كمبيوتر) — الموبايل والتابلت بيرجعوا false
const IS_PC=(()=>{try{return matchMedia("(hover:hover) and (pointer:fine)").matches}catch(e){return false}})();
function initShortcuts(ctx){
  if(window.__kbd)return;window.__kbd=1;
  const M=()=>SET.get("kbd",true),on=k=>M()&&SET.get("kbd_"+k,true); // الإعدادات › الكيبورد (بتتطبق فورًا)
  const {subs,mnB}=ctx;
  const go=f=>{if(f&&location.pathname.split("/").pop()!==f)location.href=f;else if(f&&f==="index.html")scrollTo(0,0)};
  const NAV=[
    ["KeyH","h","ا","الرئيسية",()=>"index.html"],
    ["KeyP","p","ح","تسجيل الإنتاج",()=>canSee(PROD[0])?PROD[0]:null],
    ["KeyO","o","خ","الطلبيات",()=>canSee(ORDERS[0])?ORDERS[0]:null],
    ["KeyR","r","ق","التقارير",()=>canSee(REPORTS[0])?REPORTS[0]:null],
    ["KeyS","s","س","بحث شامل",()=>canSee(SEARCH[0])?SEARCH[0]:null],
    ["KeyW","w","ص","العمال",()=>canSee(WORKERS[0])?WORKERS[0]:null],
    ["KeyC","c","ؤ","الأصناف والأكواد",()=>canSee(CATALOG[0])?CATALOG[0]:null],
    ["KeyA","a","ش","سجل النشاط",()=>canSee(ACTIVITY[0])?ACTIVITY[0]:null],
    ["KeyU","u","ع","المستخدمين",()=>canSee(USERS[0])?USERS[0]:null],
    ["KeyF","f","ب","ملفي الشخصي",()=>"profile.html"],
    ["KeyE","e","ث","الإعدادات",()=>"settings.html"]
  ];
  const typing=t=>{
    if(!t)return false;
    if(t.isContentEditable)return true;
    const n=t.tagName;
    if(n==="TEXTAREA"||n==="SELECT")return true;
    if(n==="INPUT")return!/^(checkbox|radio|button|submit|reset|range|file|image|color)$/i.test(t.type||"text");
    return false;
  };
  const modalOpen=()=>!!document.querySelector(".ov")||!!document.getElementById("kbh");
  // شريط صغير بيظهر بعد الضغط على g
  let pend=false,pt=null,hint=null;
  const endPend=()=>{pend=false;clearTimeout(pt);if(hint){hint.remove();hint=null}};
  const startPend=()=>{
    pend=true;clearTimeout(pt);pt=setTimeout(endPend,1500);
    if(!hint){hint=document.createElement("div");hint.className="kbhint";hint.textContent="انتقال إلى… (اضغط حرف الصفحة · ؟ للقائمة)";document.body.appendChild(hint)}
  };
  const focusSearch=()=>{
    const cand=[...document.querySelectorAll('input[type="search"],#q')].find(x=>x.offsetParent!==null&&!x.disabled);
    if(cand){cand.focus();try{cand.select()}catch(e){logErr(e)}return true}
    return false;
  };
  const secs=()=>visibleSections();
  function help(){
    if(document.getElementById("kbh")){closeHelp();return}
    const k=(a)=>`<kbd>${a}</kbd>`;
    const row=(keys,t)=>`<div class="kbr"><span>${keys}</span><b>${t}</b></div>`;
    const nav=!on("nav")?[]:NAV.filter(n=>{try{return n[4]()}catch(e){return false}}).map(n=>row(`${k("g")} ${k(n[1].toUpperCase())} <small>/ ${n[2]}</small>`,n[3])).join("");
    const sx=!on("nav")?[]:secs().slice(0,9).map((s,i)=>row(`${k("g")} ${k(i+1)}`,"قسم "+s[1])).join("");
    const tb=on("tabs")&&subs.length>1?subs.slice(0,9).map((x,i)=>{const l=subsOf(ctx.active).find(y=>y[1]===x);return row(k(i+1),l?l[0]:x)}).join(""):"";
    const o=document.createElement("div");o.id="kbh";o.className="kbh";o.setAttribute("role","dialog");o.setAttribute("aria-label","اختصارات الكيبورد");
    o.innerHTML=`<div class="kbbox"><div class="kbtop"><b>اختصارات الكيبورد</b><button type="button" class="kbx" aria-label="إغلاق">✕</button></div>
      <div class="kbcols">
        <div><h4>عام</h4>
          ${on("search")?row(k("/")+" أو "+k("Ctrl")+" "+k("K"),"البحث (أو فتح البحث الشامل)"):""}
          ${row(k("?"),"إظهار / إخفاء هذه القائمة")}
          ${on("quick")?row(k("M")+" <small>/ ة</small>","إظهار / إخفاء القائمة الجانبية")+row(k("T")+" <small>/ ف</small>","الوضع الليلي / النهاري")+row(k("R")+" <small>/ ق</small>","تحديث البيانات"):""}
          ${row(k("Esc"),"إغلاق النافذة / القائمة")}
          ${on("save")?row(k("Ctrl")+" "+k("Enter"),"حفظ داخل أي نافذة"):""}
          ${tb?`<h4>تبويبات الصفحة دي</h4>${tb}`:""}
        </div>
        <div><h4>انتقال سريع <small>(اضغط g ثم الحرف)</small></h4>${nav}${sx?`<h4>الأقسام</h4>${sx}`:""}</div>
      </div><p class="kbf">${M()?"":"الاختصارات مقفولة حاليًا. "}الاختصارات بتشتغل مع الكيبورد العربي والإنجليزي، ومش بتشتغل وانت بتكتب في خانة. تقدر تتحكم فيها من الإعدادات › الكيبورد.</p></div>`;
    document.body.appendChild(o);
    o.addEventListener("mousedown",e=>{if(e.target===o)closeHelp()});
    o.querySelector(".kbx").onclick=closeHelp;
  }
  window.kbdHelp=help;
  function closeHelp(){const o=document.getElementById("kbh");if(o)o.remove()}
  if(!document.getElementById("kbcss")){
    const st=document.createElement("style");st.id="kbcss";
    st.textContent=`.kbhint{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#222;color:#fff;padding:8px 16px;border-radius:20px;font-size:13px;z-index:99999;box-shadow:0 4px 16px rgba(0,0,0,.3)}
.kbh{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99998;display:flex;align-items:center;justify-content:center;padding:14px}
.kbbox{background:var(--card,#fff);color:var(--ink,var(--text,#222));border-radius:16px;max-width:760px;width:100%;max-height:88vh;overflow:auto;padding:18px 20px;box-shadow:0 12px 48px rgba(0,0,0,.35)}
.kbtop{display:flex;justify-content:space-between;align-items:center;font-size:17px;margin-bottom:6px}
.kbx{background:none;border:0;font-size:18px;cursor:pointer;color:inherit;padding:4px 8px}
.kbcols{display:grid;grid-template-columns:1fr 1fr;gap:6px 28px}@media(max-width:640px){.kbcols{grid-template-columns:1fr}}
.kbbox h4{margin:12px 0 6px;font-size:13px;color:var(--pri,#642631)}.kbbox h4 small{font-weight:400;opacity:.7}
.kbr{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px dashed var(--line,#ddd);font-size:13.5px}.kbr b{font-weight:500}
.kbbox kbd{display:inline-block;min-width:22px;text-align:center;padding:1px 7px;border:1px solid var(--line,#bbb);border-bottom-width:2px;border-radius:6px;background:var(--bg,#f6f6f6);font:600 12px/1.6 ui-monospace,Consolas,monospace;direction:ltr}
.kbf{margin:12px 0 0;font-size:12px;opacity:.7}`;
    document.head.appendChild(st);
  }
  // زر في قائمة الحساب
  try{const out=IS_PC&&ctx.um&&ctx.um.querySelector("#umout");if(out){const b=document.createElement("button");b.type="button";b.innerHTML="<span>اختصارات الكيبورد (؟)</span>";b.onclick=()=>{ctx.um.hidden=true;help()};out.before(b)}}catch(e){logErr(e)}

  document.addEventListener("keydown",e=>{
    if(e.isComposing||e.defaultPrevented)return;
    const code=e.code,mod=e.ctrlKey||e.metaKey;
    // Ctrl+Enter: حفظ داخل النافذة المفتوحة
    if(mod&&code==="Enter"){if(!on("save"))return;const sv=document.querySelector(".ov #mSave,#rv-ok");if(sv&&!sv.disabled){e.preventDefault();sv.click()}return}
    // Ctrl+K: بحث (حتى وانت جوه خانة)
    if(mod&&!e.altKey&&code==="KeyK"){if(!on("search"))return;e.preventDefault();if(!focusSearch()&&canSee(SEARCH[0]))go(SEARCH[0]);return}
    if(mod||e.altKey)return;
    if(typing(e.target)){return}
    if(!M())return;
    // ؟ أو Shift+/
    if((code==="Slash"&&e.shiftKey)||e.key==="?"||e.key==="؟"){e.preventDefault();endPend();help();return}
    if(modalOpen())return;
    if(pend){
      e.preventDefault();endPend();
      if(/^(Digit|Numpad)[1-9]$/.test(code)){const s=secs()[+code.slice(-1)-1];if(s)go(s[0]);return}
      const n=NAV.find(x=>x[0]===code);
      if(n){const f=n[4]();if(f)go(f);else toast("الصفحة دي مش متاحة لحسابك","warn")}
      return;
    }
    if(e.shiftKey)return;
    if(code==="Slash"){if(!on("search"))return;e.preventDefault();if(!focusSearch()&&canSee(SEARCH[0]))go(SEARCH[0]);return}
    if(code==="KeyG"){if(!on("nav"))return;e.preventDefault();startPend();return}
    if(code==="KeyM"){if(!on("quick"))return;e.preventDefault();mnB&&mnB.click();return}
    if(code==="KeyT"){if(!on("quick"))return;const b=document.getElementById("th");if(b){e.preventDefault();b.click()}return}
    if(code==="KeyR"){if(!on("quick"))return;const b=document.getElementById("rf");if(b){e.preventDefault();b.click()}return}
    if(/^(Digit|Numpad)[1-9]$/.test(code)){if(!on("tabs"))return;const i=+code.slice(-1)-1;if(subs.length>1&&subs[i]){e.preventDefault();location.hash=subs[i]}return}
  });
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.getElementById("kbh")){e.stopPropagation();closeHelp()}},true);
}
function renderNav(active){
  if(active===""||active==="index.html")setTimeout(()=>{try{showWhatsNew()}catch(e){logErr(e)}},1200);
  const cur=SECTIONS.find(s=>s[0]===active)||(active===ORDERS[0]?ORDERS:active===REPORTS[0]?REPORTS:active===SMART[0]?SMART:active===PROD[0]?PROD:active===ACTIVITY[0]?ACTIVITY:active===CATALOG[0]?CATALOG:active===WORKERS[0]?WORKERS:active===SEARCH[0]?SEARCH:active===WSEARCH[0]?WSEARCH:active===PROFILE[0]?PROFILE:active===USERS[0]?USERS:active===SETTINGS[0]?SETTINGS:active===AI[0]?AI:null),acc=cur?cur[3]:"var(--pri)";
  document.body.classList.add("hasside");document.body.style.setProperty("--acc",acc);
  const app=typeof APP!=="undefined"?APP:"إدارة الأقسام";
  const h=document.createElement("header");h.className="topbar";
  h.innerHTML=`<button class="iconbtn lbl" id="mn" aria-label="القائمة">${MENU}<span>القائمة</span></button><span class="brand"><img src="icon.svg" alt="MAS"><span class="bt"><b>MAS</b><small>الماس للخزف والصيني</small></span></span><span class="sp"></span><button class="iconbtn lbl" id="rf" aria-label="تحديث">${ico("refresh")}<span>تحديث</span></button><span class="tbw"><button ${avAttr(ME.avatar,"avatar")} id="av" aria-label="حسابي" aria-haspopup="true">${avText(ME.avatar,initialOf())}</button><small>حسابي</small></span>`;
  const ddSub=s=>{
    const on=s[0]===active,list=subsOf(s[0]);
    if(!list.length)return"";
    let last="",links="";
    list.forEach(x=>{const g=x[2]||"";if(g&&g!==last&&g!=="الرئيسية"){links+=`<div class="sgl">${g}</div>`}last=g;links+=`<a href="${x[1]==="prod"&&KEY[s[0]]?"reports.html#sec-"+KEY[s[0]]:s[0]+"#"+x[1]}" data-h="${x[1]}">${x[0]}</a>`});
    return `<div class="sg dd${on?" cur open":""}" style="--c:${s[3]}"><button type="button" class="sh${on?" on":""} ddt" aria-expanded="${on}">${ico(s[2])}<span>${s[1]}</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="sub">${links}</div></div>`;
  };
  const sg0=s=>`<div class="sg" style="--c:${s[3]}"><a class="sh ${s[0]===active?"on":""}" href="${s[0]}">${ico(s[2])}<span>${s[1]}</span></a></div>`;
  const sg=sg0; // الحريق: من غير قائمة منسدلة جانبية — كل التبويبات جوه الصفحة نفسها
  const ddOrders=()=>{
    const on=active===ORDERS[0];
    const links=SUBS["orders.html"].map(x=>`<a href="orders.html#${x[1]}" data-h="${x[1]}">${x[0]}</a>`).join("")+'<a href="reports.html#orders">تقرير الطلبيات</a>';
    return `<div class="sg dd${on?" cur open":""}" style="--c:${ORDERS[3]}"><button type="button" class="sh${on?" on":""} ddt" aria-expanded="${on}">${ico(ORDERS[2])}<span>${ORDERS[1]}</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="sub">${links}</div></div>`;
  };
  const NAVG=(()=>{try{return JSON.parse(localStorage.getItem("navg")||"{}")}catch(e){return{}}})();
  const grp=(t,a)=>{
    if(!a.length)return"";
    const body=a.join(""),hasOn=/class="sh on"/.test(body);
    const open=hasOn||(t in NAVG?NAVG[t]:(t==="الإنتاج"||t==="الأقسام"||t==="الطلبيات"||t==="المختبر"||t==="التقارير"||t==="العمال"));
    return `<div class="sgrp${open?"":" shut"}" data-g="${t}"><button type="button" class="sgt" aria-expanded="${open}"><span>${t}</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="sgb">${body}</div></div>`;
  };
  const side=document.createElement("aside");side.className="side";side.id="side";
  side.innerHTML=`<div class="side-head"><img src="icon.svg" alt="MAS"><div><b class="wm">MAS <span>الماس</span></b><em class="wsub">للخزف والصيني · إدارة الأقسام</em><small>${esc(ME.name||"")}${ME.name?" · ":""}${ROLE_AR[ME.role]||""}</small></div></div>
  <nav><a class="sh ${active===""||active==="index.html"?"on":""}" href="index.html" style="--c:var(--pri)">${ico("home")}<span>الرئيسية</span></a>
  ${(ME.role==="admin"||ME.role==="owner"||(ME.role==="manager"&&canReports()))?sg(AI):""}
  ${grp("الإنتاج",[sg(PROD)])}
  ${grp("الطلبيات",canReports()?[sg(ORDERS)]:[])}
  ${grp("الأقسام",[...visibleSections().map(sg),...soonSections().map(x=>`<div class="sg soon" style="--c:${x[2]}"><div class="sh soonitem" aria-disabled="true">${ico(x[1])}<span>${x[0]}<small class="soonn">سوف تُنشأ قريبًا</small></span></div></div>`)])}
  ${ME.lab?grp("المختبر",[sg(LAB)]):""}
  ${grp("التقارير",canReports()?[sg(REPORTS).replace(">"+REPORTS[1]+"<",">مركز التقارير<"),sg(SMART),sg(SEARCH)]:[])}
  ${grp("العمال",canReports()?[sg(WORKERS),sg(WSEARCH)]:[])}
  ${grp("المزيد",canReports()?[sg(CATALOG),...(ME.role==="admin"?[sg(USERS)]:[]),sg(ACTIVITY)]:[])}</nav>
  <div class="side-foot"><a class="sh ${active===PROFILE[0]?"on":""}" href="profile.html" style="--c:var(--pri)">${ico("user")}<span>ملفي الشخصي</span></a><a class="sh ${active===SETTINGS[0]?"on":""}" href="settings.html" style="--c:var(--pri)">${ico("cog")}<span>الإعدادات</span></a><button class="sh" id="th"></button><button class="sh" id="out">${ico("out")}<span>تسجيل الخروج</span></button><div class="ver" title="تاريخ الإصدار ${APP_BUILD}">الإصدار ${APP_VERSION}</div></div>`;
  const scrim=document.createElement("div");scrim.className="scrim";scrim.id="scrim";
  document.body.prepend(h);document.body.appendChild(side);document.body.appendChild(scrim);
  const open=v=>{document.body.classList.toggle("sideopen",v);if(v)setTimeout(()=>{try{const c=side.querySelector(".sg.cur");c&&c.scrollIntoView({block:"center"})}catch(e){logErr(e)}},80);const m=h.querySelector("#mn");m&&m.setAttribute("aria-expanded",v?"true":"false")};
  const mnB=h.querySelector("#mn"),wide=()=>matchMedia("(min-width:1100px)").matches;
  try{if(localStorage.getItem("navhide")==="1")document.body.classList.add("navhide")}catch(e){logErr(e)}
  const syncMn=()=>mnB.setAttribute("aria-expanded",String(wide()?!document.body.classList.contains("navhide"):document.body.classList.contains("sideopen")));
  mnB.setAttribute("aria-controls","side");syncMn();
  /* الكمبيوتر: القائمة بتظهر وتختفي بالضغط على زر القائمة (ومحفوظة). التابلت والموبايل: بتنزلق فوق الصفحة وتقفل لوحدها */
  mnB.onclick=()=>{if(wide()){const v=document.body.classList.toggle("navhide");try{localStorage.setItem("navhide",v?"1":"0")}catch(e){logErr(e)}syncMn()}else open(true)};
  scrim.onclick=()=>open(false);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.body.classList.contains("sideopen"))open(false)});
  side.querySelectorAll(".ddt").forEach(b=>b.onclick=()=>{const g=b.parentElement,on=g.classList.toggle("open");b.setAttribute("aria-expanded",String(on))});
  side.querySelectorAll(".sg.dd .sub a").forEach(a=>a.addEventListener("click",()=>setTimeout(()=>open(false),60)));
  side.querySelectorAll(".sgt").forEach(b=>b.onclick=()=>{
    const g=b.parentElement,shut=g.classList.toggle("shut");b.setAttribute("aria-expanded",String(!shut));
    NAVG[g.dataset.g]=!shut;try{localStorage.setItem("navg",JSON.stringify(NAVG))}catch(e){logErr(e)}
  });
  h.querySelector("#rf").onclick=async e=>{const b=e.currentTarget;if(b.dataset.busy)return;b.dataset.busy="1";b.classList.add("spin");try{await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));const fn=typeof window.__masRefresh==="function"?window.__masRefresh:(typeof load==="function"?load:null);if(fn){await Promise.race([Promise.resolve(fn()),new Promise(r=>setTimeout(r,12000))]);if(typeof toast==="function")toast("تم التحديث","ok")}else{location.reload();return}}catch(x){if(typeof toast==="function")toast("تعذّر التحديث — جرّب تاني","warn")}finally{delete b.dataset.busy;setTimeout(()=>b.classList.remove("spin"),400)}};
  side.querySelector("#th").onclick=toggleTheme;syncThemeIcon();
  side.querySelector("#th").insertAdjacentHTML("beforeend","<span>الوضع الليلي / النهاري</span>");
  side.querySelector("#out").onclick=async()=>{Snd.play("logout");await db.auth.signOut();location.href="index.html"};
  // قائمة الحساب (الصورة الرمزية في الشريط العلوي)
  const um=document.createElement("div");um.className="umenu";um.id="um";um.hidden=true;
  um.innerHTML=`<div class="uhead"><span ${avAttr(ME.avatar,"avatar big")}>${avText(ME.avatar,initialOf())}</span><div><b>${esc(ME.name||"بدون اسم")}</b><small>${esc(realEmail(ME.email))}</small>
    <div class="utags"><span class="tag">${ROLE_AR[ME.role]||""}</span>${!seesAll()?mySecs().map(k=>`<span class="tag">${SEC_AR[k]}</span>`).join(""):""}</div></div></div>
    <a href="profile.html">${ico("user")}<span>ملفي الشخصي</span></a>
    ${ME.role==="admin"?`<a href="users.html">${ico("users")}<span>المستخدمين والصلاحيات</span></a>`:""}
    ${ME.role==="admin"?`<a href="dev.html">${ico("spark")}<span>ماسي المطوّر</span></a>`:""}
    <a href="settings.html">${ico("cog")}<span>الإعدادات</span></a>
    <button id="umout">${ico("out")}<span>تسجيل الخروج</span></button>`;
  document.body.appendChild(um);
  const av=h.querySelector("#av");
  av.onclick=e=>{e.stopPropagation();um.hidden=!um.hidden};
  document.addEventListener("click",e=>{if(!um.hidden&&!um.contains(e.target))um.hidden=true});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")um.hidden=true});
  um.querySelector("#umout").onclick=async()=>{Snd.play("logout");await db.auth.signOut();location.href="index.html"};
  // الأقسام الفرعية: الرابط #open / #done ... بيفتح التبويب المناسب كأنها صفحة لوحدها
  const subs=subsOf(active).map(x=>x[1]);
  const head=document.createElement("div");head.className="pagehead";head.id="pagehead";
  window.markSub=()=>{
    const t=typeof tab!=="undefined"&&subs.includes(tab)?tab:"";
    side.querySelectorAll(".sg.cur .sub a").forEach(a=>a.classList.toggle("on",a.dataset.h===t));
    const lbl=subsOf(active).find(x=>x[1]===t);
    head.innerHTML=cur?`<span class="pi">${ico(cur===REPORTS?"chart":cur[2])}</span><div><b>${cur===REPORTS?"التقارير العامة":cur[1]}</b>${lbl?`<small>${lbl[0]}</small>`:""}</div>`:"";
  };
  const apply=(init)=>{
    let k=location.hash.slice(1);if(k==="reports")k="prod";
    const t=subs.includes(k)?k:(subs[0]||"");
    if(subs.length&&typeof tab!=="undefined"){tab=t;if(!init||t!=="open"&&t!=="log")try{setTab()}catch(e){logErr(e)}}
    markSub();open(false);if(!init)window.scrollTo(0,0);
  };
  const wrap=document.querySelector(".wrap");if(wrap&&cur)wrap.prepend(head);
  window.addEventListener("hashchange",()=>apply(false));apply(true);
  try{initShortcuts({subs,mnB,side,um,active})}catch(e){logErr(e)}
  try{mobileNav(active,mnB)}catch(e){logErr(e)}
  if(_today&&_today!==new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10))setTimeout(()=>toast("تاريخ تليفونك مختلف عن السيرفر، البرنامج هيستخدم تاريخ السيرفر","warn"),1200);
  applyPerms();hideSplash();updateBadge();
  setTimeout(()=>document.documentElement.classList.add("settled"),1600);
}
// ===== طباعة / PDF احترافي: ترويسة بالشعار واسم الجهة + ترقيم صفحات + تذييل =====
const _cssStr=t=>String(t).replace(/\\/g,"\\\\").replace(/"/g,'\\"').replace(/\n/g," ");
let _pt=null;
window.addEventListener("beforeprint",()=>{
  // الطباعة دايمًا بالوضع النهاري عشان الألوان والنصوص تطلع واضحة في الـ PDF
  if(_pt===null){_pt=document.documentElement.dataset.theme||"";document.documentElement.dataset.theme="light"}
  if(SET.get("psign",true)&&!document.getElementById("psg")){
    const w=document.querySelector(".wrap");
    if(w){const g=document.createElement("div");g.className="print-sign";g.id="psg";
      g.innerHTML='<div><span></span>إعداد: '+esc(window.__pby||(ME&&ME.name?ME.name:""))+'</div><div><span></span>مراجعة</div><div><span></span>اعتماد المدير</div>';w.appendChild(g)}
  }
  const org=(SET.get("org","")||"").trim()||(typeof APP!=="undefined"?APP:"إدارة الأقسام");
  const paper=SET.get("paper","A4"),orient=window.__po||SET.get("orient","portrait"),note=(SET.get("pnote","")||"").trim();
  const by="طُبع بواسطة "+(window.__pby||(ME&&ME.name?ME.name:"النظام")),when=new Date().toLocaleString("ar-EG");
  const cm=/Chrome\/(\d+)/.exec(navigator.userAgent),mb=!!cm&&+cm[1]>=131;
  let heads=[...document.querySelectorAll(".print-head")].filter(p=>p.parentElement&&p.parentElement.getClientRects().length);
  if(!heads.length){
    const w=document.querySelector(".wrap");
    if(w){const h=document.createElement("div");h.className="print-head gen";
      const t=((document.querySelector(".pagehead b")||document.querySelector("h1")||{}).textContent||document.title).trim();
      h.innerHTML="<h2>"+esc(t)+"</h2>";w.prepend(h);heads=[h]}
  }
  heads.forEach(h=>{
    if(h.querySelector(".pl-top"))return;
    const top=document.createElement("div");top.className="pl-top";
    const _d=new Date(),_p=n=>String(n).padStart(2,"0"),ref="MAS-"+String(_d.getFullYear()).slice(2)+_p(_d.getMonth()+1)+_p(_d.getDate())+"-"+_p(_d.getHours())+_p(_d.getMinutes());
    top.innerHTML=(SET.get("plogo",true)?'<img class="pl" src="logo-full.png" alt="">':"")+'<div class="pl-org"><b>'+esc(org)+'</b><small>الماس للخزف والصيني · MAS PORCELAIN</small></div><div class="pl-meta"><span class="pl-ref">'+ref+'</span>'+esc(by)+'<br>'+esc(when)+'</div>';
    h.prepend(top);
    const h2=h.querySelector("h2");
    if(h2&&h2.textContent.includes(" — ")){h2.dataset.o=h2.textContent;h2.textContent=h2.textContent.split(" — ").slice(1).join(" — ")}
  });
  const fam=FONTS[SET.get("font","tajawal")]?FONTS[SET.get("font","tajawal")][0]:"Tajawal";
  let css="@page{size:"+paper+" "+orient+";margin:"+(mb?"20mm":"16mm")+" 14mm "+(mb?"18mm":"16mm")+"}";
  if(mb){
    const box=(pos,txt)=>"@page{@"+pos+'{content:"'+_cssStr(txt)+'";font-family:"'+fam+'",sans-serif;font-size:8.5pt;color:#6b5a3a}}';
    css+='@page{@top-right{content:"MAS  |  الماس للخزف والصيني";font-family:"'+fam+'",sans-serif;font-size:9pt;font-weight:800;color:#642631;border-bottom:1.5pt solid #D7B96F;padding-bottom:3pt;vertical-align:bottom;width:100%}@top-left{content:"'+_cssStr(org)+'";font-family:"'+fam+'",sans-serif;font-size:8.5pt;color:#8a6d3b;border-bottom:1.5pt solid #D7B96F;padding-bottom:3pt;vertical-align:bottom;width:100%}}@page:first{@top-right{content:none;border:0}@top-left{content:none;border:0}}';
    css+=box("bottom-right",org+" · "+by+" · "+when);
    if(SET.get("pnums",true))css+="@page{@bottom-left{content:\"صفحة \" counter(page) \" من \" counter(pages);font-family:\""+fam+"\",sans-serif;font-size:8.5pt;color:#666}}";
    if(note)css+=box("bottom-center",note);
  }else{
    const f=document.createElement("div");f.className="print-foot";f.id="pf";
    f.textContent=by+" · "+when+(note?" · "+note:"");document.body.appendChild(f);
  }
  const st=document.createElement("style");st.id="pstyle";st.textContent=css;document.head.appendChild(st);
  document.documentElement.classList.toggle("pbw",!!SET.get("pbw",false));
});
window.addEventListener("afterprint",()=>{
  if(_pt!==null){if(_pt)document.documentElement.dataset.theme=_pt;else delete document.documentElement.dataset.theme;_pt=null}
  document.getElementById("psg")?.remove();
  ["pf","pstyle"].forEach(i=>document.getElementById(i)?.remove());
  document.querySelectorAll(".print-head.gen").forEach(h=>h.remove());
  document.querySelectorAll(".pl-top").forEach(t=>t.remove());
  document.querySelectorAll(".print-head h2[data-o]").forEach(h=>{h.textContent=h.dataset.o;delete h.dataset.o});
  document.documentElement.classList.remove("pbw");
});

/* ===== شاشة البداية (مرة واحدة في الجلسة) ===== */
function hideSplash(){
  try{window.__navStop&&window.__navStop()}catch(e){logErr(e)}
  const s=document.getElementById("splash");if(!s)return;
  try{sessionStorage.setItem("sp","1")}catch(e){logErr(e)}
  setTimeout(()=>{s.classList.add("done");setTimeout(()=>{s.classList.add("hide");setTimeout(()=>s.remove(),500)},260)},Math.max(0,600-performance.now()));
}
setTimeout(hideSplash,6000);

/* ===== مزامنة تلقائية: لما البيانات تتغير على السيرفر الصفحة بتتحدث لوحدها ===== */
(function(){
  let last=0,pending=false,hist=[];
  const busy=()=>{const a=document.activeElement;return !!document.getElementById("ov")||!!(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))};
  function run(){
    if(document.visibilityState!=="visible"||!navigator.onLine)return;
    if(busy()){pending=true;return}
    const now=Date.now();hist=hist.filter(t=>now-t<60000);
    if(hist.length>=6||now-last<1500)return; // حماية من التكرار
    hist.push(now);last=now;pending=false;
    try{
      const fn=typeof window.__masRefresh==="function"?window.__masRefresh:(typeof load==="function"?load:null);
      if(fn)Promise.resolve(fn()).catch(()=>{});
    }catch(e){logErr(e)}
  }
  addEventListener("mas-data",run);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")setTimeout(run,300)});
  setInterval(run,60000);
  setInterval(()=>{if(pending)run()},5000);
})();

/* ===== أنيميشن التحميل والتنقل بين الصفحات ===== */
(function(){
  const st=document.createElement("style");
  st.textContent=`#navl{position:fixed;inset:0;z-index:99;pointer-events:none}
#navl .bar{position:absolute;top:0;left:0;right:0;height:3px;transform-origin:100% 50%;transform:scaleX(0);opacity:0;background:linear-gradient(90deg,#B9984C,#E8D49B,#B9984C);box-shadow:0 0 10px rgba(215,185,111,.7)}
#navl.on .bar{opacity:1}
#navl.run .bar{transform:scaleX(.85);transition:transform 8s cubic-bezier(.1,.6,.2,1)}
#navl.fin .bar{transform:scaleX(1);opacity:0;transition:transform .25s ease-out,opacity .3s .25s}
#navl .dim{position:absolute;inset:0;display:grid;place-items:center;background:rgba(40,14,20,.3);opacity:0;transition:opacity .2s}
#navl.nav{pointer-events:auto}
#navl.nav .dim{opacity:1;transition-delay:.15s}
#navl.fin .dim{opacity:0;transition-delay:0s}
#navl .box{display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 26px;border-radius:18px;background:linear-gradient(160deg,#642631,#421B24);color:#E8D49B;font-size:.9rem;box-shadow:0 12px 34px rgba(0,0,0,.4)}
#navl .ring{width:42px;height:42px;border-radius:50%;border:4px solid rgba(215,185,111,.25);border-top-color:#D7B96F;animation:navspin .8s linear infinite}
@keyframes navspin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){#navl .ring{animation:none}#navl.run .bar{transition:none}}`;
  document.head.appendChild(st);
  const el=document.createElement("div");el.id="navl";
  el.innerHTML='<i class="bar"></i><div class="dim"><div class="box"><i class="ring"></i><span>جاري التحميل…</span></div></div>';
  document.body.appendChild(el);
  let t,f;
  function start(nav){
    clearTimeout(t);clearTimeout(f);
    el.classList.remove("fin");el.classList.add("on");
    if(nav)el.classList.add("nav");
    void el.offsetWidth;el.classList.add("run");
    f=setTimeout(stop,10000); // أمان: لو الصفحة ماتغيرتش (تحميل ملف مثلًا)
  }
  function stop(){
    if(!el.classList.contains("on"))return;
    clearTimeout(f);el.classList.add("fin");
    t=setTimeout(()=>el.classList.remove("on","nav","run","fin"),600);
  }
  window.__navStop=stop;
  // الصفحة الجديدة بتحمّل: شريط ذهبي فوق (إلا لو شاشة البداية ظاهرة)
  if(!document.getElementById("splash"))start(false);
  document.addEventListener("click",e=>{
    if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target.closest&&e.target.closest("a[href]");
    if(!a||(a.target&&a.target!=="_self")||a.hasAttribute("download"))return;
    let u;try{u=new URL(a.href,location.href)}catch(x){return}
    if(u.origin!==location.origin||/\.apk$/i.test(u.pathname))return;
    if(u.pathname===location.pathname&&u.search===location.search)return; // نفس الصفحة (تبويب داخلي)
    start(true);
  });
  addEventListener("beforeunload",()=>start(true));
  addEventListener("pageshow",e=>{if(e.persisted)stop()});
})();

/* ===== Skeleton وحالات الخطأ ===== */
function skel(id,n=3){
  const el=document.getElementById(id);if(!el)return;
  el.setAttribute("aria-busy","true");
  el.innerHTML=el.tagName==="TBODY"
    ?Array.from({length:n},()=>'<tr><td colspan="9"><i class="sk" style="height:22px"></i></td></tr>').join("")
    :Array.from({length:n},()=>'<div class="card skc"><div class="top"><i class="sk" style="width:40%;height:20px"></i><i class="sk" style="width:60px;height:20px;border-radius:99px"></i></div><i class="sk" style="width:70%;height:12px"></i><i class="sk" style="height:8px;margin-top:14px"></i><i class="sk" style="width:55%;height:12px;margin-top:14px"></i></div>').join("");
}
function settle(){document.body.classList.add("noanim")}
function fail(id,retry){
  const el=document.getElementById(id);
  // لو في بيانات معروضة بالفعل، نكتفي برسالة بدل ما نمسحها
  if(!el||(el.children.length&&!el.querySelector(".sk,.empty"))){toast("تعذر تحميل البيانات");return}
  const h='<div class="empty err-state">تعذر تحميل البيانات<br><button class="btn sm" id="retry">إعادة المحاولة</button></div>';
  el.removeAttribute("aria-busy");
  el.innerHTML=el.tagName==="TBODY"?`<tr><td colspan="9">${h}</td></tr>`:h;
  el.querySelector("#retry").onclick=()=>{skel(id);retry()};
}
function countUp(el,to,o={}){
  const t0=performance.now(),d=600,dec=o.dec||0,suf=o.suf||"";
  const fmt=v=>(dec?v.toFixed(dec):nf(Math.round(v)))+suf;
  if(document.body.classList.contains("noanim")){el.textContent=fmt(to);return}
  (function f(t){const p=Math.min(1,(t-t0)/d);el.textContent=fmt(to*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(f)})(t0);
}

/* ===== أدوات عامة ===== */
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(m,kind){
  let t=document.getElementById("toast");
  if(!t){t=document.createElement("div");t.id="toast";t.setAttribute("role","status");document.body.appendChild(t)}
  const type=kind||(/^(خطأ|حصل خطأ|تعذر|لم يتم)/.test(m)?"bad":/اكتب|كمّل|أكبر/.test(m)?"warn":"ok");
  t.textContent=m;t.className="";void t.offsetWidth;t.className="show "+type;
  Snd.play(type==="ok"?"success":type==="bad"?"error":"warn");
  clearTimeout(t._t);t._t=setTimeout(()=>t.className="",3000);
}
function closeModal(){
  cbHide();
  const o=document.getElementById("ov");if(!o)return;
  o.removeAttribute("id");
  if(document.documentElement.classList.contains("calm")){o.remove();return}
  o.classList.add("out");setTimeout(()=>o.remove(),170);
}
/* ===== ما الجديد: تلقائي من رسائل الـ commit على GitHub =====
   اكتب رسالة الـ commit بالعربي (السطر الأول + سطور إضافية اختيارية) وهتظهر لوحدها.
   الـ commits اللي رسالتها إنجليزي (Update x.js ...) بتتجاهل. لو عاوز تحكم يدوي: ضيف إصدار في APP_CHANGES وهيكسب. */
const GH_NAMES={"glaze.html":"صفحة الجليز","decoration.html":"صفحة الزخرفة","spray.html":"صفحة الرش","repair.html":"صفحة التصليح","casting.html":"صفحة الصب اليدوي","brush.html":"صفحة البرشر","finish.html":"صفحة الفنش","fire.html":"صفحة الحريق","production.html":"تسجيل الإنتاج","reports.html":"التقارير","orders.html":"الطلبيات","reports.js":"التقارير","search.html":"البحث الشامل","catalog.html":"الأصناف والألوان","workers.html":"العمال","users.html":"المستخدمين والصلاحيات","activity.html":"سجل النشاط","settings.html":"الإعدادات","profile.html":"الملف الشخصي","index.html":"الصفحة الرئيسية","common.js":"وظائف البرنامج الأساسية","style.css":"التصميم","theme.css":"التصميم والأيقونات","dash.js":"لوحة المؤشرات"};
function ghFiles(files){
  const n=[...new Set((files||[]).map(f=>GH_NAMES[String(f.filename||"").split("/").pop()]).filter(Boolean))];
  return n.length?"تحديث وتحسين: "+n.slice(0,4).join("، ")+(n.length>4?" وغيرها":""):"";
}
async function ghChanges(){
  const K="mas_gh_log";let o=null;
  try{o=JSON.parse(localStorage.getItem(K)||"null")}catch(e){logErr(e)}
  if(o&&Date.now()-o.t<20*60000){window.GH_STAT=o.l.length?"ok":"empty";return o.l}
  try{
    if(!navigator.onLine||typeof GH_REPO==="undefined"){window.GH_STAT="offline";throw 0}
    const H={headers:{Accept:"application/vnd.github+json"}};
    const r=await fetch("https://api.github.com/repos/"+GH_REPO+"/commits?per_page=30",H);
    if(!r.ok){window.GH_STAT="http"+r.status;throw 0}
    const l=[];let det=0;
    for(const c of await r.json()){
      const m=String((c.commit&&c.commit.message)||"");
      if(/^merge branch/i.test(m))continue;
      let lines=m.split("\n").slice(/^merge pull request/i.test(m)?1:0).map(x=>x.replace(/^[\s\-*•]+/,"").trim()).filter(Boolean);
      if(!/[\u0600-\u06FF]/.test(m)){
        /* رسالة إنجليزي (زي Add files via upload): نطلّع ملخص تلقائي من أسماء الملفات اللي اتغيّرت */
        lines=[];if(det++<5){try{const rr=await fetch("https://api.github.com/repos/"+GH_REPO+"/commits/"+c.sha,H);if(rr.ok){const f=ghFiles((await rr.json()).files);if(f)lines=[f]}}catch(e){logErr(e)}}
      }
      if(lines.length)l.push({sha:c.sha,d:String((c.commit.committer&&c.commit.committer.date)||"").slice(0,10),lines});
    }
    window.GH_STAT=l.length?"ok":"empty";
    try{localStorage.setItem(K,JSON.stringify({t:Date.now(),l}))}catch(e){logErr(e)}
    return l;
  }catch(e){return o?o.l:[]}
}
async function ghLog(){
  const m=typeof APP_CHANGES!=="undefined"&&APP_CHANGES[0];
  if(m&&m[0]===APP_VERSION)return m;
  const l=await ghChanges();
  return l.length?[APP_VERSION,l[0].d,l.slice(0,6).flatMap(x=>x.lines)]:(m||null);
}
async function showWhatsNew(force){
  const m=typeof APP_CHANGES!=="undefined"&&APP_CHANGES[0];
  let title,items,key,seenK;
  if(m&&m[0]===APP_VERSION){title="ما الجديد في الإصدار "+m[0];items=m[2];key=m[0];seenK="mas_seen_ver"}
  else{
    const l=await ghChanges();
    if(!l.length){if(force)toast("مفيش ملاحظات لهذا الإصدار");return}
    key=l[0].sha;seenK="mas_seen_sha";
    let seen="";try{seen=localStorage.getItem(seenK)||""}catch(e){logErr(e)}
    const n=l.findIndex(x=>x.sha===seen);
    if(!force&&n===0)return;
    const fresh=force?l.slice(0,6):(n<0?l.slice(0,5):l.slice(0,n));
    title="ما الجديد في البرنامج";items=fresh.flatMap(x=>x.lines);
  }
  try{if(!force&&localStorage.getItem(seenK)===key)return;if(!force)localStorage.setItem(seenK,key)}catch(e){if(!force)return}
  openModal(title,`<ul style="margin:0;padding:0 18px 0 0;line-height:1.9">${items.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`,closeModal,"تمام");
}
function openModal(title,body,onSave,saveText="حفظ"){
  closeModal();Snd.play("open");
  const d=document.createElement("div");d.className="ov";d.id="ov";
  const _more=_masWide()&&saveText==="حفظ"&&!/تعديل|حذف|تغيير|كلمة|مرور/.test(String(title))&&/type=["']?number/.test(String(body));
  d.innerHTML=`<div class="modal"><h3>${title}</h3><div>${body}</div><div class="row"><button class="btn" id="mSave">${saveText}</button>${_more?'<button class="btn ghost" id="mSaveMore" title="يحفظ ويفتح نموذج جديد بنفس الصنف والوردية (Ctrl+Shift+Enter)">حفظ وإضافة آخر</button>':""}<button class="btn ghost" onclick="closeModal()">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  d.addEventListener("mousedown",e=>{if(e.target===d)closeModal()});
  d.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();else if(e.key==="Enter"&&e.target.tagName==="INPUT"&&e.target.type!=="search"){e.preventDefault();_mNext(d,e.target)}});
  d.querySelector("input:not([type=date]):not([type=hidden]),select")?.focus({preventScroll:true});
  enhanceAll(d);if(d.querySelector(NAME_SEL))catReady();
  d.addEventListener("focusin",e=>{if(e.target.matches&&e.target.matches(NAME_SEL)){if(e.target.value)try{e.target.select()}catch(x){}}});
  const b=d.querySelector("#mSave"),b2=d.querySelector("#mSaveMore");
  const run=async(again)=>{const btn=again?b2:b;b.disabled=true;if(b2)b2.disabled=true;btn.classList.add("loading");try{if((await checkNames(d))&&await onSave()!==false){saveHist(d);if(again){const snap=_mSnap(d);closeModal();openModal(title,body,onSave,saveText);_mRestore(snap)}else closeModal()}}catch(e){toast("حصل خطأ: "+e.message)}finally{b.disabled=false;if(b2)b2.disabled=false;btn.classList.remove("loading")}};
  b.onclick=()=>run(false);
  if(b2)b2.onclick=()=>run(true);
  d.addEventListener("keydown",e=>{if(b2&&e.key==="Enter"&&e.ctrlKey&&e.shiftKey){e.preventDefault();run(true)}});
}
/* ===== لوحة المفاتيح داخل النوافذ (اللابتوب): Enter ينقل للحقل التالي والأخير يحفظ ===== */
function _masWide(){try{return matchMedia("(min-width: 1024px)").matches}catch(e){return false}}
function _mFields(d){return[...d.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=search]):not([type=file]):not([disabled]):not([readonly]),select:not([disabled]),textarea:not([disabled])")].filter(x=>x.offsetParent!==null)}
function _mNext(d,el){
  if(_masWide()){const f=_mFields(d),i=f.indexOf(el);if(i>-1&&i<f.length-1){const n=f[i+1];n.focus();if(n.select&&n.tagName==="INPUT")try{n.select()}catch(x){}return}}
  d.querySelector("#mSave")?.click();
}
function _mSnap(d){const o={};d.querySelectorAll("select[id],input[id]").forEach(x=>{if(x.id&&(x.tagName==="SELECT"||["text","date","time"].includes(x.type))&&x.value)o[x.id]=x.value});return o}
function _mRestore(snap){
  const apply=()=>{const d=document.getElementById("ov");if(!d)return;for(const id in snap){const el=d.querySelector("#"+CSS.escape(id));if(el&&el.value!==snap[id]){el.value=snap[id];if(el.value===snap[id]){el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))}}}};
  setTimeout(apply,0);setTimeout(()=>{apply();const d=document.getElementById("ov");const n=d&&d.querySelector("input[type=number]");if(n){n.focus();try{n.select()}catch(x){}}},260);
  try{toast("تم الحفظ — سجّل التالي")}catch(e){logErr(e)}
}
function today(){return _today||new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)}
function fmtD(d){return new Date(d+"T00:00:00").toLocaleDateString("ar-EG")}
// التاريخ مع اسم اليوم (الخميس ١٣‏/١١‏/٢٠٢٦) — بيُستخدم في التقارير
function fmtDW(d){if(!d)return"";const x=new Date(d+"T00:00:00");return isNaN(x)?String(d):x.toLocaleDateString("ar-EG",{weekday:"long"})+" "+fmtD(d)}
function ask(msg,yes="نعم، احذف"){return new Promise(res=>{
  const d=document.createElement("div");d.className="ov";d.style.zIndex=85;
  d.innerHTML=`<div class="modal"><h3>${msg}</h3><div class="row"><button class="btn" id="yes">${yes}</button><button class="btn ghost" id="no">إلغاء</button></div></div>`;
  document.body.appendChild(d);
  d.querySelector("#yes").onclick=()=>{d.remove();res(true)};
  d.querySelector("#no").onclick=()=>{d.remove();res(false)};
})}

/* ===== أوفلاين + PWA ===== */
(function(){
  const o=document.createElement("div");o.id="offline";o.setAttribute("role","status");o.setAttribute("aria-live","polite");
  o.innerHTML='<div class="ob"><svg class="wf" viewBox="0 0 24 24" aria-hidden="true"><path class="w1" d="M2 9a15 15 0 0 1 20 0"/><path class="w2" d="M5 12.5a10.5 10.5 0 0 1 14 0"/><path class="w3" d="M8.5 16a5.5 5.5 0 0 1 7 0"/><circle class="w4" cx="12" cy="19.5" r="1.2"/><path class="sl" d="M3 3l18 18"/><path class="ck" d="M6 13l4 4 8-9"/></svg><div class="ot"><b></b><small></small></div></div>';
  const T=o.querySelector("b"),S=o.querySelector("small");let hide=null;
  document.addEventListener("DOMContentLoaded",()=>document.body.appendChild(o));
  const pend=()=>{try{return Q_.get().length}catch(e){return 0}};
  /* نسخة صغيرة من عدد التسجيلات المعلقة في IndexedDB عشان الـ sw.js يقراها (هو مش بيشوف localStorage) */
  const meta=(()=>{let p=null;const open=()=>p||(p=new Promise(res=>{try{const q=indexedDB.open("mas-meta",1);q.onupgradeneeded=()=>q.result.createObjectStore("k");q.onsuccess=()=>res(q.result);q.onerror=q.onblocked=()=>res(null)}catch(e){res(null)}}));return{put:async(k,v)=>{const d=await open();if(!d)return;try{d.transaction("k","readwrite").objectStore("k").put(v,k)}catch(e){logErr(e)}}}})();
  window.masMeta=meta;
  /* Background Sync: نسجّل طلب "نبّهني لما النت يرجع" والنت واقع، والمتصفح بيصحّي الـ sw.js لما الاتصال يرجع حتى لو البرنامج مقفول */
  const regSync=()=>{try{navigator.serviceWorker.ready.then(r=>r.sync&&r.sync.register("net-back")).catch(()=>{})}catch(e){logErr(e)}};
  function down(){
    regSync();
    clearTimeout(hide);o.classList.remove("back","show");void o.offsetWidth;
    const n=pend();
    T.textContent="انقطع الاتصال بالإنترنت";
    S.textContent=n?n+" تسجيل محفوظ على الجهاز وهيتبعت أول ما يرجع الاتصال":"تقدر تكمل شغل، والتسجيلات هتتحفظ وتتبعت لما يرجع الاتصال";
    o.classList.add("show");try{Snd.play("warn")}catch(e){logErr(e)}
    try{navigator.vibrate&&navigator.vibrate([80,60,80])}catch(e){logErr(e)}
  }
  function up(){
    if(!o.classList.contains("show"))return;
    o.classList.add("back");T.textContent="رجع الاتصال";S.textContent="تم الاتصال بالإنترنت من جديد";
    try{Snd.play("success")}catch(e){logErr(e)}
    clearTimeout(hide);hide=setTimeout(()=>o.classList.remove("show","back"),2600);
  }
  /* إشعار نظام (يظهر والبرنامج في الخلفية) بانقطاع/رجوع النت، وبيختفي لوحده من الـ sw.js */
  const sysNote=(kind,body)=>{
    try{
      if(!("Notification" in window)||Notification.permission!=="granted")return;
      if(localStorage.getItem("net_notify")==="0")return; // المستخدم قفل التنبيه من الإعدادات
      if(document.visibilityState==="visible")return; // البرنامج قدامك: الشريط جوه البرنامج كفاية
      navigator.serviceWorker.ready.then(r=>{r.active&&r.active.postMessage({type:"net",kind,body})}).catch(()=>{});
    }catch(e){logErr(e)}
  };
  /* فحص حقيقي للإنترنت (navigator.onLine بيقول متصل بالشبكة بس، مش بالضرورة فيه نت) */
  async function probe(){
    if(!navigator.onLine)return false;
    const c=new AbortController(),t=setTimeout(()=>c.abort(),6000);
    try{await fetch("icon.svg?_chk="+Date.now(),{method:"HEAD",cache:"no-store",signal:c.signal});return true}
    catch(e){return false}finally{clearTimeout(t)}
  }
  let st=navigator.onLine?"on":"off",busy=false;
  function setNet(next){
    if(next===st)return;st=next;
    if(next==="off"){
      down();
      const n=pend();
      sysNote("off",n?n+" تسجيل محفوظ هيتبعت لما يرجع الاتصال":"تقدر تكمل شغل بدون إنترنت، والتسجيلات بتتحفظ على الجهاز");
    }else{
      const n=pend();
      up();
      sysNote("on",n?"جاري إرسال "+n+" تسجيل محفوظ":"تم الاتصال بالإنترنت من جديد");
    }
  }
  async function check(){
    if(busy)return;busy=true;
    try{setNet(await probe()?"on":"off")}finally{busy=false}
  }
  addEventListener("offline",()=>setNet("off"));
  addEventListener("online",async()=>{ // "online" ممكن تيجي قبل ما النت يشتغل فعلًا: نعيد الفحص كذا مرة
    for(let i=0;i<6;i++){await check();if(st==="on")return;await new Promise(r=>setTimeout(r,4000))}
  });
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")check()});
  let tick=0;setInterval(()=>{tick++;if(st==="off"||tick%3===0)check()},10000); // أوفلاين: كل 10 ثواني، متصل: كل 30
  document.addEventListener("DOMContentLoaded",()=>{meta.put("pend",pend());try{meta.put("netnotify",localStorage.getItem("net_notify")==="0"?"0":"1")}catch(e){logErr(e)}if(!navigator.onLine)down()});
  if("serviceWorker" in navigator&&/^https?:$/.test(location.protocol))addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
})();


/* ===== الوضع الداكن اليدوي — اللابتوب يعود للوضع النهاري الأصلي ===== */
const _masDesktopLight=()=>!!(window.matchMedia&&window.matchMedia("(min-width: 1024px)").matches);
try{if(_masDesktopLight()){document.documentElement.dataset.theme="light";localStorage.setItem("theme","light")}else{const t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}}catch(e){if(_masDesktopLight())document.documentElement.dataset.theme="light"}
const isDark=()=>_masDesktopLight()?false:(document.documentElement.dataset.theme?document.documentElement.dataset.theme==="dark":matchMedia("(prefers-color-scheme:dark)").matches);
function syncThemeIcon(){const b=document.getElementById("th");if(b)b.innerHTML=ico(isDark()?"sun":"moon")}
function toggleTheme(){if(_masDesktopLight()){document.documentElement.dataset.theme="light";try{localStorage.setItem("theme","light")}catch(e){logErr(e)}syncThemeIcon();return}const t=isDark()?"light":"dark";document.documentElement.dataset.theme=t;try{localStorage.setItem("theme",t)}catch(e){logErr(e)}syncThemeIcon()}

/* ===== بحث مساعد للقوائم الطويلة (يحافظ على select الأصلي) ===== */
(()=>{
  const clean=v=>String(v||"").normalize("NFD").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/\s+/g," ").trim().toLocaleLowerCase("ar");
  const enhance=root=>{
    const list=[];
    if(root&&root.matches&&root.matches("select"))list.push(root);
    if(root&&root.querySelectorAll)list.push(...root.querySelectorAll("select"));
    list.forEach(sel=>{
      if(sel.dataset.smartSearchReady||!sel.multiple||sel.disabled)return;
      const options=[...sel.options].filter(o=>!o.disabled&&o.value!=="");
      if(options.length<12)return;
      sel.dataset.smartSearchReady="1";
      const search=document.createElement("input");search.type="search";search.className="smart-select-search";
      search.placeholder="ابحث داخل الاختيارات…";search.setAttribute("aria-label","بحث داخل "+(sel.getAttribute("aria-label")||sel.id||"القائمة"));
      search.autocomplete="off";search.spellcheck=false;
      const hint=document.createElement("small");hint.className="smart-select-hint";hint.textContent="اكتب جزءًا من الاسم لتصفية الاختيارات؛ ويمكنك استخدام لوحة المفاتيح كالمعتاد.";
      sel.insertAdjacentElement("beforebegin",hint);hint.insertAdjacentElement("beforebegin",search);
      const userKey=()=>{const user=(typeof ME!=="undefined"&&ME&&ME.id)?ME.id:"local";return "mas_recent_select_"+user+"_"+(sel.id||sel.name||"list")};
      const recent=document.createElement("div");recent.className="smart-select-recents";search.insertAdjacentElement("afterend",recent);
      const paintRecent=()=>{let a=[];try{a=JSON.parse(localStorage.getItem(userKey())||"[]")}catch(e){logErr(e)};recent.replaceChildren();a.filter(v=>[...sel.options].some(o=>o.value===v&&!o.disabled)).slice(0,4).forEach(v=>{const o=[...sel.options].find(x=>x.value===v);const b=document.createElement("button");b.type="button";b.className="smart-select-recent";b.textContent=o.textContent;b.title=o.textContent;b.addEventListener("click",()=>{sel.value=v;sel.dispatchEvent(new Event("change",{bubbles:true}));search.value="";filter();sel.focus()});recent.appendChild(b)})};
      const filter=()=>{const q=clean(search.value);[...sel.options].forEach(o=>{o.hidden=!!q&&o.value!==sel.value&&!clean(o.textContent).includes(q)});recent.hidden=!!q};
      search.addEventListener("input",filter);paintRecent();
      sel.addEventListener("change",()=>{
        if(!sel.value)return;
        try{let a=JSON.parse(localStorage.getItem(userKey())||"[]");a=[sel.value,...a.filter(v=>v!==sel.value)].slice(0,5);localStorage.setItem(userKey(),JSON.stringify(a))}catch(e){logErr(e)}
        paintRecent();
      });
    });
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>enhance(document));else enhance(document);
  if("MutationObserver" in window){const mo=new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)enhance(n)})));mo.observe(document.documentElement,{childList:true,subtree:true})}
})();

/* ===== تواريخ وأرقام ===== */
const nf=n=>Number(n||0).toLocaleString(SET.get("digits","mix")==="arab"?"ar-EG":"en-US");
function addDays(d,n){const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
function daysBetween(a,b){return Math.round((new Date(b+"T00:00:00Z")-new Date(a+"T00:00:00Z"))/864e5)}
const LATE_DAYS=14;
function ageDays(d){return d?Math.max(0,daysBetween(String(d).slice(0,10),today())):0}
function ageTxt(d){const n=ageDays(d);return n===0?"النهارده":n===1?"من أمس":n===2?"من يومين":n<=10?`منذ ${n} أيام`:`منذ ${n} يوم`}
const isLate=(status,d)=>status==="open"&&ageDays(d)>LATE_DAYS;
function sumQty(rows,from,to){return rows.reduce((a,r)=>a+((!from||r.d>=from)&&(!to||r.d<=to)?r.qty:0),0)}

/* ===== بحث عربي ===== */
const norm=s=>String(s??"").toLowerCase().replace(/[\u064B-\u0652\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").trim();
const hit=(q,...t)=>!q||t.some(x=>norm(x).includes(q));
function searchBox(beforeId,onInput,ph="بحث بالصنف أو اللون…"){
  const el=document.getElementById(beforeId);if(!el)return;
  const d=document.createElement("div");d.className="search noprint";
  d.innerHTML=`${ico("search")}<input type="search" placeholder="${ph}" aria-label="بحث"><button type="button" class="x" hidden aria-label="مسح">×</button>`;
  el.before(d);
  const i=d.querySelector("input"),x=d.querySelector(".x");
  i.oninput=()=>{x.hidden=!i.value;onInput(norm(i.value))};
  x.onclick=()=>{i.value="";i.oninput();i.focus()};
}

/* ===== شريط ملخص (KPI) ===== */
// items: [[العنوان, القيمة, لون اختياري, {suf,dec}]]
function kpis(id,items){
  const el=document.getElementById(id)||id;if(!el)return;
  el.innerHTML=items.map(i=>`<div class="kpi"><div class="kv" ${i[2]?`style="color:${i[2]}"`:""}>0</div><div class="kl">${i[0]}</div>${i[4]?`<div class="kd ${i[4][0]}">${i[4][1]}</div>`:""}</div>`).join("");
  el.querySelectorAll(".kv").forEach((v,k)=>countUp(v,items[k][1],items[k][3]||{}));
}
/* ===== صورة للتقرير: تحويل عنصر في الصفحة لصورة PNG للمشاركة (html-to-image: بيعتمد على رسم المتصفح فبيدعم تصميم التطبيق كامل) ===== */
function loadH2C(){
  if(window.htmlToImage)return Promise.resolve();
  return new Promise((ok,no)=>{
    const s=document.createElement("script");
    s.src="https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.min.js";
    s.onload=ok;s.onerror=()=>no(new Error("محتاج إنترنت أول مرة لتحميل أداة الصورة"));
    document.head.appendChild(s);
  });
}
const SNAP_CSS=`
  #snapbox{--bg:#fff;--card:#fff;--ink:#222;--ink2:#444;--mute:#777;--line:#e5dfd3;--pri:#642631;color:#222;background:#fff;direction:rtl}
  #snapbox .noprint,#snapbox .rfil,#snapbox .rnav,#snapbox .rback,#snapbox .btn,#snapbox button,#snapbox .chips,#snapbox details.noprint{display:none!important}
  #snapbox .ps-off,#snapbox .ps-empty{display:none!important}
  #snapbox .print-head{display:block!important;background:linear-gradient(135deg,#642631,#4a1b24)!important;color:#fff!important;border-radius:14px;padding:16px 18px;margin:0 0 12px!important;border:0!important}
  #snapbox .print-head h2{color:#fff!important;margin:0 0 4px!important;font-size:22px!important}
  #snapbox .print-head .nums,#snapbox .print-head .rpd{color:#f0dca4!important;font-size:13px!important;opacity:1!important}
  #snapbox .ps-note{display:block!important;margin:0 0 10px;padding:7px 14px;border:1px dashed #B9984C;border-radius:8px;background:#FFFDF8;color:#6b5a3a;font-size:13px}
  #snapbox .kpis{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important}
  #snapbox .kpi{padding:8px 10px!important;min-height:0!important}
  #snapbox .kpi .kv{font-size:20px!important}
  #snapbox .card,#snapbox .kpi{animation:none!important;transition:none!important;box-shadow:none!important;transform:none!important;opacity:1!important}
  #snapbox *{animation:none!important;transition:none!important}
  #snapbox .snap-foot{margin-top:14px;padding:10px 4px 2px;border-top:2px solid #D7B96F;color:#6b5a3a;font-size:12px;display:flex;justify-content:space-between;gap:10px}
`;
async function snapElement(el,o={}){
  await loadH2C();
  const W=o.width||820,box=document.createElement("div");
  box.id="snapbox";
  box.style.cssText="width:"+W+"px;padding:14px;box-sizing:border-box;background:#fff";
  const holder=document.createElement("div");holder.style.cssText="position:fixed;left:-30000px;top:0;width:"+W+"px;pointer-events:none";holder.appendChild(box); // الصندوق نفسه في مكانه الطبيعي، والحاوية بس هي اللي برّه الشاشة
  const st=document.createElement("style");st.textContent=SNAP_CSS;box.appendChild(st);
  const cl=el.cloneNode(true);cl.removeAttribute("id");
  const sc=el.querySelectorAll("canvas"),dc=cl.querySelectorAll("canvas");
  sc.forEach((c,i)=>{try{const d=dc[i];d.width=c.width;d.height=c.height;d.getContext("2d").drawImage(c,0,0)}catch(e){logErr(e,"snap-canvas")}});
  cl.style.cssText+=";width:100%;max-width:none;margin:0;padding:0";
  box.appendChild(cl);
  const f=document.createElement("div");f.className="snap-foot";
  f.innerHTML="<span>إدارة الأقسام · الماس للخزف والصيني"+(o.by?" · "+esc(o.by):"")+"</span><span>"+new Date().toLocaleString("ar-EG")+"</span>";
  box.appendChild(f);
  document.body.appendChild(holder);
  try{
    await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,80)));
    const ratio=Math.max(1,Math.min(2,14000/Math.max(box.offsetHeight,1)));
    const opt={pixelRatio:ratio,backgroundColor:"#ffffff"};
    let blob;
    try{blob=await htmlToImage.toBlob(box,opt)}
    catch(e){logErr(e,"snap-fonts");blob=await htmlToImage.toBlob(box,Object.assign({skipFonts:true},opt))} // لو الخط الخارجي فشل نكمل بخط النظام
    if(!blob)throw new Error("الصورة طلعت كبيرة زيادة، قلّل الأقسام وجرّب تاني");
    return blob;
  }finally{holder.remove()}
}
async function deliverImage(blob,name,title,share){
  const file=new File([blob],name,{type:"image/png"});
  if(share&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({files:[file],title:title||"تقرير"});return}catch(e){if(e&&e.name==="AbortError")return}
  }
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  toast("اتحفظت صورة التقرير ✓");
}

/* ===== اختصارات التاريخ للفلاتر ===== */
function dateChips(fromId,toId,onChange){
  const f=document.getElementById(fromId),t=document.getElementById(toId);if(!f||!t)return;
  const w=document.createElement("div");w.className="chips noprint";
  const O=[["اليوم","today"],["7 أيام","7"],["الشهر","month"],["الكل","all"]];
  w.innerHTML=O.map(o=>`<button type="button" class="chip" data-k="${o[1]}">${o[0]}</button>`).join("");
  (f.closest(".two")||f.parentElement).before(w);
  const clear=()=>w.querySelectorAll(".chip").forEach(c=>c.classList.remove("on"));
  f.addEventListener("change",clear);t.addEventListener("change",clear);
  w.onclick=e=>{
    const b=e.target.closest(".chip");if(!b)return;const k=b.dataset.k,T=today();
    [f.value,t.value]=k==="all"?["",""]:k==="today"?[T,T]:k==="7"?[addDays(T,-6),T]:[T.slice(0,8)+"01",T];
    clear();b.classList.add("on");onChange();
  };
}

/* ===== تاريخ التسليم والتأجيل ===== */
const lateOrder=o=>o.status==="open"&&(o.due_date?today()>o.due_date:isLate(o.status,o.order_date));
function dueTag(o){
  if(o.status==="done"||!o.due_date)return "";
  const d=Math.round((new Date(o.due_date+"T12:00:00")-new Date(today()+"T12:00:00"))/864e5);
  return d<0?`<span class="tag late">متأخرة ${-d} يوم عن التسليم</span>`:d===0?'<span class="tag late">التسليم النهارده</span>':`<span class="tag">التسليم ${fmtD(o.due_date)} · باقي ${d} يوم</span>`;
}
function postponeOrder(sec,table,o,reload){
  if(!o)return;
  const base=o.due_date&&o.due_date>today()?o.due_date:today();
  const plus=n=>{const d=new Date(base+"T12:00:00");d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
  openModal("تأجيل الطلبية",`<div class="nums">${esc(o.item)} · التسليم الحالي: <b>${o.due_date?fmtD(o.due_date):"غير محدد"}</b></div>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:8px 0">${[1,3,7].map(n=>`<button type="button" class="btn ghost sm" onclick="document.getElementById('m-nd').value='${plus(n)}'">+${n===1?"يوم":n+" أيام"}</button>`).join("")}</div>
    <label>تاريخ التسليم الجديد</label><input type="date" id="m-nd" value="${plus(3)}" min="${today()}"><label>السبب (اختياري)</label><input id="m-pr">`,async()=>{
    const nd=document.getElementById("m-nd").value,why=document.getElementById("m-pr").value.trim();
    if(!nd){toast("اختار التاريخ الجديد");return false}
    if(nd===o.due_date){toast("اختار تاريخ مختلف");return false}
    const{error}=await db.from(table).update({due_date:nd,postponed_count:(o.postponed_count||0)+1}).eq("id",o.id);
    if(error){toast("خطأ: "+error.message);return false}
    const l=await db.from("order_postponements").insert({section:sec,order_id:o.id,old_date:o.due_date||null,new_date:nd,reason:why||null});
    await reload();toast(l.error?"اتأجلت، لكن سجل التأجيلات مش شغال":"تم التأجيل");
  },"تأجيل");
}

/* ===== القوائم الثابتة: اقتراحات + تصحيح الأخطاء الإملائية قبل الحفظ ===== */
let CAT=null,_catP=null;
// مسجّل الإنتاج (مش مدير ومعاه صلاحية التعديل مقفولة) يختار الصنف من قائمة الأصناف بس ومينفعش يضيف صنف جديد
const itemsLocked=()=>!!ME&&ME.role!=="admin"&&!can("edit");
const ITEM_CACHE="cat_items_v1";
const PAGE_KIND=/decoration/.test(location.pathname)?"code":"color";
const NAME_SEL="#m-item,#m-color,#m-color2,#m-name,#m-code,#m-sc,.msc,.nr .c,.it,.xi,.sb";
const kindOf=el=>(el.id==="m-item"||el.classList.contains("it")||el.classList.contains("xi"))?"item":el.id==="m-code"?"code":el.dataset.kind||PAGE_KIND;
const CATM={item:new Map(),color:new Map(),code:new Map()};
function catReady(){
  if(!_catP)_catP=(async()=>{
    let r=await db.from("catalog").select("id,kind,name,code").order("name");
    if(r.error&&/code/i.test(r.error.message||""))r=await db.from("catalog").select("id,kind,name").order("name");
    if(r.error){CAT=null;return}
    CAT={item:[],color:[],code:[]};
    r.data.forEach(x=>{if(CAT[x.kind]){CAT[x.kind].push(x.name);CATM[x.kind].set(x.name,{id:x.id,code:x.code||""})}});fillLists();
     try{localStorage.setItem(ITEM_CACHE,JSON.stringify(CAT.item))}catch(e){logErr(e)}
  })().catch(()=>{CAT=null});
  return _catP;
}
function fillLists(){
  if(!CAT)return;
  ["item","color","code"].forEach(k=>{
    let dl=document.getElementById("cat-"+k);
    if(!dl){dl=document.createElement("datalist");dl.id="cat-"+k;document.body.appendChild(dl)}
    dl.innerHTML=CAT[k].map(n=>`<option value="${esc(n)}">`).join("");
  });
}
function attachLists(root){enhanceAll(root)}
function lev(a,b){const m=a.length,n=b.length;if(!m)return n;if(!n)return m;let p=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function pick(msg,opts){return new Promise(res=>{
  const d=document.createElement("div");d.className="ov";d.style.zIndex=80;
  d.innerHTML=`<div class="modal"><h3>${esc(msg)}</h3><div style="display:flex;flex-direction:column;gap:8px">${opts.map((o,i)=>`<button class="btn ${i===opts.length-1?"ghost":""}" data-i="${i}">${esc(o)}</button>`).join("")}</div></div>`;
  document.body.appendChild(d);
  d.onclick=e=>{const b=e.target.closest("[data-i]");if(b){d.remove();res(+b.dataset.i)}};
})}
async function addCat(kind,name){
  const r=await db.from("catalog").insert({kind,name});
  if(r.error&&r.error.code!=="23505"){toast("خطأ: "+r.error.message);return false}
  if(CAT&&!CAT[kind].includes(name)){CAT[kind].push(name);CATM[kind].set(name,{id:null,code:""});fillLists()}
  return true;
}
// true = كمّل الحفظ | false = ارجع للتعديل
async function checkNames(root){
  const els=[...root.querySelectorAll(NAME_SEL)].filter(el=>el.type!=="hidden"&&el.dataset.skipCatalog!=="true");if(!els.length)return true; // الخانات المخفية (زي «الكمية» في طلبية الصب) مش أسماء ولا ألوان
  await catReady();
  const lock=itemsLocked();let cache=null;
  if(!CAT){ // مفيش اتصال بالكتالوج: مسجّل الإنتاج بيتراجع على آخر نسخة محفوظة من الأصناف
    if(!lock)return true;
    try{cache=JSON.parse(localStorage.getItem(ITEM_CACHE)||"null")}catch(e){logErr(e)}
    if(!Array.isArray(cache))return true;
  }
  const similar=(list,nv)=>list.map(n=>[n,lev(norm(n),nv),Math.min(norm(n).length,nv.length)]).filter(x=>x[1]<=Math.max(1,Math.floor(x[2]/4))).sort((x,y)=>x[1]-y[1])[0];
  for(const el of els){
    const kind=kindOf(el),v=el.value.trim();if(!v)continue;
    const locked=lock&&kind==="item"&&!el.readOnly; // الصنف المقفول من الطلبية (readOnly) مش بيتراجع
    if(!CAT&&!locked)continue;
    const list=CAT?CAT[kind]:cache,nv=norm(v),hit=list.find(n=>norm(n)===nv);
    if(hit){el.value=hit;continue}
    if(locked){ // مسجّل الإنتاج: الصنف لازم يكون في قائمة الأصناف
      const sm=similar(list,nv);
      if(sm){const c=await pick(`«${v}» مش في قائمة الأصناف. تقصد «${sm[0]}»؟`,[`استخدم «${sm[0]}»`,"رجوع للتعديل"]);if(c===0){el.value=sm[0];continue}return false}
      toast(`«${v}» مش في قائمة الأصناف — اختاره من القائمة أو كلّم المدير يضيفه`,"bad");return false;
    }
    if(!list.length){if(!await addCat(kind,v))return false;continue}
    const sim=similar(list,nv);
    if(sim){
      const c=await pick(`«${v}» مش في القائمة. تقصد «${sim[0]}»؟`,[`استخدم «${sim[0]}»`,`إضافة «${v}» كاسم جديد`,"رجوع للتعديل"]);
      if(c===0){el.value=sim[0];continue}if(c!==1)return false;
    }else if(await pick(`«${v}» مش في القائمة. تضيفه كاسم جديد؟`,["نعم، أضفه","رجوع للتعديل"])!==0)return false;
    if(!await addCat(kind,v))return false;
  }
  return true;
}

/* ===== الشغل بدون إنترنت: التسجيلات بتتحفظ على الجهاز وتتبعت لوحدها ===== */
const Q_={
  // Keep every account's queue isolated. Legacy pendingQ is deliberately left untouched.
  uid(){return ME&&ME.id?String(ME.id):""},
  key(u=this.uid()){return u?"pendingQ:"+String(u):null},
  failedKey(u=this.uid()){return u?"failedQ:"+String(u):null},
  get(u=this.uid()){const k=this.key(u);if(!k)return[];try{const q=JSON.parse(localStorage.getItem(k)||"[]");return Array.isArray(q)?q:[]}catch(e){return[]}},
  set(u,v){const k=this.key(u);if(!k)return false;try{localStorage.setItem(k,JSON.stringify(v));try{if(String(u)===this.uid())masMeta.put("pend",v.length)}catch(e){logErr(e)}return true}catch(e){return false}},
  failed(u=this.uid()){const k=this.failedKey(u);if(!k)return[];try{const q=JSON.parse(localStorage.getItem(k)||"[]");return Array.isArray(q)?q:[]}catch(e){return[]}},
  fail(u,it,err){const f=this.failed(u);f.push({...it,status:"Failed",err:String(err||"تعذر المزامنة"),failed_at:new Date().toISOString()});const k=this.failedKey(u);if(!k)return false;try{localStorage.setItem(k,JSON.stringify(f));return true}catch(e){return false}},
  add(it){
    const u=this.uid();if(!u)throw new Error("لا يمكن حفظ تسجيل دون تحديد حساب المستخدم");
    const row={...(it.row||{})};
    if(row.created_by&&String(row.created_by)!==u)throw new Error("هوية منشئ التسجيل لا تطابق الحساب الحالي");
    row.created_by=u; // Server-side trigger must verify this against auth.uid().
    const q=this.get(u),key=String(it.id||row.client_id||uuid());
    if(q.some(x=>String(x.id||x.idempotency_key)===key))return;
    q.push({...it,row,id:key,owner_id:u,status:"Pending",idempotency_key:key,created_at:new Date().toISOString()});
    if(!this.set(u,q))throw new Error("تعذر حفظ التسجيل المعلق على الجهاز");
  }
};
const uuid=()=>crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)});
const isNet=e=>!navigator.onLine||/fetch|network|load failed/i.test((e&&e.message)||"");
let WK=null,WK_AT=0;
async function wkLoad(force=false){
  // شارك طلب التحميل الجاري، وجدّد القائمة دوريًا حتى تظهر العمالة المضافة حديثًا.
  if(WK&&!force&&(WK_AT===0||Date.now()-WK_AT<30000))return WK;
  WK=(async()=>{
    let r=await db.from("workers").select("name,section,sections").eq("active",true).order("name");
    if(r.error)r=await db.from("workers").select("name,section").eq("active",true).order("name");
    if(r.error)throw r.error;
    WKA=Array.isArray(r.data)?r.data.filter(x=>x&&String(x.name||"").trim()):[];
    WK_AT=Date.now();
    const sl=document.getElementById("m-w");
    if(sl&&sl.tagName==="SELECT"){
      const cur=sl.value;sl.innerHTML=wkOpts();
      if(cur&&[...sl.options].some(o=>o.value===cur))sl.value=cur;
    }
    return WKA;
  })().catch(e=>{WK=null;WK_AT=0;try{console.error("تعذر تحميل قائمة العمال:",e)}catch(_){};return WKA});
  return WK;
}
// العامل ممكن يتبع أكتر من قسم: القسم الأساسي (section) + أقسام إضافية (sections)
let WKA=[];
const wkIn=(x,k)=>!!k&&(x.section===k||(Array.isArray(x.sections)&&x.sections.includes(k)));
// القسم الحالي للصفحة (لو معروف)
function wkCur(){
  let cs="";try{if(typeof sec==="string")cs=sec}catch(e){logErr(e)}
  if(/casting\.html/.test(location.pathname))return "casting";
  if(/brush\.html/.test(location.pathname))return "brush";
  if(/finish\.html/.test(location.pathname))return "finish";
  if(/fire\.html/.test(location.pathname))return "fire";
  if(/repair\.html/.test(location.pathname))return "repair";
  if(cs&&SEC_AR[cs])return cs;
  return KEY[location.pathname.split("/").pop()]||"";
}
// عمال القسم الحالي فقط (للفلاتر والتقارير)
function wkSel(){
  const cs=wkCur();
  if(cs)return WKA.filter(x=>wkIn(x,cs)).map(x=>x.name);
  if(!ME||seesAll())return WKA.map(x=>x.name);
  const ok=mySecs();
  return WKA.filter(x=>ok.some(k=>wkIn(x,k))).map(x=>x.name)
}
// اقتراحات خانة «اسم العامل»: عمال القسم الأول، وبعدهم باقي العمال (لو اشتغل يوم في قسم تاني)
function wkOpts(){
  const cs=wkCur(),o=x=>`<option value="${esc(x.name||x)}">${esc(x.name||x)}</option>`,base='<option value="">— اختار العامل —</option>';
  const all=!ME||seesAll();
  // المدير وصاحب المصنع: عمال القسم ثم باقي العمال. مسؤول القسم والمسجّل: عمال قسمهم بس + خيار كتابة اسم عامل اتنقل لقسمهم
  const other=all?"":'<option value="" id="m-w-other">✎ عامل تاني (اكتب الاسم)</option>';
  if(!all)return base+wkSel().map(o).join("")+other;
  if(!cs)return base+wkSel().map(o).join("");
  const mine=WKA.filter(x=>wkIn(x,cs)),others=WKA.filter(x=>!wkIn(x,cs));
  // اعرض الأسماء كاختيارات فعلية بدون عناوين optgroup التي قد تبدو كأنها أول عامل.
  return base+mine.concat(others).map(o).join("");
}
// خيار «عامل تاني»: بيظهر خانة كتابة، والاسم المكتوب بيبقى هو قيمة القائمة (فباقي الكود بيقراه عادي)
document.addEventListener("change",e=>{const s=e.target;if(!s||s.id!=="m-w"||s.tagName!=="SELECT")return;
  const x=document.getElementById("m-wx");if(!x)return;
  const on=!!(s.selectedOptions[0]&&s.selectedOptions[0].id==="m-w-other");
  x.style.display=on?"block":"none";if(on)x.focus();else x.value=""});
document.addEventListener("input",e=>{const x=e.target;if(!x||x.id!=="m-wx")return;
  const op=document.getElementById("m-w-other");if(op)op.value=x.value.trim()});
// لو اتحط اسم عامل مش في القائمة (تسجيل قديم أو عامل اتحذف) بنضيفه للقائمة عشان يفضل ظاهر عند التعديل
(()=>{const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value");if(!d||!d.set)return;
  Object.defineProperty(HTMLSelectElement.prototype,"value",{configurable:true,get(){return d.get.call(this)},set(v){
    if(this.id==="m-w"&&v&&![...this.options].some(o=>o.value===v)){const o=document.createElement("option");o.value=v;o.textContent=v;this.appendChild(o)}
    d.set.call(this,v);if(this._spr)this._spr()}});})();
// ===== البرشر: عدد القوالب وعدد الصبات (اختياريين) — القيم الافتراضية بتيجي من الصنف في الأصناف =====
// لا يتم حفظ أو استرجاع آخر عامل/صنف/كمية تلقائيًا؛ كل تسجيل جديد يبدأ فارغًا.
try{for(const k of Object.keys(localStorage)){if(k.startsWith("smart_")||k==="recent_workers")localStorage.removeItem(k)}}catch(e){logErr(e)}
// أزرار الكميات السريعة ثابتة ولا تحفظ آخر كمية أو تسترجعها.
function addQuickQtyButtons(){
  const q=document.getElementById("m-q");if(!q||q.dataset.quickQty==="1")return;
  q.dataset.quickQty="1";
  const row=document.createElement("div");row.className="qchips";
  const vals=[10,25,50,100];
  row.innerHTML=vals.map(v=>`<button type="button" class="chip" data-add="${v}">+${v}</button>`).join("")+`<button type="button" class="chip" data-clear="1">مسح</button>`;
  row.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.clear)q.value="";else q.value=(parseInt(q.value,10)||0)+(+b.dataset.add||0);
    q.dispatchEvent(new Event("input",{bubbles:true}));q.dispatchEvent(new Event("change",{bubbles:true}));
  });
  q.insertAdjacentElement("afterend",row);
}
let BRC=new Map();
async function brcLoad(){
  try{const r=await db.from("catalog").select("name,molds,pours").eq("kind","item");
    if(r.error)return;BRC=new Map((r.data||[]).map(x=>[norm(x.name),{m:x.molds,p:x.pours}]))}catch(e){logErr(e)}
}
const brcHtml=rec=>`<div class="two"><div><label>عدد القوالب (اختياري)</label><input type="number" id="m-mo" min="0" max="100000" inputmode="numeric" value="${rec&&rec.mo!=null?rec.mo:""}"></div><div><label>عدد الصبات (اختياري)</label><input type="number" id="m-po" min="0" max="100000" inputmode="numeric" value="${rec&&rec.po!=null?rec.po:""}"></div></div><div class="nums" id="m-brh" style="margin:2px 0 6px"></div>`;
// بيملا القوالب والصبات من بيانات الصنف أول ما يتختار، ولو المستخدم كتب قيمة بإيده بيسيبها
function brcWire(rec){
  const it=document.getElementById("m-item"),mo=document.getElementById("m-mo"),po=document.getElementById("m-po"),h=document.getElementById("m-brh");
  if(!it||!mo||!po)return;
  [mo,po].forEach(e=>e.addEventListener("input",()=>{e.dataset.t="1"}));
  const fill=()=>{const c=BRC.get(norm(it.value.trim()));
    if(!c||(c.m==null&&c.p==null)){if(h)h.textContent="";return}
    if(h)h.textContent="من بيانات الصنف: "+(c.m!=null?c.m+" قالب":"")+(c.m!=null&&c.p!=null?" · ":"")+(c.p!=null?c.p+" صبة":"");
    if(!rec){if(!mo.dataset.t&&c.m!=null)mo.value=c.m;if(!po.dataset.t&&c.p!=null)po.value=c.p}};
  it.addEventListener("input",fill);it.addEventListener("change",fill);(BRC.size?Promise.resolve():brcLoad()).then(fill);
}
const brcRead=()=>{const g=id=>{const e=document.getElementById(id);if(!e)return undefined;const v=e.value.trim();return v===""?null:Math.max(0,Math.min(100000,parseInt(v)||0))};return{molds:g("m-mo"),pours:g("m-po")}};
const BRC_ERR=/molds|pours/i;
const XW=(deco)=>'<label>'+(deco?'اسم العامل':'اسم العامل (اختياري)')+'</label><select id="m-w">'+wkOpts()+'</select><input id="m-wx" maxlength="60" placeholder="اكتب اسم العامل" autocomplete="off" style="display:none;margin-top:6px">';
// الزخرفة: اسم العامل بيظهر في أول الشاشة (XT)، وباقي الحقول في آخرها (XF)
const XT=(deco)=>{if(!deco)return "";wkLoad();return XW(true).replace("<label>اسم العامل</label>","<label>اسم العامل (اختياري)</label>")};
const XF=(deco)=>{wkLoad();return (deco?'<label>الرسمة — كود أو وصف (اختياري)</label><input id="m-ds" placeholder="مثال: كود 125 أو وردة بحواف ذهبي" maxlength="120">':XW(false))+'<label>ملاحظة (اختياري)</label><input id="m-n" placeholder="أي تعليق على الشغل">'};
// لون الرش: خانة منسدلة من قائمة الألوان، بتتملّى مسبقًا بلون الطلبية (تقدر تغيّره لو اترشّ بلون تاني)
const XS=(def,id="m-sc")=>'<label>لون الرش</label><input id="'+id+'" data-kind="color" value="'+esc(def||"")+'" placeholder="لون الرش" autocomplete="off" maxlength="60">';
const xfRead=()=>{const o={},w=(document.getElementById("m-w")||{}).value,n=(document.getElementById("m-n")||{}).value;if(w&&w.trim())o.worker=w.trim();if(n&&n.trim())o.note=n.trim();const d=(document.getElementById("m-ds")||{}).value;if(d&&d.trim())o.design=d.trim();const sc=(document.getElementById("m-sc")||{}).value;if(sc&&sc.trim())o.spray_color=sc.trim();return o};
async function insertRow(t,row){
  // Fail visibly instead of silently dropping client_id/worker/design/spray_color fields.
  return await db.from(t).insert(row);
}
// الصب اليدوي: أكتر من صنف لنفس العامل في تسجيل واحد
const CM={
  html:()=>'<div id="m-xr"></div><button type="button" class="btn ghost sm" id="m-xadd" style="margin:8px 0 2px">+ إضافة صنف آخر لنفس العامل</button>',
  wire(optsHtml,getMode,br){ // br: دالة بترجّع اسم الصنف من رقم الطلبية (للبرشر: بتضيف القوالب والصبات لكل صنف)
    const box=document.getElementById("m-xr"),add=document.getElementById("m-xadd");
    if(!box||!add)return{mode(){},read:()=>[]};
    const setMode=()=>{const o=getMode()==="order";
      box.querySelectorAll(".xo-w").forEach(e=>e.style.display=o?"":"none");
      box.querySelectorAll(".xi-w").forEach(e=>e.style.display=o?"none":"")};
    add.onclick=()=>{
      const d=document.createElement("div");d.className="xr";d.style.cssText="border-top:1px dashed var(--line,#ddd);margin-top:10px;padding-top:4px";
      d.innerHTML='<div class="xo-w"><label>الطلبية</label><select class="xo"><option value="">— اختار الطلبية —</option>'+optsHtml+'</select></div><div class="xi-w"><label>الصنف</label><input class="xi" list="m-items" maxlength="120" autocomplete="off"></div><label>عدد القطع</label><input class="xq" type="number" min="1" max="100000" inputmode="numeric">'+(br?'<div class="two"><div><label>عدد القوالب (اختياري)</label><input class="xmo" type="number" min="0" max="100000" inputmode="numeric"></div><div><label>عدد الصبات (اختياري)</label><input class="xpo" type="number" min="0" max="100000" inputmode="numeric"></div></div><div class="nums xbh" style="margin:2px 0 6px"></div>':'')+'<button type="button" class="btn ghost sm xrm" style="margin-top:6px">حذف الصنف ده</button>';
      box.appendChild(d);d.querySelector(".xrm").onclick=()=>d.remove();setMode();
      if(br){
        const mo=d.querySelector(".xmo"),po=d.querySelector(".xpo"),h=d.querySelector(".xbh"),xo=d.querySelector(".xo"),xi=d.querySelector(".xi");
        [mo,po].forEach(e=>e.addEventListener("input",()=>{e.dataset.t="1"}));
        const fill=()=>{const nm=getMode()==="order"?(br(parseInt(xo.value)||null)||""):xi.value.trim(),c=BRC.get(norm(nm));
          if(!c||(c.m==null&&c.p==null)){h.textContent="";return}
          h.textContent="من بيانات الصنف: "+(c.m!=null?c.m+" قالب":"")+(c.m!=null&&c.p!=null?" · ":"")+(c.p!=null?c.p+" صبة":"");
          if(!mo.dataset.t&&c.m!=null)mo.value=c.m;if(!po.dataset.t&&c.p!=null)po.value=c.p};
        xi.addEventListener("input",fill);xi.addEventListener("change",fill);xo.addEventListener("change",fill);
        (BRC.size?Promise.resolve():brcLoad()).then(fill);
      }
    };
    return{mode:setMode,read:()=>[...box.querySelectorAll(".xr")].map(d=>({oid:parseInt(d.querySelector(".xo").value)||null,item:d.querySelector(".xi").value.trim(),qty:parseInt(d.querySelector(".xq").value)||0,...(br?(()=>{const g=c=>{const v=d.querySelector(c).value.trim();return v===""?null:Math.max(0,Math.min(100000,parseInt(v)||0))};return{molds:g(".xmo"),pours:g(".xpo")}})():{})}))};
  }
};
// تسجيل الصب اليدوي: لو مفيش نت بيتحفظ على الجهاز وبيتبعت لوحده (زي باقي الأقسام)
async function castInsert(row,tbl="casting_log",sc="casting"){
  const id=uuid(),r2={...row,client_id:id};
  let res;try{res=await insertRow(tbl,r2)}catch(e){res={error:{message:String(e)}}}
  if(res.error&&isNet(res.error)){
    Q_.add({id,table:tbl,row:r2,sec:sc,rid:row.order_id||"free",qty:row.qty,txt:(row.item||"—")+(row.shift?" · "+row.shift:"")+(row.scrap?" · هالك "+row.scrap:"")});
    updateBadge();return{queued:true};
  }
  return res;
}
// ربط تلقائي بالطلبيات: يوزّع الكمية على الطلبيات المفتوحة لنفس الصنف (الأقرب تسليمًا أولًا)، والزيادة عن المتبقي تتسجّل «بدون طلبية»
function castAutoSplit(entries,orders){
  const rem=new Map(orders.map(o=>[o.id,Math.max(+o.rem||0,0)])),key=o=>String(o.due||o.date||"9999-12-31");
  const out=[];
  for(const e of entries){
    let left=e.qty;const k=norm(e.item);let fst=true;const mp=()=>{if(!fst)return{};fst=false;const o={};if(e.molds!=null)o.molds=e.molds;if(e.pours!=null)o.pours=e.pours;return o};
    const list=orders.filter(o=>norm(o.item)===k&&rem.get(o.id)>0).sort((a,b)=>key(a).localeCompare(key(b))||a.id-b.id);
    for(const o of list){if(left<=0)break;const t=Math.min(left,rem.get(o.id));out.push({item:o.item,qty:t,order_id:o.id,...mp()});rem.set(o.id,rem.get(o.id)-t);left-=t}
    if(left>0)out.push({item:e.item,qty:left,order_id:null,...mp()});
  }
  return out;
}
// بعد التسجيل: نظبط حالة الطلبية (مفتوحة / مكتملة)
async function syncAfter(it,expectedUid=""){
  if(expectedUid&&!(await currentQueueSession(expectedUid)))return false;
  const s=it.sync;if(!s)return false;
  if(s.lv){
    const{data}=await db.from(s.lv).select("*").eq("order_id",s.oid);
    const done=!!data&&data.length>0&&data.every(x=>x.produced>=x.total_required);
    if(expectedUid&&!(await currentQueueSession(expectedUid)))return false;
    await db.from(s.o).update({status:done?"done":"open"}).eq("id",s.oid);return done;
  }
  const{data}=await db.from(s.sv).select("*").eq("id",s.oid).single();
  const done=!!data&&data.produced>=data.qty_required;
  if(done){if(expectedUid&&!(await currentQueueSession(expectedUid)))return false;await db.from(s.o).update({status:"done"}).eq("id",s.oid)}return done;
}
let _fl=false;
async function currentQueueSession(uid){
  try{
    const s=await db.auth.getSession(),actual=String(s.data?.session?.user?.id||"");
    return !!actual&&actual===String(uid)&&actual===Q_.uid();
  }catch(e){return false}
}
async function insertQueuedRow(it,uid){
  if(!it||!it.table||!it.row||!it.id) return {error:{message:"بيانات التسجيل المعلق غير مكتملة"}};
  const row={...it.row,client_id:it.row.client_id||it.id,created_by:uid};
  // Never retry without client_id or created_by: that would defeat server idempotency/ownership.
  let r=await db.from(it.table).insert(row);
  if(r.error&&r.error.code==="23505"){
    // Treat a conflict as a successful retry only when this exact operation already exists
    // and the server confirms the same creator.
    try{
      const check=await db.from(it.table).select("id,created_by").eq("client_id",row.client_id).maybeSingle();
      if(!check.error&&check.data&&String(check.data.created_by)===String(uid))return {data:check.data,error:null,duplicate:true};
    }catch(e){logErr(e)}
  }
  return r;
}
async function flushQueue(){
  if(_fl||!navigator.onLine)return 0;
  const uid=Q_.uid();
  if(!uid||!(await currentQueueSession(uid)))return 0;
  _fl=true;let n=0;
  try{
    for(;;){
      if(!(await currentQueueSession(uid)))break; // leave remaining items Pending for their owner
      const q=Q_.get(uid);if(!q.length)break;
      let it=q[0];
      if(!it.owner_id||String(it.owner_id)!==uid||!it.row){
        // Keep unowned/foreign legacy records in the queue; never discard or replay them.
        q[0]={...it,status:"Failed",local_error:"هوية منشئ التسجيل غير مؤكدة؛ يلزم تصدير/مراجعة يدوية"};
        Q_.set(uid,q);break;
      }
      // A local owner_id is not proof of authorship: localStorage can be edited.
      // Never retrofit created_by onto an older queue item from the currently signed-in user.
      // Preserve the item for manual export/review instead of risking cross-account attribution.
      if(!it.row.created_by){
        q[0]={...it,status:"Failed",local_error:"التسجيل قديم ولا يحتوي على created_by موثوق؛ لن تتم نسبته للحساب الحالي تلقائيًا"};
        Q_.set(uid,q);break;
      }
      if(String(it.row.created_by)!==uid){
        q[0]={...it,status:"Failed",local_error:"هوية منشئ التسجيل لا تطابق الحساب الحالي"};
        Q_.set(uid,q);break;
      }
      q[0]={...it,status:"Syncing"};Q_.set(uid,q);
      // Recheck immediately before network write; server trigger remains the final authority.
      if(!(await currentQueueSession(uid))){q[0]={...it,status:"Pending"};Q_.set(uid,q);break;}
      let r;try{r=await insertQueuedRow(it,uid)}catch(e){r={error:{message:String(e)}}}
      if(!(await currentQueueSession(uid))){q[0]={...it,status:"Pending"};Q_.set(uid,q);break;}
      if(r.error){
        if(isNet(r.error)){q[0]={...it,status:"Pending"};Q_.set(uid,q);break;}
        if(!Q_.fail(uid,it,r.error.message||"رفض الخادم التسجيل"))break;
        toast("تسجيل اترفض: "+(r.error.message||"خطأ غير معروف"),"bad");
        q.shift();Q_.set(uid,q);continue;
      }
      // If auth changed during the request, don't mutate another user's queue.
      if(!(await currentQueueSession(uid)))break;
      try{await syncAfter(it,uid)}catch(e){/* production row is saved; status can be recalculated later */}
      q.shift();Q_.set(uid,q);n++;
    }
  }finally{_fl=false;updateBadge()}
  return n;
}
function updateBadge(){
  const n=Q_.get().length,tb=document.querySelector(".topbar");if(!tb)return;
  let b=document.getElementById("pend");
  if(!n){if(b)b.remove();return}
  if(!b){
    b=document.createElement("button");b.id="pend";b.className="iconbtn";b.style.position="relative";b.setAttribute("aria-label","مزامنة التسجيلات المعلقة");
    b.onclick=async()=>{const k=await flushQueue();toast(k?"اتسجل "+k+" تسجيل":navigator.onLine?"لسه مش قادر يتصل بالسيرفر":"لسه مفيش نت","warn");if(k&&typeof load==="function")load()};
    const rf=tb.querySelector("#rf");rf?rf.before(b):tb.appendChild(b);
  }
  b.className="iconbtn lbl";b.innerHTML=ico("refresh")+`<span>مزامنة</span><em style="position:absolute;top:-4px;inset-inline-end:-2px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:var(--warn);color:#fff;font-size:.7rem;font-style:normal;display:grid;place-items:center">${n}</em>`;
}
async function autoFlush(){
  if(!Q_.get().length)return;
  const n=await flushQueue();
  if(n){toast("اتسجل "+n+" تسجيل كان منتظر");if(typeof load==="function")load()}
}
// Supabase propagates auth changes between tabs. Reload to rebuild ME and the account-scoped queue.
db.auth.onAuthStateChange((event,session)=>{
  if(!["SIGNED_IN","SIGNED_OUT","USER_DELETED"].includes(event))return;
  const next=String(session?.user?.id||"");
  if(ME&&String(ME.id||"")!==next)setTimeout(()=>location.reload(),0);
});
addEventListener("online",autoFlush);
setInterval(autoFlush,30000);
document.addEventListener("DOMContentLoaded",()=>setTimeout(autoFlush,1500));

/* ===== رابط إعادة تعيين كلمة السر (من إيميل المدير) ===== */
db.auth.onAuthStateChange(ev=>{
  if(ev!=="PASSWORD_RECOVERY")return;
  setTimeout(()=>openModal("اختار كلمة سر جديدة",`<label>كلمة السر الجديدة</label><input id="r_pw" type="password" autocomplete="new-password"><label>تأكيد كلمة السر</label><input id="r_pw2" type="password" autocomplete="new-password">`,async()=>{
    const a=r_pw.value,b=r_pw2.value;
    if(a.length<6){toast("كلمة السر لازم تكون 6 حروف على الأقل");return false}
    if(a!==b){toast("التأكيد مش مطابق");return false}
    const{error}=await db.auth.updateUser({password:a});
    if(error){toast("خطأ: "+error.message);return false}
    toast("تم تغيير كلمة السر");try{history.replaceState(null,"",location.pathname)}catch(e){logErr(e)}
  },"حفظ"),300);
});


/* =====================================================================
   v2 — قوائم منسدلة + إنتاج بدون طلبية + هالك سريع + واتساب
   ===================================================================== */

/* ===== قوائم منسدلة (سهم ▾) لكل خانات الاختيار: صنف / لون / كود / عامل / سبب ===== */
const HIST_SEL="#m-r,#m-pr,#m-n,#m-nt,#m-dn";
// كل الخانات اللي تتحول لقائمة منسدلة (أي خانة عليها data-kind بتتفعّل تلقائيًا، وده بيشمل البحث الشامل)
const COMBO_SEL=NAME_SEL+",#m-gt,#m-rn,#m-ph,"+HIST_SEL+",#m-tsc,#m-nwc,input[data-kind]";
const CBX={p:null,inp:null,act:-1};
const cbKind=el=>el.id==="m-w"?"worker":(el.id==="m-gt"||el.id==="m-rn")?"cust":el.id==="m-ph"?"cphone":el.matches(HIST_SEL)?"hist:"+el.id:kindOf(el);
function cbHist(k){try{return JSON.parse(localStorage.getItem("hist_"+k.slice(5))||"[]")}catch(e){return[]}}
function saveHist(root){
  try{root.querySelectorAll("[data-cb^='hist:']").forEach(el=>{
    const v=el.value.trim();if(!v||v.length>60)return;
    const k="hist_"+el.dataset.cb.slice(5);let a=[];try{a=JSON.parse(localStorage.getItem(k)||"[]")}catch(e){logErr(e)}
    a=[v,...a.filter(x=>x!==v)].slice(0,25);localStorage.setItem(k,JSON.stringify(a));
  })}catch(e){logErr(e)}
}
function cbOpts(inp){
  const k=inp.dataset.cb;
  if(k==="worker")return wkSel().map(n=>[n,""]);
  if(k==="cust")return(typeof CUS!=="undefined"?CUS:[]).map(c=>[c.name,c.phone||""]);
  if(k==="cphone")return(typeof CUS!=="undefined"?CUS:[]).filter(c=>c.phone).map(c=>[c.phone,c.name]);
  if(k.startsWith("hist:"))return cbHist(k).map(n=>[n,""]);
  const out=[],seen=new Set();
  ((CAT&&CAT[k])||[]).forEach(n=>{seen.add(n);out.push([n,(CATM[k].get(n)||{}).code||""])});
  (inp._extra||[]).forEach(n=>{if(n&&!seen.has(n)){seen.add(n);out.push([n,""])}});
  return out;
}
function cbEnsure(){
  if(CBX.p)return CBX.p;
  const p=document.createElement("div");p.className="cbl";p.id="cbl";p.hidden=true;p.setAttribute("role","listbox");
  document.body.appendChild(p);
  p.addEventListener("pointerdown",e=>e.preventDefault());
  p.addEventListener("click",e=>{const b=e.target.closest(".cbo");if(b&&CBX.inp)cbPick(CBX.inp,b.dataset.v)});
  return CBX.p=p;
}
function cbPlace(){
  const p=CBX.p,inp=CBX.inp;if(!p||p.hidden||!inp)return;
  if(!inp.isConnected){cbHide();return}
  const r=inp.getBoundingClientRect(),vv=window.visualViewport,vh=vv?vv.height:innerHeight,vt=vv?vv.offsetTop:0;
  const below=vh-(r.bottom-vt),above=r.top-vt,h=Math.min(260,Math.max(120,Math.max(below,above)-16));
  p.style.width=r.width+"px";p.style.left=r.left+"px";p.style.maxHeight=h+"px";
  if(below<170&&above>below){p.style.top="auto";p.style.bottom=(innerHeight-r.top+4)+"px"}
  else{p.style.bottom="auto";p.style.top=(r.bottom+4)+"px"}
}
function hlText(t,raw){
  t=String(t);const i=raw?t.toLowerCase().indexOf(raw.toLowerCase()):-1;
  return i<0?esc(t):esc(t.slice(0,i))+"<mark>"+esc(t.slice(i,i+raw.length))+"</mark>"+esc(t.slice(i+raw.length));
}
function cbShow(inp,all){
  const p=cbEnsure();CBX.inp=inp;CBX.act=-1;
  const q=all?"":norm(inp.value);
  let opts=cbOpts(inp);const total=opts.length;
  if(q)opts=opts.filter(o=>norm(o[0]).includes(q)||(o[1]&&norm(o[1]).includes(q))).sort((a,b)=>(norm(a[0]).startsWith(q)?0:1)-(norm(b[0]).startsWith(q)?0:1));
  if(!opts.length){
    if(!all&&q){cbHide();return}
    p.innerHTML='<div class="cbe">'+(total?"مفيش نتائج":"القائمة فاضية — اكتب الاسم وهيتضاف")+"</div>";
  }else{
    p.innerHTML=opts.slice(0,100).map(o=>`<button type="button" class="cbo" role="option" data-v="${esc(o[0])}"><span>${hlText(o[0],q?inp.value.trim():"")}</span>${o[1]?`<small>${esc(o[1])}</small>`:""}</button>`).join("")+(opts.length>100?`<div class="cbe">و ${opts.length-100} كمان… اكتب للتصفية</div>`:"");
  }
  p.hidden=false;cbPlace();
  inp.closest(".cbw")?.classList.add("open");
}
function cbHide(){
  if(!CBX.p||CBX.p.hidden)return;
  CBX.p.hidden=true;document.querySelectorAll(".cbw.open").forEach(w=>w.classList.remove("open"));CBX.act=-1;
}
function cbPick(inp,v){
  inp._setting=true;inp.value=v;
  inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));
  inp._setting=false;cbHide();
  if(inp.dataset.cb==="item"||inp.dataset.cb==="code")cbPreview(inp);
  if(Snd)Snd.play("tap");
}
const _pvC=new Map();
async function cbPreview(inp){
  const k=inp.dataset.cb;if(k!=="item"&&k!=="code")return;
  const w=inp.closest(".cbw");if(!w)return;
  const host=inp.closest(".nr")||w; // صفوف الأكواد: المعاينة تحت الصف كله عشان ما تبوّظش الشبكة
  let box=host.nextElementSibling;if(!box||!box.classList.contains("cbp")||box.dataset.k!==k){box=document.createElement("div");box.className="cbp";box.dataset.k=k;box.hidden=true;host.after(box)}
  const v=inp.value.trim(),m=v&&CATM[k].get(v);
  if(!m||!m.id){box.hidden=true;box.innerHTML="";return}
  try{
    let d=_pvC.get(m.id);
    if(!d){
      const r=await db.from("catalog").select("image,code").eq("id",m.id).maybeSingle();
      if(r.error||!r.data)return;d=r.data;_pvC.set(m.id,d);
    }
    if(inp.value.trim()!==v)return; // المستخدم غيّر الكلمة أثناء التحميل
    const im=safeAv(d.image);if(!im&&!d.code){box.hidden=true;box.innerHTML="";return}
    box.innerHTML=(im?`<img src="${im}" alt="">`:"")+`<span><b>${k==="code"?"كود الرسمة: ":""}${esc(v)}</b>${d.code?`<small>كود الصنف: ${esc(d.code)}</small>`:""}</span>`;
    box.hidden=false;
  }catch(e){logErr(e)}
}
const cbSheetMode=inp=>(matchMedia("(pointer:coarse)").matches||innerWidth<700)&&!!(inp&&inp.closest("#ov"));
// الكيبورد: القائمة بتتحسب على المساحة المرئية فعلًا (visualViewport): فوق الكيبورد، جوه حدود الشاشة، وبيتعاد حسابها مع أي تغيير
// بترجّع دالة تفكّ المستمعين (تتنادى عند الإغلاق)
function kbFit(o){
  const vv=window.visualViewport,S=o.querySelector(".sps");
  const fit=()=>{if(!o.isConnected)return;
    if(!vv||vv.scale>1.01){o.style.top=o.style.height="";S.style.maxHeight="";return}
    const full=Math.max(innerHeight,document.documentElement.clientHeight),kb=vv.height<full*0.85;
    const top=Math.max(0,vv.offsetTop),h=Math.max(120,Math.min(vv.height,full-top));
    o.style.inset="auto";o.style.left="0";o.style.right="0";o.style.top=top+"px";o.style.height=h+"px";
    S.style.maxHeight=kb?Math.max(110,h-8)+"px":"";};
  const evs=[[vv,"resize"],[vv,"scroll"],[window,"resize"],[window,"orientationchange"]].filter(x=>x[0]);
  evs.forEach(([t,n])=>t.addEventListener(n,fit));fit();[120,300,600,1000].forEach(t=>setTimeout(fit,t));
  return()=>evs.forEach(([t,n])=>t.removeEventListener(n,fit));
}
function cbSheet(inp){
  if(!inp||!inp.isConnected||inp.readOnly||inp.disabled||document.getElementById("spo"))return;
  const k=inp.dataset.cb,wrap=inp.closest(".cbw"),lbEl=(wrap?wrap:inp).previousElementSibling,
    lb=(lbEl&&lbEl.tagName==="LABEL"?lbEl.textContent:(inp.placeholder||"اختيار")).replace(/\(اختياري\)|—.*$/g,"").trim()||"اختيار";
  const free=!(["item","color","code"].includes(k)&&itemsLocked()&&k==="item"); // مسجّل الإنتاج: الصنف من القائمة بس
  const o=document.createElement("div");o.className="spo";o.id="spo";
  o.innerHTML=`<div class="sps" role="dialog" aria-modal="true"><div class="hd"><h4>${esc(lb)}</h4></div><div class="sq"><input type="search" id="spq" placeholder="اكتب للبحث…" autocomplete="off" enterkeyhint="done"></div><div class="ls" id="spl"></div><div class="ft" id="spf"></div></div>`;
  document.body.appendChild(o);
  const L=o.querySelector("#spl"),F=o.querySelector("#spf"),Q=o.querySelector("#spq");
  Q.value=inp.value&&cbOpts(inp).some(x=>x[0]===inp.value.trim())?"":inp.value;
  const unfit=kbFit(o);
  const close=()=>{unfit();o.remove();document.removeEventListener("keydown",kd,true)};
  const kd=e=>{if(e.key==="Escape"){e.stopPropagation();close()}};document.addEventListener("keydown",kd,true);
  const pick=v=>{close();cbPick(inp,v)};
  const render=()=>{
    const raw=Q.value.trim(),q=norm(raw),cur=inp.value.trim();let opts=cbOpts(inp);const total=opts.length;
    if(q)opts=opts.filter(x=>norm(x[0]).includes(q)||(x[1]&&norm(x[1]).includes(q))).sort((a,b)=>(norm(a[0]).startsWith(q)?0:1)-(norm(b[0]).startsWith(q)?0:1));
    let h=(cur&&!q?`<button type="button" class="spo-i none" data-v=""><span class="tx"><span>مسح الاختيار</span></span></button>`:"")+opts.slice(0,100).map(x=>`<button type="button" class="spo-i ${x[0]===cur?"on":""}" data-v="${esc(x[0])}">${spAv(x[0])}<span class="tx"><span>${hlText(x[0],raw)}</span></span>${x[1]?`<small class="cc">${esc(x[1])}</small>`:""}<span class="ck">${SP_CK}</span></button>`).join("");
    if(opts.length>100)h+=`<div class="em">و ${nf(opts.length-100)} كمان… اكتب للتصفية</div>`;
    const exact=raw&&cbOpts(inp).some(x=>norm(x[0])===q);
    if(raw&&!exact&&free)h+=`<button type="button" class="spo-i other" data-v="${esc(raw)}"><span class="tx"><span>＋ استخدام «${esc(raw)}» كاسم جديد</span></span></button>`;
    if(!opts.length&&!(raw&&free))h=`<div class="em">${total?"مفيش نتائج — كلّم المدير يضيف الاسم":"القائمة فاضية"}</div>`;
    L.innerHTML=h;F.textContent=total>6?(q?nf(opts.length)+" من "+nf(total):nf(total)+" اختيار"):"";
  };
  render();Q.oninput=render;
  Q.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();const b=L.querySelector(".spo-i");if(b)pick(b.dataset.v)}};
  const t0=Date.now();o.addEventListener("click",e=>{if(Date.now()-t0<450){e.stopPropagation();return} /* نفس الضغطة اللي فتحت القائمة ما تقفلهاش ولا تختار منها */ if(e.target===o)return close();const b=e.target.closest(".spo-i");if(b&&b.dataset.v!=null)pick(b.dataset.v)});
  if(cbOpts(inp).length>8||!cbOpts(inp).length)Q.focus({preventScroll:true});
  Q.addEventListener("focus",()=>{[100,300,600].forEach(t=>setTimeout(()=>{fit();window.scrollTo(window.scrollX,window.scrollY)},t))});
}
function enhanceCombo(inp){
  if(!inp||inp.dataset.cb||inp.tagName!=="INPUT"||inp.type==="hidden")return;
  inp.dataset.cb=cbKind(inp);
  const lid=inp.getAttribute("list");
  inp._extra=lid?[...document.querySelectorAll("#"+lid+" option")].map(o=>o.value):[];
  inp.removeAttribute("list");inp.setAttribute("autocomplete","off");
  const w=document.createElement("span");w.className="cbw";inp.parentNode.insertBefore(w,inp);w.appendChild(inp);
  const b=document.createElement("button");b.type="button";b.className="cbb";b.tabIndex=-1;b.setAttribute("aria-label","عرض القائمة");
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';w.appendChild(b);
  b.addEventListener("pointerdown",e=>e.preventDefault());
  b.addEventListener("click",()=>{
    if(inp.readOnly||inp.disabled)return;if(cbSheetMode(inp)){catReady().then(()=>cbSheet(inp));return}
    if(CBX.inp===inp&&CBX.p&&!CBX.p.hidden){cbHide();return}
    catReady().then(()=>cbShow(inp,true));
  });
  if(cbSheetMode(inp)){inp.setAttribute("inputmode","none");
    inp.addEventListener("pointerdown",e=>{if(!inp.readOnly&&!inp.disabled)e.preventDefault()}); // يمنع الكيبورد والتركيز بس
    inp.addEventListener("click",e=>{if(inp.readOnly||inp.disabled)return;e.preventDefault();inp.blur();catReady().then(()=>cbSheet(inp))}); // نفس طريقة السهم (click) عشان تشتغل من أي مكان في الخانة
    inp.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&!inp.readOnly&&!inp.disabled){e.preventDefault();catReady().then(()=>cbSheet(inp))}})}
  inp.addEventListener("focus",()=>{
    if(cbSheetMode(inp))return;
    const v=inp.value.trim();
    catReady().then(()=>{if(document.activeElement!==inp)return;const ex=cbOpts(inp).some(o=>o[0]===v);cbShow(inp,!v||ex)});
  });
  inp.addEventListener("input",()=>{if(inp._setting||cbSheetMode(inp))return;catReady().then(()=>cbShow(inp,false))});
  if(inp.dataset.cb==="item"||inp.dataset.cb==="code"){
    let _pt;const pv=()=>{clearTimeout(_pt);_pt=setTimeout(()=>catReady().then(()=>cbPreview(inp)),200)};
    inp.addEventListener("input",pv);inp.addEventListener("change",pv);
    if(inp.value.trim())pv();
  }
  inp.addEventListener("blur",()=>setTimeout(()=>{if(CBX.inp===inp&&document.activeElement!==inp)cbHide()},140));
  inp.addEventListener("keydown",e=>{
    const open=CBX.p&&!CBX.p.hidden&&CBX.inp===inp,os=open?[...CBX.p.querySelectorAll(".cbo")]:[];
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();if(!open){catReady().then(()=>cbShow(inp,true));return}
      if(!os.length)return;CBX.act=(CBX.act+(e.key==="ArrowDown"?1:-1)+os.length)%os.length;
      os.forEach((o,i)=>o.classList.toggle("act",i===CBX.act));os[CBX.act].scrollIntoView({block:"nearest"});
    }else if(e.key==="Enter"&&open&&CBX.act>=0&&os[CBX.act]){
      e.preventDefault();e.stopPropagation();cbPick(inp,os[CBX.act].dataset.v);
    }else if(e.key==="Escape"&&open){e.stopPropagation();cbHide()}
  });
}
function enhanceAll(root){
  if(!root||!root.querySelectorAll)return;
  root.querySelectorAll(COMBO_SEL).forEach(el=>{if(el.type!=="hidden")enhanceCombo(el)});
}
/* ===== قوائم ذكية بدل القوائم العادية (select): شاشة اختيار من تحت + بحث + أفاتار للعمال + الأخيرون ===== */
const SP_SEL="select:not([multiple]):not([size]):not([data-native])";
const SP_HUES=[345,18,38,150,200,265,300,320];
const spHue=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))%997;return SP_HUES[h%SP_HUES.length]};
const spInit=s=>String(s).replace(/[^\p{L}\p{N}\s]/gu,"").trim().split(/\s+/).slice(0,2).map(w=>[...w][0]||"").join("")||"؟";
const SP_CH='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',SP_CK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const spAv=n=>`<span class="spav" style="--h:${spHue(n)}">${esc(spInit(n))}</span>`;
const spClean=t=>String(t).replace(/^[\s—–-]+|[\s—–-]+$/g,"").trim();
function spOpts(sel){
  const out=[];
  [...sel.children].forEach(ch=>{
    if(ch.tagName==="OPTGROUP")[...ch.children].forEach(o=>out.push([o,ch.label]));
    else if(ch.tagName==="OPTION")out.push([ch,""]);
  });
  return out.map(([o,g])=>({i:o.index,v:o.value,t:o.textContent.trim(),g,other:o.id==="m-w-other",dis:o.disabled}));
}
function spSub(name){
  try{const w=WKA.find(x=>x.name===name);if(!w)return"";
    const ks=[w.section,...(Array.isArray(w.sections)?w.sections:[])].filter((k,i,a)=>k&&a.indexOf(k)===i);
    return ks.map(k=>SEC_AR[k]||k).join(" · ")}catch(e){return""}
}
function spOpen(sel){
  if(!sel||sel.disabled||document.getElementById("spo"))return;
  const worker=sel.id==="m-w",wrap=sel.closest(".spw"),lb=wrap&&wrap.previousElementSibling&&wrap.previousElementSibling.tagName==="LABEL"?wrap.previousElementSibling.textContent.trim():(sel.getAttribute("aria-label")||"اختيار");
  const o=document.createElement("div");o.className="spo";o.id="spo";
  const total=spOpts(sel).length,srch=total>6;
  o.innerHTML=`<div class="sps" role="dialog" aria-modal="true"><div class="hd"><h4>${esc(lb)}</h4></div>${srch?'<div class="sq"><input type="search" id="spq" placeholder="'+(worker?"ابحث عن عامل…":"ابحث…")+'" autocomplete="off"></div>':""}<div class="ls" id="spl"></div><div class="ft" id="spf"></div></div>`;
  document.body.appendChild(o);
  const L=o.querySelector("#spl"),F=o.querySelector("#spf"),Q=o.querySelector("#spq");
  const unfit=kbFit(o);
  const close=()=>{unfit();o.remove();sel._spLive=null;document.removeEventListener("keydown",esc_,true)};
  const esc_=e=>{if(e.key==="Escape"){e.stopPropagation();close()}};
  document.addEventListener("keydown",esc_,true);
  const row=(x,q,cls="")=>{
    const sub=worker&&x.v&&!x.other?spSub(x.v):"",on=x.i===sel.selectedIndex;
    if(!x.v&&!x.other)return `<button type="button" class="spo-i none ${on?"on":""}" data-i="${x.i}"><span class="tx"><span>${esc(spClean(x.t)||"بدون اختيار")}</span></span><span class="ck">${SP_CK}</span></button>`;
    return `<button type="button" class="spo-i ${x.other?"other":""} ${on?"on":""} ${cls}" data-i="${x.i}"${x.dis?" disabled":""}>${worker&&!x.other?spAv(x.v||x.t):""}<span class="tx"><span>${hlText(x.t,q)}</span>${sub?`<small>${esc(sub)}</small>`:""}</span><span class="ck">${SP_CK}</span></button>`};
  const render=()=>{
    const raw=Q?Q.value.trim():"",q=norm(raw),all=spOpts(sel);
    const none=all.filter(x=>!x.v&&!x.other),other=all.filter(x=>x.other),real=all.filter(x=>x.v&&!x.other);
    const hit_=real.filter(x=>!q||norm(x.t).includes(q)||(worker&&norm(spSub(x.v)).includes(q)));
    let h="";
    if(!q)h+=none.map(x=>row(x,"")).join("");
    const gs=[...new Set(hit_.map(x=>x.g))];
    gs.forEach(g=>{h+=(g?`<div class="gh">${esc(g)}</div>`:(gs.length>1?'<div class="gh">أخرى</div>':""))+hit_.filter(x=>x.g===g).map(x=>row(x,raw)).join("")});
    if(!hit_.length&&real.length)h+=`<div class="em">مفيش نتائج لـ «${esc(raw)}»</div>`;
    if(!real.length&&!other.length)h+=`<div class="em">القائمة فاضية</div>`;
    if(!q)h+=other.map(x=>row(x,"")).join("");
    L.innerHTML=h;
    F.textContent=real.length>6?(q?nf(hit_.length)+" من "+nf(real.length):nf(real.length)+(worker?" عامل":" اختيار")):"";
    const cur=L.querySelector(".spo-i.on");if(cur&&!q)cur.scrollIntoView({block:"center"});
  };
  sel._spLive=render;render();
  if(Q){Q.oninput=render;if(!matchMedia("(pointer:coarse)").matches)Q.focus()}
  const t0=Date.now();
  o.addEventListener("click",e=>{
    if(Date.now()-t0<450){e.stopPropagation();return} // نفس الضغطة اللي فتحت القائمة ما تقفلهاش
    if(e.target===o)return close();
    const b=e.target.closest(".spo-i");if(!b||b.disabled)return;
    const i=+b.dataset.i;sel.selectedIndex=i;
    sel.dispatchEvent(new Event("input",{bubbles:true}));sel.dispatchEvent(new Event("change",{bubbles:true}));
    if(sel._spr)sel._spr();close();try{Snd&&Snd.play("tap")}catch(x){}
  });
}
function spEnhance(sel){
  if(!sel||sel.tagName!=="SELECT"||sel._spd||sel.multiple||sel.size>1)return; // (data-sp في الـ HTML معناه «حوّلها»، مش «اتحوّلت»)
  sel._spd=1;sel.dataset.sp="1";
  const w=document.createElement("span");w.className="spw";sel.parentNode.insertBefore(w,sel);w.appendChild(sel);
  const b=document.createElement("button");b.type="button";b.className="spb";w.appendChild(b);
  const upd=()=>{
    const op=sel.options[sel.selectedIndex],has=!!(op&&(op.value||op.id==="m-w-other")),txt=op?(has?op.textContent.trim():spClean(op.textContent)):"";
    b.innerHTML=(sel.id==="m-w"&&has&&op.id!=="m-w-other"?spAv(op.value):"")+`<span class="t ${has?"":"ph"}">${esc(txt||"اختر…")}</span><span class="ch">${SP_CH}</span>`;
    b.disabled=sel.disabled;
  };
  sel._spr=upd;sel._spOpen=()=>spOpen(sel);
  // تغيير القيمة من الكود (sel.value=... أو selectedIndex) يحدّث الزر فورًا
  try{const dv=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value"),di=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"selectedIndex");
    Object.defineProperty(sel,"value",{configurable:true,get(){return dv.get.call(this)},set(v){dv.set.call(this,v);upd()}});
    Object.defineProperty(sel,"selectedIndex",{configurable:true,get(){return di.get.call(this)},set(v){di.set.call(this,v);upd()}})}catch(e){logErr(e)}
  // إخفاء/إظهار القائمة الأصلية من الكود ينعكس على الزر
  const vis=()=>{w.hidden=sel.hidden||sel.style.display==="none"};vis();
  new MutationObserver(vis).observe(sel,{attributes:true,attributeFilter:["hidden","style"]});
  b.addEventListener("click",()=>spOpen(sel));
  sel.addEventListener("change",upd);
  new MutationObserver(()=>{upd();if(sel._spLive)sel._spLive()}).observe(sel,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled"]});
  upd();
}
// فتح قائمة العمال تلقائيًا (الزخرفة): اسم العامل هو أول حاجة بتتسأل عنها
function spOpenWorker(){
  let n=0;const go=()=>{const s=document.querySelector("#ov #m-w");if(!s||!s._spOpen||s.value)return;
    if(s.options.length>1){s._spOpen();return}
    if(++n<14)setTimeout(go,150)};
  setTimeout(go,140);
}
(()=>{
  const scan=r=>{if(r.matches&&r.matches(SP_SEL))spEnhance(r);if(r.querySelectorAll)r.querySelectorAll(SP_SEL).forEach(spEnhance)};
  const init=()=>{scan(document);new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n)}))).observe(document.body,{childList:true,subtree:true})};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
addEventListener("scroll",e=>{if(CBX.p&&!CBX.p.hidden&&!CBX.p.contains(e.target))cbPlace()},true);
addEventListener("resize",cbPlace);
if(window.visualViewport)visualViewport.addEventListener("resize",cbPlace);
document.addEventListener("pointerdown",e=>{if(CBX.p&&!CBX.p.hidden&&!e.target.closest(".cbl,.cbw"))cbHide()},true);
// أي خانة جديدة تتضاف للصفحة (صف لون جديد مثلًا) بتبقى منسدلة تلقائيًا
const _cbInit=()=>{
  enhanceAll(document); // الخانات الموجودة في الصفحة من أول ما تفتح (زي البحث الشامل)
  new MutationObserver(ms=>{
    for(const m of ms)for(const n of m.addedNodes){
      if(n.nodeType!==1)continue;
      if(n.matches&&n.matches(COMBO_SEL))enhanceCombo(n);
      else if(n.querySelector)enhanceAll(n);
    }
  }).observe(document.body,{childList:true,subtree:true});
};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",_cbInit);else _cbInit();

/* ===== واتساب / اتصال ===== */
const WA_CC="20"; // كود الدولة الافتراضي (مصر) للأرقام اللي بتبدأ بـ 0
const waNum=n=>{
  let d=String(n||"").replace(/[^\d+]/g,"");if(!d)return"";
  if(d.startsWith("+"))d=d.slice(1);else if(d.startsWith("00"))d=d.slice(2);else if(d.startsWith("0"))d=WA_CC+d.slice(1);
  return/^\d{8,15}$/.test(d)?d:"";
};
const waLink=(n,msg)=>{const d=waNum(n);return d?"https://wa.me/"+d+(msg?"?text="+encodeURIComponent(msg):""):""};
const telLink=n=>{const d=String(n||"").replace(/[^\d+]/g,"");return d.length>=7?"tel:"+d:""};
const phoneOk=n=>{const d=String(n||"").replace(/[^\d+]/g,"");return d.length>=7&&d.length<=16};
const WA_ICO='<svg viewBox="0 0 24 24" aria-hidden="true" class="wai"><path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.5z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .7c-.9-.4-1.7-1.2-2.1-2.1l.7-1-1-2z"/></svg>';
const TEL_ICO='<svg viewBox="0 0 24 24" aria-hidden="true" class="wai"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
// أزرار اتصال/واتساب لمستخدم (لو عنده أرقام)
function contactBtns(u){
  const w=waLink(u.whatsapp||"",""),t=telLink(u.phone||"");
  return(t?`<a class="cbtn tel" href="${t}" aria-label="اتصال">${TEL_ICO}<span>اتصال</span></a>`:"")+(w?`<a class="cbtn wa" href="${w}" target="_blank" rel="noopener" aria-label="واتساب">${WA_ICO}<span>واتساب</span></a>`:"");
}

/* ===== إنتاج بدون طلبية ===== */
let FREE_T=0;
async function freeTodayQty(sec){
  try{
    const r=await db.from("free_production").select("qty").eq("section",sec).eq("prod_date",today());
    return r.error?0:(r.data||[]).reduce((a,x)=>a+(+x.qty||0),0);
  }catch(e){return 0}
}
const NEED_V2=m=>/free_production|relation|does not exist|schema cache|could not find/i.test(m||"");
/* ربط تلقائي لـ«إنتاج بدون طلبية» بالطلبيات المفتوحة (زخرفة + جليز + رش):
   لو الصنف + (الكود/اللون) موجودين في طلبية مفتوحة، الكمية بتتسجّل عليها وبتتخصم من المتبقي.
   الترتيب: الناقصة قبل المكتملة، والأقدم الأول. الكمية الأكبر من المتبقي بتتوزّع على الطلبيات اللي بعدها لنفس الصنف. */
const _dn=v=>String(v||"").replace(/^\s*كود\s*/,"").trim().toLowerCase();
const _nk=v=>norm(_dn(v));
const AUTO_SEC={
  deco:{ord:"deco_orders",lv:"deco_lines_status",tbl:"deco_production",idem:true},
  glaze:{ord:"glaze_orders",lv:"glaze_lines_status",tbl:"glaze_production",idem:false},
  spray:{sv:"spray_status",ord:"spray_orders",tbl:"spray_production",idem:false}
};
// idem: الجدول فيه client_id (يتحفظ أوفلاين ويتبعت لوحده). الجليز والرش مفيهمش، فبيتسجلوا أونلاين بس.
async function ordLoadOpen(sec){
  try{
    if(!navigator.onLine)return null;
    const c=AUTO_SEC[sec];if(!c)return null;
    if(sec==="spray"){
      const[o,so]=await Promise.all([db.from("spray_status").select("*").eq("status","open"),(async()=>{let r=await db.from("spray_orders").select("id,spray_color");if(r.error)r={data:[]};return r})()]);
      if(o.error)return null;
      const sm=new Map((so.data||[]).map(x=>[x.id,x.spray_color||""]));
      return (o.data||[]).map(x=>({id:x.id,oid:x.id,code:_nk(x.color),item:_nk(x.item),itemTxt:x.item,date:x.order_date||"",req:+x.qty_required||0,done:+x.produced||0,sc:_nk(sm.get(x.id))}));
    }
    const lc=sec==="deco"?"code":"color";
    const[o,l]=await Promise.all([db.from(c.ord).select("id,item,order_date,status").eq("status","open"),db.from(c.lv).select("id,order_id,"+lc+",total_required,produced")]);
    if(o.error||l.error)return null;
    const om=new Map(o.data.map(x=>[x.id,x]));
    return l.data.filter(x=>om.has(x.order_id)).map(x=>({id:x.id,oid:x.order_id,code:_nk(x[lc]),item:_nk(om.get(x.order_id).item),itemTxt:om.get(x.order_id).item,date:om.get(x.order_id).order_date||"",req:+x.total_required||0,done:+x.produced||0,sc:""}));
  }catch(e){return null}
}
// بترجّع قايمة توزيع [{m,q}] — أو null لو مفيش طلبية مطابقة. بتعدّل m.done عشان الأصناف اللي بعدها في نفس الجلسة تشوف المتبقي الصح.
function ordPlan(lines,item,code,qty,sc){
  if(!lines||!_nk(code))return null;
  const k=_nk(item),c=_nk(code),s=_nk(sc);
  const m=lines.filter(x=>x.code===c&&x.item===k&&(!x.sc||!s||x.sc===s));
  if(!m.length)return null;
  m.sort((a,b)=>((a.done>=a.req)-(b.done>=b.req))||String(a.date).localeCompare(String(b.date)));
  const out=[];let left=qty;
  for(const x of m){const r=Math.max(x.req-x.done,0);if(r<=0||left<=0)continue;const t=Math.min(left,r);out.push({m:x,q:t});x.done+=t;left-=t}
  let over=0;
  if(left>0){ // الزيادة عن المتبقي كله بتتسجّل على آخر طلبية اتوزّع عليها (أو الأقدم لو كلهم مكتملين) وبتتنبّه
    const last=out.length?out[out.length-1]:(out.push({m:m[0],q:0}),out[0]);
    last.q+=left;last.m.done+=left;over=left;
  }
  out.over=over;
  return out;
}
function freeProduction(sec,done){
  if(roBlock())return;
  if(!SEC_AR[sec]||sec==="casting"||sec==="brush"||sec==="finish")return;
  const deco=sec==="deco",spr=sec==="spray",rep=sec==="repair",lab=deco?"كود الرسمة":"اللون",kind=deco?"code":"color",auto=!!AUTO_SEC[sec];
  const rowHtml=()=>`<div class="itemblk mrow"><div class="ih"><b class="mn"></b><span>${rep?'<button type="button" class="btn ghost sm rmc" style="margin-inline-end:6px">＋ لون آخر لنفس الصنف</button>':""}<button type="button" class="rmi" aria-label="حذف الصنف">${ib("trash","حذف")}</button></span></div>
    <label>الصنف</label><input class="it" placeholder="اسم الصنف" autocomplete="off">
    <div class="two"><div><label>${lab}${spr?" (لون الصنف — اختياري)":" (اختياري)"}</label><input class="sb" data-kind="${kind}" placeholder="${lab}" autocomplete="off"></div>
    <div><label>الكمية</label><input type="number" class="mq2" min="1" inputmode="numeric"></div></div>${spr?'<label>لون الرش</label><input class="msc" data-kind="color" placeholder="لون الرش" autocomplete="off" maxlength="60">':""}</div>`;
  openModal(rep?"تسجيل تصليح":"إنتاج بدون طلبية · "+SEC_AR[sec],
    `${XT(deco||rep)}<div class="hint" style="margin:0 0 6px">${rep?"سجّل أكتر من صنف لنفس العامل مرة واحدة.":(auto?"سجّل أكتر من صنف مرة واحدة. لو الصنف + "+(deco?"الكود":"اللون")+" موجودين في طلبية مفتوحة بيتسجّل عليها وبيتخصم من المتبقي تلقائيًا، وغير كده بيتسجّل بدون طلبية.":"سجّل أكتر من صنف مرة واحدة. بيتسجّل في إنتاج القسم وتقاريره من غير ما يتربط بطلبية.")}</div>
    <button type="button" class="btn ghost sm" id="mclr" hidden style="margin:0 0 6px">مسح المسودة</button>
    <div id="mrows"></div>
    <button type="button" class="btn ghost sm" id="madd" style="margin:6px 0 10px">＋ إضافة صنف آخر</button>
    <label>التاريخ</label><input type="date" id="m-d" value="${today()}">${rep?"":XF(deco)}`,async()=>{
    const box=document.getElementById("mrows"),els=[...box.querySelectorAll(".mrow")];
    const todo=[];
    for(let i=0;i<els.length;i++){
      const el=els[i],item=el.querySelector(".it").value.trim(),sub=el.querySelector(".sb").value.trim(),qv=el.querySelector(".mq2").value.trim(),sc=spr?el.querySelector(".msc").value.trim():"";
      if(!item&&!sub&&!qv&&!sc)continue;
      if(!item){toast("اكتب اسم الصنف رقم "+(i+1));return false}
      const q=parseInt(qv);
      if(!q||q<1){toast("اكتب كمية صحيحة للصنف: "+item);return false}
      if(spr&&!sc){toast("اكتب لون الرش للصنف: "+item);return false}
      todo.push({el,item,sub,q,sc});
    }
    if(!todo.length){toast("اكتب صنف واحد على الأقل");return false}
    const d=document.getElementById("m-d").value||today(),xf=xfRead();
    const dl=auto?await ordLoadOpen(sec):null;
    todo.forEach(t=>{const pl=auto?ordPlan(dl,t.item,t.sub,t.q,t.sc):null;if(pl&&pl.length){t.plan=pl;t.over=pl.over||0}});
    if(!await reviewSave({title:rep?"راجع التصليح قبل الحفظ":"راجع الإنتاج قبل الحفظ",meta:[["القسم",SEC_AR[sec]],["التاريخ",fmtD(d)],...rvFields(xf)],
      items:todo.map(t=>({title:t.item,rows:[...(t.sub?[[lab,t.sub]]:[]),["الكمية",nf(t.q)],...(t.plan?t.plan.map(p=>["هيتخصم من طلبية"+(p.m.date?" "+fmtD(p.m.date):""),nf(p.q)+" (المتبقي قبل: "+nf(Math.max(p.m.req-(p.m.done-p.q),0))+")"]):(auto&&t.sub?[["ملحوظة","مفيش طلبية مفتوحة بنفس الصنف و"+(deco?"الكود":"اللون")+(spr?" ولون الرش":"")+"، هيتسجل بدون طلبية"]]:[]))],warn:t.over?"الكمية أكبر من المتبقي في الطلبية بـ "+nf(t.over)+" — هتتسجل زي ما هي":""})),
      total:todo.reduce((a,t)=>a+t.q,0)}))return false;
    let ok=0,off=0,linked=0,over=0;const bad=[];
    for(const t of todo){
      const id=uuid();
      if(rep){ // التصليح: جدول repair_log (تاريخ/صنف/كمية/عامل)
        let rs;try{rs=await db.from("repair_log").insert({repair_date:d,item:t.item,qty:t.q,worker:xf.worker||null,...(t.sub?{color:t.sub}:{})})}catch(e){rs={error:{message:String(e)}}}
        if(rs.error){bad.push(/worker/.test(rs.error.message||"")?"شغّل ملف setup_repair_worker.sql في Supabase الأول":/color/.test(rs.error.message||"")?"شغّل ملف setup_repair_color.sql في Supabase الأول (عشان اللون)":t.item+": "+rs.error.message);continue}
        ok++;t.el.remove();continue;
      }
      if(t.plan){ // مربوط تلقائيًا بطلبية (زخرفة / جليز / رش): كل قطعة توزيع = سجل إنتاج على طلبية
        const c=AUTO_SEC[sec];let saved=0,failMsg="";
        for(const p of t.plan){
          const pid=uuid();
          const lrow=sec==="spray"?{order_id:p.m.id,qty:p.q,prod_date:d,...xf,...(t.sc?{spray_color:t.sc}:{})}:{line_id:p.m.id,qty:p.q,prod_date:d,...xf};
          if(c.idem)lrow.client_id=pid;
          const sync=c.lv?{lv:c.lv,o:c.ord,oid:p.m.oid}:{sv:c.sv,o:c.ord,oid:p.m.oid};
          let lr;try{lr=await insertRow(c.tbl,lrow)}catch(e){lr={error:{message:String(e)}}}
          if(lr.error&&isNet(lr.error)&&c.idem){Q_.add({id:pid,table:c.tbl,row:lrow,sec,rid:p.m.id,qty:p.q,txt:t.item+(t.sub?" · "+t.sub:"")+" (طلبية)",sync});updateBadge();off++;saved+=p.q;continue}
          if(lr.error){failMsg=isNet(lr.error)?"النت ضعيف وممكن التسجيل يكون وصل: راجع سجل الطلبية قبل ما تعيد":lr.error.message;break}
          try{await syncAfter({sync})}catch(e){logErr(e)}
          saved+=p.q;
        }
        if(failMsg){ // نسيب اللي اتسجّل ونرجّع على الشاشة الباقي بس، عشان إعادة المحاولة متكرّرش اللي اتحفظ
          bad.push(t.item+": "+failMsg+(saved?" (اتسجّل "+nf(saved)+" والباقي "+nf(t.q-saved)+" لسه)":""));
          if(saved){const qi=t.el.querySelector(".mq2");if(qi)qi.value=t.q-saved}
          continue;
        }
        linked++;if(t.over)over++;ok++;t.el.remove();continue;
      }
      const row={section:sec,item:t.item,sub:t.sub||null,qty:t.q,prod_date:d,client_id:id,...xf,...(t.sc?{spray_color:t.sc}:{})};
      let res;try{res=await insertRow("free_production",row)}catch(e){res={error:{message:String(e)}}}
      if(res.error&&isNet(res.error)){
        Q_.add({id,table:"free_production",row,sec,rid:"free",qty:t.q,txt:t.item+(t.sub?" · "+t.sub:"")+" (بدون طلبية)"});updateBadge();
        off++;ok++;t.el.remove();continue;
      }
      if(res.error){bad.push(NEED_V2(res.error.message)?"لازم تشغّل ملف setup_v2.sql في Supabase الأول":t.item+": "+res.error.message);continue}
      ok++;t.el.remove();
    }
    if(ok&&done)await done();
    // اللي اتسجل اتشال من الشاشة؛ اللي فشل بس فاضل عشان تعيد المحاولة من غير تكرار
    if(bad.length){if(window._saveFreeDraft)window._saveFreeDraft();toast((ok?"اتسجل "+ok+" وفشل "+bad.length+" — ":"")+bad[0],"bad");renum();return false}
    if(window._clearFreeDraft)window._clearFreeDraft();
    toast(off?"مفيش نت: اتحفظ "+ok+" صنف على الجهاز وهيتسجلوا لما النت يرجع":"تم تسجيل "+ok+" صنف"+(linked?" — "+linked+" منهم اتربط بطلبية تلقائيًا":"")+(over?" — تنبيه: "+over+" أعلى من المتبقي":""),off||over?"warn":undefined);
  },"تسجيل الكل");
  const box=document.getElementById("mrows");
  const renum=()=>{const r=[...box.querySelectorAll(".mrow")];r.forEach((e,i)=>{e.querySelector(".mn").textContent="صنف "+(i+1);e.querySelector(".rmi").hidden=r.length<2})};
  const add=(focus,preset)=>{
    box.insertAdjacentHTML("beforeend",rowHtml());
    const el=box.lastElementChild;enhanceAll(el);renum();
    if(preset)el.querySelector(".it").value=preset;
    el.querySelector(".rmi").onclick=()=>{el.remove();renum()};
    const rc=el.querySelector(".rmc");
    if(rc)rc.onclick=()=>{ // لون آخر لنفس الصنف: صف جديد بنفس الاسم والتركيز على اللون
      add(false,el.querySelector(".it").value.trim());
      const n=box.lastElementChild;n.scrollIntoView({block:"nearest",behavior:"smooth"});n.querySelector(".sb").focus();saveDraft();
    };
    // Enter: ينقل للحقل اللي بعده، ومن الكمية في آخر صنف يفتح صنف جديد (من غير ما يحفظ بالغلط)
    el.addEventListener("keydown",e=>{
      if(e.key!=="Enter"||e.target.tagName!=="INPUT"||e.defaultPrevented)return;
      e.preventDefault();e.stopPropagation();
      const f=[...el.querySelectorAll("input:not([type=hidden])")],i=f.indexOf(e.target);
      if(i>=0&&i<f.length-1)f[i+1].focus();
      else if(el===box.lastElementChild)add(true);
      else{const n=el.nextElementSibling;if(n)n.querySelector(".it").focus()}
    });
    if(focus){el.querySelector(".it").focus();el.scrollIntoView({block:"nearest",behavior:"smooth"})}
  };
  // مسودة: بتتحفظ أول بأول وبترجع لو الصفحة اتقفلت أو النت قطع (24 ساعة)
  const DK="draft_free_"+sec,modal=document.getElementById("mrows").closest(".modal");
  const snap=()=>[...box.querySelectorAll(".mrow")].map(el=>({i:el.querySelector(".it").value,s:el.querySelector(".sb").value,q:el.querySelector(".mq2").value,c:spr?el.querySelector(".msc").value:""}));
  const XID={d:"m-d",w:"m-w",n:"m-n",g:"m-ds"},snapX=()=>{const o={};for(const k in XID){const e=document.getElementById(XID[k]);if(e)o[k]=e.value}return o};
  const saveDraft=()=>{try{const rows=snap().filter(r=>r.i||r.s||r.q||r.c);if(rows.length)localStorage.setItem(DK,JSON.stringify({at:Date.now(),rows,x:snapX()}));else localStorage.removeItem(DK)}catch(e){logErr(e)}};
  let draft=null;try{draft=JSON.parse(localStorage.getItem(DK))}catch(e){logErr(e)}
  if(draft&&Date.now()-draft.at<864e5&&draft.rows&&draft.rows.length){
    draft.rows.forEach((r,n)=>{if(n>0||!box.querySelector(".mrow"))add(false);const el=box.lastElementChild;el.querySelector(".it").value=r.i;el.querySelector(".sb").value=r.s;el.querySelector(".mq2").value=r.q;if(spr&&r.c)el.querySelector(".msc").value=r.c});
    if(draft.x)for(const k in XID){const e=document.getElementById(XID[k]);if(e&&draft.x[k])e.value=draft.x[k]}
    toast("رجّعنا آخر مسودة اتكتبت");const cb=document.getElementById("mclr");if(cb){cb.hidden=false;cb.onclick=()=>{try{localStorage.removeItem(DK)}catch(e){logErr(e)}box.innerHTML="";add(true);cb.hidden=true;toast("اتمسحت المسودة")}}
  }else add(!(deco||rep));
  if(deco||rep)spOpenWorker();
  modal.addEventListener("input",saveDraft);modal.addEventListener("click",e=>{if(e.target.closest(".rmi"))setTimeout(saveDraft,0)});
  window._clearFreeDraft=()=>{try{localStorage.removeItem(DK)}catch(e){logErr(e)}};window._saveFreeDraft=saveDraft;
  document.getElementById("madd").onclick=()=>add(true);
}
/* ===== مراجعة التسجيل قبل الحفظ (تأكيد) ===== */
const remAfter=(rem,q)=>q>rem?"0 (زيادة "+nf(q-rem)+")":nf(rem-q);
const overWarn=(rem,q)=>q>rem?"الكمية أكبر من المتبقي ("+nf(rem)+") بـ "+nf(q-rem)+" — هتتسجل زي ما هي":"";
const overToast=(n,x)=>toast("تم التسجيل — تنبيه: "+(n>1?n+" بنود":"الكمية")+" أعلى من المتبقي"+(x?" بـ "+nf(x):""),"warn");
const RVX={worker:"العامل",design:"الرسمة",note:"ملاحظة",spray_color:"لون الرش"};
const rvFields=o=>Object.keys(RVX).filter(k=>o&&o[k]).map(k=>[RVX[k],o[k]]);
function reviewSave({title="راجع التسجيل قبل الحفظ",meta=[],items=[],total=null,totalLabel="إجمالي الكمية"}){
  return new Promise(res=>{
    const d=document.createElement("div");d.className="ov";d.style.zIndex=70;
    const row=r=>`<div class="rvr"><span>${esc(String(r[0]))}</span><b>${esc(String(r[1]))}</b></div>`;
    d.innerHTML=`<div class="modal rv" role="dialog" aria-modal="true"><h3 class="ibt">${ui("eye")}<span>${esc(title)}</span></h3>
      <div class="hint" style="margin:0 0 8px">اتأكد إن البيانات صح، وبعدها اضغط تأكيد عشان يتحفظ.</div>
      ${meta.length?`<div class="rvm">${meta.map(row).join("")}</div>`:""}
      ${items.map((it,i)=>`<div class="rvi">${it.title?`<div class="rvt">${items.length>1?(i+1)+". ":""}${esc(it.title)}</div>`:""}${it.rows.map(row).join("")}${it.warn?`<div class="rvw ibt">${ui("alert")}<span>${esc(it.warn)}</span></div>`:""}</div>`).join("")}
      ${total!==null?`<div class="rvtot"><span>${esc(totalLabel)}</span><b>${nf(total)}</b></div>`:""}
      <div class="row"><button class="btn" id="rv-ok" type="button">${ib("check","تأكيد وحفظ")}</button><button class="btn ghost" id="rv-no" type="button">${ib("edit","رجوع وتعديل")}</button></div></div>`;
    document.body.appendChild(d);
    const end=v=>{d.remove();document.removeEventListener("keydown",kd,true);res(v)};
    const kd=e=>{if(e.key==="Escape"){e.stopPropagation();end(false)}};
    document.addEventListener("keydown",kd,true);
    d.onclick=e=>{if(e.target===d||e.target.closest("#rv-no"))end(false);else if(e.target.closest("#rv-ok"))end(true)};
    try{d.querySelector("#rv-ok").focus({preventScroll:true})}catch(e){logErr(e)}
  });
}
/* ===== الهالك: السليم بيتاخد من إنتاج الجليز (الصنف + اليوم) والهالك بيتكتب يدويًا ===== */
async function glazeProducedByItem(day){
  const m=new Map(),add=(k,v)=>{k=String(k||"").trim();if(k)m.set(k,(m.get(k)||0)+(+v||0))};
  try{
    const[p,f]=await Promise.all([db.from("glaze_production").select("line_id,qty").eq("prod_date",day),db.from("free_production").select("item,qty").eq("section","glaze").eq("prod_date",day)]);
    const pr=p.data||[],lids=[...new Set(pr.map(e=>e.line_id))];
    if(lids.length){
      const l=await db.from("glaze_order_lines").select("id,order_id").in("id",lids),oids=[...new Set((l.data||[]).map(x=>x.order_id))];
      const o=oids.length?await db.from("glaze_orders").select("id,item").in("id",oids):{data:[]};
      const lm=new Map((l.data||[]).map(x=>[x.id,x.order_id])),om=new Map((o.data||[]).map(x=>[x.id,x.item]));
      pr.forEach(e=>add(om.get(lm.get(e.line_id)),e.qty));
    }
    (f.data||[]).forEach(e=>add(e.item,e.qty));
  }catch(e){logErr(e)}
  return m;
}
function wireWasteGood(upd,keepFirst){
  const it=document.getElementById("m-item"),d=document.getElementById("m-d"),g=document.getElementById("m-g");
  if(!it||!d||!g)return;
  const hint=document.createElement("div");hint.className="hint";hint.id="m-gh";g.parentElement.appendChild(hint);
  let cache={d:null,m:new Map()},seq=0,first=!!keepFirst,lastKey=null;
  const run=async()=>{
    const day=d.value||today(),my=++seq;
    if(cache.d!==day){const m=await glazeProducedByItem(day);if(my!==seq)return;cache={d:day,m}}
    const dl=document.getElementById("m-items");
    if(dl){const have=new Set([...dl.options].map(o=>o.value));cache.m.forEach((v,k)=>{if(!have.has(k)){const o=document.createElement("option");o.value=k;dl.prepend(o)}})}
    const item=it.value.trim(),v=item?cache.m.get(item):0,key=day+"\0"+item;
    if(first){first=false;lastKey=key;if(v>0){g.value=v;g.readOnly=true;g.dataset.auto="1";hint.textContent="السليم من إنتاج الجليز في اليوم ده: "+nf(v)}return}
    if(v>0){g.value=v;g.readOnly=true;g.dataset.auto="1";hint.textContent="السليم من إنتاج الجليز في اليوم ده: "+nf(v)}
    else{if(key!==lastKey||g.dataset.auto==="1")g.value="";g.readOnly=false;g.dataset.auto="0";hint.textContent=item?"مفيش إنتاج جليز مسجل للصنف ده في اليوم ده — اكتب السليم يدويًا":""}
    lastKey=key;upd();
  };
  it.addEventListener("input",run);it.addEventListener("change",run);d.addEventListener("change",run);
  run();
}
/* ===== تسجيل هالك سريع (جليز) — من غير طلبية ===== */
function quickWaste(done){
  if(roBlock())return;
  openModal("تسجيل هالك · جليز",
    `<label>الصنف</label><input id="m-item" list="m-items" placeholder="اسم الصنف" autocomplete="off"><datalist id="m-items"></datalist>
    <div class="two"><div><label>الكمية السليمة</label><input type="number" id="m-g" min="0" inputmode="numeric"></div><div><label>الكمية الهالكة</label><input type="number" id="m-q" min="0" inputmode="numeric"></div></div>
    <div class="nums" id="m-pct"></div>
    <label>التاريخ</label><input type="date" id="m-d" value="${today()}">
    <label>السبب (اختياري)</label><input id="m-r" autocomplete="off">`,async()=>{
    const item=document.getElementById("m-item").value.trim(),g=parseInt(document.getElementById("m-g").value)||0,q=parseInt(document.getElementById("m-q").value)||0;
    if(!item){toast("اكتب الصنف");return false}
    if(g+q<=0){toast("اكتب الكمية السليمة والهالكة");return false}
    const wd=document.getElementById("m-d").value||today(),wr=document.getElementById("m-r").value.trim();
    if(!await reviewSave({title:"راجع الهالك قبل الحفظ",meta:[["التاريخ",fmtD(wd)]],items:[{title:item,rows:[["الكمية السليمة",nf(g)],["الكمية الهالكة",nf(q)],["نسبة الهالك",(q/(g+q)*100).toFixed(1)+"%"],...(wr?[["السبب",wr]]:[])]}]}))return false;
    const{error}=await db.from("glaze_waste").insert({item,waste_date:wd,good_qty:g,qty:q,reason:wr||null});
    if(error){toast(isNet(error)?"مفيش نت: الهالك محتاج اتصال عشان يتسجل":"خطأ: "+error.message,"bad");return false}
    toast("تم تسجيل الهالك");if(done)await done();
  });
  const upd=()=>{const g=parseInt(document.getElementById("m-g").value)||0,q=parseInt(document.getElementById("m-q").value)||0;document.getElementById("m-pct").innerHTML=g+q>0?`الإجمالي <b>${g+q}</b> · نسبة الهالك <b>${(q/(g+q)*100).toFixed(1)}%</b>`:""};
  document.getElementById("m-g").oninput=upd;document.getElementById("m-q").oninput=upd;
  wireWasteGood(upd,false);
}


/* ===== تحديث تلقائي: يقارن رقم الإصدار على GitHub بالإصدار الشغال ===== */
(function(){
  if(typeof APP_VERSION==="undefined"||!/^https?:$/.test(location.protocol))return;
  let busy=false;
  const typing=()=>{const a=document.activeElement;return a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)};
  async function check(){
    if(busy||!navigator.onLine||typing())return;
    busy=true;
    try{
      const r=await fetch("config.js?_chk="+Date.now(),{cache:"no-store"});
      const m=(await r.text()).match(/APP_VERSION\s*=\s*"([^"]+)"/);
      if(!m||m[1]===APP_VERSION)return;
      let tried="";try{tried=sessionStorage.getItem("upd_try")||""}catch(e){logErr(e)}
      if(tried===m[1])return; // منع التكرار لو التحديث ماخلصش
      try{sessionStorage.setItem("upd_try",m[1])}catch(e){logErr(e)}
      if(typeof toast==="function")toast("جاري تحديث البرنامج للنسخة "+m[1]+"…");
      try{
        for(const k of await caches.keys())if(k!=="mas-lib")await caches.delete(k);
        try{const g=await navigator.serviceWorker.getRegistration();if(g)await g.update()}catch(e){logErr(e)}
      }catch(e){logErr(e)}
      setTimeout(()=>location.reload(),1200);
    }catch(e){logErr(e)}finally{busy=false}
  }
  addEventListener("load",()=>setTimeout(check,1500));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")check()});
  setInterval(check,5*60*1000);
})();


/* ===== الإشعارات (Web Push) ===== */
const PUSH_OK=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window&&typeof VAPID_PUBLIC!=="undefined"&&!!VAPID_PUBLIC;
const _b64=s=>{const p="=".repeat((4-s.length%4)%4),r=atob((s+p).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))};
async function pushSub(reg){
  let sub=await reg.pushManager.getSubscription();
  if(sub)return sub;
  try{return await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:_b64(VAPID_PUBLIC)})}
  catch(e){const o=await reg.pushManager.getSubscription();if(o){await o.unsubscribe();return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:_b64(VAPID_PUBLIC)})}throw e}
}
async function pushSave(sub){
  const o=sub.toJSON();
  const{error}=await db.rpc("save_push_sub",{p_endpoint:o.endpoint,p_p256dh:o.keys.p256dh,p_auth:o.keys.auth,p_ua:navigator.userAgent});
  return !error;
}
async function pushEnable(){
  if(!PUSH_OK())throw new Error("unsupported");
  if(await Notification.requestPermission()!=="granted")throw new Error("denied");
  const reg=await navigator.serviceWorker.ready;
  const sub=await pushSub(reg);
  if(!await pushSave(sub))throw new Error("save");
  try{const{data:{session}}=await db.auth.getSession();localStorage.setItem("push_uid",session.user.id);localStorage.setItem("push_sync",String(Date.now()))}catch(e){logErr(e)}
  return true;
}
async function pushDisable(){
  try{
    const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
    if(sub){await db.rpc("delete_push_sub",{p_endpoint:sub.endpoint});await sub.unsubscribe()}
    localStorage.removeItem("push_uid");
  }catch(e){logErr(e)}
}
async function pushState(){
  if(!PUSH_OK())return "unsupported";
  if(Notification.permission==="denied")return "denied";
  try{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();return sub&&Notification.permission==="granted"?"on":"off"}catch(e){return "off"}
}
// تسجيل الخروج: نشيل اشتراك الجهاز من السيرفر عشان المستخدم اللي خرج ما يجيلهوش إشعارات
(function(){
  try{
    const so=db.auth.signOut.bind(db.auth);
    db.auth.signOut=async(...a)=>{
      try{
        if(PUSH_OK()&&Notification.permission==="granted"){
          const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
          if(sub)await db.rpc("delete_push_sub",{p_endpoint:sub.endpoint});
        }
        localStorage.removeItem("push_uid");
      }catch(e){logErr(e)}
      try{await masCacheClear()}catch(e){logErr(e)}
      return so(...a);
    };
  }catch(e){logErr(e)}
})();
// تجديد التسجيل بهدوء (مرة كل يوم، أو فورًا لو اتغير المستخدم على نفس الجهاز)
addEventListener("load",()=>setTimeout(async()=>{
  try{
    if(!PUSH_OK()||Notification.permission!=="granted")return;
    const{data:{session}}=await db.auth.getSession();if(!session)return;
    const same=localStorage.getItem("push_uid")===session.user.id,last=+localStorage.getItem("push_sync")||0;
    const reg=await navigator.serviceWorker.ready;
    const had=await reg.pushManager.getSubscription();
    if(had&&same&&Date.now()-last<864e5)return;
    const sub=await pushSub(reg);
    if(await pushSave(sub)){localStorage.setItem("push_uid",session.user.id);localStorage.setItem("push_sync",String(Date.now()))}
  }catch(e){logErr(e)}
},4000));

/* ---------- الطلبية كيان واحد: مجموعة أصناف (order_groups) ---------- */
// بترجّع id الطلبية لو (فيه أكتر من صنف أو اسم) ولو الجدول لسه ما اتعملش ترجّع null والإضافة تكمّل زي الأول
async function makeGroup(title,n){
  title=(title||"").trim();
  if(n<2&&!title)return null;
  try{const{data,error}=await db.from("order_groups").insert({title:title||null}).select("id").single();return error?null:data.id}catch(e){return null}
}
async function dropGroup(gid){if(gid)try{await db.from("order_groups").delete().eq("id",gid)}catch(e){logErr(e)}}
const withGid=(row,gid)=>gid?{...row,group_id:gid}:row;
/* عرض الطلبية الواحدة بأصنافها: كارت أب (الاسم + الإجمالي) وتحته كارت لكل صنف */
let GT=new Map();
async function loadGroupTitles(){
  try{const{data,error}=await db.from("order_groups").select("id,title");if(error||!data)return GT;GT=new Map(data.map(x=>[x.id,(x.title||"").trim()]))}catch(e){logErr(e)}
  return GT;
}
const ordCount=l=>new Set(l.map(o=>o.group_id?"g"+o.group_id:"o"+o.id)).size;
// صندوق الكميات الموحّد: مطلوب / تم / متبقي
function qtyBox(req,done,rem,extra){return `<div class="qb"><span><small>مطلوب</small><b>${nf(req)}</b></span><span class="dn"><small>تم</small><b>${nf(done)}</b></span><span class="rm"><small>متبقي</small><b>${nf(rem)}</b></span>${extra?`<span class="ex"><small>${extra[0]}</small><b>${extra[1]}</b></span>`:""}</div>`}
function groupHtml(list,cardFn,numFn,table){
  const seen=new Set(),out=[];
  list.forEach(o=>{
    const g=o.group_id;
    if(!g){out.push(cardFn(o));return}
    if(seen.has(g))return;seen.add(g);
    const m=list.filter(x=>x.group_id===g);
    if(m.length<2){out.push(cardFn(o));return}
    const nm=m.map(numFn),req=nm.reduce((a,x)=>a+x.req,0),done=nm.reduce((a,x)=>a+Math.min(x.done,x.req),0),rem=Math.max(req-done,0),pct=req?Math.min(100,Math.round(done/req*100)):0;
    const open=m.some(x=>x.status==="open"),late=m.some(lateOrder),title=GT.get(g)||"",names=[...new Set(m.map(x=>x.item))].map(esc).join("، ");
    const dues=m.map(x=>x.due_date).filter(Boolean).sort();
    out.push(`<div class="card ogrp oc"><div class="top ohd"><b>${title?esc(title):names}</b><span><span class="tag">${m.length} أصناف</span> ${late?'<span class="tag late">متأخرة</span> ':""}<span class="tag ${open?"":"ok"}">${open?"مفتوحة":"مكتملة"}</span></span></div>
      <div class="nums">${title?names+" · ":""}${dues.length&&open?"أقرب تسليم: <b>"+fmtD(dues[0])+"</b> · ":""}الإجمالي: مطلوب <b>${req}</b> · تم <b>${done}</b> · متبقي <b>${rem}</b></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${m.map(cardFn).join("")}
      <div class="row"><button class="btn ghost sm" onclick="delGroup('${g}','${table}')">حذف الطلبية كلها</button></div></div>`);
  });
  return out.join("");
}
async function delGroup(gid,table){
  if(!await ask("حذف الطلبية كلها بكل أصنافها وبياناتها؟"))return;
  const{data,error}=await db.from(table).delete().eq("group_id",gid).select();
  if(error||!data.length){toast(error?"خطأ: "+error.message:"لم يتم الحذف، راجع الصلاحيات");return}
  await dropGroup(gid);
  if(typeof load==="function")await load();toast("تم حذف الطلبية كلها");
}
const GTITLE_HTML='<label>اسم الطلبية / العميل (اختياري)</label><input id="m-gt" placeholder="مثال: طلبية أحمد" maxlength="80">';

/* ===== أيقونات التبويبات الفرعية (خطية وبسيطة، بتتضاف تلقائيًا لأي .tabs) ===== */
const TIC={
  open:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  done:'<circle cx="12" cy="12" r="9"/><path d="m8 12.2 2.8 2.8L16 9.5"/>',
  waste:'<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
  chart:'<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
  users:'<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 4.7a3.5 3.5 0 0 1 0 6.6"/>',
  log:'<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5"/><path d="M12 8v4.2l2.8 1.8"/>',
  db:'<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10.5h17"/>',
  orders:'<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/>',
  layers:'<path d="m12 3.5 8.5 4.7-8.5 4.8-8.5-4.8z"/><path d="m3.5 12.5 8.5 4.8 8.5-4.8"/>',
  box:'<path d="M20.5 7.8v8.4l-8.5 4.8-8.5-4.8V7.8L12 3z"/><path d="m3.8 7.9 8.2 4.7 8.2-4.7M12 21v-8.4"/>',
  drop:'<path d="M12 3.5s6 6 6 10.2a6 6 0 0 1-12 0C6 9.5 12 3.5 12 3.5z"/>',
  hash:'<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
  grid:'<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2a1.7 1.7 0 0 1 1.2-2.9H16a5 5 0 0 0 5-5c0-4-4-7.3-9-7.3z"/><circle cx="7.8" cy="11" r=".8"/><circle cx="10.5" cy="7.2" r=".8"/><circle cx="15" cy="7.8" r=".8"/>',
  spray:'<rect x="7" y="10" width="10" height="11" rx="2.2"/><path d="M10 10V7h4v3M12 3.5V7"/><path d="M18 5h.01M20.5 8h.01M19.5 11.5h.01"/>',
  wrench:'<path d="M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/>',
  cast:'<path d="M8 2.5h8"/><path d="M9.5 2.5v3.6c0 1.3-4 2.4-4 7.4a6.5 6.5 0 0 0 13 0c0-5-4-6.1-4-7.4V2.5"/><path d="M6 12.5h12"/>',
  fire:'<path class="f" d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  brush:'<path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
  finish:'<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>'
};
function tabIconKey(b){
  const t=b.textContent.trim(),k=[b.id,b.dataset.t,b.dataset.s,b.dataset.k].join(" ");
  const has=(re)=>re.test(k)||re.test(t);
  if(/fire\.html/.test(location.pathname)){ // تبويبات الحريق (قبل قاعدة «جليز» عشان «حريق عربية الجليز»)
    if(has(/حريق عربية|\bbf\b|\bgf\b/))return"fire";
    if(has(/شحن عربية|\bbl\b|\bgl\b/))return"box";
    if(has(/لوحة|\bdash\b/))return"grid";}
  if(has(/\bfire\b|^الحريق$|حريق/)&&!has(/سجل/))return"fire";
  if(has(/repair|تصليح/))return"wrench";
  if(has(/casting|الصب/)&&!has(/سجل الصب/))return"cast";
  if(has(/brush|البرشر/)&&!has(/سجل البرشر/))return"brush";
  if(has(/finish|الفنش/)&&!has(/سجل الفنش/))return"finish";
  if(has(/مفتوح|\bopen\b/))return"open";
  if(has(/مكتمل|\bdone\b/))return"done";
  if(has(/هالك|\brep\b/))return"waste";
  if(has(/تقارير|\bprod\b/))return"chart";
  if(has(/عمال|\bwk\b/))return"users";
  if(has(/سجل|السجل|\blog\b/))return"log";
  if(has(/نسخ|\bbk\b/))return"db";
  if(has(/اليومي|\bdaily\b/))return"cal";
  if(has(/الطلبيات|\borders\b/))return"orders";
  if(has(/العام|\bgeneral\b/))return"layers";
  if(has(/الأصناف|\bitem\b/))return"box";
  if(has(/الألوان|\bcolor\b/))return"drop";
  if(has(/أكواد|\bcode\b/))return"hash";
  if(has(/جليز|\bglaze\b/))return"drop";
  if(has(/زخرفة|\bdeco\b/))return"palette";
  if(/\bspray\b/.test(k)||t==="رش")return"spray";
  if(t==="الكل")return"grid";
  return"";
}
function tabsScroll(){
  document.querySelectorAll(".tabs").forEach(t=>{
    if(!t.dataset.drag){
      t.dataset.drag=1;let x0=0,s0=0,down=false,moved=false;
      t.addEventListener("pointerdown",e=>{if(e.pointerType!=="mouse")return;down=true;moved=false;x0=e.clientX;s0=t.scrollLeft});
      window.addEventListener("pointermove",e=>{if(!down)return;const d=e.clientX-x0;if(Math.abs(d)>4)moved=true;t.scrollLeft=s0-d});
      window.addEventListener("pointerup",()=>{down=false});
      t.addEventListener("click",e=>{if(moved){e.stopPropagation();e.preventDefault();moved=false}},true);
    }
    const on=t.querySelector("button.on");
    if(on&&t.scrollWidth>t.clientWidth+2&&t._on!==on){t._on=on;
      const r=on.getBoundingClientRect(),c=t.getBoundingClientRect();
      t.scrollTo({left:t.scrollLeft+(r.left+r.width/2)-(c.left+c.width/2),behavior:"smooth"})}
  });
}
function decorateTabs(){
  tabsScroll();
  document.querySelectorAll(".tabs button").forEach(b=>{
    if(b.querySelector("svg"))return;
    const k=tabIconKey(b);if(!k||!TIC[k])return;
    b.insertAdjacentHTML("afterbegin",`<svg class="tic" viewBox="0 0 24 24" aria-hidden="true">${TIC[k]}</svg>`);
    b.classList.add("has-tic");
  });
}
(()=>{let q=0;const go=()=>{if(q)return;q=requestAnimationFrame(()=>{q=0;try{decorateTabs()}catch(e){logErr(e)}})};
  document.addEventListener("DOMContentLoaded",()=>{go();new MutationObserver(go).observe(document.body,{childList:true,subtree:true})});})();

/* ===== اختيار التاريخ والوقت الموحّد (نهاري/ليلي، موبايل وكمبيوتر) =====
   بيحوّل أي input[type=datetime-local] لواجهة واحدة: يوم / شهر / سنة + ساعة : دقيقة + ص/م.
   الـ input الأصلي بيفضل مخفي وبيحمل القيمة بصيغة YYYY-MM-DDTHH:mm فباقي الكود شغّال زي ما هو.
   بدون لوحة اقتراحات المتصفح (autocomplete=off) وفيه كتابة يدوية وزر «الآن» و«مسح». */
const DT=(()=>{
  const MON=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
  const DAYN=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  const AR=s=>String(s).replace(/\d/g,d=>"٠١٢٣٤٥٦٧٨٩"[d]);
  const p2=n=>String(n).padStart(2,"0");
  const parse=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v||"");return m?{y:+m[1],mo:+m[2],d:+m[3],h:+m[4],mi:+m[5]}:null};
  const fmt=v=>{const o=parse(v);if(!o)return"";const dt=new Date(o.y,o.mo-1,o.d);const h12=o.h%12||12,ap=o.h<12?"ص":"م";return DAYN[dt.getDay()]+" "+AR(o.d)+" "+MON[o.mo-1]+" "+AR(o.y)+" — "+AR(h12)+":"+AR(p2(o.mi))+" "+ap};
  const nowLocal=()=>{const d=new Date();return d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate())+"T"+p2(d.getHours())+":"+p2(d.getMinutes())};
  const valid=(y,mo,d)=>{const x=new Date(y,mo-1,d);return x.getFullYear()===y&&x.getMonth()===mo-1&&x.getDate()===d};
  function enhance(inp){
    if(inp._dt||inp.type!=="datetime-local")return;inp._dt=1;
    const dsc=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");
    const w=document.createElement("div");w.className="dtw";
    w.innerHTML=`<div class="dt-sum" aria-live="polite"></div>
    <div class="dt-row"><label class="dt-f dt-d"><span>اليوم</span><input data-k="d" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="يوم"></label>
    <label class="dt-f dt-m"><span>الشهر</span><select data-k="mo" autocomplete="off"><option value="">الشهر</option>${MON.map((n,i)=>`<option value="${i+1}">${n}</option>`).join("")}</select></label>
    <label class="dt-f dt-y"><span>السنة</span><input data-k="y" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="سنة"></label></div>
    <div class="dt-row"><label class="dt-f dt-h"><span>الساعة</span><input data-k="h" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="ساعة"></label><b class="dt-c">:</b>
    <label class="dt-f dt-i"><span>الدقيقة</span><input data-k="mi" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="دقيقة"></label>
    <label class="dt-f dt-p"><span>&nbsp;</span><select data-k="ap" autocomplete="off"><option value="am">ص (صباحًا)</option><option value="pm">م (مساءً)</option></select></label>
    <div class="dt-act"><button type="button" class="dt-b" data-a="now">الآن</button><button type="button" class="dt-b ghost" data-a="clr">مسح</button></div></div>`;
    inp.after(w);inp.style.display="none";inp.setAttribute("tabindex","-1");
    const q=k=>w.querySelector(`[data-k="${k}"]`),sum=w.querySelector(".dt-sum");
    const paint=()=>{const o=parse(dsc.get.call(inp));
      q("d").value=o?o.d:"";q("mo").value=o?o.mo:"";q("y").value=o?o.y:"";
      q("h").value=o?(o.h%12||12):"";q("mi").value=o?p2(o.mi):"";q("ap").value=o&&o.h>=12?"pm":"am";
      sum.textContent=o?fmt(dsc.get.call(inp)):"لم يتم اختيار وقت";sum.classList.toggle("empty",!o)};
    const commit=()=>{
      const d=+q("d").value,mo=+q("mo").value,y=+q("y").value,h12=+q("h").value,mi=q("mi").value===""?0:+q("mi").value;
      let v="",bad=false;
      if(q("d").value&&q("mo").value&&q("y").value.length===4&&q("h").value!==""){
        if(!valid(y,mo,d)||h12<1||h12>12||mi<0||mi>59)bad=true;
        else{let h=h12%12;if(q("ap").value==="pm")h+=12;v=y+"-"+p2(mo)+"-"+p2(d)+"T"+p2(h)+":"+p2(mi)}
      }
      dsc.set.call(inp,v);
      w.classList.toggle("bad",bad);
      sum.textContent=bad?"قيمة غير صحيحة — راجع التاريخ والوقت":(v?fmt(v):"لم يتم اختيار وقت");sum.classList.toggle("empty",!v&&!bad);
      inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));
    };
    Object.defineProperty(inp,"value",{configurable:true,get(){return dsc.get.call(inp)},set(v){dsc.set.call(inp,v);paint()}});
    w.addEventListener("input",e=>{const t=e.target;if(t.tagName==="INPUT")t.value=t.value.replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/\D/g,"");commit()});
    w.addEventListener("change",e=>{if(e.target.tagName==="SELECT")commit()});
    w.addEventListener("blur",e=>{if(e.target.dataset&&e.target.dataset.k==="mi"&&q("mi").value.length===1)q("mi").value=p2(q("mi").value)},true);
    w.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;
      if(b.dataset.a==="now"){inp.value=nowLocal();inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}))}
      else{inp.value="";inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}))}});
    paint();
  }
  const scan=root=>{(root||document).querySelectorAll&&(root||document).querySelectorAll('input[type="datetime-local"]').forEach(enhance)};
  const start=()=>{scan(document);try{new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1){if(n.matches&&n.matches('input[type="datetime-local"]'))enhance(n);else scan(n)}}).observe(document.body,{childList:true,subtree:true})}catch(e){logErr(e)}};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
  return{enhance,fmt,AR,nowLocal,MON,DAYN};
})();

/* شريط سفلي مشترك: Bar.mount([{k,label,svg,on,fab,hide}], k=>{...}) */
window.Bar={
  cb:null,
  mount(items,cb){
    let el=document.getElementById("pbar");
    if(!el){el=document.createElement("nav");el.id="pbar";el.className="noprint";el.setAttribute("aria-label","تنقل سريع");document.body.appendChild(el);
      el.addEventListener("click",e=>{const b=e.target.closest("button[data-k]");if(b&&Bar.cb)Bar.cb(b.dataset.k)})}
    Bar.cb=cb;const a=items.filter(x=>x&&!x.hide);Bar.fabKey=(a.find(x=>x.fab)||{}).k||null;
    el.innerHTML=a.map(x=>`<button type="button" data-k="${x.k}" class="${x.fab?"fabc":""}${x.on?" on":""}" aria-label="${x.label}">${x.svg}${x.fab?"":`<span>${x.label}</span>`}</button>`).join("");
    document.body.classList.toggle("hasbar",a.length>0);
  }
};

/* تحسينات مشتركة (تنسيق الهاتف/اللابتوب + اختيار التاريخ) لكل الصفحات */
;(function(){if(window.__masUx)return;window.__masUx=1;var cs=document.currentScript,b=cs&&cs.src?cs.src.replace(/[^\/]*$/,""):"";
var l=document.createElement("link");l.rel="stylesheet";l.href=b+"mas-ux.css";document.head.appendChild(l);
var s=document.createElement("script");s.src=b+"mas-ux.js";s.defer=true;document.head.appendChild(s)})();


/* ===== «تقارير القسم» جوه صفحة أي قسم بتفتح مركز التقارير على نفس القسم ===== */
(function(){
  const k=KEY[location.pathname.split("/").pop()];if(!k)return;
  const go=()=>{location.href="reports.html#sec-"+k};
  if(location.hash==="#prod")location.replace("reports.html#sec-"+k);
  addEventListener("hashchange",()=>{if(location.hash==="#prod")go()});
  document.addEventListener("click",e=>{if(e.target.closest("#t-prod")){e.preventDefault();e.stopImmediatePropagation();go()}},true);
})();

/* ===== التحكم في القائمة والكبسولة ودايرة التسجيل (من الإعدادات › الواجهة) =====
   القيم الافتراضية حسب الدور، والمدير يغيّرها لكل دور وبتتخزن في جدول ui_config (setup_ui_config.sql).
   لو الجدول لسه مش موجود البرنامج بيشتغل بالافتراضي من غير أي خطأ. */
const UI_DEF={admin:{menu:true,cap:false,fab:true,nav:true},owner:{menu:true,cap:false,fab:false,nav:true},manager:{menu:true,cap:true,fab:true,nav:true},worker:{menu:false,cap:true,fab:true,nav:true}};
const UI={
  raw(){try{return JSON.parse(localStorage.getItem("ui_cfg")||"null")||{}}catch(e){return{}}},
  of(role){
    const d=UI_DEF[role]||UI_DEF.worker,c=((UI.raw().roles||{})[role])||{};
    const b=k=>typeof c[k]==="boolean"?c[k]:d[k];
    return{menu:b("menu"),cap:b("cap"),fab:b("fab"),nav:b("nav")};
  },
  apply(){
    if(!document.body)return;
    const g=UI.of(ME&&ME.role||"worker"),cl=document.body.classList,hasNav=!!document.querySelector("#gnav");
    cl.toggle("ui-nonav",!g.nav);                          // إخفاء الشريط السفلي بالكامل
    cl.toggle("ui-nomenu",hasNav&&g.nav&&!g.menu);               // ما نخفيش القائمة لو مفيش شريط سفلي بديل
    cl.toggle("ui-nofab",!g.fab);
    cl.toggle("ui-nocap",!g.cap&&/production\.html$/.test(location.pathname)); // كبسولة الحريق تبويبات أساسية فمش بتتخفي
    cl.toggle("gfab",g.fab&&!!document.querySelector("#gnav .gfab"));
  },
  async load(){
    try{
      if(!navigator.onLine)return;
      const r=await db.from("ui_config").select("value").eq("key","nav").maybeSingle();
      if(r.error)return;
      localStorage.setItem("ui_cfg",JSON.stringify((r.data&&r.data.value)||{}));
      UI.apply();
    }catch(e){logErr(e)}
  },
  async save(roles){
    const r=await db.from("ui_config").upsert({key:"nav",value:{roles},updated_at:new Date().toISOString(),updated_by:ME&&ME.id||null},{onConflict:"key"});
    if(r.error)throw r.error;
    try{localStorage.setItem("ui_cfg",JSON.stringify({roles}))}catch(e){logErr(e)}
    UI.apply();
  }
};

/* ===== شريط تنقل سفلي للموبايل: الرئيسية / الأقسام / التقارير / العمال / المزيد ===== */
function mobileNav(active,mnB){
  if(document.getElementById("gnav"))return;
  const svg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const I={home:ico("home"),grid:svg('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>'),rep:ico("chart"),wk:ico("hat"),more:svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>')};
  const secItems=()=>[...(canSee(PROD[0])?[PROD]:[]),...(canSee(ORDERS[0])?[ORDERS]:[]),...visibleSections()];
  const moreItems=()=>[WORKERS,SEARCH,WSEARCH,CATALOG,USERS,ACTIVITY,PROFILE,SETTINGS].filter(x=>canSee(x[0]));
  const secFiles=[...SECTIONS.map(s=>s[0]),PROD[0],ORDERS[0]];
  const A=active||"index.html";
  const items=[
    {k:"home",l:"الرئيسية",i:I.home,href:"index.html",on:A===""||A==="index.html"},
    secItems().length?{k:"secs",l:"الأقسام",i:I.grid,sheet:secItems,on:secFiles.includes(A)}:null,
    canSee(PROD[0])?{k:"fab",l:"تسجيل إنتاج",i:svg('<path d="M12 5v14M5 12h14"/>'),fab:true}:null,
    canSee(REPORTS[0])?{k:"rep",l:"التقارير",i:I.rep,href:"reports.html",on:A===REPORTS[0]||A===SEARCH[0]}:null,
    {k:"more",l:"المزيد",i:I.more,sheet:moreItems,on:!!A&&![ "index.html",...secFiles,REPORTS[0],SEARCH[0]].includes(A)}
  ].filter(Boolean);
  if(items.length<3)return;
  const nav=document.createElement("nav");nav.id="gnav";nav.className="noprint";nav.setAttribute("aria-label","التنقل الرئيسي");
  nav.innerHTML=items.map(x=>x.href?`<a href="${x.href}" class="${x.on?"on":""}">${x.i}<span>${x.l}</span></a>`:x.fab?`<button type="button" data-k="fab" class="gfab" aria-label="${x.l}">${x.i}</button>`:`<button type="button" data-k="${x.k}" class="${x.on?"on":""}">${x.i}<span>${x.l}</span></button>`).join("");
  document.body.appendChild(nav);document.body.classList.add("hasgnav");
  if(items.some(x=>x.fab))document.body.classList.add("gfab");
  const sh=document.createElement("div");sh.id="gsheet";sh.hidden=true;sh.className="noprint";
  sh.innerHTML='<div class="gs-bg"></div><div class="gs-box" role="dialog"><div class="gs-h"><b></b><button type="button" class="gs-x" aria-label="إغلاق">✕</button></div><div class="gs-grid"></div></div>';
  document.body.appendChild(sh);
  const close=()=>{sh.hidden=true;document.body.classList.remove("gsopen")};
  sh.querySelector(".gs-bg").onclick=close;sh.querySelector(".gs-x").onclick=close;
  addEventListener("keydown",e=>{if(e.key==="Escape"&&!sh.hidden)close()});
  nav.addEventListener("click",e=>{
    const b=e.target.closest("button[data-k]");if(!b)return;
    if(b.dataset.k==="fab"){
      if(window.Bar&&Bar.fabKey&&Bar.cb)return Bar.cb(Bar.fabKey);
      if(A!==PROD[0])location.href=PROD[0];
      return;
    }
    const it=items.find(x=>x.k===b.dataset.k);if(!it||!it.sheet)return;
    sh.querySelector(".gs-h b").textContent=it.l;
    const L=it.sheet();
    sh.querySelector(".gs-grid").innerHTML=L.map(x=>`<a class="rtile" href="${x[0]}" style="--c:${x[3]}"><span class="gi">${ico(x[2])}</span><b>${x[1]}</b></a>`).join("")+(it.k==="more"&&mnB&&!document.body.classList.contains("ui-nomenu")?'<button type="button" class="rtile gs-menu"><span class="gi">'+MENU+'</span><b>القائمة الكاملة</b></button>':"");
    sh.hidden=false;document.body.classList.add("gsopen");
    const mb=sh.querySelector(".gs-menu");if(mb)mb.onclick=()=>{close();mnB.click()};
  });
  sh.addEventListener("click",e=>{if(e.target.closest("a.rtile"))close()});
  try{UI.apply();UI.load()}catch(e){logErr(e)}
  // الشريط يختفي وانت بتكتب (عشان الكيبورد)
  let kt;
  document.addEventListener("focusin",e=>{if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)){clearTimeout(kt);document.body.classList.add("kbopen")}});
  document.addEventListener("focusout",()=>{clearTimeout(kt);kt=setTimeout(()=>document.body.classList.remove("kbopen"),200)});
}
