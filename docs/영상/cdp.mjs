// 아주 작은 CDP(크롬 개발자 프로토콜) 도우미 — Edge 를 띄우고 페이지를 조작·캡처한다.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

export const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

export async function launch({ port, profile, headless = true, width = 1920, height = 1080, url = "about:blank" }) {
  mkdirSync(profile, { recursive: true });
  const args = [
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, "--no-first-run", "--no-default-browser-check",
    "--hide-scrollbars", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-features=CalculateNativeWinOcclusion", "--force-device-scale-factor=1", "--autoplay-policy=no-user-gesture-required",
  ];
  if (headless) args.push("--headless=new");
  args.push(url);
  const proc = spawn(EDGE, args, { stdio: "ignore", detached: !headless });
  if (!headless) proc.unref();
  for (let i = 0; i < 160; i++) {
    try { await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); return proc; }
    catch { await sleep(250); }
  }
  throw new Error("Edge 디버깅 포트가 열리지 않음");
}

export async function connectPage(port, match = () => true) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const t = list.find((x) => x.type === "page" && match(x)) || list.find((x) => x.type === "page");
  return connect(t.webSocketDebuggerUrl);
}

export function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
    } else if (msg.method) {
      (listeners.get(msg.method) || []).forEach((f) => f(msg.params));
    }
  };
  const api = {
    send: (method, params = {}) => new Promise((res, rej) => {
      const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
    }),
    on: (method, f) => { listeners.set(method, [...(listeners.get(method) || []), f]); },
    eval: async (expr) => {
      const r = await api.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    },
    close: () => ws.close(),
  };
  return new Promise((res) => { ws.onopen = () => res(api); });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
