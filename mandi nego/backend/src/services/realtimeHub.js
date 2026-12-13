/**
 * Real-Time Server-Sent Events (SSE) Hub
 * Supports event IDs, heartbeats, and missed-event recovery via Last-Event-ID.
 */

const farmerClients = new Set();
const buyerClients = new Map(); // buyerId -> Set<res>
const eventHistory = new Map(); // channelKey -> Array<{ id, eventName, data }>
let globalEventSeq = 1;

function getChannelKey(role, buyerId) {
  return role === 'buyer' && buyerId ? `buyer:${String(buyerId)}` : 'farmer';
}

function recordEvent(channelKey, eventName, data) {
  const id = globalEventSeq++;
  if (!eventHistory.has(channelKey)) eventHistory.set(channelKey, []);
  const list = eventHistory.get(channelKey);
  list.push({ id, eventName, data });
  if (list.length > 100) list.shift();
  return id;
}

function sendSseEvent(res, id, eventName, data) {
  try {
    res.write(`id: ${id}\n`);
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Client disconnected
  }
}

function addClient({ role, buyerId, res, lastEventId = null }) {
  const channelKey = getChannelKey(role, buyerId);

  // Replay missed events if client reconnected with Last-Event-ID
  if (lastEventId !== null && Number.isFinite(Number(lastEventId))) {
    const minId = Number(lastEventId);
    const missed = (eventHistory.get(channelKey) || []).filter((e) => e.id > minId);
    for (const ev of missed) {
      sendSseEvent(res, ev.id, ev.eventName, ev.data);
    }
  }

  if (role === 'buyer' && buyerId) {
    const key = String(buyerId);
    if (!buyerClients.has(key)) buyerClients.set(key, new Set());
    buyerClients.get(key).add(res);
    return () => {
      const set = buyerClients.get(key);
      if (set) {
        set.delete(res);
        if (set.size === 0) buyerClients.delete(key);
      }
    };
  }

  farmerClients.add(res);
  return () => {
    farmerClients.delete(res);
  };
}

function emitToFarmer(eventName, data) {
  const id = recordEvent('farmer', eventName, data);
  for (const res of farmerClients) {
    sendSseEvent(res, id, eventName, data);
  }
}

function emitToBuyer(buyerId, eventName, data) {
  if (!buyerId) return;
  const key = getChannelKey('buyer', buyerId);
  const id = recordEvent(key, eventName, data);
  const set = buyerClients.get(String(buyerId));
  if (!set) return;
  for (const res of set) {
    sendSseEvent(res, id, eventName, data);
  }
}

module.exports = {
  addClient,
  emitToFarmer,
  emitToBuyer,
};
