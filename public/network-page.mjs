// The Partnership map: an anonymous picture of who partners with whom, past and upcoming.
// Loaded by app.js the first time someone opens it. The server sends numbered dots and lines only, never names.
const W = 560, H = 560, COLORS = ["#2f6f4f", "#b5541c", "#3f5fa8", "#8a4fa0", "#b08a12", "#a8384f", "#2b8a8f", "#6b6b6b"];

// A small force layout (springs along partnerships, repulsion between everyone, a pull toward the middle).
// It starts from a seeded arrangement, so the same data always draws the same picture.
export function layout(nodes, edges) {
  let seed = 12345;
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const groups = Math.max(1, ...nodes.map(node => node.group + 1));
  const pos = nodes.map(node => {
    const angle = (node.group / groups) * Math.PI * 2 + (random() - .5), radius = 120 + random() * 60;
    return { x: W / 2 + Math.cos(angle) * radius, y: H / 2 + Math.sin(angle) * radius, dx: 0, dy: 0 };
  });
  const k = Math.sqrt((W * H) / Math.max(nodes.length, 1)) * .62;
  for (let step = 0; step < 300; step++) {
    const cool = 1 - step / 300;
    for (const p of pos) { p.dx = (W / 2 - p.x) * .012; p.dy = (H / 2 - p.y) * .012; }
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
      let vx = pos[i].x - pos[j].x, vy = pos[i].y - pos[j].y, d = Math.hypot(vx, vy) || .01;
      const push = (k * k) / d / d;
      pos[i].dx += vx * push; pos[i].dy += vy * push; pos[j].dx -= vx * push; pos[j].dy -= vy * push;
    }
    for (const edge of edges) {
      const a = pos[edge.a], b = pos[edge.b], vx = a.x - b.x, vy = a.y - b.y, d = Math.hypot(vx, vy) || .01;
      const pull = (d / k) * (1 + Math.log1p(edge.played + edge.upcoming) * .5);
      a.dx -= vx / d * pull * k * .1; a.dy -= vy / d * pull * k * .1; b.dx += vx / d * pull * k * .1; b.dy += vy / d * pull * k * .1;
    }
    for (const p of pos) { const d = Math.hypot(p.dx, p.dy) || 1, move = Math.min(d, 12 * cool + 1); p.x += p.dx / d * move; p.y += p.dy / d * move; }
  }
  const xs = pos.map(p => p.x), ys = pos.map(p => p.y), pad = 24;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - pad * 2) / Math.max(x1 - x0, 1), (H - pad * 2) / Math.max(y1 - y0, 1));
  return pos.map(p => ({ x: W / 2 + (p.x - (x0 + x1) / 2) * scale, y: H / 2 + (p.y - (y0 + y1) / 2) * scale }));
}

export function createNetwork(host) {
  const { state, app, api, esc, button, header, viewControl, loadViewWildcards } = host;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function render() {
    document.title = "Partnership map | Chinese American Bridge Club";
    app.innerHTML = header(`<span class="identity">${esc(state.user.name)}</span>${viewControl()}${button("Log out", "logout", "quiet")}`, false, "members-header") +
      `<main class="profile-page members-page network-page"><div class="profile-heading"><p class="eyebrow">Club</p><h1>Partnership map</h1></div>
      <div id="network-content" aria-busy="true"><p>Loading the map…</p></div></main>`;
    void loadViewWildcards();
    void load();
  }
  function draw(data) {
    const container = document.querySelector("#network-content");
    if (!container) return;
    const { nodes, edges } = data;
    if (!edges.length) { container.innerHTML = '<p class="empty-copy">No partnerships yet.</p>'; container.removeAttribute("aria-busy"); return; }
    const pos = layout(nodes, edges), games = edge => edge.played + edge.upcoming;
    const you = nodes.findIndex(node => node.you);
    const lines = edges.map((edge, i) => `<line data-edge="${i}" x1="${pos[edge.a].x.toFixed(1)}" y1="${pos[edge.a].y.toFixed(1)}" x2="${pos[edge.b].x.toFixed(1)}" y2="${pos[edge.b].y.toFixed(1)}" stroke-width="${(1 + Math.min(games(edge), 12) * .35).toFixed(2)}"></line>`).join("");
    const dots = nodes.map((node, i) => `<circle data-node="${i}" tabindex="0" role="button" aria-label="${node.you ? "You" : "A person"} with ${plural(node.partners, "partner", "partners")}" cx="${pos[i].x.toFixed(1)}" cy="${pos[i].y.toFixed(1)}" r="${(5 + Math.sqrt(node.partners) * 1.6 + (node.you ? 2 : 0)).toFixed(1)}" fill="${COLORS[node.group % COLORS.length]}"${node.you ? ' stroke="#111" stroke-width="3"' : ""}></circle>`).join("");
    container.innerHTML = `<p class="small-note">${plural(nodes.length, "person", "people")}, ${plural(edges.length, "partnership", "partnerships")} and ${plural(data.groups, "group", "groups")}, counting every game past and upcoming. Names are hidden. ${you >= 0 ? "Your own dot has a dark outline." : "You have no partnership yet, so you are not on the map."} Tap a dot to see its partners.</p>
      <svg class="network-graph" viewBox="0 0 ${W} ${H}" role="group" aria-label="Partnership map: each dot is a person and each line a pair that has played or will play together">${`<g class="network-lines">${lines}</g><g class="network-dots">${dots}</g>`}</svg>
      <p class="network-caption" role="status" aria-live="polite">Dot color shows the group. Thicker lines mean more games together.</p>`;
    container.removeAttribute("aria-busy");
    const svg = container.querySelector("svg"), caption = container.querySelector(".network-caption");
    const select = index => {
      const near = new Set([index]);
      edges.forEach((edge, i) => {
        const on = index !== null && (edge.a === index || edge.b === index);
        if (on) { near.add(edge.a); near.add(edge.b); }
        svg.querySelector(`[data-edge="${i}"]`).classList.toggle("on", on);
      });
      nodes.forEach((_, i) => svg.querySelector(`[data-node="${i}"]`).classList.toggle("dim", index !== null && !near.has(i)));
      svg.classList.toggle("has-selection", index !== null);
      if (index === null) { caption.textContent = "Dot color shows the group. Thicker lines mean more games together."; return; }
      const mine = edges.filter(edge => edge.a === index || edge.b === index), total = mine.reduce((sum, edge) => sum + games(edge), 0);
      caption.textContent = `${nodes[index].you ? "You have" : "This person has"} ${plural(mine.length, "partner", "partners")} and ${plural(total, "game", "games")} in all (${mine.reduce((s, e) => s + e.played, 0)} played, ${mine.reduce((s, e) => s + e.upcoming, 0)} upcoming).`;
    };
    svg.addEventListener("click", event => { const dot = event.target.closest?.("[data-node]"); select(dot ? Number(dot.dataset.node) : null); });
    svg.addEventListener("keydown", event => { const dot = event.target.closest?.("[data-node]"); if (dot && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); select(Number(dot.dataset.node)); } });
  }
  async function load() {
    try { draw(await api("/partnerships")); }
    catch { const box = document.querySelector("#network-content"); if (box) box.innerHTML = '<p class="form-error" role="alert">The partnership map could not be loaded. Reload the page and try again.</p>'; }
  }
  return { render, load, draw };
}
