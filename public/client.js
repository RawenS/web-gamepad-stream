(function () {
  const RTC_CONFIG = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };

  const joinModal = document.getElementById('joinModal');
  const joinForm = document.getElementById('joinForm');
  const nameInput = document.getElementById('nameInput');
  const slotSelect = document.getElementById('slotSelect');
  const activeSlotSelect = document.getElementById('activeSlotSelect');
  const selfLabel = document.getElementById('selfLabel');
  const streamStatus = document.getElementById('streamStatus');
  const statsBadge = document.getElementById('statsBadge');
  const audioStatusBadge = document.getElementById('audioStatusBadge');
  const bridgeStatus = document.getElementById('bridgeStatus');
  const gameVideo = document.getElementById('gameVideo');
  const gameAudio = document.getElementById('gameAudio');
  const floatingSoundPrompt = document.getElementById('floatingSoundPrompt');
  const streamPlaceholder = document.getElementById('streamPlaceholder');
  const participantsList = document.getElementById('participantsList');
  const chatMessages = document.getElementById('chatMessages');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');
  const xboxOverlay = document.getElementById('xboxOverlay');
  const togglePadBtn = document.getElementById('togglePadBtn');
  const unmuteBtn = document.getElementById('unmuteBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const videoStage = document.getElementById('videoStage');
  const floatingChatBtn = document.getElementById('floatingChatBtn');
  const unreadBadge = document.getElementById('unreadBadge');
  const floatingChatPopup = document.getElementById('floatingChatPopup');
  const closeFloatingChatBtn = document.getElementById('closeFloatingChatBtn');
  const floatingChatMessages = document.getElementById('floatingChatMessages');
  const floatingChatForm = document.getElementById('floatingChatForm');
  const floatingChatInput = document.getElementById('floatingChatInput');

  const SILENT_WAV =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  const { t, applyStaticTranslations, bindLangSelectors } = window.WGS_I18N;
  applyStaticTranslations();
  bindLangSelectors();

  let ws = null;
  let pc = null;
  let hasRemoteAudioTrack = false;
  let userMuted = false;
  let lastHostOnline = false;
  let lastBridgeOnline = false;
  let lastAudioState = 'waiting';
  let unlockCtx = null;
  let joined = false;
  let myName = '';
  let activeSlot = 1;
  let unreadCount = 0;

  function unlockAudioGesture() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !unlockCtx) {
        unlockCtx = new AudioCtx();
      }
      if (unlockCtx && unlockCtx.state === 'suspended') {
        unlockCtx.resume().catch(() => {});
      }
      if (!gameAudio.srcObject) {
        gameAudio.src = SILENT_WAV;
        gameAudio.muted = false;
        gameAudio.play().catch(() => {});
      }
    } catch {
      // Ignore unlock errors
    }
  }

  function renderAudioStatus() {
    if (lastAudioState === 'muted') {
      unmuteBtn.textContent = t('unmuteAudio');
      audioStatusBadge.textContent = t('audioMuted');
      audioStatusBadge.className = 'badge';
    } else if (lastAudioState === 'playing') {
      unmuteBtn.textContent = t('muteAudio');
      audioStatusBadge.textContent = t('audioHqStereo');
      audioStatusBadge.className = 'badge online';
    } else if (lastAudioState === 'blocked') {
      unmuteBtn.textContent = t('unmuteAudio');
      audioStatusBadge.textContent = t('audioTapEnable');
      audioStatusBadge.className = 'badge offline';
    } else if (lastAudioState === 'missing') {
      audioStatusBadge.textContent = t('audioHostMissing');
      audioStatusBadge.className = 'badge offline';
    } else {
      audioStatusBadge.textContent = t('audioWaiting');
      audioStatusBadge.className = 'badge';
    }
  }

  function tryPlayGameAudio() {
    if (!hasRemoteAudioTrack || !gameAudio.srcObject) return;
    gameAudio.volume = 1.0;
    gameAudio.muted = userMuted;

    if (userMuted) {
      lastAudioState = 'muted';
      renderAudioStatus();
      floatingSoundPrompt.classList.remove('hidden');
      return;
    }

    gameAudio
      .play()
      .then(() => {
        if (unlockCtx) {
          unlockCtx.close().catch(() => {});
          unlockCtx = null;
        }
        lastAudioState = 'playing';
        renderAudioStatus();
        floatingSoundPrompt.classList.add('hidden');
      })
      .catch(() => {
        lastAudioState = 'blocked';
        renderAudioStatus();
        floatingSoundPrompt.classList.remove('hidden');
      });
  }

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function createChatElement({ name, text, system }) {
    const el = document.createElement('div');
    el.className = system ? 'chat-msg system' : 'chat-msg';
    if (system) {
      el.textContent = text;
    } else {
      const author = document.createElement('span');
      author.className = 'author';
      author.textContent = `${name}:`;
      el.appendChild(author);
      el.appendChild(document.createTextNode(text));
    }
    return el;
  }

  function updateUnreadBadge() {
    if (unreadCount <= 0) {
      unreadBadge.classList.add('hidden');
      unreadBadge.textContent = '0';
      return;
    }
    unreadBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    unreadBadge.classList.remove('hidden');
  }

  function appendChat({ name, text, system }) {
    chatMessages.appendChild(createChatElement({ name, text, system }));
    chatMessages.scrollTop = chatMessages.scrollHeight;

    floatingChatMessages.appendChild(createChatElement({ name, text, system }));
    floatingChatMessages.scrollTop = floatingChatMessages.scrollHeight;

    if (!system && name !== myName && floatingChatPopup.classList.contains('hidden')) {
      unreadCount += 1;
      updateUnreadBadge();
    }
  }

  function updateBadges(hostOnline, bridgeOnline) {
    lastHostOnline = hostOnline;
    lastBridgeOnline = bridgeOnline;
    streamStatus.textContent = hostOnline ? t('streamLive') : t('streamOffline');
    streamStatus.className = `badge ${hostOnline ? 'online' : 'offline'}`;

    bridgeStatus.textContent = bridgeOnline ? t('bridgeOnline') : t('bridgeOffline');
    bridgeStatus.className = `badge ${bridgeOnline ? 'online' : 'offline'}`;
  }

  window.addEventListener('wgs:langchange', () => {
    updateBadges(lastHostOnline, lastBridgeOnline);
    renderAudioStatus();
    if (joined) {
      selfLabel.textContent = `${myName} (${t(activeSlot === 2 ? 'pad2Short' : 'pad1Short')})`;
    }
    const isPadHidden = xboxOverlay.classList.contains('hidden');
    togglePadBtn.textContent = isPadHidden ? t('showPad') : t('hidePad');
  });

  function renderParticipants(participants) {
    participantsList.innerHTML = '';
    for (const p of participants) {
      const row = document.createElement('div');
      row.className = 'participant-item';
      const nameEl = document.createElement('span');
      nameEl.textContent = p.name;
      const padEl = document.createElement('span');
      padEl.className = 'badge';
      padEl.textContent = `Pad ${p.slot}`;
      row.append(nameEl, padEl);
      participantsList.appendChild(row);
    }
  }

  function applyZeroLatencyReceiver(receiver) {
    if (!receiver) return;
    try {
      if ('playoutDelayHint' in receiver) {
        receiver.playoutDelayHint = 0;
      }
      if ('jitterBufferTarget' in receiver) {
        receiver.jitterBufferTarget = 0;
      }
    } catch {
      // Ignore unsupported browser properties
    }
  }

  let statsTimer = null;
  let prevJitterDelay = 0;
  let prevJitterCount = 0;
  let padButtonsDc = null;
  let padSticksDc = null;
  let stickSeq = 0;
  let dcPingMs = null;

  function startStatsMonitor(conn) {
    if (statsTimer) clearInterval(statsTimer);
    prevJitterDelay = 0;
    prevJitterCount = 0;
    dcPingMs = null;

    statsTimer = setInterval(async () => {
      if (!conn || conn.connectionState !== 'connected') return;
      if (padSticksDc && padSticksDc.readyState === 'open') {
        try {
          padSticksDc.send(JSON.stringify({ type: 'ping', t: performance.now() }));
        } catch {
          // Ignore ping error
        }
      }
      try {
        const stats = await conn.getStats();
        let fps = null;
        let rttMs = null;
        let jbMs = null;

        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            if (typeof report.framesPerSecond === 'number') {
              fps = Math.round(report.framesPerSecond);
            }
            if (
              typeof report.jitterBufferDelay === 'number' &&
              typeof report.jitterBufferEmittedCount === 'number'
            ) {
              const dDelay = report.jitterBufferDelay - prevJitterDelay;
              const dCount = report.jitterBufferEmittedCount - prevJitterCount;
              if (dCount > 0) {
                jbMs = Math.round((dDelay / dCount) * 1000);
              }
              prevJitterDelay = report.jitterBufferDelay;
              prevJitterCount = report.jitterBufferEmittedCount;
            }
          }
          if (
            report.type === 'candidate-pair' &&
            report.state === 'succeeded' &&
            typeof report.currentRoundTripTime === 'number'
          ) {
            rttMs = Math.round(report.currentRoundTripTime * 1000);
          }
        });

        if (statsBadge) {
          const fpsLabel = fps !== null ? `${fps} FPS` : '-- FPS';
          const netMs = dcPingMs !== null ? dcPingMs : rttMs;
          const totalMs =
            netMs !== null || jbMs !== null ? `${(netMs || 0) + (jbMs || 0)} ms` : '-- ms';
          const mode = padButtonsDc?.readyState === 'open' ? 'UDP' : 'WS';
          statsBadge.textContent = `${fpsLabel} | ${totalMs} (${mode})`;
          statsBadge.className = fps !== null && fps >= 45 ? 'badge online' : 'badge';
        }
      } catch {
        // Ignore stats error
      }
    }, 1000);
  }

  function ensurePeerConnection() {
    if (pc) {
      pc.close();
    }
    padButtonsDc = null;
    padSticksDc = null;
    pc = new RTCPeerConnection(RTC_CONFIG);
    hasRemoteAudioTrack = false;
    startStatsMonitor(pc);

    pc.ondatachannel = (event) => {
      const dc = event.channel;
      if (dc.label === 'pad_buttons') {
        padButtonsDc = dc;
      } else if (dc.label === 'pad_sticks') {
        padSticksDc = dc;
        dc.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'pong' && typeof msg.t === 'number') {
              dcPingMs = Math.max(1, Math.round(performance.now() - msg.t));
            }
          } catch {
            // Ignore malformed pong
          }
        });
      }
    };

    pc.ontrack = (event) => {
      applyZeroLatencyReceiver(event.receiver);

      if (event.track.kind === 'video') {
        gameVideo.srcObject = new MediaStream([event.track]);
        gameVideo.muted = true;
        streamPlaceholder.classList.add('hidden');
        gameVideo.play().catch(() => {});
        return;
      }

      if (event.track.kind === 'audio') {
        hasRemoteAudioTrack = true;
        gameAudio.pause();
        gameAudio.removeAttribute('src');
        gameAudio.srcObject = new MediaStream([event.track]);
        tryPlayGameAudio();
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendWs({
          type: 'signal',
          signal: { candidate: event.candidate },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
        streamPlaceholder.classList.remove('hidden');
        floatingSoundPrompt.classList.add('hidden');
        lastAudioState = 'waiting';
        renderAudioStatus();
      }
    };

    return pc;
  }

  function enhanceOpusSdp(sdp) {
    if (!sdp) return sdp;
    const match = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000\/2/i);
    if (!match) return sdp;
    const pt = match[1];
    const extra = 'stereo=1;sprop-stereo=1;maxaveragebitrate=256000;maxplaybackrate=48000;cbr=1;dtx=0';
    const fmtpRegex = new RegExp(`(a=fmtp:${pt}\\s+)([^\\r\\n]*)`, 'i');
    if (fmtpRegex.test(sdp)) {
      return sdp.replace(fmtpRegex, (_full, prefix, existing) => {
        const cleaned = existing
          .split(';')
          .map((s) => s.trim())
          .filter(
            (s) =>
              s &&
              !/^(stereo|sprop-stereo|maxaveragebitrate|maxplaybackrate|cbr|dtx)=/i.test(s)
          );
        cleaned.push(extra);
        return `${prefix}${cleaned.join(';')}`;
      });
    }
    return sdp.replace(
      new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000\\/2[^\\r\\n]*\\r?\\n)`, 'i'),
      `$1a=fmtp:${pt} minptime=10;useinbandfec=1;${extra}\r\n`
    );
  }

  async function handleSignal(signal) {
    if (signal.sdp) {
      const conn = signal.sdp.type === 'offer' ? ensurePeerConnection() : pc || ensurePeerConnection();
      if (signal.sdp.type === 'offer') {
        const offerHasAudio = /\bm=audio\b/.test(signal.sdp.sdp || '');
        if (!offerHasAudio) {
          hasRemoteAudioTrack = false;
          floatingSoundPrompt.classList.add('hidden');
          lastAudioState = 'missing';
          renderAudioStatus();
          appendChat({
            text: t('hostNoAudioMsg'),
            system: true,
          });
        }
      }
      const tunedRemote = {
        type: signal.sdp.type,
        sdp: enhanceOpusSdp(signal.sdp.sdp),
      };
      await conn.setRemoteDescription(new RTCSessionDescription(tunedRemote));
      if (signal.sdp.type === 'offer') {
        const answer = await conn.createAnswer();
        const tunedAnswer = {
          type: answer.type,
          sdp: enhanceOpusSdp(answer.sdp),
        };
        await conn.setLocalDescription(tunedAnswer);
        sendWs({
          type: 'signal',
          signal: { sdp: conn.localDescription },
        });
      }
    } else if (signal.candidate && pc) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  }

  function connectSocket(name, slot) {
    ws = new WebSocket(wsUrl());

    ws.addEventListener('open', () => {
      sendWs({ type: 'join_viewer', name, slot });
    });

    ws.addEventListener('message', async (event) => {
      const msg = JSON.parse(event.data);

      switch (msg.type) {
        case 'joined':
          joined = true;
          myName = msg.name;
          activeSlot = msg.slot;
          activeSlotSelect.value = String(activeSlot);
          selfLabel.textContent = `${msg.name} (Pad ${msg.slot})`;
          updateBadges(msg.hostOnline, msg.bridgeOnline);
          joinModal.classList.add('hidden');
          break;

        case 'presence':
          updateBadges(msg.hostOnline, msg.bridgeOnline);
          renderParticipants(msg.participants || []);
          break;

        case 'signal':
          await handleSignal(msg.signal);
          break;

        case 'chat_message':
          appendChat({ name: msg.name, text: msg.text, system: false });
          break;

        case 'chat_system':
          appendChat({ text: msg.text, system: true });
          break;

        default:
          break;
      }
    });

    ws.addEventListener('close', () => {
      updateBadges(false, false);
      if (joined) {
        appendChat({ text: t('disconnectedMsg'), system: true });
      }
    });
  }

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    const slot = Number(slotSelect.value) === 2 ? 2 : 1;
    if (!name) return;
    userMuted = false;
    unlockAudioGesture();
    connectSocket(name, slot);
  });

  activeSlotSelect.addEventListener('change', () => {
    activeSlot = Number(activeSlotSelect.value) === 2 ? 2 : 1;
    sendWs({ type: 'set_slot', slot: activeSlot });
  });

  function submitChatFrom(inputEl) {
    const text = inputEl.value.trim();
    if (!text) return;
    sendWs({ type: 'chat_message', text });
    inputEl.value = '';
  }

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitChatFrom(chatInput);
  });

  floatingChatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitChatFrom(floatingChatInput);
  });

  function toggleFloatingChat(forceOpen) {
    const shouldOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : floatingChatPopup.classList.contains('hidden');

    floatingChatPopup.classList.toggle('hidden', !shouldOpen);
    if (shouldOpen) {
      unreadCount = 0;
      updateUnreadBadge();
      floatingChatMessages.scrollTop = floatingChatMessages.scrollHeight;
    }
  }

  floatingChatBtn.addEventListener('click', () => toggleFloatingChat());
  closeFloatingChatBtn.addEventListener('click', () => toggleFloatingChat(false));

  togglePadBtn.addEventListener('click', () => {
    const isHidden = xboxOverlay.classList.toggle('hidden');
    togglePadBtn.textContent = isHidden ? t('showPad') : t('hidePad');
  });

  unmuteBtn.addEventListener('click', () => {
    unlockAudioGesture();
    userMuted = !userMuted;
    tryPlayGameAudio();
  });

  floatingSoundPrompt.addEventListener('click', () => {
    unlockAudioGesture();
    userMuted = false;
    tryPlayGameAudio();
  });

  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      videoStage.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  function sendPadInput(control, value) {
    if (!joined) return;
    const isStick = control === 'LS' || control === 'RS';
    if (isStick && padSticksDc && padSticksDc.readyState === 'open') {
      stickSeq += 1;
      padSticksDc.send(
        JSON.stringify({
          type: 'pad_input',
          slot: activeSlot,
          control,
          value,
          seq: stickSeq,
        })
      );
      return;
    }
    if (!isStick && padButtonsDc && padButtonsDc.readyState === 'open') {
      padButtonsDc.send(
        JSON.stringify({
          type: 'pad_input',
          slot: activeSlot,
          control,
          value,
        })
      );
      return;
    }
    sendWs({ type: 'pad_input', slot: activeSlot, control, value });
  }

  window.initXboxPad({
    overlay: xboxOverlay,
    sendInput: sendPadInput,
  });
})();
