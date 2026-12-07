// Myoct! RPCG - 3-Tier NPC AI & Reinforcement Learning Engine (Easy / Normal / RL-Hybrid + Online TD Learning)

window.MYOCT_AI = (function () {
  const DATA = window.MYOCT_DATA;
  const ENG = window.MYOCT_ENGINE;

  const STORAGE_KEY = "myoct_rl_online_v1";
  const FEATURE_DIM = 20;

  // Baseline hand-crafted prior weights (refined by self-play pre-training in ai_weights.json + online TD updates)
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
    0.35,  // 15: exiledDiff (oppExiled - myExiled)
    0.05,  // 16: turnNorm
    -0.75, // 17: aliveOppsNorm (fewer living opponents is better)
    0.60,  // 18: myKillThreat
    0.0    // 19: bias
  ];

  let baseWeights = {
    version: 1,
    trainedEpisodes: 0,
    featureWeights: [...PRIOR_FEATURE_WEIGHTS],
    skillBias: {},
    jobBias: {}
  };

  let activeWeights = {
    version: 1,
    trainedEpisodes: 0,
    featureWeights: [...PRIOR_FEATURE_WEIGHTS],
    skillBias: {},
    jobBias: {}
  };

  let onlineStats = {
    onlineGames: 0,
    onlineWins: 0
  };

  let npcDecks = [];
  let episodeTraces = {}; // npcIdx -> [{ phi, skillId }]
  let episodeBuiltDecks = {}; // npcIdx -> { jobId, skills } for deck-building RL evolution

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
            version: w.version || 1,
            trainedEpisodes: Number(w.trainedEpisodes) || 0,
            featureWeights: w.featureWeights.map(Number),
            skillBias: { ...(w.skillBias || {}) },
            jobBias: { ...(w.jobBias || {}) }
          };
        }
      }
    } catch {}

    loadOnlineOverlay();
    return { decks: npcDecks.length, trainedEpisodes: baseWeights.trainedEpisodes, ...onlineStats };
  }

  function loadOnlineOverlay() {
    activeWeights = {
      version: baseWeights.version,
      trainedEpisodes: baseWeights.trainedEpisodes,
      featureWeights: [...baseWeights.featureWeights],
      skillBias: { ...baseWeights.skillBias },
      jobBias: { ...(baseWeights.jobBias || {}) }
    };
    onlineStats = { onlineGames: 0, onlineWins: 0 };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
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
      if (saved && saved.onlineStats) {
        onlineStats.onlineGames = Number(saved.onlineStats.onlineGames) || 0;
        onlineStats.onlineWins = Number(saved.onlineStats.onlineWins) || 0;
      }
    } catch {}
  }

  function saveOnlineOverlay() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: activeWeights.version,
          featureWeights: activeWeights.featureWeights,
          skillBias: activeWeights.skillBias,
          jobBias: activeWeights.jobBias,
          onlineStats
        })
      );
    } catch {}
  }

  function resetOnlineLearning() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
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
      onlineGames: onlineStats.onlineGames,
      onlineWins: onlineStats.onlineWins
    };
  }

  // --- Feature Extraction (strictly from sanitized state: zero peeking!) ---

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
    if (!me || me.hp <= 0) {
      return new Array(FEATURE_DIM).fill(0);
    }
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
    const countExiled = (p) =>
      (p.drawnSlots || []).filter((sl) => sl.exiled).length;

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

  function dot(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
  }

  function valueOfState(sanState, playerIdx, weights = activeWeights) {
    if (sanState.phase === "finished") {
      return sanState.winner === playerIdx ? 1.0 : -1.0;
    }
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -1.0;
    const phi = extractFeatures(sanState, playerIdx);
    return Math.tanh(dot(weights.featureWeights, phi));
  }

  function evalHeuristic(sanState, playerIdx) {
    if (sanState.phase === "finished") {
      return sanState.winner === playerIdx ? 5.0 : -5.0;
    }
    const me = sanState.players[playerIdx];
    if (!me || me.hp <= 0) return -5.0;
    const phi = extractFeatures(sanState, playerIdx);
    return Math.tanh(dot(PRIOR_FEATURE_WEIGHTS, phi));
  }

  // --- Legal Action Enumeration ---

  function pickBestReloadTarget(me) {
    const exiled = [...(me.initialSlots || []), ...(me.drawnSlots || [])].filter(
      (sl) => sl.exiled && !(me.reloadedIds || []).includes(sl.skillId)
    );
    if (exiled.length === 0) return null;
    const priority = ["076", "082", "057", "071", "092", "069", "049", "003", "065", "035"];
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

    // Primary target (lowest effective HP) + all targets for offensive/obstruction actions
    const actions = [];
    const primaryTarget = livingOpps.slice().sort((a, b) => (a.hp + a.shield) - (b.hp + b.shield))[0].index;

    // 1. Normal attack (per living opponent)
    const canNormal =
      me.blindTurns <= 0 &&
      me.coldSleepTurns <= 0 &&
      !(me.dragonSlayerActive && me.dragonSlayerNormalCd > 0);
    if (canNormal) {
      for (const o of livingOpps) {
        actions.push({ type: "normal_attack", targetIdx: o.index, skillId: "_normal" });
      }
    }

    // 2. Dragon Slayer Strike
    if (me.dragonSlayerActive && me.dragonSlayerStrikeReady) {
      for (const o of livingOpps) {
        actions.push({ type: "dragon_slayer_strike", targetIdx: o.index, skillId: "_dragon_strike" });
      }
    }

    // 3. Archer Draw
    if (me.jobId === "archer" && !me.pendingArcherCharge && !me.activeArcherCharge) {
      actions.push({ type: "archer_draw", targetIdx: primaryTarget, skillId: "_archer_draw" });
    }

    // 4. All usable skills (initial + drawn)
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

    // 5. Wait/Pass (always legal; useful for 096 Dragon Slayer or when silenced/cold-sleeping)
    actions.push({ type: "wait", targetIdx: primaryTarget, skillId: "_wait" });
    return actions;
  }

  // --- Rollout & Lookahead Evaluation ---

  function makeSimState(sanState, npcIdx) {
    const sim = deepClone(sanState);
    // Replace any hidden opponent slots ("???") with harmless dummy placeholders so engine never crashes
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

  function evaluateActionOnce(sanState, npcIdx, action, mode, weights, chainDepth) {
    const sim = makeSimState(sanState, npcIdx);
    const res = ENG.performAction(sim, npcIdx, { ...action, rpText: "" });
    if (!res || !res.ok) return -9.0;

    if (sim.phase === "finished") {
      return sim.winner === npcIdx ? 5.0 : -5.0;
    }

    // If this was an ［即効］ skill and it's STILL our turn, look 1 step further!
    if (sim.activePlayer === npcIdx && chainDepth > 0 && sim.players[npcIdx].hp > 0) {
      const followUps = enumerateActions(sim, npcIdx).filter((a) => a.type !== "wait");
      let bestFollow = -9.0;
      const maxCheck = Math.min(followUps.length, 8);
      for (let i = 0; i < maxCheck; i++) {
        const sc = evaluateActionOnce(sim, npcIdx, followUps[i], mode, weights, chainDepth - 1);
        if (sc > bestFollow) bestFollow = sc;
      }
      if (bestFollow > -8.0) return bestFollow + 0.08; // slight bonus for productive instant chain
    }

    const v = valueOfState(sim, npcIdx, weights);
    const h = evalHeuristic(sim, npcIdx);
    const bias = (weights.skillBias && weights.skillBias[action.skillId]) ? weights.skillBias[action.skillId] : 0;

    if (mode === "normal") {
      return h + (action.type === "wait" ? -0.25 : 0);
    }
    return 0.65 * v + 0.35 * h + 0.14 * bias + (action.type === "wait" ? -0.22 : 0);
  }

  function scoreAction(sanState, npcIdx, action, mode, weights, samples = 2, chainDepth = 1) {
    let total = 0;
    for (let s = 0; s < samples; s++) {
      total += evaluateActionOnce(sanState, npcIdx, action, mode, weights, chainDepth);
    }
    return total / samples;
  }

  function buildRpText(action, sanState, npcIdx) {
    const me = sanState.players[npcIdx];
    const opp = sanState.players[action.targetIdx] || sanState.players.find((p) => p.index !== npcIdx);
    if (action.type === "normal_attack") {
      return `${opp ? opp.name + "へ" : ""}通常攻撃を仕掛けた！`;
    }
    if (action.type === "dragon_slayer_strike") {
      return `🐉 龍殺しの一撃を放つ！`;
    }
    if (action.type === "archer_draw") {
      return `🏹 静かに弦を引き絞った…`;
    }
    if (action.type === "wait") {
      return me && me.dragonSlayerActive ? `🐉 龍殺しの構えで様子を見た…` : `状況を窺っている…`;
    }
    const def = DATA.getSkill(action.skillId);
    return def ? `「${def.name}」を発動！` : `スキルを発動！`;
  }

  // --- Main Decision Entry Point ---

  function startMatchEpisode() {
    episodeTraces = {};
    episodeBuiltDecks = {};
  }

  function chooseAction(fullState, npcIdx, difficulty = "rl", opts = {}) {
    const sanState = ENG.getSanitizedState(fullState, npcIdx);
    const actions = enumerateActions(sanState, npcIdx);
    if (actions.length === 0) {
      return { type: "wait", targetIdx: 0, rpText: "行動不能…" };
    }
    if (actions.length === 1) {
      return { ...actions[0], rpText: buildRpText(actions[0], sanState, npcIdx) };
    }

    const weights = opts.weights || activeWeights;
    const epsilon = typeof opts.epsilon === "number" ? opts.epsilon : 0;

    let chosen = actions[0];

    if (difficulty === "easy") {
      // Easy: avoid pass unless only option, lightly favor heal when low HP, otherwise random with tiny heuristic nudge
      const nonPass = actions.filter((a) => a.type !== "wait");
      const pool = nonPass.length > 0 ? nonPass : actions;
      const me = sanState.players[npcIdx];
      if (me && me.hp < me.maxHp * 0.45 && Math.random() < 0.65) {
        const healAct = pool.find((a) => ["init_sacred_prayer", "056", "069", "082", "095", "044"].includes(a.skillId));
        if (healAct) chosen = healAct;
        else chosen = pool[Math.floor(Math.random() * pool.length)];
      } else if (Math.random() < 0.45) {
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        // Pick best of 3 random candidates
        const sample = [];
        for (let i = 0; i < Math.min(3, pool.length); i++) {
          sample.push(pool[Math.floor(Math.random() * pool.length)]);
        }
        let bestS = -999;
        for (const a of sample) {
          const sc = scoreAction(sanState, npcIdx, a, "normal", weights, 1, 0);
          if (sc > bestS) { bestS = sc; chosen = a; }
        }
      }
    } else if (difficulty === "normal") {
      let bestS = -999;
      for (const a of actions) {
        const sc = scoreAction(sanState, npcIdx, a, "normal", weights, 2, 1) + (Math.random() - 0.5) * 0.04;
        if (sc > bestS) { bestS = sc; chosen = a; }
      }
    } else {
      // RL-Hybrid (Upper tier)
      if (epsilon > 0 && Math.random() < epsilon) {
        const nonPass = actions.filter((a) => a.type !== "wait");
        const pool = nonPass.length > 0 ? nonPass : actions;
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        const samples = opts.fastTrain ? 1 : 3;
        const depth = opts.fastTrain ? 1 : 2;
        let bestS = -999;
        for (const a of actions) {
          const sc = scoreAction(sanState, npcIdx, a, "rl", weights, samples, depth) + (Math.random() - 0.5) * 0.015;
          if (sc > bestS) { bestS = sc; chosen = a; }
        }
      }

      if (!opts.skipTrace) {
        if (!episodeTraces[npcIdx]) episodeTraces[npcIdx] = [];
        episodeTraces[npcIdx].push({
          phi: extractFeatures(sanState, npcIdx),
          skillId: chosen.skillId || "_other"
        });
      }
    }

    return { ...chosen, rpText: buildRpText(chosen, sanState, npcIdx) };
  }

  // --- Online TD(lambda) Learning ---

  function updateWeightsFromTrace(weights, trace, finalReward, lr = 0.015) {
    if (!trace || trace.length === 0) return;
    const gamma = 0.96;
    let G = finalReward;

    for (let t = trace.length - 1; t >= 0; t--) {
      const { phi, skillId } = trace[t];
      const v = Math.tanh(dot(weights.featureWeights, phi));
      const delta = G - v;
      const gradScale = lr * delta * (1 - v * v);
      for (let i = 0; i < FEATURE_DIM; i++) {
        weights.featureWeights[i] = clamp(weights.featureWeights[i] + gradScale * phi[i], -3.0, 3.0);
      }
      if (skillId && skillId !== "_wait" && skillId !== "_other") {
        const cur = weights.skillBias[skillId] || 0;
        weights.skillBias[skillId] = clamp(cur + 0.02 * delta, -1.5, 1.5);
      }
      G = gamma * G;
    }
  }

  function recordMatchOutcome(winnerIdx, rlNpcIndices = []) {
    let updated = false;
    for (const idx of rlNpcIndices) {
      const trace = episodeTraces[idx];
      const won = winnerIdx === idx;
      if (trace && trace.length > 0) {
        updateWeightsFromTrace(activeWeights, trace, won ? 1.0 : -1.0, 0.016);
        onlineStats.onlineGames += 1;
        if (won) onlineStats.onlineWins += 1;
        updated = true;
      }
      // Evolve deck-building weights (jobBias + deck skillBias) when NPC used AI Auto-Build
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

  // --- RL Original Deck Builder (Synergy Packages + Learned Softmax Evolution) ---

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
    { name: "双剣龍殺し速攻", jobs: ["sword_saint", "fighter", "ninja", "assassin"], cards: ["077", "096", "022"] }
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

  function buildRlDeck(slotCount = 5, difficulty = "rl") {
    const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);
    const temp = difficulty === "easy" ? 1.2 : difficulty === "normal" ? 0.65 : 0.4;

    // 1. Pick Job via learned jobBias
    const jobPrior = { priest: 0.35, sword_saint: 0.32, warrior: 0.3, gunman: 0.28, summoner: 0.22, fighter: 0.22, assassin: 0.2 };
    const pickedJob = softmaxPick(
      normalJobs,
      (j) => (jobPrior[j.id] || 0.1) + (activeWeights.jobBias[j.id] || 0),
      temp
    );

    // 2. Pick 1-2 compatible Synergy Packages weighted by learned skillBias
    const chosen = new Set();
    const pkgPool = SYNERGY_PACKAGES.slice();
    const numPkgs = slotCount >= 10 ? 2 : 1;
    for (let p = 0; p < numPkgs && pkgPool.length > 0; p++) {
      const pkg = softmaxPick(
        pkgPool,
        (pk) => {
          const jobFit = pk.jobs.includes(pickedJob.id) ? 0.65 : 0.0;
          const cardAvg = pk.cards.reduce((acc, id) => acc + (activeWeights.skillBias[id] || 0), 0) / pk.cards.length;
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

    // 3. Fill remaining slots with high-value skills via learned skillBias + role diversity
    const allEligible = DATA.NUMBERED_SKILLS.filter((s) => s.id !== "064" && !chosen.has(s.id));
    const stapleBonus = new Set(["035", "091", "015", "092", "022", "056", "075", "095", "073", "100", "031", "032", "076", "096", "071", "082", "001"]);
    while (chosen.size < slotCount && allEligible.length > 0) {
      const picked = softmaxPick(
        allEligible,
        (s) => (activeWeights.skillBias[s.id] || 0) + (stapleBonus.has(s.id) ? 0.35 : 0),
        temp
      );
      if (!picked) break;
      chosen.add(picked.id);
      const idx = allEligible.indexOf(picked);
      if (idx >= 0) allEligible.splice(idx, 1);
    }

    return {
      jobId: pickedJob.id,
      jobName: pickedJob.name,
      skills: [...chosen]
    };
  }

  // --- Setup / Draft / Mulligan Automation ---

  function autoSetupNpc(state, npcIdx, opts = {}) {
    const p = state.players[npcIdx];
    if (!p) return;
    const difficulty = opts.difficulty || "rl";
    const presetId = opts.presetId || "random";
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
      let deck = null;
      if (presetId && presetId !== "random") {
        deck = pool.find((d) => d.id === presetId) || null;
      }
      if (!deck && pool.length > 0) {
        deck = pool[Math.floor(Math.random() * pool.length)];
      }
      if (deck) {
        ENG.selectJob(state, npcIdx, deck.jobId);
        ENG.setDraftSkills(state, npcIdx, deck.skills);
        ENG.setPlayerReady(state, npcIdx, true, opts.npcName || `🤖 ${deck.jobName}(${deck.name.slice(0, 12)})`);
        return;
      }
    }

    // Normal or Draft mode: pick job
    const job = normalJobs[Math.floor(Math.random() * normalJobs.length)];
    ENG.selectJob(state, npcIdx, job.id);

    // Smart mulligan for Normal mode (normal / rl)
    if (!isDraft && !isFree && !isLawless && difficulty !== "easy" && p.mulligansLeft > 0) {
      const weakIds = new Set(["006", "028", "050", "054", "066", "004"]);
      const rerollIdx = [];
      p.drawnSlots.forEach((sl, idx) => {
        const bias = activeWeights.skillBias[sl.skillId] || 0;
        if (weakIds.has(sl.skillId) || bias < -0.25) rerollIdx.push(idx);
      });
      if (rerollIdx.length > 0) {
        ENG.mulliganSkills(state, npcIdx, rerollIdx);
      }
    }

    if (!isDraft) {
      ENG.setPlayerReady(state, npcIdx, true, opts.npcName || p.name);
    }
  }

  function chooseDraftPick(state, npcIdx, difficulty = "rl") {
    const avail = (state.draftPool || []).filter((c) => c.pickedBy === null);
    if (avail.length === 0) return null;
    if (difficulty === "easy") {
      return avail[Math.floor(Math.random() * avail.length)].skillId;
    }
    const tierS = new Set(["073", "091", "076", "015", "092", "035", "100", "079", "056", "022", "082", "001", "071", "099", "096", "075", "031", "032", "069", "095"]);
    let best = avail[0].skillId;
    let bestScore = -999;
    for (const c of avail) {
      let sc = (activeWeights.skillBias[c.skillId] || 0) * 1.5;
      if (tierS.has(c.skillId)) sc += 0.8;
      sc += Math.random() * 0.25;
      if (sc > bestScore) { bestScore = sc; best = c.skillId; }
    }
    return best;
  }

  // --- Headless Self-Play Trainer (used for pre-training ai_weights.json & in-browser +100 training) ---

  function runSingleSelfPlayGame(w, eps, usePresetsRatio, freeDecks, normalJobs) {
    const rMode = Math.random();
    const usePresets = freeDecks.length >= 2 && rMode < usePresetsRatio;
    const useAiBuild = !usePresets && rMode < usePresetsRatio + 0.25;
    const st = ENG.createGameState({
      hideSecretInfo: true,
      freeDeckMode: usePresets || useAiBuild,
      playerCount: 2,
      p0Name: "RL-A",
      p1Name: "RL-B"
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
        const b = buildRlDeck(5, "rl");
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
    while (st.phase === "battle" && steps < 85) {
      const actorIdx = st.activePlayer;
      const san = ENG.getSanitizedState(st, actorIdx);
      const act = chooseAction(st, actorIdx, "rl", { weights: w, epsilon: eps, fastTrain: true, skipTrace: true });
      traces[actorIdx].push({ phi: extractFeatures(san, actorIdx), skillId: act.skillId || "_other" });
      const res = ENG.performAction(st, actorIdx, act);
      if (!res || !res.ok) {
        ENG.performAction(st, actorIdx, { type: "wait", targetIdx: 1 - actorIdx, rpText: "" });
      }
      steps++;
    }

    if (st.phase === "finished" && (st.winner === 0 || st.winner === 1)) {
      updateWeightsFromTrace(w, traces[0], st.winner === 0 ? 1.0 : -1.0, 0.012);
      updateWeightsFromTrace(w, traces[1], st.winner === 1 ? 1.0 : -1.0, 0.012);
      for (let i = 0; i < 2; i++) {
        const delta = st.winner === i ? 0.025 : -0.02;
        if (builtJobs[i]) {
          w.jobBias[builtJobs[i]] = clamp((w.jobBias[builtJobs[i]] || 0) + delta, -1.2, 1.2);
        }
        for (const sid of builtSkills[i]) {
          w.skillBias[sid] = clamp((w.skillBias[sid] || 0) + delta * 0.5, -1.5, 1.5);
        }
      }
    }
    w.trainedEpisodes += 1;
  }

  function roundWeights(w) {
    w.featureWeights = w.featureWeights.map((x) => Math.round(x * 10000) / 10000);
    for (const k of Object.keys(w.skillBias)) {
      w.skillBias[k] = Math.round(w.skillBias[k] * 10000) / 10000;
    }
    for (const k of Object.keys(w.jobBias || {})) {
      w.jobBias[k] = Math.round(w.jobBias[k] * 10000) / 10000;
    }
    return w;
  }

  function trainSelfPlay(numGames = 300, usePresetsRatio = 0.5) {
    const w = {
      version: 1,
      trainedEpisodes: baseWeights.trainedEpisodes,
      featureWeights: [...baseWeights.featureWeights],
      skillBias: { ...baseWeights.skillBias },
      jobBias: { ...(baseWeights.jobBias || {}) }
    };
    const freeDecks = getNpcDecks("free");
    const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);

    for (let g = 0; g < numGames; g++) {
      const eps = Math.max(0.08, 0.30 * (1 - g / numGames));
      runSingleSelfPlayGame(w, eps, usePresetsRatio, freeDecks, normalJobs);
    }
    return roundWeights(w);
  }

  function trainSelfPlayAsync(numGames = 100, onProgress = null) {
    return new Promise((resolve) => {
      const freeDecks = getNpcDecks("free");
      const normalJobs = DATA.JOBS.filter((j) => !j.verifyOnly);
      let done = 0;
      const chunk = 4;

      function step() {
        const end = Math.min(numGames, done + chunk);
        for (; done < end; done++) {
          const eps = Math.max(0.08, 0.25 * (1 - done / numGames));
          runSingleSelfPlayGame(activeWeights, eps, 0.45, freeDecks, normalJobs);
          onlineStats.onlineGames += 1;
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

  function exportWeights() {
    const out = {
      version: activeWeights.version || 1,
      trainedEpisodes: Math.max(activeWeights.trainedEpisodes || 0, (baseWeights.trainedEpisodes || 0) + (onlineStats.onlineGames || 0)),
      featureWeights: activeWeights.featureWeights.map((x) => Math.round(x * 10000) / 10000),
      skillBias: {},
      jobBias: {}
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
    if (!obj || !Array.isArray(obj.featureWeights) || obj.featureWeights.length !== FEATURE_DIM) {
      return false;
    }
    activeWeights = {
      version: obj.version || 1,
      trainedEpisodes: Number(obj.trainedEpisodes) || 0,
      featureWeights: obj.featureWeights.map(Number),
      skillBias: { ...(obj.skillBias || {}) },
      jobBias: { ...(obj.jobBias || {}) }
    };
    baseWeights = {
      version: activeWeights.version,
      trainedEpisodes: activeWeights.trainedEpisodes,
      featureWeights: [...activeWeights.featureWeights],
      skillBias: { ...activeWeights.skillBias },
      jobBias: { ...activeWeights.jobBias }
    };
    onlineStats = { onlineGames: 0, onlineWins: 0 };
    saveOnlineOverlay();
    return true;
  }

  return {
    init,
    getNpcDecks,
    getStats,
    resetOnlineLearning,
    exportWeights,
    importWeights,
    startMatchEpisode,
    chooseAction,
    recordMatchOutcome,
    autoSetupNpc,
    buildRlDeck,
    chooseDraftPick,
    trainSelfPlay,
    trainSelfPlayAsync
  };
})();
