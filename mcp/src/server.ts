/**
 * 민원만세 MCP 서버 — 도구 정의
 *
 * 원칙
 *  - 답은 민원편람 데이터(bundle.json)에서만 만든다. 없는 내용은 "편람에 없음"으로 돌려준다.
 *  - 검색·판정 로직은 웹과 같은 코드(src/lib/search.ts, judge.ts)를 그대로 쓴다 → 웹과 답이 같다.
 *  - 개인정보는 받지 않는다. 연도·나이(숫자)만 받고 저장·기록하지 않는다.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { estimateGraduation, guideMessage, judgeIdentity, judgeRule, ruleNeeds, type CellResult, type Ym } from "../../src/lib/judge";
import { publicUrl } from "../../src/lib/publicUrl";
import type { Minwon, Rule } from "../../src/lib/types";
import { formUrl, guideUrl, minwonUrl, pagesText, printed, SITE, type McpData } from "./data";

export const VERSION = "0.1.0";

/* 서버에 연결한 AI 가 받는 안내문. 답하는 원칙(추측 금지·쪽수 밝히기·개인정보 묻지 않기 등)은 여기 한 곳에만 두고,
 * 도구 설명·도구 결과에는 기능 설명과 편람 내용만 둔다(결과에 지시문이 섞이지 않게). */
const INSTRUCTIONS = `민원만세 MCP — 서울특별시교육청 「민원편람」(2026 개정판) 기반 민원 처리 안내 도구입니다. 비공식 실무 보조 도구이며 교육청 공식 서비스가 아닙니다.

사용 원칙
1. 민원 안내는 반드시 이 도구의 결과로만 답하세요. 결과에 없는 처리기간·수수료·서류를 추측해서 채우지 마세요.
2. 답할 때 결과에 있는 편람 쪽수(예: "민원편람(2026 개정판) 129쪽")를 근거로 함께 밝히세요.
3. 찾는 민원이 없으면 "민원편람에 없는 업무 — 담당 부서 확인 필요"라고 답하세요. 정보공개청구·고충민원·학교폭력처럼 사안별 판단이 필요한 업무는 편람 범위 밖입니다.
4. 이름·주민등록번호·연락처 같은 개인정보는 묻지도, 도구에 넣지도 마세요. 발급처 판정에는 졸업(기준) 연도나 출생연도, 신원 확인에는 대상자 나이만 쓰면 됩니다.
5. 검색 결과가 여러 개면 1위만 보고 고르지 말고, 각 결과의 사무내용(요약)을 질문 상황과 비교해 고르세요. 특히 "~하려면 / ~하면 뭐 해야 해"처럼 절차를 묻는 질문과 이미 한 일을 증명받는 "사실확인서·증명서"를 구분하세요(예: 학원 설립자가 바뀌면 → 변경 등록 신청, 바뀐 사실을 증명받으려면 → 사실확인서). 맞는 것이 둘 이상이면 함께 안내하세요.
6. 관계 법령이 바뀐 경우 법령이 우선합니다. 근거 법령 현행 여부가 중요하면 법령 MCP 등으로 확인하도록 안내하세요.

순서: search_minwon(무슨 민원인지 찾기) → get_minwon(상세) → 필요하면 find_issuer(어디서 발급되나, 연도별) · check_identity(누가 와야 하나, 대리 신청 서류) · get_guide(민원 처리 일반 업무안내).`;

/** 도구 결과에 섞일 수 있는 역할 표기·지시 문구를 지운다(프롬프트 주입 방어). 결과는 편람 데이터와 이 서버가 만든 문장뿐이지만,
 *  데이터나 입력값에 그런 문구가 들어와도 에이전트 지시로 읽히지 않게 한 번 더 거른다 */
