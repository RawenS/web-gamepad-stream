const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3456;

function getLanUrls() {
  const candidates = [];
  const nets = os.networkInterfaces();
  for (const [name, list] of Object.entries(nets)) {
    if (/virtualbox|vmware|vethernet|wsl|radmin|hamachi|loopback/i.test(name)) continue;
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue;
      const isPrivateLan =
        net.address.startsWith('192.168.') ||
        net.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(net.address);
      const isVboxDefault = net.address === '192.168.56.1';
      const priority = isVboxDefault ? 2 : isPrivateLan ? 0 : 1;
      candidates.push({ url: `http://${net.address}:${PORT}`, priority });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.map((c) => c.url);
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/info', (_req, res) => {
  res.json({ port: PORT, lanUrls: getLanUrls() });
});

app.get('/host', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, perMessageDeflate: false });

let hostClient = null;
let bridgeClient = null;
const viewers = new Map(); // id -> { ws, name, slot }

function sendJson(ws, payload) {
  if (ws && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToViewersAndHost(payload) {
  sendJson(hostClient, payload);
  for (const viewer of viewers.values()) {
    sendJson(viewer.ws, payload);
  }
}

function getParticipantList() {
  return Array.from(viewers.entries()).map(([id, v]) => ({
    id,
    name: v.name,
    slot: v.slot,
  }));
}

function broadcastPresence() {
  broadcastToViewersAndHost({
    type: 'presence',
    hostOnline: Boolean(hostClient && hostClient.readyState === hostClient.OPEN),
    bridgeOnline: Boolean(bridgeClient && bridgeClient.readyState === bridgeClient.OPEN),
    participants: getParticipantList(),
  });
}

function handleJoinViewer(ws, clientId, msg) {
  const cleanName = String(msg.name || '').trim().slice(0, 24) || 'Guest';
  const slot = msg.slot === 2 ? 2 : 1;

  viewers.set(clientId, { ws, name: cleanName, slot });

  sendJson(ws, {
    type: 'joined',
    clientId,
    name: cleanName,
    slot,
    hostOnline: Boolean(hostClient && hostClient.readyState === hostClient.OPEN),
    bridgeOnline: Boolean(bridgeClient && bridgeClient.readyState === bridgeClient.OPEN),
  });

  if (hostClient) {
    sendJson(hostClient, { type: 'viewer_ready', viewerId: clientId, name: cleanName });
  }

  broadcastToViewersAndHost({
    type: 'chat_system',
    text: `${cleanName} joined the session.`,
    timestamp: Date.now(),
  });

  broadcastPresence();
}

function handleSignal(senderRole, senderId, msg) {
  if (senderRole === 'host') {
    const target = viewers.get(msg.targetId);
    if (target) {
      sendJson(target.ws, {
        type: 'signal',
        from: 'host',
        signal: msg.signal,
      });
    }
    return;
  }

  if (senderRole === 'viewer' && hostClient) {
    sendJson(hostClient, {
      type: 'signal',
      from: senderId,
      signal: msg.signal,
    });
  }
}

wss.on('connection', (ws) => {
  const clientId = crypto.randomUUID();
  let role = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'register_host': {
        role = 'host';
        hostClient = ws;
        sendJson(ws, { type: 'host_registered' });
        for (const [viewerId, viewer] of viewers.entries()) {
          sendJson(ws, { type: 'viewer_ready', viewerId, name: viewer.name });
        }
        broadcastPresence();
        break;
      }

      case 'register_bridge': {
        role = 'bridge';
        bridgeClient = ws;
        sendJson(ws, { type: 'bridge_registered' });
        broadcastPresence();
        break;
      }

      case 'join_viewer': {
        role = 'viewer';
        handleJoinViewer(ws, clientId, msg);
        break;
      }

      case 'set_slot': {
        const viewer = viewers.get(clientId);
        if (viewer) {
          viewer.slot = msg.slot === 2 ? 2 : 1;
          broadcastPresence();
        }
        break;
      }

      case 'signal': {
        handleSignal(role, clientId, msg);
        break;
      }

      case 'chat_message': {
        const viewer = viewers.get(clientId);
        const senderName = role === 'host' ? 'Host' : viewer?.name;
        const text = String(msg.text || '').trim().slice(0, 500);
        if (!senderName || !text) return;

        broadcastToViewersAndHost({
          type: 'chat_message',
          name: senderName,
          text,
          timestamp: Date.now(),
        });
        break;
      }

      case 'pad_input': {
        if (role !== 'viewer' && role !== 'host') return;
        const viewer = viewers.get(clientId);
        const slot = msg.slot === 2 ? 2 : viewer?.slot || 1;
        sendJson(bridgeClient, {
          type: 'pad_input',
          slot,
          control: msg.control,
          value: msg.value,
        });
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    if (role === 'host' && hostClient === ws) {
      hostClient = null;
      broadcastPresence();
    } else if (role === 'bridge' && bridgeClient === ws) {
      bridgeClient = null;
      broadcastPresence();
    } else if (role === 'viewer') {
      const viewer = viewers.get(clientId);
      viewers.delete(clientId);
      if (hostClient) {
        sendJson(hostClient, { type: 'viewer_left', viewerId: clientId });
      }
      if (viewer) {
        broadcastToViewersAndHost({
          type: 'chat_system',
          text: `${viewer.name} left the session.`,
          timestamp: Date.now(),
        });
      }
      broadcastPresence();
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Web Gamepad Stream running at:`);
  console.log(`  Player URL: http://localhost:${PORT}/`);
  console.log(`  Host URL:   http://localhost:${PORT}/host`);
  for (const url of getLanUrls()) {
    console.log(`  LAN Wi-Fi (ultra-low latency): ${url}/`);
  }
});
