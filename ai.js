// Myoct! RPCG - 4-Tier NPC AI & Deep RL Engine
// Tiers: easy / normal / rl (Linear TD) / apex (5,249-param MLP + 2-Ply Expectimax Counter-Play + League Self-Play)

window.MYOCT_AI = (function () {
  const DATA = window.MYOCT_DATA;
  const ENG = window.MYOCT_ENGINE;

  const STORAGE_KEY = "myoct_rl_online_v3";
  const LEGACY_STORAGE_KEY = "myoct_rl_online_v2";
  const SUPREME_STORAGE_KEY = "myoct_supreme_online_v2";
  const REPLAY_STORAGE_KEY = "myoct_human_replays_v1";
  const MAX_STORED_REPLAYS = 250;
  const FEATURE_DIM = 20;
  const MLP_IN = 64;
  const MLP_H1 = 80;
  const MLP_H2 = 40;
  const MLP_PARAM_COUNT = MLP_IN * MLP_H1 + MLP_H1 + MLP_H1 * MLP_H2 + MLP_H2 + MLP_H2 + 1; // 8,481

  // Expanded Deep MLP for 最上級 (Supreme): 64 -> 160 -> 112 -> 56 -> 1 (34,833 params)
  const DEEP_H1 = 160;
  const DEEP_H2 = 112;
  const DEEP_H3 = 56;
  const DEEP_PARAM_COUNT =
    MLP_IN * DEEP_H1 + DEEP_H1 +
    DEEP_H1 * DEEP_H2 + DEEP_H2 +
    DEEP_H2 * DEEP_H3 + DEEP_H3 +
    DEEP_H3 + 1; // 34,833 params!

  const PRIOR_FEATURE_WEIGHTS = [
    1.15,  // 0: myHpRatio
    -1.25, // 1: oppMinHpRatio
    0.85,  // 2: hpDiffNorm
    0.45,  // 3: maxHpDiffNorm
    0.42,  // 4: shieldDiffNorm
    0.55,  // 5: atkDiffNorm
    0.52,  // 6: defDiffNorm
    0.35,  // 7: spdDiffNorm
    0.38,  // 8: accDiffNorm
    0.34,  // 9: manaDiffNorm
    0.48,  // 10: myBuffScore
    -0.52, // 11: oppBuffScore
    -0.55, // 12: myDebuffScore
    0.58,  // 13: oppDebuffScore
    0.25,  // 14: readySkillsDiff
    0.35,  // 15: exiledDiff
    0.05,  // 16: turnNorm
    -0.75, // 17: aliveOppsNorm
    0.60,  // 18: myKillThreat
    0.0    // 19: bias
  ];

  // Deterministic PRNG for reproducible He initialization
  function createSeededRng(seed = 20261207) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function createFreshMlp(seed = 20261207) {
    const rnd = createSeededRng(seed);
    const gauss = () => {
      const u1 = Math.max(1e-7, rnd());
      const u2 = rnd();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };
    const scale1 = Math.sqrt(2 / MLP_IN) * 0.5;
    const scale2 = Math.sqrt(2 / MLP_H1) * 0.5;
    const scale3 = Math.sqrt(1 / MLP_H2) * 0.5;

    const w1 = new Array(MLP_H1 * MLP_IN);
    for (let i = 0; i < w1.length; i++) w1[i] = Math.round(gauss() * scale1 * 10000) / 10000;
    const b1 = new Array(MLP_H1).fill(0);

    const w2 = new Array(MLP_H2 * MLP_H1);
    for (let i = 0; i < w2.length; i++) w2[i] = Math.round(gauss() * scale2 * 10000) / 10000;
    const b2 = new Array(MLP_H2).fill(0);

    const w3 = new Array(MLP_H2);
    for (let i = 0; i < w3.length; i++) w3[i] = Math.round(gauss() * scale3 * 10000) / 10000;

    return {
      inDim: MLP_IN,
      h1: MLP_H1,
      h2: MLP_H2,
      mlpEpisodes: 0,
      w1,
      b1,
      w2,
      b2,
      w3,
      b3: 0
    };
  }

  function cloneMlp(m) {
    if (!m || !Array.isArray(m.w1)) return createFreshMlp();
    return {
      inDim: m.inDim || MLP_IN,
      h1: m.h1 || MLP_H1,
      h2: m.h2 || MLP_H2,
      mlpEpisodes: Number(m.mlpEpisodes) || 0,
      w1: [...m.w1],
      b1: [...m.b1],
      w2: [...m.w2],
      b2: [...m.b2],
      w3: [...m.w3],
      b3: Number(m.b3) || 0
    };
  }

  function isValidMlp(m) {
    return (
      m &&
      Array.isArray(m.w1) && m.w1.length === MLP_H1 * MLP_IN &&
      Array.isArray(m.b1) && m.b1.length === MLP_H1 &&
      Array.isArray(m.w2) && m.w2.length === MLP_H2 * MLP_H1 &&
      Array.isArray(m.b2) && m.b2.length === MLP_H2 &&
      Array.isArray(m.w3) && m.w3.length === MLP_H2
    );
  }

  function mlpForward(mlp, x) {
    const a1 = new Array(MLP_H1);
    const w1 = mlp.w1;
    const b1 = mlp.b1;
    for (let i = 0; i < MLP_H1; i++) {
      let sum = b1[i];
      const off = i * MLP_IN;
      for (let j = 0; j < MLP_IN; j++) sum += w1[off + j] * x[j];
      a1[i] = sum > 0 ? sum : 0.01 * sum; // LeakyReLU prevents dead neurons
    }

    const a2 = new Array(MLP_H2);
    const w2 = mlp.w2;
    const b2 = mlp.b2;
    for (let i = 0; i < MLP_H2; i++) {
      let sum = b2[i];
      const off = i * MLP_H1;
      for (let j = 0; j < MLP_H1; j++) sum += w2[off + j] * a1[j];
      a2[i] = sum > 0 ? sum : 0.01 * sum; // LeakyReLU
    }

    let z3 = mlp.b3;
    const w3 = mlp.w3;
    for (let i = 0; i < MLP_H2; i++) z3 += w3[i] * a2[i];
    const out = Math.tanh(z3);
    return { a1, a2, out };
  }

  function mlpBackprop(mlp, x, target, lr = 0.004) {
    const { a1, a2, out } = mlpForward(mlp, x);
    const err = clamp(target - out, -1.5, 1.5);
    const dZ3 = err * (1 - out * out); // tanh derivative
    const decay = 1 - 1e-4;

    const w3 = mlp.w3;
    const dA2 = new Array(MLP_H2);
    for (let i = 0; i < MLP_H2; i++) {
      dA2[i] = dZ3 * w3[i];
      w3[i] = clamp(w3[i] * decay + lr * dZ3 * a2[i], -3.0, 3.0);
    }
    mlp.b3 = clamp(mlp.b3 + lr * dZ3, -2.0, 2.0);

    const w2 = mlp.w2;
    const b2 = mlp.b2;
    const dA1 = new Array(MLP_H1).fill(0);
    for (let i = 0; i < MLP_H2; i++) {
      const slope2 = a2[i] > 0 ? 1.0 : 0.01;
      const dZ2 = clamp(dA2[i] * slope2, -1.0, 1.0);
      const off = i * MLP_H1;
      for (let j = 0; j < MLP_H1; j++) {
        dA1[j] += dZ2 * w2[off + j];
        w2[off + j] = clamp(w2[off + j] * decay + lr * dZ2 * a1[j], -3.0, 3.0);
      }
      b2[i] = clamp(b2[i] + lr * dZ2, -2.0, 2.0);
    }

    const w1 = mlp.w1;
    const b1 = mlp.b1;
    for (let i = 0; i < MLP_H1; i++) {
      const slope1 = a1[i] > 0 ? 1.0 : 0.01;
      const dZ1 = clamp(dA1[i] * slope1, -1.0, 1.0);
      const off = i * MLP_IN;
      for (let j = 0; j < MLP_IN; j++) {
        w1[off + j] = clamp(w1[off + j] * decay + lr * dZ1 * x[j], -3.0, 3.0);
      }
      b1[i] = clamp(b1[i] + lr * dZ1, -2.0, 2.0);
    }
  }

  function roundMlp(mlp) {
    if (!isValidMlp(mlp)) return createFreshMlp();
    const r4 = (v) => Math.round(v * 10000) / 10000;
    return {
      inDim: MLP_IN,
      h1: MLP_H1,
      h2: MLP_H2,
      mlpEpisodes: Number(mlp.mlpEpisodes) || 0,
      w1: mlp.w1.map(r4),
      b1: mlp.b1.map(r4),
      w2: mlp.w2.map(r4),
      b2: mlp.b2.map(r4),
      w3: mlp.w3.map(r4),
      b3: r4(mlp.b3 || 0)
    };
  }

  // --- Expanded Deep MLP (48 -> 128 -> 96 -> 48 -> 1 = 23,377 params, decay = 1e-6) ---

  function createFreshDeepMlp(seed = 20261208) {
    const rnd = createSeededRng(seed);
    const gauss = () => {
      const u1 = Math.max(1e-7, rnd());
      const u2 = rnd();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };
    const mk = (len, scale) => {
      const a = new Array(len);
      for (let i = 0; i < len; i++) a[i] = Math.round(gauss() * scale * 10000) / 10000;
      return a;
    };
    return {
      inDim: MLP_IN,
      h1: DEEP_H1,
      h2: DEEP_H2,
      h3: DEEP_H3,
      episodes: 0,
      w1: mk(DEEP_H1 * MLP_IN, Math.sqrt(2 / MLP_IN) * 0.55),
      b1: new Array(DEEP_H1).fill(0),
      w2: mk(DEEP_H2 * DEEP_H1, Math.sqrt(2 / DEEP_H1) * 0.55),
      b2: new Array(DEEP_H2).fill(0),
      w3: mk(DEEP_H3 * DEEP_H2, Math.sqrt(2 / DEEP_H2) * 0.55),
      b3: new Array(DEEP_H3).fill(0),
      w4: mk(DEEP_H3, Math.sqrt(1 / DEEP_H3) * 0.5),
      b4: 0
    };
  }

  function isValidDeepMlp(m) {
    return (
      m &&
      Array.isArray(m.w1) && m.w1.length === DEEP_H1 * MLP_IN &&
      Array.isArray(m.b1) && m.b1.length === DEEP_H1 &&
      Array.isArray(m.w2) && m.w2.length === DEEP_H2 * DEEP_H1 &&
      Array.isArray(m.b2) && m.b2.length === DEEP_H2 &&
      Array.isArray(m.w3) && m.w3.length === DEEP_H3 * DEEP_H2 &&
      Array.isArray(m.b3) && m.b3.length === DEEP_H3 &&
      Array.isArray(m.w4) && m.w4.length === DEEP_H3
    );
  }

  function cloneDeepMlp(m) {
    if (!isValidDeepMlp(m)) return createFreshDeepMlp();
    return {
      inDim: MLP_IN,
      h1: DEEP_H1,
      h2: DEEP_H2,
      h3: DEEP_H3,
      episodes: Number(m.episodes) || 0,
      w1: [...m.w1], b1: [...m.b1],
      w2: [...m.w2], b2: [...m.b2],
      w3: [...m.w3], b3: [...m.b3],
      w4: [...m.w4], b4: Number(m.b4) || 0
    };
  }

  function roundDeepMlp(m) {
    if (!isValidDeepMlp(m)) return createFreshDeepMlp();
    const r4 = (v) => Math.round(v * 10000) / 10000;
    return {
      inDim: MLP_IN,
      h1: DEEP_H1,
      h2: DEEP_H2,
      h3: DEEP_H3,
      episodes: Number(m.episodes) || 0,
      w1: m.w1.map(r4), b1: m.b1.map(r4),
      w2: m.w2.map(r4), b2: m.b2.map(r4),
      w3: m.w3.map(r4), b3: m.b3.map(r4),
      w4: m.w4.map(r4), b4: r4(m.b4 || 0)
    };
  }

  function deepMlpForward(m, x) {
    const a1 = new Array(DEEP_H1);
    for (let i = 0; i < DEEP_H1; i++) {
      let s = m.b1[i];
      const off = i * MLP_IN;
      for (let j = 0; j < MLP_IN; j++) s += m.w1[off + j] * x[j];
      a1[i] = s > 0 ? s : 0.01 * s; // LeakyReLU prevents dead neurons over 900k games!
    }
    const a2 = new Array(DEEP_H2);
    for (let i = 0; i < DEEP_H2; i++) {
      let s = m.b2[i];
      const off = i * DEEP_H1;
      for (let j = 0; j < DEEP_H1; j++) s += m.w2[off + j] * a1[j];
      a2[i] = s > 0 ? s : 0.01 * s;
    }
    const a3 = new Array(DEEP_H3);
    for (let i = 0; i < DEEP_H3; i++) {
      let s = m.b3[i];
      const off = i * DEEP_H2;
      for (let j = 0; j < DEEP_H2; j++) s += m.w3[off + j] * a2[j];
      a3[i] = s > 0 ? s : 0.01 * s;
    }
    let z4 = m.b4;
    for (let i = 0; i < DEEP_H3; i++) z4 += m.w4[i] * a3[i];
    return { a1, a2, a3, out: Math.tanh(z4) };
  }

  function deepMlpBackprop(m, x, target, lr = 0.0025) {
    const { a1, a2, a3, out } = deepMlpForward(m, x);
    const err = clamp(target - out, -1.5, 1.5);
    const dZ4 = err * (1 - out * out);
    const decay = 1 - 1e-6; // Ultra-gentle L2 decay so 900k games never shrink weights to zero!

    const dA3 = new Array(DEEP_H3);
    for (let i = 0; i < DEEP_H3; i++) {
      dA3[i] = dZ4 * m.w4[i];
      m.w4[i] = clamp(m.w4[i] * decay + lr * dZ4 * a3[i], -3.0, 3.0);
    }
    m.b4 = clamp(m.b4 + lr * dZ4, -2.0, 2.0);

    const dA2 = new Array(DEEP_H2).fill(0);
    for (let i = 0; i < DEEP_H3; i++) {
      const dZ3 = clamp(dA3[i] * (a3[i] > 0 ? 1 : 0.01), -1.0, 1.0);
      const off = i * DEEP_H2;
      for (let j = 0; j < DEEP_H2; j++) {
        dA2[j] += dZ3 * m.w3[off + j];
        m.w3[off + j] = clamp(m.w3[off + j] * decay + lr * dZ3 * a2[j], -3.0, 3.0);
      }
      m.b3[i] = clamp(m.b3[i] + lr * dZ3, -2.0, 2.0);
    }

    const dA1 = new Array(DEEP_H1).fill(0);
    for (let i = 0; i < DEEP_H2; i++) {
      const dZ2 = clamp(dA2[i] * (a2[i] > 0 ? 1 : 0.01), -1.0, 1.0);
      const off = i * DEEP_H1;
      for (let j = 0; j < DEEP_H1; j++) {
        dA1[j] += dZ2 * m.w2[off + j];
        m.w2[off + j] = clamp(m.w2[off + j] * decay + lr * dZ2 * a1[j], -3.0, 3.0);
      }
      m.b2[i] = clamp(m.b2[i] + lr * dZ2, -2.0, 2.0);
    }

    for (let i = 0; i < DEEP_H1; i++) {
      const dZ1 = clamp(dA1[i] * (a1[i] > 0 ? 1 : 0.01), -1.0, 1.0);
      const off = i * MLP_IN;
      for (let j = 0; j < MLP_IN; j++) {
        m.w1[off + j] = clamp(m.w1[off + j] * decay + lr * dZ1 * x[j], -3.0, 3.0);
      }
      m.b1[i] = clamp(m.b1[i] + lr * dZ1, -2.0, 2.0);
    }
  }

  let baseWeights = {
    version: 2,
    trainedEpisodes: 0,
    featureWeights: [...PRIOR_FEATURE_WEIGHTS],
    skillBias: {},
    jobBias: {},
    mlp: createFreshMlp()
  };

  let activeWeights = {
    version: 2,
    trainedEpisodes: 0,
    featureWeights: [...PRIOR_FEATURE_WEIGHTS],
    skillBias: {},
    jobBias: {},
    mlp: createFreshMlp()
  };

  let baseSupreme = {
    version: 3,
    deepMlp: createFreshDeepMlp()
  };
  let activeSupreme = {
    version: 3,
    deepMlp: createFreshDeepMlp()
  };

  let onlineStats = {
    onlineGames: 0,
    onlineWins: 0,
    leagueGames: 0
  };

  let npcDecks = [];
  let episodeTraces = {}; // npcIdx -> [{ phi20, phi48, skillId }]
  let episodeBuiltDecks = {}; // npcIdx -> { jobId, skills }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  async function init() {
    try {
      const res = await fetch("./npc_decks.json", { cache: "no-store" });
      if (res.ok) {
        const arr = await res.json();
        if (Array.isArray(arr)) npcDecks = arr;
      }
    } catch {}

    try {
      const res = await fetch("./ai_weights.json", { cache: "no-store" });
      if (res.ok) {
        const w = await res.json();
        if (w && Array.isArray(w.featureWeights) && w.featureWeights.length === FEATURE_DIM) {
          baseWeights = {
            version: w.version || 2,
            trainedEpisodes: Number(w.trainedEpisodes) || 0,
            featureWeights: w.featureWeights.map(Number),
            skillBias: { ...(w.skillBias || {}) },
            jobBias: { ...(w.jobBias || {}) },
            mlp: isValidMlp(w.mlp) ? cloneMlp(w.mlp) : createFreshMlp()
          };
        }
      }
    } catch {}

    try {
      const res = await fetch("./ai_weights_supreme.json", { cache: "no-store" });
      if (res.ok) {
        const sw = await res.json();
        if (sw && isValidDeepMlp(sw.deepMlp)) {
          baseSupreme = { version: sw.version || 3, deepMlp: cloneDeepMlp(sw.deepMlp) };
        }
      }
    } catch {}

    loadOnlineOverlay();
    return { decks: npcDecks.length, trainedEpisodes: baseWeights.trainedEpisodes, ...onlineStats };
  }

  function loadOnlineOverlay() {
    activeWeights = {
      version: 2,
      trainedEpisodes: baseWeights.trainedEpisodes,
      featureWeights: [...baseWeights.featureWeights],
      skillBias: { ...baseWeights.skillBias },
      jobBias: { ...(baseWeights.jobBias || {}) },
      mlp: cloneMlp(baseWeights.mlp)
    };
    activeSupreme = {
      version: 3,
      deepMlp: cloneDeepMlp(baseSupreme.deepMlp)
    };
    try {
      const sRaw = localStorage.getItem(SUPREME_STORAGE_KEY);
      if (sRaw) {
        const sSaved = JSON.parse(sRaw);
        if (sSaved && isValidDeepMlp(sSaved.deepMlp)) {
          activeSupreme.deepMlp = cloneDeepMlp(sSaved.deepMlp);
        }
      }
    } catch {}
    onlineStats = { onlineGames: 0, onlineWins: 0, leagueGames: 0 };
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.featureWeights) && saved.featureWeights.length === FEATURE_DIM) {
        activeWeights.featureWeights = saved.featureWeights.map(Number);
      }
      if (saved && saved.skillBias && typeof saved.skillBias === "object") {
        activeWeights.skillBias = { ...activeWeights.skillBias, ...saved.skillBias };
      }
      if (saved && saved.jobBias && typeof saved.jobBias === "object") {
        activeWeights.jobBias = { ...activeWeights.jobBias, ...saved.jobBias };
      }
      if (saved && isValidMlp(saved.mlp)) {
        activeWeights.mlp = cloneMlp(saved.mlp);
      }
      if (saved && saved.onlineStats) {
        onlineStats.onlineGames = Number(saved.onlineStats.onlineGames) || 0;
        onlineStats.onlineWins = Number(saved.onlineStats.onlineWins) || 0;
        onlineStats.leagueGames = Number(saved.onlineStats.leagueGames) || 0;
      }
    } catch {}
  }

  function saveOnlineOverlay() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 2,
          featureWeights: activeWeights.featureWeights,
          skillBias: activeWeights.skillBias,
          jobBias: activeWeights.jobBias,
          mlp: roundMlp(activeWeights.mlp),
          onlineStats
        })
      );
    } catch {}
    try {
      localStorage.setItem(
        SUPREME_STORAGE_KEY,
        JSON.stringify({ version: 3, deepMlp: roundDeepMlp(activeSupreme.deepMlp) })
      );
    } catch {}
  }

  function resetOnlineLearning() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      localStorage.removeItem(SUPREME_STORAGE_KEY);
    } catch {}
    loadOnlineOverlay();
  }

  function getNpcDecks(mode = null) {
    if (!mode) return [...npcDecks];
    if (mode === "lawless") return npcDecks.filter((d) => d.mode === "lawless");
    return npcDecks.filter((d) => d.mode === "free");
  }

  function getStats() {
    return {
      baseTrainedEpisodes: baseWeights.trainedEpisodes,
      mlpEpisodes: (activeWeights.mlp && activeWeights.mlp.mlpEpisodes) || 0,
      mlpParamCount: MLP_PARAM_COUNT,
      supremeEpisodes: (activeSupreme.deepMlp && activeSupreme.deepMlp.episodes) || 0,
      supremeParamCount: DEEP_PARAM_COUNT,
      onlineGames: onlineStats.onlineGames,
      onlineWins: onlineStats.onlineWins,
      leagueGames: onlineStats.leagueGames
    };
  }

  // --- Feature Extraction (20-dim linear + 48-dim deep MLP, strictly from sanitized state!) ---

  function computeBuffScore(p) {
    let s = 0;
    if (p.rebirthStacks > 0) s += 0.7 * p.rebirthStacks;
    if (p.starWingTurns > 0) s += 0.9;
    if (p.shineWaveTurns > 0) s += 0.55;
    if (p.abyssalLightRegenTurns > 0) s += 0.65;
    if (p.godsWarriorActive) s += 0.55;
    if (p.scytheActive) s += 0.45;
    if (p.phantomTwinActive) s += 0.45;
    if (p.dragonSlayerActive) s += 0.45;
    if (p.dragonSlayerStrikeReady) s += 0.65;
    if (p.dragonDescentStacks > 0) s += 0.45 * p.dragonDescentStacks;
    if (p.purityImmuneTurns > 0) s += 0.4;
    if (p.flying) s += 0.35;
    if (p.shieldSpikeBonus > 0) s += Math.min(1.0, p.shieldSpikeBonus / 15);
    if (p.icicleAtkBonus > 0) s += Math.min(1.0, p.icicleAtkBonus / 20);
    if (p.activeLockonStacks > 0) s += 0.3;
    if (p.manaGainBonus > 0) s += 0.25 * p.manaGainBonus;
    if (p.extraTurnQueued > 0) s += 0.9;
    if (p.drawnSlots && p.drawnSlots.some((sl) => sl.skillId === "092" && !sl.exiled)) s += 0.55;
    return clamp(s / 2.5, 0, 2);
  }

  function computeDebuffScore(p) {
    let s = 0;
    if (p.interstellarSpdTurns > 0) s += 1.0;
    if (p.interstellarTurns > 0) s += 0.65;
    if (p.blindTurns > 0) s += 0.7;
    if (p.silenceTurns > 0) s += 0.85;
    if (p.healBlockTurns > 0) s += 0.5;
    if (p.manaBlockTurns > 0) s += 0.55;
    if (p.chargedTurns > 0) s += 0.45;
    if (p.cursedBookStacks > 0) s += 0.55 * p.cursedBookStacks;
    if (p.nextSkillNegatedStacks > 0) s += 0.55;
    if (p.solarEclipseTurns > 0) s += 0.35;
    if (p.greatMistakeTurns > 0) s += 0.35;
    if (p.coldSleepTurns > 0) s += 0.25;
    if (p.strangeDrinkDeathTurns === 1) s += 1.4;
    else if (p.strangeDrinkDeathTurns > 1) s += 0.35;
    return clamp(s / 2.5, 0, 2);
  }

  function extractFeatures(sanState, playerIdx) {
    const me = sanState.players[playerIdx];
    const opps = sanState.players.filter((p) => p.index !== playerIdx && p.hp > 0);
    if (!me || me.hp <= 0) return new Array(FEATURE_DIM).fill(0);
    if (opps.length === 0) {
      const f = new Array(FEATURE_DIM).fill(0);
      f[0] = 1;
      f[19] = 1;
      return f;
    }

    const myStats = ENG.getEffectiveStats(me);
    const oppStatsList = opps.map((o) => ENG.getEffectiveStats(o));
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);

    const myHpRatio = me.hp / Math.max(1, me.maxHp);
    const oppMinHpRatio = Math.min(...opps.map((o) => o.hp / Math.max(1, o.maxHp)));
    const avgOppHp = avg(opps.map((o) => o.hp));
    const avgOppMaxHp = avg(opps.map((o) => o.maxHp));
    const avgOppShield = avg(opps.map((o) => o.shield));
    const avgOppAtk = avg(oppStatsList.map((s) => s.atk));
    const avgOppDef = avg(oppStatsList.map((s) => s.def));
    const avgOppSpd = avg(oppStatsList.map((s) => s.spd));
    const avgOppAcc = avg(oppStatsList.map((s) => s.acc));
    const avgOppMana = avg(opps.map((o) => o.mana));

    const countReady = (p) =>
      [...(p.initialSlots || []), ...(p.drawnSlots || [])].filter(
        (sl) => !sl.exiled && sl.cdRemaining === 0 && sl.skillId && sl.skillId !== "???"
      ).length;
    const countExiled = (p) => (p.drawnSlots || []).filter((sl) => sl.exiled).length;

    const myReady = countReady(me);
    const avgOppReady = avg(opps.map(countReady));
    const myExiled = countExiled(me);
    const avgOppExiled = avg(opps.map(countExiled));
    const minOppEffHp = Math.min(...opps.map((o) => o.hp + o.shield));
    const myKillThreat = myStats.atk + (me.shieldSpikeBonus || 0) >= minOppEffHp ? 1 : 0;

    return [
      clamp(myHpRatio, 0, 1.5),
      clamp(oppMinHpRatio, 0, 1.5),
      clamp((me.hp - avgOppHp) / 40, -2, 2),
      clamp((me.maxHp - avgOppMaxHp) / 40, -2, 2),
      clamp((me.shield - avgOppShield) / 20, -2, 2),
      clamp((myStats.atk - avgOppAtk) / 15, -2, 2),
      clamp((myStats.def - avgOppDef) / 10, -2, 2),
      clamp((myStats.spd - avgOppSpd) / 100, -2, 2),
      clamp((myStats.acc - avgOppAcc) / 50, -2, 2),
      clamp((me.mana - avgOppMana) / 10, -2, 2),
      computeBuffScore(me),
      avg(opps.map(computeBuffScore)),
      computeDebuffScore(me),
      avg(opps.map(computeDebuffScore)),
      clamp((myReady - avgOppReady) / 5, -2, 2),
      clamp((avgOppExiled - myExiled) / 5, -2, 2),
      clamp((me.turn || 0) / 15, 0, 2),
      clamp((opps.length - 1) / 2, 0, 1),
      myKillThreat,
      1.0
    ];
  }

  function extractFeatures48(sanState, playerIdx) {
    const f20 = extractFeatures(sanState, playerIdx);
    const me = sanState.players[playerIdx];
    const opps = sanState.players.filter((p) => p.index !== playerIdx && p.hp > 0);
    if (!me || me.hp <= 0 || opps.length === 0) {
      return [...f20, ...new Array(MLP_IN - FEATURE_DIM).fill(0)];
    }

    const myStats = ENG.getEffectiveStats(me);
    const oppStatsList = opps.map((o) => ENG.getEffectiveStats(o));
    const maxOppShield = Math.max(...opps.map((o) => o.shield || 0));
    const maxOppDef = Math.max(...oppStatsList.map((s) => s.def || 0));
    const maxOppMana = Math.max(...opps.map((o) => o.mana || 0));
    const maxOppTurn = Math.max(...opps.map((o) => o.turn || 0));
    const maxOppAtk = Math.max(...oppStatsList.map((s) => s.atk || 0));

    const oppHasRebirth = opps.some((o) => o.rebirthStacks > 0) ? 1 : 0;
    const oppHasStarWing = opps.some((o) => o.starWingTurns > 0) ? 1 : 0;
    const oppHasVoid = opps.some((o) => (o.drawnSlots || []).some((sl) => sl.skillId === "092" && !sl.exiled)) ? 1 : 0;
    const oppHasColdSleep = opps.some((o) => o.coldSleepTurns > 0) ? 1 : 0;
    const oppHasBigAttackReady = opps.some((o) =>
      (o.drawnSlots || []).some((sl) => !sl.exiled && sl.cdRemaining === 0 && ["073", "081", "049", "022", "057", "055", "099"].includes(sl.skillId))
    ) ? 1 : 0;
    const oppLocked = opps.some((o) => o.interstellarSpdTurns > 0 || o.silenceTurns > 0 || o.blindTurns > 0) ? 1 : 0;

    const mySlots = [...(me.initialSlots || []), ...(me.drawnSlots || [])].filter((sl) => !sl.exiled && sl.cdRemaining === 0 && sl.skillId && sl.skillId !== "???");
    let myInstantReady = 0;
    let myHealReady = 0;
    let myDefenseReady = 0;
    let myDisruptReady = 0;
    let myAttackReady = 0;
    let myHasBreakOrEclipse = 0;
    for (const sl of mySlots) {
      const d = DATA.getSkill(sl.skillId);
      if (!d) continue;
      if (d.tags && d.tags.includes("即効")) myInstantReady++;
      if (["init_sacred_prayer", "056", "069", "082", "095", "044", "099", "100"].includes(d.id)) myHealReady = 1;
      if (d.category === "defense") myDefenseReady = 1;
      if (d.category === "obstruction") myDisruptReady = 1;
      if (d.category === "attack") myAttackReady = 1;
      if (d.id === "075" || d.id === "094" || d.id === "099") myHasBreakOrEclipse = 1;
    }

    const myDanger = (me.hp + me.shield <= maxOppAtk * 1.4 || me.strangeDrinkDeathTurns === 1) ? 1 : 0;

    return [
      ...f20,
      // 20..27: My tactical state
      clamp((me.shield || 0) / 30, 0, 2),
      clamp((myStats.def || 0) / 20, -1, 2),
      clamp((me.mana || 0) / 12, 0, 2),
      (me.turn || 0) >= 9 ? 1 : 0,
      me.rebirthStacks > 0 ? 1 : 0,
      me.starWingTurns > 0 ? 1 : 0,
      me.shineWaveTurns > 0 ? 1 : 0,
      clamp((me.shieldSpikeBonus || 0) / 20, 0, 2),
      // 28..35: Opponent tactical state
      clamp(maxOppShield / 30, 0, 2),
      clamp(maxOppDef / 20, -1, 2),
      clamp(maxOppMana / 12, 0, 2),
      maxOppTurn >= 9 ? 1 : 0,
      oppHasRebirth,
      oppHasStarWing,
      oppHasVoid,
      oppHasColdSleep,
      // 36..41: Non-linear interactions
      f20[0] * f20[1],
      f20[18] * (1 - oppHasRebirth),
      clamp(((me.shield || 0) / 30) * ((myStats.def || 0) / 20), 0, 2),
      f20[11] * myHasBreakOrEclipse,
      oppHasBigAttackReady,
      myDanger,
      // 42..47: Action readiness
      clamp(myInstantReady / 4, 0, 1.5),
      myHealReady,
      myDefenseReady,
      myDisruptReady,
      myAttackReady,
      oppLocked,
      ...extractSynergyDemeritFuture16(sanState, playerIdx, me, opps, myStats)
    ];
  }

  function extractSynergyDemeritFuture16(sanState, playerIdx, me, opps, myStats) {
    const allMySlots = [...(me.initialSlots || []), ...(me.drawnSlots || [])];
    const hasSkill = (id) => allMySlots.some((sl) => sl.skillId === id && !sl.exiled);
    const hasAny = (ids) => ids.some(hasSkill);
    const exiledCount = (me.drawnSlots || []).filter((sl) => sl.exiled).length;

    // 48..52: Skill Synergies (5)
    const synShield = (hasAny(["012", "043", "104"]) && hasAny(["024", "101"]))
      ? clamp(0.4 + ((me.shield || 0) / 25) + (Math.max(0, myStats.def) / 15), 0, 1.5) : 0;
    const synManaTime = (me.manaTimeConvertActive || hasSkill("021"))
      ? clamp(0.35 + allMySlots.filter((sl) => {
          const d = !sl.exiled && DATA.getSkill(sl.skillId);
          return d && (Number(d.cost) >= 4 || ["076", "099", "055", "062"].includes(d.id));
        }).length * 0.35, 0, 1.5) : 0;
    const synMultiHit = clamp(
      ((hasSkill("073") && (hasSkill("100") || me.shineWaveTurns > 0 || me.jobId === "sword_saint")) ? 0.7 : 0) +
      ((hasSkill("087") && hasSkill("088")) ? 0.5 : 0) +
      ((me.jobId === "manhunter" && (hasSkill("010") || hasSkill("077") || hasSkill("100"))) ? 0.6 : 0) +
      ((me.dragonDescentStacks > 0 && hasAny(["073", "077", "100", "035"])) ? 0.5 : 0),
      0, 1.5
    );
    const synIceReload = clamp(
      ((hasSkill("001") && exiledCount > 0) ? Math.min(1.0, exiledCount * 0.35) : 0) +
      ((hasSkill("080") && hasAny(["081", "082", "083"])) ? 0.6 : 0),
      0, 1.5
    );
    const synReviveRisk = ((me.rebirthStacks > 0 || me.resurrectionStacks > 0 || hasAny(["071", "017", "025"])) && hasAny(["102", "014", "079", "103"])) ? 1.0 : 0;

    // TTK calculations for demerit & future-turn awareness
    const myTtks = opps.map((o) => estimateTurnsToKill(sanState, playerIdx, o.index));
    const oppTtks = opps.map((o) => estimateTurnsToKill(sanState, o.index, playerIdx));
    const myMinTtk = Math.min(...myTtks);
    const myAllKillTtk = myTtks.reduce((a, b) => a + b, 0);
    const oppMinTtk = Math.min(...oppTtks);

    // 53..57: Demerits & Risks (5)
    let mySelfDeathRisk = 0;
    if (me.strangeDrinkDeathTurns > 0) {
      const oppHasStall = opps.some((o) => o.rebirthStacks > 0 || o.resurrectionStacks > 0 || o.starWingTurns > 0 || (o.drawnSlots || []).some((sl) => sl.skillId === "092" && !sl.exiled));
      const canWin = myAllKillTtk <= (me.strangeDrinkDeathTurns - 0.15) && !oppHasStall;
      mySelfDeathRisk = canWin ? 0.2 : (me.strangeDrinkDeathTurns === 1 ? 1.5 : 1.0);
    }
    const mySelfDrainRisk = clamp(
      ((me.scytheActive || me.godsWarriorActive) ? 0.45 : 0) +
      (me.backfireFieldTurns > 0 ? 0.4 : 0) +
      (myStats.def < 0 ? Math.min(0.6, Math.abs(myStats.def) * 0.12) : 0) +
      ((me.bleedGauge || 0) / 100),
      0, 1.5
    );
    const oppLethalPressure = clamp(1.0 / Math.max(0.65, oppMinTtk), 0, 1.5);
    const oppCounterTrap = clamp(
      (opps.some((o) => o.starWingTurns > 0) ? 0.6 : 0) +
      (opps.some((o) => o.fatalStanceActive) ? 0.45 : 0) +
      (opps.some((o) => (o.drawnSlots || []).some((sl) => sl.skillId === "092" && !sl.exiled)) ? 0.45 : 0) +
      (allMySlots.some((sl) => sl.trapped || sl.arsonTurns > 0 || sl.sticky) ? 0.45 : 0),
      0, 1.5
    );
    const oppSelfRisk = clamp(
      Math.max(...opps.map((o) => (o.bleedGauge || 0) / 100)) +
      (opps.some((o) => o.strangeDrinkDeathTurns > 0) ? 0.7 : 0) +
      (opps.some((o) => o.backfireFieldTurns > 0 && o.hp <= 15) ? 0.4 : 0),
      0, 1.5
    );

    // 58..63: Future-Turn Payoffs & Hand Archetype (6)
    const ttkRace = clamp((oppMinTtk - myMinTtk) / 6.0, -1.5, 1.5);
    const delayedPayoff = clamp(
      ((me.delayedSkills || []).length * 0.45) +
      ((me.goldenTrainAcc || 0) / 120) +
      ((me.icicleAtkBonus || 0) / 20) +
      (me.cosmicReady ? 0.9 : (me.cosmicTurns > 0 ? 0.35 : 0)) +
      (me.meditationTurns > 0 ? 0.45 : 0),
      0, 1.5
    );
    const sustainEngine = clamp(
      (me.abyssalLightRegenTurns > 0 ? 0.55 : 0) +
      (me.shineWaveTurns > 0 ? 0.55 : 0) +
      ((me.hellGateStacks || 0) * 0.4) +
      ((me.dragonDescentStacks || 0) * 0.4) +
      ((me.manaGainBonus || 0) * 0.25),
      0, 1.5
    );
    const safeDefensePayoff = clamp(
      (me.starWingTurns > 0 ? 0.65 + clamp((me.starWingStoredDmg || 0) / 20, 0, 0.5) : 0) +
      (me.emperorShieldGuardActive ? 0.55 : 0) +
      (me.hellionDefActive ? 0.3 : 0) +
      (me.purityImmuneTurns > 0 ? 0.3 : 0) +
      ((me.coldSleepTurns > 0 && oppMinTtk >= me.coldSleepTurns + 0.8) ? 0.6 : 0),
      0, 1.5
    );
    let atkCards = 0, ctrlCards = 0, totalCards = 0;
    for (const sl of allMySlots) {
      if (sl.exiled || !sl.skillId || sl.skillId === "???") continue;
      const d = DATA.getSkill(sl.skillId);
      if (!d) continue;
      totalCards++;
      if (d.category === "attack") atkCards++;
      else if (d.category === "defense" || d.category === "obstruction" || ["082", "095", "099", "021", "026", "058", "015"].includes(d.id)) ctrlCards++;
    }
    const handAggroRatio = totalCards > 0 ? clamp(atkCards / totalCards, 0, 1) : 0.5;
    const handControlRatio = totalCards > 0 ? clamp(ctrlCards / totalCards, 0, 1) : 0.5;

    return [
      synShield, synManaTime, synMultiHit, synIceReload, synReviveRisk,
      mySelfDeathRisk, mySelfDrainRisk, oppLethalPressure, oppCounterTrap, oppSelfRisk,
      ttkRace, delayedPayoff, sustainEngine, safeDefensePayoff, handAggroRatio, handControlRatio
    ];
  }

  function dot(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
  }

  function valueOfState(sanState, playerIdx, weights = activeWeights) {
    if (sanState.phase === "finished") return sanState.winner === playerIdx ? 1.0 : -1.0;
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -1.0;
    const phi = extractFeatures(sanState, playerIdx);
    return Math.tanh(dot(weights.featureWeights, phi));
  }

  function mlpValueOfState(sanState, playerIdx, weights = activeWeights) {
    if (sanState.phase === "finished") return sanState.winner === playerIdx ? 1.0 : -1.0;
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -1.0;
    const x48 = extractFeatures48(sanState, playerIdx);
    const mlp = weights.mlp || activeWeights.mlp;
    const mlpOut = mlpForward(mlp, x48).out;
    const linOut = Math.tanh(dot(weights.featureWeights, x48.slice(0, FEATURE_DIM)));
    const mlpTrust = clamp(((mlp.mlpEpisodes || 0) + 15) / 120, 0.25, 0.85);
    return mlpTrust * mlpOut + (1 - mlpTrust) * linOut;
  }

  function supremeValueOfState(sanState, playerIdx, deepMlp = activeSupreme.deepMlp, fallbackWeights = activeWeights) {
    if (sanState.phase === "finished") return sanState.winner === playerIdx ? 1.0 : -1.0;
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -1.0;
    const x48 = extractFeatures48(sanState, playerIdx);
    const dm = deepMlp || activeSupreme.deepMlp;
    const deepOut = deepMlpForward(dm, x48).out;
    const baseOut = mlpValueOfState(sanState, playerIdx, fallbackWeights);
    // Smoothly shift trust from 12万戦 5,249-param MLP to 23,377-param Deep MLP as supreme trains!
    const deepTrust = clamp(((dm.episodes || 0) + 50) / 5000, 0.15, 0.92);
    return deepTrust * deepOut + (1 - deepTrust) * baseOut;
  }

  function estimateTurnsToKill(sanState, attackerIdx, targetIdx) {
    const atkP = sanState.players[attackerIdx];
    const defP = sanState.players[targetIdx];
    if (!atkP || !defP || atkP.hp <= 0 || defP.hp <= 0) return 12;

    const aStats = ENG.getEffectiveStats(atkP);
    const dStats = ENG.getEffectiveStats(defP);
    const job = DATA.getJob(atkP.normalAttackJobId || atkP.jobId);

    // Effective HP including shield, 071 再誕, and 不死鳥 リザレクション
    let effHp = defP.hp + (defP.shield || 0);
    if (defP.rebirthStacks > 0) {
      effHp += defP.rebirthStacks * Math.ceil(defP.maxHp * 0.5);
    }
    if (defP.resurrectionStacks > 0) {
      effHp += defP.resurrectionStacks * Math.max(2, Math.ceil(defP.maxHp * 0.35));
    }

    // Expected damage per turn (normal attack + ready burst skills)
    const hits = (atkP.scytheActive || atkP.godsWarriorActive || atkP.dragonSlayerActive) ? 1 : atkP.phantomTwinActive ? 2 : (job.normalHits || 1);
    const effDef = Math.max(0, dStats.def - (job.ignoreDef || 0));
    const accRatio = dStats.spd <= 0 ? 1.0 : aStats.spd <= 0 ? 0.0 : clamp((aStats.acc * (aStats.spd / 100) * (100 / dStats.spd)) / 100, 0.1, 1.0);
    let dpt = hits * Math.max(1, aStats.atk - effDef) * accRatio;
    if (atkP.shieldSpikeBonus > 0) dpt += atkP.shieldSpikeBonus * accRatio;

    // Ready offensive skills boost estimated DPT
    const readySlots = [...(atkP.initialSlots || []), ...(atkP.drawnSlots || [])].filter(
      (sl) => !sl.exiled && sl.cdRemaining === 0 && sl.skillId && sl.skillId !== "???"
    );
    let hasPierce = false;
    for (const sl of readySlots) {
      if (sl.skillId === "022") {
        hasPierce = true;
        dpt = Math.max(dpt, aStats.atk * clamp(accRatio + 0.3, 0.3, 1.0));
      } else if (sl.skillId === "049") {
        dpt = Math.max(dpt, Math.max(1, aStats.atk + 7 - effDef) * clamp(accRatio + 0.4, 0.4, 1.0));
      } else if (sl.skillId === "073" && atkP.mana >= 3) {
        const casts = atkP.mana >= 6 ? 3 : 2;
        dpt = Math.max(dpt, casts * Math.max(1, Math.ceil(aStats.atk * 0.6) - effDef) * accRatio);
      } else if (sl.skillId === "081" && atkP.icicleAtkBonus > 0) {
        dpt = Math.max(dpt, Math.max(1, atkP.icicleAtkBonus - effDef) * clamp((atkP.icicleAcc || 0) / 100, 0.1, 0.8));
      } else if (sl.skillId === "init_sacred_mace" && atkP.mana >= 2) {
        const bonus = atkP.usedSacredPrayerLastRoll ? Math.ceil(atkP.hp * 0.4) : 0;
        dpt = Math.max(dpt, Math.max(1, 5 + bonus - effDef) * clamp(accRatio + 0.3, 0.3, 1.0));
      }
    }
    if (atkP.shineWaveTurns > 0) dpt += (atkP.jobId === "priest" ? 4 : 3);
    if (defP.chargedTurns > 0) dpt += 3;

    let delay = 0;
    if (atkP.coldSleepTurns > 0) delay += atkP.coldSleepTurns;
    if (atkP.blindTurns > 0 && readySlots.length === 0) delay += atkP.blindTurns;
    if (defP.starWingTurns > 0 && !hasPierce) delay += 1.2;
    if ((defP.drawnSlots || []).some((sl) => sl.skillId === "092" && !sl.exiled)) delay += 0.7;

    return clamp(effHp / Math.max(1, dpt) + delay, 0.5, 12);
  }

  function computeTacticalTtkAndDemerit(sanState, playerIdx) {
    const me = sanState.players[playerIdx];
    const opps = sanState.players.filter((p) => p.index !== playerIdx && p.hp > 0);
    if (!me || me.hp <= 0 || opps.length === 0) return 0;

    const myTtks = opps.map((o) => estimateTurnsToKill(sanState, playerIdx, o.index));
    const oppTtks = opps.map((o) => estimateTurnsToKill(sanState, o.index, playerIdx));
    const myMinTtk = Math.min(...myTtks);
    const myAllKillTtk = myTtks.reduce((a, b) => a + b, 0);
    const oppMinTtk = Math.min(...oppTtks);

    // TTK race advantage: reward faster kill & slower opponent kill
    let adj = clamp((oppMinTtk - myMinTtk) / 5.0, -0.45, 0.45);

    // 102 奇妙な飲料 self-death demerit check vs TTK!
    if (me.strangeDrinkDeathTurns > 0) {
      const oppHasStall = opps.some((o) => o.rebirthStacks > 0 || o.starWingTurns > 0 || (o.drawnSlots || []).some((sl) => sl.skillId === "092" && !sl.exiled));
      const canWinBeforeDeath = myAllKillTtk <= (me.strangeDrinkDeathTurns - 0.15) && !oppHasStall;
      if (!canWinBeforeDeath) {
        adj -= me.strangeDrinkDeathTurns === 1 ? 2.6 : 1.65;
        if (opps.length >= 2) adj -= 0.6; // 3P suicide guard
      } else {
        adj += 0.2; // Genuine lethal OTK window!
      }
    }

    // 082 コールドスリープ: penalize lethal sleep, reward safe recovery sleep
    if (me.coldSleepTurns > 0) {
      if (oppMinTtk <= me.coldSleepTurns + 0.3) {
        adj -= 0.85;
      } else if (oppMinTtk >= me.coldSleepTurns + 1.0 && me.hp < me.maxHp * 0.7) {
        adj += 0.24;
      }
    }

    // 015 星を呑む翼: value absorption & counter-burst when opponent is threatening attack
    if (me.starWingTurns > 0) {
      const oppActive = opps.some((o) => o.coldSleepTurns <= 0 && o.blindTurns <= 0);
      if (oppActive && oppMinTtk <= 2.3) adj += 0.34;
      else if (oppActive && oppMinTtk <= 3.6) adj += 0.18;
      if (me.starWingStoredDmg > 0) adj += clamp(me.starWingStoredDmg / 25, 0, 0.35);
    }

    // 104 盾ガード (-80%) & 056 ヘリオン (-30%) survival value under pressure
    if (me.emperorShieldGuardActive && oppMinTtk <= 2.6) adj += 0.32;
    if (me.hellionDefActive && oppMinTtk <= 2.6) adj += 0.15;

    // 058 聖潔 debuff immunity value when opponent has obstruction skills
    if (me.purityImmuneTurns > 0) {
      const oppHasDisrupt = opps.some((o) =>
        (o.drawnSlots || []).some((sl) => !sl.exiled && sl.cdRemaining <= 1 && ["003", "019", "040", "062", "065", "091", "098", "099"].includes(sl.skillId))
      );
      if (oppHasDisrupt) adj += 0.18;
    }

    // 083 アイスメルティング / negative DEF danger
    const myStats = ENG.getEffectiveStats(me);
    if (myStats.def < 0 && oppMinTtk <= 2.2) {
      adj -= 0.35;
    }

    // 103 背炎の陣 self-burn danger
    if (me.backfireFieldTurns > 0 && me.hp <= myStats.atk * 2) {
      adj -= 0.45;
    }

    // 014 大鎌 / 079 大剣 low-HP self-drain danger
    if ((me.scytheActive || me.godsWarriorActive) && me.hp <= 6) {
      adj -= 0.35;
    }

    return adj;
  }

  function evalHeuristic(sanState, playerIdx) {
    if (sanState.phase === "finished") return sanState.winner === playerIdx ? 5.0 : -5.0;
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -5.0;
    const phi = extractFeatures(sanState, playerIdx);
    return Math.tanh(dot(PRIOR_FEATURE_WEIGHTS, phi)) + computeTacticalTtkAndDemerit(sanState, playerIdx);
  }

  // --- Legal Action Enumeration ---

  function pickBestReloadTarget(me) {
    const exiled = [...(me.initialSlots || []), ...(me.drawnSlots || [])].filter(
      (sl) => sl.exiled && !(me.reloadedIds || []).includes(sl.skillId)
    );
    if (exiled.length === 0) return null;
    const priority = ["076", "082", "057", "071", "092", "069", "049", "003", "065", "035", "102"];
    exiled.sort((a, b) => {
      const ia = priority.indexOf(a.skillId);
      const ib = priority.indexOf(b.skillId);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return exiled[0].skillId;
  }

  function enumerateActions(sanState, npcIdx) {
    const me = sanState.players[npcIdx];
    const livingOpps = sanState.players.filter((p) => p.index !== npcIdx && p.hp > 0);
    if (!me || me.hp <= 0 || livingOpps.length === 0) return [];

    const actions = [];
    const primaryTarget = livingOpps.slice().sort((a, b) => (a.hp + a.shield) - (b.hp + b.shield))[0].index;

    const canNormal =
      me.blindTurns <= 0 &&
      me.coldSleepTurns <= 0 &&
      !(me.dragonSlayerActive && me.dragonSlayerNormalCd > 0);
    if (canNormal) {
      for (const o of livingOpps) {
        actions.push({ type: "normal_attack", targetIdx: o.index, skillId: "_normal" });
      }
    }

    if (me.dragonSlayerActive && me.dragonSlayerStrikeReady) {
      for (const o of livingOpps) {
        actions.push({ type: "dragon_slayer_strike", targetIdx: o.index, skillId: "_dragon_strike" });
      }
    }

    if (me.jobId === "archer" && !me.pendingArcherCharge && !me.activeArcherCharge) {
      actions.push({ type: "archer_draw", targetIdx: primaryTarget, skillId: "_archer_draw" });
    }

    const allSlots = [...(me.initialSlots || []), ...(me.drawnSlots || [])];
    for (const sl of allSlots) {
      if (!sl.skillId || sl.skillId === "???") continue;
      const def = DATA.getSkill(sl.skillId);
      if (!def) continue;

      const isSelfOnly = def.category === "buff" || def.category === "defense" || def.id === "076";
      const targets = isSelfOnly ? [primaryTarget] : livingOpps.map((o) => o.index);

      for (const tIdx of targets) {
        const chk = ENG.canUseSlot(sanState, npcIdx, sl, tIdx);
        if (!chk.ok) continue;
        let extraTarget = null;
        if (def.id === "007") {
          extraTarget = pickBestReloadTarget(me);
          if (!extraTarget) continue;
        } else if (def.id === "066") {
          extraTarget = String(1 + Math.floor(Math.random() * 9));
        }
        actions.push({
          type: "skill",
          skillId: def.id,
          isInitial: !!sl.isInitial,
          targetIdx: tIdx,
          extraTarget
        });
      }
    }

    actions.push({ type: "wait", targetIdx: primaryTarget, skillId: "_wait" });
    return actions;
  }

  // --- Simulation, Instant Chaining & 2-Ply Expectimax Counter-Play ---

  function makeSimState(sanState, npcIdx) {
    const sim = deepClone(sanState);
    for (const p of sim.players) {
      if (p.index !== npcIdx && p.drawnSlots) {
        p.drawnSlots = p.drawnSlots.filter((sl) => sl.skillId && sl.skillId !== "???");
      }
      if (!p.jobId || p.jobId === "???") {
        p.jobId = "warrior";
      }
    }
    sim.activePlayer = npcIdx;
    return sim;
  }

  function evaluateOpponentCounter(simAfterMyTurn, myIdx, weights, useSupreme = false, deepMlp = null) {
    const evalState = (st) => {
      const ttkAdj = computeTacticalTtkAndDemerit(st, myIdx);
      return useSupreme
        ? (0.76 * supremeValueOfState(st, myIdx, deepMlp, weights) + 0.24 * evalHeuristic(st, myIdx) + 0.55 * ttkAdj)
        : (0.70 * mlpValueOfState(st, myIdx, weights) + 0.30 * evalHeuristic(st, myIdx) + 0.55 * ttkAdj);
    };

    if (simAfterMyTurn.phase === "finished") {
      return simAfterMyTurn.winner === myIdx ? 5.0 : -5.0;
    }
    const oppIdx = simAfterMyTurn.activePlayer;
    if (oppIdx === myIdx) return evalState(simAfterMyTurn);

    const opp = simAfterMyTurn.players[oppIdx];
    if (!opp || opp.hp <= 0) return evalState(simAfterMyTurn);

    const oppActions = enumerateActions(simAfterMyTurn, oppIdx).filter((a) => a.type !== "wait");
    if (oppActions.length === 0) {
      const simPass = deepClone(simAfterMyTurn);
      ENG.performAction(simPass, oppIdx, { type: "wait", targetIdx: myIdx, rpText: "" });
      return evalState(simPass);
    }

    const ordered = oppActions.slice().sort((a, b) => {
      const sa = (a.targetIdx === myIdx ? 2 : 0) + (a.type === "skill" ? 1 : 0);
      const sb = (b.targetIdx === myIdx ? 2 : 0) + (b.type === "skill" ? 1 : 0);
      return sb - sa;
    }).slice(0, useSupreme ? 8 : 6);

    const replyScores = [];
    for (const oa of ordered) {
      const sim2 = deepClone(simAfterMyTurn);
      const res = ENG.performAction(sim2, oppIdx, { ...oa, rpText: "" });
      if (!res || !res.ok) continue;
      if (sim2.phase === "finished") {
        replyScores.push(sim2.winner === myIdx ? 5.0 : -5.0);
      } else {
        replyScores.push(evalState(sim2));
      }
    }

    if (replyScores.length === 0) return evalState(simAfterMyTurn);
    replyScores.sort((a, b) => a - b);
    const worst = replyScores[0];
    const top2Avg = replyScores.length >= 2 ? (replyScores[0] + replyScores[1]) * 0.5 : worst;
    return 0.65 * worst + 0.35 * top2Avg;
  }

  function evaluateActionOnce(sanState, npcIdx, action, mode, weights, chainDepth, useCounterPly, deepMlp = null) {
    const sim = makeSimState(sanState, npcIdx);
    const res = ENG.performAction(sim, npcIdx, { ...action, rpText: "" });
    if (!res || !res.ok) return -9.0;

    if (sim.phase === "finished") {
      return sim.winner === npcIdx ? 5.0 : -5.0;
    }

    if (sim.activePlayer === npcIdx && chainDepth > 0 && sim.players[npcIdx].hp > 0) {
      const followUps = enumerateActions(sim, npcIdx).filter((a) => a.type !== "wait");
      let bestFollow = -9.0;
      const maxCheck = Math.min(followUps.length, mode === "supreme" ? 7 : 6);
      for (let i = 0; i < maxCheck; i++) {
        const sc = evaluateActionOnce(sim, npcIdx, followUps[i], mode, weights, chainDepth - 1, useCounterPly, deepMlp);
        if (sc > bestFollow) bestFollow = sc;
      }
      if (bestFollow > -8.0) return bestFollow + 0.06;
    }

    const isReactiveDefense =
      ["015", "012", "043", "058", "082", "104", "105", "init_fatal_stance"].includes(action.skillId) ||
      (action.type === "wait" && sanState.players[npcIdx] && sanState.players[npcIdx].emperorGuardActive);

    if (mode === "supreme") {
      const baseEval = (useCounterPly || isReactiveDefense)
        ? evaluateOpponentCounter(sim, npcIdx, weights, true, deepMlp)
        : (0.76 * supremeValueOfState(sim, npcIdx, deepMlp, weights) + 0.24 * evalHeuristic(sim, npcIdx) + 0.55 * computeTacticalTtkAndDemerit(sim, npcIdx));
      return baseEval + (action.type === "wait" ? -0.2 : 0);
    }

    if (mode === "apex" || mode === "rl") {
      const baseEval = (useCounterPly || isReactiveDefense)
        ? evaluateOpponentCounter(sim, npcIdx, weights, false, null)
        : (0.70 * mlpValueOfState(sim, npcIdx, weights) + 0.30 * evalHeuristic(sim, npcIdx) + 0.55 * computeTacticalTtkAndDemerit(sim, npcIdx));
      return baseEval + (action.type === "wait" ? -0.2 : 0);
    }

    const h = evalHeuristic(sim, npcIdx);
    return h + (action.type === "wait" ? -0.25 : 0);
  }

  function scoreAction(sanState, npcIdx, action, mode, weights, samples = 2, chainDepth = 1, useCounterPly = false, deepMlp = null) {
    let total = 0;
    for (let s = 0; s < samples; s++) {
      total += evaluateActionOnce(sanState, npcIdx, action, mode, weights, chainDepth, useCounterPly, deepMlp);
    }
    return total / samples;
  }

  // UCB1 Monte Carlo Tree Search (MCTS) over top candidates for 最上級 (Supreme)
  function chooseActionMctsSupreme(sanState, npcIdx, actions, weights, deepMlp, budget = 24) {
    // Stage 1: fast 1-ply pre-filter to top 7 candidates
    const pre = actions.map((a) => ({
      a,
      prior: scoreAction(sanState, npcIdx, a, "supreme", weights, 1, 1, false, deepMlp)
    }));
    pre.sort((x, y) => y.prior - x.prior);
    const cands = pre.slice(0, Math.min(7, pre.length));
    const n = cands.length;
    const visits = new Array(n).fill(1);
    const sums = cands.map((c) => c.prior);

    for (let iter = 0; iter < budget; iter++) {
      const totalV = visits.reduce((acc, v) => acc + v, 0);
      let pickIdx = 0;
      let bestUcb = -1e9;
      for (let i = 0; i < n; i++) {
        const mean = sums[i] / visits[i];
        const ucb = mean + 0.45 * Math.sqrt(Math.log(totalV + 1) / visits[i]);
        if (ucb > bestUcb) { bestUcb = ucb; pickIdx = i; }
      }
      const sc = evaluateActionOnce(sanState, npcIdx, cands[pickIdx].a, "supreme", weights, 2, true, deepMlp);
      visits[pickIdx] += 1;
      sums[pickIdx] += sc;
    }

    let bestIdx = 0;
    let bestMean = -1e9;
    for (let i = 0; i < n; i++) {
      const m = sums[i] / visits[i];
      if (m > bestMean) { bestMean = m; bestIdx = i; }
    }
    return cands[bestIdx].a;
  }

  function buildRpText(action, sanState, npcIdx) {
    const me = sanState.players[npcIdx];
    const opp = sanState.players[action.targetIdx] || sanState.players.find((p) => p.index !== npcIdx);
    if (action.type === "normal_attack") return `${opp ? opp.name + "へ" : ""}通常攻撃を仕掛けた！`;
    if (action.type === "dragon_slayer_strike") return `🐉 龍殺しの一撃を放つ！`;
    if (action.type === "archer_draw") return `🏹 静かに弦を引き絞った…`;
    if (action.type === "wait") return me && me.dragonSlayerActive ? `🐉 龍殺しの構えで様子を見た…` : `状況を窺っている…`;
    const def = DATA.getSkill(action.skillId);
    return def ? `「${def.name}」を発動！` : `スキルを発動！`;
  }

  // --- Main Decision Entry Point ---

  function startMatchEpisode() {
    episodeTraces = {};
    episodeBuiltDecks = {};
  }

  function chooseAction(fullState, npcIdx, difficulty = "apex", opts = {}) {
    const sanState = ENG.getSanitizedState(fullState, npcIdx);
    const actions = enumerateActions(sanState, npcIdx);
    if (actions.length === 0) return { type: "wait", targetIdx: 0, rpText: "行動不能…" };
    if (actions.length === 1) return { ...actions[0], rpText: buildRpText(actions[0], sanState, npcIdx) };

    const weights = opts.weights || activeWeights;
    const epsilon = typeof opts.epsilon === "number" ? opts.epsilon : 0;
    let chosen = actions[0];

    if (difficulty === "easy") {
      const nonPass = actions.filter((a) => a.type !== "wait");
      const pool = nonPass.length > 0 ? nonPass : actions;
      const me = sanState.players[npcIdx];
      if (me && me.hp < me.maxHp * 0.45 && Math.random() < 0.65) {
        const healAct = pool.find((a) => ["init_sacred_prayer", "056", "069", "082", "095", "044"].includes(a.skillId));
        chosen = healAct || pool[Math.floor(Math.random() * pool.length)];
      } else if (Math.random() < 0.45) {
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        let bestS = -999;
        for (let i = 0; i < Math.min(3, pool.length); i++) {
          const a = pool[Math.floor(Math.random() * pool.length)];
          const sc = scoreAction(sanState, npcIdx, a, "normal", weights, 1, 0, false);
          if (sc > bestS) { bestS = sc; chosen = a; }
        }
      }
    } else if (difficulty === "normal") {
      let bestS = -999;
      for (const a of actions) {
        const sc = scoreAction(sanState, npcIdx, a, "normal", weights, 2, 1, false) + (Math.random() - 0.5) * 0.04;
        if (sc > bestS) { bestS = sc; chosen = a; }
      }
    } else if (difficulty === "supreme") {
      const dm = opts.deepMlp || activeSupreme.deepMlp;
      if (epsilon > 0 && Math.random() < epsilon) {
        const nonPass = actions.filter((a) => a.type !== "wait");
        const pool = nonPass.length > 0 ? nonPass : actions;
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else if (opts.fastTrain) {
        const scored = actions.map((a) => ({
          a,
          quick: scoreAction(sanState, npcIdx, a, "supreme", weights, 1, 1, false, dm)
        }));
        scored.sort((x, y) => y.quick - x.quick);
        const topK = scored.slice(0, 4);
        const useCounter = Math.random() < 0.35;
        let bestS = -999;
        for (const item of topK) {
          const sc = scoreAction(sanState, npcIdx, item.a, "supreme", weights, 1, 1, useCounter, dm) + (Math.random() - 0.5) * 0.01;
          if (sc > bestS) { bestS = sc; chosen = item.a; }
        }
      } else {
        // Real match: UCB1 MCTS + 2-ply opponent counter-play + 23,377-param Deep MLP!
        chosen = chooseActionMctsSupreme(sanState, npcIdx, actions, weights, dm, 20);
      }

      if (!opts.skipTrace) {
        if (!episodeTraces[npcIdx]) episodeTraces[npcIdx] = [];
        episodeTraces[npcIdx].push({
          phi20: extractFeatures(sanState, npcIdx),
          phi48: extractFeatures48(sanState, npcIdx),
          skillId: chosen.skillId || "_other"
        });
      }
    } else if (difficulty === "apex" || difficulty === "rl") {
      // 上級 (12万戦 5,249-param MLP + 2-ply Expectimax)
      if (epsilon > 0 && Math.random() < epsilon) {
        const nonPass = actions.filter((a) => a.type !== "wait");
        const pool = nonPass.length > 0 ? nonPass : actions;
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        const scored = actions.map((a) => ({
          a,
          quick: scoreAction(sanState, npcIdx, a, "apex", weights, 1, 1, false)
        }));
        scored.sort((x, y) => y.quick - x.quick);
        const topK = scored.slice(0, opts.fastTrain ? 4 : 6);
        const samples = opts.fastTrain ? 1 : 2;
        const useCounter = !opts.fastTrain || Math.random() < 0.35;
        let bestS = -999;
        for (const item of topK) {
          const sc = scoreAction(sanState, npcIdx, item.a, "apex", weights, samples, opts.fastTrain ? 1 : 2, useCounter) + (Math.random() - 0.5) * 0.01;
          if (sc > bestS) { bestS = sc; chosen = item.a; }
        }
      }

      if (!opts.skipTrace) {
        if (!episodeTraces[npcIdx]) episodeTraces[npcIdx] = [];
        episodeTraces[npcIdx].push({
          phi20: extractFeatures(sanState, npcIdx),
          phi48: extractFeatures48(sanState, npcIdx),
          skillId: chosen.skillId || "_other"
        });
      }
    }

    return { ...chosen, rpText: buildRpText(chosen, sanState, npcIdx) };
  }

  // --- Online TD(lambda) Learning (Linear + 5,249-param MLP Backprop) ---

  function updateWeightsFromTrace(weights, trace, finalReward, lrLin = 0.014, lrMlp = 0.004) {
    if (!trace || trace.length === 0) return;
    const gamma = 0.96;
    let G = finalReward;

    let nextV = finalReward;
    for (let t = trace.length - 1; t >= 0; t--) {
      const { phi20, phi48, skillId } = trace[t];
      if (phi20) {
        const v = Math.tanh(dot(weights.featureWeights, phi20));
        const delta = G - v;
        const stepAdv = clamp(gamma * nextV - v, -1.0, 1.0);
        const gradScale = lrLin * delta * (1 - v * v);
        for (let i = 0; i < FEATURE_DIM; i++) {
          weights.featureWeights[i] = clamp(weights.featureWeights[i] + gradScale * phi20[i], -3.0, 3.0);
        }
        if (skillId && skillId !== "_wait" && skillId !== "_other") {
          // Use 1-step TD advantage (plus mild outcome blend) so defensive skills played from behind aren't unfairly tanked
          const cur = weights.skillBias[skillId] || 0;
          const skillSignal = 0.7 * stepAdv + 0.3 * delta;
          weights.skillBias[skillId] = clamp(cur * 0.9995 + 0.015 * skillSignal, -1.5, 1.5);
        }
        nextV = v;
      }
      if (phi48 && isValidMlp(weights.mlp)) {
        mlpBackprop(weights.mlp, phi48, G, lrMlp);
      }
      G = gamma * G;
    }
    if (isValidMlp(weights.mlp)) {
      weights.mlp.mlpEpisodes = (weights.mlp.mlpEpisodes || 0) + 1;
    }
  }

  function updateDeepMlpFromTrace(deepMlp, trace, finalReward, lr = 0.0025) {
    if (!trace || trace.length === 0 || !isValidDeepMlp(deepMlp)) return;
    const gamma = 0.96;
    let G = finalReward;
    for (let t = trace.length - 1; t >= 0; t--) {
      if (trace[t].phi48) {
        deepMlpBackprop(deepMlp, trace[t].phi48, G, lr);
      }
      G = gamma * G;
    }
    deepMlp.episodes = (deepMlp.episodes || 0) + 1;
  }

  function recordMatchOutcome(winnerIdx, rlNpcIndices = [], difficulty = "supreme") {
    let updated = false;
    for (const idx of rlNpcIndices) {
      const trace = episodeTraces[idx];
      const won = winnerIdx === idx;
      if (trace && trace.length > 0) {
        if (difficulty === "supreme") {
          updateDeepMlpFromTrace(activeSupreme.deepMlp, trace, won ? 1.0 : -1.0, 0.0028);
        } else {
          updateWeightsFromTrace(activeWeights, trace, won ? 1.0 : -1.0, 0.015, 0.0045);
        }
        onlineStats.onlineGames += 1;
        if (won) onlineStats.onlineWins += 1;
        updated = true;
      }
      const built = episodeBuiltDecks[idx];
      if (built) {
        const delta = won ? 0.045 : -0.03;
        if (built.jobId) {
          activeWeights.jobBias[built.jobId] = clamp((activeWeights.jobBias[built.jobId] || 0) + delta, -1.2, 1.2);
        }
        for (const sid of built.skills || []) {
          activeWeights.skillBias[sid] = clamp((activeWeights.skillBias[sid] || 0) + delta * 0.8, -1.5, 1.5);
        }
        updated = true;
      }
    }
    episodeTraces = {};
    episodeBuiltDecks = {};
    if (updated) saveOnlineOverlay();
    return getStats();
  }

  // --- RL Original Deck Builder ---

  const SYNERGY_PACKAGES = [
    { name: "クリムゾンウェーブ", jobs: ["sword_saint", "priest", "gunman", "warrior"], cards: ["073", "100", "035"] },
    { name: "インターステラー制御", jobs: ["priest", "sage", "knight", "ninja"], cards: ["091", "095", "075"] },
    { name: "盾ブーストスパイク", jobs: ["warrior", "knight", "samurai"], cards: ["012", "043", "024", "101"] },
    { name: "奇妙な飲料OTK", jobs: ["warrior", "sword_saint", "fighter", "assassin"], cards: ["014", "049", "102"] },
    { name: "魔刻虚無Ω", jobs: ["summoner", "priest", "sage"], cards: ["021", "076", "092", "001"] },
    { name: "腐食放火ロック", jobs: ["priest", "sage", "gunman"], cards: ["003", "065", "082", "001"] },
    { name: "帯電バースト", jobs: ["gunman", "archer", "assassin", "ninja"], cards: ["087", "088", "035"] },
    { name: "背炎の陣ガンマン", jobs: ["gunman", "assassin", "samurai"], cards: ["103", "032", "058"] },
    { name: "独裁大剣不沈艦", jobs: ["warrior", "vampire", "knight"], cards: ["084", "079", "069"] },
    { name: "終幕神淵コントロール", jobs: ["priest", "warrior", "sage"], cards: ["099", "015", "092"] },
    { name: "双剣龍殺し速攻", jobs: ["sword_saint", "fighter", "ninja", "assassin"], cards: ["077", "096", "022"] },
    { name: "幽閉デバフ地獄", jobs: ["imprisoner", "priest", "sage"], cards: ["091", "040", "099", "019"] },
    { name: "人狩り出血連撃", jobs: ["manhunter", "assassin", "ninja"], cards: ["010", "077", "100", "035"] },
    { name: "不死鳥リザレクション", jobs: ["phoenix", "vampire", "priest"], cards: ["071", "017", "102", "095"] },
    { name: "獣人超火力ラッシュ", jobs: ["beastman", "warrior", "sword_saint"], cards: ["001", "079", "104", "020"] },
    { name: "近衛盾ガード制御", jobs: ["knight", "warrior", "imprisoner", "manhunter"], cards: ["104", "012", "024", "101"] }
  ];

  function softmaxPick(items, scoreFn, temp = 0.45) {
    if (items.length === 0) return null;
    const scores = items.map(scoreFn);
    const maxS = Math.max(...scores);
    const exps = scores.map((s) => Math.exp((s - maxS) / Math.max(0.05, temp)));
    const sum = exps.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < items.length; i++) {
      r -= exps[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function buildRlDeck(slotCount = 5, difficulty = "apex") {
    const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);
    const temp = difficulty === "easy" ? 1.2 : difficulty === "normal" ? 0.65 : 0.4;

    const jobPrior = { priest: 0.35, sword_saint: 0.32, warrior: 0.3, gunman: 0.28, summoner: 0.22, fighter: 0.22, assassin: 0.2 };
    const pickedJob = softmaxPick(
      normalJobs,
      (j) => (jobPrior[j.id] || 0.1) + (activeWeights.jobBias[j.id] || 0) * 0.5,
      temp
    );

    const chosen = new Set();
    const pkgPool = SYNERGY_PACKAGES.slice();
    const numPkgs = slotCount >= 10 ? 2 : 1;
    for (let p = 0; p < numPkgs && pkgPool.length > 0; p++) {
      const pkg = softmaxPick(
        pkgPool,
        (pk) => {
          const jobFit = pk.jobs.includes(pickedJob.id) ? 0.65 : 0.0;
          const cardAvg = pk.cards.reduce((acc, id) => acc + (activeWeights.skillBias[id] || 0) * 0.4, 0) / pk.cards.length;
          return jobFit + cardAvg;
        },
        temp
      );
      if (!pkg) break;
      for (const cid of pkg.cards) {
        if (chosen.size < slotCount) chosen.add(cid);
      }
      pkgPool.splice(pkgPool.indexOf(pkg), 1);
    }

    const allEligible = DATA.NUMBERED_SKILLS.filter((s) => s.id !== "064" && !chosen.has(s.id));
    const stapleBonus = new Set(["035", "091", "015", "092", "022", "056", "075", "095", "073", "100", "031", "032", "076", "096", "071", "082", "001", "099", "102"]);
    while (chosen.size < slotCount && allEligible.length > 0) {
      const picked = softmaxPick(
        allEligible,
        (s) => (activeWeights.skillBias[s.id] || 0) * 0.5 + (stapleBonus.has(s.id) ? 0.4 : 0),
        temp
      );
      if (!picked) break;
      chosen.add(picked.id);
      const idx = allEligible.indexOf(picked);
      if (idx >= 0) allEligible.splice(idx, 1);
    }

    return { jobId: pickedJob.id, jobName: pickedJob.name, skills: [...chosen] };
  }

  // --- Setup / Draft / Mulligan Automation ---

  function autoSetupNpc(state, npcIdx, opts = {}) {
    const p = state.players[npcIdx];
    if (!p) return;
    const difficulty = opts.difficulty || "apex";
    const presetId = opts.presetId || "ai_auto";
    const isLawless = !!state.settings.lawlessMode;
    const isFree = !!state.settings.freeDeckMode;
    const isDraft = !!state.settings.draftBattleMode;
    const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);

    if (isFree || isLawless) {
      if (presetId === "ai_auto") {
        const built = buildRlDeck(isLawless ? 10 : 5, difficulty);
        episodeBuiltDecks[npcIdx] = { jobId: built.jobId, skills: built.skills };
        ENG.selectJob(state, npcIdx, built.jobId);
        ENG.setDraftSkills(state, npcIdx, built.skills);
        ENG.setPlayerReady(state, npcIdx, true, opts.npcName || `🧠 AI構築(${built.jobName})`);
        return;
      }
      const pool = getNpcDecks(isLawless ? "lawless" : "free");
      let deck = (presetId && presetId !== "random") ? (pool.find((d) => d.id === presetId) || null) : null;
      if (!deck && pool.length > 0) deck = pool[Math.floor(Math.random() * pool.length)];
      if (deck) {
        ENG.selectJob(state, npcIdx, deck.jobId);
        ENG.setDraftSkills(state, npcIdx, deck.skills);
        ENG.setPlayerReady(state, npcIdx, true, opts.npcName || `🤖 ${deck.jobName}(${deck.name.slice(0, 12)})`);
        return;
      }
    }

    const job = normalJobs[Math.floor(Math.random() * normalJobs.length)];
    ENG.selectJob(state, npcIdx, job.id);

    if (!isDraft && !isFree && !isLawless && difficulty !== "easy" && p.mulligansLeft > 0) {
      const weakIds = new Set(["006", "028", "050", "054", "066", "004"]);
      const rerollIdx = [];
      p.drawnSlots.forEach((sl, idx) => {
        const bias = activeWeights.skillBias[sl.skillId] || 0;
        if (weakIds.has(sl.skillId) || bias < -0.5) rerollIdx.push(idx);
      });
      if (rerollIdx.length > 0) ENG.mulliganSkills(state, npcIdx, rerollIdx);
    }

    if (!isDraft) ENG.setPlayerReady(state, npcIdx, true, opts.npcName || p.name);
  }

  function chooseDraftPick(state, npcIdx, difficulty = "apex") {
    const avail = (state.draftPool || []).filter((c) => c.pickedBy === null);
    if (avail.length === 0) return null;
    if (difficulty === "easy") return avail[Math.floor(Math.random() * avail.length)].skillId;
    const tierS = new Set(["073", "091", "076", "015", "092", "035", "100", "079", "056", "022", "082", "001", "071", "099", "096", "075", "031", "032", "069", "095", "102"]);
    let best = avail[0].skillId;
    let bestScore = -999;
    for (const c of avail) {
      let sc = (activeWeights.skillBias[c.skillId] || 0) * 0.9;
      if (tierS.has(c.skillId)) sc += 0.85;
      sc += Math.random() * 0.2;
      if (sc > bestScore) { bestScore = sc; best = c.skillId; }
    }
    return best;
  }

  // --- Pillar 3: League Self-Play Trainer (Latest MLP vs Snapshot Pool vs Preset Boss Decks) ---

  function runSingleLeagueGame(w, snapshotPool, eps, freeDecks, normalJobs) {
    const matchupRoll = Math.random();
    // 50% Latest Apex vs Latest Apex, 25% vs Past Snapshot, 25% vs Heuristic Boss
    const oppType = matchupRoll < 0.5 ? "self" : (matchupRoll < 0.75 && snapshotPool.length > 0) ? "snapshot" : "heuristic";
    const oppWeights = oppType === "snapshot" ? snapshotPool[Math.floor(Math.random() * snapshotPool.length)] : w;
    const oppDiff = oppType === "heuristic" ? "normal" : "apex";

    const modeRoll = Math.random();
    const usePresets = freeDecks.length >= 2 && modeRoll < 0.55;
    const useAiBuild = !usePresets && modeRoll < 0.8;

    const st = ENG.createGameState({
      hideSecretInfo: true,
      freeDeckMode: usePresets || useAiBuild,
      playerCount: 2,
      p0Name: "Apex-Main",
      p1Name: `League-${oppType}`
    });

    const builtJobs = [null, null];
    const builtSkills = [[], []];
    for (let i = 0; i < 2; i++) {
      if (usePresets) {
        const d = freeDecks[Math.floor(Math.random() * freeDecks.length)];
        ENG.selectJob(st, i, d.jobId);
        ENG.setDraftSkills(st, i, d.skills);
        builtJobs[i] = d.jobId;
        builtSkills[i] = d.skills;
      } else if (useAiBuild) {
        const b = buildRlDeck(5, "apex");
        ENG.selectJob(st, i, b.jobId);
        ENG.setDraftSkills(st, i, b.skills);
        builtJobs[i] = b.jobId;
        builtSkills[i] = b.skills;
      } else {
        const j = normalJobs[Math.floor(Math.random() * normalJobs.length)];
        ENG.selectJob(st, i, j.id);
        builtJobs[i] = j.id;
      }
      ENG.setPlayerReady(st, i, true);
    }

    const traces = [[], []];
    let steps = 0;
    while (st.phase === "battle" && steps < 150) {
      const actorIdx = st.activePlayer;
      const san = ENG.getSanitizedState(st, actorIdx);
      const isMain = actorIdx === 0;
      const act = chooseAction(st, actorIdx, isMain ? "apex" : oppDiff, {
        weights: isMain ? w : oppWeights,
        epsilon: isMain ? eps : (oppType === "self" ? eps : 0.05),
        fastTrain: true,
        skipTrace: true
      });
      traces[actorIdx].push({
        phi20: extractFeatures(san, actorIdx),
        phi48: extractFeatures48(san, actorIdx),
        skillId: act.skillId || "_other"
      });
      const res = ENG.performAction(st, actorIdx, act);
      if (!res || !res.ok) {
        ENG.performAction(st, actorIdx, { type: "wait", targetIdx: 1 - actorIdx, rpText: "" });
      }
      steps++;
    }

    if (st.phase === "finished" && (st.winner === 0 || st.winner === 1)) {
      updateWeightsFromTrace(w, traces[0], st.winner === 0 ? 1.0 : -1.0, 0.01, 0.0035);
      if (oppType === "self") {
        updateWeightsFromTrace(w, traces[1], st.winner === 1 ? 1.0 : -1.0, 0.01, 0.0035);
      }
      for (let i = 0; i < 2; i++) {
        const delta = st.winner === i ? 0.02 : -0.015;
        if (builtJobs[i]) w.jobBias[builtJobs[i]] = clamp((w.jobBias[builtJobs[i]] || 0) + delta, -1.2, 1.2);
        for (const sid of builtSkills[i]) {
          // Only update passive/auto-trigger skills via match outcome; active skills are learned via 1-step TD advantage!
          if (["050", "059", "064", "084", "092"].includes(sid)) {
            w.skillBias[sid] = clamp((w.skillBias[sid] || 0) + delta * 0.45, -1.5, 1.5);
          }
        }
      }
    } else if (st.players.length >= 2) {
      // Long control/stall game reached step cap: assign soft HP+shield advantage reward
      const r0 = (st.players[0].hp + (st.players[0].shield || 0)) / Math.max(1, st.players[0].maxHp);
      const r1 = (st.players[1].hp + (st.players[1].shield || 0)) / Math.max(1, st.players[1].maxHp);
      const softR = clamp((r0 - r1) * 0.8, -0.5, 0.5);
      if (Math.abs(softR) > 0.08) {
        updateWeightsFromTrace(w, traces[0], softR, 0.006, 0.002);
        if (oppType === "self") updateWeightsFromTrace(w, traces[1], -softR, 0.006, 0.002);
      }
    }
    w.trainedEpisodes += 1;
  }

  function roundWeights(w) {
    w.featureWeights = w.featureWeights.map((x) => Math.round(x * 10000) / 10000);
    for (const k of Object.keys(w.skillBias || {})) {
      w.skillBias[k] = Math.round(w.skillBias[k] * 10000) / 10000;
    }
    for (const k of Object.keys(w.jobBias || {})) {
      w.jobBias[k] = Math.round(w.jobBias[k] * 10000) / 10000;
    }
    w.mlp = roundMlp(w.mlp);
    return w;
  }

  function trainSelfPlayAsync(numGames = 100, onProgress = null) {
    return new Promise((resolve) => {
      const freeDecks = getNpcDecks("free");
      const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);
      const snapshotPool = [
        {
          featureWeights: [...activeWeights.featureWeights],
          skillBias: { ...activeWeights.skillBias },
          jobBias: { ...activeWeights.jobBias },
          mlp: cloneMlp(activeWeights.mlp)
        }
      ];
      let done = 0;
      const chunk = 3;

      function step() {
        const end = Math.min(numGames, done + chunk);
        for (; done < end; done++) {
          const eps = Math.max(0.06, 0.25 * (1 - done / numGames));
          runSingleLeagueGame(activeWeights, snapshotPool, eps, freeDecks, normalJobs);
          onlineStats.onlineGames += 1;
          onlineStats.leagueGames += 1;
          if (done > 0 && done % 25 === 0) {
            snapshotPool.push({
              featureWeights: [...activeWeights.featureWeights],
              skillBias: { ...activeWeights.skillBias },
              jobBias: { ...activeWeights.jobBias },
              mlp: cloneMlp(activeWeights.mlp)
            });
            if (snapshotPool.length > 5) snapshotPool.shift();
          }
        }
        if (onProgress) onProgress(done, numGames);
        if (done < numGames) {
          setTimeout(step, 0);
        } else {
          roundWeights(activeWeights);
          saveOnlineOverlay();
          resolve(getStats());
        }
      }
      setTimeout(step, 0);
    });
  }

  function trainSupremeLeagueAsync(numGames = 100, onProgress = null) {
    return new Promise((resolve) => {
      const freeDecks = getNpcDecks("free");
      const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);
      const snapshotPool = [cloneDeepMlp(activeSupreme.deepMlp)];
      let done = 0;
      const chunk = 2;

      function step() {
        const end = Math.min(numGames, done + chunk);
        for (; done < end; done++) {
          const progressRatio = done / Math.max(1, numGames);
          // Cosine LR decay (0.0028 -> 0.0005)
          const lr = 0.0005 + 0.0023 * 0.5 * (1 + Math.cos(Math.PI * progressRatio));
          const eps = Math.max(0.05, 0.22 * (1 - progressRatio));

          const roll = Math.random();
          // 45% Supreme vs Supreme, 30% Supreme vs 12万戦 上級NN, 25% Supreme vs Past Supreme Snapshot
          const oppKind = roll < 0.45 ? "self" : (roll < 0.75 ? "upper120k" : "snapshot");
          const oppDm = oppKind === "snapshot" ? snapshotPool[Math.floor(Math.random() * snapshotPool.length)] : activeSupreme.deepMlp;

          const modeRoll = Math.random();
          const usePresets = freeDecks.length >= 2 && modeRoll < 0.55;
          const useAiBuild = !usePresets && modeRoll < 0.8;
          const st = ENG.createGameState({
            hideSecretInfo: true,
            freeDeckMode: usePresets || useAiBuild,
            playerCount: 2,
            p0Name: "Supreme-Main",
            p1Name: `League-${oppKind}`
          });

          for (let i = 0; i < 2; i++) {
            if (usePresets) {
              const d = freeDecks[Math.floor(Math.random() * freeDecks.length)];
              ENG.selectJob(st, i, d.jobId);
              ENG.setDraftSkills(st, i, d.skills);
            } else if (useAiBuild) {
              const b = buildRlDeck(5, "supreme");
              ENG.selectJob(st, i, b.jobId);
              ENG.setDraftSkills(st, i, b.skills);
            } else {
              const j = normalJobs[Math.floor(Math.random() * normalJobs.length)];
              ENG.selectJob(st, i, j.id);
            }
            ENG.setPlayerReady(st, i, true);
          }

          const traces = [[], []];
          let steps = 0;
          while (st.phase === "battle" && steps < 150) {
            const actorIdx = st.activePlayer;
            const san = ENG.getSanitizedState(st, actorIdx);
            const isMain = actorIdx === 0;
            const act = chooseAction(st, actorIdx, isMain ? "supreme" : (oppKind === "upper120k" ? "rl" : "supreme"), {
              weights: activeWeights,
              deepMlp: isMain ? activeSupreme.deepMlp : oppDm,
              epsilon: isMain ? eps : (oppKind === "self" ? eps : 0.04),
              fastTrain: true,
              skipTrace: true
            });
            traces[actorIdx].push({
              phi48: extractFeatures48(san, actorIdx),
              skillId: act.skillId || "_other"
            });
            const res = ENG.performAction(st, actorIdx, act);
            if (!res || !res.ok) {
              ENG.performAction(st, actorIdx, { type: "wait", targetIdx: 1 - actorIdx, rpText: "" });
            }
            steps++;
          }

          if (st.phase === "finished" && (st.winner === 0 || st.winner === 1)) {
            updateDeepMlpFromTrace(activeSupreme.deepMlp, traces[0], st.winner === 0 ? 1.0 : -1.0, lr);
            if (oppKind === "self") {
              updateDeepMlpFromTrace(activeSupreme.deepMlp, traces[1], st.winner === 1 ? 1.0 : -1.0, lr);
            }
          } else if (st.players.length >= 2) {
            const r0 = (st.players[0].hp + (st.players[0].shield || 0)) / Math.max(1, st.players[0].maxHp);
            const r1 = (st.players[1].hp + (st.players[1].shield || 0)) / Math.max(1, st.players[1].maxHp);
            const softR = clamp((r0 - r1) * 0.8, -0.5, 0.5);
            if (Math.abs(softR) > 0.08) {
              updateDeepMlpFromTrace(activeSupreme.deepMlp, traces[0], softR, lr * 0.6);
              if (oppKind === "self") {
                updateDeepMlpFromTrace(activeSupreme.deepMlp, traces[1], -softR, lr * 0.6);
              }
            }
          }
          onlineStats.onlineGames += 1;
          onlineStats.leagueGames += 1;
          if (done > 0 && done % 30 === 0) {
            snapshotPool.push(cloneDeepMlp(activeSupreme.deepMlp));
            if (snapshotPool.length > 5) snapshotPool.shift();
          }
        }
        if (onProgress) onProgress(done, numGames);
        if (done < numGames) {
          setTimeout(step, 0);
        } else {
          activeSupreme.deepMlp = roundDeepMlp(activeSupreme.deepMlp);
          saveOnlineOverlay();
          resolve(getStats());
        }
      }
      setTimeout(step, 0);
    });
  }

  function exportSupremeWeights() {
    return {
      version: 3,
      deepMlp: roundDeepMlp(activeSupreme.deepMlp)
    };
  }

  function importSupremeWeights(obj) {
    if (!obj || !isValidDeepMlp(obj.deepMlp)) return false;
    activeSupreme = { version: 3, deepMlp: cloneDeepMlp(obj.deepMlp) };
    baseSupreme = { version: 3, deepMlp: cloneDeepMlp(obj.deepMlp) };
    saveOnlineOverlay();
    return true;
  }

  function exportWeights() {
    const out = {
      version: 2,
      trainedEpisodes: Math.max(activeWeights.trainedEpisodes || 0, (baseWeights.trainedEpisodes || 0) + (onlineStats.onlineGames || 0)),
      featureWeights: activeWeights.featureWeights.map((x) => Math.round(x * 10000) / 10000),
      skillBias: {},
      jobBias: {},
      mlp: roundMlp(activeWeights.mlp)
    };
    for (const k of Object.keys(activeWeights.skillBias || {})) {
      out.skillBias[k] = Math.round(activeWeights.skillBias[k] * 10000) / 10000;
    }
    for (const k of Object.keys(activeWeights.jobBias || {})) {
      out.jobBias[k] = Math.round(activeWeights.jobBias[k] * 10000) / 10000;
    }
    return out;
  }

  function importWeights(obj) {
    if (!obj || !Array.isArray(obj.featureWeights) || obj.featureWeights.length !== FEATURE_DIM) return false;
    activeWeights = {
      version: obj.version || 2,
      trainedEpisodes: Number(obj.trainedEpisodes) || 0,
      featureWeights: obj.featureWeights.map(Number),
      skillBias: { ...(obj.skillBias || {}) },
      jobBias: { ...(obj.jobBias || {}) },
      mlp: isValidMlp(obj.mlp) ? cloneMlp(obj.mlp) : createFreshMlp()
    };
    baseWeights = {
      version: activeWeights.version,
      trainedEpisodes: activeWeights.trainedEpisodes,
      featureWeights: [...activeWeights.featureWeights],
      skillBias: { ...activeWeights.skillBias },
      jobBias: { ...activeWeights.jobBias },
      mlp: cloneMlp(activeWeights.mlp)
    };
    activeSupreme = {
      version: 3,
      deepMlp: cloneDeepMlp(baseSupreme.deepMlp)
    };
    try {
      const sRaw = localStorage.getItem(SUPREME_STORAGE_KEY);
      if (sRaw) {
        const sSaved = JSON.parse(sRaw);
        if (sSaved && isValidDeepMlp(sSaved.deepMlp)) {
          activeSupreme.deepMlp = cloneDeepMlp(sSaved.deepMlp);
        }
      }
    } catch {}
    onlineStats = { onlineGames: 0, onlineWins: 0, leagueGames: 0 };
    saveOnlineOverlay();
    return true;
  }

  // --- Human & NPC Battle Replay Recorder + Multi-File Offline RL Trainer ---

  let activeReplaySteps = [];
  let activeReplayMatchId = null;

  function loadStoredReplays() {
    try {
      const raw = localStorage.getItem(REPLAY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveStoredReplays(list) {
    try {
      const trimmed = list.length > MAX_STORED_REPLAYS ? list.slice(list.length - MAX_STORED_REPLAYS) : list;
      localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // If quota exceeded, keep most recent 80 matches
      try {
        localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(list.slice(-80)));
      } catch {}
    }
  }

  function resetActiveReplay() {
    activeReplaySteps = [];
    activeReplayMatchId = `m_${Date.now()}_${Math.floor(Math.random() * 1e6).toString(36)}`;
  }

  function recordTurnForReplay(state, actorIdx, action, isHuman) {
    if (!state || state.phase !== "battle") return;
    if (state.settings && state.settings.verifyMode) return; // Skip sandbox verify matches
    if (!activeReplayMatchId) resetActiveReplay();
    const san = ENG.getSanitizedState(state, actorIdx);
    const phi64 = extractFeatures48(san, actorIdx);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const skillId = action && action.type === "skill" ? action.skillId : (action && action.type ? `_${action.type}` : "_other");
    activeReplaySteps.push({
      actorIdx,
      isHuman: !!isHuman,
      skillId,
      phi20: phi64.slice(0, FEATURE_DIM).map(r3),
      phi64: phi64.map(r3)
    });
  }

  function finalizeMatchReplay(state, npcIndices = []) {
    if (!state || state.phase !== "finished") return null;
    if (state.settings && state.settings.verifyMode) return null;
    if (!activeReplaySteps || activeReplaySteps.length < 2) {
      resetActiveReplay();
      return null;
    }
    const npcSet = new Set(npcIndices || []);
    const mode = state.settings.lawlessMode ? "lawless" : state.settings.freeDeckMode ? "free" : state.settings.draftBattleMode ? "draft" : "normal";
    const matchObj = {
      id: activeReplayMatchId || `m_${Date.now()}_${Math.floor(Math.random() * 1e6).toString(36)}`,
      recordedAt: new Date().toISOString(),
      mode,
      isNpcMatch: npcSet.size > 0,
      winner: state.winner,
      players: (state.players || []).map((p) => ({
        index: p.index,
        isHuman: !npcSet.has(p.index),
        jobId: p.jobId,
        skills: (p.drawnSlots || []).map((sl) => sl.skillId).filter((id) => id && id !== "???")
      })),
      steps: activeReplaySteps
    };

    const stored = loadStoredReplays();
    if (!stored.some((m) => m.id === matchObj.id)) {
      stored.push(matchObj);
      saveStoredReplays(stored);
    }

    // Immediate imitation learning from human winner's trace!
    const winnerPlayer = matchObj.players.find((p) => p.index === matchObj.winner);
    if (winnerPlayer && winnerPlayer.isHuman) {
      const winTrace = matchObj.steps
        .filter((s) => s.actorIdx === matchObj.winner)
        .map((s) => ({ phi20: s.phi20, phi48: s.phi64, skillId: s.skillId }));
      if (winTrace.length > 0) {
        updateWeightsFromTrace(activeWeights, winTrace, 1.0, 0.014, 0.0045);
        updateDeepMlpFromTrace(activeSupreme.deepMlp, winTrace, 1.0, 0.003);
        if (winnerPlayer.jobId) {
          activeWeights.jobBias[winnerPlayer.jobId] = clamp((activeWeights.jobBias[winnerPlayer.jobId] || 0) + 0.025, -1.2, 1.2);
        }
        saveOnlineOverlay();
      }
    }

    resetActiveReplay();
    return matchObj;
  }

  function getReplayStats() {
    const list = loadStoredReplays();
    let stepCount = 0;
    let humanWins = 0;
    let pvpCount = 0;
    let npcCount = 0;
    for (const m of list) {
      stepCount += (m.steps && m.steps.length) || 0;
      const wp = (m.players || []).find((p) => p.index === m.winner);
      if (wp && wp.isHuman) humanWins++;
      if (m.isNpcMatch) npcCount++;
      else pvpCount++;
    }
    return { matchCount: list.length, stepCount, humanWins, pvpCount, npcCount };
  }

  function importExternalReplay(matchObj) {
    if (!matchObj || !Array.isArray(matchObj.steps) || matchObj.steps.length === 0) return false;
    const stored = loadStoredReplays();
    const id = matchObj.id || `m_${Date.now()}_${Math.floor(Math.random() * 1e6).toString(36)}`;
    if (stored.some((m) => m.id === id)) return false;
    stored.push({ ...matchObj, id });
    saveStoredReplays(stored);
    return true;
  }

  function exportReplays() {
    const matches = loadStoredReplays();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      matchCount: matches.length,
      matches
    };
  }

  function clearReplays() {
    try { localStorage.removeItem(REPLAY_STORAGE_KEY); } catch {}
    resetActiveReplay();
  }

  function trainFromReplays(inputs, opts = {}) {
    const tier = opts.tier || "both"; // "upper" | "supreme" | "both"
    const epochs = Math.max(1, Math.min(100, Number(opts.epochs) || 12));
    const seen = new Set();
    const matches = [];
    const arr = Array.isArray(inputs) ? inputs : [inputs];
    for (const item of arr) {
      if (!item) continue;
      const list = Array.isArray(item.matches) ? item.matches : (Array.isArray(item) ? item : (item.steps ? [item] : []));
      for (const m of list) {
        if (!m || !Array.isArray(m.steps) || m.steps.length === 0) continue;
        const key = m.id || `${m.recordedAt || ""}_${m.steps.length}_${m.winner}`;
        if (seen.has(key)) continue;
        seen.add(key);
        matches.push(m);
      }
    }
    if (matches.length === 0) return { trainedMatches: 0, trainedSteps: 0, epochs: 0 };

    let totalStepsTrained = 0;
    for (let ep = 0; ep < epochs; ep++) {
      // Fisher-Yates shuffle each epoch
      for (let i = matches.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [matches[i], matches[j]] = [matches[j], matches[i]];
      }
      for (const m of matches) {
        const byPlayer = {};
        for (const s of m.steps) {
          if (!Array.isArray(s.phi64) || s.phi64.length !== MLP_IN) continue;
          if (!byPlayer[s.actorIdx]) byPlayer[s.actorIdx] = { isHuman: !!s.isHuman, trace: [] };
          byPlayer[s.actorIdx].trace.push({
            phi20: Array.isArray(s.phi20) && s.phi20.length === FEATURE_DIM ? s.phi20 : s.phi64.slice(0, FEATURE_DIM),
            phi48: s.phi64,
            skillId: s.skillId || "_other"
          });
        }
        for (const [pIdxStr, bundle] of Object.entries(byPlayer)) {
          const pIdx = Number(pIdxStr);
          const won = m.winner === pIdx;
          const reward = won ? 1.0 : -1.0;
          // Human trajectories receive 1.5x learning weight for stronger imitation!
          const mult = bundle.isHuman ? 1.5 : 1.0;
          if (tier === "upper" || tier === "both") {
            updateWeightsFromTrace(activeWeights, bundle.trace, reward, 0.01 * mult, 0.0035 * mult);
          }
          if (tier === "supreme" || tier === "both") {
            updateDeepMlpFromTrace(activeSupreme.deepMlp, bundle.trace, reward, 0.0024 * mult);
          }
          totalStepsTrained += bundle.trace.length;
        }
        if ((tier === "upper" || tier === "both") && ep === 0) {
          for (const pl of (m.players || [])) {
            const delta = m.winner === pl.index ? (pl.isHuman ? 0.03 : 0.02) : (pl.isHuman ? -0.02 : -0.015);
            if (pl.jobId) activeWeights.jobBias[pl.jobId] = clamp((activeWeights.jobBias[pl.jobId] || 0) + delta, -1.2, 1.2);
            for (const sid of (pl.skills || [])) {
              if (["050", "059", "064", "084", "092"].includes(sid)) {
                activeWeights.skillBias[sid] = clamp((activeWeights.skillBias[sid] || 0) + delta * 0.45, -1.5, 1.5);
              }
            }
          }
        }
      }
    }

    if (tier === "upper" || tier === "both") {
      activeWeights.trainedEpisodes = (activeWeights.trainedEpisodes || 0) + matches.length;
      roundWeights(activeWeights);
    }
    if (tier === "supreme" || tier === "both") {
      activeSupreme.deepMlp = roundDeepMlp(activeSupreme.deepMlp);
    }
    saveOnlineOverlay();
    return { trainedMatches: matches.length, trainedSteps: totalStepsTrained, epochs };
  }

  return {
    init,
    getNpcDecks,
    getStats,
    resetOnlineLearning,
    exportWeights,
    importWeights,
    exportSupremeWeights,
    importSupremeWeights,
    startMatchEpisode,
    chooseAction,
    recordMatchOutcome,
    resetActiveReplay,
    recordTurnForReplay,
    finalizeMatchReplay,
    importExternalReplay,
    getReplayStats,
    exportReplays,
    clearReplays,
    trainFromReplays,
    autoSetupNpc,
    buildRlDeck,
    chooseDraftPick,
    trainSelfPlayAsync,
    trainSupremeLeagueAsync
  };
})();
