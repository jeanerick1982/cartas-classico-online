const socket = io();
const $ = (id) => document.getElementById(id);

let state = null;
let pendingCard = null;

const LABELS = {
  skip: "⊘",
  reverse: "⇄",
  draw2: "+2",
  wild: "✦",
  draw4: "+4",
};

const COLOR_NAMES = {
  red: "Vermelho",
  blue: "Azul",
  green: "Verde",
  yellow: "Amarelo",
  wild: "Coringa",
};

function cardLabel(card) {
  return LABELS[card?.value] || card?.value || "";
}

function cardName(card) {
  const color = COLOR_NAMES[card?.color] || "Carta";
  return `${color} ${cardLabel(card)}`.trim();
}

function showNotice(message) {
  const el = $("notice");
  if (!el) return;
  el.textContent = message;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => {
    el.textContent = "";
  }, 3200);
}

function closeColorPicker() {
  pendingCard = null;
  $("colorPicker")?.classList.add("hidden");
}

function makeCard(card, clickable = false, disabled = false) {
  const safeCard = card || { color: "wild", value: "wild" };
  const el = document.createElement("button");
  el.type = "button";
  el.className = `card ${safeCard.color}${disabled ? " disabled" : ""}`;
  el.title = cardName(safeCard);

  const corner = document.createElement("span");
  corner.className = "corner";
  corner.textContent = cardLabel(safeCard);

  const value = document.createElement("span");
  value.className = "card-value";
  value.textContent = cardLabel(safeCard);

  el.append(corner, value);

  if (!clickable || disabled) {
    el.disabled = true;
  } else {
    el.addEventListener("click", () => playCard(safeCard));
  }
  return el;
}

function playCard(card) {
  if (!state?.isYourTurn) {
    return showNotice("Ainda não é sua vez.");
  }
  if (card.color === "wild") {
    pendingCard = card;
    $("colorPicker")?.classList.remove("hidden");
    return;
  }
  socket.emit("play", { cardId: card.id });
}

document.querySelectorAll(".color-dot").forEach((button) => {
  button.addEventListener("click", () => {
    if (!pendingCard) return;
    const color = button.dataset.color;
    socket.emit("play", { cardId: pendingCard.id, color });
    closeColorPicker();
  });
});

// ENTRAR NA SALA
$("joinBtn").addEventListener("click", () => {
  const entryError = $("entryError");
  entryError.textContent = "";

  socket.emit(
    "join",
    { name: $("nickname").value, code: $("roomcode").value },
    (result = {}) => {
      if (!result?.ok) {
        entryError.textContent = result?.error || "Não foi possível entrar na sala.";
        return;
      }
      $("roomLabel").textContent = result.code;
      $("entry").classList.add("hidden");
      $("game").classList.remove("hidden");
      history.replaceState(null, "", `?sala=${encodeURIComponent(result.code)}`);
    }
  );
});

$("nickname").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("roomcode").focus();
});

$("roomcode").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("joinBtn").click();
});

// INICIAR PARTIDA
$("startBtn").addEventListener("click", () => {
  if (!state?.canStart) {
    return showNotice("Somente o criador pode iniciar a partida.");
  }
  if (state.players.length < 2) {
    return showNotice("São necessários pelo menos 2 jogadores.");
  }
  $("startBtn").disabled = true;
  $("startBtn").textContent = "Iniciando...";
  socket.emit("start");
});

// COMPRAR CARTAS
$("drawBtn").addEventListener("click", () => {
  if (!state?.started || !state?.isYourTurn) return;
  socket.emit("draw");
});

$("drawTextBtn").addEventListener("click", () => {
  if (!state?.started || !state?.isYourTurn) return;
  socket.emit("draw");
});

// COPIAR CONVITE
$("copyLink").addEventListener("click", async () => {
  const code = encodeURIComponent(state?.code || "");
  const url = `${location.origin}/?sala=${code}`;
  try {
    await navigator.clipboard.writeText(url);
    showNotice("Link do convite copiado!");
  } catch {
    showNotice(url);
  }
});

