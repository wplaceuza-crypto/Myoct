// Myoct! RPCG - P2P Invite-Code Networking (PeerJS WebRTC + Manual SDP Fallback + Local 2P)

window.MYOCT_NET = (function () {
  const PREFIX = "myoct-rpcg-";
  const ICE_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" }
    ]
  };

  let mode = "none"; // "local" | "host" | "guest"
  let peer = null;
  let conn = null;
  let rtcPc = null;
  let rtcDc = null;
  let roomCode = "";

  let callbacks = {
    onStatus: () => {},
    onConnected: () => {},
    onMessage: () => {},
    onDisconnect: () => {}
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
      .replace(/^MYOCT-?/i, "")
      .replace(/[^A-Z0-9]/g, "");
  }

  function cleanup() {
    try { if (conn) conn.close(); } catch {}
    try { if (peer) peer.destroy(); } catch {}
    try { if (rtcDc) rtcDc.close(); } catch {}
    try { if (rtcPc) rtcPc.close(); } catch {}
    conn = null;
    peer = null;
    rtcDc = null;
    rtcPc = null;
    roomCode = "";
    mode = "none";
  }

  function startLocal() {
    cleanup();
    mode = "local";
    callbacks.onStatus("ローカル2人対戦モード（1PCテスト用）", "connected");
    callbacks.onConnected({ mode: "local", playerIdx: 0 });
  }

  // --- PeerJS Invite-Code P2P ---

  function hostWithCode() {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。インターネット接続を確認するか、手動P2P接続をお使いください。", "error");
      return null;
    }
    mode = "host";
    roomCode = genRoomCode();
    const peerId = PREFIX + roomCode;
    callbacks.onStatus("招待コードを生成中...", "connecting");

    peer = new window.Peer(peerId, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      callbacks.onStatus(`招待コード【MYOCT-${roomCode}】で待機中... 相手の参加を待っています`, "waiting", `MYOCT-${roomCode}`);
    });

    peer.on("connection", (incoming) => {
      if (conn && conn.open) {
        incoming.close();
        return;
      }
      conn = incoming;
      wirePeerConn(conn, 0);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(`接続エラー: ${err.type || err.message}`, "error");
    });

    return `MYOCT-${roomCode}`;
  }

  function joinWithCode(inputCode) {
    cleanup();
    if (typeof window.Peer === "undefined") {
      callbacks.onStatus("PeerJSが読み込めませんでした。手動P2P接続をお使いください。", "error");
      return;
    }
    const clean = normalizeCode(inputCode);
    if (clean.length < 4) {
      callbacks.onStatus("正しい招待コードを入力してください。", "error");
      return;
    }

    mode = "guest";
    roomCode = clean;
    callbacks.onStatus(`ルーム【MYOCT-${clean}】へP2P接続中...`, "connecting");

    peer = new window.Peer(undefined, {
      config: ICE_CONFIG,
      debug: 1
    });

    peer.on("open", () => {
      conn = peer.connect(PREFIX + clean, { reliable: true });
      wirePeerConn(conn, 1);
    });

    peer.on("error", (err) => {
      callbacks.onStatus(`接続失敗: ${err.type === "peer-unavailable" ? "その招待コードのルームが見つかりません" : (err.message || err.type)}`, "error");
    });
  }

  function wirePeerConn(c, playerIdx) {
    c.on("open", () => {
      callbacks.onStatus(`P2P接続完了！（${playerIdx === 0 ? "ホスト / P1" : "ゲスト / P2"}）`, "connected");
      callbacks.onConnected({ mode: playerIdx === 0 ? "host" : "guest", playerIdx });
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

  async function createManualOffer() {
    cleanup();
    mode = "host";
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

  async function acceptManualOffer(offerCode) {
    cleanup();
    mode = "guest";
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
      callbacks.onConnected({ mode: playerIdx === 0 ? "host" : "guest", playerIdx });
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
    createManualOffer,
    acceptManualOffer,
    acceptManualAnswer,
    send,
    getMode: () => mode
  };
})();
