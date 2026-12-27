// server/app.ts
import express from "express";

// server/firebase.ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
function verifier(projectId) {
  const name = "minary-" + projectId;
  const app = getApps().find((x) => x.name === name) ?? initializeApp({ projectId }, name);
  const auth = getAuth(app);
  return (token) => auth.verifyIdToken(token);
}
function firebaseAccess(app, env) {
  const projectId = env.FIREBASE_PROJECT_ID?.trim() ?? "";
  const apiKey = env.FIREBASE_WEB_API_KEY?.trim() ?? "";
  const allowed = env.FIREBASE_ALLOWED_UID ?? "";
  const riot = env.RIOT_API_KEY?.trim();
  const firebase = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) && /^AIza[\w-]{30,50}$/.test(apiKey) && apiKey !== riot ? { projectId, apiKey, authDomain: projectId + ".firebaseapp.com" } : void 0;
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const configured = !!(firebase && riot && /^[A-Za-z0-9_-]{1,128}$/.test(allowed) && !emulator);
  const verify = configured ? verifier(projectId) : void 0;
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/api/status", (_req, res) => {
    res.json({ configured, firebase });
  });
  const protect = requireGoogleUid(allowed, verify);
  app.post("/api/status", protect, (_req, res) => {
    res.json({ authorized: true });
  });
  return protect;
}
function requireGoogleUid(allowed, verify) {
  return async (req, res, next) => {
    if (!verify) {
      res.status(503).json({ error: "Acc\xE8s Riot non configur\xE9. Le journal local reste disponible." });
      return;
    }
    const header = req.get("Authorization") ?? "";
    const match2 = /^Bearer ([^\s,]{1,8192})$/i.exec(header);
    if (!match2) {
      res.status(401).json({ error: "Connexion Google requise." });
      return;
    }
    let identity;
    try {
      identity = await verify(match2[1]);
    } catch {
      res.status(401).json({ error: "Session Firebase expir\xE9e ou invalide." });
      return;
    }
    if (identity.uid !== allowed || identity.firebase?.sign_in_provider !== "google.com" || identity.firebase.tenant) {
      res.status(403).json({ error: "Ce compte Google n\u2019est pas autoris\xE9." });
      return;
    }
    next();
  };
}

// server/riot.ts
import { z as z2 } from "zod";

