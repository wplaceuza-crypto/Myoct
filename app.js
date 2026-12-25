// Myoct! RPCG - UI Controller (Lobby, Draft, Battle, P2P Sync, Heartbeat)

(function () {
  const DATA = window.MYOCT_DATA;
  const ENG = window.MYOCT_ENGINE;
  const NET = window.MYOCT_NET;
  const AI = window.MYOCT_AI;

  let sessionMode = "none"; // "local" | "host" | "guest" | "spectator"
  let myPlayerIdx = 0; // In local mode, switches dynamically or pinned via localViewMode
  let localSetupTab = 0;
  let localViewMode = "auto"; // "auto" | "p0" | "p1" | "p2"
  let lobbyMode = "normal"; // "normal" | "free" | "draft" | "verify"
  let lobbyPlayerCount = 2; // 2 | 3
  let selectedTargets = {}; // ctrlIdx -> targetIdx (for 3P targeting)
  let spectatorCount = 0;

  let hostAuthState = null; // Authoritative state (used by host & local)
  let viewState = null; // Current rendered state
  let selectedMulligan = new Set();
  let qmTimerInterval = null;
  let qmStartedAt = 0;
  let npcConfig = { enabled: false, difficulty: "rl", npcIndices: [], presetIds: {} };
  let npcTimer = null;
  let npcMatchRecorded = false;

  // DOM refs
  const $ = (id) => document.getElementById(id);

  // Heartbeat to Go server (only when running inside local MyoctRPCG.exe)
  function startHeartbeat() {
    if (location.hostname !== "127.0.0.1" && location.hostname !== "localhost") return;
    const ping = () => fetch("/api/ping", { method: "POST" }).catch(() => {});
    ping();
    setInterval(ping, 4000);
    window.addEventListener("beforeunload", () => {
      if (navigator.sendBeacon) navigator.sendBeacon("/api/shutdown");
    });
  }

  function showScreen(name) {
    $("screen-lobby").classList.toggle("hidden", name !== "lobby");
    $("screen-setup").classList.toggle("hidden", name !== "setup");
    $("screen-battle").classList.toggle("hidden", name !== "battle");
    $("btn-back-lobby").classList.toggle("hidden", name === "lobby");
  }

  function setConnBadge(text, cls) {
    const el = $("conn-badge");
    el.textContent = text;
    el.className = `badge ${cls}`;
  }

  function setLobbyStatus(text, type) {
    const el = $("lobby-status");
    el.textContent = text;
    el.className = `status-bar ${type || ""}`;
    el.classList.remove("hidden");
  }

  function formatElapsed(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function updateRandomMatchUi(info) {
    const waitingBox = $("random-match-waiting");
    const startBtn = $("btn-random-match");
    const statusText = $("random-match-status-text");
    const timerEl = $("random-match-timer");
    if (!waitingBox || !startBtn) return;

    if (info && info.active) {
      waitingBox.classList.remove("hidden");
      startBtn.disabled = true;
      startBtn.textContent = "🎲 マッチング中...";
      if (info.phase === "searching") {
        statusText.textContent = `${info.title || ""} — 待機ルームを検索中...`;
      } else {
        statusText.textContent = `${info.title || ""} — 待機中 (${info.connectedCount || 1}/${info.playerCount || 2}人)`;
      }
      if (!qmTimerInterval) {
        qmStartedAt = Date.now();
        timerEl.textContent = "00:00";
        qmTimerInterval = setInterval(() => {
          timerEl.textContent = formatElapsed(Date.now() - qmStartedAt);
        }, 1000);
      }
    } else {
      waitingBox.classList.add("hidden");
      startBtn.disabled = false;
      if (qmTimerInterval) {
        clearInterval(qmTimerInterval);
        qmTimerInterval = null;
      }
      refreshRandomMatchButtonLabel();
    }
  }

  function refreshRandomMatchButtonLabel() {
    const startBtn = $("btn-random-match");
    if (!startBtn || startBtn.disabled) return;
    const pc = lobbyMode === "lawless" ? 3 : lobbyPlayerCount;
    const modeLabel =
      lobbyMode === "lawless" ? "🔥 無法" :
      lobbyMode === "free" ? "🃏 自由編成" :
      lobbyMode === "draft" ? "🎯 ドラフト" :
      lobbyMode === "verify" ? "🧪 検証" : "⚔️ 通常";
    startBtn.textContent = `🎲 ランダムマッチ開始（${modeLabel} / ${pc}人戦）`;
    const npcBtn = $("btn-npc-start");
    if (npcBtn) {
      npcBtn.textContent = `🤖 NPCと対戦（${modeLabel} / ${pc}人戦）`;
    }
    refreshNpcDeckSelectors();
  }

  function formatManGames(n) {
    const v = Number(n) || 0;
    if (v >= 10000) return `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万戦`;
    return `${v.toLocaleString()}戦`;
  }

  function updateNpcDiffDescUi() {
    const sel = $("select-npc-difficulty");
    const box = $("npc-difficulty-desc");
    if (!sel || !box) return;
    const st = AI && AI.getStats ? AI.getStats() : null;
    const rlParams = st ? st.mlpParamCount.toLocaleString() : "8,481";
    const rlEps = st ? formatManGames(st.mlpEpisodes) : "0戦";
    const supParams = st ? st.supremeParamCount.toLocaleString() : "34,833";
    const supEps = st ? formatManGames(st.supremeEpisodes) : "0戦";

    // Keep dropdown option labels synced with live loaded weights
    const optRl = sel.querySelector('option[value="rl"]');
    const optSup = sel.querySelector('option[value="supreme"]');
    if (optRl) optRl.textContent = `🔴 上級（NN ${rlParams}パラ・${rlEps}）`;
    if (optSup) optSup.textContent = `🟣 最上級（拡張NN ${supParams}パラ＋MCTS・${supEps}）`;

    const descriptions = {
      easy: "🟢 初級（ルーキー）：使えるスキルや回復を素直にランダム寄りで選択します。ルール練習や新役職・新編成の試し撃ちに最適です。",
      normal: "🟡 中級（タクティシャン）：1手先の期待値計算・キルライン判定・［即効］連鎖を使って堅実に立ち回るバランス型NPCです。",
      rl: `🔴 上級（NN ${rlParams}パラ・${rlEps}）：64入力・${rlParams}パラメータのLeakyReLU MLP＋シナジー/デメリット/将来利益認識＋2手先反撃読み＋撃破ターン予測(TTK)を搭載（現在 ${rlEps}学習済み）。`,
      supreme: `🟣 最上級（拡張NN ${supParams}パラ＋MCTS・${supEps}）：64→160→112→56→1の4層LeakyReLU大型NN（${supParams}パラメータ）＋UCB1 MCTS＋シナジー/デメリット/将来利益認識＋2手先反撃読みを搭載（現在 ${supEps}学習済み）。`
    };

    const d = sel.value || "supreme";
    box.textContent = descriptions[d] || descriptions.supreme;
    const colorMap = { easy: "#22c55e", normal: "#eab308", rl: "#ef4444", supreme: "#a855f7" };
    box.style.borderLeftColor = colorMap[d] || "#a855f7";
  }

  function updateNpcRlStatsUi() {
    const el = $("npc-rl-stats-text");
    if (!el || !AI) return;
    const st = AI.getStats();
    el.textContent = `🧠 上級NN(${st.mlpParamCount.toLocaleString()}パラ/${st.mlpEpisodes.toLocaleString()}戦) ｜ 最上級NN(${st.supremeParamCount.toLocaleString()}パラ/${st.supremeEpisodes.toLocaleString()}戦) ｜ 追加 ${st.onlineGames}戦`;
    updateNpcDiffDescUi();
    updateReplayStatsUi();
  }

  function updateReplayStatsUi() {
    const el = $("replay-stats-text");
    if (!el || !AI || !AI.getReplayStats) return;
    const rs = AI.getReplayStats();
    el.textContent = `📜 対戦履歴：${rs.matchCount}試合記録中（対人${rs.pvpCount || 0} / NPC${rs.npcCount || 0}・計${rs.stepCount}手）`;
  }

  function exportReplayJsonFile() {
    if (!AI || !AI.exportReplays) return;
    const data = AI.exportReplays();
    if (!data.matches || data.matches.length === 0) {
      alert("まだ記録された対戦履歴がありません。対人戦やNPC戦を1試合以上プレイすると自動で記録されます。");
      return;
    }
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `myoct_replays_${stamp}_${data.matches.length}games.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function refreshNpcDeckSelectors() {
    if (!AI) return;
    const isPresetMode = lobbyMode === "free" || lobbyMode === "lawless";
    const pc = lobbyMode === "lawless" ? 3 : lobbyPlayerCount;
    const w1 = $("npc1-deck-wrap");
    const w2 = $("npc2-deck-wrap");
    if (!w1 || !w2) return;
    w1.classList.toggle("hidden", !isPresetMode);
    w2.classList.toggle("hidden", !isPresetMode || pc < 3);
    if (!isPresetMode) return;

    const decks = AI.getNpcDecks(lobbyMode === "lawless" ? "lawless" : "free");
    for (const selId of ["select-npc1-deck", "select-npc2-deck"]) {
      const sel = $(selId);
      if (!sel) continue;
      const prev = sel.value;
      sel.innerHTML = `<option value="ai_auto">🧠 AI自動構築（強化学習オリジナル編成）</option><option value="random">🎲 ランダム（保存済み編成から自動）</option>`;
      for (const d of decks) {
        const opt = document.createElement("option");
        opt.value = d.id;
        opt.textContent = `${d.name} (${d.jobName})`;
        sel.appendChild(opt);
      }
      if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    }
  }

  function clearNpcTimer() {
    if (npcTimer) {
      clearTimeout(npcTimer);
      npcTimer = null;
    }
  }

  function scheduleNpcIfNeeded() {
    clearNpcTimer();
    if (!npcConfig.enabled || !hostAuthState || !AI) return;

    if (hostAuthState.phase === "finished") {
      if (!npcMatchRecorded && (npcConfig.difficulty === "rl" || npcConfig.difficulty === "supreme" || npcConfig.difficulty === "apex")) {
        npcMatchRecorded = true;
        AI.recordMatchOutcome(hostAuthState.winner, npcConfig.npcIndices, npcConfig.difficulty);
        if (AI.finalizeMatchReplay) AI.finalizeMatchReplay(hostAuthState, npcConfig.npcIndices);
        updateNpcRlStatsUi();
      } else if (!npcMatchRecorded && AI && AI.finalizeMatchReplay) {
        npcMatchRecorded = true;
        AI.finalizeMatchReplay(hostAuthState, npcConfig.npcIndices);
        updateReplayStatsUi();
      }
      return;
    }

    // Draft battle NPC auto-pick
    if (hostAuthState.phase === "setup" && hostAuthState.settings && hostAuthState.settings.draftBattleMode) {
      const turnIdx = hostAuthState.draftTurnIdx;
      const allPicked = hostAuthState.players.every((p) => p.drawnSlots.length >= 5);
      if (!allPicked && npcConfig.npcIndices.includes(turnIdx)) {
        npcTimer = setTimeout(() => {
          if (!npcConfig.enabled || !hostAuthState || hostAuthState.phase !== "setup") return;
          const pickId = AI.chooseDraftPick(hostAuthState, turnIdx, npcConfig.difficulty);
          if (pickId) {
            ENG.pickDraftSkill(hostAuthState, turnIdx, pickId);
            // If all draft picks are now done, mark NPCs ready
            if (hostAuthState.players.every((p) => p.drawnSlots.length >= 5)) {
              for (const nIdx of npcConfig.npcIndices) {
                if (!hostAuthState.players[nIdx].ready) {
                  ENG.setPlayerReady(hostAuthState, nIdx, true);
                }
              }
            }
            broadcastState();
          }
        }, 350);
      } else if (allPicked) {
        let changed = false;
        for (const nIdx of npcConfig.npcIndices) {
          if (!hostAuthState.players[nIdx].ready) {
            ENG.setPlayerReady(hostAuthState, nIdx, true);
            changed = true;
          }
        }
        if (changed) broadcastState();
      }
      return;
    }

    // Battle phase NPC auto-action
    if (hostAuthState.phase === "battle" && npcConfig.npcIndices.includes(hostAuthState.activePlayer)) {
      const actorIdx = hostAuthState.activePlayer;
      npcTimer = setTimeout(() => {
        if (!npcConfig.enabled || !hostAuthState || hostAuthState.phase !== "battle" || hostAuthState.activePlayer !== actorIdx) return;
        const action = AI.chooseAction(hostAuthState, actorIdx, npcConfig.difficulty);
        if (AI.recordTurnForReplay) AI.recordTurnForReplay(hostAuthState, actorIdx, action, false);
        const res = ENG.performAction(hostAuthState, actorIdx, action);
        if (!res || !res.ok) {
          const fallbackTarget = hostAuthState.players.find((p) => p.index !== actorIdx && p.hp > 0)?.index ?? 0;
          ENG.performAction(hostAuthState, actorIdx, { type: "wait", targetIdx: fallbackTarget, rpText: "様子を見た…" });
        }
        broadcastState();
      }, 450);
    }
  }

  // --- Authoritative Sync ---

  function updateSpectatorBadge(count) {
    spectatorCount = count || 0;
    const el = $("spectator-badge");
    if (sessionMode === "spectator") {
      el.textContent = `👁 観戦中（${Math.max(1, spectatorCount)}人）`;
      el.classList.remove("hidden");
    } else if (spectatorCount > 0) {
      el.textContent = `👁 観戦: ${spectatorCount}人`;
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  }

  function broadcastState() {
    if (!hostAuthState) return;
    const specCount = NET.getSpectatorCount();
    updateSpectatorBadge(specCount);
    if (sessionMode === "local") {
      const vIdx = getLocalViewerIdx();
      viewState = ENG.getSanitizedState(hostAuthState, vIdx);
      render();
      scheduleNpcIfNeeded();
    } else if (sessionMode === "host") {
      viewState = ENG.getSanitizedState(hostAuthState, 0);
      for (let gIdx = 1; gIdx < hostAuthState.players.length; gIdx++) {
        NET.sendTo(gIdx, {
          type: "state_sync",
          state: ENG.getSanitizedState(hostAuthState, gIdx),
          spectatorCount: specCount
        });
      }
      NET.sendSpectators({
        type: "state_sync",
        state: ENG.getSpectatorSanitizedState(hostAuthState),
        spectatorCount: specCount
      });
      render();
    }
  }

  function getLocalViewerIdx() {
    if (localViewMode === "p0") return 0;
    if (localViewMode === "p1") return 1;
    if (localViewMode === "p2" && hostAuthState && hostAuthState.players.length >= 3) return 2;
    if (hostAuthState && hostAuthState.phase === "battle") return hostAuthState.activePlayer;
    return localSetupTab;
  }

  function getSelectedTargetIdx(ctrlIdx) {
    if (!viewState || !viewState.players) return 1 - ctrlIdx;
    const saved = selectedTargets[ctrlIdx];
    const opp = ENG.getTargetOpponent(viewState, ctrlIdx, Number.isInteger(saved) ? saved : null);
    selectedTargets[ctrlIdx] = opp.index;
    return opp.index;
  }

  function handleIntent(playerIdx, intent) {
    if (sessionMode === "spectator") return; // Spectators are strictly read-only
    if (sessionMode === "guest") {
      NET.send({ type: "intent", intent });
      return;
    }
    if (!hostAuthState) return;

    let res = { ok: false };
    switch (intent.kind) {
      case "select_job":
        res = ENG.selectJob(hostAuthState, playerIdx, intent.jobId);
        break;
      case "mulligan":
        res = ENG.mulliganSkills(hostAuthState, playerIdx, intent.indices);
        break;
      case "ready":
        res = ENG.setPlayerReady(hostAuthState, playerIdx, intent.ready, intent.playerName);
        break;
      case "action":
        if (AI && AI.recordTurnForReplay) AI.recordTurnForReplay(hostAuthState, playerIdx, intent.action, true);
        res = ENG.performAction(hostAuthState, playerIdx, intent.action);
        if (hostAuthState.phase === "finished" && !npcConfig.enabled && !npcMatchRecorded && AI && AI.finalizeMatchReplay) {
          npcMatchRecorded = true;
          const savedMatch = AI.finalizeMatchReplay(hostAuthState, []);
          updateReplayStatsUi();
          if (savedMatch && sessionMode === "host") {
            for (let gIdx = 1; gIdx < hostAuthState.players.length; gIdx++) {
              NET.sendTo(gIdx, { type: "match_replay", match: savedMatch });
            }
            NET.sendSpectators({ type: "match_replay", match: savedMatch });
          }
        }
        break;
      case "set_draft_skills":
        res = ENG.setDraftSkills(hostAuthState, playerIdx, intent.skillIds);
        break;
      case "pick_draft_skill":
        res = ENG.pickDraftSkill(hostAuthState, playerIdx, intent.skillId);
        break;
      case "set_slot_ct":
        res = ENG.setSlotCt(hostAuthState, intent.targetIdx ?? playerIdx, intent.skillId, intent.isInitial, intent.newCt);
        break;
      case "reset_all_ct":
        res = ENG.resetAllCt(hostAuthState, intent.targetIdx ?? playerIdx);
        break;
      case "unexile_all":
        res = ENG.unexileAll(hostAuthState, intent.targetIdx ?? playerIdx);
        break;
      case "add_battle_skill":
        res = ENG.addBattleSkill(hostAuthState, intent.targetIdx ?? playerIdx, intent.skillId);
        break;
      case "remove_battle_skill":
        res = ENG.removeBattleSkill(hostAuthState, intent.targetIdx ?? playerIdx, intent.slotIndex);
        break;
      case "change_battle_job":
        res = ENG.changeBattleJob(hostAuthState, intent.targetIdx ?? playerIdx, intent.jobId);
        break;
      case "rematch": {
        const p0Name = hostAuthState.players[0].name;
        const p1Name = hostAuthState.players[1].name;
        const p2Name = hostAuthState.players[2] ? hostAuthState.players[2].name : "プレイヤー3";
        const settings = { ...hostAuthState.settings, p0Name, p1Name, p2Name };
        hostAuthState = ENG.createGameState(settings);
        selectedMulligan.clear();
        selectedTargets = {};
        npcMatchRecorded = false;
        if (AI && AI.resetActiveReplay) AI.resetActiveReplay();
        if (npcConfig.enabled && AI) {
          AI.startMatchEpisode();
          for (const nIdx of npcConfig.npcIndices) {
            AI.autoSetupNpc(hostAuthState, nIdx, {
              difficulty: npcConfig.difficulty,
              presetId: npcConfig.presetIds[nIdx] || "random",
              npcName: hostAuthState.players[nIdx].name
            });
          }
        }
        res = { ok: true };
        break;
      }
    }

    if (!res.ok && res.error) {
      if (playerIdx === myPlayerIdx || sessionMode === "local") {
        alert(res.error);
      } else {
        NET.sendTo(playerIdx, { type: "error", message: res.error });
      }
      return;
    }
    broadcastState();
  }

  // --- Networking Callbacks ---

  NET.setCallbacks({
    onStatus(msg, statusType, code) {
      setLobbyStatus(msg, statusType === "error" ? "error" : statusType === "connected" ? "connected" : "");
      if (code) {
        $("host-code-text").textContent = code;
        $("host-code-box").classList.remove("hidden");
      }
      if (statusType === "connected") setConnBadge("P2P接続中", "badge-ok");
      else if (statusType === "waiting" || statusType === "connecting") setConnBadge("接続待機中", "badge-warn");
      else if (statusType === "error") setConnBadge("エラー/切断", "badge-err");
    },
    onConnected({ mode, playerIdx, playerCount, gameMode, verifyMode, freeDeckMode, draftBattleMode, lawlessMode }) {
      sessionMode = mode;
      myPlayerIdx = playerIdx;
      selectedMulligan.clear();
      selectedTargets = {};
      const isVerify = !!verifyMode || gameMode === "verify";
      const isFree = !!freeDeckMode || gameMode === "free";
      const isDraft = !!draftBattleMode || gameMode === "draft";
      const isLawless = !!lawlessMode || gameMode === "lawless";
      const pc = isLawless ? 3 : (Number(playerCount) === 3 ? 3 : 2);
      const myName = ($("input-player-name").value || "").trim() || `プレイヤー${playerIdx + 1}`;

      if (mode === "local") {
        const pLabel = pc === 3 ? "3人" : "2人";
        setConnBadge(
          isVerify ? `🧪 検証(${pLabel})` : isLawless ? "🔥 無法(3人)" : isFree ? `🃏 自由編成(${pLabel})` : isDraft ? `🎯 ドラフト(${pLabel})` : `ローカル${pLabel}対戦`,
          "badge-ok"
        );
        npcMatchRecorded = false;
        if (AI && AI.resetActiveReplay) AI.resetActiveReplay();
        hostAuthState = ENG.createGameState({
          hideSecretInfo: false,
          verifyMode: isVerify,
          freeDeckMode: isFree,
          draftBattleMode: isDraft,
          lawlessMode: isLawless,
          playerCount: pc,
          p0Name: myName,
          p1Name: "プレイヤー2",
          p2Name: "プレイヤー3"
        });
        localSetupTab = 0;
        broadcastState();
      } else if (mode === "host") {
        npcMatchRecorded = false;
        if (AI && AI.resetActiveReplay) AI.resetActiveReplay();
        hostAuthState = ENG.createGameState({
          hideSecretInfo: true,
          verifyMode: isVerify,
          freeDeckMode: isFree,
          draftBattleMode: isDraft,
          lawlessMode: isLawless,
          playerCount: pc,
          p0Name: myName,
          p1Name: "ゲスト1",
          p2Name: "ゲスト2"
        });
        // Wait for guest hello handshake(s)
      } else if (mode === "guest") {
        // Send our player name & mode to host for anti-cheat verification
        NET.send({
          type: "hello",
          name: myName,
          playerCount: pc,
          verifyMode: isVerify,
          freeDeckMode: isFree,
          draftBattleMode: isDraft,
          lawlessMode: isLawless
        });
      } else if (mode === "spectator") {
        setConnBadge("👁 観戦中（秘匿）", "badge-info");
        updateSpectatorBadge(1);
      }
    },
    onSpectatorJoin(sc) {
      if (sessionMode === "host" && hostAuthState && sc && sc.open) {
        sc.send({
          type: "state_sync",
          state: ENG.getSpectatorSanitizedState(hostAuthState),
          spectatorCount: NET.getSpectatorCount()
        });
      }
    },
    onSpectatorCount(count) {
      updateSpectatorBadge(count);
      if (sessionMode === "host" && hostAuthState) {
        NET.send({ type: "spectator_count", spectatorCount: count });
        NET.sendSpectators({ type: "spectator_count", spectatorCount: count });
      }
    },
    onMessage(msg, fromIdx = 1) {
      if (!msg || !msg.type) return;
      if (sessionMode === "host") {
        const guestSeat = Number.isInteger(fromIdx) && fromIdx >= 1 ? fromIdx : 1;
        if (msg.type === "hello" && hostAuthState) {
          if (
            !!msg.verifyMode !== !!hostAuthState.settings.verifyMode ||
            !!msg.freeDeckMode !== !!hostAuthState.settings.freeDeckMode ||
            !!msg.draftBattleMode !== !!hostAuthState.settings.draftBattleMode ||
            !!msg.lawlessMode !== !!hostAuthState.settings.lawlessMode ||
            (Number(msg.playerCount) || 2) !== (hostAuthState.settings.playerCount || 2)
          ) {
            NET.sendTo(guestSeat, {
              type: "reject",
              message: "モードまたは人数が一致しません！（人数とモードを揃えて接続してください）"
            });
            setLobbyStatus("モード/人数不一致の相手からの接続を拒否しました。", "error");
            return;
          }
          if (hostAuthState.players[guestSeat]) {
            hostAuthState.players[guestSeat].name = (msg.name || `ゲスト${guestSeat}`).slice(0, 24);
          }
          broadcastState();
        } else if (msg.type === "intent") {
          handleIntent(guestSeat, msg.intent);
        }
      } else if (sessionMode === "guest" || sessionMode === "spectator") {
        if (msg.type === "reject") {
          alert(msg.message || "接続が拒否されました。");
          NET.cleanup();
          sessionMode = "none";
          viewState = null;
          setLobbyStatus(msg.message || "接続が拒否されました。", "error");
          setConnBadge("オフライン", "badge-idle");
          updateSpectatorBadge(0);
          showScreen("lobby");
        } else if (msg.type === "state_sync") {
          if (typeof msg.spectatorCount === "number") updateSpectatorBadge(msg.spectatorCount);
          viewState = msg.state;
          render();
        } else if (msg.type === "spectator_count") {
          updateSpectatorBadge(msg.spectatorCount);
        } else if (msg.type === "match_replay") {
          if (AI && AI.importExternalReplay && msg.match) {
            AI.importExternalReplay(msg.match);
            updateReplayStatsUi();
          }
        } else if (msg.type === "error") {
          alert(msg.message);
        }
      }
    },
    onDisconnect() {
      setConnBadge("切断", "badge-err");
    },
    onRandomMatchState(info) {
      updateRandomMatchUi(info);
    }
  });

  // --- Rendering ---

  function getActiveSetupPlayerIdx() {
    return sessionMode === "local" ? localSetupTab : myPlayerIdx;
  }

  function getActiveControlPlayerIdx() {
    if (!viewState) return 0;
    if (sessionMode === "local") {
      if (localViewMode === "p0") return 0;
      if (localViewMode === "p1") return 1;
      if (localViewMode === "p2" && viewState.players.length >= 3) return 2;
      return viewState.activePlayer;
    }
    return myPlayerIdx;
  }

  function renderViewSwitcher() {
    const show = sessionMode === "local" && !npcConfig.enabled && viewState && viewState.phase !== "setup";
    $("view-switcher").classList.toggle("hidden", !show);
    const is3P = !!(viewState && viewState.players && viewState.players.length === 3);
    $("btn-view-p2").classList.toggle("hidden", !is3P);
    const isVerify = !!(viewState && viewState.settings && viewState.settings.verifyMode);
    const isFree = !!(viewState && viewState.settings && viewState.settings.freeDeckMode);
    const isDraft = !!(viewState && viewState.settings && viewState.settings.draftBattleMode);
    const isLawless = !!(viewState && viewState.settings && viewState.settings.lawlessMode);
    const badge = $("verify-badge");
    const p3Tag = is3P ? "・3人戦" : "";
    if (isVerify) {
      badge.textContent = `🧪 検証モード${p3Tag}`;
      badge.classList.remove("hidden");
    } else if (isLawless) {
      badge.textContent = "🔥 無法モード・3人戦";
      badge.classList.remove("hidden");
    } else if (isFree) {
      badge.textContent = `🃏 自由編成${p3Tag}`;
      badge.classList.remove("hidden");
    } else if (isDraft) {
      badge.textContent = `🎯 ドラフト戦闘${p3Tag}`;
      badge.classList.remove("hidden");
    } else if (is3P) {
      badge.textContent = "👥 3人対戦";
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
    $("btn-open-ct-modal").classList.toggle("hidden", !(isVerify && sessionMode !== "spectator" && viewState && viewState.phase === "battle"));
    $("btn-battle-deck-save").classList.toggle("hidden", !(sessionMode !== "spectator" && viewState && viewState.phase !== "setup"));
    if (!show) return;
    $("btn-view-auto").className = `btn btn-sm ${localViewMode === "auto" ? "btn-primary" : "btn-secondary"}`;
    $("btn-view-p0").className = `btn btn-sm ${localViewMode === "p0" ? "btn-primary" : "btn-secondary"}`;
    $("btn-view-p1").className = `btn btn-sm ${localViewMode === "p1" ? "btn-primary" : "btn-secondary"}`;
    $("btn-view-p2").className = `btn btn-sm ${localViewMode === "p2" ? "btn-primary" : "btn-secondary"}`;
  }

  function render() {
    renderViewSwitcher();
    if (!viewState) {
      showScreen("lobby");
      return;
    }
    if (viewState.phase === "setup") {
      showScreen("setup");
      renderSetup();
    } else {
      showScreen("battle");
      renderBattle();
    }
  }

  function renderSetup() {
    const isSpectator = sessionMode === "spectator";
    $("setup-spectator-wait").classList.toggle("hidden", !isSpectator);
    $("setup-player-grid").classList.toggle("hidden", isSpectator);

    const is3P = viewState.players.length === 3;
    const p0 = viewState.players[0];
    const p1 = viewState.players[1];
    const p2 = viewState.players[2] || null;
    $("p0-ready-pill").textContent = `${p0.name}: ${p0.ready ? "準備完了！" : "準備中"}`;
    $("p0-ready-pill").className = `badge ${p0.ready ? "badge-ok" : "badge-idle"}`;
    $("p1-ready-pill").textContent = `${p1.name}: ${p1.ready ? "準備完了！" : "準備中"}`;
    $("p1-ready-pill").className = `badge ${p1.ready ? "badge-ok" : "badge-idle"}`;
    $("p2-ready-pill").classList.toggle("hidden", !is3P);
    if (is3P && p2) {
      $("p2-ready-pill").textContent = `${p2.name}: ${p2.ready ? "準備完了！" : "準備中"}`;
      $("p2-ready-pill").className = `badge ${p2.ready ? "badge-ok" : "badge-idle"}`;
    }
    if (isSpectator) {
      $("local-setup-switcher").classList.add("hidden");
      return;
    }

    const pIdx = getActiveSetupPlayerIdx();
    const p = viewState.players[pIdx];

    $("local-setup-switcher").classList.toggle("hidden", sessionMode !== "local" || npcConfig.enabled);
    $("btn-setup-p2").classList.toggle("hidden", !is3P);
    if (sessionMode === "local") {
      $("btn-setup-p0").className = `btn btn-sm ${localSetupTab === 0 ? "btn-primary" : "btn-secondary"}`;
      $("btn-setup-p1").className = `btn btn-sm ${localSetupTab === 1 ? "btn-primary" : "btn-secondary"}`;
      $("btn-setup-p2").className = `btn btn-sm ${localSetupTab === 2 ? "btn-primary" : "btn-secondary"}`;
    }

    // Jobs (verifyOnly jobs are shown exclusively in Verification Mode!)
    const isVerify = !!(viewState.settings && viewState.settings.verifyMode);
    const jobList = $("job-list");
    jobList.innerHTML = "";
    for (const job of DATA.JOBS) {
      if (job.verifyOnly && !isVerify) continue;
      const card = document.createElement("div");
      card.className = `job-card ${p.jobId === job.id ? "selected" : ""}`;
      const initNames = job.initialSkills.map((id) => DATA.getSkill(id)?.name || id).join(" / ");
      card.innerHTML = `
        <div class="job-head">
          <span class="job-name">${job.icon} ${job.name}</span>
          <span class="job-weapon">${job.weapon}</span>
        </div>
        <div class="job-stats mono">
          <span>体力:${job.hp}</span>
          <span>攻撃力:${job.normalHits > 1 ? job.atk + "×" + job.normalHits : job.atk}</span>
          <span>防御力:${job.def}</span>
          <span>速度:${job.spd}</span>
          <span>確定率:${job.acc}%</span>
          <span>マナ:${job.mana}</span>
        </div>
        <div class="job-passive"><strong>${job.passiveName}:</strong> ${job.passiveDesc}</div>
        <div class="job-inits">初期スキル: ${initNames}</div>
      `;
      card.addEventListener("click", () => {
        if (p.ready) return;
        selectedMulligan.clear();
        handleIntent(pIdx, { kind: "select_job", jobId: job.id });
      });
      jobList.appendChild(card);
    }

    // Drafted Skills
    const isFree = !!(viewState.settings && viewState.settings.freeDeckMode);
    const isDraftBattle = !!(viewState.settings && viewState.settings.draftBattleMode);
    const isLawless = !!(viewState.settings && viewState.settings.lawlessMode);
    const isCustomDraft = isVerify || isFree || isLawless;
    const maxDraft = (isVerify || isLawless) ? 10 : 5;
    $("normal-draft-header").classList.toggle("hidden", isCustomDraft || isDraftBattle);
    $("normal-draft-hint").classList.toggle("hidden", isCustomDraft || isDraftBattle);
    $("verify-draft-header").classList.toggle("hidden", !isCustomDraft);
    $("verify-picker-box").classList.toggle("hidden", !isCustomDraft);
    $("draft-battle-box").classList.toggle("hidden", !isDraftBattle);
    $("draft-skill-list").classList.toggle("hidden", isDraftBattle);
    if (isCustomDraft) {
      $("custom-draft-title").textContent = isVerify
        ? `2. 🧪 スキル自由編成（${p.draftSkillIds.length}/10枚）`
        : isLawless
          ? `2. 🔥 無法モード編成（${p.draftSkillIds.length}/10枚・初期スキル以外）`
          : `2. 🃏 スキル自由編成（${p.draftSkillIds.length}/5枚・初期スキル以外）`;
      $("btn-verify-random5").textContent = isLawless ? "🎲 ランダム10枚" : "🎲 ランダム5枚";
    }

    if (isDraftBattle) {
      renderDraftBattlePool();
    }

    $("mulligan-left").textContent = String(p.mulligansLeft);
    const draftList = $("draft-skill-list");
    draftList.innerHTML = "";

    if (!isDraftBattle) {
      if (p.draftSkillIds.length === 0) {
        draftList.innerHTML = `<div class="muted small">${isCustomDraft ? `下の一覧から好きなスキルを追加してください（最大${maxDraft}枚）。` : "← まず役職を選ぶとランダムに5枚のスキルが配られます。"}</div>`;
      } else {
        p.draftSkillIds.forEach((sid, idx) => {
          const def = DATA.getSkill(sid);
          if (!def) return;
          const el = document.createElement("div");
          el.className = `draft-card ${!isCustomDraft && selectedMulligan.has(idx) ? "selected-mulligan" : ""}`;
          const costText = def.costLabel ? `マナ:${def.costLabel}` : `マナ:${def.cost}`;
          el.innerHTML = `
            <div class="skill-head">
              <span class="skill-title">${def.no} ${def.name}</span>
              <div class="skill-meta">
                <span class="pill pill-cost">${costText}</span>
                ${def.cd > 0 ? `<span class="pill pill-cd">CT:${def.cd}</span>` : ""}
                ${def.tags.map((t) => `<span class="pill pill-tag">${t}</span>`).join("")}
                ${isCustomDraft ? `<span class="pill pill-exile">✕ 削除</span>` : ""}
              </div>
            </div>
            <div class="skill-desc">${def.desc}</div>
          `;
          el.addEventListener("click", () => {
            if (p.ready) return;
            if (isCustomDraft) {
              const next = p.draftSkillIds.filter((_, i) => i !== idx);
              handleIntent(pIdx, { kind: "set_draft_skills", skillIds: next });
              return;
            }
            if (p.mulligansLeft <= 0) return;
            if (selectedMulligan.has(idx)) selectedMulligan.delete(idx);
            else selectedMulligan.add(idx);
            renderSetup();
          });
          draftList.appendChild(el);
        });
      }
    }

    if (isCustomDraft) {
      renderVerifyPicker(pIdx, p);
    }

    $("btn-mulligan").disabled = p.ready || p.mulligansLeft <= 0 || selectedMulligan.size === 0;
    const readyBtn = $("btn-ready");
    readyBtn.textContent = p.ready ? "準備完了をキャンセル" : "準備完了！";
    readyBtn.className = `btn btn-lg full ${p.ready ? "btn-secondary" : "btn-primary"}`;
    readyBtn.disabled = !p.jobId || (isDraftBattle && p.draftSkillIds.length < 5);
  }

  function renderDraftBattlePool() {
    const is3P = viewState.players.length === 3;
    const poolSize = (viewState.draftPool || []).length || (is3P ? 30 : 20);
    $("draft-battle-title").textContent = `2. 🎯 ドラフト戦闘（${poolSize}枚から順番に5枚選択）`;
    $("draft-picked-summary").classList.toggle("summary-3p", is3P);
    $("draft-p2-col").classList.toggle("hidden", !is3P);

    const p0 = viewState.players[0];
    const p1 = viewState.players[1];
    const p2 = viewState.players[2] || null;
    const pickerIdx = viewState.draftPicker;
    const isLocal = sessionMode === "local";
    const canIPick = pickerIdx !== -1 && (isLocal || pickerIdx === myPlayerIdx);

    const banner = $("draft-turn-banner");
    if (pickerIdx === -1) {
      banner.className = "draft-turn-banner done";
      banner.textContent = "✅ ドラフト完了！全員5枚選択済み — 役職を選んで「準備完了！」を押してください";
    } else if (canIPick) {
      banner.className = "draft-turn-banner";
      banner.textContent = `🎯 【${viewState.players[pickerIdx].name}】の選択ターン！下の${poolSize}枚から1枚選んでください（${viewState.players[pickerIdx].draftSkillIds.length}/5枚）`;
    } else {
      banner.className = "draft-turn-banner waiting";
      banner.textContent = `⏳ 【${viewState.players[pickerIdx].name}】がスキルを選択中です...`;
    }

    $("draft-p0-label").textContent = `${p0.name} (${p0.draftSkillIds.length}/5)`;
    $("draft-p1-label").textContent = `${p1.name} (${p1.draftSkillIds.length}/5)`;
    const renderPicks = (el, ids) => {
      el.innerHTML = ids.length === 0
        ? `<span class="muted small">未選択</span>`
        : ids.map((id) => {
            const d = DATA.getSkill(id);
            return `<span class="pill pill-tag">${escapeHtml(d ? `${d.no} ${d.name}` : id)}</span>`;
          }).join("");
    };
    renderPicks($("draft-p0-picks"), p0.draftSkillIds);
    renderPicks($("draft-p1-picks"), p1.draftSkillIds);
    if (is3P && p2) {
      $("draft-p2-label").textContent = `${p2.name} (${p2.draftSkillIds.length}/5)`;
      renderPicks($("draft-p2-picks"), p2.draftSkillIds);
    }

    const grid = $("draft-pool-grid");
    grid.innerHTML = "";
    for (const entry of (viewState.draftPool || [])) {
      const def = DATA.getSkill(entry.skillId);
      if (!def) continue;
      const picked = entry.pickedBy !== null;
      const card = document.createElement("div");
      card.className = `draft-pool-card ${picked ? `picked picked-p${entry.pickedBy}` : (!canIPick ? "locked" : "")}`;
      const costText = def.costLabel ? `マナ:${def.costLabel}` : `マナ:${def.cost}`;
      const pickedBadge = picked
        ? `<span class="pill ${entry.pickedBy === 0 ? "pill-cost" : "pill-cd"}">${escapeHtml(viewState.players[entry.pickedBy].name)}選択</span>`
        : "";
      card.innerHTML = `
        <div class="skill-head">
          <span class="skill-title">${escapeHtml(def.no)} ${escapeHtml(def.name)}</span>
          <div class="skill-meta">
            <span class="pill pill-cost">${escapeHtml(costText)}</span>
            ${def.cd > 0 ? `<span class="pill pill-cd">CT:${def.cd}</span>` : ""}
            ${def.tags.map((t) => `<span class="pill pill-tag">${escapeHtml(t)}</span>`).join("")}
            ${pickedBadge}
          </div>
        </div>
        <div class="skill-desc">${escapeHtml(def.desc)}</div>
      `;
      if (!picked && canIPick) {
        card.addEventListener("click", () => {
          handleIntent(pickerIdx, { kind: "pick_draft_skill", skillId: entry.skillId });
        });
      }
      grid.appendChild(card);
    }
  }

  function renderVerifyPicker(pIdx, p) {
    const isVerify = !!(viewState && viewState.settings && viewState.settings.verifyMode);
    const isLawless = !!(viewState && viewState.settings && viewState.settings.lawlessMode) && !isVerify;
    const isFree = !!(viewState && viewState.settings && viewState.settings.freeDeckMode) && !isVerify;
    const isUniquePool = isFree || isLawless;
    const maxDraft = (isVerify || isLawless) ? 10 : 5;
    const q = ($("verify-picker-search").value || "").trim().toLowerCase();
    const pool = DATA.getPoolSkills().filter((s) => {
      if (isUniquePool && s.id === "064") return false;
      if (!q) return true;
      return `${s.no} ${s.name} ${s.desc} ${(s.tags || []).join(" ")}`.toLowerCase().includes(q);
    });
    const list = $("verify-picker-list");
    list.innerHTML = "";
    for (const s of pool) {
      const row = document.createElement("div");
      row.className = "picker-row";
      const already = p.draftSkillIds.includes(s.id);
      const disabled = p.ready || p.draftSkillIds.length >= maxDraft || (isUniquePool && already);
      row.innerHTML = `
        <div class="picker-info">
          <div class="picker-name">${escapeHtml(s.no)} ${escapeHtml(s.name)}</div>
          <div class="picker-desc">${escapeHtml(s.desc)}</div>
        </div>
        <button type="button" class="btn btn-sm ${already ? "btn-ghost" : "btn-primary"}" ${disabled ? "disabled" : ""}>${isUniquePool && already ? "選択済" : "+ 追加"}</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        if (disabled) return;
        handleIntent(pIdx, { kind: "set_draft_skills", skillIds: [...p.draftSkillIds, s.id] });
      });
      list.appendChild(row);
    }
  }

  function renderHudCard(el, p, opp, isActive, isSelf) {
    const job = p.jobId && p.jobId !== "HIDDEN" ? DATA.getJob(p.jobId) : null;
    const eff = ENG.getEffectiveStats(p);
    const finalAcc = ENG.calcFinalAccuracy(p, opp);
    const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));

    const tags = [];
    if (p.activeLockonStacks > 0) tags.push(`🎯 ロックオン(+${p.activeLockonStacks * 50}%)`);
    if (p.activeArcherCharge) tags.push("🏹 弦引き(+4)");
    if (p.scytheActive) tags.push("🩸 大鎌装備中");
    if (p.godsWarriorActive) tags.push("⚔️ 大剣装備中");
    if (p.dragonSlayerActive) tags.push(`🐉 大斧槍装備中${p.dragonSlayerNormalCd > 0 ? `(通常CT:${p.dragonSlayerNormalCd})` : ""}`);
    if (p.dragonSlayerActive && p.dragonSlayerStrikeReady) tags.push("🐉 龍殺し発動可");
    if (p.phantomTwinActive) tags.push("⚔️ 双剣装備中");
    if (p.coldSleepTurns > 0) tags.push(`🧊 コールドスリープ(残${p.coldSleepTurns})`);
    if (p.iceMeltingStacks > 0) tags.push(`🔥❄️ アイスメルティング×${p.iceMeltingStacks}`);
    if (p.drawnSlots && p.drawnSlots.some((s) => s.skillId === "084" && !s.exiled)) tags.push("🚩 独裁政治");
    if (p.thousandWingsTurns > 0) tags.push(`🪶 千星を漕ぐ翼(速度+${p.thousandWingsSpd})`);
    if (p.extraTurnQueued > 0) tags.push(`⏳ 追加ターン×${p.extraTurnQueued}`);
    if (p.dragonDescentStacks > 0) tags.push(`🐉 龍臨${p.dragonDescentStacks > 1 ? "×" + p.dragonDescentStacks : ""}`);
    if (p.muramasaStacks > 0) tags.push(`⚔️ ムラマサ×${p.muramasaStacks}`);
    if (p.accelStacks > 0) tags.push(`💨 加速×${p.accelStacks}`);
    if (p.starWingTurns > 0) tags.push(`🌌 星を呑む翼(残${p.starWingTurns}T)`);
    if (p.starWingStoredDmg > 0) tags.push(`🌌 吸収還元待機(+${Math.ceil(p.starWingStoredDmg * 0.5)})`);
    if (p.cosmicReady) tags.push("🌌 コズミック準備完了");
    else if (p.cosmicTurns > 0) tags.push(`🌌 コズミック(残${p.cosmicTurns})`);
    if (p.frankensteinActiveTurns > 0) tags.push(`⚡ 復活中(残${p.frankensteinActiveTurns})`);
    else if (p.frankensteinWatchTurns > 0) tags.push(`⚡ フランケン(残${p.frankensteinWatchTurns})`);
    if (p.warriorDefDebuffTurns > 0) tags.push(`🪓 防御力-6(残${p.warriorDefDebuffTurns})`);
    if (p.goldRushTurns > 0) tags.push(`💰 ゴールドラッシュ(残${p.goldRushTurns})`);
    if (p.inciteTurns > 0) tags.push(`🔥 扇動(残${p.inciteTurns})`);
    if (p.propagandaTurns > 0) tags.push(`📢 プロパガンダ(残${p.propagandaTurns})`);
    if (p.gravityTurns > 0) tags.push(`🪐 万有引力(残${p.gravityTurns})`);
    if (p.meditationTurns > 0) tags.push(`🧘 瞑想(残${p.meditationTurns})`);
    if (p.blazingFlameBuffTurns > 0) tags.push(`🔥 烈火強化(残${p.blazingFlameBuffTurns})`);
    if (p.blazingFlameDebuffTurns > 0) tags.push(`🔥 烈火弱体(残${p.blazingFlameDebuffTurns})`);
    if (p.blindTurns > 0) tags.push(`🌑 失明(残${p.blindTurns})`);
    if (p.kickAccDebuffTurns > 0) tags.push(`🦵 確定率-10%(残${p.kickAccDebuffTurns})`);
    if (p.chargedTurns > 0) tags.push(`⚡ 帯電(被ダメ+5・残${p.chargedTurns})`);
    if (p.koraTransferPending) tags.push(`⚡ 劫羅来雷待機`);
    if (p.lightningTurns > 0) tags.push(`⚡ 稲妻(残${p.lightningTurns})`);
    if (p.interstellarTurns > 0 || p.interstellarSpdTurns > 0) {
      const parts = [];
      if (p.interstellarSpdTurns > 0) parts.push(`速度0・残${p.interstellarSpdTurns}`);
      if (p.interstellarTurns > 0) parts.push(`CT停止・残${p.interstellarTurns}`);
      tags.push(`🌌 インターステラー(${parts.join("/")})`);
    }
    if (p.shieldSpikeBonus > 0) tags.push(`🛡️⚡ 次攻撃+${p.shieldSpikeBonus}`);
    if (p.solarEclipseTurns > 0) tags.push(`🌑 日蝕(速度-${p.solarEclipseSpdPenalty}・残${p.solarEclipseTurns})`);
    if (p.greatMistakeTurns > 0) tags.push(`🩸 大いなる過ち(残${p.greatMistakeTurns})`);
    if (p.abyssalLightRegenTurns > 0) tags.push(`🌟 神淵再生(残${p.abyssalLightRegenTurns})`);
    if (p.manaBlockTurns > 0) tags.push(`🚫 マナ獲得不能(残${p.manaBlockTurns})`);
    if (p.shineWaveTurns > 0) tags.push(`🌊 シャインウェーブ(残${p.shineWaveTurns})`);
    if (p.strangeDrinkDeathTurns > 0) tags.push(`☠️ 飲料ペナ(残${p.strangeDrinkDeathTurns})`);
    if (p.backfireFieldTurns > 0) tags.push(`🔥 背炎の陣(残${p.backfireFieldTurns})`);
    if (p.flying) tags.push(`🦅 飛翔(通常攻撃回避)`);
    if (p.usedSacredPrayerLastRoll) tags.push(`🙏 祈り連携待機`);
    if (p.silenceTurns > 0) tags.push(`🔇 静寂(残${p.silenceTurns})`);
    if (p.lordOfSilenceTurns > 0) tags.push(`👑 静寂の諸王(残${p.lordOfSilenceTurns})`);
    if (p.emperorGuardActive) tags.push(`🛡️ 近衛装備(ATK6/SPD+15)`);
    if (p.emperorShieldGuardActive) tags.push(`🛡️ 盾ガード(-80%)`);
    if (p.parryReflectActive) tags.push(`🛡️⚔️ 弾き(攻撃反射)`);
    if (p.meltdownStacks > 0) tags.push(`☢️ メルトダウン${p.meltdownStacks > 1 ? "×" + p.meltdownStacks : ""}`);
    if (p.activeMoonlight) tags.push(`🌙 月光(ATK×1.3)`);
    if (p.windToFlowerTurns > 0) tags.push(`🌸 華には風と(速度-30%/被ダメ+30%・残${p.windToFlowerTurns})`);
    if (p.cloudsToMoonTurns > 0) tags.push(`☁️ 月には叢雲(与ダメ-30%・残${p.cloudsToMoonTurns})`);
    if (p.imprisonerDefDebuffTurns > 0) tags.push(`🖌️ 防御-1(残${p.imprisonerDefDebuffTurns})`);
    if (p.strangeDrinkBuffTurns > 0) tags.push(`🧪 全ステ2倍(残${p.strangeDrinkBuffTurns})`);
    if (p.resurrectionStacks > 0) tags.push(`🔥 リザレクション×${p.resurrectionStacks}`);
    if (p.revivalDanceActive) tags.push(`💃 復活の舞(ATK×1.8/DEF+3/SPD+50)`);
    if (p.fujiDeathBonusActive) tags.push(`🗻 富士(次相手T死亡で+2)`);
    if (p.bleedGauge > 0) tags.push(`🩸 出血(${p.bleedGauge}/100)`);
    if (p.fatalStanceActive) tags.push(`⚔️ 致命の構え(SPD+30/DEF+1・反撃)`);
    if (p.healBlockTurns > 0) tags.push(`💀 回復無効(残${p.healBlockTurns})`);
    if (p.purityImmuneTurns > 0) tags.push(`🕊️ 聖潔(残${p.purityImmuneTurns})`);
    if (p.freeWillTurns > 0) tags.push(`🛡️ 自由意志(残${p.freeWillTurns})`);
    if (p.nonEuclideanTurns > 0) tags.push(`📐 非ユークリッド(残${p.nonEuclideanTurns})`);
    if (p.hellGateStacks > 0) tags.push(`🔥 地獄門${p.hellGateStacks > 1 ? "×" + p.hellGateStacks : ""}`);
    if (p.manaTimeConvertActive) tags.push("⏳ 魔刻変換");
    if (p.cursedBookStacks > 0) tags.push(`📕 呪われし書${p.cursedBookStacks > 1 ? "×" + p.cursedBookStacks : ""}`);
    if (p.nextSkillNegatedStacks > 0) tags.push(`🗡️ 次スキル無効×${p.nextSkillNegatedStacks}`);
    if (p.manaGainBonus > 0) tags.push(`💎 マナ+${p.manaGainBonus}`);
    if (p.rebirthStacks > 0) tags.push(`🕊️ 再誕×${p.rebirthStacks}`);
    if (p.flatDmgBonus > 0) tags.push(`⚡ 与ダメ+${p.flatDmgBonus}`);
    if (p.healNegateStacks > 0) tags.push(`🩸 出血×${p.healNegateStacks}`);
    const statLabelMap = { atk: "攻撃力", def: "防御力", spd: "速度", acc: "確定率" };
    for (const d of p.parrotDebuffs) {
      tags.push(`🦜 ${statLabelMap[d.stat] || d.stat}-${d.amount}(残${d.turns})`);
    }

    el.className = `status-card panel ${isActive ? "active-turn" : ""}`;
    el.innerHTML = `
      <div class="hud-top">
        <div>
          <div class="hud-name">${p.name} ${isSelf ? '<span class="badge badge-info">自分</span>' : '<span class="badge badge-idle">相手</span>'}</div>
          <div class="hud-job">${job ? `${job.icon} ${job.name}（${job.weapon}）` : "❓ 役職未公開"}</div>
        </div>
        <div class="turn-pill mono">Turn: ${p.turn}</div>
      </div>
      <div class="hp-bar-wrap">
        <div class="hp-bar-fill" style="width:${hpPct}%"></div>
        <div class="hp-bar-text mono">体力 ${p.hp} / ${p.maxHp}${p.shield > 0 ? ` (+🛡️${p.shield})` : ""}</div>
      </div>
      <div class="stat-grid-vertical mono">
        <span class="stat-chip mana">💧 マナ: ${viewState && viewState.settings && viewState.settings.verifyMode ? "∞" : p.mana}</span>
        <span class="stat-chip shield">🛡️ シールド: ${p.shield}</span>
        <span class="stat-chip">⚔️ 攻撃力: ${eff.atk}</span>
        <span class="stat-chip">🛡 防御力: ${eff.def}</span>
        <span class="stat-chip">💨 速度: ${eff.spd}</span>
        <span class="stat-chip">🎯 確定率: ${eff.acc}%</span>
        <span class="stat-chip final-acc">🎯 最終確定率: ${finalAcc}%</span>
      </div>
      ${tags.length ? `<div class="status-tags">${tags.map((t) => `<span class="status-tag">${t}</span>`).join("")}</div>` : ""}
    `;
  }

  function makeCooldownSvg(n) {
    return `
      <svg class="tcg-ct-svg" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M 32 10 A 22 22 0 1 1 13 21" fill="none" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round"/>
        <polygon points="10,13 20,16 14,25" fill="#e2e8f0"/>
        <text x="32" y="38" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800" font-family="Consolas, monospace">${n}</text>
      </svg>
    `;
  }

  function showTooltip(ev, html) {
    const tt = $("card-tooltip");
    tt.innerHTML = html;
    tt.classList.remove("hidden");
    positionTooltip(ev);
  }

  function positionTooltip(ev) {
    const tt = $("card-tooltip");
    if (tt.classList.contains("hidden")) return;
    const pad = 14;
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    const w = tt.offsetWidth || 280;
    const h = tt.offsetHeight || 120;
    if (x + w > window.innerWidth - 10) x = ev.clientX - w - pad;
    if (y + h > window.innerHeight - 10) y = ev.clientY - h - pad;
    tt.style.left = `${Math.max(8, x)}px`;
    tt.style.top = `${Math.max(8, y)}px`;
  }

  function hideTooltip() {
    $("card-tooltip").classList.add("hidden");
  }

  function renderBattle() {
    hideTooltip();
    const isSpectator = sessionMode === "spectator";
    const is3P = viewState.players.length === 3;
    const ctrlIdx = isSpectator ? 0 : getActiveControlPlayerIdx();
    const oppIdx = getSelectedTargetIdx(ctrlIdx);
    const actor = viewState.players[ctrlIdx];
    const opp = viewState.players[oppIdx];
    const isMyTurn = !isSpectator && viewState.phase === "battle" && viewState.activePlayer === ctrlIdx && actor.hp > 0;

    $("screen-battle").classList.toggle("mode-3p", is3P);
    $("opp-3p-split").classList.toggle("hidden", !is3P);
    $("opp-3p-tabs").classList.toggle("hidden", !is3P);

    if (is3P) {
      render3POpponents(ctrlIdx, oppIdx);
    }

    // Hide action controls & RP composer for spectators
    document.querySelector(".action-dock").classList.toggle("hidden", isSpectator);
    document.querySelector(".rp-inline").classList.toggle("hidden", isSpectator);
    $("btn-rematch").classList.toggle("hidden", isSpectator);

    // Victory Banner
    const vBanner = $("victory-banner");
    if (viewState.phase === "finished") {
      vBanner.classList.remove("hidden");
      if (viewState.winner === "draw") {
        $("victory-title").textContent = "🏆 引き分け！全員相打ち！";
      } else {
        $("victory-title").textContent = `🏆 【${viewState.players[viewState.winner].name}】の勝利！！`;
      }
    } else {
      vBanner.classList.add("hidden");
    }

    // HUDs (Left = Selected Opponent, Right = Self)
    renderHudCard($("hud-opp"), opp, actor, viewState.activePlayer === oppIdx && viewState.phase === "battle", false);
    renderHudCard($("hud-self"), actor, opp, viewState.activePlayer === ctrlIdx && viewState.phase === "battle", !isSpectator);

    // Turn Banner
    const banner = $("turn-banner");
    if (viewState.phase === "finished") {
      banner.className = "turn-banner waiting";
      banner.textContent = "戦闘終了";
    } else if (isSpectator) {
      const activeP = viewState.players[viewState.activePlayer];
      banner.className = "turn-banner";
      banner.textContent = `👁 秘匿観戦中 — 現在【${activeP.name}】のターン（Turn ${activeP.turn + 1}）`;
    } else if (isMyTurn && actor.bonusActionAvailable) {
      banner.className = "turn-banner instant";
      banner.textContent = `⚡ 【${actor.name}】［即効］発動中！もう1つ追加行動できます（Turn ${actor.turn + 1}）${is3P ? ` ｜ 🎯 対象: ${opp.name}` : ""}`;
    } else if (isMyTurn) {
      banner.className = "turn-banner";
      banner.textContent = `⚔️ 【${actor.name}】のターン（Turn ${actor.turn + 1}）${is3P ? `｜ 🎯 対象: ${opp.name}（相手クリックで切替）` : "— カードまたは通常攻撃を選択"}`;
    } else {
      banner.className = "turn-banner waiting";
      banner.textContent = `⏳ 【${viewState.players[viewState.activePlayer].name}】の行動を待っています...`;
    }

    // Basic Actions (Normal Attack + Active Trait Buttons side by side)
    const finalAcc = ENG.calcFinalAccuracy(actor, opp);
    const dsNormalLocked = actor.dragonSlayerActive && actor.dragonSlayerNormalCd > 0;
    const atkLocked = actor.blindTurns > 0 || actor.coldSleepTurns > 0 || dsNormalLocked || opp.hp <= 0;
    $("btn-normal-atk").firstChild.textContent = is3P ? `⚔️ ${opp.name}へ通常攻撃 ` : "⚔️ 通常攻撃発動 ";
    $("normal-acc-hint").textContent = actor.coldSleepTurns > 0 ? "睡眠中(不可)" : actor.blindTurns > 0 ? "失明中(不可)" : dsNormalLocked ? `通常CT(${actor.dragonSlayerNormalCd})` : `確定率 ${finalAcc}%`;
    $("btn-normal-atk").disabled = !isMyTurn || atkLocked;
    $("btn-wait").disabled = !isMyTurn;

    const archerBtn = $("btn-archer-draw");
    archerBtn.classList.toggle("hidden", actor.jobId !== "archer");
    archerBtn.disabled = !isMyTurn;

    const scytheBtn = $("btn-discard-scythe");
    scytheBtn.classList.toggle("hidden", !actor.scytheActive);
    scytheBtn.disabled = !isMyTurn;

    const gsBtn = $("btn-discard-greatsword");
    gsBtn.classList.toggle("hidden", !actor.godsWarriorActive);
    gsBtn.disabled = !isMyTurn;

    const dsBtn = $("btn-dragon-slayer-strike");
    dsBtn.classList.toggle("hidden", !(actor.dragonSlayerActive && actor.dragonSlayerStrikeReady));
    dsBtn.disabled = !isMyTurn;

    // Update mobile compact HP strip
    const mOpp = $("m-strip-opp");
    const mSelf = $("m-strip-self");
    const mTurn = $("m-strip-turn");
    if (mOpp && opp) {
      mOpp.textContent = `🎯 ${opp.name} ${opp.hp}/${opp.maxHp}${opp.shield > 0 ? `🛡️${opp.shield}` : ""}`;
    }
    if (mSelf && actor) {
      mSelf.textContent = `👤 ${actor.name} ${actor.hp}/${actor.maxHp}${actor.shield > 0 ? `🛡️${actor.shield}` : ""}`;
    }
    if (mTurn) {
      mTurn.textContent = isMyTurn ? "⚡ 自分の番" : `⏳ ${viewState.players[viewState.activePlayer]?.name || "相手"}`;
    }

    // Top Row: Opponent (or P2) Cards
    renderOpponentCardRow($("opp-initial-cards"), [...opp.initialSlots].reverse());
    renderOpponentCardRow($("opp-drawn-cards"), [...opp.drawnSlots].reverse());

    // Bottom Row: Self (or P1 in secret spectator mode) Cards
    if (isSpectator) {
      renderOpponentCardRow($("self-drawn-cards"), actor.drawnSlots);
      renderOpponentCardRow($("self-initial-cards"), actor.initialSlots);
    } else {
      renderSelfCardRow($("self-drawn-cards"), actor.drawnSlots, ctrlIdx, isMyTurn);
      renderSelfCardRow($("self-initial-cards"), actor.initialSlots, ctrlIdx, isMyTurn);
    }

    // RP Log Feed
    renderLogFeed();
    if (!$("modal-verify-ct").classList.contains("hidden")) {
      renderCtEditor();
      renderBattleSkillEditor();
      renderBattleJobEditor();
    }
  }

  let verifyJobTarget = "self"; // "self" | "opp"

  function renderBattleJobEditor() {
    if (!viewState || !viewState.settings || !viewState.settings.verifyMode) return;
    const ctrlIdx = getActiveControlPlayerIdx();
    const canEditOpp = sessionMode === "local";
    if (!canEditOpp) verifyJobTarget = "self";
    $("btn-vjob-opp").classList.toggle("hidden", !canEditOpp);
    $("btn-vjob-self").className = `btn btn-sm ${verifyJobTarget === "self" ? "btn-primary" : "btn-secondary"}`;
    $("btn-vjob-opp").className = `btn btn-sm ${verifyJobTarget === "opp" ? "btn-primary" : "btn-secondary"}`;

    const targetIdx = verifyJobTarget === "opp" ? 1 - ctrlIdx : ctrlIdx;
    const targetPlayer = viewState.players[targetIdx];
    const list = $("battle-job-picker");
    list.innerHTML = "";

    for (const job of DATA.JOBS) {
      const row = document.createElement("div");
      row.className = "picker-row";
      const isCur = targetPlayer.jobId === job.id;
      row.innerHTML = `
        <div class="picker-info">
          <div class="picker-name">${job.icon} ${escapeHtml(job.name)}（${escapeHtml(job.weapon)}）</div>
          <div class="picker-desc">体力:${job.hp} 攻撃:${job.normalHits > 1 ? job.atk + "×" + job.normalHits : job.atk} 防御:${job.def} 速度:${job.spd} 確定:${job.acc}% — ${escapeHtml(job.passiveDesc)}</div>
        </div>
        <button type="button" class="btn btn-sm ${isCur ? "btn-ghost" : "btn-primary"}" ${isCur ? "disabled" : ""}>${isCur ? "選択中" : "変更"}</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        if (isCur) return;
        handleIntent(ctrlIdx, { kind: "change_battle_job", targetIdx, jobId: job.id });
      });
      list.appendChild(row);
    }
  }

  function renderBattleSkillEditor() {
    if (!viewState || !viewState.settings || !viewState.settings.verifyMode) return;
    const ctrlIdx = getActiveControlPlayerIdx();
    const p = viewState.players[ctrlIdx];

    const curBox = $("battle-skill-current");
    curBox.innerHTML = "";
    if (p.drawnSlots.length === 0) {
      curBox.innerHTML = `<span class="muted small">所持スキルなし（下から追加してください）</span>`;
    } else {
      p.drawnSlots.forEach((sl, idx) => {
        const def = DATA.getSkill(sl.skillId);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-sm btn-secondary";
        btn.textContent = `${def ? def.no + " " + def.name : sl.skillId} ✕`;
        btn.addEventListener("click", () => {
          handleIntent(ctrlIdx, { kind: "remove_battle_skill", targetIdx: ctrlIdx, slotIndex: idx });
        });
        curBox.appendChild(btn);
      });
    }

    const q = ($("battle-skill-search").value || "").trim().toLowerCase();
    const pool = [...DATA.getPoolSkills(), ...DATA.INITIAL_SKILLS].filter((s) => {
      if (!q) return true;
      return `${s.no} ${s.name} ${s.desc} ${(s.tags || []).join(" ")}`.toLowerCase().includes(q);
    });
    const list = $("battle-skill-picker");
    list.innerHTML = "";
    for (const s of pool) {
      const row = document.createElement("div");
      row.className = "picker-row";
      row.innerHTML = `
        <div class="picker-info">
          <div class="picker-name">${escapeHtml(s.no)} ${escapeHtml(s.name)}</div>
          <div class="picker-desc">${escapeHtml(s.desc)}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" ${p.drawnSlots.length >= 10 ? "disabled" : ""}>+ 追加</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        if (p.drawnSlots.length >= 10) return;
        handleIntent(ctrlIdx, { kind: "add_battle_skill", targetIdx: ctrlIdx, skillId: s.id });
      });
      list.appendChild(row);
    }
  }

  function renderCtEditor() {
    if (!viewState || !viewState.settings || !viewState.settings.verifyMode) return;
    const ctrlIdx = getActiveControlPlayerIdx();
    const p = viewState.players[ctrlIdx];
    const box = $("ct-editor-list");
    box.innerHTML = "";

    const renderGroup = (title, slots, isInitial) => {
      const h = document.createElement("div");
      h.className = "muted small";
      h.style.margin = "4px 0 2px";
      h.textContent = title;
      box.appendChild(h);

      for (const sl of slots) {
        const def = DATA.getSkill(sl.skillId);
        if (!def) continue;
        const row = document.createElement("div");
        row.className = "ct-row";
        row.innerHTML = `
          <div>
            <div class="ct-row-name">${escapeHtml(def.no)} ${escapeHtml(def.name)}${sl.exiled ? " [除外]" : ""}</div>
          </div>
          <div class="ct-controls mono">
            <button type="button" class="btn btn-sm btn-secondary" data-delta="-1">-1</button>
            <span class="ct-val">CT:${sl.cdRemaining}</span>
            <button type="button" class="btn btn-sm btn-secondary" data-delta="1">+1</button>
            <button type="button" class="btn btn-sm btn-ghost" data-reset="1">0</button>
          </div>
        `;
        row.querySelector('[data-delta="-1"]').addEventListener("click", () => {
          handleIntent(ctrlIdx, { kind: "set_slot_ct", targetIdx: ctrlIdx, skillId: sl.skillId, isInitial, newCt: Math.max(0, sl.cdRemaining - 1) });
        });
        row.querySelector('[data-delta="1"]').addEventListener("click", () => {
          handleIntent(ctrlIdx, { kind: "set_slot_ct", targetIdx: ctrlIdx, skillId: sl.skillId, isInitial, newCt: sl.cdRemaining + 1 });
        });
        row.querySelector('[data-reset="1"]').addEventListener("click", () => {
          handleIntent(ctrlIdx, { kind: "set_slot_ct", targetIdx: ctrlIdx, skillId: sl.skillId, isInitial, newCt: 0 });
        });
        box.appendChild(row);
      }
    };

    renderGroup(`${p.name} の初期スキル`, p.initialSlots, true);
    renderGroup(`${p.name} の所持スキル`, p.drawnSlots, false);
  }

  function buildSkillTooltipHtml(def, slot, cost, lockReason, extraNote) {
    return `
      <div class="tt-title">${def.no !== "初期" ? def.no + " " : ""}${escapeHtml(def.name)}</div>
      <div class="tt-meta">
        <span class="pill pill-cost">マナ:${cost}</span>
        ${slot.cdRemaining > 0 ? `<span class="pill pill-cd">残CT:${slot.cdRemaining}</span>` : def.cd > 0 ? `<span class="pill pill-tag">CT:${def.cd}</span>` : ""}
        ${def.tags.map((t) => `<span class="pill pill-tag">${escapeHtml(t)}</span>`).join("")}
        ${slot.exiled ? `<span class="pill pill-exile">除外</span>` : ""}
      </div>
      <div class="tt-desc">${escapeHtml(def.desc)}${extraNote ? escapeHtml(extraNote) : ""}</div>
      ${lockReason ? `<div class="tt-lock">⚠ ${escapeHtml(lockReason)}</div>` : ""}
    `;
  }

  let skillInfoAction = null;

  function openSkillInfoModal(def, slot, cost, lockReason, extraNote, onUseCallback) {
    hideTooltip();
    $("skill-info-title").textContent = `${def.no !== "初期" ? def.no + " " : ""}${def.name}`;
    $("skill-info-meta").innerHTML = `
      <span class="pill pill-cost">マナ:${cost}</span>
      ${slot.cdRemaining > 0 ? `<span class="pill pill-cd">残CT:${slot.cdRemaining}</span>` : def.cd > 0 ? `<span class="pill pill-tag">CT:${def.cd}</span>` : ""}
      ${def.tags.map((t) => `<span class="pill pill-tag">${escapeHtml(t)}</span>`).join("")}
      ${slot.exiled ? `<span class="pill pill-exile">除外</span>` : ""}
    `;
    $("skill-info-desc").textContent = `${def.desc}${extraNote || ""}`;
    const lockEl = $("skill-info-lock");
    if (lockReason) {
      lockEl.textContent = `⚠ ${lockReason}`;
      lockEl.classList.remove("hidden");
    } else {
      lockEl.classList.add("hidden");
    }
    skillInfoAction = onUseCallback || null;
    $("btn-skill-info-use").classList.toggle("hidden", !skillInfoAction);
    $("modal-skill-info").classList.remove("hidden");
  }

  function render3POpponents(ctrlIdx, selectedOppIdx) {
    const opponents = viewState.players.filter((p) => p.index !== ctrlIdx);
    const actor = viewState.players[ctrlIdx];

    // Plan A: Side-by-side 2-opponent panels (wide screens >= 960px)
    const split = $("opp-3p-split");
    split.innerHTML = "";
    // Plan B: Compact target tabs (narrow screens < 960px)
    const tabs = $("opp-3p-tabs");
    tabs.innerHTML = "";

    for (const op of opponents) {
      const isTarget = op.index === selectedOppIdx;
      const isDead = op.hp <= 0;
      const isActiveTurn = viewState.activePlayer === op.index && viewState.phase === "battle";
      const job = op.jobId && op.jobId !== "HIDDEN" ? DATA.getJob(op.jobId) : null;
      const eff = ENG.getEffectiveStats(op);
      const hpPct = Math.max(0, Math.min(100, (op.hp / Math.max(1, op.maxHp)) * 100));
      const accToOp = ENG.calcFinalAccuracy(actor, op);

      const selectThisTarget = () => {
        if (isDead) return;
        selectedTargets[ctrlIdx] = op.index;
        renderBattle();
      };

      // Plan A panel
      const panel = document.createElement("div");
      panel.className = `opp-3p-panel ${isTarget ? "is-target" : ""} ${isActiveTurn ? "is-active-turn" : ""} ${isDead ? "eliminated" : ""}`;
      panel.innerHTML = `
        <div class="opp-3p-head">
          <div class="opp-3p-name">
            <span>${job ? job.icon : "❓"} ${escapeHtml(op.name)}</span>
            <span class="muted small">${job ? escapeHtml(job.name) : ""}</span>
            ${isDead ? `<span class="badge badge-err">💀 脱落</span>` : isTarget ? `<span class="opp-3p-target-pill">🎯 TARGET (確${accToOp}%)</span>` : `<span class="muted small">クリックで照準</span>`}
          </div>
          <div class="opp-3p-stats mono">
            <span>💧${viewState.settings.verifyMode ? "∞" : op.mana}</span>
            <span>⚔️${eff.atk}</span>
            <span>🛡${eff.def}</span>
            <span>💨${eff.spd}</span>
            <span>🎯${eff.acc}%</span>
            <span>T:${op.turn}</span>
          </div>
        </div>
        <div class="hp-bar-wrap" style="height:16px;">
          <div class="hp-bar-fill" style="width:${hpPct}%"></div>
          <div class="hp-bar-text mono" style="font-size:0.72rem;">体力 ${op.hp} / ${op.maxHp}${op.shield > 0 ? ` (+🛡️${op.shield})` : ""}</div>
        </div>
        <div class="opp-3p-cards-wrap">
          <div class="card-row opp-3p-drawn"></div>
          <div class="opp-3p-divider"></div>
          <div class="card-row opp-3p-init"></div>
        </div>
      `;
      renderOpponentCardRow(panel.querySelector(".opp-3p-drawn"), op.drawnSlots);
      renderOpponentCardRow(panel.querySelector(".opp-3p-init"), op.initialSlots);
      panel.addEventListener("click", (e) => {
        if (e.target.closest(".tcg-info-btn")) return;
        selectThisTarget();
      });
      split.appendChild(panel);

      // Plan B tab
      const tab = document.createElement("div");
      tab.className = `opp-3p-tab ${isTarget ? "is-target" : ""} ${isDead ? "eliminated" : ""}`;
      tab.innerHTML = `
        <div class="opp-3p-tab-top">
          <span>${isTarget && !isDead ? "🎯 " : ""}${job ? job.icon : "❓"} ${escapeHtml(op.name)}${isDead ? " 💀" : ""}</span>
          <span class="mono small">HP ${op.hp}/${op.maxHp} · 💧${viewState.settings.verifyMode ? "∞" : op.mana}</span>
        </div>
        <div class="opp-3p-tab-hp"><div class="opp-3p-tab-hp-fill" style="width:${hpPct}%"></div></div>
      `;
      tab.addEventListener("click", selectThisTarget);
      tabs.appendChild(tab);
    }
  }

  function renderOpponentCardRow(container, slots) {
    container.innerHTML = "";
    const finished = viewState && viewState.phase === "finished";
    for (const sl of slots) {
      const wrap = document.createElement("div");
      wrap.className = "tcg-card-wrap";
      const card = document.createElement("div");
      const infoBtn = document.createElement("button");
      infoBtn.type = "button";

      if (!finished && (sl.skillId === "HIDDEN" || !sl.revealed)) {
        card.className = "tcg-card opp-card hidden-card";
        card.innerHTML = `<div class="tcg-question">?</div>`;
        infoBtn.className = "tcg-info-btn placeholder";
        infoBtn.textContent = "効果";
      } else {
        const def = DATA.getSkill(sl.skillId);
        const artUrl = def ? `./cards/${def.id}.jpg` : "";
        card.className = `tcg-card opp-card ${artUrl ? "has-art" : ""} ${sl.exiled ? "exiled-card" : ""}`;
        const costLabel = def ? (def.costLabel || def.cost) : 0;
        card.innerHTML = `
          ${artUrl ? `<img class="tcg-art" src="${artUrl}" alt="${escapeHtml(def.name)}" onerror="this.parentElement.classList.remove('has-art');this.remove();" />` : ""}
          <div class="tcg-top-meta">
            <span class="tcg-no">${def ? def.no : ""}</span>
            <span class="tcg-cost">${costLabel}</span>
          </div>
          <div class="tcg-name">${escapeHtml(def ? def.name : sl.skillId)}</div>
          <div class="tcg-tags">
            ${(def ? def.tags : []).map((t) => `<span class="tcg-tag ${t === "即効" ? "instant" : t === "除去" ? "remove" : ""}">${t}</span>`).join("")}
          </div>
          ${sl.exiled ? `<div class="tcg-exile-overlay">除外</div>` : sl.cdRemaining > 0 ? `<div class="tcg-ct-overlay">${makeCooldownSvg(sl.cdRemaining)}<div class="tcg-ct-sub">${escapeHtml(def ? def.name : "")}</div></div>` : ""}
        `;
        infoBtn.className = "tcg-info-btn";
        infoBtn.textContent = "効果";
        if (def) {
          const ttHtml = buildSkillTooltipHtml(def, sl, costLabel, "", "");
          card.addEventListener("mouseenter", (e) => showTooltip(e, ttHtml));
          card.addEventListener("mousemove", positionTooltip);
          card.addEventListener("mouseleave", hideTooltip);
          infoBtn.addEventListener("click", () => {
            openSkillInfoModal(def, sl, costLabel, "", "", null);
          });
        }
      }
      wrap.appendChild(card);
      wrap.appendChild(infoBtn);
      container.appendChild(wrap);
    }
  }

  function renderSelfCardRow(container, slots, ctrlIdx, isMyTurn) {
    container.innerHTML = "";
    const actor = viewState.players[ctrlIdx];

    for (const sl of slots) {
      const def = DATA.getSkill(sl.skillId);
      if (!def) continue;
      const check = ENG.canUseSlot(viewState, ctrlIdx, sl, getSelectedTargetIdx(ctrlIdx));
      const cost = ENG.getSkillCost(actor, def);
      const canClick = isMyTurn && check.ok;

      let extraNote = "";
      if (def.id === "055") extraNote = ` [現在固有確定率:${actor.goldenTrainAcc}%]`;
      if (def.id === "051") extraNote = ` [現在威力:${actor.skillDamageTaken + 3}]`;
      if (def.id === "078") extraNote = ` [現在速度上昇量:+${actor.thousandWingsBaseSpd}]`;
      if (def.id === "081") extraNote = ` [現在威力:${actor.icicleAtkBonus} / 固有確定率:${actor.icicleAcc}%]`;
      if (sl.halfNextCt) extraNote += ` [❄️次回CT半減]`;
      if (sl.arsonTurns > 0) extraNote += ` [🔥放火中:発動で最大体力-5 / 残${sl.arsonTurns}T未発動で除外]`;
      if (sl.nuclearStacks > 0) extraNote += ` [☢️核汚染:発動で${3 * sl.nuclearStacks}ダメ]`;

      const wrap = document.createElement("div");
      wrap.className = "tcg-card-wrap";

      const artUrl = `./cards/${def.id}.jpg`;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `tcg-card has-art ${canClick ? "playable" : "disabled-card"} ${sl.exiled ? "exiled-card" : ""}`;
      card.innerHTML = `
        <img class="tcg-art" src="${artUrl}" alt="${escapeHtml(def.name)}" onerror="this.parentElement.classList.remove('has-art');this.remove();" />
        <div class="tcg-top-meta">
          <span class="tcg-no">${def.no}</span>
          <span class="tcg-cost">${cost}</span>
        </div>
        <div class="tcg-name">${escapeHtml(def.name)}</div>
        <div class="tcg-tags">
          ${def.tags.map((t) => `<span class="tcg-tag ${t === "即効" ? "instant" : t === "除去" ? "remove" : ""}">${t}</span>`).join("")}
        </div>
        ${sl.exiled ? `<div class="tcg-exile-overlay">除外</div>` : sl.cdRemaining > 0 ? `<div class="tcg-ct-overlay">${makeCooldownSvg(sl.cdRemaining)}<div class="tcg-ct-sub">${escapeHtml(def.name)}</div></div>` : ""}
      `;

      const activateSkill = () => {
        if (!canClick) return;
        hideTooltip();
        if (def.id === "007") {
          openReloadModal(ctrlIdx, actor);
          return;
        }
        if (def.id === "066") {
          openCipherModal(ctrlIdx);
          return;
        }
        const rpText = $("input-rp-text").value;
        $("input-rp-text").value = "";
        handleIntent(ctrlIdx, {
          kind: "action",
          action: { type: "skill", skillId: sl.skillId, targetIdx: getSelectedTargetIdx(ctrlIdx), rpText }
        });
      };

      const ttHtml = buildSkillTooltipHtml(def, sl, cost, !check.ok ? check.reason : "", extraNote);
      card.addEventListener("mouseenter", (e) => showTooltip(e, ttHtml));
      card.addEventListener("mousemove", positionTooltip);
      card.addEventListener("mouseleave", hideTooltip);
      card.addEventListener("click", activateSkill);

      const infoBtn = document.createElement("button");
      infoBtn.type = "button";
      infoBtn.className = "tcg-info-btn";
      infoBtn.textContent = "効果";
      infoBtn.addEventListener("click", () => {
        openSkillInfoModal(def, sl, cost, !check.ok ? check.reason : "", extraNote, canClick ? activateSkill : null);
      });

      wrap.appendChild(card);
      wrap.appendChild(infoBtn);
      container.appendChild(wrap);
    }
  }

  function openCipherModal(ctrlIdx) {
    const grid = $("cipher-num-grid");
    grid.innerHTML = "";
    for (let n = 1; n <= 9; n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-primary mono";
      b.textContent = String(n);
      b.addEventListener("click", () => {
        $("modal-cipher").classList.add("hidden");
        const rpText = $("input-rp-text").value;
        $("input-rp-text").value = "";
        handleIntent(ctrlIdx, {
          kind: "action",
          action: { type: "skill", skillId: "066", extraTarget: n, targetIdx: getSelectedTargetIdx(ctrlIdx), rpText }
        });
      });
      grid.appendChild(b);
    }
    $("modal-cipher").classList.remove("hidden");
  }

  function openReloadModal(ctrlIdx, actor) {
    const reloaded = actor.reloadedIds || [];
    const exiled = [...actor.initialSlots, ...actor.drawnSlots].filter(
      (s) => s.exiled && !reloaded.includes(s.skillId)
    );
    if (exiled.length <= 1) {
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, {
        kind: "action",
        action: { type: "skill", skillId: "007", extraTarget: exiled[0]?.skillId, rpText }
      });
      return;
    }

    const list = $("reload-target-list");
    list.innerHTML = "";
    for (const sl of exiled) {
      const def = DATA.getSkill(sl.skillId);
      const b = document.createElement("button");
      b.className = "btn btn-secondary";
      b.textContent = `${def ? def.name : sl.skillId} の［除外］を解除`;
      b.addEventListener("click", () => {
        $("modal-reload").classList.add("hidden");
        const rpText = $("input-rp-text").value;
        $("input-rp-text").value = "";
        handleIntent(ctrlIdx, {
          kind: "action",
          action: { type: "skill", skillId: "007", extraTarget: sl.skillId, rpText }
        });
      });
      list.appendChild(b);
    }
    $("modal-reload").classList.remove("hidden");
  }

  function renderLogFeed() {
    const feed = $("rp-log-feed");
    feed.innerHTML = "";
    for (const entry of viewState.logs) {
      const div = document.createElement("div");
      if (entry.type === "system") {
        div.className = "log-item sys";
        div.innerHTML = `<div>${escapeHtml(entry.text)}</div>`;
      } else if (entry.type === "turn_end") {
        div.className = "log-item turn-end";
        div.innerHTML = `
          <div class="log-notes">
            ${entry.notes.map((n) => `<div>${escapeHtml(n)}</div>`).join("")}
          </div>
        `;
      } else if (entry.type === "rp") {
        div.className = `log-item p${entry.playerIdx}`;
        div.innerHTML = `
          <div class="log-header">
            <span class="log-author">${escapeHtml(entry.playerName)}</span>
            <span class="log-turn-badge mono">Turn ${entry.turnDisplay}${entry.isInstantChain ? " (即効)" : ""} · ${entry.time}</span>
          </div>
          ${entry.rpText ? `<div class="log-rp-text">${escapeHtml(entry.rpText)}</div>` : ""}
          <div class="log-skill-tag"># ${escapeHtml(entry.actionTitle)}</div>
          <div class="log-notes">
            ${(entry.notes || []).map((n) => `<div>${escapeHtml(n)}</div>`).join("")}
          </div>
        `;
      }
      feed.appendChild(div);
    }
    feed.scrollTop = feed.scrollHeight;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // --- Event Wiring ---

  function wireEvents() {
    const updateLobbyModeUi = () => {
      const isLawless = lobbyMode === "lawless";
      if (isLawless) lobbyPlayerCount = 3;
      const p3 = lobbyPlayerCount === 3;
      const sfx = p3 ? "3" : "";
      $("btn-players-2").className = `btn btn-sm ${!p3 ? "btn-primary" : "btn-secondary"}`;
      $("btn-players-2").disabled = isLawless;
      $("btn-players-3").className = `btn btn-sm ${p3 ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-normal").className = `btn btn-sm ${lobbyMode === "normal" ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-free").className = `btn btn-sm ${lobbyMode === "free" ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-draft").className = `btn btn-sm ${lobbyMode === "draft" ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-lawless").className = `btn btn-sm ${isLawless ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-verify").className = `btn btn-sm ${lobbyMode === "verify" ? "btn-primary" : "btn-secondary"}`;
      $("btn-mode-normal").textContent = `⚔️ 通常モード (MYOCT${sfx}-)`;
      $("btn-mode-free").textContent = `🃏 自由編成モード (FREE${sfx}-)`;
      $("btn-mode-draft").textContent = `🎯 ドラフト戦闘 (DRAFT${sfx}-)`;
      $("btn-mode-verify").textContent = `🧪 検証モード (TEST${sfx}-)`;
      $("players-3-note").classList.toggle("hidden", !p3 || isLawless);
      $("free-mode-note").classList.toggle("hidden", lobbyMode !== "free");
      $("draft-mode-note").classList.toggle("hidden", lobbyMode !== "draft");
      $("lawless-mode-note").classList.toggle("hidden", !isLawless);
      $("verify-mode-note").classList.toggle("hidden", lobbyMode !== "verify");
      $("draft-mode-pool-text").textContent = p3 ? "ランダム30枚" : "ランダム20枚";
      $("btn-local").textContent = `🎮 ローカル${lobbyPlayerCount}人対戦（ドラフトから）`;
      $("btn-preview-2p").textContent = `👁 ${lobbyPlayerCount}人対戦UIプレビュー（即バトル）`;
      const prefix =
        isLawless ? "LAWLESS" : lobbyMode === "verify" ? `TEST${sfx}` : lobbyMode === "free" ? `FREE${sfx}` : lobbyMode === "draft" ? `DRAFT${sfx}` : `MYOCT${sfx}`;
      $("input-join-code").placeholder = `例: ${prefix}-A3K9P2`;
      refreshRandomMatchButtonLabel();
    };
    const cancelIfRandomMatching = () => {
      if (NET.isRandomMatching && NET.isRandomMatching()) {
        NET.cancelRandomMatch();
      }
    };
    $("btn-players-2").addEventListener("click", () => { if (lobbyMode === "lawless") return; cancelIfRandomMatching(); lobbyPlayerCount = 2; updateLobbyModeUi(); });
    $("btn-players-3").addEventListener("click", () => { cancelIfRandomMatching(); lobbyPlayerCount = 3; updateLobbyModeUi(); });
    $("btn-mode-normal").addEventListener("click", () => { cancelIfRandomMatching(); lobbyMode = "normal"; updateLobbyModeUi(); });
    $("btn-mode-free").addEventListener("click", () => { cancelIfRandomMatching(); lobbyMode = "free"; updateLobbyModeUi(); });
    $("btn-mode-draft").addEventListener("click", () => { cancelIfRandomMatching(); lobbyMode = "draft"; updateLobbyModeUi(); });
    $("btn-mode-lawless").addEventListener("click", () => { cancelIfRandomMatching(); lobbyMode = "lawless"; lobbyPlayerCount = 3; updateLobbyModeUi(); });
    $("btn-mode-verify").addEventListener("click", () => { cancelIfRandomMatching(); lobbyMode = "verify"; updateLobbyModeUi(); });

    $("btn-random-match").addEventListener("click", () => {
      $("host-code-box").classList.add("hidden");
      NET.startRandomMatch(lobbyMode, lobbyPlayerCount);
    });

    $("btn-random-match-cancel").addEventListener("click", () => {
      NET.cancelRandomMatch();
    });

    $("select-npc-difficulty").addEventListener("change", updateNpcDiffDescUi);

    $("btn-npc-start").addEventListener("click", () => {
      if (!AI) return;
      NET.cleanup();
      clearNpcTimer();
      const isLawless = lobbyMode === "lawless";
      const isFree = lobbyMode === "free";
      const isDraft = lobbyMode === "draft";
      const isVerify = lobbyMode === "verify";
      const pc = isLawless ? 3 : lobbyPlayerCount;
      const diff = $("select-npc-difficulty").value || "supreme";
      const diffLabel = diff === "easy" ? "初級" : diff === "normal" ? "中級" : diff === "supreme" ? "最上級NN" : "上級NN";
      const myName = ($("input-player-name").value || "").trim() || "決闘者";

      sessionMode = "local";
      myPlayerIdx = 0;
      localSetupTab = 0;
      localViewMode = "p0";
      selectedMulligan.clear();
      selectedTargets = {};

      const npcIndices = pc === 3 ? [1, 2] : [1];
      const presetIds = {
        1: ($("select-npc1-deck") && $("select-npc1-deck").value) || "random",
        2: ($("select-npc2-deck") && $("select-npc2-deck").value) || "random"
      };
      npcConfig = { enabled: true, difficulty: diff, npcIndices, presetIds };
      npcMatchRecorded = false;
      AI.startMatchEpisode();

      setConnBadge(`🤖 NPC戦(${diffLabel})`, "badge-ok");
      npcMatchRecorded = false;
      if (AI && AI.resetActiveReplay) AI.resetActiveReplay();
      hostAuthState = ENG.createGameState({
        hideSecretInfo: true,
        verifyMode: isVerify,
        freeDeckMode: isFree,
        draftBattleMode: isDraft,
        lawlessMode: isLawless,
        playerCount: pc,
        p0Name: myName,
        p1Name: `🤖 NPC1(${diffLabel})`,
        p2Name: `🤖 NPC2(${diffLabel})`
      });

      for (const nIdx of npcIndices) {
        AI.autoSetupNpc(hostAuthState, nIdx, {
          difficulty: diff,
          presetId: presetIds[nIdx],
          npcName: hostAuthState.players[nIdx].name
        });
      }
      broadcastState();
    });

    $("btn-npc-rl-train").addEventListener("click", async () => {
      if (!AI) return;
      const diff = $("select-npc-difficulty").value || "supreme";
      const isSupreme = diff === "supreme";
      const btn = $("btn-npc-rl-train");
      const statsEl = $("npc-rl-stats-text");
      btn.disabled = true;
      btn.textContent = "⚡ リーグ自己対戦中...";
      try {
        if (isSupreme && AI.trainSupremeLeagueAsync) {
          await AI.trainSupremeLeagueAsync(100, (done, total) => {
            statsEl.textContent = `⚡ 最上級(23,361パラ) リーグ自己対戦中... ${done} / ${total}戦`;
          });
        } else if (AI.trainSelfPlayAsync) {
          await AI.trainSelfPlayAsync(100, (done, total) => {
            statsEl.textContent = `⚡ 上級(5,249パラ) リーグ自己対戦中... ${done} / ${total}戦`;
          });
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ リーグ自己対戦学習 (+100戦)";
        updateNpcRlStatsUi();
      }
    });

    $("btn-npc-rl-export").addEventListener("click", () => {
      if (!AI) return;
      const diff = $("select-npc-difficulty").value || "supreme";
      const isSupreme = diff === "supreme" && AI.exportSupremeWeights;
      const data = isSupreme ? AI.exportSupremeWeights() : AI.exportWeights();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = isSupreme ? "ai_weights_supreme.json" : "ai_weights.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    $("btn-npc-rl-import").addEventListener("click", () => {
      const inp = $("input-rl-weights-file");
      if (!inp) return;
      inp.value = "";
      inp.click();
    });

    $("input-rl-weights-file").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file || !AI) return;
      try {
        const obj = JSON.parse(await file.text());
        if (obj && obj.deepMlp && AI.importSupremeWeights && AI.importSupremeWeights(obj)) {
          updateNpcRlStatsUi();
          alert(`最上級(23,361パラ)の重みを読み込みました！（学習数: ${obj.deepMlp.episodes || 0}戦）`);
          return;
        }
        if (!AI.importWeights(obj)) {
          alert("有効な ai_weights.json / ai_weights_supreme.json ファイルではありません。");
          return;
        }
        updateNpcRlStatsUi();
        alert(`上級(5,249パラ)の重みを読み込みました！（学習数: ${obj.trainedEpisodes || 0}戦）`);
      } catch (e) {
        alert("重みファイルの読み込みに失敗しました: " + (e.message || e));
      }
    });

    $("btn-npc-rl-reset").addEventListener("click", () => {
      if (!AI) return;
      if (!confirm("ブラウザに保存されたNPCの追加学習データを初期化し、事前学習済みの重みに戻しますか？")) return;
      AI.resetOnlineLearning();
      updateNpcRlStatsUi();
    });

    const btnReplayExport = $("btn-replay-export");
    if (btnReplayExport) {
      btnReplayExport.addEventListener("click", exportReplayJsonFile);
    }
    const btnVictoryExportReplay = $("btn-victory-export-replay");
    if (btnVictoryExportReplay) {
      btnVictoryExportReplay.addEventListener("click", exportReplayJsonFile);
    }

    const btnReplayTrain = $("btn-replay-train");
    const inputReplayFiles = $("input-replay-files");
    if (btnReplayTrain && inputReplayFiles) {
      btnReplayTrain.addEventListener("click", () => inputReplayFiles.click());
      inputReplayFiles.addEventListener("change", async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = "";
        if (!files.length || !AI || !AI.trainFromReplays) return;
        const parsed = [];
        for (const f of files) {
          try {
            parsed.push(JSON.parse(await f.text()));
          } catch (err) {
            alert(`${f.name} の読込に失敗しました: ${err.message}`);
          }
        }
        if (!parsed.length) return;
        const res = AI.trainFromReplays(parsed, { tier: "both", epochs: 12 });
        updateNpcRlStatsUi();
        alert(`対戦履歴からの学習が完了しました！\n読み込みファイル: ${files.length}件（統合不要）\n対象試合数: ${res.trainedMatches}試合（重複除外済み）\n学習ステップ数: ${res.trainedSteps.toLocaleString()}手（${res.epochs}エポック）`);
      });
    }

    const btnReplayClear = $("btn-replay-clear");
    if (btnReplayClear) {
      btnReplayClear.addEventListener("click", () => {
        if (!AI || !AI.clearReplays) return;
        if (!confirm("ブラウザに保存されている対戦履歴を削除しますか？（学習済みの重みは消えません）")) return;
        AI.clearReplays();
        updateReplayStatsUi();
      });
    }

    // Mobile battle screen side-edge slide-in drawer toggles & classic all-at-once layout toggle
    const MOBILE_UI_KEY = "myoct_mobile_ui_mode";
    const setMobileDrawer = (which) => {
      const scr = $("screen-battle");
      const bd = $("mobile-drawer-backdrop");
      const cl = $("mobile-drawer-close");
      if (!scr) return;
      const cur = scr.getAttribute("data-mobile-drawer");
      const next = (which && cur !== which) ? which : "";
      if (next) scr.setAttribute("data-mobile-drawer", next);
      else scr.removeAttribute("data-mobile-drawer");
      if (bd) bd.classList.toggle("hidden", !next);
      if (cl) cl.classList.toggle("hidden", !next);
      document.querySelectorAll(".m-dock-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.drawer === next);
      });
    };
    const applyMobileUiMode = (mode) => {
      const scr = $("screen-battle");
      if (!scr) return;
      const m = mode === "classic" ? "classic" : "drawer";
      scr.setAttribute("data-mobile-layout", m);
      if (m === "classic") setMobileDrawer("");
      try { localStorage.setItem(MOBILE_UI_KEY, m); } catch {}
    };
    let savedMobileMode = "drawer";
    try { savedMobileMode = localStorage.getItem(MOBILE_UI_KEY) || "drawer"; } catch {}
    applyMobileUiMode(savedMobileMode);

    document.querySelectorAll(".m-dock-btn").forEach((b) => {
      b.addEventListener("click", () => setMobileDrawer(b.dataset.drawer));
    });
    if ($("m-strip-opp")) $("m-strip-opp").addEventListener("click", () => setMobileDrawer("opp"));
    if ($("m-strip-self")) $("m-strip-self").addEventListener("click", () => setMobileDrawer("self"));
    if ($("btn-mobile-to-classic")) $("btn-mobile-to-classic").addEventListener("click", () => applyMobileUiMode("classic"));
    if ($("btn-mobile-to-drawer")) $("btn-mobile-to-drawer").addEventListener("click", () => applyMobileUiMode("drawer"));
    if ($("mobile-drawer-backdrop")) $("mobile-drawer-backdrop").addEventListener("click", () => setMobileDrawer(""));
    if ($("mobile-drawer-close")) $("mobile-drawer-close").addEventListener("click", () => setMobileDrawer(""));

    $("btn-host").addEventListener("click", () => {
      NET.hostWithCode(lobbyMode, lobbyPlayerCount);
    });

    $("btn-copy-code").addEventListener("click", () => {
      const txt = $("host-code-text").textContent;
      navigator.clipboard?.writeText(txt).then(() => {
        $("btn-copy-code").textContent = "コピー済！";
        setTimeout(() => ($("btn-copy-code").textContent = "コピー"), 1500);
      });
    });

    $("btn-join").addEventListener("click", () => {
      NET.joinWithCode($("input-join-code").value, lobbyMode, lobbyPlayerCount);
    });

    $("btn-spectate").addEventListener("click", () => {
      NET.spectateWithCode($("input-join-code").value, lobbyMode, lobbyPlayerCount);
    });

    $("btn-local").addEventListener("click", () => {
      localViewMode = "auto";
      NET.startLocal(lobbyMode, lobbyPlayerCount);
    });

    $("btn-preview-2p").addEventListener("click", () => {
      NET.cleanup();
      sessionMode = "local";
      myPlayerIdx = 0;
      localViewMode = "p0";
      selectedMulligan.clear();
      selectedTargets = {};
      const myName = ($("input-player-name").value || "").trim() || "プレイヤー1";
      const isVerify = lobbyMode === "verify";
      const isFree = lobbyMode === "free";
      const isDraft = lobbyMode === "draft";
      const isLawless = lobbyMode === "lawless";
      const pc = isLawless ? 3 : lobbyPlayerCount;
      const pLabel = pc === 3 ? "3人" : "2人";
      setConnBadge(isVerify ? `🧪 検証プレビュー(${pLabel})` : isLawless ? "🔥 無法プレビュー(3人)" : isFree ? `🃏 自由編成(${pLabel})` : isDraft ? `🎯 ドラフト(${pLabel})` : `${pLabel}対戦UIプレビュー`, "badge-info");
      npcMatchRecorded = false;
      if (AI && AI.resetActiveReplay) AI.resetActiveReplay();
      hostAuthState = ENG.createGameState({
        hideSecretInfo: true,
        verifyMode: isVerify,
        freeDeckMode: isFree,
        draftBattleMode: isDraft,
        lawlessMode: isLawless,
        playerCount: pc,
        p0Name: myName,
        p1Name: isVerify ? "検証用ダミー（P2）" : "対戦相手（P2）",
        p2Name: "対戦相手（P3）"
      });
      ENG.selectJob(hostAuthState, 0, isVerify ? "fighter" : "knight");
      ENG.selectJob(hostAuthState, 1, isVerify ? "verify_dummy" : "gunman");
      if (pc === 3) ENG.selectJob(hostAuthState, 2, "priest");
      if (isFree || isLawless) {
        const count = isLawless ? 10 : 5;
        const poolIds = DATA.getPoolSkills().filter((s) => s.id !== "064").map((s) => s.id);
        ENG.setDraftSkills(hostAuthState, 0, poolIds.slice(0, count));
        ENG.setDraftSkills(hostAuthState, 1, poolIds.slice(count, count * 2));
        if (pc === 3) ENG.setDraftSkills(hostAuthState, 2, poolIds.slice(count * 2, count * 3));
      } else if (isDraft) {
        const totalPicks = pc * 5;
        for (let k = 0; k < totalPicks && hostAuthState.draftPicker !== -1; k++) {
          const avail = hostAuthState.draftPool.find((e) => e.pickedBy === null);
          if (avail) ENG.pickDraftSkill(hostAuthState, hostAuthState.draftPicker, avail.skillId);
        }
      }
      ENG.setPlayerReady(hostAuthState, 0, true, myName);
      ENG.setPlayerReady(hostAuthState, 1, true, isVerify ? "検証用ダミー（P2）" : "対戦相手（P2）");
      if (pc === 3) ENG.setPlayerReady(hostAuthState, 2, true, "対戦相手（P3）");
      broadcastState();
    });

    $("btn-view-auto").addEventListener("click", () => {
      localViewMode = "auto";
      broadcastState();
    });
    $("btn-view-p0").addEventListener("click", () => {
      localViewMode = "p0";
      broadcastState();
    });
    $("btn-view-p1").addEventListener("click", () => {
      localViewMode = "p1";
      broadcastState();
    });
    $("btn-view-p2").addEventListener("click", () => {
      localViewMode = "p2";
      broadcastState();
    });

    $("btn-toggle-manual").addEventListener("click", () => {
      $("manual-p2p-box").classList.toggle("hidden");
    });

    $("btn-manual-offer").addEventListener("click", async () => {
      try {
        const code = await NET.createManualOffer(lobbyMode);
        $("ta-manual-out").value = code;
      } catch (e) {
        setLobbyStatus(`エラー: ${e.message}`, "error");
      }
    });

    $("btn-manual-guest").addEventListener("click", async () => {
      try {
        const code = await NET.acceptManualOffer($("ta-manual-in").value, lobbyMode);
        $("ta-manual-out").value = code;
      } catch (e) {
        setLobbyStatus(`オファー読込エラー: ${e.message}`, "error");
      }
    });

    $("btn-manual-host-finish").addEventListener("click", async () => {
      try {
        await NET.acceptManualAnswer($("ta-manual-in").value);
      } catch (e) {
        setLobbyStatus(`アンサー読込エラー: ${e.message}`, "error");
      }
    });

    const goLobby = () => {
      NET.cleanup();
      clearNpcTimer();
      npcConfig = { enabled: false, difficulty: "rl", npcIndices: [], presetIds: {} };
      npcMatchRecorded = false;
      sessionMode = "none";
      localViewMode = "auto";
      updateNpcRlStatsUi();
      hostAuthState = null;
      viewState = null;
      selectedMulligan.clear();
      $("host-code-box").classList.add("hidden");
      $("lobby-status").classList.add("hidden");
      $("view-switcher").classList.add("hidden");
      $("verify-badge").classList.add("hidden");
      $("spectator-badge").classList.add("hidden");
      $("btn-battle-deck-save").classList.add("hidden");
      $("btn-open-ct-modal").classList.add("hidden");
      $("modal-verify-ct").classList.add("hidden");
      setConnBadge("オフライン", "badge-idle");
      showScreen("lobby");
    };

    // Verification Mode Deck Builder & CT Modal Events
    $("verify-picker-search").addEventListener("input", () => {
      if (viewState && viewState.phase === "setup") {
        const pIdx = getActiveSetupPlayerIdx();
        renderVerifyPicker(pIdx, viewState.players[pIdx]);
      }
    });
    $("btn-verify-clear").addEventListener("click", () => {
      const pIdx = getActiveSetupPlayerIdx();
      handleIntent(pIdx, { kind: "set_draft_skills", skillIds: [] });
    });

    const downloadDeckFile = (p) => {
      if (!p) return;
      const job = p.jobId && p.jobId !== "HIDDEN" ? DATA.getJob(p.jobId) : null;
      const skillIds = viewState && viewState.phase === "setup"
        ? [...(p.draftSkillIds || [])]
        : (p.drawnSlots || []).map((sl) => sl.skillId).filter((id) => id && id !== "HIDDEN");
      const payload = {
        format: "myoct-deck-v1",
        savedAt: new Date().toISOString(),
        jobId: job ? job.id : null,
        jobName: job ? job.name : null,
        skills: skillIds,
        skillNames: skillIds.map((id) => {
          const d = DATA.getSkill(id);
          return d ? `${d.no} ${d.name}` : id;
        })
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (job ? job.name : "custom").replace(/[\\/:*?"<>|]/g, "_");
      a.download = `myoct-deck-${safeName}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    $("btn-deck-save").addEventListener("click", () => {
      if (!viewState || viewState.phase !== "setup") return;
      const pIdx = getActiveSetupPlayerIdx();
      downloadDeckFile(viewState.players[pIdx]);
    });

    $("btn-battle-deck-save").addEventListener("click", () => {
      if (!viewState || viewState.phase === "setup" || sessionMode === "spectator") return;
      const ctrlIdx = getActiveControlPlayerIdx();
      downloadDeckFile(viewState.players[ctrlIdx]);
    });

    $("btn-deck-load").addEventListener("click", () => {
      if (!viewState || viewState.phase !== "setup") return;
      const pIdx = getActiveSetupPlayerIdx();
      const p = viewState.players[pIdx];
      if (p.ready) {
        alert("準備完了を解除してから編成を読み込んでください。");
        return;
      }
      $("input-deck-file").value = "";
      $("input-deck-file").click();
    });

    $("input-deck-file").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file || !viewState || viewState.phase !== "setup") return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || (!Array.isArray(data.skills) && !data.jobId)) {
          alert("有効なMyoct編成ファイル（.json）ではありません。");
          return;
        }
        const pIdx = getActiveSetupPlayerIdx();
        const isVerify = !!(viewState.settings && viewState.settings.verifyMode);
        if (data.jobId) {
          const job = DATA.JOBS.find((j) => j.id === data.jobId);
          if (job && (!job.verifyOnly || isVerify)) {
            handleIntent(pIdx, { kind: "select_job", jobId: job.id });
          }
        }
        if (Array.isArray(data.skills)) {
          handleIntent(pIdx, { kind: "set_draft_skills", skillIds: data.skills });
        }
      } catch (e) {
        alert(`編成ファイルの読み込みに失敗しました: ${e.message}`);
      } finally {
        ev.target.value = "";
      }
    });
    $("btn-verify-random5").addEventListener("click", () => {
      const pIdx = getActiveSetupPlayerIdx();
      const isLawless = !!(viewState && viewState.settings && viewState.settings.lawlessMode);
      const isFree = !!(viewState && viewState.settings && viewState.settings.freeDeckMode) && !(viewState.settings && viewState.settings.verifyMode);
      const targetCount = isLawless ? 10 : 5;
      const pool = DATA.getPoolSkills().filter((s) => !((isFree || isLawless) && s.id === "064")).map((s) => s.id);
      const picked = [];
      for (let i = 0; i < targetCount && pool.length > 0; i++) {
        const r = Math.floor(Math.random() * pool.length);
        picked.push(pool.splice(r, 1)[0]);
      }
      handleIntent(pIdx, { kind: "set_draft_skills", skillIds: picked });
    });

    const setVerifyTab = (tab) => {
      $("btn-vtab-ct").className = `btn btn-sm ${tab === "ct" ? "btn-primary" : "btn-secondary"}`;
      $("btn-vtab-skills").className = `btn btn-sm ${tab === "skills" ? "btn-primary" : "btn-secondary"}`;
      $("btn-vtab-jobs").className = `btn btn-sm ${tab === "jobs" ? "btn-primary" : "btn-secondary"}`;
      $("vpanel-ct").classList.toggle("hidden", tab !== "ct");
      $("vpanel-skills").classList.toggle("hidden", tab !== "skills");
      $("vpanel-jobs").classList.toggle("hidden", tab !== "jobs");
      if (tab === "ct") renderCtEditor();
      else if (tab === "skills") renderBattleSkillEditor();
      else renderBattleJobEditor();
    };
    $("btn-vtab-ct").addEventListener("click", () => setVerifyTab("ct"));
    $("btn-vtab-skills").addEventListener("click", () => setVerifyTab("skills"));
    $("btn-vtab-jobs").addEventListener("click", () => setVerifyTab("jobs"));
    $("btn-vjob-self").addEventListener("click", () => { verifyJobTarget = "self"; renderBattleJobEditor(); });
    $("btn-vjob-opp").addEventListener("click", () => { verifyJobTarget = "opp"; renderBattleJobEditor(); });
    $("battle-skill-search").addEventListener("input", renderBattleSkillEditor);

    $("btn-open-ct-modal").addEventListener("click", () => {
      renderCtEditor();
      renderBattleSkillEditor();
      renderBattleJobEditor();
      $("modal-verify-ct").classList.remove("hidden");
    });
    $("btn-ct-close").addEventListener("click", () => $("modal-verify-ct").classList.add("hidden"));
    $("modal-verify-ct").addEventListener("click", (e) => {
      if (e.target === $("modal-verify-ct")) $("modal-verify-ct").classList.add("hidden");
    });
    $("btn-ct-reset-all").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      handleIntent(ctrlIdx, { kind: "reset_all_ct", targetIdx: ctrlIdx });
    });
    $("btn-ct-unexile-all").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      handleIntent(ctrlIdx, { kind: "unexile_all", targetIdx: ctrlIdx });
    });

    $("btn-back-lobby").addEventListener("click", goLobby);
    $("btn-victory-lobby").addEventListener("click", goLobby);

    $("btn-setup-p0").addEventListener("click", () => {
      localSetupTab = 0;
      selectedMulligan.clear();
      renderSetup();
    });
    $("btn-setup-p1").addEventListener("click", () => {
      localSetupTab = 1;
      selectedMulligan.clear();
      renderSetup();
    });
    $("btn-setup-p2").addEventListener("click", () => {
      localSetupTab = 2;
      selectedMulligan.clear();
      renderSetup();
    });

    $("btn-mulligan").addEventListener("click", () => {
      const pIdx = getActiveSetupPlayerIdx();
      const indices = [...selectedMulligan];
      selectedMulligan.clear();
      handleIntent(pIdx, { kind: "mulligan", indices });
    });

    $("btn-ready").addEventListener("click", () => {
      const pIdx = getActiveSetupPlayerIdx();
      const p = viewState.players[pIdx];
      handleIntent(pIdx, {
        kind: "ready",
        ready: !p.ready,
        playerName: pIdx === myPlayerIdx ? $("input-player-name").value : p.name
      });
    });

    $("btn-normal-atk").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "normal_attack", targetIdx: getSelectedTargetIdx(ctrlIdx), rpText } });
    });

    $("btn-archer-draw").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "archer_draw", rpText } });
    });

    $("btn-discard-scythe").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "discard_scythe", rpText } });
    });

    $("btn-discard-greatsword").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "discard_greatsword", rpText } });
    });

    $("btn-dragon-slayer-strike").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "dragon_slayer_strike", targetIdx: getSelectedTargetIdx(ctrlIdx), rpText } });
    });

    $("btn-wait").addEventListener("click", () => {
      const ctrlIdx = getActiveControlPlayerIdx();
      const rpText = $("input-rp-text").value;
      $("input-rp-text").value = "";
      handleIntent(ctrlIdx, { kind: "action", action: { type: "wait", rpText } });
    });

    $("btn-rematch").addEventListener("click", () => {
      handleIntent(myPlayerIdx, { kind: "rematch" });
    });

    $("btn-reload-cancel").addEventListener("click", () => {
      $("modal-reload").classList.add("hidden");
    });
    $("btn-cipher-cancel").addEventListener("click", () => {
      $("modal-cipher").classList.add("hidden");
    });

    // Skill Info Modal (iPad / Touch)
    const closeSkillInfo = () => {
      $("modal-skill-info").classList.add("hidden");
      skillInfoAction = null;
    };
    $("btn-skill-info-close").addEventListener("click", closeSkillInfo);
    $("btn-skill-info-ok").addEventListener("click", closeSkillInfo);
    $("modal-skill-info").addEventListener("click", (e) => {
      if (e.target === $("modal-skill-info")) closeSkillInfo();
    });
    $("btn-skill-info-use").addEventListener("click", () => {
      const fn = skillInfoAction;
      closeSkillInfo();
      if (fn) fn();
    });

    // Skill Codex Modal
    let codexTab = "all";
    const openCodexDetail = (s) => {
      $("codex-detail-title").textContent = `${s.no !== "初期" ? s.no + " " : ""}${s.name}`;
      const costText = s.costLabel ? `マナ:${s.costLabel}` : `マナ:${s.cost}`;
      $("codex-detail-meta").innerHTML = `
        ${s.categoryLabel ? `<span class="pill pill-tag">${escapeHtml(s.categoryLabel)}</span>` : ""}
        <span class="pill pill-cost">${escapeHtml(costText)}</span>
        ${s.cd > 0 ? `<span class="pill pill-cd">CT:${s.cd}</span>` : ""}
        ${(s.tags || []).map((t) => `<span class="pill pill-tag">${escapeHtml(t)}</span>`).join("")}
      `;

      const img = $("codex-detail-img");
      const unk = $("codex-detail-unknown");
      img.classList.add("hidden");
      unk.classList.add("hidden");
      img.onload = () => {
        img.classList.remove("hidden");
        unk.classList.add("hidden");
      };
      img.onerror = () => {
        img.classList.add("hidden");
        unk.classList.remove("hidden");
      };
      img.alt = s.name;
      img.src = `./cards/${s.id}.jpg`;

      const flavorEl = $("codex-detail-flavor");
      if (s.flavor && s.flavor.trim()) {
        flavorEl.textContent = s.flavor;
        flavorEl.classList.remove("empty");
      } else {
        flavorEl.textContent = "（フレーバーテキスト未登録）";
        flavorEl.classList.add("empty");
      }

      $("codex-detail-desc").textContent = s.desc || "";
      $("modal-codex-detail").classList.remove("hidden");
    };

    const renderCodex = () => {
      const q = ($("codex-search").value || "").trim().toLowerCase();
      let list = [];
      if (codexTab === "all") list = [...DATA.INITIAL_SKILLS, ...DATA.getPoolSkills()];
      else if (codexTab === "numbered") list = DATA.getPoolSkills();
      else list = DATA.INITIAL_SKILLS;

      if (q) {
        list = list.filter((s) => {
          const hay = `${s.no} ${s.name} ${s.categoryLabel || ""} ${(s.tags || []).join(" ")} ${s.desc || ""} ${s.flavor || ""}`.toLowerCase();
          return hay.includes(q);
        });
      }

      $("codex-tab-all").className = `btn btn-sm ${codexTab === "all" ? "btn-primary" : "btn-secondary"}`;
      $("codex-tab-numbered").className = `btn btn-sm ${codexTab === "numbered" ? "btn-primary" : "btn-secondary"}`;
      $("codex-tab-numbered").textContent = `番号付き (001-${String(DATA.NUMBERED_SKILLS.length).padStart(3, "0")})`;
      $("codex-tab-initial").className = `btn btn-sm ${codexTab === "initial" ? "btn-primary" : "btn-secondary"}`;
      $("codex-tab-initial").textContent = `初期スキル (${DATA.INITIAL_SKILLS.length})`;
      $("codex-count").textContent = `${list.length} 件表示中（タップで詳細表示）`;

      const box = $("codex-list");
      box.innerHTML = "";
      for (const s of list) {
        const div = document.createElement("div");
        div.className = "codex-item";
        const costText = s.costLabel ? `マナ:${s.costLabel}` : `マナ:${s.cost}`;
        div.innerHTML = `
          <div class="skill-head">
            <span class="skill-title">${escapeHtml(s.no)} ${escapeHtml(s.name)}</span>
            <div class="skill-meta">
              <span class="pill pill-cost">${escapeHtml(costText)}</span>
              ${s.cd > 0 ? `<span class="pill pill-cd">CT:${s.cd}</span>` : ""}
              ${(s.tags || []).map((t) => `<span class="pill pill-tag">${escapeHtml(t)}</span>`).join("")}
            </div>
          </div>
          <div class="skill-desc">${escapeHtml(s.desc)}</div>
        `;
        div.addEventListener("click", () => openCodexDetail(s));
        box.appendChild(div);
      }
    };

    const openCodex = () => {
      $("codex-search").value = "";
      codexTab = "all";
      renderCodex();
      $("modal-codex").classList.remove("hidden");
    };

    $("btn-open-codex").addEventListener("click", openCodex);
    $("pool-badge").style.cursor = "pointer";
    $("pool-badge").title = "クリックで収録スキル一覧を開く";
    $("pool-badge").addEventListener("click", openCodex);
    $("btn-codex-close").addEventListener("click", () => $("modal-codex").classList.add("hidden"));
    $("modal-codex").addEventListener("click", (e) => {
      if (e.target === $("modal-codex")) $("modal-codex").classList.add("hidden");
    });
    $("btn-codex-detail-close").addEventListener("click", () => $("modal-codex-detail").classList.add("hidden"));
    $("modal-codex-detail").addEventListener("click", (e) => {
      if (e.target === $("modal-codex-detail")) $("modal-codex-detail").classList.add("hidden");
    });
    $("codex-tab-all").addEventListener("click", () => { codexTab = "all"; renderCodex(); });
    $("codex-tab-numbered").addEventListener("click", () => { codexTab = "numbered"; renderCodex(); });
    $("codex-tab-initial").addEventListener("click", () => { codexTab = "initial"; renderCodex(); });
    $("codex-search").addEventListener("input", renderCodex);
  }

  // --- Boot ---

  async function init() {
    startHeartbeat();
    wireEvents();
    const customCount = await DATA.loadCustomSkills();
    if (AI) {
      await AI.init();
      refreshNpcDeckSelectors();
      updateNpcDiffDescUi();
      updateNpcRlStatsUi();
    }
    const total = DATA.getPoolSkills().length;
    $("pool-badge").textContent = `収録スキル: ${total}種${customCount > 0 ? ` (カスタム+${customCount})` : ""}`;
    showScreen("lobby");
  }

  init();
})();
