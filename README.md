# Web Gamepad Stream

---

## Español

### ¿Qué es y cómo se usa? (Nivel usuario)

**Web Gamepad Stream** te permite jugar en tiempo real cualquier juego que corra en tu PC con Windows desde cualquier navegador (PC o móvil), sin que tus amigos tengan que instalar nada.

- **Mando Xbox en pantalla:** Quien entra por el enlace ve el juego en vivo y tiene los botones y sticks de un mando Xbox en la pantalla (también puedes usar atajos de teclado u ocultar el mando). Tu teclado y ratón en el PC siguen funcionando con normalidad.
- **Chat en vivo:** Al entrar pide un **nombre** para identificarse. Incluye barra lateral de chat y un botón flotante con **contador de mensajes sin leer** para usar el chat en móvil o en pantalla completa.
- **Selector de idioma (`ES / EN`):** Puedes cambiar entre español e inglés en cualquier momento desde la esquina superior.

#### Cómo iniciarlo en 3 pasos
1. **Requisitos (una sola vez en Windows):**
   - Tener instalado [Node.js](https://nodejs.org/) y [Python 3](https://www.python.org/) (marcando *Add python.exe to PATH*).
   - Ejecuta `setup.bat` con doble clic (instala `ViGEmBus` si falta, `npm install`, `websockets` y `vgamepad`).
2. **Arrancar con un clic:** Ejecuta `start-stream.bat`. Se abrirán **3 consolas** (el servidor web, el puente del mando Xbox y el túnel de Cloudflare) y tu navegador en `http://localhost:3456/host`.
3. **Compartir el juego y obtener el enlace:**
   - En `/host`, pulsa **Compartir juego y audio** → pestaña **Toda la pantalla** (*Entire Screen*) → activa **Compartir también el audio del sistema**.
   - Pon el juego en **Ventana sin bordes** (*Borderless Windowed*) y **no minimices** la ventana del navegador `/host`.
   - **¿Dónde está el enlace para tus amigos?** En la consola titulada **`Cloudflare Tunnel (Share HTTPS URL)`** (una de las 3 consolas que se abren). Aparece **al principio del texto**, en una caja con una URL tipo `https://algo.trycloudflare.com`.
   - Si juegas tú mismo desde tu propio Wi-Fi, entra a la URL LAN que aparece en verde en `/host` (`http://192.168.x.x:3456`) para tener la mínima latencia.

---

### ¿Cómo funciona por dentro? (Nivel técnico)

La arquitectura se divide en 4 capas desacopladas:

1. **Captura y transmisión WebRTC en el navegador Host (`public/host.html`, `public/host.js`):**
   - Captura pantalla y audio del sistema con `navigator.mediaDevices.getDisplayMedia` (`systemAudio: 'include'`, `echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`, `48 kHz`).
   - Cada pista (`video` y `audio`) se agrega en un `MediaStream` independiente (`new MediaStream([track])`) para evitar que `RtpStreamsSynchronizer` de WebRTC retenga 200–300 ms el video esperando al buffer de audio.
   - Prioriza **H.264 Constrained Baseline (`42e0`/`4200`)** sin B-frames y añade parámetros de pacing (`x-google-min/start/max-bitrate`) y **Opus estéreo 48 kHz a 256 kbps CBR** en el SDP.
   - Permite elegir perfiles dinámicos (`540p` 2.2 Mbps hasta `1080p` 18 Mbps) con `degradationPreference = 'maintain-framerate'`, adaptando la calidad por cada peer según su conexión.

2. **Servidor de señalización y chat (`server.js`):**
   - Servidor HTTP (`express`) + WebSocket (`ws` con `perMessageDeflate: false`) escuchando en el puerto `3456`.
   - Enruta ofertas/respuestas SDP e ICE candidates entre Host y Viewers, gestiona presencia (`Pad 1` / `Pad 2`), mensajes de chat y sirve `/api/info` con la IP LAN prioritaria.

3. **Cliente Web del jugador (`public/index.html`, `public/client.js`, `public/xbox-pad.js`, `public/i18n.js`):**
   - Separa el `<video muted>` de un `<audio>` independiente para evitar bloqueos de reproducción en móvil, fuerza `playoutDelayHint = 0` / `jitterBufferTarget = 0` y muestra FPS + latencia en tiempo real vía `RTCPeerConnection.getStats()`.
   - Envía los inputs del mando por **WebRTC `RTCDataChannel` P2P directo** (`pad_buttons` ordenado y confiable; `pad_sticks` no ordenado con `maxRetransmits: 0` y secuencia monotónica a 60 Hz), usando WebSocket como *fallback*.

4. **Puente de mando virtual en Windows (`bridge.py`):**
   - Se conecta por WebSocket local al servidor (`ws://127.0.0.1:3456`, `compression=None`) y crea dos mandos virtuales **Xbox 360** (`VX360Gamepad` sobre **ViGEmBus** / `ViGEmClient.dll`) para `Pad 1` y `Pad 2` sin interferir con el teclado/mouse físico del Host.

---

## English

### What is it & how do you use it? (User Level)

**Web Gamepad Stream** lets you stream any game running on your Windows PC to any web browser (desktop or mobile) in real time, with zero installation for your friends.

- **On-screen Xbox controller:** Anyone opening your link sees the live game with touch/clickable Xbox buttons and analog sticks (keyboard shortcuts also work, and you can hide the overlay). Your local PC keyboard and mouse keep working normally.
- **Live chat:** Players enter a **name** on join. Includes a sidebar chat plus a floating **Chat** button with an **unread message badge** for mobile and fullscreen play.
- **Language switcher (`ES / EN`):** Switch between Spanish and English at any time from the top bar.

#### Quick Start (3 steps)
1. **One-time setup on Windows:**
   - Install [Node.js](https://nodejs.org/) and [Python 3](https://www.python.org/) (check *Add python.exe to PATH*).
   - Double-click `setup.bat` (installs `ViGEmBus` if missing, `npm install`, `websockets`, and `vgamepad`).
2. **One-click launch:** Run `start-stream.bat`. It opens **3 console windows** (web server, virtual Xbox bridge, and Cloudflare tunnel) and opens `http://localhost:3456/host` in your browser.
3. **Share the game & get the link:**
   - On `/host`, click **Share Game Window & Audio** → **Entire Screen** tab → enable **Also share system audio**.
   - Set your game to **Borderless Windowed** mode and **do not minimize** the `/host` browser window.
   - **Where is the link for friends?** Look at the **`Cloudflare Tunnel (Share HTTPS URL)`** console window (one of the 3 consoles that open): the `https://....trycloudflare.com` URL is printed **near the top**.
   - On your own Wi-Fi, open the green LAN URL shown on `/host` (`http://192.168.x.x:3456`) for ultra-low latency.

---

### How does it work under the hood? (Technical Level)

The architecture consists of 4 decoupled layers:

1. **WebRTC Host Broadcaster (`public/host.html`, `public/host.js`):**
   - Captures screen and system audio via `navigator.mediaDevices.getDisplayMedia` (`systemAudio: 'include'`, `echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`, `48 kHz`).
   - Adds video and audio tracks in separate `MediaStream` instances (`new MediaStream([track])`) so WebRTC's `RtpStreamsSynchronizer` does not hold video back 200–300 ms for audio lip-sync buffering.
   - Prefers **H.264 Constrained Baseline (`42e0`/`4200`)** (zero B-frames), injects bitrate pacing hints (`x-google-min/start/max-bitrate`) and **48 kHz stereo Opus at 256 kbps CBR** in the SDP.
   - Supports live quality profiles (`540p` 2.2 Mbps up to `1080p` 18 Mbps) with `degradationPreference = 'maintain-framerate'`, adapting per-peer bandwidth automatically.

2. **Signaling & Chat Server (`server.js`):**
   - `express` HTTP server + `ws` WebSocket server (`perMessageDeflate: false`) listening on port `3456`.
   - Relays SDP offers/answers and ICE candidates, manages room presence (`Pad 1` / `Pad 2`), chat broadcasts, and `/api/info` for local LAN discovery.

3. **Browser Player Client (`public/index.html`, `public/client.js`, `public/xbox-pad.js`, `public/i18n.js`):**
   - Splits `<video muted>` and `<audio>` elements to avoid mobile autoplay blocks, sets `playoutDelayHint = 0` / `jitterBufferTarget = 0`, and displays live FPS + latency via `RTCPeerConnection.getStats()`.
   - Sends controller inputs over **direct P2P UDP `RTCDataChannel`s** (`pad_buttons` ordered/reliable; `pad_sticks` unordered with `maxRetransmits: 0` and monotonic sequence numbers at 60 Hz), with WebSocket fallback.

4. **Windows Virtual Controller Bridge (`bridge.py`):**
   - Connects to the local WebSocket server (`ws://127.0.0.1:3456`, `compression=None`) and spawns two virtual **Xbox 360** controllers (`VX360Gamepad` via **ViGEmBus** / `ViGEmClient.dll`) for `Pad 1` and `Pad 2` without interfering with local PC inputs.
