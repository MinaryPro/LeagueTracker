'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const I=require('../tracker-integrity.js');
const rank={rank:'Gold',div:'II',lp:32};
const sample=()=>({extraVersion:'keep',activeProfileId:'p_1',profiles:[{id:'p_1',setup:{name:"Élise & Luc",initialRank:{...rank}},currentRank:{...rank},games:[{id:22,ts:1578000000000,lpChange:0,result:'win',k:1,d:0,a:2,kdaRatio:null,comment:'CS < 7/min, puis mieux',role:'Top',rankAfter:{...rank}}]}]});
// Transactions apply writes to a staged copy and commit atomically.
function fake(){
 const map=new Map();
 let failNext=false;
 const db={transaction(name,mode){
   const t={error:null}, pending=[],staged=new Map(map);
   let failed=failNext&&mode==='readwrite';if(failed)failNext=false;
   const store={
     get(k){const req={};pending.push(()=>{req.result=map.get(k);req.onsuccess?.();});return req;},
     put(v,k){staged.set(k,v);}
   };t.objectStore=()=>store;
   queueMicrotask(()=>{while(pending.length)pending.shift()();if(failed){t.error=new Error('Quota fictif');t.onabort?.();}else{if(mode==='readwrite'){map.clear();for(const [k,v] of staged)map.set(k,v);}t.oncomplete?.();}});return t;
 }};
 return {map,api:I.storeAPI(async()=>db,'state','s'),fail:()=>failNext=true};
}
test('Anciens champs optionnels absents et champs inconnus préservés',()=>{const s=sample();assert.equal(I.validate(s),s);assert.equal(s.extraVersion,'keep');assert.equal(s.profiles[0].games[0].lpChange,0);});
test('Refuse les profils dupliqués, et les rangs/LP inutilisables',()=>{const a=sample();a.profiles.push(a.profiles[0]);assert.throws(()=>I.validate(a));const b=sample();b.profiles[0].currentRank.lp='inconnu';assert.throws(()=>I.validate(b));});
test('Escapement au rendu sans altérer la note',()=>{const s=sample(),note=s.profiles[0].games[0].comment;assert.match(I.html(note),/CS &lt; 7/);assert.equal(s.profiles[0].games[0].comment,note);assert.equal(I.web('pas une adresse'),'');assert.equal(I.web('https://example.org/a'),'https://example.org/a');});
test('Écritures en ordre et copie récupérable avant restauration',async()=>{const {api}=fake();const old=sample();await api.write(old);const newer=sample();newer.extraVersion='new';await api.write(newer,true);assert.equal((await api.read(true)).extraVersion,'keep');assert.equal((await api.read()).extraVersion,'new');const one=sample();one.extraVersion='1';const first=api.write(one);one.extraVersion='2';const second=api.write(one);await Promise.all([first,second]);assert.equal((await api.read()).extraVersion,'2');});
test('Transaction annulée : ancienne base intégralement conservée, réessai possible',async()=>{const {api,fail}=fake();await api.write(sample());const next=sample();next.extraVersion='new';fail();await assert.rejects(api.write(next,true));assert.equal((await api.read()).extraVersion,'keep');assert.equal(await api.read(true),null);await api.write(next);assert.equal((await api.read()).extraVersion,'new');});
test('Base illisible : rejet distinct du vide et aucune écriture après verrouillage',async()=>{const {api,map}=fake();assert.equal(await api.read(),null);map.set('s','ancien fichier illisible');await assert.rejects(api.read());api.lock();await assert.rejects(api.write(sample()));assert.equal(map.get('s'),'ancien fichier illisible');});
