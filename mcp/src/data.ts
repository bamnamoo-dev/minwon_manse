/**
 * 데이터 불러오기 — 웹(민원만세)이 쓰는 묶음 파일 bundle.json 을 그대로 쓴다.
 *
 * 어디서 불러오나 (MINWON_BUNDLE 환경변수)
 *   - 비어 있으면: 패키지에 같이 들어 있는 dist/bundle.json (npm 으로 설치한 경우)
 *     저장소에서 바로 실행하면 ../public/data/bundle.json (npm run build-data 로 만든 것)
 *   - 파일 경로: 그 파일
 *   - https://… 주소: 그 주소에서 받는다 (예: https://minwon.aisen.kr/data/bundle.json)
 *     → 웹에 배포된 데이터와 MCP 가 항상 같은 판을 본다. 원격 서버(iwinv)는 이 방식을 권장.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SearchIndex } from "../../src/lib/search";
import type { Bundle, Guide, Minwon } from "../../src/lib/types";

export interface McpData {
  bundle: Bundle;
  index: SearchIndex;
  minwonById: Map<string, Minwon>;
  guideById: Map<string, Guide>;
  categories: string[];
  /** 민원 ID → 대국민 고정 주소 별칭 */
  aliasOf: Map<string, string>;
  /** 데이터를 불러온 곳 (로그용) */
  source: string;
  loadedAt: Date;
}

/** 웹 주소 — 상세 화면·서식 파일 링크를 만들 때 쓴다 */
export const SITE = (process.env.MINWON_SITE ?? "https://minwon.aisen.kr").replace(/\/+$/, "");

const here = dirname(fileURLToPath(import.meta.url));

function defaultPath(): string {
  const candidates = [
    join(here, "bundle.json"), // dist/bundle.json (빌드된 패키지)
    join(here, "../../public/data/bundle.json"), // 저장소에서 tsx 로 실행 (mcp/src → public/data)
    join(here, "../../../public/data/bundle.json"),
  ];
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error("bundle.json 을 찾지 못했습니다. 저장소 루트에서 `npm run build-data` 를 먼저 실행하거나 MINWON_BUNDLE 을 지정하세요.");
  return hit;
}

async function readBundle(src: string): Promise<Bundle> {
  if (/^https?:\/\//.test(src)) {
    const r = await fetch(src, { headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`데이터를 받지 못했습니다 (${r.status} ${src})`);
    return (await r.json()) as Bundle;
  }
  return JSON.parse(readFileSync(src, "utf-8")) as Bundle;
}

export async function loadData(src = process.env.MINWON_BUNDLE || defaultPath()): Promise<McpData> {
  const bundle = await readBundle(src);
  if (!Array.isArray(bundle.minwon) || !bundle.minwon.length) throw new Error(`민원 데이터가 비어 있습니다 (${src})`);
  return {
    bundle,
    index: new SearchIndex(bundle.minwon, bundle.guides, bundle.synonyms),
    minwonById: new Map(bundle.minwon.map((m) => [m.id, m])),
    guideById: new Map(bundle.guides.map((g) => [g.id, g])),
    categories: [...new Set(bundle.minwon.map((m) => m.category))],
    aliasOf: new Map(Object.entries(bundle.publicLinks ?? {}).map(([alias, id]) => [id, alias])),
    source: src,
    loadedAt: new Date(),
  };
}

/** PDF 쪽 → 편람 인쇄 쪽 */
export const printed = (d: McpData, pdfPage: number) => pdfPage - d.bundle.printedPageOffset;

/** 쪽 목록 → "편람 129~130쪽" (인쇄 쪽 기준) */
export function pagesText(d: McpData, pdfPages: number[]): string {
  if (!pdfPages?.length) return "";
  const ps = [...new Set(pdfPages)].sort((a, b) => a - b).map((p) => printed(d, p));
  const range = ps.length > 1 ? `${ps[0]}~${ps.at(-1)}` : `${ps[0]}`;
  return `민원편람(${d.bundle.edition}) ${range}쪽`;
}

export const minwonUrl = (id: string) => `${SITE}/#/m/${id}`;
export const guideUrl = (id: string) => `${SITE}/#/g/${id}`;
/** 서식 파일 주소. encodeURIComponent 는 ( ) 를 그대로 두므로 따로 바꾼다 — AI 가 마크다운 링크 [..](주소) 로 감쌀 때 ')' 에서 주소가 잘리지 않게 */
const enc = (s: string) => encodeURIComponent(s).replace(/\(/g, "%28").replace(/\)/g, "%29");
export const formUrl = (path: string) => `${SITE}/forms/${path.split("/").map(enc).join("/")}`;
