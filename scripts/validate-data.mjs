#!/usr/bin/env node
/* =====================================================================
   KvK 통계 data.js 검증 스크립트
   사용법 (리포 루트에서):
     node scripts/validate-data.mjs                 # 기본: origin/main(없으면 HEAD)과 비교 + 브라우저 확인
     node scripts/validate-data.mjs --alliances 12  # 새 달 연맹 수도 확인
     node scripts/validate-data.mjs --base HEAD     # 비교 기준 커밋 지정
     node scripts/validate-data.mjs --no-browser    # 헤드리스 kvk.html 확인 생략
   옵션:
     --base <ref>       기존 달 불변 비교 기준 (기본 origin/main → 없으면 HEAD)
     --month <id>       검사 대상 달 지정 (여러 번 가능). 기본 = 기준에 없던 새 달, 없으면 맨 앞 달
     --alliances <n>    대상 달 연맹 수가 정확히 n개인지 확인
     --partial          대상 달 개인 순위가 1~200위 완비가 아니어도 경고로만 처리
     --allow-change <id>  기준과 달라져도 되는 기존 달 (보완 입력 시, 여러 번 가능)
     --no-browser       kvk.html 헤드리스 확인 생략
   종료 코드: 오류 0개면 0, 아니면 1
   ===================================================================== */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "data.js");
const US = 737;
const FULL = 200;

/* ---------- 인자 ---------- */
const opt = { base: null, months: [], alliances: null, partial: false, allow: [], browser: true };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], next = () => {
    if (i + 1 >= argv.length) { console.error(`${a} 다음에 값이 필요합니다`); process.exit(2); }
    return argv[++i];
  };
  if (a === "--base") opt.base = next();
  else if (a === "--month") opt.months.push(next());
  else if (a === "--alliances") opt.alliances = Number(next());
  else if (a === "--partial") opt.partial = true;
  else if (a === "--allow-change") opt.allow.push(next());
  else if (a === "--no-browser") opt.browser = false;
  else if (a === "-h" || a === "--help") {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
    process.exit(0);
  } else { console.error(`알 수 없는 옵션: ${a} (--help 참고)`); process.exit(2); }
}

/* ---------- 출력 ---------- */
const errors = [], warnings = [];
const err = (where, msg) => errors.push(`[${where}] ${msg}`);
const warn = (where, msg) => warnings.push(`[${where}] ${msg}`);
const ok = msg => console.log(`  ✔ ${msg}`);
const section = t => console.log(`\n■ ${t}`);

/* ---------- data.js 파싱 ---------- */
function parse(src, label) {
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(src, sandbox, { filename: label, timeout: 2000 });
  } catch (e) {
    return { error: `${label} 실행 오류: ${e.message}${e.stack ? "\n" + e.stack.split("\n").slice(0, 3).join("\n") : ""}` };
  }
  const d = sandbox.window.KVK_DATA;
  if (!d) return { error: `${label}: window.KVK_DATA가 정의되지 않음` };
  // vm 컨텍스트 객체를 일반 객체로 (deepEqual 비교용)
  return { data: JSON.parse(JSON.stringify(d)) };
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
function refExists(ref) {
  try { git(["rev-parse", "--verify", "--quiet", ref + "^{commit}"]); return true; } catch { return false; }
}

section("1. data.js 파싱");
const cur = parse(fs.readFileSync(DATA, "utf8"), "data.js");
if (cur.error) { console.error(`  ✘ ${cur.error}`); process.exit(1); }
const D = cur.data;
ok("문법·실행 오류 없음, window.KVK_DATA 정의됨");

/* ---------- 구조 ---------- */
section("2. 구조(스키마)");
const isInt = v => Number.isInteger(v);
const isNumOrNull = v => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
const isStr = v => typeof v === "string" && v.length > 0;

if (!Array.isArray(D.kingdoms) || !D.kingdoms.includes(US)) err("kingdoms", `배열이어야 하고 ${US}을 포함해야 함`);
if (!Array.isArray(D.months) || D.months.length === 0) { err("months", "비어 있지 않은 배열이어야 함"); finish(); }