// CHAT
$("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("chatInput");
  const text = input.value.trim();
  if (text) {
    socket.emit("chat", text);
  }
  input.value = "";
});

socket.on("notice", (msg) => {
  showNotice(msg);
  if (state?.canStart && !state?.started && state.players.length >= 2) {
    $("startBtn").disabled = false;
    $("startBtn").textContent = "▶ INICIAR JOGO";
  }
});

socket.on("connect_error", () => {
  showNotice("Conexão instável com o servidor.");
});

socket.on("chat", (item) => {
  if (!item?.name || !item?.message) return;
  const p = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${item.name}: `;
  p.append(strong, document.createTextNode(item.message));
  const messages = $("chatMessages");
  messages.append(p);
  messages.scrollTop = messages.scrollHeight;
});

// ATUALIZAÇÃO DA MESA
socket.on("state", (next) => {
  state = next;
  $("roomLabel").textContent = next.code;
  $("deckCount").textContent = `${next.deckCount} cartas`;

  // JOGADORES
  const playersEl = $("players");
  playersEl.innerHTML = "";
  next.players.forEach((p, i) => {
    const div = document.createElement("div");
    div.className = "player-chip" + (next.started && i === next.current ? " active" : "");

    const strong = document.createElement("strong");
    strong.textContent = p.name + (p.isYou ? " (você)" : "") + (p.isHost ? " ★" : "");

    const small = document.createElement("small");
    small.textContent = `${p.count} cartas`;

    div.append(strong, small);
    playersEl.append(div);
  });

  // CARTA DO DESCARTE
  const currentTop = $("topCard");
  const nextTop = makeCard(next.top || { color: "wild", value: "wild" });
  nextTop.id = "topCard";
  if (currentTop) {
    currentTop.replaceWith(nextTop);
  }

  // COR ATIVA
  const activeLabel = next.activeColor ? COLOR_NAMES[next.activeColor]?.toLowerCase() : "";
  $("activeColor").textContent = activeLabel ? `Cor: ${activeLabel}` : "";

  // CARTAS DO JOGADOR
  const handEl = $("hand");
  handEl.innerHTML = "";
  const hand = next.hand || [];
  hand.forEach((card) => {
    const playable =
      next.started &&
      next.isYourTurn &&
      next.top &&
      (card.color === "wild" ||
        card.color === next.activeColor ||
        card.value === next.top.value);
    handEl.append(makeCard(card, true, !playable));
  });
  $("handCount").textContent = `${hand.length} cartas`;

  // MENSAGEM DA PARTIDA
  $("turnMessage").textContent = !next.started
    ? next.log[next.log.length - 1] || "Aguardando jogadores..."
    : next.isYourTurn
      ? "É a sua vez! Escolha uma carta."
      : `Vez de ${next.players[next.current]?.name || "outro jogador"}.`;

  // CONTROLE DO HOST
  $("hostControls").classList.toggle("hidden", !next.canStart);
  $("startBtn").disabled = !next.canStart || next.players.length < 2;
  $("startBtn").textContent =
    next.players.length < 2 ? "Aguardando mais jogadores" : "▶ INICIAR JOGO";

  // COMPRA
  $("drawBtn").disabled = !next.started || !next.isYourTurn;
  $("drawTextBtn").disabled = !next.started || !next.isYourTurn;

  // HISTÓRICO
  const logEl = $("log");
  logEl.innerHTML = "";
  next.log.forEach((line) => {
    const div = document.createElement("div");
    div.textContent = "• " + line;
    logEl.append(div);
  });

  // FECHA SELETOR DE COR QUANDO NÃO FOR MAIS A VEZ
  if (!next.started || !next.isYourTurn) {
    closeColorPicker();
  }
});

// RECUPERA CÓDIGO DA SALA PELO LINK
const params = new URLSearchParams(location.search);
if (params.get("sala")) {
  $("roomcode").value = params.get("sala").toUpperCase();
}
