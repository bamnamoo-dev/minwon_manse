#!/usr/bin/env node
/**
 * 로컬 실행용 (내 PC의 Claude Desktop·Claude Code·Cursor 등이 직접 실행)
 *   npx minwon-manse-mcp            ← npm 배포 후
 *   node dist/stdio.js              ← 저장소에서 빌드 후
 * 표준출력(stdout)은 MCP 통신 전용이라 로그는 stderr 로만 쓴다.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadData } from "./data";
import { createServer, VERSION } from "./server";

const data = await loadData();
console.error(`[minwon-manse-mcp ${VERSION}] ${data.bundle.version} · 민원 ${data.bundle.minwon.length} · 업무안내 ${data.bundle.guides.length} (${data.source})`);
const server = createServer(() => data);
await server.connect(new StdioServerTransport());
