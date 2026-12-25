# 민원만세 — AI 코딩 에이전트 작업 규칙

서울특별시교육청 「민원편람」(**2026 개정판**, 2026-11-19 2025판에서 이관)을 원 소스로 한 **담당자용 종합 민원 검색기**.
**담당자 할 일: `docs/할일.md`** · **다음 작업(Phase 6 대국민용·QR): `docs/Phase6_작업지시서.md`** · 최근 작업·결정·남은 일: `docs/작업기록_2026-11-19.md`(2026판 이관), `docs/작업기록_2026-11-16.md` · 전체 계획: `docs/민원만세_개발계획서.md` · 디자인 개편: `docs/디자인_개편계획.md` · 데이터 검수 현황: `docs/검수_체크리스트.md`, `docs/extract_report.md`

## 절대 규칙
1. `source/` 편람 원본은 **절대 수정하지 않는다.** (2025판 `민원편람.md/.pdf`, 2026판 `민원편람(2026).pdf`)
   - 예외: `민원편람(2026).md`는 우리가 변환한 파일 — 변환 오류를 **PDF 글자대로** 고칠 때만 손대고 `docs/민원편람2026_MD변환기록.md`에 적는다
   - `민원서식.hwpx` = 2026판 Ⅴ장(민원서식 및 신청안내) 한글 통파일 — 서식 추출(`scripts/extract_forms_2026.py`)의 원본
   - `source/참고/` = **참고 자료일 뿐 원본이 아니다**(예: 서울특별시 민원편람 — 다른 기관). 민원 데이터 추출·이관·검수에 쓰지 않는다. git 제외(각 PC에만)
2. 민원 내용은 **`data/` JSON에서만 읽는다.** 코드에 민원 내용·연도·서류를 하드코딩하지 않는다.
3. **편람에 없는 내용을 지어내지 않는다.** 모르면 `TODO(검수필요)`로 표시하고 사람에게 묻는다.
4. `"reviewed": true` 인 데이터는 사람이 검수한 것 → 에이전트가 임의로 바꾸지 않는다.
   `npm run extract`는 reviewed 파일과 사람이 고친 파일(`_genHash` 불일치)을 자동으로 건너뛴다. `--force`는 사용자 허락 없이 쓰지 않는다.
5. 사용자가 입력한 출생연도·졸업연도 등은 **브라우저 밖으로 보내지 않는다**(서버 전송·로그·URL 쿼리 금지).
6. 데이터 스키마를 바꾸면 `scripts/validate.ts`, `scripts/extract_minwon.py`, 계획서 3장을 함께 고친다.

## 폴더
- `source/` 원본(읽기 전용) · `scripts/` 추출·검증 스크립트 · `data/` 민원·규칙·업무안내 JSON
- `public/pages/p{n}.webp` PDF 페이지 이미지(`npm run render-pages`로 생성, 배포를 위해 저장소에 포함) · `public/forms/` 서식 파일(hwpx+pdf 짝, `민원/`·`공무원/`) — 민원 연결은 `data/forms_files.json`
- `src/` React 앱 (Vite + React + TypeScript)

## 쪽 번호
- JSON의 `sourcePages`, `pdfPages` = **PDF 물리 쪽수** (= MD의 `<!-- PAGE: n -->`, = `p{n}.webp`)
- 편람 인쇄 쪽수 = PDF 쪽수 − 10 (예: 2026판 졸업증명서 PDF 141쪽 = 인쇄 131쪽)

## 주요 데이터
- `data/edition.json` **지금 쓰는 편람 판**(md·pdf 경로, 판 이름, 인쇄 쪽 차이) — 추출기·쪽 이미지·화면 출처 문구가 모두 여기서 읽음
- `data/minwon/M01~M91.json` 민원 91건 — **ID = 2026판 편람 번호** (스키마: `scripts/validate.ts`의 `Minwon`)
  - 2025판(96건) 번호와 다름. 옛 번호 ↔ 새 번호: `data/edition_map.json` (null = 2026판에서 없어진 민원)
  - `forms[]` 서식별 PDF 쪽 · `infoPages` 서식 앞의 참고 안내 쪽 · `officerChecks` 담당공무원 확인사항
  - `documentsSource` 구비서류 출처(요약표 / 신청서에서 자동 추출 / 편람에 목록 없음)
  - `pdfTextPages` MD 변환에서 빠져 PDF 텍스트로 보충한 쪽 (화면에서는 원문 이미지 우선 표시)
