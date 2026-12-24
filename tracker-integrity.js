/* Minary: atomic IndexedDB persistence and non-destructive backup checks. */
const TrackerIntegrity = (() => {
  const ranks=new Set(['Iron','Bronze','Silver','Gold','Platinum','Emerald','Diamond','Master','Grandmaster','Challenger']);
  const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const num=v=>typeof v==='number'&&Number.isFinite(v);
  const int=v=>Number.isSafeInteger(v)&&v>=0;
  const fail=text=>{throw new Error(text);};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function html(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function web(v){try{const u=new URL(String(v));return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
  function img(v){return typeof v==='string'&&/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(v)?v:web(v);}
  function rank(r){
    if(!obj(r)||!ranks.has(r.rank)||!int(r.lp)||!([null,'','IV','III','II','I',undefined].includes(r.div)))fail('Rang ou LP illisible.');
  }
  function validate(s){
    if(!obj(s)||!Array.isArray(s.profiles))fail('Liste des profils absente.');
    const ids=new Set();
    for(const p of s.profiles){
      if(!obj(p)||typeof p.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(p.id)||ids.has(p.id)||!obj(p.setup)||!Array.isArray(p.games))fail('Profil invalide ou dupliqué.');
      ids.add(p.id);rank(p.currentRank);rank(p.setup.initialRank);
      const gameIds=new Set();
      for(const g of p.games){
        if(!obj(g)||!int(g.id)||gameIds.has(g.id)||!num(g.ts)||!['win','loss','remake'].includes(g.result)||!num(g.lpChange))fail('Partie invalide ou identifiant en double.');
        gameIds.add(g.id);
        for(const f of ['k','d','a','vs','note','tiltNote','teamk','csm','dmg','kp','kdaRatio','durationSec'])if(g[f]!=null&&!num(g[f]))fail('Statistique de partie invalide.');
        for(const f of ['champion','champion2','matchup','matchup2','date','role','comment','draft'])if(g[f]!=null&&typeof g[f]!=='string')fail('Texte de partie invalide.');
        if(g.rankBefore)rank(g.rankBefore);if(g.rankAfter)rank(g.rankAfter);
        if(g.teamKda!=null&&(!obj(g.teamKda)||['k','d','a'].some(k=>g.teamKda[k]!=null&&!num(g.teamKda[k]))))fail('KDA équipe illisible.');
      }
      if(p.links!=null&&(!Array.isArray(p.links)||p.links.some(l=>!obj(l)||typeof l.name!=='string'||typeof l.url!=='string')))fail('Liens invalides.');
      if(p.lpAdjustments!=null&&(!Array.isArray(p.lpAdjustments)||p.lpAdjustments.some(a=>!obj(a)||!int(a.id)||!num(a.delta))))fail('Ajustement LP invalide.');
      if(p.rankHistory!=null&&(!Array.isArray(p.rankHistory)||p.rankHistory.some(r=>!obj(r))))fail('Saisons invalides.');
      if(p.counters!=null&&(!obj(p.counters)||Object.entries(p.counters).some(([k,v])=>['__proto__','prototype','constructor'].includes(k)||!Array.isArray(v)||v.some(x=>typeof x!=='string'))))fail('Contre-picks invalides.');
    }
    return s; // Unknown fields and optional metadata are deliberately preserved.
  }
  function storeAPI(open,storeName,key){
    let tail=Promise.resolve(), blocked=false;
    const checkpoint=key+'_previous_restore';
    function write(value,backup=false){
      if(blocked)return Promise.reject(new Error('Stockage verrouillé après une erreur de lecture. Recharge la page.'));
      const payload=JSON.stringify(value);
      const run=tail.then(async()=>{
        const db=await open();
        return new Promise((ok,no)=>{
          const tx=db.transaction(storeName,'readwrite'),st=tx.objectStore(storeName);
          tx.oncomplete=()=>ok();
          tx.onerror=()=>no(tx.error||new Error('Échec de la transaction.'));
          tx.onabort=()=>no(tx.error||new Error('Transaction annulée.'));
          if(backup){
            const r=st.get(key);
            r.onsuccess=()=>{if(r.result!=null)st.put(r.result,checkpoint);st.put(payload,key);};
          }else st.put(payload,key);
        });
      });
      tail=run.catch(()=>{});return run;
    }
    async function read(previous=false){
      await tail;const db=await open();
      return new Promise((ok,no)=>{
        const tx=db.transaction(storeName,'readonly'),req=tx.objectStore(storeName).get(previous?checkpoint:key);
        tx.onabort=()=>no(tx.error||new Error('Lecture annulée.'));
        req.onerror=()=>no(req.error||new Error('Lecture impossible.'));
        req.onsuccess=()=>{try{ok(req.result==null?null:validate(JSON.parse(req.result)));}catch(e){no(e);}};
      });
    }
    return {read,write,lock:()=>{blocked=true;},get blocked(){return blocked;}};
  }
  return {validate,storeAPI,html,web,img};
})();
if(typeof module==='object' && module.exports)module.exports=TrackerIntegrity;
