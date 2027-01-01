const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));

const COLORS = ["red", "blue", "green", "yellow"];
const COLOR_NAMES = { red: "Vermelho", blue: "Azul", green: "Verde", yellow: "Amarelo" };
const MAX_PLAYERS = 10;

function makeDeck() {
  const deck = [];
  for (const color of COLORS) {
    deck.push({ color, value: "0" });
    for (let n = 1; n <= 9; n++) {
      deck.push({ color, value: String(n) }, { color, value: String(n) });
    }
    for (const value of ["skip", "reverse", "draw2"]) {
      deck.push({ color, value }, { color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ color: "wild", value: "wild" }, { color: "wild", value: "draw4" });
  }
  return shuffle(deck.map(card => ({ ...card, id: crypto.randomUUID() })));
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function roomCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}
function createRoom(code) {
  const room = {
   code,
hostId: null,
players: [],
deck: [],
discard: [],
current: 0,
direction: 1,
    activeColor: null, started: false, log: ["A sala foi criada."], pendingUno: null
  };
  rooms.set(code, room);
  return room;
}
function currentPlayer(room) { return room.players[room.current]; }
function drawCards(room, player, amount) {
  for (let i = 0; i < amount; i++) {
    if (!room.deck.length) {
      const top = room.discard.pop();
      room.deck = shuffle(room.discard);
      room.discard = [top];
    }
    if (room.deck.length) player.hand.push(room.deck.pop());
  }
}
function nextIndex(room, steps = 1) {
  return (room.current + room.direction * steps + room.players.length * 2) % room.players.length;
}
function publicState(room) {
  return {
    code: room.code, started: room.started, direction: room.direction,
    activeColor: room.activeColor, current: room.current,
    top: room.discard[room.discard.length - 1],
    deckCount: room.deck.length,
    players: room.players.map((p, i) => ({
      id: p.id, name: p.name, count: p.hand.length, isYou: false, index: i
    })),
    log: room.log.slice(-8)
  };
}
function sendRoom(room) {
  for (const p of room.players) {
    const state = publicState(room);
    state.players = state.players.map(x => ({ ...x, isYou: x.id === p.id }));
    state.hand = p.hand;
    state.you = p.id;
    state.isYourTurn = room.started && room.players[room.current]?.id === p.id;
   state.canStart = !room.started && room.hostId === p.id;
    io.to(p.id).emit("state", state);
  }
}
function addLog(room, message) {
  room.log.push(message);
  if (room.log.length > 30) room.log.shift();
}
function startGame(room) {
  if (room.started || room.players.length < 2) return false;
  room.deck = makeDeck();
  room.discard = [];
  room.current = 0;
  room.direction = 1;
  room.activeColor = null;
  room.pendingUno = null;
  room.players.forEach(p => { p.hand = []; drawCards(room, p, 7); });
  let first = room.deck.pop();
  while (first.color === "wild") {
    room.deck.unshift(first);
    first = room.deck.pop();
  }
  room.discard.push(first);
  room.activeColor = first.color;
  room.started = true;
  addLog(room, "A partida começou!");
  if (first.value === "skip" || first.value === "draw2") {
    const target = room.players[1];
    if (first.value === "draw2") drawCards(room, target, 2);
    room.current = 1;
  }
  sendRoom(room);
  return true;
}
function canPlay(card, top, activeColor) {
  return card.color === "wild" || card.color === activeColor || card.value === top.value;
}
function finishTurn(room, steps = 1) {
  room.current = nextIndex(room, steps);
  room.pendingUno = null;
}
function removeCard(player, cardId) {
  const index = player.hand.findIndex(c => c.id === cardId);
  if (index < 0) return null;
  return player.hand.splice(index, 1)[0];
}
function addIds(hand) {
  hand.forEach(c => { if (!c.id) c.id = crypto.randomUUID(); });
}
function safeName(name) {
  return String(name || "").trim().replace(/[<>]/g, "").slice(0, 18);
}

io.on("connection", socket => {
  socket.on("join", ({ name, code }, callback = () => {}) => {
    name = safeName(name);
    code = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (!name) return callback({ ok: false, error: "Digite seu apelido." });
    if (!code) code = roomCode();
    let room = rooms.get(code) || createRoom(code);
    if (room.started) return callback({ ok: false, error: "Essa partida já começou. Entre em outra sala." });
    if (room.players.length >= MAX_PLAYERS) return callback({ ok: false, error: "Sala cheia (máximo de 10 jogadores)." });
    if (room.players.some(p => p.name.toLowerCase() === name.toLowerCase()))
      return callback({ ok: false, error: "Esse apelido já está sendo usado na sala." });
    const player = { id: socket.id, name, hand: [] };
    room.players.push(player);

// O primeiro jogador será o administrador da sala.
if (!room.hostId) {
  room.hostId = player.id;
}
    socket.join(code);
    socket.data.room = code;
    socket.data.player = socket.id;
    addLog(room, `${name} entrou na sala.`);
    callback({ ok: true, code });
    sendRoom(room);
  });

  socket.on("start", () => {
    const room = rooms.get(socket.data.room);
   if (!room || room.hostId !== socket.id) return;
    if (!startGame(room)) socket.emit("notice", "São necessários pelo menos 2 jogadores.");
  });

  socket.on("play", ({ cardId, color }) => {
    const room = rooms.get(socket.data.room);
    if (!room?.started || currentPlayer(room)?.id !== socket.id) return;
    const player = currentPlayer(room);
    const card = player.hand.find(c => c.id === cardId);
    const top = room.discard[room.discard.length - 1];
    if (!card || !canPlay(card, top, room.activeColor)) return socket.emit("notice", "Essa carta não pode ser jogada agora.");
    if ((card.color === "wild") && !COLORS.includes(color)) return socket.emit("notice", "Escolha uma cor.");
    removeCard(player, cardId);
    room.discard.push(card);
    room.activeColor = card.color === "wild" ? color : card.color;
    addLog(room, `${player.name} jogou ${card.value === "draw4" ? "Coringa +4" : card.value} ${COLOR_NAMES[room.activeColor] || ""}.`);
    if (player.hand.length === 0) {
      room.started = false;
      addLog(room, `${player.name} venceu a partida!`);
      sendRoom(room);
      return;
    }
    let steps = 1;
    if (card.value === "reverse") {
      room.direction *= -1;
      if (room.players.length === 2) steps = 2;
    } else if (card.value === "skip") steps = 2;
    else if (card.value === "draw2") {
      drawCards(room, room.players[nextIndex(room)], 2);
      steps = 2;
    } else if (card.value === "draw4") {
      drawCards(room, room.players[nextIndex(room)], 4);
      steps = 2;
    }
    finishTurn(room, steps);
    sendRoom(room);
  });

  socket.on("draw", () => {
    const room = rooms.get(socket.data.room);
    if (!room?.started || currentPlayer(room)?.id !== socket.id) return;
    const player = currentPlayer(room);
    drawCards(room, player, 1);
    addLog(room, `${player.name} comprou uma carta.`);
    finishTurn(room);
    sendRoom(room);
  });

  socket.on("chat", message => {
    const room = rooms.get(socket.data.room);
    const player = room?.players.find(p => p.id === socket.id);
    const clean = String(message || "").trim().slice(0, 180);
    if (!player || !clean) return;
    io.to(room.code).emit("chat", { name: player.name, message: clean });
  });

 
socket.on("disconnect", () => {
  const code = socket.data.room;
  const room = rooms.get(code);

  if (!room) return;

  const index = room.players.findIndex(
    p => p.id === socket.id
  );

  if (index >= 0) {
    const [gone] = room.players.splice(index, 1);

    // Se o administrador sair, passa a administração
    // para o próximo jogador da sala.
    if (room.hostId === gone.id) {
      room.hostId = room.players[0]?.id || null;
    }

    addLog(room, `${gone.name} saiu da sala.`);

    if (room.players.length === 0) {
      rooms.delete(code);
    } else {
      if (room.current >= room.players.length) {
        room.current = 0;
      } else if (index < room.current) {
        room.current--;
      }

      if (room.players.length < 2) {
        room.started = false;
      }

      sendRoom(room);
    }

  }
}); // Fecha o disconnect

}); // Fecha o io.on("connection")

server.listen(PORT, () => console.log(`Cartas Clássico rodando na porta ${PORT}`));
