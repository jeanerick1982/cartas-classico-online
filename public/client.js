
const socket = io();
const $ = id => document.getElementById(id);

let state = null;
let pendingCard = null;

const labels = {
  skip: "⊘",
  reverse: "⇄",
  draw2: "+2",
  wild: "✦",
  draw4: "+4"
};

function cardLabel(card) {
  return labels[card.value] || card.value;
}

function cardName(card) {
  const colors = {
    red: "Vermelho",
    blue: "Azul",
    green: "Verde",
    yellow: "Amarelo",
    wild: "Coringa"
  };
  return `${colors[card.color]} ${cardLabel(card)}`;
}

function showNotice(message) {
  $("notice").textContent = message;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => {
    $("notice").textContent = "";
  }, 3200);
}

function makeCard(card, clickable = false, disabled = false) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `card ${card.color}${disabled ? " disabled" : ""}`;
  el.innerHTML = `<span class="corner">${cardLabel(card)}</span><span class="card-value">${cardLabel(card)}</span>`;
  el.title = cardName(card);

  if (!clickable || disabled) {
    el.disabled = true;
  } else {
    el.addEventListener("click", () => playCard(card));
  }

  return el;
}

function playCard(card) {
  if (!state?.isYourTurn) {
    return showNotice("Ainda não é sua vez.");
  }

  if (card.color === "wild") {
    pendingCard = card;
    $("colorPicker").classList.remove("hidden");
    return;
  }

  socket.emit("play", { cardId: card.id });
}

document.querySelectorAll(".color-dot").forEach(button => {
  button.addEventListener("click", () => {
    if (!pendingCard) return;

    socket.emit("play", {
      cardId: pendingCard.id,
      color: button.dataset.color
    });

    pendingCard = null;
    $("colorPicker").classList.add("hidden");
  });
});

// ENTRAR NA SALA
$("joinBtn").addEventListener("click", () => {
  $("entryError").textContent = "";

  socket.emit("join", {
    name: $("nickname").value,
    code: $("roomcode").value
  }, result => {
    if (!result.ok) {
      $("entryError").textContent = result.error;
      return;
    }

    $("roomLabel").textContent = result.code;
    $("entry").classList.add("hidden");
    $("game").classList.remove("hidden");

    history.replaceState(null, "", `?sala=${result.code}`);
  });
});

$("nickname").addEventListener("keydown", e => {
  if (e.key === "Enter") $("roomcode").focus();
});

$("roomcode").addEventListener("keydown", e => {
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
  socket.emit("draw");
});

$("drawTextBtn").addEventListener("click", () => {
  socket.emit("draw");
});

// COPIAR CONVITE
$("copyLink").addEventListener("click", async () => {
  const url = `${location.origin}/?sala=${state?.code || ""}`;

  try {
    await navigator.clipboard.writeText(url);
    showNotice("Link do convite copiado!");
  } catch {
    showNotice(url);
  }
});

// CHAT
$("chatForm").addEventListener("submit", e => {
  e.preventDefault();

  const input = $("chatInput");

  if (input.value.trim()) {
    socket.emit("chat", input.value.trim());
  }

  input.value = "";
});

socket.on("notice", showNotice);

socket.on("chat", item => {
  const p = document.createElement("p");
  const strong = document.createElement("strong");

  strong.textContent = `${item.name}: `;
  p.append(strong, document.createTextNode(item.message));

  $("chatMessages").append(p);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
});

// ATUALIZAÇÃO DA MESA
socket.on("state", next => {
  state = next;

  $("roomLabel").textContent = next.code;
  $("deckCount").textContent = `${next.deckCount} cartas`;

  // JOGADORES
  $("players").innerHTML = "";

  next.players.forEach((p, i) => {
    const div = document.createElement("div");

    div.className = "player-chip" +
      (next.started && i === next.current ? " active" : "");

    const strong = document.createElement("strong");
    strong.textContent = p.name + (p.isYou ? " (você)" : "");

    const small = document.createElement("small");
    small.textContent = `${p.count} cartas`;

    div.append(strong, small);
    $("players").append(div);
  });

  // CARTA DO DESCARTE
  $("topCard").replaceWith(
    makeCard(next.top || { color: "wild", value: "wild" })
  );
  $("topCard").id = "topCard";

  // COR ATIVA
  const colorNames = {
    red: "vermelho",
    blue: "azul",
    green: "verde",
    yellow: "amarelo"
  };

  $("activeColor").textContent = next.activeColor
    ? `Cor: ${colorNames[next.activeColor]}`
    : "";

  // CARTAS DO JOGADOR
  $("hand").innerHTML = "";

  (next.hand || []).forEach(card => {
    const playable =
      next.started &&
      next.isYourTurn &&
      next.top &&
      (
        card.color === "wild" ||
        card.color === next.activeColor ||
        card.value === next.top.value
      );

    $("hand").append(makeCard(card, true, !playable));
  });

  $("handCount").textContent = `${(next.hand || []).length} cartas`;

  // MENSAGEM DA PARTIDA
  $("turnMessage").textContent = !next.started
    ? (next.log[next.log.length - 1] || "Aguardando jogadores...")
    : next.isYourTurn
      ? "É a sua vez! Escolha uma carta."
      : `Vez de ${next.players[next.current]?.name || "outro jogador"}.`;

  // CONTROLE DO ADMINISTRADOR
  // O servidor identifica o verdadeiro criador da sala.
  $("hostControls").classList.toggle("hidden", !next.canStart);

  $("startBtn").disabled =
    !next.canStart || next.players.length < 2;

  $("startBtn").textContent =
    next.players.length < 2
      ? "Aguardando mais jogadores"
      : "▶ INICIAR JOGO";

  // COMPRA
  $("drawBtn").disabled = !next.started || !next.isYourTurn;
  $("drawTextBtn").disabled = !next.started || !next.isYourTurn;

  // HISTÓRICO
  $("log").innerHTML = "";

  next.log.forEach(line => {
    const div = document.createElement("div");
    div.textContent = "• " + line;
    $("log").append(div);
  });

  // ESCONDE SELETOR DE COR QUANDO NÃO FOR MAIS NECESSÁRIO
  if (!next.started) {
    pendingCard = null;
    $("colorPicker").classList.add("hidden");
  }
});

// RECUPERA CÓDIGO DA SALA PELO LINK
const params = new URLSearchParams(location.search);

if (params.get("sala")) {
  $("roomcode").value = params.get("sala").toUpperCase();
}
