(function () {
  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  window.initXboxPad = function initXboxPad({ overlay, sendInput }) {
    // Button press/release via pointer events (supports multi-touch & mouse)
    const buttons = overlay.querySelectorAll('[data-control]');
    buttons.forEach((btn) => {
      const control = btn.dataset.control;
      const activePointers = new Set();

      const press = (e) => {
        e.preventDefault();
        activePointers.add(e.pointerId);
        btn.setPointerCapture?.(e.pointerId);
        if (!btn.classList.contains('pressed')) {
          btn.classList.add('pressed');
          sendInput(control, 1);
        }
      };

      const release = (e) => {
        activePointers.delete(e.pointerId);
        if (activePointers.size === 0 && btn.classList.contains('pressed')) {
          btn.classList.remove('pressed');
          sendInput(control, 0);
        }
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    });

    // Virtual Analog Sticks (LS / RS)
    const sticks = overlay.querySelectorAll('[data-stick]');
    sticks.forEach((zone) => {
      const stickName = zone.dataset.stick;
      const knob = zone.querySelector('.stick-knob');
      let activePointerId = null;
      let cachedRect = null;
      let lastSendTime = 0;
      let pendingPayload = null;
      let flushTimer = null;

      const sendThrottled = (payload, immediate) => {
        const now = performance.now();
        if (immediate || now - lastSendTime >= 16) {
          if (flushTimer) {
            clearTimeout(flushTimer);
            flushTimer = null;
          }
          pendingPayload = null;
          lastSendTime = now;
          sendInput(stickName, payload);
          return;
        }
        pendingPayload = payload;
        if (!flushTimer) {
          flushTimer = setTimeout(() => {
            flushTimer = null;
            if (pendingPayload) {
              lastSendTime = performance.now();
              sendInput(stickName, pendingPayload);
              pendingPayload = null;
            }
          }, 16);
        }
      };

      const updateStick = (clientX, clientY, immediate) => {
        const rect = cachedRect || zone.getBoundingClientRect();
        const radius = rect.width / 2;
        const maxTravel = radius - 22;
        const dx = clientX - (rect.left + radius);
        const dy = clientY - (rect.top + radius);
        const dist = Math.hypot(dx, dy);
        const scale = dist > maxTravel && dist > 0 ? maxTravel / dist : 1;

        const clampedX = dx * scale;
        const clampedY = dy * scale;

        knob.style.transform = `translate3d(calc(-50% + ${clampedX}px), calc(-50% + ${clampedY}px), 0)`;

        const normX = clamp(clampedX / maxTravel, -1, 1);
        const normY = clamp(-clampedY / maxTravel, -1, 1);
        sendThrottled({ x: Number(normX.toFixed(3)), y: Number(normY.toFixed(3)) }, immediate);
      };

      const resetStick = () => {
        activePointerId = null;
        cachedRect = null;
        knob.style.transform = 'translate3d(-50%, -50%, 0)';
        sendThrottled({ x: 0, y: 0 }, true);
      };

      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activePointerId = e.pointerId;
        cachedRect = zone.getBoundingClientRect();
        zone.setPointerCapture?.(e.pointerId);
        updateStick(e.clientX, e.clientY, true);
      });

      zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        updateStick(e.clientX, e.clientY, false);
      });

      const onEnd = (e) => {
        if (e.pointerId !== activePointerId) return;
        resetStick();
      };

      zone.addEventListener('pointerup', onEnd);
      zone.addEventListener('pointercancel', onEnd);
      zone.addEventListener('lostpointercapture', onEnd);
    });

    // Optional keyboard shortcuts for Xbox buttons when not typing in chat/inputs
    const keyMap = {
      KeyZ: 'A',
      KeyX: 'B',
      KeyC: 'X',
      KeyV: 'Y',
      KeyQ: 'LB',
      KeyE: 'RB',
      ArrowUp: 'DPAD_UP',
      ArrowDown: 'DPAD_DOWN',
      ArrowLeft: 'DPAD_LEFT',
      ArrowRight: 'DPAD_RIGHT',
      Enter: 'START',
      Backspace: 'BACK',
    };

    const pressedKeys = new Set();

    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const control = keyMap[e.code];
      if (!control || pressedKeys.has(e.code)) return;
      e.preventDefault();
      pressedKeys.add(e.code);
      sendInput(control, 1);
    });

    window.addEventListener('keyup', (e) => {
      const control = keyMap[e.code];
      if (!control || !pressedKeys.has(e.code)) return;
      pressedKeys.delete(e.code);
      sendInput(control, 0);
    });
  };
})();
