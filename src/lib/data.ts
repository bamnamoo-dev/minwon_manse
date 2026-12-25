import { useEffect, useState } from "react";
import { SearchIndex } from "./search";
import type { Bundle, Guide, Minwon, PublicBundle, PublicMinwon } from "./types";

export interface AppData {
  bundle: Bundle;
  index: SearchIndex;
  minwonById: Map<string, Minwon>;
  guideById: Map<string, Guide>;
  categories: string[];
}

/** 데이터를 받아 화면 상태로 — 실패하면 error, retry 를 부르면 처음부터 다시 받는다 */
function useLoaded<T>(load: () => Promise<T>): { data?: T; error?: string; retry: () => void } {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    load().then(
      (data) => setState({ data }),
      (e: Error) => setState({ error: e.message }),
    );
  }, [load, attempt]);
  const retry = () => {
    setState({});
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}

let cache: Promise<AppData> | null = null;
/** PDF 쪽 − 인쇄 쪽 (data/edition.json printedPageOffset, 데이터를 불러올 때 채움) */
let pageOffset = 0;

/** 대국민 전용 하위 경로(예: aisen.kr/minwon)에서 열렸는지 */
export const isPublicOnly = () => Boolean(typeof window !== "undefined" && window.__PUBLIC_BASE__);

/** 정적 파일(data·pages·forms) 기준 경로 — 대국민 전용 경로로 프록시된 경우 그 경로를 우선 */
export const assetBase = () => (typeof window !== "undefined" && window.__PUBLIC_BASE__) || import.meta.env.BASE_URL;

function load(): Promise<AppData> {
  // no-cache: 매번 서버에 바뀌었는지 묻고 안 바뀌었으면 가진 것을 씀 → 배포하면 바로 최신 데이터 (PWA 없음)
  cache ??= fetch(`${assetBase()}data/bundle.json`, { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(`데이터를 불러오지 못했습니다 (${r.status})`);
      return r.json() as Promise<Bundle>;
    })
    .then((bundle) => {
      pageOffset = bundle.printedPageOffset;
      return bundle;
    })
    .then((bundle) => ({
      bundle,
      index: new SearchIndex(bundle.minwon, bundle.guides, bundle.synonyms),
      minwonById: new Map(bundle.minwon.map((m) => [m.id, m])),
      guideById: new Map(bundle.guides.map((g) => [g.id, g])),
      categories: [...new Set(bundle.minwon.map((m) => m.category))],
    }))
    .catch((e: Error) => {
      cache = null; // 실패한 결과를 붙잡아 두지 않는다 — 다시 열면 새로 받음
      throw e;
    });
  return cache;
}

export const useAppData = () => useLoaded(load);

/** PDF 쪽 → 페이지 이미지 경로 */
export const pageImg = (p: number) => `${assetBase()}pages/p${p}.webp`;
/** PDF 쪽 → 편람 인쇄 쪽수 (차이는 data/edition.json printedPageOffset) */
export const printedPage = (p: number) => p - pageOffset;
/** 쪽 목록 → "141" 또는 "141~143" */
export const pageRange = (pages: number[]) =>
  pages.length > 1 && pages.at(-1) !== pages[0] ? `${pages[0]}~${pages.at(-1)}` : `${pages[0]}`;

/** 이 민원에 '어디서 발급하나요?' 단계가 있는지 (연도별 발급 규칙 또는 발급 시스템 매뉴얼 연결) */
export const hasIssueStep = (data: AppData, m: Minwon) =>
  m.yearRuleIds.some((r) => data.bundle.rules.rules[r]) || !!data.bundle.manuals?.links[m.id];

/** 서식 파일(public/forms 기준 경로) → 주소. 한글·공백·괄호가 있어 경로 조각마다 인코딩 */
export const formUrl = (path: string) => `${assetBase()}forms/${path.split("/").map(encodeURIComponent).join("/")}`;

/* ───────── 대국민용 (#/public…, Phase 6) — 작은 묶음 bundle_public.json 만 받는다 ───────── */

export interface PublicData {
  bundle: PublicBundle;
  /** 업무안내 없이 민원만 검색 */
  index: SearchIndex<PublicMinwon>;
  minwonById: Map<string, PublicMinwon>;
  /** 민원 ID → 고정 별칭 (data/public_links.json) */
  aliasOf: Map<string, string>;
  categories: string[];
}

let publicCache: Promise<PublicData> | null = null;

function loadPublic(): Promise<PublicData> {
  publicCache ??= fetch(`${assetBase()}data/bundle_public.json`, { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(`안내 자료를 불러오지 못했습니다 (${r.status})`);
      return r.json() as Promise<PublicBundle>;
    })
    .then((bundle) => {
      pageOffset = bundle.printedPageOffset;
      return {
        bundle,
        index: new SearchIndex(bundle.minwon, [], bundle.synonyms),
        minwonById: new Map(bundle.minwon.map((m) => [m.id, m])),
        aliasOf: new Map(Object.entries(bundle.links).map(([alias, id]) => [id, alias])),
        categories: [...new Set(bundle.minwon.map((m) => m.category))],
      };
    })
    .catch((e: Error) => {
      publicCache = null;
      throw e;
    });
  return publicCache;
}

export const usePublicData = () => useLoaded(loadPublic);

/** 대국민 첫 화면 경로 (대국민 전용 진입이면 "/", 아니면 "/public") */
export const publicPath = () => (isPublicOnly() ? "/" : "/public");
export const publicHomeHref = () => (isPublicOnly() ? "#/" : "#/public");

/** 대국민 민원 상세 주소 — 별칭이 있으면 고정 주소, 없으면 화면 안 이동용 m/ID */
export const publicMinwonHref = (aliasOf: Map<string, string>, id: string) => {
  const a = aliasOf.get(id);
  const prefix = isPublicOnly() ? "#" : "#/public";
  return a ? `${prefix}/${a}` : `${prefix}/m/${id}`;
};
