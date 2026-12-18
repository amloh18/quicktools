/* ============================================================
   QuickDoc tools — workspace merge for shared workspaces
   Documents merge by id with per-document updatedAt timestamps.
   Deleted document ids are kept as tombstones so a stale copy
   from another member cannot bring them back.
   Other workspace fields come from the newest save.
   ============================================================ */
'use strict';

const iso = (value) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
};

function normalizeTombstones(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  Object.keys(value).forEach((id) => {
    if (id.length > 90 || id === '__proto__' || id === 'constructor' || id === 'prototype') return;
    const at = iso(value[id]);
    if (at) out[id] = at;
  });
  return out;
}

function mergeTombstones(left, right) {
  const merged = { ...normalizeTombstones(left) };
  Object.entries(normalizeTombstones(right)).forEach(([id, at]) => {
    if (!merged[id] || merged[id] < at) merged[id] = at;
  });
  const rows = Object.entries(merged)
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, 2000);
  return Object.fromEntries(rows);
}

function docTime(doc, fallback) {
  return Date.parse(doc && (doc.updatedAt || doc.createdAt)) || fallback || 0;
}

function mergeDocs(leftList, rightList, tombstones, leftTime, rightTime) {
  const docs = new Map();
  const consider = (list, fallback) => {
    (Array.isArray(list) ? list : []).forEach((doc) => {
      if (!doc || typeof doc !== 'object' || !doc.id) return;
      const time = docTime(doc, fallback);
      const current = docs.get(doc.id);
      if (!current || time >= current.time) docs.set(doc.id, { doc, time });
    });
  };
  consider(leftList, leftTime);
  consider(rightList, rightTime);
  const out = [];
  docs.forEach((entry, id) => {
    if (tombstones[id]) return;
    out.push(entry.doc);
  });
  return out;
}

function mergeWorkspace(remoteData, incomingData, remoteUpdatedAt, incomingUpdatedAt) {
  const left = remoteData && typeof remoteData === 'object' && !Array.isArray(remoteData) ? remoteData : {};
  const right = incomingData && typeof incomingData === 'object' && !Array.isArray(incomingData) ? incomingData : {};
  const leftStamp = Date.parse(remoteUpdatedAt || left.updatedAt) || 0;
  const rightStamp = Date.parse(incomingUpdatedAt || right.updatedAt) || docTime(right, 0);
  const takeIncoming = rightStamp >= leftStamp;
  const winner = takeIncoming ? right : left;
  const loser = takeIncoming ? left : right;
  const tombstones = mergeTombstones(left.tombstones, right.tombstones);
  const merged = { ...winner };
  merged.docs = mergeDocs(left.docs, right.docs, tombstones, leftStamp, rightStamp);
  if (Object.keys(tombstones).length) merged.tombstones = tombstones;
  else delete merged.tombstones;
  const stamp = Math.max(leftStamp, rightStamp);
  if (stamp) merged.updatedAt = new Date(stamp).toISOString();
  if (merged.docs.length && !merged.docs.some((doc) => doc.id === merged.activeDocId)) {
    const fallback = (loser && loser.activeDocId && merged.docs.some((doc) => doc.id === loser.activeDocId)) ? loser.activeDocId : merged.docs[0].id;
    merged.activeDocId = fallback;
  }
  return merged;
}

module.exports = { mergeWorkspace, normalizeTombstones };
