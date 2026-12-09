(function () {
  const STORAGE_KEY = 'wgs_lang';

  const DICT = {
    en: {
      joinTitle: 'Join Game Session',
      joinSubtitle: 'Enter your name so everyone in the chat and session knows who you are.',
      yourName: 'Your name',
      namePlaceholder: 'e.g. Alex',
      controllerSlot: 'Controller slot',
      pad1Full: 'Xbox Controller 1',
      pad2Full: 'Xbox Controller 2',
      pad1Short: 'Pad 1',
      pad2Short: 'Pad 2',
      joinBtn: 'Join & Play',
      streamOffline: 'Stream: Offline',
      streamLive: 'Stream: Live',
      audioWaiting: 'Audio: Waiting',
      audioMuted: 'Audio: Muted',
      audioHqStereo: 'Audio: HQ Stereo',
      audioTapEnable: 'Audio: Tap to Enable',
      audioHostMissing: 'Audio: Host shared NO audio',
      bridgeOffline: 'Xbox Bridge: Offline',
      bridgeOnline: 'Xbox Bridge: Online',
      notJoined: 'Not joined',
      hidePad: 'Hide Xbox Pad',
      showPad: 'Show Xbox Pad',
      unmuteAudio: 'Unmute Audio',
      muteAudio: 'Mute Audio',
      fullscreen: 'Fullscreen',
      waitingHost: 'Waiting for the host to start sharing the game window...',
      enableSoundBtn: 'Tap to Enable Game Sound',
      chatBtn: 'Chat',
      sessionChat: 'Session Chat',
      hideBtn: 'Hide',
      playersOnline: 'Players Online',
      typeMessage: 'Type a message...',
      sendBtn: 'Send',
      disconnectedMsg: 'Disconnected from server. Refresh to reconnect.',
      hostNoAudioMsg: 'Host stream has NO audio track. Host must share "Entire Screen" + "Also share system audio".',
      // Host page
      hostDisconnected: 'Host: Disconnected',
      hostReady: 'Host: Ready',
      audioIdle: 'Audio: Idle',
      audioMissing: 'Audio: Missing!',
      audioCaptured: 'Audio: Captured',
      audioLive: 'Audio: Live ({pct}%)',
      profile540: '540p 60fps — Ultra Fast / Bad Internet (2.2 Mbps)',
      profile720: '720p 60fps — Fast / Mobile Recommended (5 Mbps)',
      profile1080: '1080p 60fps — High (10 Mbps)',
      profile1080Ultra: '1080p 60fps — Ultra (18 Mbps)',
      previewOff: 'Preview: Off (Saves GPU)',
      previewOn: 'Preview: On',
      shareBtn: 'Share Game Window & Audio',
      stopBtn: 'Stop Sharing',
      noAudioTitle: 'No system audio detected in capture!',
      noAudioBody: 'Click Stop Sharing, then Share Game Window & Audio -> choose the Entire Screen tab and enable Also share system audio.',
      hostTip: 'For 60 FPS & Low Latency: Put the game in Borderless Windowed mode (not Exclusive Fullscreen), and do NOT minimize this browser window.',
      replyAsHost: 'Reply as Host...',
      lanBanner: 'Same Wi-Fi URL (lowest latency): {url}',
      warnNoAudio: 'WARNING: No audio track captured! Share "Entire Screen" and enable "Also share system audio".',
      captureErr: 'Could not start capture: {msg}',
    },
    es: {
      joinTitle: 'Unirse a la partida',
      joinSubtitle: 'Escribe tu nombre para que todos en el chat y la sesión sepan quién eres.',
      yourName: 'Tu nombre',
      namePlaceholder: 'ej. Alex',
      controllerSlot: 'Ranura de mando',
      pad1Full: 'Mando Xbox 1',
      pad2Full: 'Mando Xbox 2',
      pad1Short: 'Mando 1',
      pad2Short: 'Mando 2',
      joinBtn: 'Entrar y jugar',
      streamOffline: 'Stream: Desconectado',
      streamLive: 'Stream: En vivo',
      audioWaiting: 'Audio: Esperando',
      audioMuted: 'Audio: Silenciado',
      audioHqStereo: 'Audio: Estéreo HQ',
      audioTapEnable: 'Audio: Tocar para activar',
      audioHostMissing: 'Audio: El host no compartió audio',
      bridgeOffline: 'Puente Xbox: Offline',
      bridgeOnline: 'Puente Xbox: Online',
      notJoined: 'Sin conectar',
      hidePad: 'Ocultar mando Xbox',
      showPad: 'Mostrar mando Xbox',
      unmuteAudio: 'Activar audio',
      muteAudio: 'Silenciar audio',
      fullscreen: 'Pantalla completa',
      waitingHost: 'Esperando a que el host comparta la ventana del juego...',
      enableSoundBtn: 'Tocar para activar el sonido del juego',
      chatBtn: 'Chat',
      sessionChat: 'Chat de la sesión',
      hideBtn: 'Ocultar',
      playersOnline: 'Jugadores conectados',
      typeMessage: 'Escribe un mensaje...',
      sendBtn: 'Enviar',
      disconnectedMsg: 'Desconectado del servidor. Recarga la página para reconectar.',
      hostNoAudioMsg: 'El stream del host NO tiene audio. Debe compartir "Toda la pantalla" + "Compartir audio del sistema".',
      // Host page
      hostDisconnected: 'Host: Desconectado',
      hostReady: 'Host: Listo',
      audioIdle: 'Audio: Inactivo',
      audioMissing: 'Audio: ¡Sin audio!',
      audioCaptured: 'Audio: Capturado',
      audioLive: 'Audio: En vivo ({pct}%)',
      profile540: '540p 60fps — Ultra rápido / Internet lento (2.2 Mbps)',
      profile720: '720p 60fps — Rápido / Recomendado móvil (5 Mbps)',
      profile1080: '1080p 60fps — Alta (10 Mbps)',
      profile1080Ultra: '1080p 60fps — Ultra (18 Mbps)',
      previewOff: 'Vista previa: Off (Ahorra GPU)',
      previewOn: 'Vista previa: On',
      shareBtn: 'Compartir juego y audio',
      stopBtn: 'Dejar de compartir',
      noAudioTitle: '¡No se detectó audio del sistema en la captura!',
      noAudioBody: 'Pulsa Dejar de compartir, luego Compartir juego y audio -> elige la pestaña Toda la pantalla y activa Compartir también el audio del sistema.',
      hostTip: 'Para 60 FPS y baja latencia: Pon el juego en Ventana sin bordes (no Pantalla completa exclusiva) y NO minimices esta ventana del navegador.',
      replyAsHost: 'Responder como Host...',
      lanBanner: 'URL mismo Wi-Fi (menor latencia): {url}',
      warnNoAudio: 'AVISO: ¡No se capturó pista de audio! Comparte "Toda la pantalla" y activa "Compartir audio del sistema".',
      captureErr: 'No se pudo iniciar la captura: {msg}',
    },
  };

  let currentLang = localStorage.getItem(STORAGE_KEY);
  if (currentLang !== 'es' && currentLang !== 'en') {
    currentLang = navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
  }

  function t(key, vars) {
    const str = (DICT[currentLang] && DICT[currentLang][key]) || DICT.en[key] || key;
    if (!vars) return str;
    return Object.entries(vars).reduce(
      (acc, [k, v]) => acc.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v)),
      str
    );
  }

  function applyStaticTranslations(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    document.documentElement.lang = currentLang;
  }

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'es';
    localStorage.setItem(STORAGE_KEY, currentLang);
    applyStaticTranslations();
    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.value = currentLang;
    });
    window.dispatchEvent(new CustomEvent('wgs:langchange', { detail: { lang: currentLang } }));
  }

  function bindLangSelectors() {
    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.value = currentLang;
      sel.addEventListener('change', (e) => setLang(e.target.value));
    });
  }

  window.WGS_I18N = {
    t,
    getLang: () => currentLang,
    setLang,
    applyStaticTranslations,
    bindLangSelectors,
  };
})();
