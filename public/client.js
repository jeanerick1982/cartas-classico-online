const socket = io();
const $ = id => document.getElementById(id);
let state = null, pendingCard = null, isHost = false;

const labels = {
  skip: "⊘", reverse: "⇄", draw2: "+2", wild: "✦", draw4: "+4"
};
function cardLabel(card) { return labels[card.value] || card.value; }
function cardName(card) {
  const colors = { red:"Vermelho", blue:"Azul", green:"Verde", yellow:"Amarelo", wild:"Coringa" };
  return `${colors[card.color]} ${cardLabel(card)}`;
}
function showNotice(message) {
  $("notice").textContent = message;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => $("notice").textContent = "", 3200);
}
function makeCard(card, clickable = false, disabled = false) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `card ${card.color}${disabled ? " disabled" : ""}`;
  el.innerHTML = `<span class="corner">${cardLabel(card)}</span><span class="card-value">${cardLabel(card)}</span>`;
  el.title = cardName(card);
  if (!clickable || disabled) el.disabled = true;
  else el.addEventListener("click", () => playCard(card));
  return el;
}
function playCard(card) {
  if (!state?.isYourTurn) return showNotice("Ainda não é sua vez.");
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
    socket.emit("play", { cardId: pendingCard.id, color: button.dataset.color });
    pendingCard = null;
    $("colorPicker").classList.add("hidden");
  });
});
$("joinBtn").addEventListener("click", () => {
  $("entryError").textContent = "";
  socket.emit("join", { name: $("nickname").value, code: $("roomcode").value }, result => {
    if (!result.ok) return $("entryError").textContent = result.error;
    isHost = !$("roomcode").value.trim();
    $("roomLabel").textContent = result.code;
    $("entry").classList.add("hidden");
    $("game").classList.remove("hidden");
    history.replaceState(null, "", `?sala=${result.code}`);
  });
});
$("nickname").addEventListener("keydown", e => { if (e.key === "Enter") $("roomcode").focus(); });
$("roomcode").addEventListener("keydown", e => { if (e.key === "Enter") $("joinBtn").click(); });
$("startBtn").addEventListener("click", () => socket.emit("start"));
$("drawBtn").addEventListener("click", () => socket.emit("draw"));
$("drawTextBtn").addEventListener("click", () => socket.emit("draw"));
$("copyLink").addEventListener("click", async () => {
  const url = `${location.origin}/?sala=${state?.code || ""}`;
  try { await navigator.clipboard.writeText(url); showNotice("Link do convite copiado!"); }
  catch { showNotice(url); }
});
$("chatForm").addEventListener("submit", e => {
  e.preventDefault();
  const input = $("chatInput");
  if (input.value.trim()) socket.emit("chat", input.value.trim());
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
socket.on("state", next => {
  state = next;
  $("roomLabel").textContent = next.code;
  $("deckCount").textContent = `${next.deckCount} cartas`;
  $("players").innerHTML = "";
  next.players.forEach((p, i) => {
    const div = document.createElement("div");
    div.className = "player-chip" + (next.started && i === next.current ? " active" : "");
    const strong = document.createElement("strong");
    strong.textContent = p.name + (p.isYou ? " (você)" : "");
    const small = document.createElement("small");
    small.textContent = `${p.count} cartas`;
    div.append(strong, small);
    $("players").append(div);
  });
  $("topCard").replaceWith(makeCard(next.top || { color:"wild", value:"wild" }));
  $("topCard").id = "topCard";
  $("activeColor").textContent = next.activeColor ? `Cor: ${{red:"vermelho",blue:"azul",green:"verde",yellow:"amarelo"}[next.activeColor]}` : "";
  $("hand").innerHTML = "";
  (next.hand || []).forEach(card => {
    const playable = next.started && next.isYourTurn && next.top && (card.color === "wild" || card.color === next.activeColor || card.value === next.top.value);
    $("hand").append(makeCard(card, true, !playable));
  });
  $("handCount").textContent = `${(next.hand || []).length} cartas`;
  $("turnMessage").textContent = !next.started
    ? (next.log[next.log.length - 1] || "Aguardando jogadores...")
    : next.isYourTurn ? "É a sua vez! Escolha uma carta." : `Vez de ${next.players[next.current]?.name || "outro jogador"}.`;
  $("hostControls").classList.toggle("hidden", next.started || !next.canStart);
  $("startBtn").disabled = next.players.length < 2;
  $("startBtn").textContent = next.players.length < 2 ? "Aguardando mais jogadores" : "Começar partida";
  $("drawBtn").disabled = !next.isYourTurn;
  $("drawTextBtn").disabled = !next.isYourTurn;
  $("log").innerHTML = "";
  next.log.forEach(line => {
    const div = document.createElement("div");
    div.textContent = "• " + line;
    $("log").append(div);
  });
});
const params = new URLSearchParams(location.search);
if (params.get("sala")) $("roomcode").value = params.get("sala").toUpperCase();