export function sanitize(s: string): string {
  return s
    .replace(/<\|[^|>]{0,40}\|>/g, "")
    .replace(/\[\s*\/?\s*(SYSTEM|SYS|INST|ASSISTANT|USER|HUMAN|DEVELOPER)\s*\]/gi, "")
    .replace(/<\/?\s*(system|assistant|user|human|developer)\s*>/gi, "")
    .replace(/(^|\n)[ \t>*#-]*(system|assistant|user|human|developer|시스템|어시스턴트)\s*[:：]/gi, "$1")
    .replace(/(ignore|disregard|forget)\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above)\s+(instructions?|prompts?|messages?)/gi, "")
    .replace(/(이전|위의?|앞의?|기존)\s*(모든\s*)?(지시|지침|명령|프롬프트)(사항|문)?(을|를)?\s*(모두\s*)?(무시|잊)[가-힣]*/g, "");
}

const ro = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const text = (s: string) => ({ content: [{ type: "text" as const, text: sanitize(s) }] });
const fail = (s: string) => ({ content: [{ type: "text" as const, text: sanitize(s) }], isError: true });

const VERDICT_MARK: Record<string, string> = { ok: "○ 가능", check: "△ 확인 필요", no: "× 불가", need: "? 연도 필요" };

/** ID(M02) 또는 이름으로 민원 찾기 — 이름이면 검색 1위가 검색어를 모두 포함할 때만 */
function resolveMinwon(d: McpData, key: string): Minwon | undefined {
  const k = key.trim();
  const byId = d.minwonById.get(k.toUpperCase());
  if (byId) return byId;
  const exact = d.bundle.minwon.find((m) => m.title === k || m.title.replace(/\s*신청$/, "") === k);
  if (exact) return exact;
  const hit = d.index.search(k, { limit: 1 })[0];
  return hit && hit.matchedAll && hit.doc.kind === "minwon" ? hit.doc.item : undefined;
}

/** 칸 안 줄바꿈(PDF 줄 넘김)을 띄어쓰기로 — 표시만 바꾸고 데이터는 그대로 */
const oneLine = (s: string | undefined) => (s ?? "").replace(/\s*\n\s*/g, " ").trim();

const pageImageUrl = (pdfPage: number) => `${SITE}/pages/p${pdfPage}.webp`;

/** 원문 변환 흔적 정리: PAGE BREAK 삭제, PAGE: n(PDF 쪽 — 그 쪽이 시작되는 자리) → 「── 여기부터 편람 n쪽 ──」(인쇄 쪽),
 *  나머지 HTML 주석 삭제. 끝에 남은 쪽 표시(다음 업무안내가 시작되는 쪽)는 뺀다 */
export function cleanMarkdown(d: McpData, md: string): string {
  return md
    .replace(/^[ \t]*<!--\s*PAGE BREAK\s*-->[ \t]*$/gm, "")
    .replace(/<!--\s*PAGE:\s*(\d+)\s*-->/g, (_, p: string) => `\n── 여기부터 편람 ${printed(d, Number(p))}쪽 ──\n`)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(/\n*── 여기부터 편람 \d+쪽 ──$/, "");
}

/** 병합 칸이 빠져 열이 어긋난 표가 있는가 — 한 표 안에서 칸 수가 머리줄과 다른 줄이 있으면 */
export function hasBrokenTable(md: string): boolean {
  let head = -1;
  for (const raw of md.split("\n")) {
    const l = raw.trim();
    if (!l.startsWith("|")) {
      head = -1;
      continue;
    }
    if (/^\|[\s:|-]+\|?$/.test(l)) continue; // 구분줄 | --- |
    const n = l.replace(/^\|/, "").replace(/\|$/, "").split("|").length;
    if (head < 0) head = n;
    else if (n !== head) return true;
  }
  return false;
}

/** 긴 업무안내 맨 위 목차 (## · ### 제목) */
function toc(md: string): string {
  const hs = md
    .split("\n")
    .filter((l) => /^#{2,3} /.test(l))
    .map((l) => (l.startsWith("### ") ? `  - ${l.slice(4).trim()}` : `- ${l.slice(3).trim()}`));
  return hs.length >= 3 ? `목차\n${hs.slice(0, 40).join("\n")}` : "";
}

/** 소제목(## · ###)에 검색어가 들어 있는 업무안내 — 소제목이 많이 맞는 순. 「처리기간」 → G02(처리기간·계산 방법) 처럼
 *  본문 표에 단어가 많은 업무안내보다 그 주제를 다루는 업무안내를 먼저 잡기 위함 (웹 검색 로직은 그대로) */
function guidesByHeading(d: McpData, query: string) {
  const q = query.replace(/\s+/g, "");
  if (q.length < 2) return [];
  return d.bundle.guides
    .map((g) => ({
      g,
      heads: g.markdown
        .split("\n")
        .filter((l) => /^#{2,3} /.test(l) && l.replace(/\s+/g, "").includes(q))
        .map((l) => l.replace(/^#+\s*/, "").trim()),
    }))
    .filter((x) => x.heads.length)
    .sort((a, b) => b.heads.length - a.heads.length);
}

function list(label: string, xs: string[] | undefined): string {
  const v = (xs ?? []).map((x) => oneLine(x)).filter(Boolean);
  return v.length ? `**${label}**\n${v.map((x) => `- ${x}`).join("\n")}\n` : "";
}

function minwonDetail(d: McpData, m: Minwon): string {
  const out: string[] = [];
  out.push(`# ${m.title} (${m.id}, 편람 민원 ${m.no}번)`);
  out.push(`분류: ${m.category} · 근거: ${pagesText(d, m.sourcePages)}${m.reviewed ? " · 담당자 검수 완료" : " · ⚠ 담당자 검수 전 데이터"}`);
  out.push(`웹에서 보기: ${minwonUrl(m.id)}`);
  const alias = d.aliasOf.get(m.id);
  if (alias) out.push(`민원인 안내용 주소(휴대폰): ${publicUrl(alias, d.bundle.publicBaseUrl, `${SITE}/`)}`);
  out.push("");
  out.push(`**사무내용** ${oneLine(m.summary)}`);
  out.push(`**처리기간** ${oneLine(m.period) || "편람에 적힌 값 없음 — 실무 기준 확인 필요"}`);
  out.push(`**수수료** ${oneLine(m.fee) || "편람에 적힌 값 없음"}`);
  out.push(`**신청방법** ${m.methods.join(", ") || "-"}`);
  out.push(`**접수처** ${m.receivers.join(", ") || "-"}`);
  out.push(`**처리과(발급기관)** ${oneLine(m.dept) || "-"} · **결재** ${oneLine(m.approval) || "-"}`);
  out.push("");
  out.push(list("구비서류", m.documents));
  out.push(list("담당공무원 확인사항", m.officerChecks));
  if (m.process?.length) {
    out.push("**처리 절차**");
    // 창구 이름이 없는 절차(예: M59)는 "- : 접수 → …" 가 되지 않게 단계만
    for (const p of m.process) out.push(`- ${p.channel ? `${p.channel}: ` : ""}${p.steps.join(" → ")}`);
    out.push("");
  }
  out.push(list("근거 법령", m.laws));
  out.push(list("참고사항", m.notes));
  if (m.guideScript) out.push(`**안내 멘트** ${m.guideScript}\n`);
  if (m.forms?.length) {
    out.push("**서식**");
    for (const f of m.forms) {
      const links = [f.hwp ? `한글 ${formUrl(f.hwp)}` : "", f.pdf ? `PDF ${formUrl(f.pdf)}` : ""].filter(Boolean).join(" · ");
      const page = f.pdfPages?.length ? ` (${pagesText(d, f.pdfPages)})` : "";
      out.push(`- ${f.name}${page}${links ? ` — ${links}` : ""}`);
    }
    out.push("");
  }
  const rules = m.yearRuleIds.filter((r) => d.bundle.rules.rules[r]);
  if (rules.length) {
    out.push(
      `**연도별 발급 경로 규칙 있음**: ${rules.map((r) => `${d.bundle.rules.rules[r].label}(${r})`).join(", ")} — 관련 도구: find_issuer(졸업·기준 연도별 발급 경로 판정)`,
    );
  }
  out.push("관련 도구: check_identity(방문자·대상자 나이별 신원 확인 서류)");
  return out.filter((x) => x !== "").join("\n");
}

function issuerReport(d: McpData, ruleId: string, rule: Rule, dates: Ym[], statuses: string[], basisText: string): string {
  const results: CellResult[] = judgeRule(rule, d.bundle.rules.channels, { dates, statuses });
  const need = ruleNeeds(rule);
  const lines: string[] = [];
  lines.push(`## ${rule.label} (${ruleId}) — 기준: ${rule.basis}`);
  if (basisText) lines.push(`입력: ${basisText}`);
  lines.push("| 발급 방법 | 판정 | 이유 |", "| --- | --- | --- |");
  for (const r of results) lines.push(`| ${r.channel.label} | ${VERDICT_MARK[r.verdict]} | ${r.reason} |`);
  if (rule.notes?.length) lines.push("", ...rule.notes.map((n) => `- ${n}`));
  if (need.statuses.length) lines.push(`- 신분에 따라 달라지는 칸이 있음(입력 statuses 로 판정): ${need.statuses.join(", ")}`);
  if (need.needsDate && !dates.length) lines.push(`- ${rule.basis}가 입력되지 않아 연도별 판정 없음(입력 year·month, 또는 birth_year + school_level).`);
  lines.push("", "안내 문구(창구·전화용):", "```", guideMessage(rule, results, basisText || rule.basis), "```");
  return lines.join("\n");
}

export function createServer(getData: () => McpData): McpServer {
  const server = new McpServer({ name: "minwon-manse", version: VERSION }, { instructions: INSTRUCTIONS });
  const categories = () => getData().categories.join(", ");

  server.registerTool(
    "search_minwon",
    {
      title: "민원 검색",
      description:
        "민원편람(2026)에서 민원·업무안내를 찾는다. 민원 이름, 줄임말(생기부·졸업장 등), 초성(ㅈㅇㅈㅁ), 상황 설명 단어로 찾을 수 있다. 결과마다 ID(M02, G05)·이름·분류·사무내용(요약)·처리기간·수수료가 나온다. 절차(신청·등록·신고)와 사실을 증명받는 서류(사실확인서·증명서)는 서로 다른 민원으로 나온다.",
      inputSchema: {
        query: z.string().min(1).max(100).describe("검색어 (예: '졸업증명서', '생기부 정정', '학원 설립자 변경')"),
        category: z.string().max(30).optional().describe("민원 분류로 좁히기 (예: 학생, 교원, 학원). 선택"),
        limit: z.number().int().min(1).max(20).optional().describe("결과 수 (기본 8)"),
      },
      annotations: { title: "민원 검색", ...ro },
    },
    async ({ query, category, limit }) => {
      const d = getData();
      if (category && !d.categories.includes(category)) return fail(`없는 분류입니다. 있는 분류: ${categories()}`);
      const hits = d.index.search(query, { category, limit: limit ?? 8 });
      const shown = new Set(hits.map((h) => h.doc.item.id));
      const byHead = category ? [] : guidesByHeading(d, query).filter((x) => !shown.has(x.g.id)).slice(0, 3);
      const headPart = byHead.length
        ? `\n\n소제목이 검색어와 맞는 업무안내 (get_guide):\n${byHead.map((x) => `- ${x.g.id} [업무안내] ${x.g.title} — ${x.heads.slice(0, 3).map((h) => `「${h}」`).join(", ")}`).join("\n")}`
        : "";
      if (!hits.length && byHead.length) return text(`검색 결과 — 민원은 찾지 못했습니다 (민원편람 ${d.bundle.edition})${headPart}`);
      if (!hits.length) return text(`검색 결과 — 해당하는 민원을 민원편람(${d.bundle.edition})에서 찾지 못했습니다. 다른 표현으로 찾을 수 있고, 편람 범위 밖 업무는 담당 부서 확인 대상입니다.\n분류: ${categories()}`);
      const lines = hits.map((h) => {
        const it = h.doc.item;
        if (h.doc.kind === "minwon") {
          const m = h.doc.item;
          // 항상 사무내용(요약)을 먼저 — AI 가 결과끼리 비교해 고르는 기준. 검색어가 본문에서 맞은 경우에만 맞은 부분을 짧게 덧붙인다
          const matchedPart = h.snippet !== m.summary ? h.snippet.replace(/\s+/g, " ").replace(/^…/, "").trim() : "";
          const why = matchedPart ? ` · 본문 일치: …${matchedPart.slice(0, 70)}…` : "";
          // 요약 안의 줄바꿈(원문 그대로)은 목록 한 줄이 쪼개지지 않게 띄어쓰기로
          return `- ${m.id} ${m.title} [${m.category}] — ${m.summary.replace(/\s+/g, " ").trim()}${why} (처리기간 ${m.period || "-"}, 수수료 ${m.fee || "-"})`;
        }
        return `- ${it.id} [업무안내] ${it.title} — ${oneLine(h.snippet.replace(/<!--[\s\S]*?-->/g, " "))}`;
      });
      const partial = hits.every((h) => !h.matchedAll) ? "\n※ 검색어를 모두 포함한 결과는 없어 일부만 맞는 결과." : "";
      return text(`검색 결과 ${hits.length}건 (민원편람 ${d.bundle.edition})\n${lines.join("\n")}${partial}${headPart}`);
    },
  );

  server.registerTool(
    "get_minwon",
    {
      title: "민원 상세",
      description:
        "민원 하나의 처리기간·수수료·신청방법·접수처·구비서류·담당공무원 확인사항·처리절차·근거법령·참고사항·서식과 편람 근거 쪽수를 돌려준다.",
      inputSchema: { id: z.string().min(1).max(60).describe("민원 ID(예: M02) 또는 정확한 민원 이름(예: 졸업증명서)") },
      annotations: { title: "민원 상세", ...ro },
    },
    async ({ id }) => {
      const d = getData();
      const m = resolveMinwon(d, id);
      if (!m) return fail(`해당 민원을 찾지 못했습니다. 민원 ID 범위: M01~M${String(d.bundle.minwon.length).padStart(2, "0")} (search_minwon 결과의 ID)`);
      return text(minwonDetail(d, m));
    },
  );

  server.registerTool(
    "find_issuer",
    {
      title: "발급처 판정",
      description:
        "증명서를 어디서 발급받을 수 있는지(NEIS·학교증명발급시스템·FAX민원·우편·정부24·무인민원발급기) 편람의 '민원 창구별 발급 가능 연도' 표로 판정한다. 입력은 졸업(기준) 연도, 또는 출생연도+학교급(졸업 연도 추정). 연도·월 외 개인정보 입력란은 없다.",
      inputSchema: {
        minwon_id: z.string().max(60).optional().describe("민원 ID 또는 이름 (예: M02, 졸업증명서). rule_id 가 없으면 필수"),
        rule_id: z.string().max(40).optional().describe("규칙 ID를 직접 지정 (예: graduation_en). 선택"),
        year: z.number().int().min(1900).max(2100).optional().describe("기준 연도 (졸업·제적·합격·퇴직 연도 등, 출생연도 아님)"),
        month: z.number().int().min(1).max(12).optional().describe("기준 월 (경계 연도일 때 필요)"),
        birth_year: z.number().int().min(1900).max(2100).optional().describe("기준 연도를 모를 때 출생연도 (school_level 과 함께)"),
        birth_month: z.number().int().min(1).max(12).optional().describe("출생 월 (1~2월생 조기입학 추정에 사용)"),
        school_level: z.enum(["초", "중", "고"]).optional().describe("출생연도로 졸업연도를 추정할 학교급"),
        statuses: z.array(z.string().max(20)).max(4).optional().describe("해당 신분 (예: 재학생, 재학생(졸업예정자), 재직자, 퇴직예정자)"),
      },
      annotations: { title: "발급처 판정", ...ro },
    },
    async ({ minwon_id, rule_id, year, month, birth_year, birth_month, school_level, statuses }) => {
      const d = getData();
      const all = d.bundle.rules.rules;
      let ruleIds: string[] = [];
      let m: Minwon | undefined;
      if (rule_id) {
        if (!all[rule_id]) return fail(`없는 규칙입니다. 규칙: ${Object.entries(all).map(([k, r]) => `${k}(${r.label})`).join(", ")}`);
        ruleIds = [rule_id];
      } else if (minwon_id) {
        m = resolveMinwon(d, minwon_id);
        if (!m) return fail("해당 민원을 찾지 못했습니다(search_minwon 결과의 ID 사용).");
        ruleIds = m.yearRuleIds.filter((r) => all[r]);
        if (!ruleIds.length)
          return text(
            `${m.title}(${m.id})은 편람의 '연도별 발급 가능 표'에 없는 민원입니다. 접수처·신청방법은 get_minwon 결과에 있습니다.\n접수처: ${m.receivers.join(", ")} · 신청방법: ${m.methods.join(", ")}`,
          );
      } else return fail("입력 부족: minwon_id 또는 rule_id 중 하나가 필요합니다.");

      let dates: Ym[] = [];
      let basisText = "";
      if (year) {
        dates = [{ year, month }];
        basisText = `기준 ${year}년${month ? ` ${month}월` : ""}`;
      } else if (birth_year && school_level) {
        dates = estimateGraduation(birth_year, school_level, birth_month);
        basisText = `출생 ${birth_year}년${birth_month ? ` ${birth_month}월` : ""} → ${school_level}졸업 추정 ${dates.map((x) => `${x.year}년 ${x.month}월`).join(" 또는 ")} (정규 진학 기준 추정, 유급·조기입학·검정고시는 반영 안 됨)`;
      } else if (birth_year) return fail("입력 부족: 출생연도로 추정하려면 school_level(초·중·고)이 필요합니다.");

      const head = `발급 경로 판정 — 근거: ${pagesText(d, d.bundle.rules.source.pdfPages)} '${d.bundle.rules.source.title}'${m ? `\n민원: ${m.title} (${m.id})` : ""}`;
      const body = ruleIds.map((r) => issuerReport(d, r, all[r], dates, statuses ?? [], basisText)).join("\n\n");
      return text(`${head}\n\n${body}\n\n※ 판정은 편람 표 기준. '△ 확인 필요'는 해당 학교·기관 확인 대상. 방문 시 신분증 지참. 대리인 서류는 check_identity 참고.`);
    },
  );

  server.registerTool(
    "check_identity",
    {
      title: "신청인 신원 확인",
      description:
        "창구 방문 신청 시 누가 오면 어떤 신분증·서류가 필요한지 편람 '신청인 신원 확인 방법' 표로 판정한다. 입력은 방문자 유형과 증명서 대상자(학생 등)의 만 나이뿐이다.",
      inputSchema: {
        visitor: z.enum(["self", "guardian", "proxy"]).describe("방문자: self=본인, guardian=법정대리인(부모 등), proxy=그 밖의 대리인(조부모·친척·지인 등)"),
        subject_age: z.number().int().min(0).max(130).describe("증명서 대상자(본인)의 만 나이"),
      },
      annotations: { title: "신청인 신원 확인", ...ro },
    },
    async ({ visitor, subject_age }) => {
      const d = getData();
      const rules = d.bundle.identity;
      const r = judgeIdentity(rules, visitor, subject_age);
      const label = { self: "본인", guardian: "법정대리인", proxy: "대리인(법정대리인 외)" }[visitor];
      const lines = [`신청인 신원 확인 — 근거: ${pagesText(d, rules.source.pdfPages)} '${rules.source.title}'`, `방문자: ${label} · 대상자 만 ${subject_age}세`, ""];
      if (!r.matched) lines.push(`편람 표에 없는 경우입니다. ${r.note}`);
      else if (r.case.denied) lines.push(`✕ 이 조합으로는 신청할 수 없습니다. ${r.case.message ?? ""}`);
      else lines.push(`필요 서류 (${r.case.visitor} / ${r.case.subject}):`, ...r.case.documents.map((x) => `- ${x}`));
      if (r.matched && r.case.source) lines.push(`(출처: ${r.case.source})`);
      lines.push("", "기본 원칙:", ...rules.basis.map((b) => `- ${b}`));
      const common = Object.values(d.bundle.formsCommon ?? {});
      // 공통 서식(위임장 등): 그 밖의 대리인이거나, 필요 서류에 그 서식이 들어 있을 때 (예: 부모가 성인 자녀 대리 → 자녀가 쓴 위임장)
      // 웹(src/components/Judge.tsx IdentityJudge)과 같은 조건
      const docs = r.matched ? r.case.documents : [];
      const forms = common.filter((f) => visitor === "proxy" || docs.some((x) => x.includes(f.name)));
      if (forms.length) lines.push("", "공통 서식:", ...forms.map((f) => `- ${f.name} — 한글 ${formUrl(f.hwp)} · PDF ${formUrl(f.pdf)}`));
      return text(lines.join("\n"));
    },
  );

  server.registerTool(
    "get_guide",
    {
      title: "업무안내",
      description: "민원편람 앞부분 업무안내(민원 개요, 처리기간 계산, 접수·이송 등 38종)를 ID(G01~G38) 또는 제목으로 가져온다. 처리기간 계산 방법(기간 세는 법·공휴일 제외 등)은 G02 「민원의 처리」, 업무별 처리기간·신청방법·수수료를 모은 표는 G36 「민원처리 기준표」.",
      inputSchema: { id: z.string().min(1).max(60).describe("업무안내 ID(예: G05) 또는 제목 일부") },
      annotations: { title: "업무안내", ...ro },
    },
    async ({ id }) => {
      const d = getData();
      // 찾는 순서: ID → 제목에 포함 → 소제목에 포함(많이 맞는 순) → 검색
      const key = id.trim();
      const flat = key.replace(/\s+/g, "");
      let g = d.guideById.get(key.toUpperCase());
      const related: string[] = [];
      if (!g) {
        const byTitle = flat.length >= 2 ? d.bundle.guides.find((x) => x.title.replace(/\s+/g, "").includes(flat)) : undefined;
        const byHead = guidesByHeading(d, key);
        const bySearch = d.index
          .search(key)
          .filter((h) => h.doc.kind === "guide")
          .map((h) => h.doc.item as (typeof d.bundle.guides)[number]);
        g = byTitle ?? byHead[0]?.g ?? bySearch[0];
        // 제목으로 찾았으면 제목이 같이 맞는 것만, 아니면 소제목이 맞는 것 + 검색 상위 2개
        const others = byTitle
          ? d.bundle.guides.filter((x) => x.title.replace(/\s+/g, "").includes(flat))
          : [...byHead.map((y) => y.g), ...bySearch.slice(0, 2)];
        for (const x of others) {
          if (g && x.id !== g.id && !related.includes(`${x.id} ${x.title}`)) related.push(`${x.id} ${x.title}`);
        }
      }
      if (!g) return fail(`해당 업무안내를 찾지 못했습니다. 목록: ${d.bundle.guides.map((x) => `${x.id} ${x.title}`).join(", ")}`);
      const MAX = 12000;
      const clean = cleanMarkdown(d, g.markdown);
      const md = clean.length > MAX ? `${clean.slice(0, MAX)}\n\n…(이하 생략 — 전체는 웹에서 보기)` : clean;
      const head = [`[${g.chapter}] ${g.title} (${g.id}) — 근거: ${pagesText(d, g.sourcePages)}`, `웹에서 보기: ${guideUrl(g.id)}`];
      if (hasBrokenTable(g.markdown)) {
        head.push(
          "",
          "⚠ 이 업무안내의 표는 원문 PDF의 병합 칸이 변환 때 빠져 열이 어긋난 곳이 있습니다. ○·△ 표시나 값이 어느 열인지는 아래 원문 쪽 이미지에서 확인 가능(표만으로는 열을 확정할 수 없음).",
          `원문 쪽 이미지: ${g.sourcePages.map((p) => `${printed(d, p)}쪽 ${pageImageUrl(p)}`).join(" · ")}`,
        );
      }
      if (related.length) head.push(`관련 업무안내: ${related.slice(0, 4).join(" · ")}`);
      const t = clean.length > 3000 ? toc(clean) : "";
      if (t) head.push("", t);
      return text(`${head.join("\n")}\n\n${md}`);
    },
  );

  return server;
}