const ids = D.months.map(m => m && m.id);
D.months.forEach((m, i) => {
  const w = m && m.id ? m.id : `months[${i}]`;
  if (!m || typeof m !== "object") return err(w, "객체가 아님");
  const mm = /^(\d{4})-(\d{2})$/.exec(m.id || "");
  if (!mm) err(w, `id 형식이 YYYY-MM이 아님: ${JSON.stringify(m.id)}`);
  else {
    const label = `${mm[1]}년 ${Number(mm[2])}월`;
    if (m.label !== label) err(w, `label이 "${label}"이어야 함 (현재 ${JSON.stringify(m.label)})`);
  }
  if (!isStr(m.stage)) err(w, "stage가 비어 있음");
  if (!Array.isArray(m.alliances)) err(w, "alliances가 배열이 아님");
  if (!Array.isArray(m.players)) err(w, "players가 배열이 아님");
  (m.alliances || []).forEach((a, j) => {
    const at = `${w} 연맹#${j + 1} ${a && a.tag}`;
    if (!isStr(a.tag)) err(at, "tag 없음");
    if (!isStr(a.name)) err(at, "name 없음");
    if (!isInt(a.kingdom)) err(at, `kingdom이 정수가 아님: ${a.kingdom}`);
    for (const k of ["power", "members", "kvk", "in200"])
      if (!isNumOrNull(a[k])) err(at, `${k}는 0 이상 숫자 또는 null이어야 함: ${JSON.stringify(a[k])}`);
  });
  (m.players || []).forEach((p, j) => {
    const pt = `${w} 개인 ${p && p.rank != null ? p.rank + "위" : "#" + (j + 1)}`;
    if (!isInt(p.rank) || p.rank < 1) err(pt, `rank가 1 이상 정수가 아님: ${p.rank}`);
    if (!isInt(p.kingdom)) err(pt, `kingdom이 정수가 아님: ${p.kingdom}`);
    if (!(p.tag === null || isStr(p.tag))) err(pt, `tag는 문자열 또는 null: ${JSON.stringify(p.tag)}`);
    if (!isStr(p.name)) err(pt, "name 없음");
    if (!(typeof p.score === "number" && Number.isFinite(p.score) && p.score >= 0)) err(pt, `score가 숫자가 아님: ${p.score}`);
  });
});
if (new Set(ids).size !== ids.length) err("months", `id 중복: ${ids.filter((x, i) => ids.indexOf(x) !== i).join(", ")}`);
for (let i = 1; i < ids.length; i++)
  if (!(ids[i - 1] > ids[i])) err("months", `최신순이 아님: ${ids[i - 1]} 다음에 ${ids[i]} (새 달은 맨 앞에 넣기)`);
if (!errors.length) ok(`${D.months.length}개 달 모두 스키마 통과, 최신순 정렬 (${ids.join(" → ")})`);

/* ---------- 기존 달 불변 ---------- */
section("3. 기존 달 불변 (git 기준과 비교)");
let baseRef = opt.base, base = null;
if (!baseRef) baseRef = refExists("origin/main") ? "origin/main" : refExists("HEAD") ? "HEAD" : null;
if (!baseRef) warn("base", "git 기준을 찾을 수 없어 기존 달 비교를 건너뜀");
else if (!refExists(baseRef)) err("base", `기준 커밋을 찾을 수 없음: ${baseRef}`);
else {
  let src = null;
  try { src = git(["show", `${baseRef}:data.js`]); } catch { warn("base", `${baseRef}에 data.js가 없어 비교를 건너뜀`); }
  if (src != null) {
    const b = parse(src, `${baseRef}:data.js`);
    if (b.error) warn("base", `기준 파싱 실패로 비교 건너뜀 — ${b.error}`);
    else base = b.data;
  }
}
let newIds = [];
if (base) {
  const curById = new Map(D.months.map(m => [m.id, m]));
  const changed = [];
  let same = 0;
  for (const bm of base.months) {
    const cm = curById.get(bm.id);
    if (!cm) { err(bm.id, `${baseRef}에 있던 달이 사라짐`); continue; }
    if (isDeepStrictEqual(bm, cm)) { same++; continue; }
    const diff = describeDiff(bm, cm);
    if (opt.allow.includes(bm.id)) { warn(bm.id, `변경됨(--allow-change로 허용): ${diff}`); changed.push(bm.id); }
    else err(bm.id, `${baseRef} 대비 기존 달 데이터가 바뀜: ${diff} (의도한 보완이면 --allow-change ${bm.id})`);
  }
  const baseIds = new Set(base.months.map(m => m.id));
  newIds = D.months.map(m => m.id).filter(id => !baseIds.has(id));
  ok(`기준 ${baseRef}: 기존 ${base.months.length}개 달 중 ${same}개 그대로` +
     (newIds.length ? `, 새 달 ${newIds.join(", ")}` : ", 새 달 없음"));
}

function describeDiff(a, b) {
  const out = [];
  for (const k of ["label", "stage"]) if (a[k] !== b[k]) out.push(`${k} ${JSON.stringify(a[k])}→${JSON.stringify(b[k])}`);
  for (const [k, key] of [["alliances", x => `${x.kingdom}/${x.tag}`], ["players", x => String(x.rank)]]) {
    const A = a[k] || [], B = b[k] || [];
    if (A.length !== B.length) out.push(`${k} ${A.length}→${B.length}개`);
    const bm = new Map(B.map(x => [key(x), x]));
    const ch = A.filter(x => bm.has(key(x)) && !isDeepStrictEqual(x, bm.get(key(x)))).map(key);
    if (ch.length) out.push(`${k} 값 변경 ${ch.slice(0, 5).join(", ")}${ch.length > 5 ? ` 외 ${ch.length - 5}` : ""}`);
  }
  return out.join(" / ") || "순서 또는 기타 필드 변경";
}

