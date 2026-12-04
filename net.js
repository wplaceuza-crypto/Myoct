// Myoct! RPCG - P2P Invite-Code Networking (PeerJS WebRTC + Manual SDP Fallback + Local 2P)

window.MYOCT_NET = (function () {
  const PREFIX_NORMAL = "myoct-rpcg-";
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
  let currentVerifyMode = false;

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
      .replace(/^(MYOCT|TEST)-?/i, "")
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

  function startLocal(verifyMode = false) {
    cleanup();
    mode = "local";
    currentVerifyMode = !!verifyMode;
    callbacks.onStatus(
      verifyMode ? "🧪 検証モード（ローカル2人対戦）" : "ローカル2人対戦モード（1PCテスト用）",
      "connected"
    );
    callbacks.onConnected({ mode: "local", playerIdx: 0, verifyMode: currentVerifyMode });
  }

  // --- PeerJS Invite-Code P2P ---

  function hostWithCode(verifyMode = false) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。インターネット接続を確認するか、手動P2P接続をお使いください。", "error");
      return null;
    }
    mode = "host";
    currentVerifyMode = !!verifyMode;
    roomCode = genRoomCode();
    const prefix = currentVerifyMode ? PREFIX_VERIFY : PREFIX_NORMAL;
    const labelPrefix = currentVerifyMode ? "TEST" : "MYOCT";
    const peerId = prefix + roomCode;
    callbacks.onStatus("招待コードを生成中...", "connecting");

    peer = new window.Peer(peerId, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      callbacks.onStatus(
        `${currentVerifyMode ? "🧪 検証モード " : ""}招待コード【${labelPrefix}-${roomCode}】で待機中... 相手の参加を待っています`,
        "waiting",
        `${labelPrefix}-${roomCode}`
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

    return `${labelPrefix}-${roomCode}`;
  }

  function joinWithCode(inputCode, verifyMode = false) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。手動P2P接続をお使いください。", "error");
      return;
    }
    const rawUpper = (inputCode || "").trim().toUpperCase();
    if (!verifyMode && rawUpper.startsWith("TEST-")) {
      callbacks.onStatus("モード不一致：このコードは「検証モード」専用です。検証モードをオンにしてから参加してください。", "error");
      return;
    }
    if (verifyMode && rawUpper.startsWith("MYOCT-")) {
      callbacks.onStatus("モード不一致：このコードは「通常モード」専用です。検証モードをオフにしてから参加してください。", "error");
      return;
    }

    const clean = normalizeCode(inputCode);
    if (clean.length < 4) {
      callbacks.onStatus("正しい招待コードを入力してください。", "error");
      return;
    }

    mode = "guest";
    currentVerifyMode = !!verifyMode;
    roomCode = clean;
    const prefix = currentVerifyMode ? PREFIX_VERIFY : PREFIX_NORMAL;
    const labelPrefix = currentVerifyMode ? "TEST" : "MYOCT";
    callbacks.onStatus(`ルーム【${labelPrefix}-${clean}】へP2P接続中...`, "connecting");

    peer = new window.Peer(undefined, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      conn = peer.connect(PREFIX_NORMAL === prefix ? PREFIX_NORMAL + clean : PREFIX_VERIFY + clean, {
        reliable: true,
        metadata: { role: "player" }
      });
      wirePeerConn(conn, 1);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(
        `接続失敗: ${err.type === "peer-unavailable" ? "ルームが見つかりません（招待コード、または通常/検証モードの一致を確認してください）" : (err.message || err.type)}`,
        "error"
      );
    });
  }

  function spectateWithCode(inputCode, verifyMode = false) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。", "error");
      return;
    }
    const rawUpper = (inputCode || "").trim().toUpperCase();
    if (!verifyMode && rawUpper.startsWith("TEST-")) {
      callbacks.onStatus("モード不一致：このコードは「検証モード」専用です。検証モードをオンにしてから観戦してください。", "error");
      return;
    }
    if (verifyMode && rawUpper.startsWith("MYOCT-")) {
      callbacks.onStatus("モード不一致：このコードは「通常モード」専用です。検証モードをオフにしてから観戦してください。", "error");
      return;
    }

    const clean = normalizeCode(inputCode);
    if (clean.length < 4) {
      callbacks.onStatus("正しい招待コードを入力してください。", "error");
      return;
    }

    mode = "spectator";
    currentVerifyMode = !!verifyMode;
    roomCode = clean;
    const prefix = currentVerifyMode ? PREFIX_VERIFY : PREFIX_NORMAL;
    const labelPrefix = currentVerifyMode ? "TEST" : "MYOCT";
    callbacks.onStatus(`ルーム【${labelPrefix}-${clean}】へ観戦接続中...`, "connecting");

    peer = new window.Peer(undefined, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      conn = peer.connect(prefix + clean, {
        reliable: true,
        metadata: { role: "spectator" }
      });
      conn.on("open", () => {
        callbacks.onStatus(`👁 観戦接続完了！（${labelPrefix}-${clean}）`, "connected");
        callbacks.onConnected({ mode: "spectator", playerIdx: -1, verifyMode: currentVerifyMode });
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
      callbacks.onConnected({ mode: playerIdx === 0 ? "host" : "guest", playerIdx, verifyMode: currentVerifyMode });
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

  async function createManualOffer(verifyMode = false) {
    cleanup();
    mode = "host";
    currentVerifyMode = !!verifyMode;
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

  async function acceptManualOffer(offerCode, verifyMode = false) {
    cleanup();
    mode = "guest";
    currentVerifyMode = !!verifyMode;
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
      callbacks.onConnected({ mode: playerIdx === 0 ? "host" : "guest", playerIdx, verifyMode: currentVerifyMode });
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
