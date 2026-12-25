/**
 * 민원인에게 보내는 안내 주소 — 웹(담당자 상세 「안내 주소 복사」)과 MCP 가 같은 주소를 쓰게 한 곳에 둔다.
 * baseUrl(data/public_links.json)이 있으면 `<baseUrl>#/<별칭>`, 없으면 그 사이트의 `#/public/<별칭>`
 */
export function publicUrl(alias: string, baseUrl: string | undefined, siteUrl: string): string {
  const base = baseUrl?.replace(/\/+$/, "");
  return base ? `${base}#/${alias}` : `${siteUrl}#/public/${alias}`;
}