- 실행 환경: 이 PC는 `python` 명령이 동작하지 않음 → `py` 또는 `npm run extract` 사용
- `data/rules/issuance_years.json` 연도별 발급경로 규칙. 셀 `s`: yes/no/partial/from/range/status/text
  - `from`+`status` 동시 존재 = "status에 해당하거나 from 이후" (예: 재직자 또는 2003년 이후 퇴직자)
  - 연월 비교는 'YYYY' 또는 'YYYY-MM' 문자열. 'YYYY'만 있으면 그해 1월로 간주
- `data/rules/identity.json` 방문자 유형 × 대상자 나이 → 구비서류
- `data/guides/G01~G38.json` II·III·IV·VI장 업무안내(markdown 원문)
- `data/synonyms.json` 검색 동의어
- `data/forms_files.json` 민원 ↔ 서식 파일 연결(사람이 관리). `form`=편람 서식 이름과 같으면 그 줄에, 없으면 `label`로 추가 서식. `common.위임장`은 신원 확인(대리인)에 표시. data/minwon 은 고치지 않고 build_data 에서 합침
- `data/manuals/` 발급 시스템 매뉴얼(민원 상세 「어디서 발급하나요?」)
  - `links.json` 민원 ↔ 매뉴얼 연결(사람이 관리): `neis` 나이스 매뉴얼 쪽 순서, `neisRefs`+`neisRefNote` 전용 화면이 없어 참고로 보여주는 쪽, `certSystem` 학교증명발급시스템 절차 이름, `checked` 담당자 확인, `_meta.systemOrder` 둘 다 가능할 때 먼저 보여줄 시스템
  - `neis.json`·`certsys.json` 매뉴얼 PDF에서 자동 추출(직접 고치지 않음) → `npm run render-manuals` (이미지는 `public/neis/`·`public/certsys/`, 배포를 위해 저장소에 포함)
  - 매뉴얼 원본 PDF 2개는 `source/`에만 두고 git에 넣지 않음(.gitignore)

