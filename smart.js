/* smart.js — التنبيهات الذكية: إحصاء وقواعد (بدون ذكاء اصطناعي، بدون إنترنت، نتيجة ثابتة)
   1) توقّع انتهاء الطلبيات مقابل الموعد   2) انخفاض/ارتفاع الإنتاج + أخطاء الإدخال المحتملة   3) تحليل أسباب الهالك
   يعتمد على Reports (reports.js) و common.js */
const Smart=(()=>{
const SEC_ORD=["glaze","deco","spray","casting","brush"];
const SEC_ALL=["glaze","deco","spray","casting","brush","repair","finish","fire"];
const SEC_WASTE=["glaze","casting","brush","finish"];
const isFri=d=>new Date(d+"T00:00:00Z").getUTCDay()===5;
const wdName=d=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG",{weekday:"long",timeZone:"UTC"});
const shortD=d=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG",{day:"numeric",month:"short",timeZone:"UTC"});
const pct=x=>Math.round(x*1000)/10;
const median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length?(s.length%2?s[m]:(s[m-1]+s[m])/2):0};
// إضافة n أيام شغل (الجمعة إجازة)
function addWork(d,n){let x=d;while(n>0){x=addDays(x,1);if(!isFri(x))n--}return x}
function workBetween(a,b){let n=0,x=a;while(x<b){x=addDays(x,1);if(!isFri(x))n++}return n}

async function load(keys){
  const out={};
  await Promise.all(keys.map(async k=>{
    try{out[k]=await Reports.getData(k)}catch(e){if(window.logErr)logErr(e,"smart:"+k)}
  }));
  return out;
}

/* ---------- 1) توقّع الانتهاء مقابل الموعد ---------- */
function etaAlerts(D){
  const T=today(),res=[];let ok=0,total=0;
  for(const k of SEC_ORD){
    const d=D[k];if(!d||!d.ord)continue;
    const bk=Reports.backlog(k,d);if(!bk)continue;
    const S=Reports.sources[k];
    for(const r of bk.rows){
      if(r.rem<=0)continue;total++;
      const o=r.o,due=o.due||"",title=o.item+(o.sub?" · "+o.sub:"");
      let sev=null,msg="",late=0;
      const need=due&&due>=T?Math.ceil(r.rem/Math.max(workBetween(T,due),1)):null;
      if(due&&due<T){sev="bad";late=daysBetween(due,T);msg=`متأخرة ${nf(late)} يوم عن الموعد (${shortD(due)}) وفاضل ${nf(r.rem)} قطعة.`}
      else if(r.eta==null){
        if(r.stalled){sev="warn";msg=`راكدة: مفيش إنتاج عليها من أكتر من أسبوعين وفاضل ${nf(r.rem)} قطعة.`}
        else if(due){sev="warn";msg=`مفيش معدل إنتاج حديث للصنف ده، فمش قادر أتوقع الانتهاء (فاضل ${nf(r.rem)}، الموعد ${shortD(due)}).`}
      }else{
        const fin=addWork(T,r.eta);
        if(due&&fin>due){sev=daysBetween(due,fin)>=4?"bad":"warn";late=daysBetween(due,fin);
          msg=`هتخلص تقريبًا ${shortD(fin)} والموعد ${shortD(due)}: متأخرة ${nf(late)} يوم. المعدل الحالي ${nf(Math.round(r.rate))}/يوم والمطلوب ${nf(need)}/يوم.`}
        else if(r.stalled){sev="warn";msg=`راكدة: آخر إنتاج عليها قديم (فاضل ${nf(r.rem)}).`}
      }
      if(sev)res.push({sev,key:k,page:S.page,sec:S.name,title,msg,score:(sev==="bad"?1000:0)+late});else ok++;
    }
  }
  res.sort((a,b)=>b.score-a.score);
  return{list:res,ok,total};
}

/* ---------- 2) الشذوذ: انخفاض/ارتفاع + أخطاء إدخال ---------- */
function dayMap(rows){const m=new Map();rows.forEach(r=>{if(r.d&&r.qty>0)m.set(r.d,(m.get(r.d)||0)+r.qty)});return m}
function anomalyAlerts(D){
  const T=today(),res=[],hr=new Date().getHours();
  for(const k of SEC_ALL){
    const d=D[k];if(!d)continue;
    const S=Reports.sources[k],m=dayMap(d.prod);
    // آخر يوم شغل مكتمل (قبل النهارده، من غير الجمعة)
    let ref=addDays(T,-1);while(isFri(ref))ref=addDays(ref,-1);
    const prev=[];for(let w=1;w<=4;w++){const x=addDays(ref,-7*w);if(m.has(x))prev.push(m.get(x))}
    if(prev.length>=2){
      const avg=prev.reduce((a,b)=>a+b,0)/prev.length,cur=m.get(ref)||0;
      if(avg>=20){
        const r=cur/avg;
        if(r<0.6)res.push({sev:r<0.3?"bad":"warn",kind:"drop",key:k,page:S.page,sec:S.name,title:`انخفاض في ${S.name}`,
          msg:`${wdName(ref)} ${shortD(ref)}: ${nf(cur)} بس، والمعتاد لنفس اليوم حوالي ${nf(Math.round(avg))} (نزل ${nf(Math.round((1-r)*100))}%).${cur===0?" ما اتسجلش أي إنتاج.":""}`,score:100-r*100});
        else if(r>1.6)res.push({sev:"info",kind:"rise",key:k,page:S.page,sec:S.name,title:`ارتفاع في ${S.name}`,
          msg:`${wdName(ref)} ${shortD(ref)}: ${nf(cur)}، والمعتاد حوالي ${nf(Math.round(avg))} (زاد ${nf(Math.round((r-1)*100))}%). لو مش مقصود راجع إن مفيش تسجيل مكرر أو رقم غلط.`,score:20});
      }
      // النهارده لسه ما اتسجلش حاجة (بعد 3 العصر وغير الجمعة)
      if(hr>=15&&!isFri(T)&&avg>=20&&!(m.get(T)>0))
        res.push({sev:"info",kind:"today",key:k,page:S.page,sec:S.name,title:`${S.name}: لسه ما اتسجلش النهاردة`,msg:`مفيش أي تسجيل النهاردة لحد دلوقتي، والمتوسط المعتاد حوالي ${nf(Math.round(avg))}/يوم.`,score:10});
    }
    // أخطاء إدخال محتملة (آخر 14 يوم)
    const from=addDays(T,-13),byItem=new Map(),seen=new Map();
    d.prod.forEach(r=>{if(r.qty>0){(byItem.get(r.item)||byItem.set(r.item,[]).get(r.item)).push(r.qty)}});
    d.prod.forEach(r=>{
      if(!(r.d>=from&&r.d<=T)||!(r.qty>0))return;
      const arr=byItem.get(r.item)||[];
      if(arr.length>=6){const med=median(arr);
        if(med>0&&r.qty>=Math.max(med*8,med+300))
          res.push({sev:"warn",kind:"entry",key:k,page:S.page,sec:S.name,title:`كمية غير معتادة: ${r.item}`,
            msg:`${shortD(r.d)}${r.w?" · "+r.w:""}: اتسجل ${nf(r.qty)} والمعتاد لنفس الصنف حوالي ${nf(Math.round(med))}. اتأكد إنه مش رقم زايد صفر.`,score:50});
      }
      const kk=[r.d,r.item,r.sub||"",r.w||"",r.qty].join("|");seen.set(kk,(seen.get(kk)||0)+1);
    });
    for(const [kk,n] of seen){if(n>=2){const[dd,item,,w,q]=kk.split("|");
      res.push({sev:"info",kind:"dup",key:k,page:S.page,sec:S.name,title:`تسجيل مكرر محتمل: ${item}`,msg:`${shortD(dd)}${w?" · "+w:""}: نفس الكمية ${nf(+q)} اتسجلت ${nf(n)} مرات.`,score:30})}}
  }
  res.sort((a,b)=>({bad:2,warn:1,info:0}[b.sev]-{bad:2,warn:1,info:0}[a.sev])||b.score-a.score);
  return res;
}

/* ---------- 3) تحليل أسباب الهالك (آخر 30 يوم) ---------- */
function wasteAlerts(D){
  const T=today(),f30=addDays(T,-29),f7=addDays(T,-6),res=[],summary=[];
  for(const k of SEC_WASTE){
    const d=D[k];if(!d||!d.waste)continue;
    const S=Reports.sources[k],W=d.waste.filter(x=>x.d>=f30&&x.d<=T);
    const waste=W.reduce((a,x)=>a+x.qty,0),good=W.reduce((a,x)=>a+x.good,0),tot=waste+good;
    if(tot<100||waste<=0)continue;
    const base=waste/tot;summary.push({sec:S.name,page:S.page,rate:pct(base),waste,tot});
    // حسب الصنف
    const bi=new Map();W.forEach(x=>{const o=bi.get(x.item)||{w:0,g:0};o.w+=x.qty;o.g+=x.good;bi.set(x.item,o)});
    [...bi].map(([n,o])=>({n,w:o.w,t:o.w+o.g,r:o.w/Math.max(o.w+o.g,1)}))
      .filter(x=>x.t>=50&&x.w>=5&&x.r>=Math.max(base*1.5,base+0.03)).sort((a,b)=>b.w-a.w).slice(0,4)
      .forEach(x=>res.push({sev:x.r>=base*2.5?"bad":"warn",key:k,page:S.page,sec:S.name,title:`هالك مرتفع في صنف: ${x.n}`,
        msg:`${S.name}: نسبة هالكه ${pct(x.r)}% (${nf(x.w)} من ${nf(x.t)}) مقابل ${pct(base)}% متوسط القسم، يعني ${(x.r/base).toFixed(1)} ضعف.`,score:x.w}));
    // حسب العامل (لو التسجيل فيه هالك لكل عامل)
    const bw=new Map();d.prod.filter(r=>r.d>=f30&&r.d<=T&&r.w).forEach(r=>{const o=bw.get(r.w)||{s:0,q:0};o.s+=r.sc||0;o.q+=r.qty||0;bw.set(r.w,o)});
    [...bw].map(([n,o])=>({n,s:o.s,t:o.s+o.q,r:o.s/Math.max(o.s+o.q,1)}))
      .filter(x=>x.t>=50&&x.s>=5&&x.r>=Math.max(base*1.5,base+0.03)).sort((a,b)=>b.s-a.s).slice(0,3)
      .forEach(x=>res.push({sev:"warn",key:k,page:S.page,sec:S.name,title:`هالك مرتفع عند: ${x.n}`,
        msg:`${S.name}: نسبة هالك ${pct(x.r)}% (${nf(x.s)} من ${nf(x.t)}) مقابل ${pct(base)}% متوسط القسم. ممكن يحتاج متابعة أو تدريب، قبل ما تحكم راجع نوع الأصناف اللي اشتغل عليها.`,score:x.s}));
    // يوم فيه قفزة في آخر 7 أيام
    const bd=new Map();W.filter(x=>x.d>=f7).forEach(x=>{const o=bd.get(x.d)||{w:0,g:0};o.w+=x.qty;o.g+=x.good;bd.set(x.d,o)});
    [...bd].filter(([,o])=>o.w>=10&&o.w/Math.max(o.w+o.g,1)>=Math.max(base*2,base+0.05)).slice(0,2)
      .forEach(([dd,o])=>res.push({sev:"warn",key:k,page:S.page,sec:S.name,title:`قفزة هالك يوم ${wdName(dd)} ${shortD(dd)}`,
        msg:`${S.name}: ${pct(o.w/(o.w+o.g))}% هالك في اليوم ده (${nf(o.w)} قطعة) مقابل ${pct(base)}% المعتاد.`,score:o.w}));
  }
  res.sort((a,b)=>({bad:2,warn:1,info:0}[b.sev]-{bad:2,warn:1,info:0}[a.sev])||b.score-a.score);
  return{list:res,summary};
}

async function run(){
  const D=await load(SEC_ALL);
  return{eta:etaAlerts(D),anomalies:anomalyAlerts(D),waste:wasteAlerts(D),loaded:Object.keys(D).length};
}
return{run};
})();
