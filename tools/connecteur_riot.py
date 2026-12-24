#!/usr/bin/env python3
"""Connecteur local Minary. Python 3 standard library only."""
import getpass
import json
import os
import time
import webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

PORT = 8765
REGIONS = {"euw":"europe", "eune":"europe", "na":"americas", "br":"americas", "kr":"asia", "jp":"asia", "oce":"sea"}
KEY = ""
CACHE = {}

class RiotFailure(Exception): pass

def riot_json(route, path):
    request = Request(f"https://{route}.api.riotgames.com{path}", headers={"X-Riot-Token": KEY, "Accept": "application/json"})
    try:
        with urlopen(request, timeout=15) as result:
            return json.load(result)
    except HTTPError as exc:
        if exc.code in (401, 403): raise RiotFailure("Clé Riot refusée ou expirée. Relance le connecteur avec une clé valide.") from None
        if exc.code == 404: raise RiotFailure("Compte ou partie introuvable. Vérifie le Riot ID et le serveur.") from None
        if exc.code == 429: raise RiotFailure("Limite Riot atteinte. Réessaie plus tard.") from None
        raise RiotFailure(f"Riot API : HTTP {exc.code}.") from None
    except (URLError, TimeoutError, ValueError):
        raise RiotFailure("Impossible de joindre Riot. Vérifie ta connexion.") from None

def matches(riot_id, region):
    if not KEY: raise RiotFailure("Le connecteur a été lancé sans clé Riot.")
    if region not in REGIONS or riot_id.count("#") != 1 or len(riot_id) > 85:
        raise RiotFailure("Riot ID ou région invalide.")
    name, tag = (x.strip() for x in riot_id.split("#"))
    if not name or not tag: raise RiotFailure("Riot ID incomplet.")
    route = REGIONS[region]
    cache_id = (riot_id.lower(), region)
    if cache_id in CACHE and time.monotonic() - CACHE[cache_id][0] < 30:
        return CACHE[cache_id][1]
    account = riot_json(route, "/riot/account/v1/accounts/by-riot-id/" + quote(name, safe="") + "/" + quote(tag, safe=""))
    puuid = account.get("puuid")
    if not puuid: raise RiotFailure("Identifiant Riot absent.")
    ids = riot_json(route, "/lol/match/v5/matches/by-puuid/" + quote(puuid, safe="") + "/ids?type=ranked&start=0&count=10")
    data = []
    for mid in ids[:10]:
        if not isinstance(mid, str): continue
        raw = riot_json(route, "/lol/match/v5/matches/" + quote(mid, safe=""))
        # Minimize the payload: no player names, PUUID of others, chat or items.
        info = raw.get("info", {})
        allowed = ("teamId","teamPosition","individualPosition","championName","win","gameEndedInEarlySurrender","kills","deaths","assists","totalMinionsKilled","neutralMinionsKilled","visionScore","totalDamageDealtToChampions")
        part = []
        for p in info.get("participants", []):
            row = {k:p[k] for k in allowed if k in p}
            if p.get("puuid")==puuid: row["puuid"] = puuid
            part.append(row)
        data.append({"metadata":{"matchId":raw.get("metadata",{}).get("matchId",mid)}, "info":{**{k:info[k] for k in ("queueId","gameEndTimestamp","gameCreation","gameStartTimestamp","gameDuration") if k in info}, "participants":part}})
    result = {"puuid":puuid, "matches":data}
    if len(CACHE)>20: CACHE.clear()
    CACHE[cache_id] = (time.monotonic(),result)
    return result

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Avoid writing Riot IDs or query strings to logs.
        pass
    def respond(self, status, value, content_type="application/json; charset=utf-8"):
        payload = json.dumps(value,ensure_ascii=False).encode() if isinstance(value, dict) else value
        self.send_response(status)
        self.send_header("Content-Type",content_type)
        self.send_header("Content-Length",str(len(payload)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","no-referrer")
        self.end_headers()
        self.wfile.write(payload)
    def do_GET(self):
        if self.headers.get("Host") not in (f"127.0.0.1:{PORT}",f"localhost:{PORT}"):
            return self.respond(403,{"error":"Hôte non autorisé."})
        if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none"):
            return self.respond(403,{"error":"Origine non autorisée."})
        origin=self.headers.get("Origin")
        if origin and origin not in (f"http://127.0.0.1:{PORT}",f"http://localhost:{PORT}"):
            return self.respond(403,{"error":"Origine non autorisée."})
        try:
            u=urlparse(self.path)
            if u.path=="/":
                return self.respond(200,(Path(__file__).resolve().parent.parent/"index.html").read_bytes(),"text/html; charset=utf-8")
            if u.path=="/styles-v3.css":
                return self.respond(200,(Path(__file__).resolve().parent.parent/"styles-v3.css").read_bytes(),"text/css; charset=utf-8")
            if u.path=="/api/matches":
                q=parse_qs(u.query)
                return self.respond(200,matches(q.get("riotId",[""])[0],q.get("region",["euw"])[0]))
            return self.respond(404,{"error":"Page inconnue."})
        except RiotFailure as exc: return self.respond(400,{"error":str(exc)})
        except Exception: return self.respond(500,{"error":"Erreur du connecteur."})

def main():
    global KEY
    KEY = os.environ.get("RIOT_API_KEY", "").strip()
    if not KEY:
        KEY=getpass.getpass("Clé API Riot (entrée vide = mode manuel) : ").strip()
    server=ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
    print(f"Minary Tracker : http://127.0.0.1:{PORT} — garde cette fenêtre ouverte.")
    print("La clé reste uniquement en mémoire dans ce processus.")
    webbrowser.open(f"http://127.0.0.1:{PORT}")
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
if __name__=="__main__": main()
