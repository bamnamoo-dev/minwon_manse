// 빌더 Playground 실제 사용 녹화. 녹화용 Edge(포트 9350)에 담당자가 직접 로그인해 둔 상태에서 실행.
// 사용: node record_pg.mjs <이름> "<질문>"
//   → rec/<이름>/ 에 프레임(jpg)·frames.json(시각)·marks.json(타이핑·전송·답 완료 시각)
// 녹화는 브라우저 화면 안쪽(페이지)만 잡힌다 — 주소창·북마크·계정 창은 들어가지 않음.
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, sleep } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [name, question] = process.argv.slice(2);
const AGENT = "aa96689e-f28a-4535-bd8c-5833b7b78a3d";
const dir = resolve(here, "rec", name);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const page = await connectPage(9350, (t) => t.url.includes("be-myagent"));
await page.send("Page.enable");
// 1920×1080 화면, 글자는 125% 로 크게
await page.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await page.send("Page.navigate", { url: `https://builder.be-myagent.ai/agents/${AGENT}/playground` });
await sleep(4000);
if (!(await page.eval("location.pathname")).includes("playground")) throw new Error("Playground 가 아님 — 로그인 확인: " + await page.eval("location.href"));

// 계정 이메일 단추(data-slot=gnb-user)를 가리고, 글자 125%, 화면을 「실행 입력」부터 보이게
await page.eval(`(() => { const s = document.createElement('style'); s.id = 'rec-style';
  s.textContent = '[data-slot="gnb-user"]{visibility:hidden !important} html{zoom:1.25}'; document.head.appendChild(s);
  setInterval(() => { if (!document.getElementById('rec-style')) document.head.appendChild(s); }, 100);
  const h = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && e.textContent.trim() === '실행 입력');
  if (h) h.scrollIntoView({ block: 'start' }); })()`);
await sleep(800);
const leak = await page.eval(`[...document.querySelectorAll('[data-slot="gnb-user"]')].filter(e => getComputedStyle(e).visibility !== 'hidden').length`);
if (leak) throw new Error("이메일 단추가 가려지지 않음");
const frames = [];
let n = 0;
page.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  const f = `f${String(++n).padStart(5, "0")}.jpg`;
  writeFileSync(resolve(dir, f), Buffer.from(data, "base64"));
  frames.push({ f, t: metadata.timestamp });
  page.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
const now = () => Date.now() / 1000;
const marks = { start: now() };
await page.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await sleep(1500);

// 입력 칸에 한 글자씩
await page.eval(`[...document.querySelectorAll('textarea')].find(x => x.getBoundingClientRect().width > 0).focus(); 0`);
marks.typeStart = now();
for (const ch of question) { await page.send("Input.insertText", { text: ch }); await sleep(55 + Math.random() * 45); }
await sleep(700);
marks.send = now();
const clicked = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^\\s*실행\\s*$/.test(b.textContent) && !b.disabled && b.getBoundingClientRect().width > 0); if (b) { b.click(); return true; } return false; })()`);
if (!clicked) throw new Error("실행 버튼을 못 찾음");

// 답이 다 나올 때까지: 본문 길이가 4초 동안 그대로이면 끝
let last = -1, stable = 0, firstChange = null;
const base = await page.eval("document.body.innerText.length");
for (let i = 0; i < 240; i++) {
  await sleep(500);
  const len = await page.eval("document.body.innerText.length");
  if (firstChange === null && len > base + 40) firstChange = now();
  if (len === last && firstChange) { if (++stable >= 8) break; } else stable = 0;
  last = len;
}
marks.answerStart = firstChange;
marks.answerDone = now() - 4;

// 답 칸의 높이 제한을 풀어 답 전체가 페이지에 펼쳐지게 한 뒤, 페이지를 천천히 내려 보기
const ok = await page.eval(`(() => { const can = e => e.scrollHeight > e.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(e).overflowY);
  const ans = [...document.querySelectorAll('*')].filter(e => can(e) && /근거/.test(e.innerText))[0]; if (!ans) return false;
  let e = ans; for (let i = 0; i < 8 && e; i++, e = e.parentElement) for (const [k, v] of [['height', 'auto'], ['max-height', 'none'], ['overflow', 'visible']]) e.style.setProperty(k, v, 'important');
  return true; })()`);
await sleep(1500);
marks.scrollStart = now();
if (ok) for (let i = 0; i < 4000; i++) {
  const moved = await page.eval("(() => { const s = document.scrollingElement, b = s.scrollTop; s.scrollTop = b + 2; return s.scrollTop !== b; })()");
  if (!moved) break;
  await sleep(16);
}
marks.scrollEnd = now();
await sleep(2000);
marks.end = now();
await page.send("Page.stopScreencast");
await sleep(300);
writeFileSync(resolve(dir, "frames.json"), JSON.stringify(frames));
writeFileSync(resolve(dir, "marks.json"), JSON.stringify(marks, null, 1));
writeFileSync(resolve(dir, "answer.txt"), await page.eval("document.body.innerText"));
console.log(`${name}: ${frames.length} frames, 답 ${(marks.answerDone - marks.send).toFixed(1)}초`);
page.close();
