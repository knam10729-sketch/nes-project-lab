import { channels, collectedAtKst, sources, videos } from "./youtube-data.js";

const dash = "-";
const channelById = Object.fromEntries(channels.map((c) => [c.id, c]));

export function formatLength(seconds) {
  if (seconds == null || seconds === "") return dash;
  const total = Number(seconds);
  if (!Number.isFinite(total) || total < 0) return dash;
  const s = Math.round(total);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function formatNumber(value) {
  if (value == null || value === "") return dash;
  return Number(value).toLocaleString("ko-KR");
}

export function formatKst(value) {
  if (!value) return dash;
  return `${value} (KST)`;
}

export function formatStatus(row) {
  if (row.status === "예약") return row.scheduledAtKst ? `예약 · ${row.scheduledAtKst} (KST)` : "예약";
  return row.status || dash;
}

export function sortValue(row, key) {
  if (key === "publishedAtKst") return row.publishedAtKst || row.scheduledAtKst || "";
  if (key === "status") return formatStatus(row);
  if (key === "channel") return channelById[row.channel]?.name || "";
  const value = row[key];
  return value == null ? "" : value;
}

export function compareRows(a, b, key, dir) {
  const av = sortValue(a, key);
  const bv = sortValue(b, key);
  const aEmpty = av === "";
  const bEmpty = bv === "";
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const an = typeof av === "number" ? av : Number(av);
  const bn = typeof bv === "number" ? bv : Number(bv);
  let result;
  if (Number.isFinite(an) && Number.isFinite(bn) && typeof av !== "string") result = an - bn;
  else if (key === "lengthSeconds" || key === "views" || key === "likes" || key === "comments" || key === "score") {
    const na = typeof av === "number" ? av : Number(av);
    const nb = typeof bv === "number" ? bv : Number(bv);
    if (Number.isFinite(na) && Number.isFinite(nb)) result = na - nb;
    else result = String(av).localeCompare(String(bv), "ko");
  } else result = String(av).localeCompare(String(bv), "ko");
  return dir === "asc" ? result : -result;
}

function cell(value) {
  return value == null || value === "" ? dash : String(value);
}

function start() {
  const tbody = document.querySelector("#ytTable tbody");
  const typeFilter = document.getElementById("filterType");
  const channelFilter = document.getElementById("filterChannel");
  let sortKey = "publishedAtKst";
  let sortDir = "desc";

  const visible = () => videos.filter((row) => {
    if (typeFilter.value && row.type !== typeFilter.value) return false;
    if (channelFilter.value && row.channel !== channelFilter.value) return false;
    return true;
  }).slice().sort((a, b) => compareRows(a, b, sortKey, sortDir));

  const summary = () => {
    const publicRows = videos.filter((row) => row.status === "공개");
    const views = publicRows.reduce((sum, row) => sum + (row.views || 0), 0);
    const latest = publicRows
      .filter((row) => row.publishedAtKst)
      .slice()
      .sort((a, b) => b.publishedAtKst.localeCompare(a.publishedAtKst))[0];
    const longCount = videos.filter((row) => row.type === "롱폼").length;
    const shortCount = videos.filter((row) => row.type === "쇼츠").length;
    document.getElementById("collectedAt").textContent = `자료 기준: ${collectedAtKst} (KST)`;
    document.getElementById("ytSummary").innerHTML = [
      card("전체", `${videos.length}편`),
      card("롱폼", `${longCount}편`),
      card("쇼츠", `${shortCount}편`),
      card("공개 조회수", formatNumber(views)),
      card("최근 공개", latest ? `${latest.publishedAtKst} (KST)` : dash),
    ].join("");
    document.getElementById("ytSources").textContent = `출처: ${sources.join(" · ")}`;
  };

  function card(label, value) {
    return `<div class="yt-card"><span class="kicker">${label}</span><strong>${value}</strong></div>`;
  }

  const draw = () => {
    const rows = visible();
    tbody.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement("tr");
      if (row.status !== "공개") tr.className = "is-private";
      const ch = channelById[row.channel];
      const title = document.createElement("td");
      title.className = "yt-title";
      if (row.url) {
        const a = document.createElement("a");
        a.href = row.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = row.title;
        title.append(a);
      } else {
        title.textContent = row.title || dash;
      }
      const tds = [
        title,
        td(cell(row.type)),
        td(ch ? `${ch.name}\n${ch.handle}` : dash, "yt-channel"),
        td(formatStatus(row)),
        td(formatLength(row.lengthSeconds), "num"),
        td(row.publishedAtKst ? formatKst(row.publishedAtKst) : dash),
        td(formatNumber(row.views), "num"),
        td(formatNumber(row.likes), "num"),
        td(formatNumber(row.comments), "num"),
        td(cell(row.score), "num"),
        td(cell(row.note)),
      ];
      tr.append(...tds);
      tbody.append(tr);
    }
    if (!rows.length) {
      const tr = document.createElement("tr");
      const tdEmpty = document.createElement("td");
      tdEmpty.colSpan = 11;
      tdEmpty.textContent = "해당하는 영상이 없습니다.";
      tr.append(tdEmpty);
      tbody.append(tr);
    }
    for (const button of document.querySelectorAll("#ytTable thead button")) {
      const on = button.dataset.sort === sortKey;
      button.dataset.dir = on ? sortDir : "";
      button.setAttribute("aria-sort", on ? (sortDir === "asc" ? "ascending" : "descending") : "none");
    }
  };

  function td(text, className) {
    const el = document.createElement("td");
    if (className) el.className = className;
    el.textContent = text;
    return el;
  }

  document.querySelector("#ytTable thead").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (!button) return;
    const key = button.dataset.sort;
    if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
    else {
      sortKey = key;
      sortDir = key === "title" || key === "type" || key === "channel" ? "asc" : "desc";
    }
    draw();
  });
  typeFilter.addEventListener("change", draw);
  channelFilter.addEventListener("change", draw);
  summary();
  draw();
}

if (typeof document !== "undefined") start();
