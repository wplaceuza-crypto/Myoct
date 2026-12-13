// Myoct! RPCG - Complete 64-Skill Battle & Individual-Turn Engine

window.MYOCT_ENGINE = (function () {
  const DATA = window.MYOCT_DATA;

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function ceil(val) {
    return Math.ceil(val);
  }

  function drawRandomSkills(count, excludeIds = []) {
    const pool = DATA.getPoolSkills().filter((s) => !excludeIds.includes(s.id));
    const chosen = [];
    const available = [...pool];
    for (let i = 0; i < count && available.length > 0; i++) {
      const idx = randInt(0, available.length - 1);
      chosen.push(available[idx].id);
      available.splice(idx, 1);
    }
    return chosen;
  }

  function createSkillSlot(skillId, isInitial = false) {
    const def = DATA.getSkill(skillId);
    return {
      skillId,
      isInitial,
      cdRemaining: 0,
      exiled: false,
      uses: 0,
      revealed: isInitial || skillId === "059" || skillId === "084",
      trapped: false,
      sticky: false,
      arsonTurns: 0, // 065 放火
      frozenByIce: false, // 080 氷結
      halfNextCt: false, // 080 氷結 payoff
      externalCt: false, // 083 アイスメルティング (CT caused by external source)
      devilMistTransform: skillId === "041",
      justUsedThisRoll: false,
      maxUses: def && def.maxUses ? def.maxUses : 0
    };
  }

  function createPlayerState(index, name) {
    return {
      index,
      name: name || (index === 0 ? "プレイヤー1" : "プレイヤー2"),
      ready: false,
      jobId: null,
      jobRevealed: false,
      mulligansLeft: 3,
      draftSkillIds: [],
      // Individual Turn Counter
      turn: 0,
      hp: 38,
      maxHp: 38,
      initialMaxHp: 38, // 069 竜の再生
      normalAttackJobId: null, // 072 リバースフォース (swapped weapon/normal attack profile)
      flatDmgBonus: 0, // 072 リバースフォース (+1 damage dealt)
      rebirthStacks: 0, // 071 再誕
      crimsonUsesThisRoll: 0, // 073 レインオブクリムゾン
      extraTurnQueued: 0, // 076a 崩壊-Ω
      phantomTwinActive: false, // 076b ファントム・ツイン
      thousandWingsTurns: 0, // 078 千星を漕ぐ翼
      thousandWingsSpd: 0,
      thousandWingsBaseSpd: 80, // Starts at 80, -10 per own turn (min 0)
      thousandWingsAtkReady: false,
      kickAccDebuffTurns: 0, // 強蹴 (-10% ACC for 1 turn)
      godsWarriorActive: false, // 079 ゴッズウォリアー
      godsWarriorPenalty: 0, // 079 permanent maxHp -1/turn
      dragonSlayerActive: false, // 096 ドラゴンスレイヤー［大斧槍］
      dragonSlayerNormalCd: 0,
      dragonSlayerNormalJustUsed: false,
      dragonSlayerStrikePending: false,
      dragonSlayerStrikeReady: false,
      emperorGuardActive: false, // 104 エンペラーズ・ガード［近衛装備］
      emperorShieldGuardActive: false, // 104 盾ガード（被ダメ-80%）
      pendingMoonlight: false, // 獣人 初期スキル［月光］
      activeMoonlight: false,
      usedCloudsToMoonThisRoll: false, // 幽閉術師 初期スキル連携
      usedCloudsToMoonLastRoll: false,
      windToFlowerTurns: 0, // 華には風と (速度-30%)
      cloudsToMoonTurns: 0, // 月には叢雲 (最終与ダメ-30%)
      icicleAtkBonus: 0, // 081 つらら落とし
      icicleAcc: 0,
      coldSleepTurns: 0, // 082 コールドスリープ
      iceMeltingStacks: 0, // 083 アイスメルティング
      atk: 0,
      def: 0,
      spd: 100,
      acc: 20,
      mana: 0,
      shield: 0,
      // Counters & Passives
      manaGainBonus: 0,
      nextManaBonus: 0,
      totalManaSpent: 0,
      skillDamageTaken: 0,
      damageDealtCount: 0,
      basicDamageDealtCount: 0,
      attackCountSinceJudge: 0,
      lastSkillUsedId: null,
      goldenTrainAcc: 0,
      hellGateStacks: 0,
      overheatBonus: 0,
      accelStacks: 0,
      muramasaStacks: 0,
      manaTimeConvertActive: false,
      delayedSkills: [],
      reloadedIds: [], // 007 リロード: already-reloaded skill IDs (cannot be chosen again)
      lifeClingLeft: 0,
      // Combat flags
      lastTargetIdx: -1,
      eliminated: false,
      attackedLastRoll: false,
      attackedThisRoll: false,
      bonusActionAvailable: false,
      usedBonusActionThisRoll: false,
      // Buffs & Debuffs
      thisRollAtkBuff: 0,
      thisRollSpdBuff: 0,
      thisRollAccBuff: 0,
      usedSacredPrayerThisRoll: false,
      usedSacredPrayerLastRoll: false,
      chargedTurns: 0, // ［帯電］ (1回被ダメ+5)
      koraTransferPending: false, // 088 劫羅来雷
      lightningTurns: 0, // 089 稲妻
      interstellarTurns: 0, // 091 インターステラー (2T CT停止)
      interstellarSpdTurns: 0, // 091 インターステラー (1T 速度0)
      shieldSpikeBonus: 0, // 024 シールドスパイク (次の一撃威力上乗せ)
      flying: false, // 093 隕星の飛翼［飛翔］
      meteorWingsUsed: false,
      meteorWingsDropPending: false,
      solarEclipseTurns: 0, // 097 日蝕
      solarEclipseSpdPenalty: 0,
      greatMistakeTurns: 0, // 098 大いなる過ち
      abyssalLightRegenTurns: 0, // 099 神淵へ至る灼光 (毎T HP+3 & マナ+2)
      manaBlockTurns: 0, // 099 マナ獲得不能
      shineWaveTurns: 0, // 100 シャインウェーブ
      strangeDrinkDeathTurns: 0, // 102 奇妙な飲料 (2ロル後死亡)
      backfireFieldTurns: 0, // 103 背炎の陣 (確定+20% & スキル使用時ATK自傷/最大HP減)
      resurrectionStacks: 0, // 不死鳥「リザレクション」
      revivedWindowTurns: 0, // 不死鳥「復活の舞」発動可能ウィンドウ
      revivalDanceActive: false, // 不死鳥「復活の舞」このロル中
      fujiDeathBonusActive: false, // 不死鳥「富士」次相手ロル中死亡で+2
      jesterWeapon: null, // 道化師 "dagger" | "ball" | "scythe"
      jesterSwitchedThisTurn: false, // 道化師 変化ターン通常攻撃不可
      jesterBallPending: [], // 道化師 大玉バウンド遅延ダメージ [{targetIdx, turns}]
      marionetteSlowTurns: 0, // 道化師「操り人形」速度×0.6
      juggleActive: false, // 道化師「お手玉」継続中
      juggleCount: 0, // 道化師「お手玉」継続回数
      juggleUsedThisTurn: false, // 道化師「お手玉」1ターン1回制限
      bleedGauge: 0, // 人狩り［出血］ゲージ(100で現在HP30%喪失)
      fatalStanceActive: false, // 人狩り［致命の構え］(SPD+30/DEF+1・被弾反撃)
      activeLockonStacks: 0,
      pendingLockonStacks: 0,
      activeArcherCharge: false,
      pendingArcherCharge: false,
      gunmanHitCounter: 0,
      healNegateStacks: 0,
      healBlockTurns: 0,
      warriorDefDebuffTurns: 0,
      parrotDebuffs: [],
      goldRushTurns: 0,
      meditationTurns: 0,
      nextAttackBurnsMaxHp: 0,
      dragonDescentStacks: 0,
      deathSentenceTimers: [],
      scytheActive: false,
      scytheDiscardPenalty: false,
      starWingTurns: 0,
      starWingStoredDmg: 0,
      starWingPenaltyTurns: 0,
      frankensteinWatchTurns: 0,
      frankensteinActiveTurns: 0,
      frankensteinDeathHp: 0,
      courtTurns: 0,
      courtPenaltyMult: 1,
      propagandaTurns: 0,
      inciteTurns: 0,
      cosmicTurns: 0,
      cosmicManaGained: 0,
      cosmicManaSpent: false,
      cosmicReady: false,
      cosmicSlowStacks: 0,
      gravityTurns: 0,
      cursedBookStacks: 0,
      nextSkillNegatedStacks: 0,
      blazingFlameBuffTurns: 0,
      blazingFlameDebuffTurns: 0,
      blindTurns: 0,
      heavenHellState: "heaven",
      heavenHellCycles: 0,
      hellionDefActive: false,
      purityImmuneTurns: 0,
      purityTakenPenalty: 0,
      freeWillTurns: 0,
      silenceTurns: 0,
      lordOfSilenceTurns: 0, // 062 ロードオブサイレンス［静寂の諸王］
      nonEuclideanTurns: 0,
      entropyMult: 1,
      // Skills
      initialSlots: [],
      drawnSlots: []
    };
  }

  function createGameState(settings = {}) {
    const isLawless = !!settings.lawlessMode;
    const playerCount = isLawless ? 3 : (Number(settings.playerCount) === 3 ? 3 : 2);
    const isDraftBattle = !!settings.draftBattleMode;
    const draftPool = isDraftBattle
      ? drawRandomSkills(playerCount === 3 ? 30 : 20, ["064"]).map((skillId) => ({ skillId, pickedBy: null }))
      : [];
    const players = [
      createPlayerState(0, settings.p0Name || "プレイヤー1"),
      createPlayerState(1, settings.p1Name || "プレイヤー2")
    ];
    if (playerCount === 3) {
      players.push(createPlayerState(2, settings.p2Name || "プレイヤー3"));
    }
    return {
      phase: "setup",
      settings: {
        hideSecretInfo: settings.hideSecretInfo ?? true,
        verifyMode: !!settings.verifyMode,
        freeDeckMode: !!settings.freeDeckMode,
        draftBattleMode: isDraftBattle,
        lawlessMode: isLawless,
        playerCount
      },
      draftPool,
      draftPicker: isDraftBattle ? randInt(0, playerCount - 1) : -1,
      turnOrder: players.map((p) => p.index),
      activePlayer: 0,
      globalRolls: 0,
      winner: null,
      logSeq: 1,
      logs: [],
      players
    };
  }

  function getTargetOpponent(state, actorIdx, preferredTargetIdx = null) {
    const players = state.players;
    const isValidLiving = (idx) =>
      Number.isInteger(idx) && idx >= 0 && idx < players.length && idx !== actorIdx && players[idx].hp > 0;
    if (isValidLiving(preferredTargetIdx)) return players[preferredTargetIdx];
    const actor = players[actorIdx];
    if (actor && isValidLiving(actor.lastTargetIdx)) return players[actor.lastTargetIdx];
    const firstLiving = players.find((p) => p.index !== actorIdx && p.hp > 0);
    if (firstLiving) return firstLiving;
    return players.find((p) => p.index !== actorIdx) || players[0];
  }

  function getNextLivingPlayerIdx(state, currentIdx) {
    const order = (state.turnOrder && state.turnOrder.length === state.players.length)
      ? state.turnOrder
      : state.players.map((p) => p.index);
    const pos = order.indexOf(currentIdx);
    const start = pos === -1 ? 0 : pos;
    for (let step = 1; step <= order.length; step++) {
      const candidate = order[(start + step) % order.length];
      if (state.players[candidate] && state.players[candidate].hp > 0) {
        return candidate;
      }
    }
    return currentIdx;
  }

  function addLog(state, entry) {
    state.logs.push({
      seq: state.logSeq++,
      time: new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      ...entry
    });
    if (state.logs.length > 200) state.logs.shift();
  }

  // --- Setup Phase ---

  function selectJob(state, playerIdx, jobId) {
    if (state.phase !== "setup") return { ok: false, error: "セットアップ中ではありません。" };
    const p = state.players[playerIdx];
    const job = DATA.getJob(jobId);
    if (!job) return { ok: false, error: "不明な役職です。" };
    if (job.verifyOnly && !state.settings.verifyMode) {
      return { ok: false, error: "この役職は検証モード専用です。" };
    }
    p.jobId = job.id;
    if (p.draftSkillIds.length === 0 && !state.settings.freeDeckMode && !state.settings.draftBattleMode && !state.settings.lawlessMode) {
      rollInitialDraft(state, playerIdx);
    }
    return { ok: true };
  }

  function resolveGoldCoins(skillIds) {
    let list = [...skillIds];
    let coinCount = 0;
    while (list.includes("064")) {
      const idx = list.indexOf("064");
      list.splice(idx, 1);
      coinCount++;
      const extra = drawRandomSkills(2, [...list, "064"]);
      list.push(...extra);
    }
    return { list, coinCount };
  }

  function rollInitialDraft(state, playerIdx) {
    const p = state.players[playerIdx];
    const raw = drawRandomSkills(5, []);
    const { list, coinCount } = resolveGoldCoins(raw);
    p.draftSkillIds = list;
    p.mulligansLeft = 3;
    if (coinCount > 0) {
      addLog(state, {
        type: "system",
        privateTo: playerIdx,
        text: `🪙 「064 金のコイン」が自動発動！手札が${list.length}枚になりました。`
      });
    }
  }

  function mulliganSkills(state, playerIdx, indicesToReplace) {
    if (state.phase !== "setup") return { ok: false, error: "セットアップ中ではありません。" };
    const p = state.players[playerIdx];
    if (p.ready) return { ok: false, error: "準備完了後は引き直しできません。" };
    if (p.mulligansLeft <= 0) return { ok: false, error: "引き直し回数が残っていません。" };
    if (!Array.isArray(indicesToReplace) || indicesToReplace.length === 0) {
      return { ok: false, error: "引き直すスキルを1〜5個選択してください。" };
    }

    const validIndices = [...new Set(indicesToReplace)].filter(
      (i) => Number.isInteger(i) && i >= 0 && i < p.draftSkillIds.length
    );
    if (validIndices.length === 0) return { ok: false, error: "無効な選択です。" };

    const kept = p.draftSkillIds.filter((_, i) => !validIndices.includes(i));
    const newlyDrawn = drawRandomSkills(validIndices.length, p.draftSkillIds);
    const { list, coinCount } = resolveGoldCoins([...kept, ...newlyDrawn]);

    p.draftSkillIds = list;
    p.mulligansLeft -= 1;

    if (coinCount > 0) {
      addLog(state, {
        type: "system",
        privateTo: playerIdx,
        text: `🪙 引き直しで「064 金のコイン」が自動発動！追加スキルを獲得しました。`
      });
    }
    return { ok: true };
  }

  function setPlayerReady(state, playerIdx, ready, playerName) {
    if (state.phase !== "setup") return { ok: false, error: "すでに戦闘中です。" };
    const p = state.players[playerIdx];
    if (playerName && playerName.trim()) p.name = playerName.trim().slice(0, 24);
    if (ready) {
      if (!p.jobId) return { ok: false, error: "先に役職を選択してください。" };
      if (state.settings.draftBattleMode && p.draftSkillIds.length < 5) {
        return { ok: false, error: `ドラフトで5枚のスキルを選択してから準備完了してください（現在${p.draftSkillIds.length}/5枚）` };
      }
      if (p.draftSkillIds.length === 0 && !state.settings.freeDeckMode && !state.settings.verifyMode && !state.settings.draftBattleMode && !state.settings.lawlessMode) {
        rollInitialDraft(state, playerIdx);
      }
    }
    p.ready = !!ready;
    if (state.players.every((pl) => pl.ready)) startBattle(state);
    return { ok: true };
  }

  function pickDraftSkill(state, playerIdx, skillId) {
    if (!state.settings.draftBattleMode) return { ok: false, error: "ドラフト戦闘モードではありません。" };
    if (state.phase !== "setup") return { ok: false, error: "セットアップ中ではありません。" };
    if (state.draftPicker !== playerIdx) return { ok: false, error: "他のプレイヤーの選択ターンです。" };
    const p = state.players[playerIdx];
    if (p.draftSkillIds.length >= 5) return { ok: false, error: "すでに5枚選択済みです。" };
    const entry = (state.draftPool || []).find((e) => e.skillId === skillId && e.pickedBy === null);
    if (!entry) return { ok: false, error: "このスキルはすでに選択済みか無効です。" };

    entry.pickedBy = playerIdx;
    p.draftSkillIds.push(skillId);

    const n = state.players.length;
    let nextPicker = -1;
    for (let step = 1; step <= n; step++) {
      const cand = (playerIdx + step) % n;
      if (state.players[cand].draftSkillIds.length < 5) {
        nextPicker = cand;
        break;
      }
    }
    state.draftPicker = nextPicker;
    return { ok: true };
  }

  // --- Verification Mode Helpers (strictly gated by state.settings.verifyMode) ---

  function setDraftSkills(state, playerIdx, skillIds) {
    if (!state.settings.verifyMode && !state.settings.freeDeckMode && !state.settings.lawlessMode) {
      return { ok: false, error: "自由編成・無法・検証モードでのみ使用できます。" };
    }
    if (state.phase !== "setup") return { ok: false, error: "セットアップ中ではありません。" };
    const p = state.players[playerIdx];
    if (p.ready) return { ok: false, error: "準備完了を解除してから編成してください。" };
    if (!Array.isArray(skillIds)) return { ok: false, error: "無効なスキル配列です。" };
    if ((state.settings.freeDeckMode || state.settings.lawlessMode) && !state.settings.verifyMode) {
      const cap = state.settings.lawlessMode ? 10 : 5;
      const poolIds = new Set(DATA.getPoolSkills().map((s) => s.id));
      const uniqueValid = [];
      for (const id of skillIds) {
        if (poolIds.has(id) && id !== "064" && !uniqueValid.includes(id)) {
          uniqueValid.push(id);
          if (uniqueValid.length >= cap) break;
        }
      }
      p.draftSkillIds = uniqueValid;
      return { ok: true };
    }
    const valid = skillIds.filter((id) => !!DATA.getSkill(id)).slice(0, 10);
    p.draftSkillIds = valid;
    return { ok: true };
  }

  function setSlotCt(state, playerIdx, skillId, isInitial, newCt) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    const p = state.players[playerIdx];
    const list = isInitial ? p.initialSlots : p.drawnSlots;
    const slot = list.find((s) => s.skillId === skillId);
    if (!slot) return { ok: false, error: "スキルが見つかりません。" };
    slot.cdRemaining = clamp(Math.floor(Number(newCt) || 0), 0, 99);
    slot.justUsedThisRoll = false;
    return { ok: true };
  }

  function resetAllCt(state, playerIdx) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    const p = state.players[playerIdx];
    for (const sl of [...p.initialSlots, ...p.drawnSlots]) {
      sl.cdRemaining = 0;
      sl.justUsedThisRoll = false;
    }
    return { ok: true };
  }

  function unexileAll(state, playerIdx) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    const p = state.players[playerIdx];
    for (const sl of [...p.initialSlots, ...p.drawnSlots]) {
      sl.exiled = false;
    }
    return { ok: true };
  }

  function addBattleSkill(state, playerIdx, skillId) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    if (!DATA.getSkill(skillId)) return { ok: false, error: "不明なスキルです。" };
    const p = state.players[playerIdx];
    if (p.drawnSlots.length >= 10) return { ok: false, error: "所持スキルは最大10枚までです。" };
    p.drawnSlots.push(createSkillSlot(skillId, false));
    return { ok: true };
  }

  function removeBattleSkill(state, playerIdx, slotIndex) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    const p = state.players[playerIdx];
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= p.drawnSlots.length) {
      return { ok: false, error: "無効なスロットです。" };
    }
    p.drawnSlots.splice(slotIndex, 1);
    return { ok: true };
  }

  function changeBattleJob(state, playerIdx, jobId) {
    if (!state.settings.verifyMode) return { ok: false, error: "検証モードでのみ使用できます。" };
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    const job = DATA.getJob(jobId);
    if (!job) return { ok: false, error: "不明な役職です。" };
    const p = state.players[playerIdx];
    p.jobId = job.id;
    p.normalAttackJobId = job.id;
    p.hp = job.hp;
    p.maxHp = job.hp;
    p.initialMaxHp = job.hp;
    p.atk = job.atk;
    p.def = job.def;
    p.spd = job.spd;
    p.acc = job.acc;
    p.shield = 0;
    p.initialSlots = job.initialSkills.map((id) => createSkillSlot(id, true));
    return { ok: true };
  }

  function startBattle(state) {
    for (let i = 0; i < state.players.length; i++) {
      const p = state.players[i];
      const job = DATA.getJob(p.jobId);
      p.hp = job.hp;
      p.maxHp = job.hp;
      p.initialMaxHp = job.hp;
      p.normalAttackJobId = job.id;
      p.atk = job.atk;
      p.def = job.def;
      p.spd = job.spd;
      p.acc = job.acc;
      p.mana = state.settings.verifyMode ? 99 : state.settings.lawlessMode ? Math.max(4, job.mana) : job.mana;
      p.shield = 0;
      p.turn = 0;
      p.eliminated = false;
      p.lastTargetIdx = (i + 1) % state.players.length;
      p.jobRevealed = true;
      p.initialSlots = job.initialSkills.map((id) => createSkillSlot(id, true));
      p.drawnSlots = p.draftSkillIds.map((id) => createSkillSlot(id, false));
      // 獣人 passive: at battle start, randomly exile 2 drawn skills
      if (p.jobId === "beastman" && p.drawnSlots.length > 0) {
        const idxs = p.drawnSlots.map((_, idx) => idx);
        for (let k = idxs.length - 1; k > 0; k--) {
          const r = randInt(0, k);
          [idxs[k], idxs[r]] = [idxs[r], idxs[k]];
        }
        const toExile = idxs.slice(0, Math.min(2, idxs.length));
        for (const ei of toExile) {
          p.drawnSlots[ei].exiled = true;
        }
      }
      // 不死鳥 passive: start with 2 リザレクション
      if (p.jobId === "phoenix") {
        p.resurrectionStacks = 2;
      }
      // 道化師 passive: start with 短剣 form
      if (p.jobId === "jester") {
        p.jesterWeapon = "dagger";
      }
    }

    const withTie = state.players.map((p) => ({ idx: p.index, spd: p.spd, r: Math.random() }));
    if (state.settings.lawlessMode) {
      withTie.sort((a, b) => a.r - b.r);
    } else {
      withTie.sort((a, b) => (b.spd !== a.spd ? b.spd - a.spd : a.r - b.r));
    }
    state.turnOrder = withTie.map((x) => x.idx);
    state.activePlayer = state.turnOrder[0];

    state.phase = "battle";
    const orderStr = state.turnOrder.map((idx) => `【${state.players[idx].name}】`).join(" → ");
    addLog(state, {
      type: "system",
      text: state.settings.lawlessMode
        ? `🔥 無法モード（3人対戦）開始！ ランダム行動順: ${orderStr}`
        : state.players.length === 3
          ? `⚔️ 3人混沌決闘 開始！ 行動順: ${orderStr}`
          : `⚔️ 混沌決闘 開始！ 先攻は【${state.players[state.activePlayer].name}】です。`
    });
    beginTurnSetup(state, state.activePlayer);
  }

  function hasEntropyActive(state) {
    return state.players.some((p) => p.drawnSlots.some((s) => s.skillId === "059" && !s.exiled));
  }

  function tryTriggerVoid(state, target, notes, sourceLabel = "") {
    if (!target || !target.drawnSlots) return false;
    const vSlot = target.drawnSlots.find((s) => s.skillId === "092" && !s.exiled);
    if (!vSlot) return false;
    vSlot.exiled = true;
    vSlot.revealed = true;
    notes.push(`🕳️ ${target.name}の［092 虚無］が自動発動！${sourceLabel ? `「${sourceLabel}」の` : ""}ダメージ・効果を無効化した！（［除去］）`);
    return true;
  }

  function beginTurnSetup(state, actorIdx) {
    const actor = state.players[actorIdx];
    const opp = getTargetOpponent(state, actorIdx);
    const startNotes = [];

    // Shield halves at the start of own turn (so newly gained shield lasts through opponent's turn!)
    if (actor.shield > 0) {
      actor.shield = actor.shield <= 1 ? 0 : ceil(actor.shield * 0.5);
    }

    // "Until next turn starts" buffs expire cleanly here
    actor.hellionDefActive = false;
    actor.emperorShieldGuardActive = false;
    actor.fujiDeathBonusActive = false;
    if (actor.purityImmuneTurns > 0) actor.purityImmuneTurns -= 1;
    if (actor.silenceTurns > 0) actor.silenceTurns -= 1;

    // 道化師 大玉バウンド delayed damage (1 turn after attack -> current HP × 0.3)
    if (actor.jesterBallPending && actor.jesterBallPending.length > 0) {
      const nextPending = [];
      for (const bp of actor.jesterBallPending) {
        bp.turns -= 1;
        if (bp.turns <= 0) {
          const bTarget = getTargetOpponent(state, actorIdx, bp.targetIdx);
          if (bTarget && bTarget.hp > 0 && actor.hp > 0) {
            const bDmg = ceil(actor.hp * 0.3);
            startNotes.push(`🔴 ［道化の心器・大玉］バウンド炸裂！現在HP×0.3（${bDmg}）ダメージ！`);
            applyDamage(state, bTarget, bDmg, { isSkillDamage: false, attacker: actor }, startNotes);
          }
        } else {
          nextPending.push(bp);
        }
      }
      actor.jesterBallPending = nextPending;
    }

    // 093 隕星の飛翼［飛翔］ends at start of next turn; first-time drop deals 6 damage
    if (actor.flying) {
      actor.flying = false;
      startNotes.push(`🦅 ${actor.name}の［飛翔］が終了した。`);
    }
    if (actor.meteorWingsDropPending) {
      actor.meteorWingsDropPending = false;
      if (opp.hp > 0) {
        startNotes.push(`☄️ ［隕星の飛翼］落下攻撃！`);
        applyDamage(state, opp, 6, { isSkillDamage: true, attacker: actor }, startNotes);
      }
    }

    // 088 劫羅来雷: if still ［帯電］ at start of next turn, transfer to opponent & ACC+30% this turn
    if (actor.koraTransferPending) {
      actor.koraTransferPending = false;
      if (actor.chargedTurns > 0) {
        const dur = actor.chargedTurns;
        actor.chargedTurns = 0;
        if (!tryTriggerVoid(state, opp, startNotes, "088 劫羅来雷")) {
          opp.chargedTurns = Math.max(opp.chargedTurns, dur);
          startNotes.push(`⚡ ［劫羅来雷］自身の［帯電］を${opp.name}に移した！`);
        }
        if (canReceiveBuff(actor)) {
          actor.thisRollAccBuff += 30;
          startNotes.push(`⚡ ［劫羅来雷］このターン確定率+30%！`);
        }
      }
    }

    // 015 星を呑む翼 expires at start of next turn; grant half absorbed dmg as ATK & HP heal!
    if (actor.starWingTurns > 0) {
      actor.starWingTurns -= 1;
    }
    if (actor.starWingStoredDmg > 0) {
      const half = ceil(actor.starWingStoredDmg * 0.5);
      actor.starWingStoredDmg = 0;
      actor.thisRollAtkBuff += half;
      startNotes.push(`🌌 ［星を呑む翼］吸収還元！このターン攻撃力+${half}`);
      healPlayer(actor, half, startNotes, 0, true);
    }

    // 059 エントロピー増大の法則
    if (hasEntropyActive(state)) {
      const d10 = randInt(1, 10);
      const mult = d10 / 10;
      for (const pl of state.players) pl.entropyMult = mult;
      startNotes.push(`🌀 エントロピー増大の法則：全ステータス ×${mult}`);
    } else {
      for (const pl of state.players) pl.entropyMult = 1;
    }

    // 010 龍臨 upkeep (before own roll starts: consume 3 mana per stack)
    if (actor.dragonDescentStacks > 0) {
      const needed = 3 * actor.dragonDescentStacks;
      if (state.settings.verifyMode) {
        actor.totalManaSpent += needed;
      } else if (actor.mana >= needed) {
        actor.mana -= needed;
        actor.totalManaSpent += needed;
      } else {
        const deficit = needed - actor.mana;
        actor.mana = 0;
        actor.dragonDescentStacks = 0;
        const pen = deficit * 5;
        actor.maxHp = Math.max(1, actor.maxHp - pen);
        actor.hp = Math.max(0, actor.hp - pen);
        startNotes.push(`🐉 ［龍臨］消失！マナ不足により最大体力・体力に ${pen} ダメージ！`);
      }
    }

    if (startNotes.length > 0) {
      checkDeathAndRevives(state, actorIdx, true, startNotes);
      checkVictory(state, startNotes);
      addLog(state, { type: "turn_end", playerIdx: actorIdx, playerName: actor.name, turnDisplay: actor.turn, notes: startNotes });
    }
  }

  // --- Stat Calculators (Ceiling Rounding) ---

  function getEffectiveStats(p) {
    const ignoreDebuffs = p.frankensteinActiveTurns > 0;

    const hasWeaponOverride = p.godsWarriorActive || p.dragonSlayerActive || p.emperorGuardActive || p.scytheActive || p.phantomTwinActive;
    const jesterForm = (!hasWeaponOverride && p.jobId === "jester") ? (p.jesterWeapon || "dagger") : null;
    const baseAtkVal = p.godsWarriorActive ? 10 : p.dragonSlayerActive ? 8 : p.emperorGuardActive ? 6 : (jesterForm === "dagger" ? Math.max(1, 2 + (p.atk - 6)) : p.atk);
    let atk = baseAtkVal + p.thisRollAtkBuff + (p.lordOfSilenceTurns > 0 ? 1 : 0) + (jesterForm === "scythe" ? 2 : 0);
    let def = p.def + (p.hellionDefActive ? 2 : 0) + (p.godsWarriorActive ? 1 : 0) + (p.revivalDanceActive ? 3 : 0) + (p.fatalStanceActive ? 1 : 0);
    let spd = p.spd + p.thisRollSpdBuff + (p.lordOfSilenceTurns > 0 ? 10 : 0) + (p.emperorGuardActive ? 15 : 0) + (jesterForm === "ball" ? 10 : jesterForm === "scythe" ? 15 : 0) + (p.revivalDanceActive ? 50 : 0) + (p.fatalStanceActive ? 30 : 0);
    let acc = p.acc + p.thisRollAccBuff + (p.activeLockonStacks * 50) + (p.lordOfSilenceTurns > 0 ? 15 : 0) + (jesterForm === "ball" ? -5 : 0);

    // 084 独裁政治 (passive while held in drawnSlots)
    const hasDictatorship = p.drawnSlots.some((s) => s.skillId === "084" && !s.exiled);
    if (hasDictatorship) {
      atk = ceil(atk * 1.3);
      spd = ceil(spd * 1.2);
    }

    if (p.scytheActive) {
      atk = ceil(atk * 1.2) + 1;
      spd += 25;
      acc += 25;
    }
    if (p.thousandWingsTurns > 0 && p.thousandWingsSpd > 0) {
      spd += p.thousandWingsSpd;
    }
    if (p.backfireFieldTurns > 0) {
      acc += 20;
    }

    if (!ignoreDebuffs) {
      if (p.warriorDefDebuffTurns > 0) def -= 6;
      for (const d of p.parrotDebuffs) {
        if (d.stat === "atk") atk -= d.amount;
        if (d.stat === "def") def -= d.amount;
        if (d.stat === "spd") spd -= d.amount;
        if (d.stat === "acc" && p.freeWillTurns <= 0) acc -= d.amount;
      }
      if (p.blindTurns > 0 && p.freeWillTurns <= 0) acc -= 40;
      if (p.kickAccDebuffTurns > 0 && p.freeWillTurns <= 0) acc -= 10;
      if (p.gravityTurns > 0) spd -= ceil(p.maxHp / 5);
      if (p.solarEclipseTurns > 0 && p.solarEclipseSpdPenalty > 0) spd -= p.solarEclipseSpdPenalty;
      if (p.propagandaTurns > 0) spd = ceil(spd * 0.75);
      if (p.windToFlowerTurns > 0) spd = ceil(spd * 0.7);
      if (p.marionetteSlowTurns > 0) spd = ceil(spd * 0.6);
      if (p.blazingFlameDebuffTurns > 0) spd = ceil(spd * 0.7);
      if (p.cosmicSlowStacks > 0) {
        spd = ceil(spd * Math.pow(0.8, p.cosmicSlowStacks));
      }
    }

    if (p.goldRushTurns > 0) {
      atk = ceil(atk * 1.3);
      def = ceil(def * 1.3);
      spd = ceil(spd * 0.75);
    }
    if (p.inciteTurns > 0) {
      atk = ceil(atk * 1.3);
      spd = ceil(spd * 1.3);
    }
    if (p.activeMoonlight) {
      atk = ceil(atk * 1.3);
    }
    if (p.revivalDanceActive) {
      atk = ceil(atk * 1.8);
    }
    if (p.blazingFlameBuffTurns > 0) {
      spd = ceil(spd * 1.3);
    }
    if (p.frankensteinActiveTurns > 0) {
      atk = ceil(atk * 1.3);
    }
    if (p.courtPenaltyMult < 1 && !ignoreDebuffs) {
      atk = ceil(atk * p.courtPenaltyMult);
      def = ceil(def * p.courtPenaltyMult);
      spd = ceil(spd * p.courtPenaltyMult);
      acc = ceil(acc * p.courtPenaltyMult);
    }
    if (p.entropyMult !== 1) {
      atk = ceil(atk * p.entropyMult);
      def = ceil(def * p.entropyMult);
      spd = ceil(spd * p.entropyMult);
      acc = ceil(acc * p.entropyMult);
    }
    if ((p.meditationTurns > 0 || p.coldSleepTurns > 0) && !ignoreDebuffs) {
      spd = 1;
    }
    if (p.interstellarSpdTurns > 0 && !ignoreDebuffs) {
      spd = 0;
    }
    if (p.scytheDiscardPenalty) {
      atk = 0;
    }

    return {
      atk: ceil(atk),
      def: ceil(def),
      spd: (p.interstellarSpdTurns > 0 && !ignoreDebuffs) ? 0 : Math.max(1, ceil(spd)),
      acc: clamp(ceil(acc), 0, 100)
    };
  }

  function calcFinalAccuracy(attacker, defender, overrideAcc = null) {
    if (defender && defender.jobId === "verify_dummy") return 100;
    const aStats = getEffectiveStats(attacker);
    const dStats = getEffectiveStats(defender);
    const baseAcc = overrideAcc !== null ? overrideAcc : aStats.acc;
    if (dStats.spd <= 0) return 100;
    if (aStats.spd <= 0) return 0;
    return clamp(ceil(baseAcc * (aStats.spd / 100) * (100 / dStats.spd)), 0, 100);
  }

  function canReceiveDebuff(target) {
    return target.purityImmuneTurns <= 0 && target.frankensteinActiveTurns <= 0;
  }

  function canReceiveBuff(target) {
    return target.starWingPenaltyTurns <= 0;
  }

  function gainMana(state, player, amount, isExternal = false, notes = []) {
    if (amount === 0) return 0;
    if (isExternal && player.jobId === "sage") {
      notes.push(`📖 ${player.name}の［魔導書］がマナ干渉を無効化！`);
      return 0;
    }
    if (amount > 0) {
      if (player.manaBlockTurns > 0) {
        notes.push(`🚫 ${player.name}はマナ獲得不能のためマナを得られない！`);
        return 0;
      }
      const total = amount + player.manaGainBonus + player.nextManaBonus;
      player.nextManaBonus = 0;
      player.mana += total;
      if (player.cosmicTurns > 0) {
        player.cosmicSlowStacks += 1;
      }
      // 032 呪われし書 (stacks!)
      if (player.cursedBookStacks > 0) {
        const stacks = player.cursedBookStacks;
        player.cursedBookStacks = 0;
        const curseDmg = total * 3 * stacks;
        notes.push(`📕 ［呪われし書］発動！マナ獲得の${3 * stacks}倍(${curseDmg})ダメージ！`);
        applyDamage(state, player, curseDmg, { fixedDamage: true, isSkillDamage: true, isSelfSkill: false }, notes);
      }
      return total;
    } else {
      const lost = Math.min(player.mana, Math.abs(amount));
      player.mana -= lost;
      return -lost;
    }
  }

  function healPlayer(player, amount, notes = [], allowOverflowMax = 0, ignoreStarWingPenalty = false) {
    if (amount <= 0) return 0;
    if (player.healBlockTurns > 0 || (!ignoreStarWingPenalty && player.starWingPenaltyTurns > 0)) {
      notes.push(`🚫 ${player.name}は現在回復できない！`);
      return 0;
    }
    if (player.healNegateStacks > 0) {
      player.healNegateStacks -= 1;
      notes.push(`🩸 出血により ${player.name} の回復が無効化された！`);
      return 0;
    }
    const finalAmount = amount + (player.jobId === "priest" ? 1 : 0);
    let healed = 0;
    if (allowOverflowMax > 0) {
      const targetHp = Math.min(allowOverflowMax, player.hp + finalAmount);
      healed = targetHp - player.hp;
      player.hp = targetHp;
      if (player.hp > player.maxHp) player.maxHp = player.hp;
    } else {
      const targetHp = Math.min(player.maxHp, player.hp + finalAmount);
      healed = targetHp - player.hp;
      player.hp = targetHp;
    }
    if (healed > 0) {
      notes.push(`💚 ${player.name} の体力が ${healed} 回復 (体力:${player.hp}/${player.maxHp})`);
    }
    return healed;
  }

  function checkDeathAndRevives(state, targetIdx, isSelfSkill, notes) {
    const p = state.players[targetIdx];
    if (p.hp > 0) return;

    // 不死鳥「富士」death during opponent's roll -> +2 リザレクション
    if (p.fujiDeathBonusActive && state.activePlayer !== targetIdx) {
      p.fujiDeathBonusActive = false;
      p.resurrectionStacks += 2;
      notes.push(`🗻 ［富士］相手ロル中に死亡！追加で「リザレクション」+2（計${p.resurrectionStacks}）！`);
    }

    // 025 生への執着 (killed by own skill)
    if (isSelfSkill && p.lifeClingLeft > 0) {
      p.lifeClingLeft -= 1;
      p.hp = 5;
      notes.push(`🕯️ ［生への執着］発動！体力5で復活！（残り${p.lifeClingLeft}回）`);
      return;
    }

    // 不死鳥「リザレクション」: consume 1, lose half maxHp, revive at full new maxHp
    if (p.resurrectionStacks > 0) {
      const loss = ceil(p.maxHp * 0.5);
      const newMax = p.maxHp - loss;
      if (newMax > 0) {
        p.resurrectionStacks -= 1;
        p.maxHp = newMax;
        p.hp = newMax;
        p.revivedWindowTurns = 2;
        notes.push(`🔥 ［リザレクション］発動！最大体力が半減(${newMax})し、体力全回復で復活！（残り${p.resurrectionStacks}）`);
        return;
      }
    }

    // 071 再誕 (next death revives with half maxHp)
    if (p.rebirthStacks > 0) {
      p.rebirthStacks -= 1;
      p.hp = Math.max(1, ceil(p.maxHp * 0.5));
      notes.push(`🕊️ ［再誕］発動！体力${p.hp}で復活！`);
      return;
    }

    // 017 フランケンシュタイン
    if (p.frankensteinWatchTurns > 0 && p.frankensteinActiveTurns === 0) {
      p.frankensteinWatchTurns = 0;
      p.frankensteinActiveTurns = 2;
      p.hp = 30;
      if (p.maxHp < 30) p.maxHp = 30;
      notes.push(`⚡ ［フランケンシュタイン］発動！体力30・攻撃×1.3で2ロールの間復活！`);
    }
  }

  function applyDamage(state, defender, rawDamage, opts = {}, notes = []) {
    const {
      ignoreDef = 0,
      ignoreAllDef = false,
      fixedDamage = false,
      pierceAll = false,
      isSkillDamage = false,
      isSelfSkill = false,
      attacker = null
    } = opts;

    const prevHp = defender.hp;

    // 092 虚無 auto-negate opponent damage
    if (!isSelfSkill && rawDamage > 0 && attacker && attacker.index !== defender.index) {
      if (tryTriggerVoid(state, defender, notes)) {
        return { totalAfterDef: 0, hpDamage: 0, shieldAbsorbed: 0 };
      }
    }

    // 015 星を呑む翼 absorption (until next turn starts, absorbs opponent attacks & negates damage)
    if (!pierceAll && !isSelfSkill && defender.starWingTurns > 0 && rawDamage > 0) {
      const absorbed = ceil(rawDamage);
      defender.starWingStoredDmg += absorbed;
      notes.push(`🌌 ${defender.name}の［星を呑む翼］が攻撃(${absorbed})を吸収無効化！`);
      return { totalAfterDef: 0, hpDamage: 0, shieldAbsorbed: 0 };
    }

    const dStats = getEffectiveStats(defender);
    let dmg = ceil(rawDamage);

    if (attacker) {
      if (attacker.flatDmgBonus > 0 && dmg > 0) dmg += attacker.flatDmgBonus;
      if (attacker.blazingFlameBuffTurns > 0) dmg = ceil(dmg * 1.2);
      if (attacker.blazingFlameDebuffTurns > 0) dmg = ceil(dmg * 0.8);
      // 格闘家 特性：渾身の一撃 (確定率%［最大40%］で1.5倍火力)
      if (!isSelfSkill && attacker.jobId === "fighter" && dmg > 0) {
        const critChance = Math.min(40, getEffectiveStats(attacker).acc);
        if (randInt(1, 100) <= critChance) {
          dmg = ceil(dmg * 1.5);
          notes.push(`🥊 ［渾身の一撃］火力1.5倍！`);
        }
      }
    }

    if (!fixedDamage && !pierceAll) {
      let effDef = dStats.def;
      if (ignoreAllDef) {
        effDef = Math.min(0, dStats.def);
      } else if (ignoreDef > 0) {
        effDef = dStats.def > 0 ? Math.max(0, dStats.def - ignoreDef) : dStats.def;
      }
      dmg = Math.max(0, dmg - effDef);
    } else {
      dmg = Math.max(0, dmg);
    }

    // 056 ヘリオンの拒食 (-30% final damage) & 104 盾ガード (-80% final damage) & 月には叢雲 (-30% final damage)
    if (attacker && attacker.cloudsToMoonTurns > 0 && dmg > 0) {
      dmg = ceil(dmg * 0.7);
    }
    if (!pierceAll && defender.hellionDefActive && dmg > 0) {
      dmg = ceil(dmg * 0.7);
    }
    if (!pierceAll && defender.emperorShieldGuardActive && dmg > 0) {
      dmg = ceil(dmg * 0.2);
    }
    // 058 聖潔 penalty (+1 final damage per use)
    if (!isSelfSkill && defender.purityTakenPenalty > 0 && dmg > 0) {
      dmg += defender.purityTakenPenalty;
    }

    // ［帯電］: 1回被ダメ+5 (consumed on taking damage)
    if (defender.chargedTurns > 0 && dmg > 0) {
      dmg += 5;
      defender.chargedTurns = 0;
      notes.push(`⚡ ［帯電］炸裂！被ダメージ+5！`);
    }

    let shieldAbsorbed = 0;
    let hpDamage = dmg;
    if (!fixedDamage && !pierceAll && defender.shield > 0 && hpDamage > 0) {
      shieldAbsorbed = Math.min(defender.shield, hpDamage);
      defender.shield -= shieldAbsorbed;
      hpDamage -= shieldAbsorbed;
    }

    if (hpDamage > 0) {
      if (defender.frankensteinWatchTurns > 0 && defender.hp - hpDamage <= 0) {
        defender.frankensteinDeathHp = prevHp;
      }
      defender.hp = Math.max(0, defender.hp - hpDamage);
      if (isSkillDamage) defender.skillDamageTaken += hpDamage;

      // 009 燃える拳 (stacks!)
      if (attacker && attacker.nextAttackBurnsMaxHp > 0) {
        const burn = hpDamage * attacker.nextAttackBurnsMaxHp;
        attacker.nextAttackBurnsMaxHp = 0;
        defender.maxHp = Math.max(1, defender.maxHp - burn);
        if (defender.hp > defender.maxHp) defender.hp = defender.maxHp;
        notes.push(`🔥 ［燃える拳］により${defender.name}の最大体力が ${burn} 減少！`);
      }

      // 077 千星を漕ぐ翼: lost on taking damage
      if (!isSelfSkill && defender.thousandWingsTurns > 0) {
        defender.thousandWingsTurns = 0;
        defender.thousandWingsSpd = 0;
        defender.thousandWingsAtkReady = false;
        notes.push(`🪶 被弾により${defender.name}の［千星を漕ぐ翼］が消失！`);
      }
    }

    if (shieldAbsorbed > 0 && hpDamage > 0) {
      notes.push(`🛡️ ${shieldAbsorbed}防御 → 💥 ${defender.name}に ${hpDamage} ダメージ (体力:${defender.hp})`);
    } else if (shieldAbsorbed > 0) {
      notes.push(`🛡️ シールドが ${shieldAbsorbed} 防御 (残シールド:${defender.shield})`);
    } else {
      notes.push(`💥 ${defender.name}に ${hpDamage} ダメージ (体力:${defender.hp})`);
    }

    // 050 爆弾 pass on taking damage from opponent
    if (!isSelfSkill && hpDamage > 0 && attacker) {
      const bombIdx = defender.drawnSlots.findIndex((s) => s.skillId === "050" && !s.exiled);
      if (bombIdx !== -1) {
        const [bombSlot] = defender.drawnSlots.splice(bombIdx, 1);
        bombSlot.revealed = true;
        attacker.drawnSlots.push(bombSlot);
        notes.push(`💣 ［爆弾］が ${defender.name} から ${attacker.name} の手札へ移動した！`);
      }
    }

    checkDeathAndRevives(state, defender.index, isSelfSkill, notes);

    // 人狩り passive: +20 ［出血］ on every damage dealt
    if (!isSelfSkill && dmg > 0 && attacker && attacker.jobId === "manhunter" && defender.hp > 0 && attacker.index !== defender.index) {
      addBleed(state, defender, 20, notes);
    }

    // 人狩り［致命の構え］counter-attack on taking damage
    if (!isSelfSkill && !opts.isCounter && dmg > 0 && defender.fatalStanceActive && defender.hp > 0 && attacker && attacker.hp > 0 && attacker.index !== defender.index) {
      defender.fatalStanceActive = false;
      notes.push(`⚔️ ${defender.name}の［致命の構え］発動！［構え］を消費して${attacker.name}へ通常攻撃で反撃！`);
      const cJob = DATA.getJob(defender.jobId);
      const cStats = getEffectiveStats(defender);
      const hasOverride = defender.scytheActive || defender.godsWarriorActive || defender.dragonSlayerActive || defender.emperorGuardActive || defender.phantomTwinActive;
      const cHits = (defender.scytheActive || defender.godsWarriorActive || defender.dragonSlayerActive || defender.emperorGuardActive) ? 1 : defender.phantomTwinActive ? 2 : (cJob ? cJob.normalHits || 1 : 1);
      const cMelee = hasOverride ? true : !(cJob && cJob.isRanged);
      let cTotalHp = 0;
      let cTotalAfter = 0;
      for (let h = 0; h < cHits && attacker.hp > 0; h++) {
        const hitOk = resolveAttackHit(state, defender, attacker, { isMelee: cMelee }, notes);
        if (hitOk) {
          const hitAtk = (!hasOverride && defender.jobId === "manhunter" && h === 1) ? Math.max(1, cStats.atk - 2) : cStats.atk;
          const cres = applyDamage(state, attacker, hitAtk, {
            ignoreDef: cJob ? cJob.ignoreDef || 0 : 0,
            isSkillDamage: false,
            attacker: defender,
            isCounter: true
          }, notes);
          cTotalHp += cres.hpDamage;
          cTotalAfter += cres.totalAfterDef;
        }
      }
      if (cTotalAfter > 0) {
        applyOnHitJobPassives(defender, attacker, cTotalHp, cTotalAfter, true, false, notes);
      }
    }

    return { totalAfterDef: dmg, hpDamage, shieldAbsorbed };
  }

  function addBleed(state, defender, amount, notes) {
    if (!defender || defender.hp <= 0 || amount <= 0) return;
    if (!canReceiveDebuff(defender)) return;
    defender.bleedGauge = (defender.bleedGauge || 0) + amount;
    notes.push(`🩸 ${defender.name}に［出血］+${amount}（計${defender.bleedGauge}/100）`);
    while (defender.bleedGauge >= 100 && defender.hp > 0) {
      defender.bleedGauge -= 100;
      const loss = ceil(defender.hp * 0.3);
      defender.hp = Math.max(0, defender.hp - loss);
      notes.push(`🩸💥 ［出血］100到達！${defender.name}は現在体力30%（${loss}）を失った！（体力:${defender.hp}）`);
      checkDeathAndRevives(state, defender.index, false, notes);
    }
  }

  function resolveAttackHit(state, attacker, defender, opts, notes) {
    const {
      isMelee = true,
      overrideAcc = null,
      ignoreSpeed = false,
      guaranteed100 = false,
      pierceAll = false,
      isAttackSkill = false
    } = opts;

    if (guaranteed100 || (defender && defender.jobId === "verify_dummy")) return true;

    const finalAcc = (ignoreSpeed && overrideAcc !== null)
      ? clamp(ceil(overrideAcc), 0, 100)
      : calcFinalAccuracy(attacker, defender, overrideAcc);
    // ロックオン: 次の一回の攻撃の確定率+50% → 攻撃判定時に消費
    if (attacker.activeLockonStacks > 0) {
      attacker.activeLockonStacks = 0;
    }
    const roll = randInt(1, 100);
    const aStats = getEffectiveStats(attacker);
    const dStats = getEffectiveStats(defender);

    let hit = false;
    if (roll <= finalAcc) {
      hit = true;
      if (!pierceAll && defender.jobId === "assassin") {
        const evadeRate = clamp(10 + (dStats.spd - aStats.spd), 0, 95);
        if (randInt(1, 100) <= evadeRate) {
          notes.push(`🗡️ 外れた！（${defender.name}の［暗殺術］で回避）`);
          return false;
        }
      }
    } else if (isAttackSkill && attacker.nonEuclideanTurns > 0) {
      // 063 非ユークリッド幾何学 reroll
      const boosted = clamp(ceil(finalAcc * 1.2), 0, 100);
      if (randInt(1, 100) < boosted) {
        hit = true;
        notes.push(`📐 ［非ユークリッド幾何学］により空間が歪み命中！`);
      } else {
        hit = false;
        notes.push(`💨 外れた！`);
      }
    } else {
      hit = false;
      notes.push(`💨 外れた！`);
    }

    if (hit && isMelee && !pierceAll && defender.jobId === "samurai") {
      const parryChance = Math.min(30, dStats.acc);
      if (randInt(1, 100) <= parryChance) {
        notes.push(`⚔️ 弾かれた！（${defender.name}の［弾き］）`);
        return false;
      }
    }

    return hit;
  }

  function applyOnHitJobPassives(attacker, defender, totalHpDamage, totalAfterDef, isNormalAttack, isBasicSkill, notes) {
    if (totalAfterDef > 0) {
      attacker.damageDealtCount += 1;
      if (isNormalAttack || isBasicSkill) attacker.basicDamageDealtCount += 1;
    }

    if (attacker.jobId === "knight" && totalAfterDef >= 11) {
      for (const sl of [...defender.initialSlots, ...defender.drawnSlots]) {
        if (sl.cdRemaining > 0) sl.cdRemaining += 1;
      }
      notes.push(`🛡️ ［加虐心］発動！${defender.name}のCT中スキルが+1ロール延長！`);
    }

    if (attacker.jobId === "warrior" && totalAfterDef > 0 && canReceiveDebuff(defender)) {
      defender.warriorDefDebuffTurns = 2;
      notes.push(`🪓 ［鎧砕き］発動！${defender.name}の防御力が2ロールの間 -6！`);
    }

    if (attacker.jobId === "vampire" && isNormalAttack && totalHpDamage > 0) {
      healPlayer(attacker, totalHpDamage, notes, 45);
    }

    if (attacker.jobId === "gunman" && isNormalAttack && totalAfterDef > 0 && canReceiveDebuff(defender)) {
      attacker.gunmanHitCounter += 1;
      if (attacker.gunmanHitCounter >= 2) {
        attacker.gunmanHitCounter -= 2;
        defender.healNegateStacks += 1;
        notes.push(`🔫 ［出血］発動！${defender.name}の次の回復を1回無効化！`);
      }
    }
  }

  function getNinjaSpeedBonus(attacker, defender) {
    if (attacker.jobId !== "ninja") return 0;
    const aStats = getEffectiveStats(attacker);
    const dStats = getEffectiveStats(defender);
    return Math.max(0, ceil((aStats.spd - dStats.spd) / 10));
  }

  function clearEquippedWeapons(player, notes = null, except = null) {
    const removed = [];
    if (except !== "scythe" && player.scytheActive) {
      player.scytheActive = false;
      removed.push("大鎌");
    }
    if (except !== "phantom_twin" && player.phantomTwinActive) {
      player.phantomTwinActive = false;
      removed.push("双剣");
    }
    if (except !== "gods_warrior" && player.godsWarriorActive) {
      player.godsWarriorActive = false;
      removed.push("大剣");
    }
    if (except !== "dragon_slayer" && player.dragonSlayerActive) {
      player.dragonSlayerActive = false;
      player.dragonSlayerNormalCd = 0;
      player.dragonSlayerNormalJustUsed = false;
      player.dragonSlayerStrikePending = false;
      player.dragonSlayerStrikeReady = false;
      removed.push("大斧槍");
    }
    if (except !== "emperor_guard" && player.emperorGuardActive) {
      player.emperorGuardActive = false;
      player.emperorShieldGuardActive = false;
      removed.push("近衛装備");
    }
    if (notes && removed.length > 0) {
      notes.push(`🔄 装備中だった［${removed.join("・")}］が上書き解除された！`);
    }
  }

  function clearSpecialStates(target, maxToClear = Infinity, resetStatBuffs = false) {
    let cleared = 0;
    const checks = [
      () => { if (target.activeLockonStacks > 0 || target.pendingLockonStacks > 0) { target.activeLockonStacks = 0; target.pendingLockonStacks = 0; return true; } return false; },
      () => { if (target.activeArcherCharge || target.pendingArcherCharge) { target.activeArcherCharge = false; target.pendingArcherCharge = false; return true; } return false; },
      () => { if (target.scytheActive) { target.scytheActive = false; return true; } return false; },
      () => { if (target.godsWarriorActive) { target.godsWarriorActive = false; return true; } return false; },
      () => { if (target.dragonSlayerActive) { target.dragonSlayerActive = false; target.dragonSlayerNormalCd = 0; target.dragonSlayerStrikeReady = false; target.dragonSlayerStrikePending = false; return true; } return false; },
      () => { if (target.emperorGuardActive) { target.emperorGuardActive = false; target.emperorShieldGuardActive = false; return true; } return false; },
      () => { if (target.activeMoonlight || target.pendingMoonlight) { target.activeMoonlight = false; target.pendingMoonlight = false; return true; } return false; },
      () => { if (target.phantomTwinActive) { target.phantomTwinActive = false; return true; } return false; },
      () => { if (target.thousandWingsTurns > 0) { target.thousandWingsTurns = 0; target.thousandWingsSpd = 0; target.thousandWingsAtkReady = false; return true; } return false; },
      () => { if (target.dragonDescentStacks > 0) { target.dragonDescentStacks = 0; return true; } return false; },
      () => { if (target.starWingTurns > 0 || target.starWingStoredDmg > 0) { target.starWingTurns = 0; target.starWingStoredDmg = 0; return true; } return false; },
      () => { if (target.cosmicTurns > 0 || target.cosmicReady) { target.cosmicTurns = 0; target.cosmicReady = false; target.cosmicSlowStacks = 0; return true; } return false; },
      () => { if (target.frankensteinWatchTurns > 0 || target.frankensteinActiveTurns > 0) { target.frankensteinWatchTurns = 0; target.frankensteinActiveTurns = 0; return true; } return false; },
      () => { if (target.goldRushTurns > 0) { target.goldRushTurns = 0; return true; } return false; },
      () => { if (target.inciteTurns > 0) { target.inciteTurns = 0; return true; } return false; },
      () => { if (target.blazingFlameBuffTurns > 0) { target.blazingFlameBuffTurns = 0; return true; } return false; },
      () => { if (target.meditationTurns > 0) { target.meditationTurns = 0; return true; } return false; },
      () => { if (target.purityImmuneTurns > 0) { target.purityImmuneTurns = 0; return true; } return false; },
      () => { if (target.freeWillTurns > 0) { target.freeWillTurns = 0; return true; } return false; },
      () => { if (target.nonEuclideanTurns > 0) { target.nonEuclideanTurns = 0; return true; } return false; },
      () => { if (target.hellGateStacks > 0) { target.hellGateStacks = 0; return true; } return false; },
      () => { if (target.hellionDefActive) { target.hellionDefActive = false; return true; } return false; },
      () => { if (target.manaTimeConvertActive) { target.manaTimeConvertActive = false; target.delayedSkills = []; return true; } return false; },
      () => { if (target.rebirthStacks > 0) { target.rebirthStacks = 0; return true; } return false; },
      () => { if (target.lifeClingLeft > 0) { target.lifeClingLeft = 0; return true; } return false; },
      () => { if (target.muramasaStacks > 0) { target.muramasaStacks = 0; return true; } return false; },
      () => { if (target.accelStacks > 0) { target.accelStacks = 0; return true; } return false; },
      () => { if (target.manaGainBonus > 0) { target.manaGainBonus = 0; return true; } return false; },
      () => { if (target.nextManaBonus > 0) { target.nextManaBonus = 0; return true; } return false; },
      () => { if (target.overheatBonus > 0) { target.overheatBonus = 0; return true; } return false; },
      () => { if (target.extraTurnQueued > 0) { target.extraTurnQueued = 0; return true; } return false; },
      () => { if (target.nextAttackBurnsMaxHp > 0) { target.nextAttackBurnsMaxHp = 0; return true; } return false; },
      () => { if (target.abyssalLightRegenTurns > 0) { target.abyssalLightRegenTurns = 0; return true; } return false; },
      () => { if (target.shineWaveTurns > 0) { target.shineWaveTurns = 0; return true; } return false; },
      () => { if (target.shieldSpikeBonus > 0) { target.shieldSpikeBonus = 0; return true; } return false; },
      () => { if (target.lordOfSilenceTurns > 0) { target.lordOfSilenceTurns = 0; return true; } return false; }
    ];

    for (const fn of checks) {
      if (cleared >= maxToClear) break;
      if (fn()) cleared++;
    }

    if (resetStatBuffs) {
      const baseJob = DATA.getJob(target.jobId);
      if (target.thisRollAtkBuff > 0) { target.thisRollAtkBuff = 0; cleared++; }
      if (target.thisRollSpdBuff > 0) { target.thisRollSpdBuff = 0; cleared++; }
      if (target.thisRollAccBuff > 0) { target.thisRollAccBuff = 0; cleared++; }
      if (target.flatDmgBonus > 0) { target.flatDmgBonus = 0; cleared++; }
      if (target.atk > baseJob.atk) { target.atk = baseJob.atk; cleared++; }
      if (target.def > baseJob.def) { target.def = baseJob.def; cleared++; }
      if (target.spd > baseJob.spd) { target.spd = baseJob.spd; cleared++; }
      if (target.acc > baseJob.acc) { target.acc = baseJob.acc; cleared++; }
    }
    return cleared;
  }

  function clearRandomBuffOrSpecial(target) {
    const baseJob = DATA.getJob(target.jobId);
    const pool = [];
    if (target.activeLockonStacks > 0 || target.pendingLockonStacks > 0) pool.push({ label: "ロックオン", run: () => { target.activeLockonStacks = 0; target.pendingLockonStacks = 0; } });
    if (target.activeArcherCharge || target.pendingArcherCharge) pool.push({ label: "引き絞り", run: () => { target.activeArcherCharge = false; target.pendingArcherCharge = false; } });
    if (target.scytheActive) pool.push({ label: "大鎌", run: () => { target.scytheActive = false; } });
    if (target.godsWarriorActive) pool.push({ label: "大剣", run: () => { target.godsWarriorActive = false; } });
    if (target.dragonSlayerActive) pool.push({ label: "大斧槍", run: () => { target.dragonSlayerActive = false; target.dragonSlayerNormalCd = 0; target.dragonSlayerStrikeReady = false; target.dragonSlayerStrikePending = false; } });
    if (target.phantomTwinActive) pool.push({ label: "双剣", run: () => { target.phantomTwinActive = false; } });
    if (target.thousandWingsTurns > 0) pool.push({ label: "千星を漕ぐ翼", run: () => { target.thousandWingsTurns = 0; target.thousandWingsSpd = 0; target.thousandWingsAtkReady = false; } });
    if (target.dragonDescentStacks > 0) pool.push({ label: "龍臨", run: () => { target.dragonDescentStacks = 0; } });
    if (target.starWingTurns > 0 || target.starWingStoredDmg > 0) pool.push({ label: "星を呑む翼", run: () => { target.starWingTurns = 0; target.starWingStoredDmg = 0; } });
    if (target.cosmicTurns > 0 || target.cosmicReady) pool.push({ label: "コズミック", run: () => { target.cosmicTurns = 0; target.cosmicReady = false; target.cosmicSlowStacks = 0; } });
    if (target.goldRushTurns > 0) pool.push({ label: "ゴールドラッシュ", run: () => { target.goldRushTurns = 0; } });
    if (target.inciteTurns > 0) pool.push({ label: "扇動", run: () => { target.inciteTurns = 0; } });
    if (target.blazingFlameBuffTurns > 0) pool.push({ label: "煌天バフ", run: () => { target.blazingFlameBuffTurns = 0; } });
    if (target.purityImmuneTurns > 0) pool.push({ label: "聖潔", run: () => { target.purityImmuneTurns = 0; } });
    if (target.freeWillTurns > 0) pool.push({ label: "自由意志", run: () => { target.freeWillTurns = 0; } });
    if (target.nonEuclideanTurns > 0) pool.push({ label: "非ユークリッド", run: () => { target.nonEuclideanTurns = 0; } });
    if (target.hellGateStacks > 0) pool.push({ label: "地獄門", run: () => { target.hellGateStacks = 0; } });
    if (target.hellionDefActive) pool.push({ label: "拒食", run: () => { target.hellionDefActive = false; } });
    if (target.rebirthStacks > 0) pool.push({ label: "再誕", run: () => { target.rebirthStacks = 0; } });
    if (target.lifeClingLeft > 0) pool.push({ label: "生への執着", run: () => { target.lifeClingLeft = 0; } });
    if (target.muramasaStacks > 0) pool.push({ label: "ムラマサ", run: () => { target.muramasaStacks = 0; } });
    if (target.accelStacks > 0) pool.push({ label: "加速", run: () => { target.accelStacks = 0; } });
    if (target.manaGainBonus > 0) pool.push({ label: "マナの宝珠", run: () => { target.manaGainBonus = 0; } });
    if (target.abyssalLightRegenTurns > 0) pool.push({ label: "神淵の加護", run: () => { target.abyssalLightRegenTurns = 0; } });
    if (target.shineWaveTurns > 0) pool.push({ label: "シャインウェーブ", run: () => { target.shineWaveTurns = 0; } });
    if (target.lordOfSilenceTurns > 0) pool.push({ label: "静寂の諸王", run: () => { target.lordOfSilenceTurns = 0; } });
    if (target.atk > baseJob.atk || target.thisRollAtkBuff > 0) pool.push({ label: "攻撃力強化", run: () => { target.atk = Math.min(target.atk, baseJob.atk); target.thisRollAtkBuff = 0; } });
    if (target.def > baseJob.def) pool.push({ label: "防御力強化", run: () => { target.def = baseJob.def; } });
    if (target.spd > baseJob.spd || target.thisRollSpdBuff > 0) pool.push({ label: "速度強化", run: () => { target.spd = Math.min(target.spd, baseJob.spd); target.thisRollSpdBuff = 0; } });
    if (target.acc > baseJob.acc || target.thisRollAccBuff > 0) pool.push({ label: "確定率強化", run: () => { target.acc = Math.min(target.acc, baseJob.acc); target.thisRollAccBuff = 0; } });
    if (pool.length === 0) return null;
    const picked = pool[randInt(0, pool.length - 1)];
    picked.run();
    return picked.label;
  }

  function triggerDragonFollowup(state, actor, opp, notes) {
    if (actor.dragonDescentStacks <= 0 || opp.hp <= 0) return;
    const aStats = getEffectiveStats(actor);
    for (let i = 0; i < actor.dragonDescentStacks && opp.hp > 0; i++) {
      const hit = resolveAttackHit(state, actor, opp, { isMelee: false, overrideAcc: aStats.acc + 40 }, notes);
      if (hit) {
        notes.push(`🐉 ［龍臨］追撃！`);
        applyDamage(state, opp, aStats.atk + 1, { isSkillDamage: true, attacker: actor }, notes);
      }
    }
  }

  // --- Skill Cost & Availability ---

  function getSkillCost(player, skillDef) {
    if (player.manaTimeConvertActive && skillDef.id !== "021") return 0;
    return getRawSkillCost(player, skillDef);
  }

  function getRawSkillCost(player, skillDef) {
    if (skillDef.cost === "turns") return player.turn;
    if (skillDef.cost === "half_mana") return ceil(player.mana * 0.5);
    if (skillDef.cost === "crimson") return 1 + player.crimsonUsesThisRoll + player.overheatBonus;
    const base = Number(skillDef.cost || 0);
    return base > 0 ? base + player.overheatBonus : 0;
  }

  function canUseSlot(state, playerIdx, slot, targetIdx = null) {
    const p = state.players[playerIdx];
    const opp = getTargetOpponent(state, playerIdx, targetIdx);
    const def = DATA.getSkill(slot.skillId);
    if (!def) return { ok: false, reason: "不明なスキル" };
    if (def.id === "050" || def.id === "059" || def.id === "064" || def.id === "084" || def.id === "092") {
      return { ok: false, reason: "自動発動スキル" };
    }
    const lordSilenceActive = state.players.some((pl) => pl.hp > 0 && pl.lordOfSilenceTurns > 0 && (pl.index === playerIdx || canReceiveDebuff(p)));
    if (p.silenceTurns > 0 || lordSilenceActive) return { ok: false, reason: "静寂中（スキル使用不可）" };
    if (slot.exiled) return { ok: false, reason: "［除外］中" };
    if (slot.cdRemaining > 0) return { ok: false, reason: `CT残り${slot.cdRemaining}ロル` };

    const cost = getSkillCost(p, def);
    if (!state.settings.verifyMode && p.mana < cost) return { ok: false, reason: `マナ不足(必要:${cost})` };

    if (def.id === "init_ambush" && opp.attackedLastRoll) {
      return { ok: false, reason: "相手が前ロルに攻撃したため不可" };
    }
    if (def.id === "init_revival_dance" && p.revivedWindowTurns <= 0) {
      return { ok: false, reason: "リザレクション復活ロルまたは次ロルのみ発動可" };
    }
    if (def.id === "init_juggle") {
      if (p.juggleUsedThisTurn) return { ok: false, reason: "お手玉は1ターンに1度のみ" };
      if (p.juggleActive && !state.settings.verifyMode && p.mana < p.juggleCount) {
        return { ok: false, reason: `解放マナ不足(必要:${p.juggleCount})` };
      }
    }
    if (def.id === "007") {
      const hasReloadable = [...p.initialSlots, ...p.drawnSlots].some(
        (s) => s.exiled && !p.reloadedIds.includes(s.skillId)
      );
      if (!hasReloadable) return { ok: false, reason: "解除可能な［除外］スキルなし" };
    }
    if (def.id === "038" && p.turn < 6) {
      return { ok: false, reason: `6ターン経過後に発動可(現在${p.turn})` };
    }
    if (def.id === "044" && p.hp > ceil(p.maxHp * 0.5)) {
      return { ok: false, reason: "体力が半分以下の時のみ発動可" };
    }
    if (def.id === "045" && p.turn === 0) {
      return { ok: false, reason: "経過ロール数が0のため不可" };
    }
    if (def.id === "057" && p.turn < 10) {
      return { ok: false, reason: `10ターン経過後に発動可(現在${p.turn})` };
    }
    if (def.id === "086" && p.turn < 3) {
      return { ok: false, reason: `戦闘開始から3ターンは使用不可(現在${p.turn})` };
    }
    if (def.id === "098" && !opp.attackedLastRoll) {
      return { ok: false, reason: "相手が前ロルに攻撃していないため不可" };
    }
    if (def.id === "099" && p.turn < 10) {
      return { ok: false, reason: `10ターン経過後に発動可(現在${p.turn})` };
    }
    return { ok: true };
  }

  // --- Skill Execution (All 64 + 10 Initial) ---

  function executeSkillEffect(state, actorIdx, skillDef, slot, extraTarget, notes, isCopied = false, targetIdx = null) {
    const actor = state.players[actorIdx];
    const opp = getTargetOpponent(state, actorIdx, targetIdx);
    const aStats = getEffectiveStats(actor);
    const oh = actor.overheatBonus; // 047 オーバーヒート bonus
    const db = actor.jobId === "imprisoner" ? 1 : 0; // 幽閉術師 passive: all inflicted debuffs/obstructions +1 turn
    const archerBonus = actor.activeArcherCharge ? 4 : 0;
    const ninjaBonus = getNinjaSpeedBonus(actor, opp);
    const isBasicSkill = slot ? slot.isInitial : false;

    // 道化師 passive: 道化の心 (+2 SPD whenever an initial skill is activated)
    if (actor.jobId === "jester" && isBasicSkill && !isCopied) {
      actor.spd += 2;
      notes.push(`🤡 ［道化の心］速度+2！（現在:${actor.spd}）`);
    }

    const dealSkillAttack = (baseDmg, hits = 1, opts = {}) => {
      actor.attackedThisRoll = true;
      actor.attackCountSinceJudge += 1;
      let totalHp = 0;
      let totalAfter = 0;
      let hitAny = false;
      const spikeBonus = actor.shieldSpikeBonus > 0 ? actor.shieldSpikeBonus : 0;
      if (spikeBonus > 0) {
        actor.shieldSpikeBonus = 0;
        notes.push(`🛡️⚡ ［シールドスパイク］威力+${spikeBonus}！`);
      }

      for (let h = 0; h < hits; h++) {
        const hitOk = resolveAttackHit(state, actor, opp, {
          isMelee: opts.isMelee ?? !!skillDef.isMelee,
          overrideAcc: opts.overrideAcc ?? null,
          ignoreSpeed: opts.ignoreSpeed ?? false,
          guaranteed100: opts.guaranteed100 ?? false,
          pierceAll: opts.pierceAll ?? false,
          isAttackSkill: true
        }, notes);
        if (hitOk) {
          hitAny = true;
          const extra = (opts.noBonus ? 0 : archerBonus + ninjaBonus) + (h === 0 ? spikeBonus : 0);
          const res = applyDamage(state, opp, baseDmg + oh + extra, {
            ignoreDef: opts.ignoreDef || 0,
            fixedDamage: opts.fixedDamage || false,
            pierceAll: opts.pierceAll || false,
            isSkillDamage: true,
            attacker: actor
          }, notes);
          totalHp += res.hpDamage;
          totalAfter += res.totalAfterDef;
        }
      }
      if (totalAfter > 0) {
        applyOnHitJobPassives(actor, opp, totalHp, totalAfter, false, isBasicSkill, notes);
      }
      return { totalHp, totalAfter, hitAny };
    };

    switch (skillDef.id) {
      // --- Initial Skills (10) ---
      case "init_attack":
        if (canReceiveBuff(actor)) {
          actor.thisRollAtkBuff += 3 + oh;
          actor.thisRollAccBuff += 10 + oh;
          notes.push(`⚡ このロル間、攻撃力+${3 + oh}・確定率+${10 + oh}%`);
        }
        break;
      case "init_lockon":
        if (canReceiveBuff(actor)) {
          actor.activeLockonStacks += 1;
          notes.push(`🎯 次の一回の攻撃の確定率+50%`);
        }
        break;
      case "init_harden":
        if (canReceiveBuff(actor)) {
          actor.def += 1 + oh;
          notes.push(`🛡️ 防御力+${1 + oh}`);
        }
        break;
      case "init_wisdom": {
        const g = gainMana(state, actor, 3 + oh, false, notes);
        notes.push(`📘 マナ+${g}`);
        break;
      }
      case "init_guard":
        actor.shield += 4 + oh;
        notes.push(`🛡️ シールド+${4 + oh}`);
        break;
      case "init_crossslash":
        dealSkillAttack(4, 2 + oh, { isMelee: true });
        break;
      case "init_stepin":
        if (canReceiveBuff(actor)) {
          actor.spd += 10 + oh;
          notes.push(`💨 速度+${10 + oh}`);
        }
        break;
      case "init_growth":
        if (canReceiveBuff(actor)) {
          actor.atk += 1 + oh;
          notes.push(`🔥 攻撃力+${1 + oh}`);
        }
        break;
      case "init_godspeed":
        dealSkillAttack(4, 1, { isMelee: true });
        break;
      case "init_ambush":
        dealSkillAttack(3 + aStats.atk, 1, { isMelee: true });
        break;
      case "init_bite": {
        const petDmg = ceil(aStats.atk * 0.5);
        notes.push(`🦁 ペットの噛みつき！（威力:${petDmg}）`);
        dealSkillAttack(petDmg, 1, { isMelee: true });
        break;
      }
      case "init_crush": {
        const res = dealSkillAttack(aStats.atk + 2, 1, { isMelee: true });
        if (res.totalAfter >= 10 && canReceiveDebuff(opp)) {
          opp.def -= 1 + oh;
          notes.push(`🥊 ［破砕撃］10ダメージ以上達成！${opp.name}の防御力が永続で-${1 + oh}！`);
        }
        break;
      }
      case "init_kick": {
        const res = dealSkillAttack(aStats.atk + 3, 1, { isMelee: true });
        if (res.totalAfter >= 10 && canReceiveDebuff(opp)) {
          opp.kickAccDebuffTurns += 1 + oh;
          notes.push(`🦵 ［強蹴］10ダメージ以上達成！${opp.name}の確定率が1ターン -10%！`);
        }
        break;
      }
      case "init_sacred_prayer": {
        healPlayer(actor, 4 + oh, notes);
        actor.shield += 2 + oh;
        actor.usedSacredPrayerThisRoll = true;
        notes.push(`🙏 シールド+${2 + oh}`);
        break;
      }
      case "init_sacred_mace": {
        let bonus = 0;
        const hpAccBonus = ceil(actor.hp * 0.4);
        notes.push(`🙏 ［神聖なメイス］現在体力40%分の確定率ボーナス(+${hpAccBonus}%)！`);
        if (actor.usedSacredPrayerLastRoll) {
          bonus = ceil(actor.hp * 0.4);
          notes.push(`🙏 ［神聖な祈り］連携！追加ダメージ+${bonus}（現在体力40%）！`);
        }
        dealSkillAttack(5 + bonus, 1, { isMelee: true, overrideAcc: aStats.acc + hpAccBonus });
        break;
      }
      case "init_scratch": {
        const dmg = ceil(aStats.atk * 0.8);
        notes.push(`🐺 ［ひっかき］攻撃力×0.8(${dmg})の2連撃！`);
        dealSkillAttack(dmg, 2, { isMelee: true });
        break;
      }
      case "init_moonlight": {
        if (canReceiveBuff(actor)) {
          actor.pendingMoonlight = true;
          notes.push(`🌙 ［月光］次のロル、攻撃力×1.3！`);
        }
        break;
      }
      case "init_wind_to_flower": {
        if (canReceiveDebuff(opp)) {
          const dur = 1 + oh + db;
          opp.windToFlowerTurns += dur;
          notes.push(`🌸 ［華には風と］${opp.name}に${dur}ターン速度-30%を付与！`);
        } else {
          notes.push(`✨ ${opp.name}はデバフを無効化した！`);
        }
        break;
      }
      case "init_clouds_to_moon": {
        actor.usedCloudsToMoonThisRoll = true;
        if (canReceiveDebuff(opp)) {
          const dur = 2 + oh + db;
          opp.cloudsToMoonTurns += dur;
          notes.push(`☁️ ［月には叢雲］${opp.name}に${dur}ターン最終与ダメージ-30%を付与！`);
        } else {
          notes.push(`✨ ${opp.name}はデバフを無効化した！`);
        }
        break;
      }
      case "init_revival_dance": {
        if (canReceiveBuff(actor)) {
          actor.revivalDanceActive = true;
          notes.push(`💃🔥 ［復活の舞］このロルの間、攻撃力×1.8・防御力+3・速度+50！`);
        }
        break;
      }
      case "init_fuji": {
        for (let k = 0; k < 2; k++) {
          const loss = actor.resurrectionStacks;
          actor.maxHp = Math.max(0, actor.maxHp - loss);
          if (actor.hp > actor.maxHp) actor.hp = actor.maxHp;
          actor.resurrectionStacks += 1;
          notes.push(`🗻 ［富士］(${k + 1}回目) 最大体力-${loss}（現在最大:${actor.maxHp}）→「リザレクション」+1（計${actor.resurrectionStacks}）！`);
          if (actor.maxHp <= 0) break;
        }
        if (actor.hp > 0) {
          actor.fujiDeathBonusActive = true;
          notes.push(`🗻 次の相手ロル中に死亡すると追加で「リザレクション」+2！`);
        }
        break;
      }
      case "init_marionette": {
        const r = randInt(1, 2);
        if (r === 1) {
          const dur = 2 + oh;
          actor.marionetteSlowTurns += dur;
          notes.push(`🧵 ［操り人形］1d2→[1] ${actor.name}は${dur}ターンの間、速度×0.6！`);
        } else if (canReceiveDebuff(opp)) {
          const dur = 2 + oh + db;
          opp.marionetteSlowTurns += dur;
          notes.push(`🧵 ［操り人形］1d2→[2] ${opp.name}は${dur}ターンの間、速度×0.6！`);
        } else {
          notes.push(`🧵 ［操り人形］1d2→[2] ${opp.name}はデバフを無効化した！`);
        }
        break;
      }
      case "init_juggle": {
        actor.juggleUsedThisTurn = true;
        if (!actor.juggleActive) {
          actor.juggleActive = true;
          actor.juggleCount = 0;
          notes.push(`🎪 ［お手玉］開始！（「球を回す」でターン消費＆回数+1、次にお手玉を押すと現在回数で解放）`);
        } else {
          const cnt = actor.juggleCount;
          actor.juggleActive = false;
          actor.juggleCount = 0;
          if (cnt > 0) {
            if (!state.settings.verifyMode) actor.mana = Math.max(0, actor.mana - cnt);
            actor.totalManaSpent += cnt;
            if (actor.cosmicTurns > 0) actor.cosmicManaSpent = true;
            if (slot) slot.cdRemaining = cnt + oh;
          }
          const r = randInt(1, 3);
          const bonus = cnt * 2;
          if (r === 1) {
            const val = 1 + bonus + oh;
            if (canReceiveBuff(actor)) {
              actor.atk += val;
              actor.spd += val;
              notes.push(`🎪 ［お手玉］(${cnt}回・消費マナ${cnt}) 1d3→[1] 自身の攻撃力+${val}・速度+${val}！`);
            }
          } else if (r === 2) {
            const val = 10 + bonus + oh;
            if (canReceiveDebuff(opp)) {
              opp.spd = Math.max(1, opp.spd - val);
              notes.push(`🎪 ［お手玉］(${cnt}回・消費マナ${cnt}) 1d3→[2] ${opp.name}の速度-${val}！`);
            } else {
              notes.push(`🎪 ［お手玉］(${cnt}回) 1d3→[2] ${opp.name}はデバフを無効化した！`);
            }
          } else {
            const val = 2 + bonus + oh;
            actor.maxHp += val;
            healPlayer(actor, val, notes);
            notes.push(`🎪 ［お手玉］(${cnt}回・消費マナ${cnt}) 1d3→[3] 最大体力+${val}＆HP回復+${val}！`);
          }
        }
        break;
      }

      case "init_fatal_stance": {
        if (canReceiveBuff(actor)) {
          actor.fatalStanceActive = true;
          notes.push(`⚔️ ［致命の構え］発動！（速度+30・防御+1 / 被弾時に構えを失い通常攻撃で反撃）`);
        }
        break;
      }
      case "init_fatal_sword": {
        if (actor.fatalStanceActive) {
          actor.fatalStanceActive = false;
          notes.push(`⚡ ［構え］を消費して［致命の剣］が［即効］化！`);
        }
        for (let h = 0; h < 3 && opp.hp > 0; h++) {
          const res = dealSkillAttack(4 + oh, 1, { isMelee: true });
          if (res.hitAny && opp.hp > 0) {
            addBleed(state, opp, 15, notes);
          }
        }
        break;
      }

      // --- Numbered Skills (001 - 064) ---
      case "001": {
        let cnt = 0;
        for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
          if (sl.exiled) { sl.exiled = false; cnt++; }
        }
        notes.push(`♻️ ［除外］中のスキル ${cnt} 個をすべて復活させた！`);
        break;
      }
      case "002": {
        const g = gainMana(state, actor, 6 + oh, false, notes);
        notes.push(`💎 マナ+${g}`);
        break;
      }
      case "003": {
        const cands = opp.drawnSlots.filter((s) => !s.exiled);
        if (cands.length > 0 && canReceiveDebuff(opp)) {
          const pick = cands[randInt(0, cands.length - 1)];
          pick.exiled = true;
          pick.revealed = true;
          const pDef = DATA.getSkill(pick.skillId);
          notes.push(`🧪 ${opp.name}の「${pDef ? pDef.name : pick.skillId}」に［除外］を付与！`);
        }
        break;
      }
      case "004": {
        if (opp.drawnSlots.length > 0 && canReceiveDebuff(opp)) {
          opp.drawnSlots[randInt(0, opp.drawnSlots.length - 1)].trapped = true;
          notes.push(`🕸️ ${opp.name}の所持スキル1つに［トラップ］を設置！`);
        }
        break;
      }
      case "005": {
        if (opp.drawnSlots.length > 0) {
          const pick = opp.drawnSlots[randInt(0, opp.drawnSlots.length - 1)];
          const copiedDef = DATA.getSkill(pick.skillId);
          if (copiedDef && !["005", "050", "059", "064", "084", "092"].includes(copiedDef.id)) {
            pick.revealed = true;
            notes.push(`🦊 「${copiedDef.no} ${copiedDef.name}」を掠め取って発動！`);
            executeSkillEffect(state, actorIdx, copiedDef, null, null, notes, true);
          } else {
            notes.push(`🦊 掠め取りは不発だった！`);
          }
        }
        break;
      }
      case "006": {
        if (!canReceiveDebuff(opp)) { notes.push(`✨ ${opp.name}はデバフを無効化した！`); break; }
        const r = randInt(1, 100);
        const stat = r <= 25 ? "atk" : r <= 50 ? "def" : r <= 75 ? "spd" : "acc";
        const label = { atk: "攻撃力", def: "防御力", spd: "速度", acc: "確定率" }[stat];
        opp.parrotDebuffs.push({ stat, amount: 2 + oh, turns: 2 + oh });
        notes.push(`🦜 ${opp.name}の${label}が${2 + oh}ロル間 -${2 + oh}！`);
        break;
      }
      case "007": {
        const allSlots = [...actor.initialSlots, ...actor.drawnSlots];
        const canPick = (s) => s.exiled && !actor.reloadedIds.includes(s.skillId);
        const target = (extraTarget && allSlots.find((s) => s.skillId === extraTarget && canPick(s))) || allSlots.find(canPick);
        if (target) {
          target.exiled = false;
          actor.reloadedIds.push(target.skillId);
          const tDef = DATA.getSkill(target.skillId);
          notes.push(`🔄 「${tDef ? tDef.name : target.skillId}」の［除外］を解除！（以降リロード対象外）`);
        }
        break;
      }
      case "008": {
        const r = randInt(1, 2);
        if (r === 1) {
          actor.healBlockTurns += 4 + oh;
          notes.push(`💀 1d2→[1] ${actor.name}に${4 + oh}ロル間「回復無効」付与！`);
        } else if (canReceiveDebuff(opp)) {
          opp.healBlockTurns += 4 + oh + db;
          notes.push(`💀 1d2→[2] ${opp.name}に${4 + oh + db}ロル間「回復無効」付与！`);
        }
        break;
      }
      case "009":
        actor.nextAttackBurnsMaxHp += 1;
        notes.push(`🔥 次の攻撃は与ダメージ分、相手の最大体力を削る！`);
        break;
      case "010":
        actor.dragonDescentStacks += 1;
        notes.push(`🐉 ［龍臨］発動！(×${actor.dragonDescentStacks}) 攻撃・スキル発動時に追撃発生`);
        break;
      case "011":
        actor.deathSentenceTimers.push({ turns: 3 + oh });
        notes.push(`⚖️ ［死刑宣告］！${3 + oh}ロル後に最多与ダメ回数側が確定ダメージを発動！`);
        break;
      case "012": {
        const sh = ceil(actor.hp * 0.5) + oh;
        actor.shield += sh;
        notes.push(`🔮 シールド+${sh}`);
        break;
      }
      case "013": {
        const r = randInt(1, 2);
        if (r === 1) {
          const old = actor.hp;
          actor.hp = ceil(actor.hp * 0.5);
          notes.push(`🐱 1d2→[1] ${actor.name}の体力が半分 (${old}→${actor.hp})`);
        } else {
          const old = opp.hp;
          opp.hp = ceil(opp.hp * 0.5);
          notes.push(`🐱 1d2→[2] ${opp.name}の体力が半分 (${old}→${opp.hp})`);
        }
        break;
      }
      case "014": {
        applyDamage(state, actor, 5, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
        if (actor.hp > 0) {
          clearEquippedWeapons(actor, notes, "scythe");
          actor.scytheActive = true;
          notes.push(`🩸 武器が［大鎌］に変化！（攻撃×1.2+1、速度+25、確定+25%、毎ロル体力-2）`);
        }
        break;
      }
      case "015":
        actor.starWingTurns += 1 + oh;
        actor.starWingPenaltyTurns = Math.max(actor.starWingPenaltyTurns, 2);
        notes.push(`🌌 ［星を呑む翼］展開！次ターン開始時まで相手の攻撃を吸収無効化！`);
        break;
      case "016":
        if (canReceiveBuff(actor)) {
          actor.maxHp += 1 + oh;
          actor.hp += 1 + oh;
          actor.atk += 1 + oh;
          actor.def += 1 + oh;
          notes.push(`👁️ 体力・攻撃力・防御力がそれぞれ+${1 + oh}！`);
        }
        break;
      case "017":
        actor.frankensteinWatchTurns += 2 + oh;
        notes.push(`⚡ ［フランケンシュタイン］起動！${2 + oh}ロル以内に倒されると体力30で復活！`);
        break;
      case "018":
        actor.courtTurns = 4 + oh;
        actor.attackCountSinceJudge = 0;
        opp.attackCountSinceJudge = 0;
        notes.push(`⚖️ ${4 + oh}ロル後に［裁判］を開廷する！`);
        break;
      case "019":
        if (canReceiveDebuff(opp)) {
          opp.propagandaTurns += 3 + oh + db;
          notes.push(`📢 ${3 + oh + db}ロル間、${opp.name}の速度×0.75！`);
        }
        break;
      case "020":
        if (canReceiveBuff(actor)) {
          actor.inciteTurns += 2 + oh;
          notes.push(`🔥 ${2 + oh}ロル間、速度と攻撃力×1.3！`);
        }
        break;
      case "021":
        actor.manaTimeConvertActive = true;
        notes.push(`⏳ ［魔刻変換］発動！以降マナ消費スキルは遅延発動(マナ0)になる！`);
        break;
      case "022":
        dealSkillAttack(aStats.atk, 1, { isMelee: true, pierceAll: true, overrideAcc: clamp(aStats.acc + 30, 0, 100) });
        break;
      case "023": {
        const r = randInt(1, 3);
        if (r === 3 && canReceiveBuff(actor)) {
          actor.goldRushTurns += 3 + oh;
          notes.push(`💰 1d3→[3] 大成功！${3 + oh}ロル間、攻撃・防御×1.3、速度×0.75！`);
        } else {
          notes.push(`💰 1d3→[${r}] 不発！`);
        }
        break;
      }
      case "024": {
        const bonus = actor.shield;
        actor.shieldSpikeBonus += bonus;
        notes.push(`🛡️⚡ ［シールドスパイク］次の一回の攻撃威力+${bonus}！（現在のシールド分）`);
        break;
      }
      case "025":
        actor.lifeClingLeft += 2 + oh;
        notes.push(`🕯️ ［生への執着］付与（自傷死時に合計${actor.lifeClingLeft}回まで体力5で復活）`);
        break;
      case "026": {
        const g = gainMana(state, actor, 3 + oh, false, notes);
        actor.cosmicTurns = 3 + oh;
        actor.cosmicManaGained = 0;
        actor.cosmicManaSpent = false;
        actor.cosmicSlowStacks = 1;
        notes.push(`🌌 ［コズミックインカージョン］発動！マナ+${g}・${3 + oh}ロル間チャージ開始！`);
        break;
      }
      case "027":
        actor.gravityTurns += 3 + oh;
        if (canReceiveDebuff(opp)) opp.gravityTurns += 3 + oh + db;
        notes.push(`🪐 ［万有引力の法則］！${3 + oh}ロル間（相手${3 + oh + db}ロル）、両者の速度が最大体力÷5分低下！`);
        break;
      case "028": {
        const val = ceil(actor.maxHp * 0.75) + oh;
        if (randInt(1, 2) === 1) {
          notes.push(`🧪 回復の劇薬 1d2→[1] 成功！`);
          healPlayer(actor, val, notes);
        } else {
          notes.push(`🧪 回復の劇薬 1d2→[2] 失敗！自傷ダメージ！`);
          applyDamage(state, actor, val, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
        }
        break;
      }
      case "029": {
        const hits = actor.basicDamageDealtCount;
        if (hits <= 0) {
          notes.push(`⚔️ 滅多切り：これまでの通常/初期攻撃命中回数が0回のため不発！`);
        } else {
          notes.push(`⚔️ 滅多切り：${hits}連撃！`);
          dealSkillAttack(4, hits, { isMelee: true, noBonus: true });
        }
        break;
      }
      case "030":
        actor.nextManaBonus += 4 + oh;
        notes.push(`📝 次に得るマナ+${4 + oh}！`);
        break;
      case "031": {
        if (opp.jobId === "sage") {
          notes.push(`📖 ${opp.name}の［魔導書］が謀略の書を無効化！`);
        } else {
          const stolen = Math.min(4 + oh, opp.mana);
          opp.mana -= stolen;
          const gained = stolen > 0 ? gainMana(state, actor, stolen, false, notes) : 0;
          notes.push(`📜 マナを${stolen}奪い、${gained}獲得！`);
        }
        break;
      }
      case "032":
        if (canReceiveDebuff(opp)) {
          opp.cursedBookStacks += 1;
          notes.push(`📕 ${opp.name}に［呪われし書］を付与！(×${opp.cursedBookStacks})`);
        }
        break;
      case "033":
        actor.manaGainBonus += 1 + oh;
        notes.push(`💎 以降の獲得マナ毎回+${1 + oh}！`);
        break;
      case "034":
        actor.meditationTurns += 2 + oh;
        notes.push(`🧘 瞑想開始！${2 + oh}ロル間速度1、終了後にランダムな［除去］スキル2つ発動！`);
        break;
      case "035": {
        const g = gainMana(state, actor, 2 + oh, false, notes);
        for (const sl of opp.drawnSlots) sl.revealed = true;
        notes.push(`🔍 マナ+${g}＆${opp.name}の所持スキルを全て公開した！`);
        break;
      }
      case "036": {
        const res = dealSkillAttack(4, 1, { isMelee: true, overrideAcc: clamp(aStats.acc + 30, 0, 100) });
        if (res.totalAfter > 0 && canReceiveDebuff(opp)) {
          opp.nextSkillNegatedStacks += 1;
          notes.push(`🗡️ ${opp.name}の次に発動するスキルを無効化状態にした！(×${opp.nextSkillNegatedStacks})`);
        }
        break;
      }
      case "037": {
        const r = randInt(1, 100);
        const idStr = String(r).padStart(3, "0");
        const targetDef = DATA.getSkill(idStr);
        if (targetDef && !["037", "050", "059", "064"].includes(targetDef.id)) {
          notes.push(`🎲 1d100→[${r}]「${targetDef.no} ${targetDef.name}」が発動！`);
          executeSkillEffect(state, actorIdx, targetDef, null, null, notes, true);
        } else {
          notes.push(`🎲 1d100→[${r}] 該当スキルなし（不発）`);
        }
        break;
      }
      case "038":
        healPlayer(actor, 6 + oh, notes);
        if (canReceiveBuff(actor)) actor.blazingFlameBuffTurns = 2;
        if (canReceiveDebuff(opp)) {
          opp.blazingFlameDebuffTurns = 1 + db;
          gainMana(state, opp, -(3 + oh), true, notes);
        }
        notes.push(`🔥 煌天を穿つ烈火！自身強化＆相手弱体＋マナ消却！`);
        break;
      case "039": {
        const res = dealSkillAttack(3, 1, { isMelee: false, guaranteed100: true });
        if (res.totalAfter > 0 && canReceiveDebuff(opp)) {
          opp.def -= 1 + oh;
          notes.push(`✋ ${opp.name}の防御力が永続で-${1 + oh}！`);
        }
        break;
      }
      case "040":
        dealSkillAttack(1, 1, { isMelee: false });
        if (canReceiveDebuff(opp)) {
          opp.blindTurns += 2 + oh + db;
          notes.push(`🌑 ${opp.name}は${2 + oh + db}ロル間、通常攻撃不可＆確定率-40%！`);
        }
        break;
      case "041":
        dealSkillAttack(2, 2 + oh, { isMelee: false });
        break;
      case "042": {
        const lastId = opp.lastSkillUsedId;
        const lastDef = lastId ? DATA.getSkill(lastId) : null;
        if (lastDef && !["042", "050", "059", "064"].includes(lastDef.id)) {
          notes.push(`🔁 「${lastDef.name}」を2回発動！`);
          executeSkillEffect(state, actorIdx, lastDef, null, null, notes, true);
          if (actor.hp > 0 && opp.hp > 0) {
            executeSkillEffect(state, actorIdx, lastDef, null, null, notes, true);
          }
        } else {
          notes.push(`🔁 相手がまだスキルを発動していないため不発！`);
        }
        break;
      }
      case "043": {
        actor.shield += 1 + oh;
        const consumed = actor.shield;
        actor.shield = 0;
        actor.def += consumed;
        notes.push(`🛡️ シールド${consumed}を変換し、防御力+${consumed}！`);
        break;
      }
      case "044":
        healPlayer(actor, 10 + oh, notes);
        if (canReceiveBuff(actor)) {
          actor.atk += 2 + oh;
          actor.def += 2 + oh;
        }
        gainMana(state, actor, 2 + oh, false, notes);
        notes.push(`⚡ 覚醒！攻撃力+${2 + oh}・防御力+${2 + oh}・マナ+${2 + oh}！`);
        break;
      case "045": {
        const spent = isCopied ? actor.turn : getRawSkillCost(actor, skillDef);
        healPlayer(actor, spent + oh, notes);
        for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
          if (sl.skillId !== "045") sl.cdRemaining = 0;
        }
        notes.push(`⏳ このスキル以外の全CTをリセット！`);
        break;
      }
      case "046":
        actor.accelStacks += 1;
        notes.push(`💨 以降、［即効］スキル発動ごとに速度+${3 * actor.accelStacks}！(×${actor.accelStacks})`);
        break;
      case "047":
        for (let k = 0; k < 4 && actor.hp > 0; k++) {
          applyDamage(state, actor, 1, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
        }
        actor.overheatBonus += 1;
        notes.push(`🔥 オーバーヒート！以降、自分が持っているスキルの数字がすべて+1！`);
        break;
      case "048":
        actor.muramasaStacks += 1;
        notes.push(`⚔️ ムラマサ起動！(×${actor.muramasaStacks}) 以降［除去］発動ごとに自傷${3 * actor.muramasaStacks}＆攻撃力+${actor.muramasaStacks}！`);
        break;
      case "049":
        dealSkillAttack(7 + aStats.atk, 1, { isMelee: true, overrideAcc: clamp(aStats.acc + 40, 0, 100) });
        break;
      case "051": {
        const dmgVal = actor.skillDamageTaken + 3;
        const res = dealSkillAttack(dmgVal, 1, { isMelee: true, noBonus: true, overrideAcc: aStats.acc + 30 });
        if (res.totalAfter > 0 && opp.hp > 0) {
          const recoil = ceil(res.totalAfter * 0.5);
          notes.push(`💢 反動ダメージ！`);
          applyDamage(state, actor, recoil, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
        }
        break;
      }
      case "052": {
        gainMana(state, actor, 1 + oh, false, notes);
        dealSkillAttack(actor.mana, 1, { isMelee: false, noBonus: true });
        break;
      }
      case "053": {
        const dmgVal = actor.totalManaSpent * 2;
        dealSkillAttack(dmgVal, 1, { isMelee: false, noBonus: true });
        break;
      }
      case "054": {
        if (opp.drawnSlots.length > 0 && canReceiveDebuff(opp)) {
          opp.drawnSlots[randInt(0, opp.drawnSlots.length - 1)].sticky = true;
          notes.push(`🍯 ${opp.name}の所持スキル1つに［粘り気］を付与！`);
        }
        break;
      }
      case "055": {
        const dmgVal = ceil(aStats.atk * 3);
        const accVal = clamp(actor.goldenTrainAcc, 0, 100);
        dealSkillAttack(dmgVal, 1, {
          isMelee: false,
          overrideAcc: accVal,
          ignoreSpeed: true,
          guaranteed100: accVal >= 100
        });
        break;
      }
      case "056": {
        if (actor.heavenHellState === "heaven") {
          const g = gainMana(state, actor, 2 + oh, false, notes);
          healPlayer(actor, 3 + oh, notes);
          actor.heavenHellState = "hellion";
          notes.push(`☀️ ［ヘイヴンの貪食］マナ+${g} → 次は［ヘリオンの拒食］に変化！`);
        } else {
          actor.hellionDefActive = true;
          actor.heavenHellState = "heaven";
          actor.heavenHellCycles += 1;
          notes.push(`🌑 ［ヘリオンの拒食］このターン防御+2＆被ダメ-30% → 次は［ヘイヴンの貪食］に変化！`);
        }
        break;
      }
      case "057": {
        const already11 = actor.mana >= 11;
        gainMana(state, actor, 20 + oh, false, notes);
        notes.push(`✨ 魔法少女降臨！マナ+${20 + oh}！`);
        if (already11) {
          if (opp.jobId !== "sage") {
            opp.mana = 0;
          } else {
            notes.push(`📖 ${opp.name}の［魔導書］がマナ消却を無効化！`);
          }
          const cleared = clearSpecialStates(opp, Infinity, true);
          for (const sl of [...opp.initialSlots, ...opp.drawnSlots]) {
            sl.cdRemaining = Math.max(sl.cdRemaining, 2 + oh);
          }
          notes.push(`🌟 追加効果発動！相手マナ全消却＆バフ・特殊状態(${cleared}個)全解除＆相手全スキルCT${2 + oh}付与！`);
        }
        break;
      }
      case "058": {
        gainMana(state, actor, 1 + oh, false, notes);
        actor.warriorDefDebuffTurns = 0;
        actor.parrotDebuffs = [];
        actor.healNegateStacks = 0;
        actor.healBlockTurns = 0;
        actor.manaBlockTurns = 0;
        actor.propagandaTurns = 0;
        actor.gravityTurns = 0;
        actor.cursedBookStacks = 0;
        actor.nextSkillNegatedStacks = 0;
        actor.blazingFlameDebuffTurns = 0;
        actor.blindTurns = 0;
        actor.windToFlowerTurns = 0;
        actor.cloudsToMoonTurns = 0;
        actor.marionetteSlowTurns = 0;
        actor.bleedGauge = 0;
        actor.purityImmuneTurns += 1;
        actor.purityTakenPenalty += 1;
        notes.push(`🕊️ 聖潔！デバフ全解除＆次ターン開始時までマイナス効果無効（被ダメ+${actor.purityTakenPenalty}）`);
        break;
      }
      case "060":
        actor.hellGateStacks += 1;
        notes.push(`🔥 地獄門・ゴートゥヘル開門！(×${actor.hellGateStacks})`);
        break;
      case "061":
        actor.freeWillTurns += 3 + oh;
        notes.push(`🛡️ ${3 + oh}ロル間、確定率デバフ無効！`);
        break;
      case "062": {
        if (actor._castLordOfSilence) {
          actor._castLordOfSilence = false;
          const dur = 3 + oh;
          actor.lordOfSilenceTurns += dur;
          notes.push(`👑 ［ロードオブサイレンス］発動！${dur}ターンの間［静寂の諸王］（毎ターン全員スキル禁止＆確定率+15%・速度+10・攻撃力+1）！`);
        } else {
          for (const pl of state.players) {
            if (pl.hp <= 0) continue;
            if (pl.index === actor.index) {
              pl.silenceTurns += 1 + oh;
            } else if (canReceiveDebuff(pl)) {
              pl.silenceTurns += 2 + oh + db;
            }
          }
          notes.push(`🔇 コールオブサイレンス！次ターン開始時まで全員スキル発動不可！`);
        }
        break;
      }
      case "063":
        actor.nonEuclideanTurns += 2 + oh;
        notes.push(`📐 ${2 + oh}ロル間、攻撃スキル外れ時に確定率×1.2で再判定！`);
        break;
      case "065": {
        const cands = opp.drawnSlots.filter((s) => !s.exiled);
        if (cands.length > 0 && canReceiveDebuff(opp)) {
          const pick = cands[randInt(0, cands.length - 1)];
          pick.arsonTurns = 3 + oh;
          notes.push(`🔥 ${opp.name}の所持スキル1つに［放火］を付与！（${3 + oh}ターン以内に発動で最大体力-5、未発動なら除外）`);
        }
        break;
      }
      case "066": {
        const myNum = clamp(Math.floor(Number(extraTarget)) || randInt(1, 9), 1, 9);
        const oppNum = randInt(1, 9);
        if (myNum === oppNum) {
          notes.push(`🔢 暗号一致！（自分:[${myNum}] ＝ 相手:[${oppNum}]）`);
          applyDamage(state, actor, 25 + oh, { isSkillDamage: true, isSelfSkill: true, attacker: opp }, notes);
        } else {
          notes.push(`🔢 暗号不一致！（自分:[${myNum}] ≠ 相手:[${oppNum}]）`);
          applyDamage(state, opp, 8 + oh, { isSkillDamage: true, attacker: actor }, notes);
        }
        break;
      }
      case "067": {
        const res = dealSkillAttack(4, 1, { isMelee: false });
        if (res.totalAfter > 0 && canReceiveDebuff(opp)) {
          const lost = 4 + oh;
          opp.maxHp = Math.max(1, opp.maxHp - lost);
          if (opp.hp > opp.maxHp) opp.hp = opp.maxHp;
          const oppSlots = [...opp.initialSlots, ...opp.drawnSlots].filter((s) => !s.exiled);
          if (oppSlots.length > 0) {
            const pick = oppSlots[randInt(0, oppSlots.length - 1)];
            pick.cdRemaining = Math.max(pick.cdRemaining, 1 + oh);
          }
          notes.push(`❄️🔥 ${opp.name}の最大体力-${lost}＆ランダムなスキル1つにCT${1 + oh}付与！`);
        }
        break;
      }
      case "068": {
        const halfAtk = ceil(aStats.atk * 0.5);
        const res = dealSkillAttack(halfAtk, 1, { isMelee: false });
        if (res.totalHp > 0 && canReceiveDebuff(opp)) {
          const stolen = Math.min(opp.maxHp - 1, res.totalHp);
          if (stolen > 0) {
            opp.maxHp -= stolen;
            if (opp.hp > opp.maxHp) opp.hp = opp.maxHp;
            actor.maxHp += stolen;
            notes.push(`🕯️ ${opp.name}の最大体力を${stolen}奪い、${actor.name}の最大体力+${stolen}！`);
          }
        }
        break;
      }
      case "069": {
        const gain = ceil(actor.initialMaxHp * 0.5) + oh;
        actor.maxHp += gain;
        notes.push(`🐉 最大体力+${gain}（現在最大体力:${actor.maxHp}）`);
        healPlayer(actor, gain, notes);
        break;
      }
      case "070": {
        const r = randInt(1, 10);
        const lost = Math.min(actor.maxHp - 1, r);
        actor.maxHp -= lost;
        if (actor.hp > actor.maxHp) actor.hp = actor.maxHp;
        const accGain = lost * 2;
        actor.acc += accGain;
        notes.push(`🔥 炎の祭壇 1d10→[${r}]！最大体力-${lost}、確定率+${accGain}%！`);
        break;
      }
      case "071":
        actor.rebirthStacks += 1;
        notes.push(`🕊️ ［再誕］付与！（次の死亡時に最大体力の半分で復活）`);
        break;
      case "072": {
        const oldMyAtk = actor.atk;
        const oldOppAtk = opp.atk;
        actor.atk = oldOppAtk;
        opp.atk = oldMyAtk;
        const tmpJob = actor.normalAttackJobId || actor.jobId;
        actor.normalAttackJobId = opp.normalAttackJobId || opp.jobId;
        opp.normalAttackJobId = tmpJob;
        // Swap equipped special weapons too so weapon-changing skills overwrite cleanly
        const tmpScythe = actor.scytheActive;
        const tmpTwin = actor.phantomTwinActive;
        const tmpGods = actor.godsWarriorActive;
        const tmpDs = actor.dragonSlayerActive;
        actor.scytheActive = opp.scytheActive;
        actor.phantomTwinActive = opp.phantomTwinActive;
        actor.godsWarriorActive = opp.godsWarriorActive;
        actor.dragonSlayerActive = opp.dragonSlayerActive;
        opp.scytheActive = tmpScythe;
        opp.phantomTwinActive = tmpTwin;
        opp.godsWarriorActive = tmpGods;
        opp.dragonSlayerActive = tmpDs;
        actor.dragonSlayerNormalCd = 0;
        actor.dragonSlayerStrikeReady = false;
        opp.dragonSlayerNormalCd = 0;
        opp.dragonSlayerStrikeReady = false;
        notes.push(`🔄 攻撃力と通常攻撃・装備武器を入れ替えた！（${actor.name}:${oldMyAtk}→${actor.atk} / ${opp.name}:${oldOppAtk}→${opp.atk}）`);
        if (actor.atk > oldMyAtk) {
          actor.spd += 10 + oh;
          actor.flatDmgBonus += 1 + oh;
          notes.push(`⚡ 攻撃力増加ボーナス！速度+${10 + oh}＆与ダメージ+${1 + oh}！`);
        }
        break;
      }
      case "073": {
        dealSkillAttack(aStats.atk, 1, { isMelee: false });
        actor.crimsonUsesThisRoll += 1;
        break;
      }
      case "074": {
        const lowHp = opp.hp <= ceil(opp.maxHp * 0.2);
        dealSkillAttack(10, 1, { isMelee: false, guaranteed100: lowHp, pierceAll: false });
        break;
      }
      case "075": {
        const uses = slot ? slot.uses : 1;
        if (uses >= 3) {
          const cleared = clearSpecialStates(opp, Infinity, true);
          notes.push(`💥 ［ワールドブレイク］発動！相手の全バフ・特殊状態(${cleared}個)を解除！`);
          if (cleared > 0) {
            dealSkillAttack(cleared * aStats.atk, 1, { isMelee: false });
          } else {
            notes.push(`💨 解除できる状態がなかったためダメージなし！`);
          }
        } else {
          const cleared = clearSpecialStates(opp, 1, false);
          notes.push(cleared > 0 ? `🔨 ［ブレイク］相手の特殊状態を1つ解除！(${uses}/3回目)` : `🔨 解除できる特殊状態がなかった。(${uses}/3回目)`);
        }
        break;
      }
      case "076":
        actor.extraTurnQueued += 1;
        notes.push(`⏳ ［崩壊-Ω］このターン終了後、即座に追加ターンを1回獲得！`);
        break;
      case "077": {
        if (!actor.phantomTwinActive) {
          clearEquippedWeapons(actor, notes, "phantom_twin");
          actor.phantomTwinActive = true;
          actor.atk = 6;
          notes.push(`⚔️ ［双剣］を装備！（基礎攻撃力6・通常攻撃2回攻撃・毎ターンマナ-1）`);
        } else {
          notes.push(`⚔️ ［ファントム・ツイン］連撃発動！`);
          dealSkillAttack(ceil(aStats.atk * 1.5), 1, { isMelee: true });
          if (opp.hp > 0) {
            dealSkillAttack(aStats.atk, 2, { isMelee: true });
          }
        }
        break;
      }
      case "078":
        if (canReceiveBuff(actor)) {
          const boost = Math.max(0, actor.thousandWingsBaseSpd);
          actor.thousandWingsTurns = 2 + oh;
          actor.thousandWingsSpd = boost;
          actor.thousandWingsAtkReady = true;
          notes.push(`🪶 ［千星を漕ぐ翼］速度+${boost}！次自ターンの通常攻撃に速度5%加算！`);
        }
        break;
      case "079":
        clearEquippedWeapons(actor, notes, "gods_warrior");
        actor.godsWarriorActive = true;
        actor.godsWarriorPenalty += 1;
        notes.push(`⚔️ ［大剣］を装備！（攻撃力10・防御+1・毎ターン体力+3 / 毎ターン最大体力-1）`);
        break;
      case "080": {
        let cnt = 0;
        for (const sl of actor.drawnSlots) {
          if (sl.skillId !== "080" && !sl.exiled) {
            sl.cdRemaining = Math.max(sl.cdRemaining, 3 + oh);
            sl.frozenByIce = true;
            sl.externalCt = true;
            cnt++;
          }
        }
        notes.push(`❄️ ［氷結］所持スキル${cnt}個をCT${3 + oh}にした！（終了後、次回CT半減）`);
        break;
      }
      case "081": {
        const dmgVal = actor.icicleAtkBonus;
        const accVal = clamp(actor.icicleAcc, 0, 80);
        actor.icicleAtkBonus = 0;
        actor.icicleAcc = 0;
        notes.push(`🧊 ［つらら落とし］（威力:${dmgVal} / 固有確定率:${accVal}%）`);
        dealSkillAttack(dmgVal, 1, { isMelee: false, overrideAcc: accVal, ignoreSpeed: true, noBonus: true });
        break;
      }
      case "082": {
        healPlayer(actor, 10 + oh, notes);
        for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
          if (sl.skillId !== "082" && !sl.exiled) {
            sl.cdRemaining = Math.max(sl.cdRemaining, 3 + oh);
            sl.externalCt = true;
          }
        }
        actor.coldSleepTurns = 3 + oh;
        notes.push(`🧊 ［コールドスリープ］全スキルCT${3 + oh}・速度1・通常攻撃不可！（終了時に全デバフ解除＆最大体力+10＆回復＆除外全解除）`);
        break;
      }
      case "083":
        actor.def -= 2;
        actor.iceMeltingStacks += 1;
        notes.push(`🔥❄️ ［アイスメルティング］防御力-2！以降、外部要因CTの消費速度+${actor.iceMeltingStacks}！`);
        break;
      case "085": {
        const avgHp = ceil((actor.hp + opp.hp) / 2);
        const avgAtk = ceil((actor.atk + opp.atk) / 2);
        const avgDef = ceil((actor.def + opp.def) / 2);
        const avgSpd = ceil((actor.spd + opp.spd) / 2);
        const avgAcc = ceil((actor.acc + opp.acc) / 2);
        for (const pl of [actor, opp]) {
          pl.hp = avgHp;
          if (pl.hp > pl.maxHp) pl.maxHp = pl.hp;
          pl.atk = avgAtk;
          pl.def = avgDef;
          pl.spd = avgSpd;
          pl.acc = avgAcc;
        }
        notes.push(`☭ ［共産主義］ステータス再分配！（体力:${avgHp} 攻撃:${avgAtk} 防御:${avgDef} 速度:${avgSpd} 確定:${avgAcc}%）`);
        break;
      }
      case "086":
        if (!opp.attackedLastRoll) {
          if (canReceiveDebuff(opp)) {
            opp.spd -= 20 + oh;
            notes.push(`🕵️ ［密告］相手が前ターン攻撃していなかった！${opp.name}の速度が永続で-${20 + oh}！`);
          }
        } else {
          notes.push(`🕵️ ［密告］相手は前ターン攻撃していたため効果なし！`);
        }
        break;
      case "087": {
        const dmg = ceil(aStats.atk * 0.6);
        const res = dealSkillAttack(dmg, 1, {
          isMelee: false,
          overrideAcc: aStats.acc + 30
        });
        if (res.hitAny && opp.hp > 0 && canReceiveDebuff(opp)) {
          opp.chargedTurns = Math.max(opp.chargedTurns, 3 + oh);
          notes.push(`⚡ ${opp.name}に［帯電］(${3 + oh}ターン・1回被ダメ+5)を付与！`);
        }
        break;
      }
      case "088": {
        actor.chargedTurns = Math.max(actor.chargedTurns, 2 + oh);
        actor.koraTransferPending = true;
        notes.push(`⚡ 自身を［帯電］(${2 + oh}ターン)状態にした！（次ターン開始時に残っていれば相手に必ず移し確定率+30%）`);
        break;
      }
      case "089": {
        actor.lightningTurns += 3 + oh;
        notes.push(`⚡ ［稲妻］${3 + oh}ターンの間、ターン終了時に1固定ダメージ＆［帯電］(2ターン)付与！`);
        break;
      }
      case "090": {
        actor.chargedTurns = Math.max(actor.chargedTurns, 3);
        if (canReceiveBuff(actor)) {
          actor.thisRollSpdBuff += 30 + oh;
          actor.thisRollAtkBuff += 2 + oh;
          actor.thisRollAccBuff += 20 + oh;
          notes.push(`⚡ ［刹那迅雷］自身に［帯電］(3ターン)！このターン速度+${30 + oh}・攻撃力+${2 + oh}・確定率+${20 + oh}%！`);
        } else {
          notes.push(`⚡ ［刹那迅雷］自身に［帯電］(3ターン)！`);
        }
        break;
      }
      case "091": {
        if (!canReceiveDebuff(opp)) {
          notes.push(`✨ ${opp.name}はデバフを無効化した！`);
        } else {
          opp.interstellarSpdTurns += 1 + oh + db;
          opp.interstellarTurns += 2 + oh + db;
          notes.push(`🌌 ［インターステラー］${opp.name}を${1 + oh + db}ターン速度0＆${2 + oh + db}ターンスキルCT経過停止にした！`);
        }
        break;
      }
      case "093": {
        actor.flying = true;
        if (!actor.meteorWingsUsed) {
          actor.meteorWingsUsed = true;
          actor.meteorWingsDropPending = true;
          notes.push(`☄️ ［隕星の飛翼］次ターン開始まで［飛翔］（通常攻撃回避）＆次ターン開始時に落下6ダメージ！`);
        } else {
          notes.push(`☄️ ［隕星の飛翼］次ターン開始まで［飛翔］（通常攻撃回避）！`);
        }
        break;
      }
      case "094": {
        const baseJob = DATA.getJob(opp.jobId);
        const eff = getEffectiveStats(opp);
        const boosted = [];
        if (eff.atk > baseJob.atk || opp.atk > baseJob.atk || opp.thisRollAtkBuff > 0) boosted.push("atk");
        if (eff.def > baseJob.def || opp.def > baseJob.def || opp.hellionDefActive) boosted.push("def");
        if (eff.spd > baseJob.spd || opp.spd > baseJob.spd || opp.thisRollSpdBuff > 0 || opp.thousandWingsTurns > 0) boosted.push("spd");
        if (eff.acc > baseJob.acc || opp.acc > baseJob.acc || opp.thisRollAccBuff > 0 || opp.activeLockonStacks > 0 || opp.pendingLockonStacks > 0) boosted.push("acc");
        if (boosted.length === 0) {
          notes.push(`🌑 ［エクリプス］${opp.name}に上昇しているステータスはなかった！`);
        } else {
          const pick = boosted[randInt(0, boosted.length - 1)];
          const labelMap = { atk: "攻撃力", def: "防御力", spd: "速度", acc: "確定率" };
          if (pick === "atk") {
            if (opp.atk > baseJob.atk) opp.atk = baseJob.atk;
            opp.thisRollAtkBuff = 0;
            opp.inciteTurns = 0;
            opp.goldRushTurns = 0;
          } else if (pick === "def") {
            if (opp.def > baseJob.def) opp.def = baseJob.def;
            opp.hellionDefActive = false;
            opp.goldRushTurns = 0;
          } else if (pick === "spd") {
            if (opp.spd > baseJob.spd) opp.spd = baseJob.spd;
            opp.thisRollSpdBuff = 0;
            opp.thousandWingsTurns = 0;
            opp.thousandWingsSpd = 0;
            opp.blazingFlameBuffTurns = 0;
            opp.inciteTurns = 0;
          } else if (pick === "acc") {
            if (opp.acc > baseJob.acc) opp.acc = baseJob.acc;
            opp.thisRollAccBuff = 0;
            opp.activeLockonStacks = 0;
            opp.pendingLockonStacks = 0;
          }
          notes.push(`🌑 ［エクリプス］${opp.name}の上昇した【${labelMap[pick]}】を解除し元に戻した！`);
        }
        break;
      }
      case "095": {
        healPlayer(actor, 4 + oh, notes);
        const g = gainMana(state, actor, 2 + oh, false, notes);
        notes.push(`⚖️ マナ+${g}`);
        const baseJob = DATA.getJob(actor.jobId);
        const eff = getEffectiveStats(actor);
        const lowered = [];
        if (eff.atk < baseJob.atk || actor.atk < baseJob.atk || actor.parrotDebuffs.some((d) => d.stat === "atk") || actor.courtPenaltyMult < 1) lowered.push("atk");
        if (eff.def < baseJob.def || actor.def < baseJob.def || actor.warriorDefDebuffTurns > 0 || actor.parrotDebuffs.some((d) => d.stat === "def") || actor.courtPenaltyMult < 1) lowered.push("def");
        if (eff.spd < baseJob.spd || actor.spd < baseJob.spd || actor.gravityTurns > 0 || actor.interstellarSpdTurns > 0 || actor.interstellarTurns > 0 || actor.solarEclipseTurns > 0 || actor.propagandaTurns > 0 || actor.blazingFlameDebuffTurns > 0 || actor.cosmicSlowStacks > 0 || actor.parrotDebuffs.some((d) => d.stat === "spd") || actor.courtPenaltyMult < 1) lowered.push("spd");
        if (eff.acc < baseJob.acc || actor.acc < baseJob.acc || actor.blindTurns > 0 || actor.kickAccDebuffTurns > 0 || actor.parrotDebuffs.some((d) => d.stat === "acc") || actor.courtPenaltyMult < 1) lowered.push("acc");

        const restoreStat = (st) => {
          if (st === "atk") {
            if (actor.atk < baseJob.atk) actor.atk = baseJob.atk;
            actor.parrotDebuffs = actor.parrotDebuffs.filter((d) => d.stat !== "atk");
          } else if (st === "def") {
            if (actor.def < baseJob.def) actor.def = baseJob.def;
            actor.warriorDefDebuffTurns = 0;
            actor.parrotDebuffs = actor.parrotDebuffs.filter((d) => d.stat !== "def");
          } else if (st === "spd") {
            if (actor.spd < baseJob.spd) actor.spd = baseJob.spd;
            actor.gravityTurns = 0;
            actor.interstellarSpdTurns = 0;
            actor.interstellarTurns = 0;
            actor.solarEclipseSpdPenalty = 0;
            actor.propagandaTurns = 0;
            actor.blazingFlameDebuffTurns = 0;
            actor.cosmicSlowStacks = 0;
            actor.parrotDebuffs = actor.parrotDebuffs.filter((d) => d.stat !== "spd");
          } else if (st === "acc") {
            if (actor.acc < baseJob.acc) actor.acc = baseJob.acc;
            actor.blindTurns = 0;
            actor.kickAccDebuffTurns = 0;
            actor.parrotDebuffs = actor.parrotDebuffs.filter((d) => d.stat !== "acc");
          }
        };

        if (lowered.length === 0) {
          notes.push(`⚖️ ［秩序］低下しているステータスはなかった。`);
        } else if (actor.turn < 5) {
          for (const st of lowered) restoreStat(st);
          if (actor.courtPenaltyMult < 1) actor.courtPenaltyMult = 1;
          notes.push(`⚖️ ［秩序］低下していた全ステータスを元に戻した！`);
        } else {
          const pick = lowered[randInt(0, lowered.length - 1)];
          const labelMap = { atk: "攻撃力", def: "防御力", spd: "速度", acc: "確定率" };
          restoreStat(pick);
          notes.push(`⚖️ ［秩序］（5ターン経過後）低下していた【${labelMap[pick]}】を元に戻した！`);
        }
        break;
      }
      case "096": {
        clearEquippedWeapons(actor, notes, "dragon_slayer");
        actor.dragonSlayerActive = true;
        actor.dragonSlayerNormalCd = 0;
        actor.dragonSlayerNormalJustUsed = false;
        actor.dragonSlayerStrikePending = false;
        actor.dragonSlayerStrikeReady = false;
        notes.push(`🐉 ［大斧槍］を装備！（攻撃力8・1回攻撃・通常攻撃CT1 / 何もせず終了した次ターンに［龍殺し］発動可）`);
        break;
      }
      case "097": {
        const myPen = ceil(calcFinalAccuracy(actor, opp) / 3);
        const oppPen = ceil(calcFinalAccuracy(opp, actor) / 3);
        const dur = 4 + oh;
        actor.solarEclipseTurns += dur;
        actor.solarEclipseSpdPenalty = Math.max(actor.solarEclipseSpdPenalty, myPen);
        if (canReceiveDebuff(opp)) {
          opp.solarEclipseTurns += dur + db;
          opp.solarEclipseSpdPenalty = Math.max(opp.solarEclipseSpdPenalty, oppPen);
          notes.push(`🌑 ［日蝕］${dur}ターン（相手${dur + db}ターン）の間、双方に現在体力5%継続ダメージ＆速度低下（${actor.name}:-${myPen} / ${opp.name}:-${oppPen}）！`);
        } else {
          notes.push(`🌑 ［日蝕］${dur}ターンの間、${actor.name}に現在体力5%継続ダメージ＆速度-${myPen}（${opp.name}はデバフ無効）！`);
        }
        break;
      }
      case "098": {
        if (!opp.attackedLastRoll) {
          notes.push(`🩸 ［大いなる過ち］相手は前ロールに攻撃していなかったため不発！`);
        } else if (!canReceiveDebuff(opp)) {
          notes.push(`✨ ${opp.name}はデバフを無効化した！`);
        } else {
          const dur = 4 + oh + db;
          opp.greatMistakeTurns += dur;
          notes.push(`🩸 ［大いなる過ち］${opp.name}に${dur}ターンの間、毎ターン2固定ダメージ（終了時1d2で2なら1ターン回復無効）！`);
        }
        break;
      }
      case "099": {
        const dur = 2 + oh;
        healPlayer(actor, 6 + oh, notes);
        actor.abyssalLightRegenTurns += dur;
        notes.push(`🌟 ［神淵へ至る灼光］${dur}ターン毎ターン体力+3＆マナ+2を獲得！`);
        const removed = clearRandomBuffOrSpecial(opp);
        if (removed) {
          notes.push(`💥 ${opp.name}の［${removed}］を解除！`);
        } else {
          notes.push(`💨 ${opp.name}に解除できるバフ・特殊状態はなかった。`);
        }
        if (canReceiveDebuff(opp)) {
          opp.healBlockTurns += dur + db;
          opp.manaBlockTurns += dur + db;
          notes.push(`🚫 ${opp.name}に${dur + db}ターン回復不能＆マナ獲得不能を付与！`);
        } else {
          notes.push(`✨ ${opp.name}はデバフを無効化した！`);
        }
        break;
      }
      case "100": {
        const dur = 2 + oh;
        actor.shineWaveTurns += dur;
        notes.push(`🌊 ［シャインウェーブ］${dur}ターンの間、スキル発動ごとに体力3回復＆回復分ダメージ！`);
        break;
      }
      case "101": {
        if (canReceiveBuff(actor)) {
          const curDef = Math.max(0, aStats.def);
          const spdGain = curDef * (5 + oh);
          actor.spd += spdGain;
          notes.push(`🛡️💨 ［シールドブースト］現在防御力(${curDef})×${5 + oh} → 速度+${spdGain}！`);
        } else {
          notes.push(`🚫 強化不可状態のため速度上昇しなかった！`);
        }
        break;
      }
      case "102": {
        if (canReceiveBuff(actor)) {
          actor.maxHp = Math.max(1, actor.maxHp * 2);
          actor.hp = Math.max(1, actor.hp * 2);
          actor.atk *= 2;
          if (actor.def > 0) actor.def *= 2;
          actor.spd *= 2;
          actor.acc *= 2;
          notes.push(`🧪 ［奇妙な飲料］全ステータス2倍！（HP:${actor.hp}/${actor.maxHp} ATK:${actor.atk} DEF:${actor.def} SPD:${actor.spd} ACC:${actor.acc}%）`);
        } else {
          notes.push(`🚫 強化不可状態のためステータスは変化しなかった！`);
        }
        actor.strangeDrinkDeathTurns = 2 + oh;
        notes.push(`☠️ ペナルティ：${actor.strangeDrinkDeathTurns}ロール後に死亡する…！`);
        break;
      }
      case "103": {
        const dur = 2 + oh;
        actor.backfireFieldTurns += dur;
        if (canReceiveDebuff(opp)) {
          opp.backfireFieldTurns += dur + db;
          notes.push(`🔥 ［背炎の陣］${dur}ターン（相手${dur + db}ターン）の間、お互いの確定率+20%＆スキル使用時に自身の攻撃力分ダメージ＆最大体力減少！`);
        } else {
          notes.push(`🔥 ［背炎の陣］${dur}ターンの間、${actor.name}に確定率+20%＆スキル使用ペナルティ（${opp.name}はデバフ無効）！`);
        }
        break;
      }
      case "104": {
        if (!actor.emperorGuardActive) {
          clearEquippedWeapons(actor, notes, "emperor_guard");
          actor.emperorGuardActive = true;
          notes.push(`🛡️⚔️ ［エンペラーズ・ガード］近衛装備を装着！（攻撃力6・速度+15 / 待機ターンに盾ガードで被ダメ-80%）`);
        } else {
          let reduced = 0;
          for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
            if (sl.skillId !== "104" && sl.cdRemaining > 0) {
              sl.cdRemaining = Math.max(0, sl.cdRemaining - 1);
              reduced++;
            }
          }
          if (slot) slot.exiled = true;
          notes.push(`🛡️⏳ ［エンペラーズ・ガード］再使用！全スキルのCTを1ターン短縮（対象${reduced}個）し、このスキルは［除外］された！`);
        }
        break;
      }
      default: {
        const ce = skillDef.customEffect;
        if (ce) {
          if (ce.damage) {
            dealSkillAttack(ce.damage + (ce.addAtk ? aStats.atk : 0), ce.hits || 1, {
              isMelee: !!skillDef.isMelee,
              fixedDamage: !!ce.fixedDamage,
              guaranteed100: !!ce.guaranteed100
            });
          }
          if (ce.heal) healPlayer(actor, ce.heal + oh, notes);
          if (ce.gainShield) { actor.shield += ce.gainShield + oh; notes.push(`🛡️ シールド+${ce.gainShield + oh}`); }
          if (ce.gainMana) { const g = gainMana(state, actor, ce.gainMana + oh, false, notes); notes.push(`💧 マナ+${g}`); }
          if (ce.atkBuff) { actor.atk += ce.atkBuff + oh; notes.push(`🔥 攻撃力+${ce.atkBuff + oh}`); }
          if (ce.defBuff) { actor.def += ce.defBuff + oh; notes.push(`🛡️ 防御力+${ce.defBuff + oh}`); }
          if (ce.spdBuff) { actor.spd += ce.spdBuff + oh; notes.push(`💨 速度+${ce.spdBuff + oh}`); }
          if (ce.accBuff) { actor.acc += ce.accBuff + oh; notes.push(`🎯 確定率+${ce.accBuff + oh}%`); }
        }
        break;
      }
    }
  }

  // --- Player Actions ---

  function performAction(state, playerIdx, action) {
    if (state.phase !== "battle") return { ok: false, error: "戦闘中ではありません。" };
    if (state.activePlayer !== playerIdx) return { ok: false, error: "あなたのターンではありません。" };

    const actor = state.players[playerIdx];
    const opp = getTargetOpponent(state, playerIdx, action.targetIdx);
    if (opp && opp.index !== playerIdx) actor.lastTargetIdx = opp.index;
    const targetTag = state.players.length === 3 && opp ? ` [→ ${opp.name}]` : "";
    const job = DATA.getJob(actor.normalAttackJobId || actor.jobId);
    const rpText = (action.rpText || "").trim();
    const notes = [];
    let endRollAfter = true;
    let actionTitle = "";

    if (action.type === "normal_attack") {
      if (actor.blindTurns > 0) return { ok: false, error: "［失明］中のため通常攻撃できません。" };
      if (actor.coldSleepTurns > 0) return { ok: false, error: "［コールドスリープ］中のため通常攻撃できません。" };
      if (actor.jesterSwitchedThisTurn) return { ok: false, error: "道化の心器を変化させたターンは通常攻撃できません。" };
      if (actor.dragonSlayerActive && actor.dragonSlayerNormalCd > 0) {
        return { ok: false, error: `［大斧槍］ペナルティ：通常攻撃CT残り${actor.dragonSlayerNormalCd}ターン` };
      }
      actor.attackedThisRoll = true;
      actor.attackCountSinceJudge += 1;
      if (actor.dragonSlayerActive) {
        actor.dragonSlayerNormalCd = 1;
        actor.dragonSlayerNormalJustUsed = true;
      }
      const aStats = getEffectiveStats(actor);
      const archerBonus = actor.activeArcherCharge ? 4 : 0;
      const ninjaBonus = getNinjaSpeedBonus(actor, opp);

      // 026 コズミックインカージョン強化通常攻撃
      if (opp.flying && opp.jobId !== "verify_dummy") {
        actionTitle = `通常攻撃（${actor.scytheActive ? "大鎌" : actor.godsWarriorActive ? "大剣" : actor.dragonSlayerActive ? "大斧槍" : actor.phantomTwinActive ? "双剣" : job.weapon}）${targetTag}`;
        notes.push(`🦅 ${opp.name}は［飛翔］中のため通常攻撃が当たらない！`);
      } else if (actor.cosmicReady) {
        actionTitle = "026 コズミックインカージョン（強化通常攻撃）";
        const manaUsed = actor.mana;
        actor.mana = 0;
        actor.totalManaSpent += manaUsed;
        actor.cosmicReady = false;
        if (!tryTriggerVoid(state, opp, notes, actionTitle)) {
          const dmgVal = aStats.atk + ceil(manaUsed * 1.3) + archerBonus + ninjaBonus;
          const acc = aStats.spd * manaUsed;
          const hitOk = resolveAttackHit(state, actor, opp, { isMelee: false, overrideAcc: acc, isAttackSkill: true }, notes);
          if (hitOk) {
            const res = applyDamage(state, opp, dmgVal, { isSkillDamage: true, attacker: actor }, notes);
            if (res.totalAfterDef > 0) applyOnHitJobPassives(actor, opp, res.hpDamage, res.totalAfterDef, true, false, notes);
          }
        }
      } else {
        const jForm = (!actor.scytheActive && !actor.godsWarriorActive && !actor.dragonSlayerActive && !actor.emperorGuardActive && !actor.phantomTwinActive && actor.jobId === "jester") ? (actor.jesterWeapon || "dagger") : null;
        const jWeaponLabel = jForm === "dagger" ? "道化の心器・短剣" : jForm === "ball" ? "道化の心器・大玉" : jForm === "scythe" ? "道化の心器・大鎌" : job.weapon;
        actionTitle = `通常攻撃（${actor.scytheActive ? "大鎌" : actor.godsWarriorActive ? "大剣" : actor.dragonSlayerActive ? "大斧槍" : actor.emperorGuardActive ? "近衛装備" : actor.phantomTwinActive ? "双剣" : jWeaponLabel}）${targetTag}`;
        if (!tryTriggerVoid(state, opp, notes, actionTitle)) {
          const hits = (actor.scytheActive || actor.godsWarriorActive || actor.dragonSlayerActive || actor.emperorGuardActive) ? 1 : actor.phantomTwinActive ? 2 : jForm ? (jForm === "dagger" ? 4 : 1) : (job.normalHits || 1);
          const isMelee = (actor.scytheActive || actor.godsWarriorActive || actor.dragonSlayerActive || actor.emperorGuardActive || actor.phantomTwinActive) ? true : !job.isRanged;
          const wingBonus = actor.thousandWingsAtkReady ? ceil(aStats.spd * 0.05) : 0;
          if (actor.thousandWingsAtkReady) actor.thousandWingsAtkReady = false;
          const spikeBonus = actor.shieldSpikeBonus > 0 ? actor.shieldSpikeBonus : 0;
          if (spikeBonus > 0) {
            actor.shieldSpikeBonus = 0;
            notes.push(`🛡️⚡ ［シールドスパイク］威力+${spikeBonus}！`);
          }
          let totalHp = 0;
          let totalAfter = 0;

          if (jForm === "ball") {
            actor.jesterBallPending.push({ targetIdx: opp.index, turns: 1 });
            notes.push(`🔴 ［道化の心器・大玉］バウンド発射！1ターン後に現在HP×0.3ダメージ！`);
          } else {
            for (let h = 0; h < hits; h++) {
              const hitOk = resolveAttackHit(state, actor, opp, { isMelee }, notes);
              if (hitOk) {
                const extra = archerBonus + ninjaBonus + wingBonus + (h === 0 ? spikeBonus : 0);
                const hasWepOverride = actor.scytheActive || actor.godsWarriorActive || actor.dragonSlayerActive || actor.emperorGuardActive || actor.phantomTwinActive;
                const baseHitAtk = (!hasWepOverride && actor.jobId === "manhunter" && h === 1) ? Math.max(1, aStats.atk - 2) : aStats.atk;
                const res = applyDamage(state, opp, baseHitAtk + extra, {
                  ignoreDef: job.ignoreDef || 0,
                  isSkillDamage: false,
                  attacker: actor
                }, notes);
                totalHp += res.hpDamage;
                totalAfter += res.totalAfterDef;
              }
            }
            if (totalAfter > 0) {
              applyOnHitJobPassives(actor, opp, totalHp, totalAfter, true, false, notes);
            }
          }
        }
      }

      // 010 龍臨 follow-up
      triggerDragonFollowup(state, actor, opp, notes);
    } else if (action.type === "archer_draw") {
      if (actor.jobId !== "archer") return { ok: false, error: "アーチャー専用行動です。" };
      actor.pendingArcherCharge = true;
      actionTitle = "弦を引く（アーチャー特性）";
      notes.push(`🏹 次ロルの攻撃ダメージ +4`);
    } else if (action.type === "discard_scythe") {
      if (!actor.scytheActive) return { ok: false, error: "大鎌を装備していません。" };
      actor.scytheActive = false;
      actor.scytheDiscardPenalty = true;
      actionTitle = "大鎌を破棄";
      notes.push(`🩸 大鎌を破棄し元の武器へ戻った（このロル攻撃力0）`);
      endRollAfter = false;
    } else if (action.type === "discard_greatsword") {
      if (!actor.godsWarriorActive) return { ok: false, error: "大剣を装備していません。" };
      actor.godsWarriorActive = false;
      actionTitle = "大剣を破棄";
      notes.push(`⚔️ 大剣を破棄し元の武器へ戻った（最大体力-1ペナルティは継続）`);
      endRollAfter = false;
    } else if (action.type === "dragon_slayer_strike") {
      if (!actor.dragonSlayerActive || !actor.dragonSlayerStrikeReady) {
        return { ok: false, error: "［龍殺し］は現在使用できません。" };
      }
      actor.dragonSlayerStrikeReady = false;
      actor.attackedThisRoll = true;
      actor.attackCountSinceJudge += 1;
      actionTitle = `龍殺し（096 ドラゴンスレイヤー）${targetTag}`;
      if (!tryTriggerVoid(state, opp, notes, "龍殺し")) {
        const guaranteed = actor.shield >= 2;
        if (guaranteed) notes.push(`🐉 シールド2以上のため［龍殺し］は必ず命中！`);
        const hitOk = resolveAttackHit(state, actor, opp, { isMelee: true, guaranteed100: guaranteed, isAttackSkill: true }, notes);
        if (hitOk) {
          const archerBonus = actor.activeArcherCharge ? 4 : 0;
          const ninjaBonus = getNinjaSpeedBonus(actor, opp);
          const res = applyDamage(state, opp, 10 + archerBonus + ninjaBonus, {
            ignoreAllDef: true,
            isSkillDamage: true,
            attacker: actor
          }, notes);
          if (res.totalAfterDef > 0) {
            actor.shield += res.totalAfterDef;
            notes.push(`🛡️ ［龍殺し］与ダメージ分シールド+${res.totalAfterDef}（現在:${actor.shield}）！`);
            applyOnHitJobPassives(actor, opp, res.hpDamage, res.totalAfterDef, false, false, notes);
          }
        }
      }
      triggerDragonFollowup(state, actor, opp, notes);
    } else if (action.type === "jester_switch") {
      if (actor.jobId !== "jester") return { ok: false, error: "道化師専用行動です。" };
      const validForms = ["dagger", "ball", "scythe"];
      const form = action.form;
      if (!validForms.includes(form)) return { ok: false, error: "無効な武器形態です。" };
      if (actor.jesterWeapon === form) return { ok: false, error: "すでにその形態です。" };
      const formLabels = { dagger: "短剣", ball: "大玉", scythe: "大鎌" };
      actor.jesterWeapon = form;
      actor.jesterSwitchedThisTurn = true;
      actionTitle = `道化の心器変化（→${formLabels[form]}）`;
      notes.push(`🤡 道化の心器を［${formLabels[form]}］へ変化！（このターン通常攻撃不可・自身に固定3ダメージ）`);
      applyDamage(state, actor, 3, { fixedDamage: true, isSkillDamage: false, isSelfSkill: true }, notes);
      endRollAfter = false;
    } else if (action.type === "juggle_spin") {
      if (!actor.juggleActive) return { ok: false, error: "お手玉継続中ではありません。" };
      const nextCnt = actor.juggleCount + 1;
      if (!state.settings.verifyMode && actor.mana < nextCnt) {
        return { ok: false, error: `マナ不足（${nextCnt}回解放にはマナ${nextCnt}必要）` };
      }
      actor.juggleCount = nextCnt;
      actionTitle = `お手玉：球を回す（累計${nextCnt}回）`;
      notes.push(`🎪 球を回した！（継続回数:${nextCnt}回 / 解放時マナ消費:${nextCnt}・CT:${nextCnt}）`);
    } else if (action.type === "wait" || action.type === "pass") {
      actionTitle = "様子を見る / 終了";
      if (actor.dragonSlayerActive && !actor.usedBonusActionThisRoll && !actor.bonusActionAvailable) {
        actor.dragonSlayerStrikePending = true;
        actor.shield += 4;
        notes.push(`🐉 ［大斧槍］力を溜めた！シールド+4＆次ターン［龍殺し］が使用可能！`);
      }
      if (actor.emperorGuardActive && !actor.usedBonusActionThisRoll && !actor.bonusActionAvailable) {
        actor.emperorShieldGuardActive = true;
        notes.push(`🛡️ ［近衛の盾］盾ガード展開！次ターン開始時まで被ダメージ-80%！`);
      }
    } else if (action.type === "skill") {
      const allSlots = [...actor.initialSlots, ...actor.drawnSlots];
      const slot = allSlots.find((s) => s.skillId === action.skillId && !s.exiled);
      if (!slot) return { ok: false, error: "指定されたスキルが見つかりません。" };

      const check = canUseSlot(state, playerIdx, slot, opp.index);
      if (!check.ok) return { ok: false, error: check.reason };

      const skillDef = DATA.getSkill(slot.skillId);
      const isTargetedSkill = skillDef.category === "attack" || skillDef.category === "obstruction";
      actionTitle = `${skillDef.no !== "初期" ? skillDef.no + " " : ""}${skillDef.name}${isTargetedSkill ? targetTag : ""}`;

      // 021 魔刻変換: delay mana-costing skills
      const rawCost = getRawSkillCost(actor, skillDef);
      if (actor.manaTimeConvertActive && rawCost > 0 && skillDef.id !== "021") {
        slot.revealed = true;
        slot.justUsedThisRoll = true;
        actor.delayedSkills.push({ skillId: skillDef.id, turnsLeft: rawCost });
        notes.push(`⏳ ［魔刻変換］により ${rawCost} ロール後にマナ0で自動発動予約！`);
      } else {
        // Check 062 ロードオブサイレンス transformation (>= 20 mana BEFORE spending cost)
        const isLordOfSilence = skillDef.id === "062" && actor.mana >= 20;
        actor._castLordOfSilence = isLordOfSilence;
        if (isLordOfSilence) {
          actionTitle = `062 ロードオブサイレンス`;
        }
        // Spend mana (in verifyMode, mana is unlimited so it never decreases, while still tracking totalManaSpent)
        const cost = getSkillCost(actor, skillDef);
        if (cost > 0) {
          if (!state.settings.verifyMode) actor.mana -= cost;
          actor.totalManaSpent += cost;
          if (actor.cosmicTurns > 0) actor.cosmicManaSpent = true;
        }

        slot.revealed = true;
        slot.uses += 1;
        slot.justUsedThisRoll = true;
        actor.lastSkillUsedId = skillDef.id;

        // 004 トラップ
        if (slot.trapped) {
          slot.trapped = false;
          notes.push(`🕸️ ［トラップ］発動！`);
          applyDamage(state, actor, 7, { isSkillDamage: true, isSelfSkill: false }, notes);
        }

        // 054 粘り気
        if (slot.sticky) {
          slot.sticky = false;
          if (canReceiveDebuff(actor)) {
            actor.spd -= 15;
            notes.push(`🍯 ［粘り気］発動！速度が永続で -15！`);
          }
        }

        // 065 放火
        if (slot.arsonTurns > 0) {
          slot.arsonTurns = 0;
          const burnMax = 5;
          actor.maxHp = Math.max(1, actor.maxHp - burnMax);
          if (actor.hp > actor.maxHp) actor.hp = actor.maxHp;
          notes.push(`🔥 ［放火］発動！最大体力を ${burnMax} 失った（最大体力:${actor.maxHp}）`);
        }

        const isWindCombo = skillDef.id === "init_wind_to_flower" && actor.usedCloudsToMoonLastRoll;
        const isFatalSwordQuick = skillDef.id === "init_fatal_sword" && actor.fatalStanceActive;
        const isInstant = skillDef.tags.includes("即効") || (skillDef.id === "077" && !actor.phantomTwinActive) || isLordOfSilence || isWindCombo || isFatalSwordQuick;
        if (isInstant) {
          if (actor.jobId === "sword_saint") {
            actor.atk += 1;
            notes.push(`✨ ［神速の剣士］攻撃力+1`);
          }
          if (actor.accelStacks > 0) {
            const spdGain = 3 * actor.accelStacks;
            actor.spd += spdGain;
            notes.push(`💨 ［加速］速度+${spdGain}`);
          }
        }

        const isRemove = skillDef.tags.includes("除去");
        if (isRemove && actor.muramasaStacks > 0 && skillDef.id !== "048") {
          const mAtk = actor.muramasaStacks;
          const mDmg = 3 * actor.muramasaStacks;
          actor.atk += mAtk;
          notes.push(`⚔️ ［ムラマサ］攻撃力+${mAtk}＆自傷${mDmg}`);
          applyDamage(state, actor, mDmg, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
        }

        // 036 呪われし刃 negation (stacks!)
        const hadShineWave = actor.shineWaveTurns > 0;
        const hadBackfireField = actor.backfireFieldTurns > 0;
        if (actor.nextSkillNegatedStacks > 0) {
          actor.nextSkillNegatedStacks -= 1;
          notes.push(`🗡️ ［呪われし刃］の呪いによりスキル効果が無効化された！`);
        } else if (actor.hp > 0) {
          const affectsOpp = (skillDef.category === "attack" || skillDef.category === "obstruction") && skillDef.id !== "088";
          if (affectsOpp && tryTriggerVoid(state, opp, notes, skillDef.name)) {
            // Negated by opponent's 092 虚無
          } else {
            executeSkillEffect(state, playerIdx, skillDef, slot, action.extraTarget, notes, false, opp.index);
            // 010 龍臨 follow-up
            if (skillDef.id !== "010") triggerDragonFollowup(state, actor, opp, notes);
            // 100 シャインウェーブ follow-up (heal 3 & deal healed amount to opp)
            if (hadShineWave && actor.hp > 0) {
              const healed = healPlayer(actor, 3, notes);
              if (healed > 0 && opp.hp > 0) {
                notes.push(`🌊 ［シャインウェーブ］回復分(${healed})のダメージを${opp.name}に与える！`);
                applyDamage(state, opp, healed, { fixedDamage: true, isSkillDamage: true, attacker: actor }, notes);
              }
            }
          }
        }
        // 103 背炎の陣 penalty (using any skill damages self by own ATK & reduces maxHp by same amount)
        if (hadBackfireField && actor.hp > 0) {
          const bfDmg = Math.max(0, getEffectiveStats(actor).atk);
          if (bfDmg > 0) {
            notes.push(`🔥 ［背炎の陣］スキル使用ペナルティ！自身の攻撃力分(${bfDmg})のダメージ＆最大体力-${bfDmg}！`);
            actor.maxHp = Math.max(1, actor.maxHp - bfDmg);
            if (actor.hp > actor.maxHp) actor.hp = actor.maxHp;
            applyDamage(state, actor, bfDmg, { fixedDamage: true, isSkillDamage: true, isSelfSkill: true }, notes);
          }
        }

        // Cooldown (056 increases CT per cycle; 084 reduces 019/020 CT by 1; 047 Overheat adds +1 to CT; 073 resets CT if enough mana for next cast)
        let baseCd = skillDef.id === "056" ? skillDef.cd + actor.heavenHellCycles : skillDef.cd;
        if ((skillDef.id === "019" || skillDef.id === "020") && actor.drawnSlots.some((s) => s.skillId === "084" && !s.exiled)) {
          baseCd = Math.max(0, baseCd - 1);
        }
        let crimsonReset = false;
        if (skillDef.id === "073") {
          const nextCost = 1 + actor.crimsonUsesThisRoll + actor.overheatBonus;
          const canChainVerify = state.settings.verifyMode && actor.crimsonUsesThisRoll < 10;
          if (canChainVerify || (!state.settings.verifyMode && actor.mana >= nextCost)) {
            slot.cdRemaining = 0;
            crimsonReset = true;
            notes.push(`☄️ マナが残っているため［レインオブクリムゾン］のCT即リセット！（次回必要マナ:${nextCost}）`);
          } else {
            slot.cdRemaining = baseCd + actor.overheatBonus;
          }
        } else if (baseCd > 0) {
          let finalCd = baseCd + actor.overheatBonus;
          if (slot.halfNextCt) {
            slot.halfNextCt = false;
            finalCd = ceil(finalCd * 0.5);
          }
          slot.cdRemaining = finalCd;
          slot.externalCt = false;
        }

        // ［除去］ or maxUses (047 Overheat adds +1 to maxUses)
        if (isRemove) {
          slot.exiled = true;
        } else if (slot.maxUses > 0 && slot.uses >= slot.maxUses + actor.overheatBonus) {
          slot.exiled = true;
        }

        // 041 悪魔の霧 random transformation
        if (slot.devilMistTransform && !slot.exiled) {
          const pool = DATA.NUMBERED_SKILLS.filter((s) => !["050", "059", "064", "084", "092"].includes(s.id));
          const next = pool[randInt(0, pool.length - 1)];
          slot.skillId = next.id;
          slot.revealed = true;
          notes.push(`🌫️ ［悪魔の霧］によりスロットが「${next.no} ${next.name}」に変化！`);
        }

        const hasLivingOpponent = state.players.some((p) => p.index !== playerIdx && p.hp > 0);
        if (isInstant && actor.hp > 0 && hasLivingOpponent) {
          actor.bonusActionAvailable = true;
          actor.usedBonusActionThisRoll = true;
          endRollAfter = false;
        }
      }
    } else {
      return { ok: false, error: "不明なアクションです。" };
    }

    checkVictory(state, notes);

    addLog(state, {
      type: "rp",
      playerIdx,
      playerName: actor.name,
      turnDisplay: actor.turn + 1,
      actionTitle,
      rpText,
      notes: [...notes],
      isInstantChain: !endRollAfter
    });

    if (state.phase === "finished") return { ok: true };
    if (endRollAfter) finishOwnRoll(state, playerIdx);
    return { ok: true };
  }

  function finishOwnRoll(state, playerIdx) {
    const actor = state.players[playerIdx];
    const opp = getTargetOpponent(state, playerIdx);
    const endNotes = [];

    actor.turn += 1;
    state.globalRolls += 1;

    // 014 大鎌 penalty (-2 HP on EVERY roll, own or opp)
    for (const pl of state.players) {
      if (pl.scytheActive && pl.hp > 0) {
        pl.hp = Math.max(0, pl.hp - 2);
        checkDeathAndRevives(state, pl.index, true, endNotes);
      }
    }

    // 050 爆弾 check (explodes at 5 rolls)
    if (actor.turn >= 5) {
      const bSlot = actor.drawnSlots.find((s) => s.skillId === "050" && !s.exiled);
      if (bSlot) {
        bSlot.exiled = true;
        bSlot.revealed = true;
        endNotes.push(`💣 ［爆弾］が爆発！`);
        applyDamage(state, actor, 10, { fixedDamage: true, isSkillDamage: true, isSelfSkill: false }, endNotes);
      }
    }

    // Cooldown tick, 081 つらら落とし charge, 080 氷結 payoff, 083 アイスメルティング, & 065 放火 countdown
    const ctFrozen = actor.interstellarTurns > 0 && actor.frankensteinActiveTurns <= 0;
    let showedCtFrozenNote = false;
    for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
      if (sl.justUsedThisRoll) {
        sl.justUsedThisRoll = false;
      } else if (sl.cdRemaining > 0) {
        if (ctFrozen) {
          if (!showedCtFrozenNote) {
            showedCtFrozenNote = true;
            endNotes.push(`🌌 ［インターステラー］によりこのターンはスキルCTが経過しなかった！`);
          }
        } else {
          const step = (sl.externalCt && actor.iceMeltingStacks > 0) ? (1 + actor.iceMeltingStacks) : 1;
          const consumed = Math.min(sl.cdRemaining, step);
          sl.cdRemaining -= consumed;
          if (sl.skillId !== "081" && consumed > 0) {
            actor.icicleAtkBonus += consumed;
            actor.icicleAcc = Math.min(80, actor.icicleAcc + 8 * consumed);
          }
          if (sl.cdRemaining === 0) {
            sl.externalCt = false;
            if (sl.frozenByIce) {
              sl.frozenByIce = false;
              sl.halfNextCt = true;
            }
          }
        }
      }

      if (sl.arsonTurns > 0 && !sl.exiled) {
        sl.arsonTurns -= 1;
        if (sl.arsonTurns === 0) {
          sl.exiled = true;
          const aDef = DATA.getSkill(sl.skillId);
          endNotes.push(`🔥 ［放火］により「${aDef ? aDef.name : sl.skillId}」が燃え尽きて［除外］された！`);
        }
      }
    }

    // 082 コールドスリープ countdown & wake-up payoff
    if (actor.coldSleepTurns > 0) {
      const csStep = 1 + actor.iceMeltingStacks;
      actor.coldSleepTurns = Math.max(0, actor.coldSleepTurns - csStep);
      if (actor.coldSleepTurns === 0) {
        actor.warriorDefDebuffTurns = 0;
        actor.parrotDebuffs = [];
        actor.healNegateStacks = 0;
        actor.healBlockTurns = 0;
        actor.manaBlockTurns = 0;
        actor.propagandaTurns = 0;
        actor.gravityTurns = 0;
        actor.cursedBookStacks = 0;
        actor.nextSkillNegatedStacks = 0;
        actor.blazingFlameDebuffTurns = 0;
        actor.blindTurns = 0;
        actor.windToFlowerTurns = 0;
        actor.cloudsToMoonTurns = 0;
        actor.marionetteSlowTurns = 0;
        actor.bleedGauge = 0;
        actor.kickAccDebuffTurns = 0;
        actor.chargedTurns = 0;
        actor.interstellarTurns = 0;
        actor.interstellarSpdTurns = 0;
        actor.solarEclipseTurns = 0;
        actor.solarEclipseSpdPenalty = 0;
        actor.greatMistakeTurns = 0;
        actor.maxHp += 10;
        healPlayer(actor, 10, endNotes);
        for (const sl of [...actor.initialSlots, ...actor.drawnSlots]) {
          if (sl.skillId !== "082") sl.exiled = false;
        }
        endNotes.push(`🧊 ［コールドスリープ］目覚め！全デバフ解除・最大体力+10＆回復・他スキルの［除外］全解除！`);
      }
    }

    // 079 ゴッズウォリアー end-of-roll heal & permanent maxHp -1
    if (actor.godsWarriorActive && actor.hp > 0) {
      healPlayer(actor, 3, endNotes);
    }
    if (actor.godsWarriorPenalty > 0 && actor.hp > 0) {
      actor.maxHp = Math.max(1, actor.maxHp - actor.godsWarriorPenalty);
      if (actor.hp > actor.maxHp) actor.hp = actor.maxHp;
    }

    // 084 独裁政治 revolution check (1d10 === 1 -> swap with opponent's 5th skill)
    const dictIdx = actor.drawnSlots.findIndex((s) => s.skillId === "084" && !s.exiled);
    if (dictIdx !== -1 && opp.drawnSlots.length > 0 && randInt(1, 10) === 1) {
      const oppIdx = Math.min(4, opp.drawnSlots.length - 1);
      const mySlot = actor.drawnSlots[dictIdx];
      const oppSlot = opp.drawnSlots[oppIdx];
      actor.drawnSlots[dictIdx] = oppSlot;
      opp.drawnSlots[oppIdx] = mySlot;
      mySlot.revealed = true;
      endNotes.push(`🚩 革命発生！［084 独裁政治］が ${opp.name} の5番目スキルと入れ替わった！`);
    }

    // 021 魔刻変換 delayed skills
    if (actor.delayedSkills.length > 0) {
      const remaining = [];
      for (const ds of actor.delayedSkills) {
        ds.turnsLeft -= 1;
        if (ds.turnsLeft <= 0) {
          const def = DATA.getSkill(ds.skillId);
          if (def && actor.hp > 0 && opp.hp > 0) {
            endNotes.push(`⏳ ［魔刻変換］「${def.name}」が自動発動！`);
            executeSkillEffect(state, playerIdx, def, null, null, endNotes, true);
          }
        } else {
          remaining.push(ds);
        }
      }
      actor.delayedSkills = remaining;
    }

    // 011 死刑宣告 (supports multiple timers via 倍返し!)
    if (actor.deathSentenceTimers.length > 0) {
      const nextTimers = [];
      for (const t of actor.deathSentenceTimers) {
        t.turns -= 1;
        if (t.turns <= 0) {
          const alive = state.players.filter((pl) => pl.hp > 0);
          const maxCnt = Math.max(...alive.map((pl) => pl.damageDealtCount));
          const leaders = alive.filter((pl) => pl.damageDealtCount === maxCnt);
          if (leaders.length === 1 && maxCnt > 0) {
            const leader = leaders[0];
            for (const targetPl of alive) {
              if (targetPl.index !== leader.index) {
                endNotes.push(`⚖️ ［死刑宣告］執行！${leader.name}が${targetPl.name}へ${maxCnt * 4}の確定ダメージ！`);
                applyDamage(state, targetPl, maxCnt * 4, { isSkillDamage: true, attacker: leader }, endNotes);
              }
            }
          } else {
            endNotes.push(`⚖️ ［死刑宣告］与ダメ回数が同数のため不発！`);
          }
        } else {
          nextTimers.push(t);
        }
      }
      actor.deathSentenceTimers = nextTimers;
    }

    // 018 裁判
    if (actor.courtTurns > 0) {
      actor.courtTurns -= 1;
      if (actor.courtTurns === 0) {
        const alive = state.players.filter((pl) => pl.hp > 0);
        const maxAtk = Math.max(...alive.map((pl) => pl.attackCountSinceJudge));
        const guilty = alive.filter((pl) => pl.attackCountSinceJudge === maxAtk);
        if (guilty.length === 1 && maxAtk > 0) {
          guilty[0].courtPenaltyMult *= 0.75;
          endNotes.push(`⚖️ ［裁判］有罪！${guilty[0].name}の全ステータス×0.75！`);
        } else {
          endNotes.push(`⚖️ ［裁判］同数のため無罪！`);
        }
      }
    }

    // 017 フランケンシュタイン countdown
    if (actor.frankensteinWatchTurns > 0) actor.frankensteinWatchTurns -= 1;
    if (actor.frankensteinActiveTurns > 0) {
      actor.frankensteinActiveTurns -= 1;
      if (actor.frankensteinActiveTurns === 0 && opp.hp > 0) {
        endNotes.push(`⚡ ［フランケンシュタイン］時間切れ！貫通ダメージ！`);
        applyDamage(state, actor, actor.frankensteinDeathHp, { pierceAll: true, isSelfSkill: true }, endNotes);
      }
    }

    // Standard timed buffs/debuffs
    if (actor.warriorDefDebuffTurns > 0) actor.warriorDefDebuffTurns -= 1;
    if (actor.parrotDebuffs.length > 0) {
      for (const d of actor.parrotDebuffs) d.turns -= 1;
      actor.parrotDebuffs = actor.parrotDebuffs.filter((d) => d.turns > 0);
    }
    if (actor.goldRushTurns > 0) actor.goldRushTurns -= 1;
    if (actor.healBlockTurns > 0) actor.healBlockTurns -= 1;
    if (actor.manaBlockTurns > 0) actor.manaBlockTurns -= 1;
    if (actor.shineWaveTurns > 0) actor.shineWaveTurns -= 1;
    if (actor.backfireFieldTurns > 0) actor.backfireFieldTurns -= 1;
    if (actor.propagandaTurns > 0) actor.propagandaTurns -= 1;
    if (actor.inciteTurns > 0) actor.inciteTurns -= 1;
    if (actor.gravityTurns > 0) actor.gravityTurns -= 1;
    if (actor.starWingPenaltyTurns > 0) actor.starWingPenaltyTurns -= 1;
    if (actor.blazingFlameBuffTurns > 0) actor.blazingFlameBuffTurns -= 1;
    if (actor.blazingFlameDebuffTurns > 0) actor.blazingFlameDebuffTurns -= 1;
    if (actor.blindTurns > 0) actor.blindTurns -= 1;
    if (actor.windToFlowerTurns > 0) actor.windToFlowerTurns -= 1;
    if (actor.cloudsToMoonTurns > 0) actor.cloudsToMoonTurns -= 1;
    if (actor.marionetteSlowTurns > 0) actor.marionetteSlowTurns -= 1;
    if (actor.revivedWindowTurns > 0) actor.revivedWindowTurns -= 1;
    actor.revivalDanceActive = false;
    actor.jesterSwitchedThisTurn = false;
    actor.juggleUsedThisTurn = false;

    // 不死鳥 passive: every 3 rolls, gain 1 リザレクション
    if (actor.jobId === "phoenix" && actor.hp > 0 && actor.turn > 0 && actor.turn % 3 === 0) {
      actor.resurrectionStacks += 1;
      endNotes.push(`🔥 ［不死鳥］3ロル経過により「リザレクション」+1（計${actor.resurrectionStacks}）！`);
    }

    // 道化師 passive: at end of each turn, roll 1d5; on 1, randomly change weapon form
    if (actor.jobId === "jester" && actor.hp > 0 && randInt(1, 5) === 1) {
      const others = ["dagger", "ball", "scythe"].filter((f) => f !== (actor.jesterWeapon || "dagger"));
      const picked = others[randInt(0, others.length - 1)];
      const formLabels = { dagger: "短剣", ball: "大玉", scythe: "大鎌" };
      actor.jesterWeapon = picked;
      endNotes.push(`🤡 1d5→[1] 道化の心器がランダムに［${formLabels[picked]}］へ変化！`);
    }
    if (actor.kickAccDebuffTurns > 0) actor.kickAccDebuffTurns -= 1;
    if (actor.chargedTurns > 0) actor.chargedTurns -= 1;
    if (actor.interstellarTurns > 0) actor.interstellarTurns -= 1;
    if (actor.interstellarSpdTurns > 0) actor.interstellarSpdTurns -= 1;
    if (actor.freeWillTurns > 0) actor.freeWillTurns -= 1;
    if (actor.nonEuclideanTurns > 0) actor.nonEuclideanTurns -= 1;
    if (actor.lordOfSilenceTurns > 0) actor.lordOfSilenceTurns -= 1;
    actor.scytheDiscardPenalty = false;

    // 026 コズミックインカージョン end-of-roll mana charge
    if (actor.cosmicTurns > 0) {
      actor.cosmicTurns -= 1;
      actor.cosmicManaGained += 1;
      gainMana(state, actor, 1, false, endNotes);
      if (actor.cosmicManaGained >= 3 && !actor.cosmicManaSpent) {
        actor.cosmicReady = true;
        endNotes.push(`🌌 ［コズミックインカージョン］チャージ完了！次の通常攻撃が超強化！`);
      }
      if (actor.cosmicTurns === 0) actor.cosmicSlowStacks = 0;
    }

    // 034 瞑想 completion
    if (actor.meditationTurns > 0) {
      actor.meditationTurns -= 1;
      if (actor.meditationTurns === 0) {
        endNotes.push(`🧘 ［瞑想］完了！ランダムな［除去］スキル2つ発動！`);
        const removePool = DATA.getPoolSkills().filter(
          (s) => s.tags.includes("除去") && !["034", "050", "059", "064", "084", "092"].includes(s.id)
        );
        for (let k = 0; k < 2 && removePool.length > 0 && opp.hp > 0 && actor.hp > 0; k++) {
          const picked = removePool[randInt(0, removePool.length - 1)];
          endNotes.push(`✨ 「${picked.no} ${picked.name}」発動！`);
          executeSkillEffect(state, playerIdx, picked, null, null, endNotes, true);
        }
      }
    }

    // 060 地獄門・ゴートゥヘル (stacks!)
    if (actor.hellGateStacks > 0 && state.phase === "battle") {
      const cost = 2 * actor.hellGateStacks;
      const dmg = 2 * actor.hellGateStacks;
      if (state.settings.verifyMode || actor.mana >= cost) {
        if (!state.settings.verifyMode) actor.mana -= cost;
        actor.totalManaSpent += cost;
        endNotes.push(`🔥 地獄門：相手に確定${dmg}固定ダメージ`);
        applyDamage(state, opp, dmg, { fixedDamage: true, isSkillDamage: true, attacker: actor }, endNotes);
        if (!state.settings.verifyMode && actor.mana <= 0) {
          actor.hellGateStacks = 0;
          endNotes.push(`🔥 地獄門が閉じた。`);
        }
      } else {
        actor.mana = 0;
        actor.hellGateStacks = 0;
        endNotes.push(`🔥 地獄門が閉じた。`);
      }
    }

    // 089 稲妻 end-of-roll lightning (1 fixed dmg + 2 turns ［帯電］)
    if (actor.lightningTurns > 0 && state.phase === "battle" && actor.hp > 0 && opp.hp > 0) {
      actor.lightningTurns -= 1;
      if (!tryTriggerVoid(state, opp, endNotes, "089 稲妻")) {
        endNotes.push(`⚡ ［稲妻］落雷！（1固定ダメージ）`);
        applyDamage(state, opp, 1, { fixedDamage: true, isSkillDamage: true, attacker: actor }, endNotes);
        if (opp.hp > 0 && canReceiveDebuff(opp)) {
          opp.chargedTurns = Math.max(opp.chargedTurns, 2);
          endNotes.push(`⚡ ${opp.name}に［帯電］(2ターン)を付与！`);
        }
      }
    }

    // 097 日蝕 end-of-roll 5% current HP damage
    if (actor.solarEclipseTurns > 0 && state.phase === "battle" && actor.hp > 0) {
      actor.solarEclipseTurns -= 1;
      const dot = Math.max(1, ceil(actor.hp * 0.05));
      endNotes.push(`🌑 ［日蝕］継続ダメージ！（現在体力の5% = ${dot}）`);
      applyDamage(state, actor, dot, { fixedDamage: true, isSkillDamage: true, isSelfSkill: false }, endNotes);
      if (actor.solarEclipseTurns === 0) actor.solarEclipseSpdPenalty = 0;
    }

    // 098 大いなる過ち end-of-roll 2 fixed damage + 1d2 heal block on expiry
    if (actor.greatMistakeTurns > 0 && state.phase === "battle" && actor.hp > 0) {
      actor.greatMistakeTurns -= 1;
      endNotes.push(`🩸 ［大いなる過ち］継続ダメージ！（2固定ダメージ）`);
      applyDamage(state, actor, 2, { fixedDamage: true, isSkillDamage: true, isSelfSkill: false }, endNotes);
      if (actor.greatMistakeTurns === 0 && actor.hp > 0) {
        const r = randInt(1, 2);
        if (r === 2 && canReceiveDebuff(actor)) {
          actor.healBlockTurns += 1;
          endNotes.push(`🩸 ［大いなる過ち］終了判定 1d2→[2]！${actor.name}に1ターン回復無効を付与！`);
        } else {
          endNotes.push(`🩸 ［大いなる過ち］終了判定 1d2→[${r}]（回復無効なし）`);
        }
      }
    }

    // 099 神淵へ至る灼光 end-of-roll regen (HP+3 & mana+2)
    if (actor.abyssalLightRegenTurns > 0 && state.phase === "battle" && actor.hp > 0) {
      actor.abyssalLightRegenTurns -= 1;
      endNotes.push(`🌟 ［神淵へ至る灼光］継続効果！体力+3＆マナ+2！`);
      healPlayer(actor, 3, endNotes);
      gainMana(state, actor, 2, false, endNotes);
    }

    // 102 奇妙な飲料 death countdown
    if (actor.strangeDrinkDeathTurns > 0 && state.phase === "battle" && actor.hp > 0) {
      actor.strangeDrinkDeathTurns -= 1;
      if (actor.strangeDrinkDeathTurns === 0) {
        endNotes.push(`☠️ ［奇妙な飲料］2ロール経過！${actor.name}はペナルティで死亡した…！`);
        actor.hp = 0;
        checkDeathAndRevives(state, actor.index, true, endNotes);
      } else {
        endNotes.push(`🧪 ［奇妙な飲料］死亡ペナルティまで残り${actor.strangeDrinkDeathTurns}ロール…`);
      }
    }

    // Summoner passive: Pet attacks at end of own roll (ATK 50%)
    if (actor.jobId === "summoner" && state.phase === "battle" && actor.hp > 0 && opp.hp > 0) {
      const aStats = getEffectiveStats(actor);
      const petDmg = ceil(aStats.atk * 0.5);
      const hitOk = resolveAttackHit(state, actor, opp, { isMelee: true }, endNotes);
      if (hitOk) {
        endNotes.push(`🦁 ペットの追撃！`);
        applyDamage(state, opp, petDmg, { isSkillDamage: false, attacker: actor }, endNotes);
      }
    }

    // 076b ファントム・ツイン upkeep (-1 mana per turn)
    if (actor.phantomTwinActive && !state.settings.verifyMode) {
      actor.mana = Math.max(0, actor.mana - 1);
    }

    // 078 千星を漕ぐ翼: every own turn base speed boost decays by -10 (min 0), and active buff ticks down
    actor.thousandWingsBaseSpd = Math.max(0, actor.thousandWingsBaseSpd - 10);
    if (actor.thousandWingsTurns > 0) {
      actor.thousandWingsTurns -= 1;
      if (actor.thousandWingsTurns === 0) {
        actor.thousandWingsSpd = 0;
        actor.thousandWingsAtkReady = false;
      } else {
        actor.thousandWingsSpd = Math.max(0, actor.thousandWingsSpd - 10);
      }
    }

    // Mana regen (+1, or +2 for 神官; 獣人 gains 0!) at end of own roll
    if (actor.jobId !== "beastman") {
      gainMana(state, actor, actor.jobId === "priest" ? 2 : 1, false, endNotes);
    }
    // 092 虚無 penalty: first 3 own turns, -1 mana per turn (private log so it stays secret)
    if (actor.turn <= 3 && !state.settings.verifyMode && actor.drawnSlots.some((s) => s.skillId === "092" && !s.exiled)) {
      actor.mana = Math.max(0, actor.mana - 1);
      addLog(state, {
        type: "system",
        privateTo: playerIdx,
        text: `🕳️ ［092 虚無］ペナルティ：マナ-1（戦闘開始${actor.turn}/3ターン目）`
      });
    }
    actor.goldenTrainAcc = Math.min(100, actor.goldenTrainAcc + 10);

    // Transition flags
    actor.attackedLastRoll = actor.attackedThisRoll;
    actor.attackedThisRoll = false;
    actor.usedSacredPrayerLastRoll = actor.usedSacredPrayerThisRoll;
    actor.usedSacredPrayerThisRoll = false;
    actor.usedCloudsToMoonLastRoll = actor.usedCloudsToMoonThisRoll;
    actor.usedCloudsToMoonThisRoll = false;
    actor.activeMoonlight = actor.pendingMoonlight;
    actor.pendingMoonlight = false;
    actor.bonusActionAvailable = false;
    actor.usedBonusActionThisRoll = false;
    actor.thisRollAtkBuff = 0;
    actor.thisRollSpdBuff = 0;
    actor.thisRollAccBuff = 0;
    actor.crimsonUsesThisRoll = 0;
    if (actor.pendingLockonStacks > 0) {
      actor.activeLockonStacks += actor.pendingLockonStacks;
      actor.pendingLockonStacks = 0;
    }
    actor.activeArcherCharge = actor.pendingArcherCharge;
    actor.pendingArcherCharge = false;
    // 096 ドラゴンスレイヤー normal attack CT & 龍殺し ready transition
    if (actor.dragonSlayerNormalJustUsed) {
      actor.dragonSlayerNormalJustUsed = false;
    } else if (actor.dragonSlayerNormalCd > 0) {
      actor.dragonSlayerNormalCd = Math.max(0, actor.dragonSlayerNormalCd - 1);
    }
    actor.dragonSlayerStrikeReady = actor.dragonSlayerStrikePending;
    actor.dragonSlayerStrikePending = false;

    checkVictory(state, endNotes);

    if (endNotes.length > 0) {
      addLog(state, { type: "turn_end", playerIdx, playerName: actor.name, turnDisplay: actor.turn, notes: endNotes });
    }

    if (state.phase === "battle") {
      if (actor.extraTurnQueued > 0) {
        actor.extraTurnQueued -= 1;
        state.activePlayer = playerIdx;
        addLog(state, { type: "system", text: `⏳ ［崩壊-Ω］${actor.name}は即座に追加ターンを得た！` });
        beginTurnSetup(state, playerIdx);
      } else {
        state.activePlayer = getNextLivingPlayerIdx(state, playerIdx);
        beginTurnSetup(state, state.activePlayer);
      }
    }
  }

  function checkVictory(state, notes) {
    if (state.phase === "finished") return;
    const alive = state.players.filter((p) => p.hp > 0);
    if (state.players.length >= 3 && alive.length >= 2) {
      for (const p of state.players) {
        if (p.hp <= 0 && !p.eliminated) {
          p.eliminated = true;
          notes.push(`💀 【${p.name}】が脱落した！（残り${alive.length}人）`);
        }
      }
      return;
    }
    if (alive.length === 0) {
      state.phase = "finished";
      state.winner = "draw";
      notes.push(`🏆 相打ち！引き分け！`);
    } else if (alive.length === 1) {
      state.phase = "finished";
      state.winner = alive[0].index;
      notes.push(`🏆 【${alive[0].name}】の勝利！！`);
    }
  }

  function getSanitizedState(state, viewerIdx) {
    const clone = JSON.parse(JSON.stringify(state));
    if (!clone.settings.hideSecretInfo || clone.phase === "finished") return clone;
    for (const opp of clone.players) {
      if (opp.index === viewerIdx) continue;
      if (clone.phase === "setup") {
        opp.jobId = null;
        if (!clone.settings.draftBattleMode) {
          opp.draftSkillIds = opp.draftSkillIds.map(() => "HIDDEN");
        }
      } else {
        if (!opp.jobRevealed) opp.jobId = "HIDDEN";
        opp.initialSlots = opp.initialSlots.map((sl) => sl.revealed ? sl : { ...sl, skillId: "HIDDEN", trapped: false, sticky: false });
        opp.drawnSlots = opp.drawnSlots.map((sl) => sl.revealed ? sl : { ...sl, skillId: "HIDDEN", trapped: false, sticky: false });
      }
    }
    clone.logs = clone.logs.filter((l) => l.privateTo === undefined || l.privateTo === viewerIdx);
    return clone;
  }

  function getSpectatorSanitizedState(state) {
    const clone = JSON.parse(JSON.stringify(state));
    if (clone.phase === "finished") return clone;
    for (const p of clone.players) {
      if (clone.phase === "setup") {
        p.jobId = null;
        if (!clone.settings.draftBattleMode) {
          p.draftSkillIds = p.draftSkillIds.map(() => "HIDDEN");
        }
      } else {
        if (!p.jobRevealed) p.jobId = "HIDDEN";
        p.initialSlots = p.initialSlots.map((sl) =>
          sl.revealed ? sl : { ...sl, skillId: "HIDDEN", trapped: false, sticky: false, arsonTurns: 0 }
        );
        p.drawnSlots = p.drawnSlots.map((sl) =>
          sl.revealed ? sl : { ...sl, skillId: "HIDDEN", trapped: false, sticky: false, arsonTurns: 0 }
        );
      }
    }
    clone.logs = clone.logs.filter((l) => l.privateTo === undefined);
    return clone;
  }

  return {
    createGameState,
    selectJob,
    mulliganSkills,
    pickDraftSkill,
    setPlayerReady,
    setDraftSkills,
    setSlotCt,
    resetAllCt,
    unexileAll,
    addBattleSkill,
    removeBattleSkill,
    changeBattleJob,
    performAction,
    getTargetOpponent,
    getEffectiveStats,
    calcFinalAccuracy,
    canUseSlot,
    getSkillCost,
    getSanitizedState,
    getSpectatorSanitizedState
  };
})();
