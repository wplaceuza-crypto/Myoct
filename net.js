// Myoct! RPCG - P2P Invite-Code Networking (PeerJS WebRTC + Manual SDP Fallback + Local 2P)

window.MYOCT_NET = (function () {
  const PREFIX_NORMAL = "myoct-rpcg-";
  const PREFIX_FREE = "myoct-free-";
  const PREFIX_DRAFT = "myoct-draft-";
  const PREFIX_VERIFY = "myoct-test-";
  const ICE_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" }
    ]
  };

  let mode = "none"; // "local" | "host" | "guest" | "spectator"
  let peer = null;
  let conn = null;
  let spectatorConns = [];
  let rtcPc = null;
  let rtcDc = null;
  let roomCode = "";
  let currentGameMode = "normal"; // "normal" | "free" | "verify"

  function normalizeGameMode(m) {
    if (m === true || m === "verify") return "verify";
    if (m === "free") return "free";
    if (m === "draft") return "draft";
    return "normal";
  }

  function getModeInfo(gm) {
    if (gm === "verify") return { prefix: PREFIX_VERIFY, label: "TEST", title: "🧪 検証モード" };
    if (gm === "free") return { prefix: PREFIX_FREE, label: "FREE", title: "🃏 自由編成モード" };
    if (gm === "draft") return { prefix: PREFIX_DRAFT, label: "DRAFT", title: "🎯 ドラフト戦闘" };
    return { prefix: PREFIX_NORMAL, label: "MYOCT", title: "通常モード" };
  }

  function checkCodeModeMismatch(rawUpper, gm) {
    if (rawUpper.startsWith("TEST-") && gm !== "verify") {
      return "モード不一致：このコードは「検証モード」専用です。検証モードを選んでから接続してください。";
    }
    if (rawUpper.startsWith("FREE-") && gm !== "free") {
      return "モード不一致：このコードは「自由編成モード」専用です。自由編成モードを選んでから接続してください。";
    }
    if (rawUpper.startsWith("DRAFT-") && gm !== "draft") {
      return "モード不一致：このコードは「ドラフト戦闘」専用です。ドラフト戦闘を選んでから接続してください。";
    }
    if (rawUpper.startsWith("MYOCT-") && gm !== "normal") {
      return "モード不一致：このコードは「通常モード」専用です。通常モードを選んでから接続してください。";
    }
    return null;
  }

  let callbacks = {
    onStatus: () => {},
    onConnected: () => {},
    onMessage: () => {},
    onDisconnect: () => {},
    onSpectatorJoin: () => {},
    onSpectatorCount: () => {}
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
      .replace(/^(MYOCT|FREE|DRAFT|TEST)-?/i, "")
      .replace(/[^A-Z0-9]/g, "");
  }

  function cleanup() {
    try { if (conn) conn.close(); } catch {}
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
  }

  function startLocal(gameMode = "normal") {
    cleanup();
    mode = "local";
    currentGameMode = normalizeGameMode(gameMode);
    const info = getModeInfo(currentGameMode);
    callbacks.onStatus(
      currentGameMode === "normal" ? "ローカル2人対戦モード（1PCテスト用）" : `${info.title}（ローカル2人対戦）`,
      "connected"
    );
    callbacks.onConnected({
      mode: "local",
      playerIdx: 0,
      gameMode: currentGameMode,
      verifyMode: currentGameMode === "verify",
      freeDeckMode: currentGameMode === "free",
      draftBattleMode: currentGameMode === "draft"
    });
  }

  // --- PeerJS Invite-Code P2P ---

  function hostWithCode(gameMode = "normal") {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。インターネット接続を確認するか、手動P2P接続をお使いください。", "error");
      return null;
    }
    mode = "host";
    currentGameMode = normalizeGameMode(gameMode);
    roomCode = genRoomCode();
    const info = getModeInfo(currentGameMode);
    const peerId = info.prefix + roomCode;
    callbacks.onStatus("招待コードを生成中...", "connecting");

    peer = new window.Peer(peerId, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      callbacks.onStatus(
        `${currentGameMode !== "normal" ? info.title + " " : ""}招待コード【${info.label}-${roomCode}】で待機中... 相手の参加を待っています`,
        "waiting",
        `${info.label}-${roomCode}`
      );
    });

    peer.on("connection", (incoming) => {
      const role = incoming.metadata && incoming.metadata.role ? incoming.metadata.role : "player";
      if (role === "spectator") {
        wireSpectatorConn(incoming);
        return;
      }
      if (conn && conn.open) {
        incoming.on("open", () => {
          incoming.send({
            type: "reject",
            message: "すでに対戦相手が参加しています。観戦する場合は「👁 観戦で参加」を押してください。"
          });
          setTimeout(() => { try { incoming.close(); } catch {} }, 250);
        });
        return;
      }
      conn = incoming;
      wirePeerConn(conn, 0);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(`接続エラー: ${err.type || err.message}`, "error");
    });

    return `${info.label}-${roomCode}`;
  }

  function joinWithCode(inputCode, gameMode = "normal") {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。手動P2P接続をお使いください。", "error");
      return;
    }
    const gm = normalizeGameMode(gameMode);
    const rawUpper = (inputCode || "").trim().toUpperCase();
    const mismatch = checkCodeModeMismatch(rawUpper, gm);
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
    roomCode = clean;
    const info = getModeInfo(currentGameMode);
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
      wirePeerConn(conn, 1);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(
        `接続失敗: ${err.type === "peer-unavailable" ? "ルームが見つかりません（招待コード、またはモードの一致を確認してください）" : (err.message || err.type)}`,
        "error"
      );
    });
  }

  function spectateWithCode(inputCode, gameMode = "normal") {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。", "error");
      return;
    }
    const gm = normalizeGameMode(gameMode);
    const rawUpper = (inputCode || "").trim().toUpperCase();
    const mismatch = checkCodeModeMismatch(rawUpper, gm);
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
    roomCode = clean;
    const info = getModeInfo(currentGameMode);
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
          gameMode: currentGameMode,
          verifyMode: currentGameMode === "verify",
          freeDeckMode: currentGameMode === "free",
          draftBattleMode: currentGameMode === "draft"
        });
      });
      conn.on("data", (data) => {
        callbacks.onMessage(data);
      });
      conn.on("close", () => {
        callbacks.onStatus("観戦接続が終了しました。", "error");
        callbacks.onDisconnect();
      });
      conn.on("error", (err) => {
        callbacks.onStatus(`観戦通信エラー: ${err.message || err}`, "error");
      });
    });

    peer.on("error", (err) => {
      callbacks.onStatus(
        `観戦接続失敗: ${err.type === "peer-unavailable" ? "ルームが見つかりません（招待コード、または通常/検証モードの一致を確認してください）" : (err.message || err.type)}`,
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

  function wirePeerConn(c, playerIdx) {
    c.on("open", () => {
      callbacks.onStatus(`P2P接続完了！（${playerIdx === 0 ? "ホスト / P1" : "ゲスト / P2"}）`, "connected");
      callbacks.onConnected({
        mode: playerIdx === 0 ? "host" : "guest",
        playerIdx,
        gameMode: currentGameMode,
        verifyMode: currentGameMode === "verify",
        freeDeckMode: currentGameMode === "free",
        draftBattleMode: currentGameMode === "draft"
      });
    });
    c.on("data", (data) => {
      callbacks.onMessage(data);
    });
    c.on("close", () => {
      callbacks.onStatus("相手とのP2P接続が切断されました。", "error");
      callbacks.onDisconnect();
    });
    c.on("error", (err) => {
      callbacks.onStatus(`通信エラー: ${err.message || err}`, "error");
    });
  }

  // --- Manual Serverless WebRTC SDP Fallback ---

  async function createManualOffer(gameMode = "normal") {
    cleanup();
    mode = "host";
    currentGameMode = normalizeGameMode(gameMode);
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
        gameMode: currentGameMode,
        verifyMode: currentGameMode === "verify",
        freeDeckMode: currentGameMode === "free",
        draftBattleMode: currentGameMode === "draft"
      });
    };
    dc.onmessage = (ev) => {
      try {
        callbacks.onMessage(JSON.parse(ev.data));
      } catch {}
    };
    dc.onclose = () => {
      callbacks.onStatus("P2P接続が切断されました。", "error");
      callbacks.onDisconnect();
    };
  }

  function send(msg) {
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
    createManualOffer,
    acceptManualOffer,
    acceptManualAnswer,
    send,
    sendSpectators,
    getSpectatorCount: () => spectatorConns.length,
    getMode: () => mode
  };
})();
