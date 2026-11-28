import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import handler from "../src/worker.js";
import { channels, collectedAtKst, videos } from "../ideas/youtube-data.js";
import { compareRows, formatKst, formatLength, formatNumber, formatStatus } from "../ideas/youtube.js";

function ideaEnv() {
  const seen = [];
  return {
    seen,
    env: {
      ADMIN_PASSWORD: "test-admin-pass",
      IDEA_PASSWORD: "13579",
      COOKIE_SECRET: "test-cookie-secret",
      ASSETS: {
        async fetch(request) {
          seen.push(new URL(request.url).pathname);
          return new Response("asset:" + new URL(request.url).pathname, { headers: { "content-type": "text/plain" } });
        },
      },
    },
  };
}

async function unlock(env, next = "/ideas/youtube") {
  return handler.fetch(new Request("https://jeonghan.kr/ideas/unlock", {
    method: "POST",
    headers: { origin: "https://jeonghan.kr", "content-type": "application/x-www-form-urlencoded" },
    body: `password=13579&next=${encodeURIComponent(next)}`,
  }), env);
}

const episodeMark = /EP\.?\s*\d+|에피소드\s*\d+/i;

test("/ideas/youtube shows the login gate without a cookie and never the table", async () => {
  const { seen, env } = ideaEnv();
  for (const accept of ["text/html", "*/*"]) {
    const locked = await handler.fetch(new Request("https://jeonghan.kr/ideas/youtube", { headers: { accept } }), env);
    const body = await locked.text();
    assert.equal(locked.status, 200);
    assert.match(body, /action="\/ideas\/unlock"/);
    assert.match(body, /name="next" value="\/ideas\/youtube"/);
    assert.equal(body.includes("asset:"), false);
    assert.equal(body.includes("ytTable"), false);
    assert.match(locked.headers.get("cache-control"), /no-store/);
  }
  const data = await handler.fetch(new Request("https://jeonghan.kr/ideas/youtube-data.js"), env);
  assert.equal(data.status, 401);
  const script = await handler.fetch(new Request("https://jeonghan.kr/ideas/youtube.js"), env);
  assert.equal(script.status, 401);
  const trailing = await handler.fetch(new Request("https://jeonghan.kr/ideas/youtube/", { headers: { accept: "text/html" } }), env);
  assert.match(await trailing.text(), /name="next" value="\/ideas\/youtube"/);
  assert.deepEqual(seen, []);
});

test("unlocking from the youtube page returns there and serves it privately", async () => {
  const { seen, env } = ideaEnv();
  const opened = await unlock(env);
  assert.equal(opened.status, 302);
  assert.equal(opened.headers.get("location"), "/ideas/youtube");
  const pair = opened.headers.get("set-cookie").split(";")[0];
  const page = await handler.fetch(new Request("https://jeonghan.kr/ideas/youtube", { headers: { cookie: pair } }), env);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "asset:/ideas/youtube.html");
  assert.match(page.headers.get("cache-control"), /private, no-store/);
  for (const path of ["/ideas/youtube.js", "/ideas/youtube-data.js"]) {
    const file = await handler.fetch(new Request(`https://jeonghan.kr${path}`, { headers: { cookie: pair } }), env);
    assert.equal(file.status, 200);
    assert.equal(await file.text(), "asset:" + path);
  }
  assert.ok(seen.includes("/ideas/youtube.html"));
});

test("youtube data has real rows, no episode marks, and unknown cells stay empty", () => {
  assert.equal(videos.length, 25);
  assert.equal(videos.filter((row) => row.type === "롱폼").length, 3);
  assert.equal(videos.filter((row) => row.type === "쇼츠").length, 22);
  assert.equal(videos.filter((row) => row.channel === "jaeminan").length, 18);
  assert.equal(videos.filter((row) => row.channel === "neszal").length, 7);
  const shoes = videos.find((row) => row.id === "q_TZt897Bq4");
  assert.equal(shoes.title, "첨 출근 전날 새 구두를 망치로 두드린 아빠, 다음 날 딸이 울었다");
  assert.equal(shoes.status, "공개");
  assert.equal(shoes.views, 1672);
  const reserved = videos.find((row) => row.id === "oZh1uBgclLA");
  assert.equal(reserved.title, "늘린 교복 치마");
  assert.equal(reserved.status, "예약");
  assert.equal(reserved.scheduledAtKst, "2026-11-29 19:00");
  assert.equal(reserved.views, null);
  assert.equal(formatStatus(reserved), "예약 · 2026-11-29 19:00 (KST)");
  const privateRow = videos.find((row) => row.id === "u_9lT6jO33s");
  assert.equal(privateRow.status, "비공개");
  assert.equal(privateRow.lengthSeconds, null);
  assert.equal(privateRow.views, null);
  assert.equal(privateRow.publishedAtKst, null);
  const trailer = videos.find((row) => row.id === "TGbj1WouBLE");
  assert.equal(trailer.title, "7년 동안 손도 안 댄 국밥 한 그릇, 그릇 밑에서 나온 아들의 글씨");
  const gimbap = videos.find((row) => row.id === "Ml5IkJiZ3Ek");
  assert.equal(gimbap.title, "가게 연 첨날, 김밥 꼬다리만 달라는 아버지에게 딸이 내어 준 한 접시");
  assert.equal(formatLength(1015), "16:55");
  assert.equal(formatLength(57), "0:57");
  assert.equal(formatLength(null), "-");
  assert.equal(formatNumber(1672), "1,672");
  assert.equal(formatNumber(null), "-");
  assert.equal(formatKst(null), "-");
  assert.match(collectedAtKst, /2026-11-29/);
  const text = JSON.stringify({ channels, videos });
  assert.equal(episodeMark.test(text), false);
  for (const row of videos) {
    if (row.status === "공개") {
      assert.equal(typeof row.views, "number");
      assert.equal(typeof row.lengthSeconds, "number");
      assert.ok(row.publishedAtKst);
      assert.ok(row.url);
    } else {
      assert.equal(row.views, null);
      assert.equal(row.lengthSeconds, null);
      assert.equal(row.publishedAtKst, null);
    }
    for (const field of ["comments"]) assert.equal(row[field], null);
  }
  const latest = videos.filter((row) => row.publishedAtKst).sort((a, b) => b.publishedAtKst.localeCompare(a.publishedAtKst))[0];
  assert.equal(latest.id, "WQAU4arufec");
  const sorted = videos.slice().sort((a, b) => compareRows(a, b, "publishedAtKst", "desc"));
  assert.equal(sorted[0].id, "oZh1uBgclLA");
  assert.equal(sorted[1].id, "WQAU4arufec");
});

test("the board links to the youtube page and the markup stays login-style", () => {
  const html = readFileSync(new URL("../ideas/youtube.html", import.meta.url), "utf8");
  const board = readFileSync(new URL("../ideas/index.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.match(board, /href="\/ideas\/youtube"/);
  assert.match(board, /유튜브/);
  assert.equal(board.includes("youtube.com"), false);
  assert.equal(worker.includes("youtube.com"), false);
  assert.match(worker, /path === "\/ideas\/youtube"/);
  assert.match(worker, /\/ideas\/youtube-data\.js/);
  assert.match(html, /themeToggle/);
  assert.match(html, /localStorage\.getItem\('nes-theme'\)==='dark'\?'dark':'light'/);
  assert.match(html, /href="\/ideas"/);
  assert.match(html, /yt-table-wrap/);
  assert.equal(episodeMark.test(html), false);
  assert.equal(episodeMark.test(readFileSync(new URL("../ideas/youtube.js", import.meta.url), "utf8")), false);
});
