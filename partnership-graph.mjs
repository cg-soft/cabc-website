import { randomInt } from "node:crypto";
import { wildcardType } from "./db.mjs";

// Read-only, anonymous map of who partners with whom, past and upcoming. The result carries no names, ids or
// emails: people are numbered in a random order on every request, so the numbers say nothing about who they are.
// Only the requester's own dot is flagged, so a member can find themselves. Placeholders (Guest, Standby,
// Director, Unavailable) are not people and are left out, so an unnamed guest never becomes a dot.
export function partnershipGraph(db, today, viewerId = null, random = randomInt) {
  const rows = db.prepare(`SELECT e.game_id, e.member_id, e.partner_id, g.date, m.name AS member, p.name AS partner
    FROM entries e JOIN games g ON g.id=e.game_id JOIN members m ON m.id=e.member_id JOIN members p ON p.id=e.partner_id
    WHERE e.partner_id IS NOT NULL`).all();
  const edges = new Map(), seen = new Set();
  for (const row of rows) {
    if (wildcardType(row.member) || wildcardType(row.partner)) continue;
    const [a, b] = row.member_id < row.partner_id ? [row.member_id, row.partner_id] : [row.partner_id, row.member_id];
    const once = `${row.game_id}:${a}:${b}`;
    if (seen.has(once)) continue;
    seen.add(once);
    const key = `${a}:${b}`, edge = edges.get(key) || { a, b, played: 0, upcoming: 0 };
    if (row.date < today) edge.played++; else edge.upcoming++;
    edges.set(key, edge);
  }
  const ids = [...new Set([...edges.values()].flatMap(edge => [edge.a, edge.b]))];
  for (let i = ids.length - 1; i > 0; i--) { const j = random(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const index = new Map(ids.map((id, i) => [id, i]));
  const list = [...edges.values()].map(edge => ({ a: index.get(edge.a), b: index.get(edge.b), played: edge.played, upcoming: edge.upcoming }));
  const groups = communities(ids.length, list);
  const nodes = ids.map((id, i) => ({ group: groups[i], you: id === viewerId,
    partners: list.filter(edge => edge.a === i || edge.b === i).length }));
  return { nodes, edges: list, groups: new Set(groups).size, games: new Set(rows.map(row => row.game_id)).size };
}

// Groups of people who mostly partner with each other: the local-moving step of Louvain modularity, weighted by
// games together. Each person in turn joins the neighbouring group that raises modularity most (ties go to the
// lowest group number), until nobody moves, so the result is stable for a given set of partnerships.
// Groups are numbered by size, largest first.
export function communities(count, edges) {
  const near = Array.from({ length: count }, () => new Map());
  let total = 0;
  for (const edge of edges) {
    const w = edge.played + edge.upcoming;
    near[edge.a].set(edge.b, (near[edge.a].get(edge.b) || 0) + w); near[edge.b].set(edge.a, (near[edge.b].get(edge.a) || 0) + w); total += w;
  }
  const degree = near.map(map => [...map.values()].reduce((x, y) => x + y, 0));
  const label = Array.from({ length: count }, (_, i) => i), weight = [...degree];
  for (let round = 0; round < 50 && total > 0; round++) {
    let moved = false;
    for (let i = 0; i < count; i++) {
      const links = new Map();
      for (const [other, w] of near[i]) links.set(label[other], (links.get(label[other]) || 0) + w);
      const mine = label[i];
      weight[mine] -= degree[i];
      let best = mine, top = (links.get(mine) || 0) - weight[mine] * degree[i] / (2 * total);
      for (const [candidate, w] of [...links].sort((x, y) => x[0] - y[0])) {
        const gain = w - weight[candidate] * degree[i] / (2 * total);
        if (gain > top + 1e-12) { top = gain; best = candidate; }
      }
      weight[best] += degree[i];
      if (best !== mine) { label[i] = best; moved = true; }
    }
    if (!moved) break;
  }
  const size = new Map();
  for (const value of label) size.set(value, (size.get(value) || 0) + 1);
  const order = [...size].sort((x, y) => y[1] - x[1] || x[0] - y[0]).map(([value]) => value);
  return label.map(value => order.indexOf(value));
}
