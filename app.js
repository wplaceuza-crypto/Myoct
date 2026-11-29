// Myoct! RPCG - UI Controller (Lobby, Draft, Battle, P2P Sync, Heartbeat)

(function () {
  const DATA = window.MYOCT_DATA;
  const ENG = window.MYOCT_ENGINE;
  const NET = window.MYOCT_NET;

  let sessionMode = "none"; // "local" | "host" | "guest"
  let myPlayerIdx = 0; // In local mode, switches dynamically or pinned via localViewMode
  let localSetupTab = 0;
  let localViewMode = "auto"; // "auto" | "p0" | "p1"

  let hostAuthState = null; // Authoritative state (used by host & local)
  let viewState = null; // Current rendered state
  let selectedMulligan = new Set();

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

  // --- Authoritative Sync ---

  function broadcastState() {
    if (!hostAuthState) return;
    if (sessionMode === "local") {
      const vIdx = getLocalViewerIdx();
      viewState = ENG.getSanitizedState(hostAuthState, vIdx);
      render();
    } else if (sessionMode === "host") {
      viewState = ENG.getSanitizedState(hostAuthState, 0);
      NET.send({
        type: "state_sync",
        state: ENG.getSanitizedState(hostAuthState, 1)
      });
      render();
    }
  }

  function getLocalViewerIdx() {
    if (localViewMode === "p0") return 0;
    if (localViewMode === "p1") return 1;
    if (hostAuthState && hostAuthState.phase === "battle") return hostAuthState.activePlayer;
    return localSetupTab;
  }

  function handleIntent(playerIdx, intent) {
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
        res = ENG.performAction(hostAuthState, playerIdx, intent.action);
        break;
      case "rematch": {
        const p0Name = hostAuthState.players[0].name;
        const p1Name = hostAuthState.players[1].name;
        const settings = { ...hostAuthState.settings, p0Name, p1Name };
        hostAuthState = ENG.createGameState(settings);
        selectedMulligan.clear();
        res = { ok: true };
        break;
      }
    }

    if (!res.ok && res.error) {
      if (playerIdx === myPlayerIdx || sessionMode === "local") {
        alert(res.error);
      } else {
        NET.send({ type: "error", message: res.error });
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
    onConnected({ mode, playerIdx }) {
      sessionMode = mode;
      myPlayerIdx = playerIdx;
      selectedMulligan.clear();
      const myName = ($("input-player-name").value || "").trim() || (playerIdx === 0 ? "プレイヤー1" : "プレイヤー2");

      if (mode === "local") {
        setConnBadge("ローカル2人対戦", "badge-ok");
        hostAuthState = ENG.createGameState({
          hideSecretInfo: false,
          p0Name: myName,
          p1Name: "プレイヤー2"
        });
        localSetupTab = 0;
        broadcastState();
      } else if (mode === "host") {
        hostAuthState = ENG.createGameState({
          hideSecretInfo: true,
          p0Name: myName,
          p1Name: "ゲスト"
        });
        broadcastState();
      } else if (mode === "guest") {
        // Send our player name to host
        NET.send({ type: "hello", name: myName });
      }
    },
    onMessage(msg) {
      if (!msg || !msg.type) return;
      if (sessionMode === "host") {
        if (msg.type === "hello" && hostAuthState) {
          hostAuthState.players[1].name = (msg.name || "ゲスト").slice(0, 24);
          broadcastState();
        } else if (msg.type === "intent") {
          handleIntent(1, msg.intent);
        }
      } else if (sessionMode === "guest") {
        if (msg.type === "state_sync") {
          viewState = msg.state;
          render();
        } else if (msg.type === "error") {
          alert(msg.message);
        }
      }
    },
    onDisconnect() {
      setConnBadge("切断", "badge-err");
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
      return viewState.activePlayer;
    }
    return myPlayerIdx;
  }

  function renderViewSwitcher() {
    const show = sessionMode === "local" && viewState && viewState.phase !== "setup";
    $("view-switcher").classList.toggle("hidden", !show);
    if (!show) return;
    $("btn-view-auto").className = `btn btn-sm ${localViewMode === "auto" ? "btn-primary" : "btn-secondary"}`;
    $("btn-view-p0").className = `btn btn-sm ${localViewMode === "p0" ? "btn-primary" : "btn-secondary"}`;
    $("btn-view-p1").className = `btn btn-sm ${localViewMode === "p1" ? "btn-primary" : "btn-secondary"}`;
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
    const pIdx = getActiveSetupPlayerIdx();
    const p = viewState.players[pIdx];

    $("local-setup-switcher").classList.toggle("hidden", sessionMode !== "local");
    if (sessionMode === "local") {
      $("btn-setup-p0").className = `btn btn-sm ${localSetupTab === 0 ? "btn-primary" : "btn-secondary"}`;
      $("btn-setup-p1").className = `btn btn-sm ${localSetupTab === 1 ? "btn-primary" : "btn-secondary"}`;
    }

    const p0 = viewState.players[0];
    const p1 = viewState.players[1];
    $("p0-ready-pill").textContent = `${p0.name}: ${p0.ready ? "準備完了！" : "準備中"}`;
    $("p0-ready-pill").className = `badge ${p0.ready ? "badge-ok" : "badge-idle"}`;
    $("p1-ready-pill").textContent = `${p1.name}: ${p1.ready ? "準備完了！" : "準備中"}`;
    $("p1-ready-pill").className = `badge ${p1.ready ? "badge-ok" : "badge-idle"}`;

    // Jobs
    const jobList = $("job-list");
    jobList.innerHTML = "";
    for (const job of DATA.JOBS) {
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
    $("mulligan-left").textContent = String(p.mulligansLeft);
    const draftList = $("draft-skill-list");
    draftList.innerHTML = "";

    if (p.draftSkillIds.length === 0) {
      draftList.innerHTML = `<div class="muted small">← まず役職を選ぶとランダムに5枚のスキルが配られます。</div>`;
    } else {
      p.draftSkillIds.forEach((sid, idx) => {
        const def = DATA.getSkill(sid);
        if (!def) return;
        const el = document.createElement("div");
        el.className = `draft-card ${selectedMulligan.has(idx) ? "selected-mulligan" : ""}`;
        const costText = def.costLabel ? `マナ:${def.costLabel}` : `マナ:${def.cost}`;
        el.innerHTML = `
          <div class="skill-head">
            <span class="skill-title">${def.no} ${def.name}</span>
            <div class="skill-meta">
              <span class="pill pill-cost">${costText}</span>
              ${def.cd > 0 ? `<span class="pill pill-cd">CT:${def.cd}</span>` : ""}
              ${def.tags.map((t) => `<span class="pill pill-tag">${t}</span>`).join("")}
            </div>
          </div>
          <div class="skill-desc">${def.desc}</div>
        `;
        el.addEventListener("click", () => {
          if (p.ready || p.mulligansLeft <= 0) return;
          if (selectedMulligan.has(idx)) selectedMulligan.delete(idx);
          else selectedMulligan.add(idx);
          renderSetup();
        });
        draftList.appendChild(el);
      });
    }

    $("btn-mulligan").disabled = p.ready || p.mulligansLeft <= 0 || selectedMulligan.size === 0;
    const readyBtn = $("btn-ready");
    readyBtn.textContent = p.ready ? "準備完了をキャンセル" : "準備完了！";
    readyBtn.className = `btn btn-lg full ${p.ready ? "btn-secondary" : "btn-primary"}`;
    readyBtn.disabled = !p.jobId;
  }

  function renderHudCard(el, p, opp, isActive, isSelf) {
    const job = p.jobId && p.jobId !== "HIDDEN" ? DATA.getJob(p.jobId) : null;
    const eff = ENG.getEffectiveStats(p);
    const finalAcc = ENG.calcFinalAccuracy(p, opp);
    const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));

    const tags = [];
    if (p.activeLockon) tags.push("🎯 ロックオン(+50%)");
    if (p.activeArcherCharge) tags.push("🏹 弦引き(+4)");
    if (p.scytheActive) tags.push("🩸 大鎌装備中");
    if (p.dragonDescentActive) tags.push("🐉 龍臨");
    if (p.starWingActive) tags.push("🌌 星を呑む翼");
    if (p.starWingStoredDmg > 0) tags.push(`🌌 吸収反撃(+${Math.ceil(p.starWingStoredDmg * 0.5)})`);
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
    if (p.silenceTurns > 0) tags.push(`🔇 静寂(残${p.silenceTurns})`);
    if (p.healBlockTurns > 0) tags.push(`💀 回復無効(残${p.healBlockTurns})`);
    if (p.purityImmuneTurns > 0) tags.push(`🕊️ 聖潔(残${p.purityImmuneTurns})`);
    if (p.freeWillTurns > 0) tags.push(`🛡️ 自由意志(残${p.freeWillTurns})`);
    if (p.nonEuclideanTurns > 0) tags.push(`📐 非ユークリッド(残${p.nonEuclideanTurns})`);
    if (p.hellGateActive) tags.push("🔥 地獄門");
    if (p.manaTimeConvertActive) tags.push("⏳ 魔刻変換");
    if (p.cursedBookActive) tags.push("📕 呪われし書");
    if (p.nextSkillNegated) tags.push("🗡️ 次スキル無効");
    if (p.manaGainBonus > 0) tags.push(`💎 マナ+${p.manaGainBonus}`);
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
        <span class="stat-chip mana">💧 マナ: ${p.mana}</span>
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
    const ctrlIdx = getActiveControlPlayerIdx();
    const oppIdx = 1 - ctrlIdx;
    const actor = viewState.players[ctrlIdx];
    const opp = viewState.players[oppIdx];
    const isMyTurn = viewState.phase === "battle" && viewState.activePlayer === ctrlIdx;

    // Victory Banner
    const vBanner = $("victory-banner");
    if (viewState.phase === "finished") {
      vBanner.classList.remove("hidden");
      if (viewState.winner === "draw") {
        $("victory-title").textContent = "🏆 引き分け！両者相打ち！";
      } else {
        $("victory-title").textContent = `🏆 【${viewState.players[viewState.winner].name}】の勝利！！`;
      }
    } else {
      vBanner.classList.add("hidden");
    }

    // HUDs (Left = Opponent, Right = Self)
    renderHudCard($("hud-opp"), opp, actor, viewState.activePlayer === oppIdx && viewState.phase === "battle", false);
    renderHudCard($("hud-self"), actor, opp, viewState.activePlayer === ctrlIdx && viewState.phase === "battle", true);

    // Turn Banner
    const banner = $("turn-banner");
    if (viewState.phase === "finished") {
      banner.className = "turn-banner waiting";
      banner.textContent = "戦闘終了";
    } else if (isMyTurn && actor.bonusActionAvailable) {
      banner.className = "turn-banner instant";
      banner.textContent = `⚡ 【${actor.name}】［即効］発動中！もう1つ追加行動できます（Turn ${actor.turn + 1}）`;
    } else if (isMyTurn) {
      banner.className = "turn-banner";
      banner.textContent = `⚔️ 【${actor.name}】のターン（Turn ${actor.turn + 1}）— カードまたは通常攻撃を選択`;
    } else {
      banner.className = "turn-banner waiting";
      banner.textContent = `⏳ 【${viewState.players[viewState.activePlayer].name}】の行動を待っています...`;
    }

    // Basic Actions (Normal Attack + Active Trait Buttons side by side)
    const finalAcc = ENG.calcFinalAccuracy(actor, opp);
    $("normal-acc-hint").textContent = actor.blindTurns > 0 ? "失明中(不可)" : `確定率 ${finalAcc}%`;
    $("btn-normal-atk").disabled = !isMyTurn || actor.blindTurns > 0;
    $("btn-wait").disabled = !isMyTurn;

    const archerBtn = $("btn-archer-draw");
    archerBtn.classList.toggle("hidden", actor.jobId !== "archer");
    archerBtn.disabled = !isMyTurn;

    const scytheBtn = $("btn-discard-scythe");
    scytheBtn.classList.toggle("hidden", !actor.scytheActive);
    scytheBtn.disabled = !isMyTurn;

    // Top Row: Opponent Cards (mirrored per mockup: initial [2,1] on left, drawn [5..1] on right)
    renderOpponentCardRow($("opp-initial-cards"), [...opp.initialSlots].reverse());
    renderOpponentCardRow($("opp-drawn-cards"), [...opp.drawnSlots].reverse());

    // Bottom Row: Self Cards (drawn [1..5] on left, initial [1,2] on right)
    renderSelfCardRow($("self-drawn-cards"), actor.drawnSlots, ctrlIdx, isMyTurn);
    renderSelfCardRow($("self-initial-cards"), actor.initialSlots, ctrlIdx, isMyTurn);

    // RP Log Feed
    renderLogFeed();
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

  function renderOpponentCardRow(container, slots) {
    container.innerHTML = "";
    const finished = viewState && viewState.phase === "finished";
    for (const sl of slots) {
      const card = document.createElement("div");
      if (!finished && (sl.skillId === "HIDDEN" || !sl.revealed)) {
        card.className = "tcg-card opp-card hidden-card";
        card.innerHTML = `<div class="tcg-question">?</div>`;
      } else {
        const def = DATA.getSkill(sl.skillId);
        card.className = `tcg-card opp-card ${sl.exiled ? "exiled-card" : ""}`;
        const costLabel = def ? (def.costLabel || def.cost) : 0;
        card.innerHTML = `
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
        if (def) {
          const ttHtml = buildSkillTooltipHtml(def, sl, costLabel, "", "");
          card.addEventListener("mouseenter", (e) => showTooltip(e, ttHtml));
          card.addEventListener("mousemove", positionTooltip);
          card.addEventListener("mouseleave", hideTooltip);
        }
      }
      container.appendChild(card);
    }
  }

  function renderSelfCardRow(container, slots, ctrlIdx, isMyTurn) {
    container.innerHTML = "";
    const actor = viewState.players[ctrlIdx];

    for (const sl of slots) {
      const def = DATA.getSkill(sl.skillId);
      if (!def) continue;
      const check = ENG.canUseSlot(viewState, ctrlIdx, sl);
      const cost = ENG.getSkillCost(actor, def);
      const canClick = isMyTurn && check.ok;

      let extraNote = "";
      if (def.id === "055") extraNote = ` [現在固有確定率:${actor.goldenTrainAcc}%]`;
      if (def.id === "051") extraNote = ` [現在威力:${actor.skillDamageTaken + 3}]`;

      const card = document.createElement("button");
      card.type = "button";
      card.className = `tcg-card ${canClick ? "playable" : "disabled-card"} ${sl.exiled ? "exiled-card" : ""}`;
      card.innerHTML = `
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

      const ttHtml = buildSkillTooltipHtml(def, sl, cost, !check.ok ? check.reason : "", extraNote);
      card.addEventListener("mouseenter", (e) => showTooltip(e, ttHtml));
      card.addEventListener("mousemove", positionTooltip);
      card.addEventListener("mouseleave", hideTooltip);

      card.addEventListener("click", () => {
        if (!canClick) return;
        hideTooltip();
        if (def.id === "007") {
          openReloadModal(ctrlIdx, actor);
          return;
        }
        const rpText = $("input-rp-text").value;
        $("input-rp-text").value = "";
        handleIntent(ctrlIdx, {
          kind: "action",
          action: { type: "skill", skillId: sl.skillId, rpText }
        });
      });

      container.appendChild(card);
    }
  }

  function openReloadModal(ctrlIdx, actor) {
    const exiled = [...actor.initialSlots, ...actor.drawnSlots].filter((s) => s.exiled);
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
    $("btn-host").addEventListener("click", () => {
      NET.hostWithCode();
    });

    $("btn-copy-code").addEventListener("click", () => {
      const txt = $("host-code-text").textContent;
      navigator.clipboard?.writeText(txt).then(() => {
        $("btn-copy-code").textContent = "コピー済！";
        setTimeout(() => ($("btn-copy-code").textContent = "コピー"), 1500);
      });
    });

    $("btn-join").addEventListener("click", () => {
      NET.joinWithCode($("input-join-code").value);
    });

    $("btn-local").addEventListener("click", () => {
      localViewMode = "auto";
      NET.startLocal();
    });

    $("btn-preview-2p").addEventListener("click", () => {
      NET.cleanup();
      sessionMode = "local";
      myPlayerIdx = 0;
      localViewMode = "p0";
      selectedMulligan.clear();
      const myName = ($("input-player-name").value || "").trim() || "プレイヤー1";
      setConnBadge("2人対戦UIプレビュー", "badge-info");
      hostAuthState = ENG.createGameState({
        hideSecretInfo: true,
        p0Name: myName,
        p1Name: "対戦相手（P2）"
      });
      ENG.selectJob(hostAuthState, 0, "archer");
      ENG.selectJob(hostAuthState, 1, "samurai");
      ENG.setPlayerReady(hostAuthState, 0, true, myName);
      ENG.setPlayerReady(hostAuthState, 1, true, "対戦相手（P2）");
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

    $("btn-toggle-manual").addEventListener("click", () => {
      $("manual-p2p-box").classList.toggle("hidden");
    });

    $("btn-manual-offer").addEventListener("click", async () => {
      try {
        const code = await NET.createManualOffer();
        $("ta-manual-out").value = code;
      } catch (e) {
        setLobbyStatus(`エラー: ${e.message}`, "error");
      }
    });

    $("btn-manual-guest").addEventListener("click", async () => {
      try {
        const code = await NET.acceptManualOffer($("ta-manual-in").value);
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
      sessionMode = "none";
      localViewMode = "auto";
      hostAuthState = null;
      viewState = null;
      selectedMulligan.clear();
      $("host-code-box").classList.add("hidden");
      $("lobby-status").classList.add("hidden");
      $("view-switcher").classList.add("hidden");
      setConnBadge("オフライン", "badge-idle");
      showScreen("lobby");
    };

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
      handleIntent(ctrlIdx, { kind: "action", action: { type: "normal_attack", rpText } });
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

    // Skill Codex Modal
    let codexTab = "all";
    const renderCodex = () => {
      const q = ($("codex-search").value || "").trim().toLowerCase();
      let list = [];
      if (codexTab === "all") list = [...DATA.INITIAL_SKILLS, ...DATA.getPoolSkills()];
      else if (codexTab === "numbered") list = DATA.getPoolSkills();
      else list = DATA.INITIAL_SKILLS;

      if (q) {
        list = list.filter((s) => {
          const hay = `${s.no} ${s.name} ${s.categoryLabel || ""} ${(s.tags || []).join(" ")} ${s.desc || ""}`.toLowerCase();
          return hay.includes(q);
        });
      }

      $("codex-tab-all").className = `btn btn-sm ${codexTab === "all" ? "btn-primary" : "btn-secondary"}`;
      $("codex-tab-numbered").className = `btn btn-sm ${codexTab === "numbered" ? "btn-primary" : "btn-secondary"}`;
      $("codex-tab-initial").className = `btn btn-sm ${codexTab === "initial" ? "btn-primary" : "btn-secondary"}`;
      $("codex-count").textContent = `${list.length} 件表示中`;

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
    const total = DATA.getPoolSkills().length;
    $("pool-badge").textContent = `収録スキル: ${total}種${customCount > 0 ? ` (カスタム+${customCount})` : ""}`;
    showScreen("lobby");
  }

  init();
})();
