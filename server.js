const http = require("http");
const fs = require("fs");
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

// room -> Set of sockets
const rooms = new Map();

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, "http://localhost");
  const room = url.searchParams.get("room") || "default";

  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(ws);

  // কেউ ঢুকলে অন্যদের জানাও
  broadcast(room, { type: "system", text: "একজন নতুন যুক্ত হয়েছে" });

  ws.on("message", (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.type === "chat") {
      broadcast(room, { type: "chat", text: msg.text });
    }
  });

  ws.on("close", () => {
    rooms.get(room)?.delete(ws);
    broadcast(room, { type: "system", text: "একজন চলে গেছে" });
    if (rooms.get(room)?.size === 0) rooms.delete(room);
  });
});

function broadcast(room, payload) {
  const set = rooms.get(room);
  if (!set) return;
  const str = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState === 1) client.send(str);
  }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("http://localhost:" + PORT));
