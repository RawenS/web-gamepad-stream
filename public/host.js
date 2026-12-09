(function () {
  const RTC_CONFIG = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };

  const STREAM_PROFILES = {
    '540p': { width: 960, height: 540, maxBitrate: 2200000, maxFramerate: 60 },
    '720p': { width: 1280, height: 720, maxBitrate: 5000000, maxFramerate: 60 },
    '1080p': { width: 1920, height: 1080, maxBitrate: 10000000, maxFramerate: 60 },
    '1080p_ultra': { width: 1920, height: 1080, maxBitrate: 18000000, maxFramerate: 60 },
  };

  const hostBadge = document.getElementById('hostBadge');
  const bridgeBadge = document.getElementById('bridgeBadge');
  const hostAudioBadge = document.getElementById('hostAudioBadge');
  const hostAudioAlert = document.getElementById('hostAudioAlert');
  const lanUrlBanner = document.getElementById('lanUrlBanner');
  const shareBtn = document.getElementById('shareBtn');
  const stopBtn = document.getElementById('stopBtn');
  const togglePreviewBtn = document.getElementById('togglePreviewBtn');
  const qualitySelect = document.getElementById('qualitySelect');
  const hostPreview = document.getElementById('hostPreview');
  const participantsList = document.getElementById('participantsList');
  const chatMessages = document.getElementById('chatMessages');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');

  const { t, applyStaticTranslations, bindLangSelectors } = window.WGS_I18N;
  applyStaticTranslations();
  bindLangSelectors();

  let ws = null;
  let localStream = null;
  let previewEnabled = false;
  let lanUrlsCache = [];
  let lastBridgeOnline = false;
  let hostRegistered = false;
  let meterCtx = null;
  let meterTimer = null;
  const peers = new Map(); // viewerId -> RTCPeerConnection
  const pendingViewers = new Set();

  function getSelectedProfile() {
    return STREAM_PROFILES[qualitySelect?.value] || STREAM_PROFILES['720p'];
  }

  function renderLanBanner() {
    if (lanUrlBanner && lanUrlsCache.length) {
      lanUrlBanner.textContent = t('lanBanner', { url: lanUrlsCache[0] });
      lanUrlBanner.className = 'badge online';
    }
  }

  fetch('/api/info')
    .then((r) => r.json())
    .then((info) => {
      if (info.lanUrls?.length) {
        lanUrlsCache = info.lanUrls;
        renderLanBanner();
      }
    })
    .catch(() => {});

  window.addEventListener('wgs:langchange', () => {
    renderLanBanner();
    hostBadge.textContent = hostRegistered ? t('hostReady') : t('hostDisconnected');
    bridgeBadge.textContent = lastBridgeOnline ? t('bridgeOnline') : t('bridgeOffline');
    if (togglePreviewBtn) {
      togglePreviewBtn.textContent = previewEnabled ? t('previewOn') : t('previewOff');
    }
  });

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function appendChat({ name, text, system }) {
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
    chatMessages.appendChild(el);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function renderParticipants(participants) {
    participantsList.innerHTML = '';
    for (const p of participants) {
      const row = document.createElement('div');
      row.className = 'participant-item';
      row.textContent = `${p.name} (Pad ${p.slot})`;
      participantsList.appendChild(row);
    }
  }

  async function applySenderQuality(pc) {
    const profile = getSelectedProfile();
    for (const sender of pc.getSenders()) {
      const kind = sender.track?.kind;
      if (kind !== 'video' && kind !== 'audio') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        if (kind === 'video') {
          params.encodings[0].maxBitrate = profile.maxBitrate;
          params.encodings[0].maxFramerate = profile.maxFramerate;
          params.encodings[0].priority = 'high';
          params.encodings[0].networkPriority = 'high';
          params.degradationPreference = 'maintain-framerate';
        } else {
          params.encodings[0].maxBitrate = 256000;
          params.encodings[0].priority = 'high';
          params.encodings[0].networkPriority = 'high';
        }
        await sender.setParameters(params);
      } catch {
        // Ignore if browser rejects a specific parameter
      }
    }
  }

  function preferH264Codec(pc) {
    if (typeof RTCRtpReceiver === 'undefined' || !RTCRtpReceiver.getCapabilities) return;
    const caps = RTCRtpReceiver.getCapabilities('video');
    if (!caps?.codecs) return;
    // Constrained Baseline H.264 (42e0 / 4200) has zero B-frames -> lowest latency & full HW acceleration
    const h264Baseline = caps.codecs.filter(
      (c) =>
        c.mimeType.toLowerCase() === 'video/h264' &&
        /profile-level-id=42[e0]0/i.test(c.sdpFmtpLine || '')
    );
    const vp8 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/vp8');
    const h264Other = caps.codecs.filter(
      (c) =>
        c.mimeType.toLowerCase() === 'video/h264' &&
        !/profile-level-id=42[e0]0/i.test(c.sdpFmtpLine || '')
    );
    const rest = caps.codecs.filter(
      (c) => !['video/h264', 'video/vp8'].includes(c.mimeType.toLowerCase())
    );
    const ordered = [...h264Baseline, ...vp8, ...h264Other, ...rest];
    for (const transceiver of pc.getTransceivers()) {
      if (transceiver.sender?.track?.kind === 'video' && transceiver.setCodecPreferences) {
        try {
          transceiver.setCodecPreferences(ordered);
        } catch {
          // Ignore unsupported codec preference
        }
      }
    }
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

  function stopAudioMeter() {
    if (meterTimer) {
      clearInterval(meterTimer);
      meterTimer = null;
    }
    if (meterCtx) {
      meterCtx.close().catch(() => {});
      meterCtx = null;
    }
  }

  function startAudioMeter(stream) {
    stopAudioMeter();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      meterCtx = new AudioCtx();
      const source = meterCtx.createMediaStreamSource(stream);
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128);
          if (v > peak) peak = v;
        }
        const pct = Math.min(100, Math.round((peak / 64) * 100));
        if (hostAudioBadge) {
          hostAudioBadge.textContent = t('audioLive', { pct });
          hostAudioBadge.className = 'badge online';
        }
      };
      tick();
      meterTimer = setInterval(tick, 800);
    } catch {
      if (hostAudioBadge) {
        hostAudioBadge.textContent = t('audioCaptured');
        hostAudioBadge.className = 'badge online';
      }
    }
  }

  function tuneVideoPacingSdp(sdp) {
    if (!sdp) return sdp;
    const profile = getSelectedProfile();
    const maxKbps = Math.round(profile.maxBitrate / 1000);
    const startKbps = Math.max(1500, Math.round(maxKbps * 0.75));
    const minKbps = Math.max(800, Math.round(maxKbps * 0.35));
    const pacingParams = `x-google-min-bitrate=${minKbps};x-google-start-bitrate=${startKbps};x-google-max-bitrate=${maxKbps}`;

    // Find H264 / VP8 payload types and append pacing hints so Chromium PacedSender skips 300kbps slow-start queueing
    const videoPts = [];
    const rtpmapRe = /a=rtpmap:(\d+)\s+(H264|VP8)\/90000/gi;
    let m;
    while ((m = rtpmapRe.exec(sdp)) !== null) {
      videoPts.push(m[1]);
    }

    let out = sdp;
    for (const pt of videoPts) {
      const fmtpRe = new RegExp(`(a=fmtp:${pt}\\s+)([^\\r\\n]*)`, 'i');
      if (fmtpRe.test(out)) {
        out = out.replace(fmtpRe, (_full, prefix, existing) => {
          const cleaned = existing
            .split(';')
            .map((s) => s.trim())
            .filter((s) => s && !/^x-google-(min|start|max)-bitrate=/i.test(s));
          cleaned.push(pacingParams);
          return `${prefix}${cleaned.join(';')}`;
        });
      } else {
        out = out.replace(
          new RegExp(`(a=rtpmap:${pt}\\s+[^\\r\\n]*\\r?\\n)`, 'i'),
          `$1a=fmtp:${pt} ${pacingParams}\r\n`
        );
      }
    }
    return out;
  }

  function setupHostInputChannels(pc) {
    const lastSeqByKey = new Map();

    const attachHandler = (dc, isUnordered) => {
      dc.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'ping') {
          if (dc.readyState === 'open') {
            dc.send(JSON.stringify({ type: 'pong', t: msg.t }));
          }
          return;
        }
        if (msg.type !== 'pad_input') return;
        if (isUnordered && typeof msg.seq === 'number') {
          const key = `${msg.slot}:${msg.control}`;
          const prev = lastSeqByKey.get(key) || 0;
          if (msg.seq < prev) return;
          lastSeqByKey.set(key, msg.seq);
        }
        sendWs({
          type: 'pad_input',
          slot: msg.slot,
          control: msg.control,
          value: msg.value,
        });
      });
    };

    const btnDc = pc.createDataChannel('pad_buttons', { ordered: true });
    const stickDc = pc.createDataChannel('pad_sticks', {
      ordered: false,
      maxRetransmits: 0,
    });
    attachHandler(btnDc, false);
    attachHandler(stickDc, true);
  }

  async function startPeerForViewer(viewerId) {
    if (!localStream) {
      pendingViewers.add(viewerId);
      return;
    }

    const existing = peers.get(viewerId);
    if (existing) existing.close();

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peers.set(viewerId, pc);

    setupHostInputChannels(pc);

    for (const track of localStream.getTracks()) {
      // Distinct MediaStream per track disables libwebrtc RtpStreamsSynchronizer (~200-300ms A/V lip-sync hold)
      pc.addTrack(track, new MediaStream([track]));
    }

    preferH264Codec(pc);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendWs({
          type: 'signal',
          targetId: viewerId,
          signal: { candidate: event.candidate },
        });
      }
    };

    const offer = await pc.createOffer();
    const tunedOffer = {
      type: offer.type,
      sdp: tuneVideoPacingSdp(enhanceOpusSdp(offer.sdp)),
    };
    await pc.setLocalDescription(tunedOffer);
    await applySenderQuality(pc);

    sendWs({
      type: 'signal',
      targetId: viewerId,
      signal: { sdp: pc.localDescription },
    });
  }

  function stopSharing() {
    stopAudioMeter();
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    hostPreview.srcObject = null;
    for (const pc of peers.values()) {
      pc.close();
    }
    peers.clear();
    shareBtn.disabled = false;
    stopBtn.disabled = true;
    hostAudioAlert?.classList.add('hidden');
    if (hostAudioBadge) {
      hostAudioBadge.textContent = t('audioIdle');
      hostAudioBadge.className = 'badge';
    }
  }

  shareBtn.addEventListener('click', async () => {
    try {
      const profile = getSelectedProfile();
      localStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: profile.maxFramerate, max: profile.maxFramerate },
          width: { ideal: profile.width, max: profile.width },
          height: { ideal: profile.height, max: profile.height },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 2 },
          sampleRate: { ideal: 48000 },
        },
        systemAudio: 'include',
      });

      hostPreview.srcObject = previewEnabled ? localStream : null;
      shareBtn.disabled = true;
      stopBtn.disabled = false;

      const audioTracks = localStream.getAudioTracks();
      if (audioTracks.length === 0) {
        hostAudioAlert?.classList.remove('hidden');
        if (hostAudioBadge) {
          hostAudioBadge.textContent = t('audioMissing');
          hostAudioBadge.className = 'badge offline';
        }
        appendChat({
          text: t('warnNoAudio'),
          system: true,
        });
      } else {
        const aTrack = audioTracks[0];
        if ('contentHint' in aTrack) {
          aTrack.contentHint = 'music';
        }
        await aTrack
          .applyConstraints({
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          })
          .catch(() => {});

        hostAudioAlert?.classList.add('hidden');
        startAudioMeter(new MediaStream([aTrack]));
        const settings = aTrack.getSettings ? aTrack.getSettings() : {};
        appendChat({
          text: `HQ Stereo Audio active (${settings.sampleRate || 48000}Hz, EC:${settings.echoCancellation ?? false}, NS:${settings.noiseSuppression ?? false})`,
          system: true,
        });
      }

      const [videoTrack] = localStream.getVideoTracks();
      if (videoTrack) {
        if ('contentHint' in videoTrack) {
          videoTrack.contentHint = 'motion';
        }
        videoTrack.addEventListener('ended', stopSharing);
      }

      for (const viewerId of pendingViewers) {
        await startPeerForViewer(viewerId);
      }
      pendingViewers.clear();
    } catch (err) {
      appendChat({ text: t('captureErr', { msg: err.message }), system: true });
    }
  });

  togglePreviewBtn?.addEventListener('click', () => {
    previewEnabled = !previewEnabled;
    togglePreviewBtn.textContent = previewEnabled ? t('previewOn') : t('previewOff');
    hostPreview.srcObject = previewEnabled && localStream ? localStream : null;
  });

  qualitySelect?.addEventListener('change', async () => {
    const profile = getSelectedProfile();
    const [videoTrack] = localStream ? localStream.getVideoTracks() : [];
    if (videoTrack && videoTrack.applyConstraints) {
      await videoTrack
        .applyConstraints({
          width: { ideal: profile.width, max: profile.width },
          height: { ideal: profile.height, max: profile.height },
          frameRate: { ideal: profile.maxFramerate, max: profile.maxFramerate },
        })
        .catch(() => {});
    }
    for (const pc of peers.values()) {
      await applySenderQuality(pc);
    }
  });

  stopBtn.addEventListener('click', stopSharing);

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    sendWs({ type: 'chat_message', text });
    chatInput.value = '';
  });

  ws = new WebSocket(wsUrl());

  ws.addEventListener('open', () => {
    sendWs({ type: 'register_host' });
  });

  ws.addEventListener('message', async (event) => {
    const msg = JSON.parse(event.data);

    switch (msg.type) {
      case 'host_registered':
        hostRegistered = true;
        hostBadge.textContent = t('hostReady');
        hostBadge.className = 'badge online';
        break;

      case 'presence':
        lastBridgeOnline = Boolean(msg.bridgeOnline);
        bridgeBadge.textContent = lastBridgeOnline ? t('bridgeOnline') : t('bridgeOffline');
        bridgeBadge.className = `badge ${lastBridgeOnline ? 'online' : 'offline'}`;
        renderParticipants(msg.participants || []);
        break;

      case 'viewer_ready':
        await startPeerForViewer(msg.viewerId);
        break;

      case 'viewer_left': {
        pendingViewers.delete(msg.viewerId);
        const pc = peers.get(msg.viewerId);
        if (pc) {
          pc.close();
          peers.delete(msg.viewerId);
        }
        break;
      }

      case 'signal': {
        const pc = peers.get(msg.from);
        if (!pc) break;
        if (msg.signal.sdp) {
          const tunedRemote = {
            type: msg.signal.sdp.type,
            sdp: enhanceOpusSdp(msg.signal.sdp.sdp),
          };
          await pc.setRemoteDescription(new RTCSessionDescription(tunedRemote));
          await applySenderQuality(pc);
        } else if (msg.signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.signal.candidate));
        }
        break;
      }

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
})();