// src/model.ts
import { z } from "zod";
var queues = {
  "420": "Solo/Duo",
  "440": "Flex",
  "400": "Draft",
  "490": "Partie rapide",
  "450": "ARAM",
  "700": "Clash"
};
var isRanked = (q) => q === "420" || q === "440";
var regions = {
  EUW1: "europe",
  EUN1: "europe",
  TR1: "europe",
  RU: "europe",
  ME1: "europe",
  NA1: "americas",
  BR1: "americas",
  LA1: "americas",
  LA2: "americas",
  KR: "asia",
  JP1: "asia",
  OC1: "sea",
  SG2: "sea",
  TW2: "sea",
  VN2: "sea"
};
var roles = ["Top", "Jungle", "Mid", "ADC", "Support", "Inconnu"];
var tiers = [
  "Fer",
  "Bronze",
  "Argent",
  "Or",
  "Platine",
  "\xC9meraude",
  "Diamant",
  "Master",
  "Grandmaster",
  "Challenger"
];
var divisions = ["IV", "III", "II", "I"];
var tierKeys = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER"
];
var goals = ["Rang", "LP", "CS/min", "KDA", "Vision", "Winrate", "Parties", "Tilt max"];
var defaultTags = [
  "Bonne lane",
  "Mauvais positionnement",
  "Bon farm",
  "Mauvaise macro",
  "Bon teamfight",
  "Mauvais focus",
  "Fatigue",
  "Bonne vision",
  "Erreur de draft",
  "Comeback",
  "Concentr\xE9"
];
var num = z.number();
var str = z.string();
var opt = num.optional();
var nat = num.int().nonnegative();
var count = nat.optional();
var timestamp = nat.max(864e13);
var queueSchema = z.enum(Object.keys(queues));
var regionSchema = z.enum(Object.keys(regions));
var rankSchema = z.object({ tier: z.enum(tiers), div: z.enum(divisions), lp: nat });
var sampleSchema = rankSchema.extend({
  queue: queueSchema,
  ts: timestamp,
  source: z.enum(["Riot", "Manuel", "Ajustement"]),
  reason: str.optional(),
  wins: count,
  losses: count,
  head: str.optional(),
  delta: opt
});
var img = str.regex(/^data:image\/(?:png|webp|jpeg|jpg|gif);base64,[A-Za-z0-9+/=\s]+$/i).optional();
var playerSchema = z.object({
  champion: str.max(80),
  team: nat,
  self: z.boolean(),
  role: z.enum(roles),
  k: nat,
  d: nat,
  a: nat,
  cs: count,
  vision: count,
  damage: count,
  gold: count,
  items: z.array(nat).max(7),
  spells: z.array(nat).max(2),
  runes: z.array(nat).max(12)
});
var rosterSchema = z.array(playerSchema).min(1).max(20);
var timelineSchema = z.object({
  frames: z.array(z.object({ minute: nat, allyGold: nat, enemyGold: nat, cs: count, opponentCs: count })).max(240),
  events: z.array(z.object({ minute: nat, type: str.max(40), item: count, label: str.max(100) })).max(500)
});
var detailSchema = z.object({ roster: rosterSchema, timeline: timelineSchema.optional() });
var gameSchema = z.object({
  id: str,
  ts: timestamp,
  queue: queueSchema,
  matchId: str.optional(),
  champion: str.trim().min(1),
  result: z.enum(["win", "loss", "remake"]),
  role: z.enum(roles),
  matchup: str.optional(),
  champion2: str.optional(),
  matchup2: str.optional(),
  duration: count,
  k: count,
  d: count,
  a: count,
  tk: count,
  td: count,
  ta: count,
  cs: count,
  csm: opt,
  vision: count,
  dmg: opt,
  gold: count,
  roster: rosterSchema.optional(),
  items: z.array(nat).optional(),
  spells: z.array(nat).optional(),
  runes: z.array(nat).optional(),
  lp: num.int().optional(),
  estimated: z.boolean().optional(),
  placement: nat.min(1).max(10).optional(),
  note: nat.min(1).max(10).optional(),
  tilt: nat.max(10).optional(),
  tags: z.array(str).default([]),
  comment: str.optional(),
  draft: str.optional(),
  screenshot: img,
  reviewed: z.boolean().default(false)
});
var goalSchema = z.object({
  queue: queueSchema,
  metric: z.enum(goals),
  target: num.nonnegative(),
  rank: rankSchema.optional()
});
var profileSchema = z.object({
  id: str,
  name: str.trim().min(1),
  queue: queueSchema.default("420"),
  region: regionSchema.default("EUW1"),
  riot: str.default(""),
  tag: str.default(""),
  auto: z.boolean().default(false),
  days: nat.min(1).max(365).default(30),
  puuid: str.optional(),
  season: str.default(""),
  avatar: img,
  banner: img,
  tiltLimit: nat.max(10).default(7),
  lossLimit: nat.default(3),
  games: z.array(gameSchema).default([]),
  samples: z.array(sampleSchema).default([]),
  ignored: z.array(str).default([]),
  synced: z.partialRecord(queueSchema, timestamp).default({}),
  tags: z.array(str).default(defaultTags),
  goals: z.array(goalSchema).default([]),
  counters: z.record(str, z.array(str)).default({}),
  links: z.array(z.object({ name: str, url: z.url({ protocol: /^https?$/ }) })).default([]),
  history: z.array(rankSchema.extend({ season: str })).default([])
});
var stateSchema = z.object({
  version: z.literal(1),
  active: str,
  profiles: z.array(profileSchema).min(1)
});

