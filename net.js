// Myoct! RPCG - P2P Invite-Code Networking (PeerJS WebRTC 2P/3P + Manual SDP Fallback + Local 2P/3P)

window.MYOCT_NET = (function () {
  const ICE_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" }
    ]
  };

  let mode = "none"; // "local" | "host" | "guest" | "spectator"
  let peer = null;
  let conn = null; // guest / spectator connection to host
  let guestConns = {}; // host -> { 1: DataConnection, 2: DataConnection }
  let hostReadyNotified = false;
  let spectatorConns = [];
  let rtcPc = null;
  let rtcDc = null;
  let roomCode = "";
  let currentGameMode = "normal"; // "normal" | "free" | "draft" | "lawless" | "verify"
  let currentPlayerCount = 2; // 2 | 3

  // Random Matchmaking (Serverless PeerJS Queue-Beacon + Ephemeral Room Handoff)
  const QM_SLOT_COUNT = 6;
  const QM_PROBE_TIMEOUT_MS = 2600;
  const QM_REDIRECT_TTL_MS = 8000;
  let qmActive = false;
  let qmToken = 0;
  let qmBeaconPeer = null;
  let qmProbePeer = null;
  let qmPendingRedirects = [];
  let isRandomMatchRoom = false;

  function normalizeGameMode(m) {
    if (m === true || m === "verify") return "verify";
    if (m === "free") return "free";
    if (m === "draft") return "draft";
    if (m === "lawless") return "lawless";
    return "normal";
  }

  function normalizePlayerCount(n, gm = "normal") {
    if (gm === "lawless") return 3;
    return Number(n) === 3 ? 3 : 2;
  }

  function getModeInfo(gm, playerCount = 2) {
    if (gm === "lawless") {
      return { prefix: "myoct3-lawless-", label: "LAWLESS", title: "🔥 無法モード【3人戦】" };
    }
    const p3 = normalizePlayerCount(playerCount, gm) === 3;
    const p3Suffix = p3 ? "3" : "";
    const p3Label = p3 ? "【3人戦】" : "";
    if (gm === "verify") {
      return { prefix: `myoct${p3Suffix}-test-`, label: `TEST${p3Suffix}`, title: `🧪 検証モード${p3Label}` };
    }
    if (gm === "free") {
      return { prefix: `myoct${p3Suffix}-free-`, label: `FREE${p3Suffix}`, title: `🃏 自由編成モード${p3Label}` };
    }
    if (gm === "draft") {
      return { prefix: `myoct${p3Suffix}-draft-`, label: `DRAFT${p3Suffix}`, title: `🎯 ドラフト戦闘${p3Label}` };
    }
    return { prefix: `myoct${p3Suffix}-rpcg-`, label: `MYOCT${p3Suffix}`, title: `通常モード${p3Label}` };
  }

  function checkCodeModeMismatch(rawUpper, gm, playerCount) {
    const expected = getModeInfo(gm, playerCount).label;
    const m = rawUpper.match(/^(LAWLESS|MYOCT3|FREE3|DRAFT3|TEST3|MYOCT|FREE|DRAFT|TEST)-/);
    if (m && m[1] !== expected) {
      return `モード/人数不一致：このコードは「${m[1]}-」専用です。同じ人数（2人/3人）とモードを選択してから接続してください。`;
    }
    return null;
  }

  let callbacks = {
    onStatus: () => {},
    onConnected: () => {},
    onMessage: () => {},
    onDisconnect: () => {},
    onSpectatorJoin: () => {},
    onSpectatorCount: () => {},
    onRandomMatchState: () => {}
  };

  function setCallbacks(cbs) {
    callbacks = { ...callbacks, ...cbs };
  }

  function genRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function normalizeCode(input) {
    return (input || "")
      .trim()
      .toUpperCase()
      .replace(/^(LAWLESS|MYOCT3|FREE3|DRAFT3|TEST3|MYOCT|FREE|DRAFT|TEST)-?/i, "")
      .replace(/[^A-Z0-9]/g, "");
  }

  function releaseBeacon() {
    try { if (qmBeaconPeer) qmBeaconPeer.destroy(); } catch {}
    qmBeaconPeer = null;
    qmPendingRedirects = [];
  }

  function releaseProbe() {
    try { if (qmProbePeer) qmProbePeer.destroy(); } catch {}
    qmProbePeer = null;
  }

  function cleanup() {
    qmToken += 1;
    const wasQm = qmActive;
    qmActive = false;
    isRandomMatchRoom = false;
    releaseBeacon();
    releaseProbe();
    try { if (conn) conn.close(); } catch {}
    for (const k of Object.keys(guestConns)) {
      try { if (guestConns[k]) guestConns[k].close(); } catch {}
    }
    guestConns = {};
    hostReadyNotified = false;
    for (const sc of spectatorConns) {
      try { sc.close(); } catch {}
    }
    spectatorConns = [];
    try { if (peer) peer.destroy(); } catch {}
    try { if (rtcDc) rtcDc.close(); } catch {}
    try { if (rtcPc) rtcPc.close(); } catch {}
    conn = null;
    peer = null;
    rtcDc = null;
    rtcPc = null;
    roomCode = "";
    mode = "none";
    callbacks.onSpectatorCount(0);
    if (wasQm) {
      callbacks.onRandomMatchState({ active: false, phase: "idle" });
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", () => {
      releaseBeacon();
      releaseProbe();
    });
  }

  function startLocal(gameMode = "normal", playerCount = 2) {
    cleanup();
    mode = "local";
    currentGameMode = normalizeGameMode(gameMode);
    currentPlayerCount = normalizePlayerCount(playerCount, currentGameMode);
    const info = getModeInfo(currentGameMode, currentPlayerCount);
    callbacks.onStatus(
      `${info.title}（ローカル${currentPlayerCount}人対戦）`,
      "connected"
    );
    callbacks.onConnected({
      mode: "local",
      playerIdx: 0,
      playerCount: currentPlayerCount,
      gameMode: currentGameMode,
      verifyMode: currentGameMode === "verify",
      freeDeckMode: currentGameMode === "free",
      draftBattleMode: currentGameMode === "draft",
      lawlessMode: currentGameMode === "lawless"
    });
  }

  // --- PeerJS Invite-Code P2P (2P & 3P) ---

  function hostWithCode(gameMode = "normal", playerCount = 2) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。インターネット接続を確認するか、手動P2P接続をお使いください。", "error");
      return null;
    }
    mode = "host";
    currentGameMode = normalizeGameMode(gameMode);
    currentPlayerCount = normalizePlayerCount(playerCount, currentGameMode);
    roomCode = genRoomCode();
    const info = getModeInfo(currentGameMode, currentPlayerCount);
    const peerId = info.prefix + roomCode;
    callbacks.onStatus("招待コードを生成中...", "connecting");

    peer = new window.Peer(peerId, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      const waitMsg = currentPlayerCount === 3
        ? `招待コード【${info.label}-${roomCode}】で待機中... 参加人数 1/3（あと2人待機中）`
        : `${currentGameMode !== "normal" ? info.title + " " : ""}招待コード【${info.label}-${roomCode}】で待機中... 相手の参加を待っています`;
      callbacks.onStatus(waitMsg, "waiting", `${info.label}-${roomCode}`);
    });

    peer.on("connection", (incoming) => {
      const role = incoming.metadata && incoming.metadata.role ? incoming.metadata.role : "player";
      if (role === "spectator") {
        wireSpectatorConn(incoming);
        return;
      }

      // Find open player slot (1 for 2P; 1 or 2 for 3P)
      let assignedIdx = -1;
      for (let slot = 1; slot < currentPlayerCount; slot++) {
        if (!guestConns[slot] || !guestConns[slot].open) {
          assignedIdx = slot;
          break;
        }
      }

      if (assignedIdx === -1) {
        incoming.on("open", () => {
          incoming.send({
            type: "reject",
            message: "定員に達しています。観戦する場合は「👁 観戦で参加」を押してください。"
          });
          setTimeout(() => { try { incoming.close(); } catch {} }, 250);
        });
        return;
      }

      guestConns[assignedIdx] = incoming;
      wireHostGuestConn(incoming, assignedIdx);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(`接続エラー: ${err.type || err.message}`, "error");
    });

    return `${info.label}-${roomCode}`;
  }

  function wireHostGuestConn(c, guestIdx) {
    c.on("open", () => {
      // Tell guest its assigned seat index
      c.send({
        type: "assign_idx",
        playerIdx: guestIdx,
        playerCount: currentPlayerCount,
        gameMode: currentGameMode
      });

      const connectedCount = 1 + Object.values(guestConns).filter((x) => x && x.open).length;
      if (qmPendingRedirects.length > 0) {
        qmPendingRedirects.shift();
      }
      if (!hostReadyNotified) {
        hostReadyNotified = true;
        callbacks.onConnected({
          mode: "host",
          playerIdx: 0,
          playerCount: currentPlayerCount,
          gameMode: currentGameMode,
          verifyMode: currentGameMode === "verify",
          freeDeckMode: currentGameMode === "free",
          draftBattleMode: currentGameMode === "draft",
          lawlessMode: currentGameMode === "lawless"
        });
      }

      if (connectedCount < currentPlayerCount) {
        const info = getModeInfo(currentGameMode, currentPlayerCount);
        if (isRandomMatchRoom) {
          callbacks.onStatus(
            `🎲 ランダムマッチ待機中...（${info.title} / ${connectedCount}/${currentPlayerCount}人）あと${currentPlayerCount - connectedCount}人待機中`,
            "waiting"
          );
          callbacks.onRandomMatchState({
            active: true,
            phase: "waiting",
            connectedCount,
            playerCount: currentPlayerCount,
            title: info.title
          });
        } else {
          callbacks.onStatus(
            `P${guestIdx + 1}が参加！（${connectedCount}/${currentPlayerCount}人）招待コード【${info.label}-${roomCode}】であと${currentPlayerCount - connectedCount}人待機中...`,
            "waiting",
            `${info.label}-${roomCode}`
          );
        }
      } else {
        if (isRandomMatchRoom) {
          releaseBeacon();
          qmActive = false;
          callbacks.onRandomMatchState({ active: false, phase: "matched" });
          callbacks.onStatus(`🎲 ランダムマッチ成立！（${currentPlayerCount}人全員揃いました）`, "connected");
        } else {
          callbacks.onStatus(`P2P接続完了！（全員揃いました: ${currentPlayerCount}人戦）`, "connected");
        }
      }
    });
    c.on("data", (data) => {
      callbacks.onMessage(data, guestIdx);
    });
    c.on("close", () => {
      delete guestConns[guestIdx];
      callbacks.onStatus(`P${guestIdx + 1}とのP2P接続が切断されました。`, "error");
      callbacks.onDisconnect(guestIdx);
    });
    c.on("error", (err) => {
      callbacks.onStatus(`P${guestIdx + 1}通信エラー: ${err.message || err}`, "error");
    });
  }

  function joinWithCode(inputCode, gameMode = "normal", playerCount = 2) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。手動P2P接続をお使いください。", "error");
      return;
    }
    const gm = normalizeGameMode(gameMode);
    const pc = normalizePlayerCount(playerCount, gm);
    const rawUpper = (inputCode || "").trim().toUpperCase();
    const mismatch = checkCodeModeMismatch(rawUpper, gm, pc);
    if (mismatch) {
      callbacks.onStatus(mismatch, "error");
      return;
    }

    const clean = normalizeCode(inputCode);
    if (clean.length < 4) {
      callbacks.onStatus("正しい招待コードを入力してください。", "error");
      return;
    }

    mode = "guest";
    currentGameMode = gm;
    currentPlayerCount = pc;
    roomCode = clean;
    const info = getModeInfo(currentGameMode, currentPlayerCount);
    callbacks.onStatus(`ルーム【${info.label}-${clean}】へP2P接続中...`, "connecting");

    peer = new window.Peer(undefined, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      conn = peer.connect(info.prefix + clean, {
        reliable: true,
        metadata: { role: "player" }
      });
      let assigned = false;
      conn.on("open", () => {
        callbacks.onStatus(`ホストへ接続完了！席割り当て待機中...`, "connecting");
      });
      conn.on("data", (data) => {
        if (data && data.type === "assign_idx" && !assigned) {
          assigned = true;
          const seatIdx = Number(data.playerIdx) || 1;
          callbacks.onStatus(`P2P接続完了！（ゲスト / P${seatIdx + 1}）`, "connected");
          callbacks.onConnected({
            mode: "guest",
            playerIdx: seatIdx,
            playerCount: currentPlayerCount,
            gameMode: currentGameMode,
            verifyMode: currentGameMode === "verify",
            freeDeckMode: currentGameMode === "free",
            draftBattleMode: currentGameMode === "draft",
            lawlessMode: currentGameMode === "lawless"
          });
          return;
        }
        callbacks.onMessage(data, 0);
      });
      conn.on("close", () => {
        callbacks.onStatus("ホストとのP2P接続が切断されました。", "error");
        callbacks.onDisconnect(0);
      });
      conn.on("error", (err) => {
        callbacks.onStatus(`通信エラー: ${err.message || err}`, "error");
      });
    });

    peer.on("error", (err) => {
      callbacks.onStatus(
        `接続失敗: ${err.type === "peer-unavailable" ? "ルームが見つかりません（招待コード、または人数/モードの一致を確認してください）" : (err.message || err.type)}`,
        "error"
      );
    });
  }

  function spectateWithCode(inputCode, gameMode = "normal", playerCount = 2) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。", "error");
      return;
    }
    const gm = normalizeGameMode(gameMode);
    const pc = normalizePlayerCount(playerCount, gm);
    const rawUpper = (inputCode || "").trim().toUpperCase();
    const mismatch = checkCodeModeMismatch(rawUpper, gm, pc);
    if (mismatch) {
      callbacks.onStatus(mismatch, "error");
      return;
    }

    const clean = normalizeCode(inputCode);
    if (clean.length < 4) {
      callbacks.onStatus("正しい招待コードを入力してください。", "error");
      return;
    }

    mode = "spectator";
    currentGameMode = gm;
    currentPlayerCount = pc;
    roomCode = clean;
    const info = getModeInfo(currentGameMode, currentPlayerCount);
    callbacks.onStatus(`ルーム【${info.label}-${clean}】へ観戦接続中...`, "connecting");

    peer = new window.Peer(undefined, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      conn = peer.connect(info.prefix + clean, {
        reliable: true,
        metadata: { role: "spectator" }
      });
      conn.on("open", () => {
        callbacks.onStatus(`👁 観戦接続完了！（${info.label}-${clean}）`, "connected");
        callbacks.onConnected({
          mode: "spectator",
          playerIdx: -1,
          playerCount: currentPlayerCount,
          gameMode: currentGameMode,
          verifyMode: currentGameMode === "verify",
          freeDeckMode: currentGameMode === "free",
          draftBattleMode: currentGameMode === "draft",
          lawlessMode: currentGameMode === "lawless"
        });
      });
      conn.on("data", (data) => {
        callbacks.onMessage(data, 0);
      });
      conn.on("close", () => {
        callbacks.onStatus("観戦接続が終了しました。", "error");
        callbacks.onDisconnect(0);
      });
      conn.on("error", (err) => {
        callbacks.onStatus(`観戦通信エラー: ${err.message || err}`, "error");
      });
    });

    peer.on("error", (err) => {
      callbacks.onStatus(
        `観戦接続失敗: ${err.type === "peer-unavailable" ? "ルームが見つかりません（招待コード、または人数/モードの一致を確認してください）" : (err.message || err.type)}`,
        "error"
      );
    });
  }

  function wireSpectatorConn(sc) {
    sc.on("open", () => {
      spectatorConns.push(sc);
      callbacks.onSpectatorCount(spectatorConns.length);
      callbacks.onSpectatorJoin(sc);
    });
    sc.on("close", () => {
      spectatorConns = spectatorConns.filter((c) => c !== sc);
      callbacks.onSpectatorCount(spectatorConns.length);
    });
    sc.on("error", () => {
      spectatorConns = spectatorConns.filter((c) => c !== sc);
      callbacks.onSpectatorCount(spectatorConns.length);
    });
  }

  function sendSpectators(msg) {
    for (const sc of spectatorConns) {
      if (sc && sc.open) {
        try { sc.send(msg); } catch {}
      }
    }
  }

  // --- Serverless Random Matchmaking (PeerJS Queue-Beacon + Room Handoff) ---

  function getBeaconId(info, slotIdx) {
    return `myoct-qm-${info.prefix}${slotIdx}`;
  }

  function probeSingleBeacon(probePeer, beaconId, myToken) {
    return new Promise((resolve) => {
      if (myToken !== qmToken || !probePeer || probePeer.destroyed) {
        resolve({ status: "cancelled" });
        return;
      }
      let settled = false;
      let c = null;
      let timer = null;

      const done = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { probePeer.off("error", onPeerErr); } catch {}
        try { if (c) c.close(); } catch {}
        resolve(result);
      };

      const onPeerErr = (err) => {
        if (err && err.type === "peer-unavailable") {
          done({ status: "empty" });
        }
      };

      probePeer.on("error", onPeerErr);
      timer = setTimeout(() => done({ status: "timeout" }), QM_PROBE_TIMEOUT_MS);

      try {
        c = probePeer.connect(beaconId, {
          reliable: true,
          metadata: { role: "qm_join" }
        });
      } catch {
        done({ status: "empty" });
        return;
      }

      c.on("data", (data) => {
        if (!data || typeof data !== "object") return;
        if (data.type === "qm_redirect" && data.roomCode) {
          done({ status: "redirect", roomCode: String(data.roomCode) });
        } else if (data.type === "qm_full") {
          done({ status: "full" });
        }
      });
      c.on("close", () => done({ status: "empty" }));
      c.on("error", () => done({ status: "empty" }));
    });
  }

  function openProbePeer(myToken) {
    return new Promise((resolve, reject) => {
      if (myToken !== qmToken) {
        reject(new Error("cancelled"));
        return;
      }
      const p = new window.Peer(undefined, {
        config: ICE_CONFIG,
        debug: 1
      });
      qmProbePeer = p;
      const timer = setTimeout(() => {
        try { p.destroy(); } catch {}
        reject(new Error("probe-open-timeout"));
      }, 6000);
      p.on("open", () => {
        clearTimeout(timer);
        if (myToken !== qmToken) {
          try { p.destroy(); } catch {}
          reject(new Error("cancelled"));
          return;
        }
        resolve(p);
      });
      p.on("error", (err) => {
        if (!p.open) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });
  }

  function hostRandomRoomAndBeacon(gm, pc, info, myToken) {
    if (myToken !== qmToken) return;
    mode = "host";
    currentGameMode = gm;
    currentPlayerCount = pc;
    isRandomMatchRoom = true;
    roomCode = genRoomCode();
    const gamePeerId = info.prefix + roomCode;

    peer = new window.Peer(gamePeerId, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      if (myToken !== qmToken) return;
      claimBeaconSlot(0, 0);
    });

    peer.on("connection", (incoming) => {
      const role = incoming.metadata && incoming.metadata.role ? incoming.metadata.role : "player";
      if (role === "spectator") {
        wireSpectatorConn(incoming);
        return;
      }
      let assignedIdx = -1;
      for (let slot = 1; slot < currentPlayerCount; slot++) {
        if (!guestConns[slot] || !guestConns[slot].open) {
          assignedIdx = slot;
          break;
        }
      }
      if (assignedIdx === -1) {
        incoming.on("open", () => {
          incoming.send({
            type: "reject",
            message: "定員に達しています。"
          });
          setTimeout(() => { try { incoming.close(); } catch {} }, 250);
        });
        return;
      }
      guestConns[assignedIdx] = incoming;
      wireHostGuestConn(incoming, assignedIdx);
    });

    peer.on("error", (err) => {
      if (myToken !== qmToken) return;
      callbacks.onStatus(`ランダムマッチ接続エラー: ${err.type || err.message}`, "error");
    });

    function claimBeaconSlot(slotIdx, raceRetryCount) {
      if (myToken !== qmToken || mode !== "host") return;
      if (slotIdx >= QM_SLOT_COUNT) {
        // Fallback: keep hosting room and wait, notify user
        callbacks.onStatus("ランダムマッチ待機列が混雑しています。しばらくしてから再度お試しください。", "error");
        cleanup();
        return;
      }

      const beaconId = getBeaconId(info, slotIdx);
      releaseBeacon();
      const bp = new window.Peer(beaconId, {
        config: ICE_CONFIG,
        debug: 1
      });
      qmBeaconPeer = bp;

      bp.on("open", () => {
        if (myToken !== qmToken) {
          releaseBeacon();
          return;
        }
        const connectedCount = 1 + Object.values(guestConns).filter((x) => x && x.open).length;
        callbacks.onStatus(
          `🎲 ランダムマッチ待機中...（${info.title} / ${connectedCount}/${pc}人）対戦相手を探しています`,
          "waiting"
        );
        callbacks.onRandomMatchState({
          active: true,
          phase: "waiting",
          connectedCount,
          playerCount: pc,
          title: info.title
        });
      });

      bp.on("connection", (inc) => {
        inc.on("open", () => {
          const now = Date.now();
          qmPendingRedirects = qmPendingRedirects.filter((ts) => now - ts < QM_REDIRECT_TTL_MS);
          const openGuests = Object.values(guestConns).filter((x) => x && x.open).length;
          const totalReserved = 1 + openGuests + qmPendingRedirects.length;
          if (mode === "host" && totalReserved < currentPlayerCount) {
            qmPendingRedirects.push(now);
            inc.send({ type: "qm_redirect", roomCode });
          } else {
            inc.send({ type: "qm_full" });
          }
          setTimeout(() => { try { inc.close(); } catch {} }, 400);
        });
      });

      bp.on("error", async (err) => {
        if (myToken !== qmToken) return;
        if (err && err.type === "unavailable-id") {
          releaseBeacon();
          // Race-condition resolution: someone else may have just claimed this slot.
          if (raceRetryCount < 1) {
            await new Promise((r) => setTimeout(r, 250));
            if (myToken !== qmToken) return;
            try {
              const p = await openProbePeer(myToken);
              const res = await probeSingleBeacon(p, beaconId, myToken);
              releaseProbe();
              if (myToken !== qmToken) return;
              if (res.status === "redirect" && res.roomCode) {
                callbacks.onStatus(`🎲 対戦相手を発見！ルームへ接続中...`, "connecting");
                callbacks.onRandomMatchState({ active: false, phase: "connecting" });
                joinWithCode(res.roomCode, gm, pc);
                return;
              }
            } catch {
              releaseProbe();
            }
          }
          if (myToken !== qmToken) return;
          claimBeaconSlot(slotIdx + 1, 0);
        }
      });
    }
  }

  async function startRandomMatch(gameMode = "normal", playerCount = 2) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。インターネット接続を確認してください。", "error");
      return;
    }
    const gm = normalizeGameMode(gameMode);
    const pc = normalizePlayerCount(playerCount, gm);
    const info = getModeInfo(gm, pc);
    qmToken += 1;
    const myToken = qmToken;
    qmActive = true;

    callbacks.onStatus(`🎲 ランダムマッチ検索中...（${info.title}）`, "connecting");
    callbacks.onRandomMatchState({
      active: true,
      phase: "searching",
      connectedCount: 1,
      playerCount: pc,
      title: info.title
    });

    let foundRoomCode = null;
    try {
      const p = await openProbePeer(myToken);
      for (let slotIdx = 0; slotIdx < QM_SLOT_COUNT; slotIdx++) {
        if (myToken !== qmToken) return;
        const res = await probeSingleBeacon(p, getBeaconId(info, slotIdx), myToken);
        if (res.status === "cancelled") return;
        if (res.status === "redirect" && res.roomCode) {
          foundRoomCode = res.roomCode;
          break;
        }
      }
      releaseProbe();
    } catch {
      releaseProbe();
      if (myToken !== qmToken) return;
    }

    if (myToken !== qmToken) return;

    if (foundRoomCode) {
      qmActive = false;
      callbacks.onRandomMatchState({ active: false, phase: "connecting" });
      callbacks.onStatus(`🎲 対戦相手を発見！（${info.title}）P2P接続中...`, "connecting");
      joinWithCode(foundRoomCode, gm, pc);
      return;
    }

    // Nobody waiting -> become Host and advertise on a Queue Beacon
    hostRandomRoomAndBeacon(gm, pc, info, myToken);
  }

  function cancelRandomMatch() {
    if (!qmActive && !isRandomMatchRoom) return;
    cleanup();
    callbacks.onStatus("ランダムマッチをキャンセルしました。", "");
  }

  // --- Manual Serverless WebRTC SDP Fallback (2P) ---

  async function createManualOffer(gameMode = "normal") {
    cleanup();
    mode = "host";
    currentGameMode = normalizeGameMode(gameMode);
    currentPlayerCount = 2;
    rtcPc = new RTCPeerConnection(ICE_CONFIG);
    rtcDc = rtcPc.createDataChannel("myoct", { ordered: true });
    wireDataChannel(rtcDc, 0);

    const offer = await rtcPc.createOffer();
    await rtcPc.setLocalDescription(offer);
    await waitForIceGathering(rtcPc);

    const code = btoa(unescape(encodeURIComponent(JSON.stringify(rtcPc.localDescription))));
    callbacks.onStatus("オファーコード生成完了。相手に送り、返ってきたアンサーコードを貼り付けてください。", "waiting");
    return code;
  }

  async function acceptManualOffer(offerCode, gameMode = "normal") {
    cleanup();
    mode = "guest";
    currentGameMode = normalizeGameMode(gameMode);
    currentPlayerCount = 2;
    const desc = JSON.parse(decodeURIComponent(escape(atob(offerCode.trim()))));
    rtcPc = new RTCPeerConnection(ICE_CONFIG);
    rtcPc.ondatachannel = (ev) => {
      rtcDc = ev.channel;
      wireDataChannel(rtcDc, 1);
    };
    await rtcPc.setRemoteDescription(desc);
    const answer = await rtcPc.createAnswer();
    await rtcPc.setLocalDescription(answer);
    await waitForIceGathering(rtcPc);

    const code = btoa(unescape(encodeURIComponent(JSON.stringify(rtcPc.localDescription))));
    callbacks.onStatus("アンサーコード生成完了。ホストに送ってください。接続を待機中...", "waiting");
    return code;
  }

  async function acceptManualAnswer(answerCode) {
    if (!rtcPc) throw new Error("先にオファーコードを生成してください。");
    const desc = JSON.parse(decodeURIComponent(escape(atob(answerCode.trim()))));
    await rtcPc.setRemoteDescription(desc);
  }

  function waitForIceGathering(pc) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, 4000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  }

  function wireDataChannel(dc, playerIdx) {
    dc.onopen = () => {
      callbacks.onStatus(`手動P2P接続完了！（${playerIdx === 0 ? "ホスト / P1" : "ゲスト / P2"}）`, "connected");
      callbacks.onConnected({
        mode: playerIdx === 0 ? "host" : "guest",
        playerIdx,
        playerCount: 2,
        gameMode: currentGameMode,
        verifyMode: currentGameMode === "verify",
        freeDeckMode: currentGameMode === "free",
        draftBattleMode: currentGameMode === "draft"
      });
    };
    dc.onmessage = (ev) => {
      try {
        callbacks.onMessage(JSON.parse(ev.data), playerIdx === 0 ? 1 : 0);
      } catch {}
    };
    dc.onclose = () => {
      callbacks.onStatus("P2P接続が切断されました。", "error");
      callbacks.onDisconnect(playerIdx === 0 ? 1 : 0);
    };
  }

  function sendTo(playerIdx, msg) {
    const c = guestConns[playerIdx];
    if (c && c.open) {
      c.send(msg);
      return true;
    }
    if (playerIdx === 1 && rtcDc && rtcDc.readyState === "open") {
      rtcDc.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  function send(msg) {
    if (mode === "host") {
      let sentAny = false;
      for (const k of Object.keys(guestConns)) {
        const c = guestConns[k];
        if (c && c.open) {
          c.send(msg);
          sentAny = true;
        }
      }
      if (rtcDc && rtcDc.readyState === "open") {
        rtcDc.send(JSON.stringify(msg));
        sentAny = true;
      }
      return sentAny;
    }
    if (conn && conn.open) {
      conn.send(msg);
      return true;
    }
    if (rtcDc && rtcDc.readyState === "open") {
      rtcDc.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  return {
    setCallbacks,
    cleanup,
    startLocal,
    hostWithCode,
    joinWithCode,
    spectateWithCode,
    startRandomMatch,
    cancelRandomMatch,
    isRandomMatching: () => qmActive,
    createManualOffer,
    acceptManualOffer,
    acceptManualAnswer,
    send,
    sendTo,
    sendSpectators,
    getSpectatorCount: () => spectatorConns.length,
    getMode: () => mode
  };
})();
