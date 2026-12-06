/**
 * 원격 서버용 (iwinv 등) — Streamable HTTP, 상태 없음(stateless)
 *
 *   PORT=8787 MINWON_BUNDLE=https://minwon.aisen.kr/data/bundle.json node dist/http.js
 *
 * 환경변수
 *   PORT            기본 8787
 *   HOST            기본 127.0.0.1 (nginx 뒤에 둘 때). 직접 공개하려면 0.0.0.0
 *   MINWON_BUNDLE   데이터 위치(파일 경로 또는 https 주소). 주소면 REFRESH_MINUTES 마다 새로 받음
 *   REFRESH_MINUTES 기본 60. 0이면 다시 받지 않음
 *   RATE_LIMIT      IP 하나당 1분 요청 수, 기본 60
 *   TRUST_PROXY     1이면 X-Forwarded-For 의 첫 주소를 방문자 IP로 봄 (nginx 뒤일 때)
 *
 * 남기는 기록: 요청 수·오류만 표준출력에. 검색어·도구 입력값은 기록하지 않는다.
 */
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadData, type McpData } from "./data";
import { createServer, VERSION } from "./server";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "127.0.0.1";
const RATE = Number(process.env.RATE_LIMIT ?? 60);
const REFRESH = Number(process.env.REFRESH_MINUTES ?? 60);
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const MAX_BODY = 64 * 1024;

let data: McpData = await loadData();
const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
log(`[minwon-manse-mcp ${VERSION}] ${data.bundle.version} · 민원 ${data.bundle.minwon.length} (${data.source})`);

/* 데이터 새로 받기 — 웹(GitHub Pages)에 새 판이 올라가면 MCP 도 따라감. 실패하면 가진 데이터를 그대로 씀 */
if (/^https?:\/\//.test(data.source) && REFRESH > 0) {
  setInterval(async () => {
    try {
      const next = await loadData(data.source);
      if (next.bundle.builtAt !== data.bundle.builtAt || next.bundle.minwon.length !== data.bundle.minwon.length) log(`데이터 갱신 ${data.bundle.builtAt} → ${next.bundle.builtAt}`);
      data = next;
    } catch (e) {
      log(`데이터 갱신 실패(기존 데이터 유지): ${(e as Error).message}`);
    }
  }, REFRESH * 60_000).unref();
}

/* IP당 1분 요청 제한 (메모리, 서버 한 대 기준) */
const hits = new Map<string, { n: number; reset: number }>();
setInterval(() => {
  const now = Date.now();
  for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
}, 60_000).unref();
function allow(ip: string): { ok: boolean; retry: number } {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return { ok: true, retry: 0 };
  }
  h.n++;
  return { ok: h.n <= RATE, retry: Math.ceil((h.reset - now) / 1000) };
}
const clientIp = (req: IncomingMessage) =>
  (TRUST_PROXY ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() : "") || req.socket.remoteAddress || "unknown";

function cors(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
}
function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(c as Buffer);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf-8")) : undefined;
}

let served = 0;
const http = createHttpServer(async (req, res) => {
  cors(res);
  const url = new URL(req.url ?? "/", "http://x");
  if (req.method === "OPTIONS") return void res.writeHead(204).end();
  if (url.pathname === "/health" || url.pathname === "/") {
    return json(res, 200, { name: "minwon-manse-mcp", version: VERSION, data: data.bundle.version, builtAt: data.bundle.builtAt, minwon: data.bundle.minwon.length, mcp: "/mcp" });
  }
  if (url.pathname !== "/mcp") return json(res, 404, { error: "not found — MCP 주소는 /mcp" });
  if (req.method !== "POST") {
    // 상태 없는 서버라 GET(서버→클라이언트 스트림)·DELETE(세션 종료)는 쓰지 않는다
    return json(res, 405, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  }
  const lim = allow(clientIp(req));
  if (!lim.ok) {
    res.setHeader("Retry-After", String(lim.retry));
    return json(res, 429, { jsonrpc: "2.0", error: { code: -32000, message: `요청이 너무 많습니다. ${lim.retry}초 뒤 다시 시도하세요.` }, id: null });
  }
  try {
    const body = await readBody(req);
    const server = createServer(() => data);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
    served++;
  } catch (e) {
    const status = (e as { status?: number }).status ?? (e instanceof SyntaxError ? 400 : 500);
    if (status === 500) log(`오류: ${(e as Error).message}`);
    if (!res.headersSent) json(res, status, { jsonrpc: "2.0", error: { code: -32603, message: status === 413 ? "요청이 너무 큽니다" : status === 400 ? "잘못된 JSON" : "서버 오류" }, id: null });
  }
});

setInterval(() => {
  if (served) log(`지난 1시간 요청 ${served}건`);
  served = 0;
}, 3_600_000).unref();

http.listen(PORT, HOST, () => log(`listening http://${HOST}:${PORT}/mcp (IP당 분당 ${RATE}회)`));
