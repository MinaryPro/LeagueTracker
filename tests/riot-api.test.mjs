import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeHandler} from '../api/matches.mjs';
const token='fixture-only-owner-access-code-00000000000001';
const env={RIOT_API_KEY:'fake-for-tests',MINARY_SYNC_TOKEN:token,RIOT_ID:'A Test#EUW',RIOT_REGION:'euw'};
const time=1700000000000;
const body={riotId:'A Test#EUW',region:'euw'};
function req({method='POST',data=body,auth=token,origin='https://owner.example',type='application/json'}={}) {
  const headers={'Content-Type':type,Origin:origin};if(auth)headers.Authorization='Bearer '+auth;
  return new Request('https://owner.example/api/matches',{method,headers,...(method==='POST'?{body:JSON.stringify(data)}:{})});
}
const sample=id=>({metadata:{matchId:id},info:{queueId:420,gameEndTimestamp:time,gameDuration:1500,participants:Array.from({length:10},(_,i)=>({
  puuid:i===0?'real-owner-puuid':'other-'+i,riotIdGameName:'not-for-frontend-'+i,teamId:i<5?100:200,
  teamPosition:['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'][i%5],championName:i===0?'Garen':'Ahri',win:i<5,kills:i,deaths:2,assists:1,totalMinionsKilled:158,neutralMinionsKilled:10,visionScore:21,totalDamageDealtToChampions:12345
}))}});
const asJson=(d,status=200,headers={})=>new Response(JSON.stringify(d),{status,headers});
test('refuse une configuration incomplète, une requête étrangère, un autre compte et un code erroné, sans appel Riot',async()=>{
  let count=0;const api=makeHandler({env,upstream:()=>{count++;throw Error('unexpected network');}});
  assert.equal((await api(req({method:'GET'}))).status,405);
  assert.equal((await api(req({auth:null}))).status,401);
  assert.equal((await api(req({origin:'https://third-party.example'}))).status,403);
  assert.equal((await api(req({data:{riotId:'Other#EUW',region:'euw'}}))).status,403);
  assert.equal((await api(req({type:'text/plain'}))).status,415);
  assert.equal((await api(req({data:{riotId:'x'.repeat(3000),region:'euw'}}))).status,413);
  assert.equal((await makeHandler({env:{},upstream:()=>{count++;}})(req())).status,503);assert.equal(count,0);
});
test('préremplissage minimisé, cache incrémental et coalescence des lectures concurrentes',async()=>{
  let ms=time,ids=['EUW1_12','EUW1_12','EUW1_11'];const calls=[];
  const h=makeHandler({env,now:()=>ms,upstream:async(url,opt)=>{
    assert.match(url,/^https:\/\/europe\.api\.riotgames\.com\//);assert.equal(opt.headers['X-Riot-Token'],'fake-for-tests');calls.push(url);
    if(url.includes('/accounts/by-riot-id/'))return asJson({puuid:'real-owner-puuid'});
    if(url.includes('/ids?'))return asJson(ids);
    return asJson(sample(url.split('/').pop()));
  }});
  const [a,b]=await Promise.all([h(req()),h(req())]);assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(calls.length,4);
  const j=await a.json();assert.equal(j.puuid,'self');assert.equal(j.matches.length,2);
  assert.equal(j.matches[0].info.participants[0].puuid,'self');assert.equal(j.matches[0].info.participants[1].puuid,undefined);
  assert.equal(j.matches[0].info.participants[0].visionScore,21);
  assert.ok(!JSON.stringify(j).includes('real-owner-puuid')&&!JSON.stringify(j).includes('not-for-frontend')&&!JSON.stringify(j).includes('fake-for-tests'));
  ms+=31000;ids=['EUW1_13','EUW1_12','EUW1_11'];await h(req());assert.equal(calls.length,6);
  assert.equal((await h(req())).headers.get('cache-control'),'private, no-store');assert.equal(calls.length,6);
});
test('une limite Riot est respectée sans nouvel appel avant Retry-After',async()=>{
  let count=0,ms=time;
  const h=makeHandler({env,now:()=>ms,upstream:async()=>{count++;return asJson({},429,{'Retry-After':'12'});}});
  const a=await h(req());assert.equal(a.status,429);assert.equal(a.headers.get('retry-after'),'12');
  ms+=3000;const b=await h(req());assert.equal(b.status,429);assert.equal(b.headers.get('retry-after'),'9');assert.equal(count,1);
});
test('une clé refusée n’est jamais renvoyée et les erreurs réseau restent génériques',async()=>{
  for(const body of [()=>Promise.resolve(asJson({detail:'fake-for-tests'},403)),()=>{throw Error('secret remote details');}]){
    const r=await makeHandler({env,upstream:body})(req());assert.equal(r.status,503);const j=await r.text();
    assert.ok(!j.includes('fake-for-tests')&&!j.includes('secret remote details'));
  }
});