/* ---------- 대상 달 정밀 검사 ---------- */
let targets = opt.months.length ? opt.months : newIds.length ? newIds : [D.months[0].id];
section(`4. 대상 달 정밀 검사: ${targets.join(", ")}`);
const BAD_NAME = /[✟࿐！-～　]/; // 장식 문자, 전각 영문·기호, 전각 공백
const opponents = {};

for (const id of targets) {
  const m = D.months.find(x => x.id === id);
  if (!m) { err(id, "data.js에 없는 달"); continue; }
  const ps = [...(m.players || [])].sort((a, b) => a.rank - b.rank);
  const al = m.alliances || [];

  // 개인 1~200위 연속
  const ranks = ps.map(p => p.rank);
  const dup = [...new Set(ranks.filter((r, i) => ranks.indexOf(r) !== i))];
  if (dup.length) err(id, `개인 순위 중복: ${dup.join(", ")}`);
  const have = new Set(ranks);
  const missing = [];
  for (let r = 1; r <= FULL; r++) if (!have.has(r)) missing.push(r);
  const over = ranks.filter(r => r > FULL);
  if (over.length) err(id, `200위 밖 순위: ${over.join(", ")}`);
  if (missing.length) (opt.partial ? warn : err)(id, `개인 순위 누락 ${missing.length}개: ${ranges(missing)}`);
  else if (!dup.length) ok(`${id} 개인 1~${FULL}위 누락·중복 없음 (${ps.length}명)`);

  // 점수는 순위가 내려갈수록 같거나 작아야 함 (OCR 오독 감지)
  const inv = [];
  for (let i = 1; i < ps.length; i++) if (ps[i].score > ps[i - 1].score) inv.push(`${ps[i - 1].rank}위 ${ps[i - 1].score} < ${ps[i].rank}위 ${ps[i].score}`);
  if (inv.length) err(id, `점수 역전 ${inv.length}건 (OCR 확인): ${inv.slice(0, 3).join("; ")}`);
  else if (ps.length) ok(`${id} 개인 점수가 순위대로 내림차순`);

  // 상대 서버: 737 + 정확히 하나
  const ks = new Set([...ps.map(p => p.kingdom), ...al.map(a => a.kingdom)]);
  const others = [...ks].filter(k => k !== US);
  if (!ks.has(US)) err(id, `우리 서버 #${US} 데이터가 없음`);
  if (others.length === 0) err(id, "상대 서버가 지정되지 않음 (# 배지 왕국번호를 기록했는지 확인)");
  else if (others.length > 1) err(id, `상대 서버가 여러 개: ${others.map(k => "#" + k).join(", ")} (한 달에 상대는 하나)`);
  else {
    const opp = others[0];
    opponents[id] = opp;
    const cnt = k => ps.filter(p => p.kingdom === k).length;
    ok(`${id} 상대 서버 #${opp} (개인 ${US}=${cnt(US)}명 / ${opp}=${cnt(opp)}명, 연맹 ${US}=${al.filter(a => a.kingdom === US).length} / ${opp}=${al.filter(a => a.kingdom === opp).length})`);
    if (ps.length && !cnt(opp)) warn(id, `개인 순위에 상대 #${opp}가 한 명도 없음`);
  }

  // 연맹
  if (!al.length) err(id, "연맹 데이터가 없음");
  if (opt.alliances != null && al.length !== opt.alliances) err(id, `연맹 수 ${al.length}개 (기대 ${opt.alliances}개)`);
  const keys = al.map(a => `${a.kingdom}/${a.tag}`);
  const dupA = [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
  if (dupA.length) err(id, `연맹 중복: ${dupA.join(", ")}`);
  const noKvk = al.filter(a => a.kvk == null).map(a => a.tag);
  if (noKvk.length) warn(id, `KvK 점수 없는 연맹: ${noKvk.join(", ")}`);
  if (al.length && !dupA.length) ok(`${id} 연맹 ${al.length}개, 중복 없음` + (opt.alliances != null && al.length === opt.alliances ? ` (기대값 ${opt.alliances} 일치)` : ""));
  const noPow = al.filter(a => a.power == null).length;
  if (noPow) console.log(`    · 전투력·멤버 미확보 연맹 ${noPow}개 (null — 연맹정보 스샷 받으면 보완)`);

  // In200 입력값 vs 자동 계산 (개인 150명 이상일 때 앱이 쓰는 값과 비교)
  if (ps.length >= 150) {
    for (const a of al) if (a.in200 != null) {
      const c = ps.filter(p => p.kingdom === a.kingdom && p.tag === a.tag).length;
      if (c !== a.in200) warn(id, `${a.tag} in200 입력값 ${a.in200} ≠ 개인 데이터 계산 ${c}`);
    }
  }

  // 이름 정리 관례
  const bad = [...ps.map(p => [`${p.rank}위`, p.name]), ...al.map(a => [a.tag, a.name])]
    .filter(([, n]) => typeof n === "string" && (BAD_NAME.test(n) || n !== n.trim() || /\s{2,}/.test(n)));
  if (bad.length) err(id, `이름 정리 필요(✟·࿐·전각문자·공백) ${bad.length}건: ${bad.slice(0, 5).map(([w, n]) => `${w} ${JSON.stringify(n)}`).join(", ")}`);
  else ok(`${id} 이름 정리 관례 준수 (✟·࿐·전각문자·중복 공백 없음)`);
}

function ranges(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    let j = i;
    while (j + 1 < arr.length && arr[j + 1] === arr[j] + 1) j++;
    out.push(i === j ? `${arr[i]}` : `${arr[i]}~${arr[j]}`);
    i = j;
  }
  return out.join(", ");
}