// server/riot.ts
var requestSchema = z2.object({
  name: z2.string().trim().min(1).max(32).regex(/^[\p{L}\p{M}\p{N} _.·-]+$/u).refine((n2) => ![".", ".."].includes(n2)),
  tag: z2.string().trim().regex(/^[\p{L}\p{N}]{1,10}$/u),
  region: regionSchema,
  queue: queueSchema,
  since: z2.number().int().nonnegative(),
  known: z2.array(z2.string().max(64)).max(5e3)
}).strict();
var n = z2.number();
var s = z2.string();
var participant = z2.object({
  puuid: s,
  participantId: n.optional(),
  championName: s,
  teamId: n,
  teamPosition: s.optional(),
  win: z2.boolean(),
  gameEndedInEarlySurrender: z2.boolean().optional(),
  kills: n,
  assists: n,
  deaths: n,
  totalMinionsKilled: n.optional(),
  neutralMinionsKilled: n.optional(),
  visionScore: n.optional(),
  totalDamageDealtToChampions: n.optional(),
  goldEarned: n.optional(),
  summoner1Id: n.optional(),
  summoner2Id: n.optional(),
  perks: z2.object({
    styles: z2.array(z2.object({ selections: z2.array(z2.object({ perk: n })) })),
    statPerks: z2.record(s, n).optional()
  }).optional()
}).catchall(z2.unknown());
var match = z2.object({
  metadata: z2.object({ matchId: s }),
  info: z2.object({
    gameStartTimestamp: n,
    gameDuration: n,
    queueId: n,
    participants: z2.array(participant)
  })
});
var positions = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Support"
};
function gear(p) {
  return {
    items: Array.from({ length: 7 }, (_, i) => p["item" + i]).filter(
      (v) => typeof v === "number" && Number.isInteger(v) && v > 0
    ),
    spells: [p.summoner1Id, p.summoner2Id].filter((v) => typeof v === "number" && v > 0),
    runes: p.perks ? [
      ...p.perks.styles.flatMap((st) => st.selections.map((x) => x.perk)),
      ...Object.values(p.perks.statPerks ?? {})
    ] : []
  };
}
function roster(participants, puuid) {
  return participants.map((p) => ({
    champion: p.championName,
    team: p.teamId,
    self: p.puuid === puuid,
    role: positions[p.teamPosition ?? ""] ?? "Inconnu",
    k: p.kills,
    d: p.deaths,
    a: p.assists,
    cs: p.totalMinionsKilled == null ? void 0 : p.totalMinionsKilled + (p.neutralMinionsKilled ?? 0),
    vision: p.visionScore,
    damage: p.totalDamageDealtToChampions,
    gold: p.goldEarned,
    ...gear(p)
  }));
}
var detailRequestSchema = requestSchema.pick({ name: true, tag: true, region: true }).extend({
  matchId: z2.string().regex(/^[A-Z0-9]{2,6}_\d{1,20}$/),
  timeline: z2.boolean().default(false)
}).strict();
function normalizeTimeline(raw, participants, puuid) {
  const stat = z2.object({ totalGold: n, minionsKilled: n.optional(), jungleMinionsKilled: n.optional() });
  const frames = z2.object({
    info: z2.object({
      frames: z2.array(
        z2.object({
          timestamp: n,
          participantFrames: z2.record(s, stat),
          events: z2.array(
            z2.object({
              timestamp: n,
              type: s,
              participantId: n.optional(),
              killerId: n.optional(),
              victimId: n.optional(),
              itemId: n.optional(),
              monsterType: s.optional(),
              buildingType: s.optional()
            })
          ).default([])
        })
      ).max(240)
    })
  }).parse(raw).info.frames;
  const me = participants.find((p) => p.puuid === puuid);
  if (!me?.participantId) throw Error("participant");
  const enemy = me.teamPosition && me.teamPosition !== "" ? participants.find((p) => p.teamId !== me.teamId && p.teamPosition === me.teamPosition) : void 0;
  const cs = (x) => x?.minionsKilled == null ? void 0 : x.minionsKilled + (x.jungleMinionsKilled ?? 0);
  return {
    frames: frames.map((f) => ({
      minute: Math.floor(f.timestamp / 6e4),
      allyGold: participants.filter((p) => p.teamId === me.teamId).reduce((a, p) => a + (f.participantFrames[String(p.participantId)]?.totalGold ?? 0), 0),
      enemyGold: participants.filter((p) => p.teamId !== me.teamId).reduce((a, p) => a + (f.participantFrames[String(p.participantId)]?.totalGold ?? 0), 0),
      cs: cs(f.participantFrames[String(me.participantId)]),
      opponentCs: cs(f.participantFrames[String(enemy?.participantId)])
    })),
    events: frames.flatMap((f) => f.events).filter(
      (e) => e.type === "ITEM_PURCHASED" && e.participantId === me.participantId || e.type === "CHAMPION_KILL" && (e.killerId === me.participantId || e.victimId === me.participantId) || e.type === "ELITE_MONSTER_KILL" || e.type === "BUILDING_KILL"
    ).slice(0, 500).map((e) => ({
      minute: Math.floor(e.timestamp / 6e4),
      type: e.type,
      item: e.itemId,
      label: e.type === "ITEM_PURCHASED" ? "Achat" : e.type === "CHAMPION_KILL" ? e.killerId === me.participantId ? "\xC9limination" : "Mort" : e.monsterType ?? e.buildingType ?? "Objectif"
    }))
  };
}
function normalize(raw, puuid) {
  const {
    metadata: { matchId },
    info: { gameStartTimestamp, gameDuration, queueId, participants }
  } = match.parse(raw);
  const me = participants.find((i) => i.puuid === puuid);
  if (!me) throw Error("participant");
  const team = participants.filter((i) => i.teamId === me.teamId);
  const sum = (field) => team.reduce((v, p) => v + p[field], 0);
  const pick = (pos, ally = false) => pos && positions[pos] ? participants.find((i) => i.teamPosition === pos && i.teamId === me.teamId === ally)?.championName : void 0;
  const duo = me.teamPosition === "BOTTOM" ? "UTILITY" : me.teamPosition === "UTILITY" ? "BOTTOM" : void 0;
  const remake = gameDuration < 300 && participants.some((p) => p.gameEndedInEarlySurrender);
  return gameSchema.parse({
    id: matchId,
    matchId,
    queue: String(queueId),
    ts: gameStartTimestamp,
    duration: Math.round(gameDuration),
    result: remake ? "remake" : me.win ? "win" : "loss",
    lp: remake ? 0 : void 0,
    champion: me.championName,
    role: positions[me.teamPosition ?? ""] ?? "Inconnu",
    matchup: pick(me.teamPosition),
    champion2: pick(duo, true),
    matchup2: pick(duo),
    k: me.kills,
    d: me.deaths,
    a: me.assists,
    tk: sum("kills"),
    td: sum("deaths"),
    ta: sum("assists"),
    vision: me.visionScore,
    dmg: me.totalDamageDealtToChampions == null ? void 0 : me.totalDamageDealtToChampions / 1e3,
    gold: me.goldEarned,
    cs: me.totalMinionsKilled == null ? void 0 : me.totalMinionsKilled + (me.neutralMinionsKilled ?? 0),
    roster: roster(participants, puuid),
    ...gear(me)
  });
}
var ApiError = class extends Error {
  status;
  retry;
  constructor(status, message, retry) {
    super(message);
    this.status = status;
    this.retry = retry;
  }
};
var entry = z2.object({ queueType: s, tier: s, rank: s, leaguePoints: n, wins: n, losses: n });
function riotClient(key, call = fetch) {
  const cache = /* @__PURE__ */ new Map();
  let blocked = 0;
  const times = [];
  async function get(host, path, ttl = 0) {
    const url = "https://" + host + ".api.riotgames.com" + path;
    const now = Date.now(), hit = cache.get(url);
    if (hit && hit.expires > now) return hit.value;
    while (times.length && times[0] <= now - 12e4) times.shift();
    if (times.length >= 90) blocked = Math.max(blocked, times[0] + 12e4);
    if (times.length >= 16) blocked = Math.max(blocked, times[times.length - 16] + 1e3);
    if (now < blocked)
      throw new ApiError(429, "Limite de synchronisation.", Math.ceil((blocked - now) / 1e3));
    times.push(now);
    const r = await call(url, {
      headers: { "X-Riot-Token": key },
      redirect: "error",
      signal: AbortSignal.timeout(1e4)
    });
    if (r.status === 429) {
      const sec = Math.max(1, Number(r.headers.get("Retry-After")) || 120);
      blocked = Date.now() + sec * 1e3;
      throw new ApiError(429, "Quota Riot atteint.", sec);
    }
    if ([401, 403].includes(r.status))
      throw new ApiError(502, "Cl\xE9 Riot refus\xE9e ou expir\xE9e. V\xE9rifie le serveur.");
    if (r.status === 404)
      throw new ApiError(404, "Compte ou partie introuvable. V\xE9rifie le Riot ID et la r\xE9gion.");
    if (!r.ok) throw new ApiError(502, "Riot indisponible. R\xE9essaie plus tard.");
    const value = await r.json();
    if (ttl) {
      if (cache.size >= 160) cache.delete(cache.keys().next().value);
      cache.set(url, { value, expires: now + ttl });
    }
    return value;
  }
  const sync = async ({
    name,
    tag,
    region,
    queue,
    known,
    since
  }) => {
    const host = regions[region], platform = region.toLowerCase(), enc = encodeURIComponent;
    const { puuid } = z2.object({ puuid: s.regex(/^[\w-]+$/) }).parse(
      await get(
        host === "sea" ? "asia" : host,
        "/riot/account/v1/accounts/by-riot-id/" + enc(name) + "/" + enc(tag),
        6e5
      )
    );
    const start = Math.floor(Math.max(since, Date.now() - 365 * 864e5) / 1e3);
    const ids = [];
    for (let page = 0; page < 10; page++) {
      const batch = z2.array(s.regex(/^[\w-]+$/)).parse(
        await get(
          host,
          "/lol/match/v5/matches/by-puuid/" + puuid + "/ids?queue=" + queue + "&startTime=" + start + "&start=" + page * 100 + "&count=100",
          3e3
        )
      );
      ids.push(...batch);
      if (batch.length < 100) break;
      if (page === 9) throw new ApiError(400, "Trop de parties. R\xE9duis la p\xE9riode.");
    }
    const seen = new Set(known), missing = [...new Set(ids)].filter((id) => !seen.has(id));
    const games = [];
    const more = missing.length > 8;
    for (const id of missing.slice(0, 8)) {
      const g = normalize(await get(host, "/lol/match/v5/matches/" + id, 36e5), puuid);
      if (g.queue !== queue || g.matchId !== id) throw Error("match");
      games.push(g);
    }
    const data = { puuid, games, ids, more, ts: Date.now() };
    if (!more && isRanked(queue)) {
      const league = entry.array().parse(await get(platform, "/lol/league/v4/entries/by-puuid/" + puuid));
      const row = league.find(
        (l) => l.queueType === (queue === "420" ? "RANKED_SOLO_5x5" : "RANKED_FLEX_SR")
      );
      if (row)
        data.sample = sampleSchema.parse({
          queue,
          ts: data.ts,
          source: "Riot",
          tier: tiers[tierKeys.indexOf(row.tier)],
          div: row.rank,
          lp: row.leaguePoints,
          wins: row.wins,
          losses: row.losses,
          head: ids[0]
        });
    }
    return data;
  };
  async function detail({
    name,
    tag,
    region,
    matchId,
    timeline
  }) {
    const host = regions[region];
    if (!matchId.startsWith(region + "_")) throw new ApiError(400, "Partie incompatible avec la r\xE9gion.");
    const { puuid } = z2.object({ puuid: s.regex(/^[\w-]+$/) }).parse(
      await get(
        host === "sea" ? "asia" : host,
        "/riot/account/v1/accounts/by-riot-id/" + encodeURIComponent(name) + "/" + encodeURIComponent(tag),
        6e5
      )
    );
    const raw = match.parse(await get(host, "/lol/match/v5/matches/" + matchId, 36e5));
    if (raw.metadata.matchId !== matchId || !raw.info.participants.some((p) => p.puuid === puuid))
      throw new ApiError(404, "Cette partie ne correspond pas au compte Riot.");
    const players = roster(raw.info.participants, puuid);
    const result = timeline ? normalizeTimeline(
      await get(host, "/lol/match/v5/matches/" + matchId + "/timeline", 36e5),
      raw.info.participants,
      puuid
    ) : void 0;
    return detailSchema.parse({ roster: players, timeline: result });
  }
  return Object.assign(sync, { detail });
}