## 명령
- `npm run extract` — MD → data/minwon, data/guides 재생성 (reviewed=true 보호). 민원 개수·분류·업무안내 위치는 편람 목차에서 읽음
- 새 판이 나오면: PDF·MD를 `source/`에 넣고 `data/edition.json` 수정 → `scripts/migrate_edition.py` 사용법대로(옛 판·새 판 임시 추출 → 비교·이관) → 보고서 `docs/편람_이관보고_<연도>.md`
- `npm run render-pages` — 편람 PDF(edition.json) → public/pages (남는 옛 쪽 이미지는 지움)
- `npm run render-manuals` — 나이스·학교증명발급시스템 매뉴얼 → data/manuals/*.json + public/neis·certsys 이미지
- `py scripts/extract_forms_2026.py` — 2026판 민원서식 한글 통파일(`source/민원서식.hwpx`) + 편람 PDF → `public/forms/민원/` 서식 hwpx·pdf 61종 + `forms_files.json`·`forms_catalog.json` 연결 (2026-12-04 한 번 실행. 잘라낼 위치는 스크립트 안 SPECS 의 블록 번호 — 다음 판에서는 다시 정해야 함. 기존 서식 파일은 덮어쓰지 않음)
- `npm run validate` — 데이터 검증 (빌드 전 필수)
- `npm run dev` / `npm run build`
- `npm test` — `scripts/test.mjs`로 실행(드라이브 문자 소문자 `c:`·`h:`일 때 Vitest "failed to find the runner" 오류 회피). `npx vitest run` 직접 실행 금지. 테스트는 `src/` 안의 것만 찾는다(`vitest.config.ts`)
- `npm run backup` — git 기록 전체를 `minwon_manse.bundle` 하나로 묶어 구글 드라이브(`?:\내 드라이브\antigravity\minwon_manse` — 드라이브 문자는 자동으로 찾음)에 저장. 다른 폴더: `npm run backup -- "경로"`

## 배포
- GitHub Pages: master 에 푸시하면 `.github/workflows/deploy.yml` 이 테스트·검증·빌드 후 배포 → **https://minwon.aisen.kr**
  - 사용자 도메인: aisen.kr DNS 는 Vercel 에서 관리(네임서버 vercel-dns.com), `minwon` CNAME → bamnamoo-dev.github.io. 깃허브 Settings → Pages → Custom domain 에 등록됨
  - 예전 주소 bamnamoo-dev.github.io/minwon_manse 는 새 주소로 자동 이동
- `vite.config.ts` 의 `base: "./"`(상대 경로) — 하위 폴더·다른 서버에 올려도 동작. 코드에서 파일 주소는 반드시 `import.meta.env.BASE_URL` 을 붙인다
- 편람·매뉴얼 이미지, 서식 파일은 저장소에 포함되어 있어야 배포본에 들어간다(공개 자료)

## 작업 위치
- 작업 폴더: 각 PC의 `C:\dev\minwon_manse` — GitHub(`origin`, bamnamoo-dev/minwon_manse)이 사무실·집 PC를 잇는 기준 저장소
  - 다른 PC 처음 한 번: `git clone https://github.com/bamnamoo-dev/minwon_manse.git C:\dev\minwon_manse` → `npm install`
- 작업 시작 전 `git pull`, 끝나면 커밋
- **master 푸시 = 즉시 배포(minwon.aisen.kr)**. 푸시는 담당자가 요청할 때만. 덜 된 작업을 다른 PC로 옮길 때는 master 말고 다른 브랜치로 푸시(배포 안 됨)
- 외장하드 `H:\dev\minwon_manse`는 예전 사본(2026-11-16 이전 상태일 수 있음) — 작업하지 않는다

## 작업 방식
- Phase 단위로, 그 안에서도 파일 단위로 작게 작업하고 끝날 때마다 `npm run validate` + 동작 확인.
- 판별기 로직은 Vitest 단위 테스트 필수 (경계값: 1951-02, 1982-02, 2002-02, 2003-02, 2003-03, 2013-02, 2014-03).

## 앱 구조 (Phase 2~)
- `scripts/build_data.ts` → `public/data/bundle.json` (git 제외, `npm run dev`/`build` 전에 자동 생성)
- `src/lib/search.ts` 검색 엔진(초성·동의어·두 글자 조각 부분일치, 전부 브라우저 안에서 실행) · 테스트 `src/lib/search.test.ts` (`npm test`)
  - 검색 품질을 바꾸면 반드시 `npm test` 통과 확인. 새 실무 표현은 테스트에 추가
- `src/lib/router.ts` 해시 라우팅: `#/?q=&c=` 검색(c 없으면 홈은 첫 분류, `c=all` 전체), `#/m/M02` 민원, `#/g/G05` 업무안내, `#/judge` 판별기, `#/forms` 서식함
- `src/components/` SearchPage, MinwonDetail(창구형 상세), Issue(어디서 발급하나요 — 나이스/학교증명발급시스템 판정·처리 순서), GuideDetail(marked), FormsPage(서식함 — build_data 가 public/forms 폴더를 읽어 목록 생성, 분류·키워드는 폴더 안 forms_catalog.json·forms_index.json), PageViewer(원문 이미지·인쇄), ui(Mark·Step·Fold 등 공통 부품)
- 디자인 기준: **포털(aisen.kr) 컨셉** — 남색 머리 띠 + 흰 패널 + 블루 강조, 분류별 색
  - 색: `src/index.css` 상단 의미 색 `paper/sunk/surface/ink/ink-2/muted/line/line-strong/accent/accent-soft/mark/navy/cream`(bg-paper, text-ink, bg-navy …). 새 화면은 gray·slate 대신 의미 색. 빨강·초록·노랑은 판별 결과 전용
  - 화면 머리: `NavyHero`(ui.tsx) 안에 제목, 그 아래 내용은 `-mt-14` 로 띠에 걸쳐 올라옴. 단계는 `Step`(흰 패널) 한 줄로 쌓기
  - 분류별 색: `src/lib/colors.ts` `categoryTint` — 분류 이름을 코드에 적지 말고 데이터 분류 순서로
  - 시안은 로컬 커밋으로 먼저 보여주고 담당자 승인 후 푸시(푸시 = 배포)
- 주의: `useEffect(() => window.scrollTo(...))` 처럼 값을 반환하는 축약형 금지 (최신 브라우저는 Promise 반환 → React 오류)
- 개발 서버: `npm run dev` (http://localhost:5173)

## 판별기 (Phase 3~)
- `src/lib/judge.ts` 규칙 해석: `judgeRule`(연도별 발급경로), `estimateGraduation`(출생연도→졸업 추정), `judgeIdentity`(신원 확인), `guideMessage`(안내 문구)
  - 판정: ok(가능) / no(불가) / check(확인 필요: △·학교별·경계 연도에서 월 모름·추정 범위가 갈림) / need(연도 입력 필요)
  - 월을 모르는데 기준 연도와 같은 해면 반드시 check — 추측해서 ok/no 내지 않는다
- `src/lib/judge.test.ts` 경계값 테스트. 규칙 JSON을 고치면 `npm test`로 확인
- 화면: `src/components/Judge.tsx` (IssuanceJudge, IdentityJudge, JudgePage `#/judge`), 민원 상세에 자동 삽입(yearRuleIds 있는 민원)
- 입력 (2026-11-27): 버튼·경계는 규칙 데이터에서 자동 — `periodBands`(연도표 from/to → 시기 구간 버튼, 구간 대표 연월로 판정), `ageBands`(identity.json subjectAgeMin·Max → 연령대 버튼), `boundaryYears`(월이 필요한 해에만 월 선택), `parseBirthDigits`(생년월일 6·8자리). 공통 부품 `src/components/inputs.tsx`(Stepper − / +, ChoiceButtons, DatePicker). 숫자 칸에 `<input type="number">` 스피너 금지(모바일 안 보임·휠 오조작)
- 입력값(연도·나이·생년월일)은 컴포넌트 상태에만 — 주소(해시)·localStorage·서버에 넣지 않는다

## 대국민용 (Phase 6 — 데이터·화면 완료, QR은 하지 않기로 함 2026-11-27)
- 지시서·결정 이유·진행: `docs/Phase6_작업지시서.md`. 구현하면 이 절을 실제 구조대로 고친다
- `public/data/bundle_public.json`(build_data 가 생성, 타입 `PublicBundle`): officerChecks·process·guides·manuals·formsLibrary 제외, `reviewed=false` 민원 제외 (보안 목적 아님 — 편람은 공개 자료). 테스트 `src/lib/public.test.ts`
- 고정 주소는 `#/public/<영문 별칭>`(홈페이지·문자 안내용, 개정판 뒤에도 유지) — `data/public_links.json` `links`(사람이 관리, validate 가 형식·중복·대상 검사). 민원 번호(Mxx)를 QR에 넣지 않는다(화면 안 이동용 `#/public/m/<ID>`만). `data/minwon/*.json`에 별칭 필드를 넣지 않는다
- 민원인 화면 주소는 **`/minwon`**(= https://minwon.aisen.kr/minwon, 상세는 `/minwon#/<별칭>`). 담당자 화면의 「민원인 화면」 단추가 여기로 간다. 파일은 빌드 때 `vite.config.ts` 가 만든다(`src/lib/publicEntry.ts`). 예전 `#/public…` 주소도 계속 열린다
- 담당자 상세 「안내 주소 복사」: 별칭 있는 민원만(지금 열린 사이트 주소 기준, 도메인을 코드에 쓰지 않음). 별칭 없는 `#/public/m/ID` 는 보내지 않는다
- 담당자 검수 메모("담당자 확인·검수·실무 … 날짜")는 대국민 묶음에서 뺀다(build_data `STAFF_MEMO`, data 는 그대로). 메모를 새로 적을 때도 이 형식을 지키면 민원인 화면에 안 나간다
- 판별기 근거 쪽: `issuance_years.json`·`identity.json` 의 `_meta.sourceRef {title, pdfPages}` (판이 바뀌면 여기만)
- 민원인 화면 「가장 간편한 방법」·정부24 바로가기는 `data/gov24_links.json`(규칙 ID → 정부24 상세 주소). 되는지 여부는 편람 연도표로만 판정하고, 주소는 정부24 화면을 직접 열어 확인한 것만 넣는다
- 민원인이 찾는 민원이 없을 때의 문의처·전학 안내는 `data/public_help.json`(공식 누리집에서 확인한 것만). 민원인 화면 글씨 크기 하한은 `src/index.css` `.easy-read`
- 상황별 버튼은 `data/public_quick.json` `buttons[]`: `label` + `links`(별칭) 또는 `category`(분류) 중 하나 (코드에 민원 이름 금지)
- 화면: `src/components/Public.tsx`(PublicApp·첫 화면·검색) · `PublicDetail.tsx`. `App.tsx` 가 `#/public` 이면 데이터를 받기 전에 갈라서 bundle.json 을 받지 않는다(`usePublicData`)
- 대국민 판별기는 출생연도 추정 없음(`IssuanceJudge forPublic`). 경로 이름은 `issuance_years.json` `channels[].publicLabel`(같은 이름끼리 `mergeForPublic` 으로 한 줄)
- PWA(서비스 워커)는 만들지 않는다. 데이터 fetch 는 `cache: "no-cache"`

## MCP 서버 (mcp/ — v0.1.0, 2026-12-06)
- AI(Claude Desktop 등)가 편람을 찾아보고 근거 쪽수와 함께 답하게 하는 창구. 웹과 **같은 데이터(bundle.json)·같은 검색·판정 코드**(`src/lib/search.ts`·`judge.ts`를 import — 복사·재구현 금지). 사용법은 `mcp/README.md`
- 구조: `mcp/src/data.ts`(데이터 불러오기·링크 주소) · `server.ts`(도구 5종 search_minwon·get_minwon·find_issuer·check_identity·get_guide + 안내문) · `stdio.ts`(내 PC) · `http.ts`(원격 서버: POST /mcp, GET /health, IP당 분당 요청 제한) · `test/smoke.ts`(stdio·http 실제 통신 점검)
- 명령: `cd mcp && npm install && npm run build && npm test` — build 는 매번 `data/`에서 bundle.json 을 새로 만들어 `mcp/dist/`에 넣는다. `mcp/node_modules`·`mcp/dist` 는 git 제외
- **`src/lib`(검색·판정)를 고치면 mcp 도 다시 빌드·점검**한다(로컬 MCP 는 빌드한 것을 씀). 데이터만 고친 경우 원격 서버는 웹 `bundle.json` 을 60분마다(`REFRESH_MINUTES`) 자동으로 받는다
- 원칙: 답은 편람 데이터에서만(없으면 "편람에 없음"), 근거 쪽은 인쇄 쪽, 개인정보 입력란 금지(연도·월·나이·민원 이름만), 서버 로그에 검색어·입력값 금지, AI·외부 API 를 부르는 도구 추가 금지
- 답이 이상하면 `server.ts` 의 도구 설명·안내문을 다듬는다. 검색 순위 문제는 `data/synonyms.json` + `src/lib/search.test.ts`(웹 검색도 같이 좋아짐)
- **원격 서버 운영 중: https://mcp.aisen.kr/mcp** (2026-12-06, iwinv VPS — 챗봇 등 다른 서비스와 같은 서버). 구성·코드 갱신·되돌리기는 `mcp/README.md` 2절
  - 서버의 기존 nginx 설정·서비스·포트는 건드리지 않는다(MCP 몫은 `minwon-mcp.service`, `sites-available/mcp.aisen.kr`, `/srv/minwon_manse`, `/opt/node22` 뿐). 서버 메모리가 빠듯해 메모리 상한 150MB
  - 서버 접속·재시작·설정 변경은 담당자 확인 후에만. 서버 IP·계정은 저장소(공개)에 적지 않는다
- npm 배포·MCP 레지스트리 등록은 담당자 확인 후에만
