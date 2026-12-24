"""E2E offline du vrai tracker — pip install playwright; playwright install chromium.
Lancer: python tests/browser_synthetic.py. CHROMIUM_PATH facultatif.
Aucun serveur externe et aucun compte requis; réponses Riot entièrement fictives.
"""
import base64, json, os, time, unittest
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
ORIGIN='https://minary.test'
PIXEL=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=')

def match():
    t=int(time.time()*1000)-300000
    cs = [('Garen','TOP',100),('Ahri','MIDDLE',100),('Darius','TOP',200)]
    ps=[dict(championName=c,teamPosition=r,teamId=team,kills=8 if i==0 else 6,deaths=2 if i==0 else 1,assists=6 if i==0 else 4) for i,(c,r,team) in enumerate(cs)]
    ps[0].update(puuid='self',riotIdGameName='Test',riotIdTagline='EUW',win=True,visionScore=17,totalDamageDealtToChampions=13120,totalMinionsKilled=140,neutralMinionsKilled=10)
    return dict(metadata={'matchId':'EUW1_123456'},info=dict(gameEndTimestamp=t,gameDuration=1500,queueId=420,participants=ps))

def profile_state():
    t=(int(time.time()//3600)-2)*3600000+23456
    rank=lambda lp:dict(rank='Gold',div='IV',lp=lp)
    game=dict(id=1,ts=t,date='Dec 24',role='Top',result='win',champion='Garen',matchup='Darius',k=5,d=1,a=3,tiltNote=0,vs=0,dmg=0,csm=0,lpChange=24,rankBefore=rank(10),rankAfter=rank(31),comment='Avant',draft='')
    p1=dict(id='p_test1',setup=dict(name='Test#EUW',queue='Solo/Duo',initialRank=rank(10)),currentRank=rank(31),games=[game],lpAdjustments=[dict(id=11,ts=t+3000,delta=-3,reason='dodge',rankBefore=rank(34),rankAfter=rank(31))])
    p2=dict(id='p_test2',setup=dict(name='Deux#EUW',queue='Solo/Duo',initialRank=rank(0)),currentRank=rank(0),games=[])
    return dict(profiles=[p1,p2],activeProfileId=p1['id'],filter='all',formResult='win')

class E2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw=sync_playwright().start()
        cls.browser=cls.pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--disable-dev-shm-usage','--disable-gpu'])
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.pw.stop()
    def setUp(self):
        self.context=self.browser.new_context(viewport=dict(width=1280,height=900),accept_downloads=True)
        self.addCleanup(self.context.close)
        self.page=self.context.new_page(); self.page.set_default_timeout(5000)
        self.dialogs=[]; self.errors=[];self.api=[];self.raw=match()
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        def dialog(d):
            self.dialogs.append(d.message)
            d.accept()
        self.page.on('dialog',dialog)
        def routed(r):
            u=urlsplit(r.request.url)
            if u.netloc=='minary.test':
                if u.path=='/api/matches':
                    self.api.append((r.request.method,r.request.post_data_json,r.request.headers.get('authorization')))
                    r.fulfill(json={'matches':[self.raw,self.raw],'puuid':'self'})
                elif u.path=='/':r.fulfill(path=ROOT/'index.html',content_type='text/html; charset=utf-8')
                elif u.path.count('/')==1 and u.path.endswith(('.css','.js')) and (ROOT/u.path[1:]).is_file():r.fulfill(path=ROOT/u.path[1:])
                else:r.fulfill(status=404,body='')
            elif r.request.resource_type=='image':r.fulfill(content_type='image/png',body=PIXEL)
            elif u.path.endswith('versions.json'):r.fulfill(json=['14.8.1'])
            elif u.path.endswith('champion.json'):r.fulfill(json={'data':{c:{'id':c,'name':c,'image':{'full':c+'.png'}} for c in ('Garen','Ahri','Darius')}})
            else:r.fulfill(body='')
        self.context.route('**/*',routed)
        self.page.goto(ORIGIN,wait_until='domcontentloaded')
        self.page.locator('#s-name').fill('Test#EUW')
        self.page.locator('#account-modal button[onclick="saveNewProfile()"]').click()
        self.page.wait_for_function('ap()?.setup.name==="Test#EUW"')
    def tearDown(self):
        self.assertEqual(self.errors,[])
    def add_tab(self):
        self.page.locator(".sub-nav-item[onclick*=\"'add'\"]").click()
    def restore(self,data):
        self.page.locator('#import-file').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
        self.page.wait_for_function('ap()?.id==="p_test1"')
    def test_mobile_express_and_indexeddb(self):
        self.page.set_viewport_size(dict(width=390,height=844));self.add_tab()
        self.page.fill('#f-champ','Garen'); self.page.fill('#v2-kda','8/2/6');self.page.fill('#v2-team','25/18/42')
        self.assertEqual([self.page.input_value('#f-'+k) for k in ('k','d','a')],['8','2','6'])
        self.page.fill('#f-lp','25');self.page.locator('button[onclick="addGame(true)"]').click()
        self.page.wait_for_function('ap().games.length===1')
        self.assertEqual(self.page.evaluate('ap().games[0].kp'),56)
        self.assertEqual(self.page.evaluate('ap().games[0].lpChange'),25)
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),391)
        self.page.reload(wait_until='domcontentloaded')
        self.page.wait_for_function('ap()?.games?.length===1')
        self.assertEqual(self.page.evaluate('ap().games[0].champion'),'Garen')
        expect(self.page.locator('#match-history-list .icon-edit-btn').first).to_be_visible()
    def test_riot_review_dedup_and_lp(self):
        self.add_tab();self.page.fill('#v2-riot','Test#EUW')
        self.page.fill('#v3-access','fixture-only');self.page.click('#v2-sync')
        self.page.locator('.v2-match').first.wait_for()
        self.assertEqual(self.api[0],('POST',{'riotId':'Test#EUW','region':'euw'},'Bearer fixture-only'))
        self.assertEqual(self.page.locator('.v2-match').count(),1)
        self.page.click('.v2-match')
        self.assertEqual(self.page.input_value('#f-champ'),'Garen');self.assertEqual(self.page.input_value('#f-vs'),'Darius')
        self.assertEqual(self.page.input_value('#f-csm'),'6');self.assertEqual(self.page.input_value('#f-dmg'),'13.1')
        self.assertEqual(self.page.input_value('#f-lp'),'')
        self.page.locator('button[onclick="addGame(true)"]').click()
        self.assertEqual(self.page.evaluate('gg().length'),0)
        self.page.fill('#f-lp','0');self.page.locator('button[onclick="addGame(true)"]').click()
        self.page.wait_for_function('gg().length===1')
        self.assertEqual(self.page.evaluate('gg()[0].lpChange'),0)
        self.assertEqual(self.page.evaluate('gg()[0].riotMatchId'),'EUW1_123456')
        self.assertNotIn('fixture-only',self.page.evaluate('JSON.stringify(S)'))
        expect(self.page.locator('.v2-match')).to_be_disabled()
    def test_restore_edit_note_preserves_ledger(self):
        data=profile_state();self.restore(data)
        self.assertEqual(self.page.evaluate('S.profiles.length'),2)
        self.page.locator('#match-history-list .icon-edit-btn').first.click()
        self.page.fill('#e-comment','Après review');self.page.locator('#edit-modal button[onclick="saveEdit()"]').click()
        self.page.wait_for_function("gg()[0].comment==='Après review'")
        self.assertEqual(self.page.evaluate('ap().currentRank.lp'),31)
        self.assertEqual(self.page.evaluate('gg()[0].rankAfter.lp'),31)
        self.assertEqual(self.page.evaluate('gg()[0].ts'),data['profiles'][0]['games'][0]['ts'])
        for key in ('tiltNote','vs','dmg','csm'):self.assertEqual(self.page.evaluate('gg()[0].'+key),0,key)
        self.page.reload(wait_until='domcontentloaded');self.page.wait_for_function('ap()?.id==="p_test1"')
        self.assertEqual(self.page.evaluate('gg()[0].comment'),'Après review')
        self.assertEqual(self.page.evaluate('S.profiles[1].games.length'),0)
    def test_invalid_restore_and_previous_backup(self):
        old=self.page.evaluate('ap().id')
        self.restore(profile_state())
        self.assertEqual(self.page.evaluate('async()=> (await integrityDB.read(true)).profiles[0].id'),old)
        self.dialogs.clear()
        self.page.locator('#import-file').set_input_files(dict(name='invalide.json',mimeType='application/json',buffer=b'{"profiles":[null]}'))
        self.page.wait_for_function('!integrityBusy')
        self.assertEqual(self.page.evaluate('ap().id'),'p_test1')
        self.assertEqual(self.page.evaluate('async()=> (await integrityDB.read()).activeProfileId'),'p_test1')
        self.assertEqual(self.page.evaluate('async()=> (await integrityDB.read(true)).profiles[0].id'),old)
        # Reverting from a checkpoint must be explicit, not performed during an invalid restore.
        self.assertTrue(any('impossible' in s.lower() for s in self.dialogs))
    def test_storage_write_fails_preserving_input(self):
        self.add_tab()
        self.page.fill('#f-champ','Garen'); self.page.fill('#v2-kda','8/2/6');self.page.fill('#f-lp','25')
        before=self.page.evaluate('JSON.stringify(ap().currentRank)')
        self.page.evaluate("()=>{integrityDB.write=()=>Promise.reject(new Error('Quota fictif'));}")
        self.page.locator('button[onclick="addGame(true)"]').click()
        self.page.wait_for_function('!integrityBusy')
        self.assertEqual(self.page.evaluate('gg().length'),0)
        self.assertEqual(self.page.evaluate('JSON.stringify(ap().currentRank)'),before)
        self.assertEqual(self.page.input_value('#v2-kda'),'8/2/6')
        self.assertEqual(self.page.input_value('#f-lp'),'25')
        self.assertTrue(any('Quota fictif' in s for s in self.dialogs))
    def test_json_file_offline(self):
        self.add_tab();self.page.fill('#v2-riot','Test#EUW')
        self.page.locator('#v2-import').set_input_files(dict(name='match.json',mimeType='application/json',buffer=json.dumps(self.raw).encode()))
        self.page.locator('.v2-match').first.click();self.assertEqual(self.page.input_value('#f-champ'),'Garen')
        self.assertEqual(self.api,[])
if __name__=='__main__':unittest.main(verbosity=2)
