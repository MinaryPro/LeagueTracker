// Minary: opt-in, read-only access to the owner's *finished* ranked matches.
// Node.js / Vercel function. No dependencies and no Riot token in the browser.
import { timingSafeEqual } from 'node:crypto';

const routes = Object.freeze({euw:'europe',eune:'europe',na:'americas',br:'americas',kr:'asia',jp:'asia',oce:'sea'});
const matchFields = ['queueId','gameStartTimestamp','gameEndTimestamp','gameCreation','gameDuration'];
const participantFields = ['teamId','teamPosition','individualPosition','championName','win','gameEndedInEarlySurrender','kills','deaths','assists','totalMinionsKilled','neutralMinionsKilled','visionScore','totalDamageDealtToChampions'];
const pick = (obj,keys) => Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const folded = s=>s.trim().normalize('NFC').toLowerCase();
const enc = encodeURIComponent;
const matchID = /^[A-Z0-9]{2,5}_\d{1,20}$/;
const reply = (status, data, extra={})=>new Response(JSON.stringify(data),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff','Vary':'Authorization, Origin',...extra
}});
const issue = (status,message,extra={})=>Object.assign(new Error(message),{status,extra});

function authorize(expected,provided) {
  if(typeof provided!=='string' || provided.length>600 || !provided.startsWith('Bearer '))return false;
  const a=Buffer.from(expected), b=Buffer.from(provided.slice(7));
  return a.length===b.length && timingSafeEqual(a,b);
}
async function smallJson(req) {
  const size=Number(req.headers.get('content-length')||0);
  if(size>2048)throw issue(413,'Requête trop longue.');
  const reader=req.body?.getReader();if(!reader)throw issue(400,'Paramètres manquants.');
  let total=0;const chunks=[];
  try {
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>2048){await reader.cancel();throw issue(413,'Requête trop longue.');}chunks.push(value);}
  } finally {reader.releaseLock();}
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw issue(400,'JSON invalide.');}
}
function slim(raw,id,owner) {
  const info=raw?.info,list=info?.participants;
  if(raw?.metadata?.matchId!==id||![420,440].includes(info?.queueId)||!Array.isArray(list)||
     list.length!==10||list.some(p=>!p||typeof p!=='object')||list.filter(p=>p.puuid===owner).length!==1)return null;
  return {metadata:{matchId:id},info:{...pick(info,matchFields),participants:list.map(p=>({
    ...pick(p,participantFields),...(p.puuid===owner?{puuid:'self'}:{})
  }))}};
}
// Handler factory takes platform dependencies for deterministic, offline tests.
export function makeHandler({env=process.env,upstream=(...args)=>fetch(...args),now=Date.now}={}) {
  let account=null,recent=null,pending=null,retryAt=0,configId='';
  const games=new Map();
  async function riot(route,path,key) {
    if(now()<retryAt)throw issue(429,'Limite Riot atteinte. Réessaie plus tard.',{'Retry-After':String(Math.ceil((retryAt-now())/1000))});
    let res;
    try{res=await upstream('https://'+route+'.api.riotgames.com'+path,{headers:{'X-Riot-Token':key,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});}
    catch{throw issue(503,'Riot ne répond pas pour le moment.');}
    if(res.status===429){
      const h=res.headers.get('retry-after');let seconds=Number(h);if(!Number.isFinite(seconds))seconds=(Date.parse(h)-now())/1000;
      seconds=Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds):60;retryAt=now()+seconds*1000;
      throw issue(429,'Limite Riot atteinte. Réessaie dans '+seconds+' s.',{'Retry-After':String(seconds)});
    }
    if(res.status===401||res.status===403)throw issue(503,'La clé Riot côté serveur est refusée ou expirée.');
    if(res.status===404)throw issue(404,'Compte ou partie introuvable sur ce serveur.');
    if(!res.ok)throw issue(503,'Service Riot temporairement indisponible.');
    try{return await res.json();}catch{throw issue(502,'Réponse Riot non reconnue.');}
  }
  async function load(route,riotId,key){
    if(recent && now()<recent.until)return recent.value;
    if(!account || now()>=account.until){
      const [name,tag]=riotId.split('#');
      const found=await riot(route,'/riot/account/v1/accounts/by-riot-id/'+enc(name)+'/'+enc(tag),key);
      if(typeof found?.puuid!=='string'||!found.puuid)throw issue(502,'Compte Riot non reconnu.');
      account={value:found.puuid,until:now()+3600000};
    }
    const ids=await riot(route,'/lol/match/v5/matches/by-puuid/'+enc(account.value)+'/ids?type=ranked&start=0&count=10',key);
    if(!Array.isArray(ids))throw issue(502,'Historique Riot non reconnu.');
    const matches=[];let skipped=0;
    // Sequential, bounded, and deduplicated. A second refresh reuses old matches.
    for(const id of new Set(ids.slice(0,10))){
      if(typeof id!=='string'||!matchID.test(id)){skipped++;continue;}
      let entry=games.get(id);
      if(!entry){
        let raw;try{raw=await riot(route,'/lol/match/v5/matches/'+enc(id),key);}
        catch(error){if(error.status===404){skipped++;continue;}throw error;}
        entry=slim(raw,id,account.value);
        if(!entry){skipped++;continue;}
        if(games.size>=32)games.delete(games.keys().next().value);
        games.set(id,entry);
      }
      matches.push(entry);
    }
    const value={puuid:'self',matches,skipped};
    recent={value,until:now()+30000};return value;
  }
  return async request=>{
    try{
      if(request.method!=='POST')return reply(405,{error:'Utilise POST.'},{Allow:'POST'});
      let origin=request.headers.get('origin');
      if(origin && origin!==new URL(request.url).origin)return reply(403,{error:'Origine non autorisée.'});
      const key=(env.RIOT_API_KEY||'').trim(),token=(env.MINARY_SYNC_TOKEN||'').trim(),accountId=(env.RIOT_ID||'').trim(),region=folded(env.RIOT_REGION||'');
      if(!key||token.length<32||token.length>512||token===key||token.startsWith('RGAPI-')||!/^([^#\p{C}]{1,40})#([^#\p{C}]{1,16})$/u.test(accountId)||!Object.hasOwn(routes,region))
        return reply(503,{error:'Connecteur non configuré. La saisie manuelle et l’import JSON restent disponibles.'});
      if(!authorize(token,request.headers.get('authorization')))return reply(401,{error:'Code personnel de synchronisation incorrect.'});
      if((request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Envoie du JSON.'});
      const body=await smallJson(request);
      if(typeof body?.riotId!=='string'||typeof body?.region!=='string'||body.riotId.length>85||body.region.length>8)
        return reply(400,{error:'Riot ID ou région invalide.'});
      if(folded(body.riotId)!==folded(accountId)||folded(body.region)!==region)
        return reply(403,{error:'Ce profil ne correspond pas au compte autorisé sur le serveur.'});
      const id=region+'|'+accountId;
      if(id!==configId){configId=id;games.clear();account=null;recent=null;pending=null;retryAt=0;}
      if(!pending)pending=load(routes[region],accountId,key).finally(()=>{pending=null;});
      return reply(200,await pending);
    }catch(error){return reply(error.status||500,{error:error.status?error.message:'Erreur du connecteur.'},error.extra);}
  };
}
export default { fetch:makeHandler() };