// server/app.ts
function api(env, call = fetch) {
  const app = express();
  const key = env.RIOT_API_KEY?.trim() || "";
  const sync = riotClient(key, call);
  let busy = false, windowStart = 0, requests = 0;
  app.disable("x-powered-by");
  const protect = firebaseAccess(app, env);
  app.use(["/api/sync", "/api/detail"], protect, (_req, res, next) => {
    if (Date.now() - windowStart > 6e4) {
      windowStart = Date.now();
      requests = 0;
    }
    if (++requests > 24) {
      res.set("Retry-After", "60");
      res.status(429).json({ error: "Trop de demandes." });
      return;
    }
    next();
  });
  app.post(
    "/api/sync",
    (_req, res, next) => {
      const started = Date.now();
      res.on("finish", () => {
        if (env.VERCEL === "1")
          console.info(
            JSON.stringify({
              event: "minary_sync",
              status: res.statusCode,
              durationMs: Date.now() - started,
              imported: res.locals.imported,
              more: res.locals.more
            })
          );
      });
      next();
    },
    express.json({ limit: "192kb" }),
    async (req, res) => {
      const fail = (status, error) => {
        res.status(status).json({ error });
      };
      const input = requestSchema.safeParse(req.body);
      if (!input.success) return fail(400, "V\xE9rifie le nom, le tag et la r\xE9gion.");
      if (busy) return fail(409, "Une synchronisation est d\xE9j\xE0 en cours.");
      busy = true;
      try {
        const data = await sync(input.data);
        res.locals.imported = data.games.length;
        res.locals.more = data.more;
        res.json(data);
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.retry) res.set("Retry-After", String(e.retry));
          fail(e.status, e.message);
        } else fail(502, "Connexion ou r\xE9ponse Riot invalide. R\xE9essaie plus tard.");
      } finally {
        busy = false;
      }
    }
  );
  app.post("/api/detail", express.json({ limit: "4kb" }), async (req, res) => {
    const fail = (status, error) => res.status(status).json({ error });
    const input = detailRequestSchema.safeParse(req.body);
    if (!input.success) return fail(400, "Compte ou partie invalide.");
    if (busy) return fail(409, "Une requ\xEAte Riot est d\xE9j\xE0 en cours.");
    busy = true;
    try {
      res.json(await sync.detail(input.data));
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.retry) res.set("Retry-After", String(e.retry));
        fail(e.status, e.message);
      } else fail(502, "D\xE9tails Riot indisponibles. R\xE9essaie plus tard.");
    } finally {
      busy = false;
    }
  });
  const invalid = (_err, _req, res, _next) => {
    res.status(400).json({ error: "Requ\xEAte invalide." });
  };
  app.use(invalid);
  return app;
}
export {
  api
};