/* ---------- 헤드리스 kvk.html ---------- */
section("5. kvk.html 헤드리스 확인");
if (!opt.browser) console.log("  - --no-browser: 건너뜀");
else await browserCheck();

async function browserCheck() {
  let chromium;
  try {
    const req = createRequire(path.join(ROOT, "package.json"));
    ({ chromium } = req("playwright"));
  } catch {
    warn("browser", "playwright를 찾을 수 없어 kvk.html 확인을 건너뜀 (npm i -g playwright 또는 --no-browser)");
    return;
  }
  let b;
  try {
    b = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
  } catch (e) {
    warn("browser", `브라우저 실행 실패로 건너뜀: ${e.message.split("\n")[0]}`);
    return;
  }
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
    const jsErr = [];
    p.on("pageerror", e => jsErr.push(e.message));
    p.on("console", msg => { if (msg.type() === "error") jsErr.push("console: " + msg.text()); });
    await p.goto(pathToFileURL(path.join(ROOT, "kvk.html")).href, { waitUntil: "load" });
    await p.waitForTimeout(300);
    const opts = await p.$$eval("#month option", o => o.map(x => x.value));
    if (!isDeepStrictEqual(opts, ids)) err("kvk.html", `월 드롭다운 ${opts.join(",")} ≠ data.js ${ids.join(",")}`);
    else ok(`월 드롭다운 ${opts.length}개, 기본 선택 ${await p.$eval("#month", s => s.value)}`);
    for (const id of targets) {
      const m = D.months.find(x => x.id === id);
      if (!m) continue;
      await p.selectOption("#month", id);
      await p.waitForTimeout(150);
      const chip = (await p.$eval("#aThem", e => e.textContent).catch(() => "")).trim();
      const aRows = await p.$$eval("#abody tr", e => e.length);
      await p.click('.tab[data-view="player"]');
      await p.waitForTimeout(150);
      const pRows = await p.$$eval("#pbody tr", e => e.length);
      await p.click('.tab[data-view="alliance"]');
      const want = opponents[id] != null ? `#${opponents[id]}` : null;
      if (want && chip !== want) err("kvk.html", `${id} 상대 칩 "${chip}" ≠ ${want}`);
      if (aRows !== m.alliances.length) err("kvk.html", `${id} 연맹 행 ${aRows} ≠ 데이터 ${m.alliances.length}`);
      if (pRows !== m.players.length) err("kvk.html", `${id} 개인 행 ${pRows} ≠ 데이터 ${m.players.length}`);
      if (chip === (want || chip) && aRows === m.alliances.length && pRows === m.players.length)
        ok(`${id} 상대 칩 ${chip}, 연맹 ${aRows}행, 개인 ${pRows}행`);
    }
    if (jsErr.length) err("kvk.html", `JS 오류 ${jsErr.length}건: ${jsErr.slice(0, 3).join(" | ")}`);
    else ok("JS 오류 없음");
  } finally {
    await b.close();
  }
}

finish();

function finish() {
  console.log("");
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  for (const e of errors) console.log(`  ✘ ${e}`);
  console.log(errors.length
    ? `\n검증 실패: 오류 ${errors.length}개, 경고 ${warnings.length}개`
    : `\n검증 통과 (경고 ${warnings.length}개)`);
  process.exit(errors.length ? 1 : 0);
}
