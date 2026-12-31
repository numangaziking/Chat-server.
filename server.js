const http = require("http");
const fs = require("fs");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const server = http.createServer((req, res) => {
  if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync("index.html"));
  } else {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocketServer({ server });

const clients = new Map(); // id -> { ws, partner }

function send(ws, payload) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(payload));
}

function broadcastOnline() {
  const count = clients.size;
  for (const { ws } of clients.values()) send(ws, { type: "online", count });
}

function countryName(code) {
  if (!code) return "অজানা";
  try {
    return new Intl.DisplayNames(["bn"], { type: "region" }).of(code.toUpperCase());
  } catch {
    return code.toUpperCase();
  }
}

function setPartner(ws, partnerWs) {
  const me = clients.get(ws.__id);
  const other = partnerWs ? clients.get(partnerWs.__id) : null;
  if (!me) return;

  me.partner = partnerWs || null;

  if (partnerWs && other) {
    other.partner = ws;
    send(ws, {
      type: "partner",
      countryName: countryName(partnerWs.__country),
      selfCountry: countryName(ws.__country)
    });
    send(partnerWs, {
      type: "partner",
      countryName: countryName(ws.__country),
      selfCountry: countryName(partnerWs.__country)
    });
  } else {
    send(ws, { type: "partner", countryName: null, selfCountry: countryName(ws.__country) });
  }
}

function unpair(ws) {
  const me = clients.get(ws.__id);
  if (!me || !me.partner) { setPartner(ws, null); return; }
  const p = me.partner;
  const other = clients.get(p.__id);
  me.partner = null;
  if (other) {
    other.partner = null;
    send(p, { type: "partner", countryName: null, selfCountry: countryName(p.__country) });
    send(p, { type: "system", text: "সামনের জন চলে গেছে। নতুন চ্যাট শুরু করো।" });
  }
}

wss.on("connection", (ws) => {
  ws.__id = crypto.randomUUID();
  ws.__country = "";
  ws.__name = "অতিথি";
  clients.set(ws.__id, { ws, partner: null });
  broadcastOnline();

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === "start") {
      ws.__country = msg.country || "";
      ws.__name = msg.name || "অতিথি";
      unpair(ws);
      send(ws, {
        type: "self",
        countryName: countryName(ws.__country)
      });
    }

    if (msg.type === "chat") {
      const me = clients.get(ws.__id);
      if (!me) return;
      if (!me.partner) {
        send(ws, { type: "system", text: "এখনো কেউ যুক্ত হয়নি। অপেক্ষা করো।" });
        return;
      }
      send(me.partner, { type: "chat", text: String(msg.text).slice(0, 1000) });
    }
  });

  ws.on("close", () => {
    unpair(ws);
    clients.delete(ws.__id);
    broadcastOnline();
  });
});

// দুজন মুক্ত ব্যবহারকারীকে জোড়া বানাও
setInterval(() => {
  const free = [...clients.values()].filter(c => !c.partner);
  for (let i = 0; i + 1 < free.length; i += 2) {
    const a = free[i].ws, b = free[i + 1].ws;
    setPartner(a, b);
  }
}, 1000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("running on " + PORT));
