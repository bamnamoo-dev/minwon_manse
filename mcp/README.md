# 민원만세 MCP

서울특별시교육청 「민원편람」(2026 개정판)을 AI(Claude·ChatGPT 등)가 직접 찾아보고 **근거 쪽수와 함께** 답하게 해 주는 MCP 서버입니다.
웹 [민원만세](https://minwon.aisen.kr)와 **같은 데이터, 같은 검색·판정 코드**를 씁니다. 웹은 사람용 창구, MCP는 AI용 창구입니다.

> 비공식 실무 보조 도구입니다(교육청 공식 서비스 아님). 관계 법령이 바뀐 경우 법령이 우선합니다.

## 도구 (5종)

| 도구 | 하는 일 | 질문 예 |
| --- | --- | --- |
| `search_minwon` | 민원·업무안내 검색 (줄임말·초성·동의어) | "생기부 떼려면?" |
| `get_minwon` | 처리기간·수수료·신청방법·접수처·구비서류·확인사항·처리절차·근거법령·서식 + 편람 쪽수 | "졸업증명서 수수료는?" |
| `find_issuer` | 연도별 발급처 판정 (NEIS·학교증명발급시스템·FAX·우편·정부24·무인발급기) | "1998년 졸업생 졸업증명서 어디서?" |
| `check_identity` | 방문자·대상자 나이별 신원 확인 서류 | "할머니가 10살 손주 증명서 떼러 오셨어" |
| `get_guide` | 업무안내 38종 (민원 개요, 처리기간 계산 등) | "민원 처리기간 계산 방법" |

- 판정 근거: 편람 37~38쪽 '민원 창구별 종류 및 발급 가능 연도', 36쪽 '신청인 신원 확인 방법'
- 개인정보는 받지 않습니다. 연도·나이(숫자)만 받고, 서버는 검색어·입력값을 기록하지 않습니다.

## 1. 내 PC에서 쓰기 (로컬, 서버 자원 0)

```bash
cd mcp
npm install
npm run build        # dist/stdio.js, dist/http.js, dist/bundle.json 생성
npm test             # 실제 MCP 통신으로 45개 점검 (build 는 매번 ../data 에서 bundle.json 을 새로 만든다)
```

**Claude Desktop** — 설정 > 개발자 > 구성 편집(`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "minwon-manse": {
      "command": "node",
      "args": ["C:\\dev\\minwon_manse\\mcp\\dist\\stdio.js"]
    }
  }
}
```

- 이미 다른 내용이 있으면 덮어쓰지 말고 `mcpServers` 안에 `"minwon-manse"` 항목만 추가합니다.
- 마이크로소프트 스토어판 Claude Desktop은 설정 파일이 `%APPDATA%\Claude` 가 아니라 앱 전용 폴더에 있습니다. **반드시 앱의 「구성 편집」으로 여세요**(밖에서 만든 파일은 앱이 못 읽을 수 있음).
- `node` 를 못 찾는다는 오류가 나면 `"command"` 에 전체 경로(`"C:\\Program Files\\nodejs\\node.exe"`)를 쓰세요.
- 저장 후 Claude Desktop을 트레이에서 **완전히 종료**했다가 다시 켭니다.

**Claude Code**:

```bash
claude mcp add minwon-manse -- node C:\dev\minwon_manse\mcp\dist\stdio.js
```

npm 에 배포한 뒤에는 `"command": "npx", "args": ["-y", "minwon-manse-mcp"]` 로 바뀝니다.

## 2. 원격 서버로 공개하기 (iwinv)

주소 하나(`https://mcp.aisen.kr/mcp` 등)만 등록하면 누구나 쓰는 방식입니다.

```bash
# 서버에서
cd /srv/minwon_manse/mcp && npm ci && npm run build
PORT=8787 MINWON_BUNDLE=https://minwon.aisen.kr/data/bundle.json TRUST_PROXY=1 node dist/http.js
```

- `MINWON_BUNDLE` 을 웹 주소로 두면 **웹에 배포된 데이터를 그대로** 받아 쓰고, 60분마다 새로 받습니다. 편람 수정은 GitHub 에만 하면 웹과 MCP가 같이 바뀝니다.
- 상태 없는(stateless) Streamable HTTP 입니다. 주소: `/mcp`, 상태 확인: `/health`
- 상시 실행·HTTPS 는 `deploy/` 의 systemd·nginx 예시를 참고하세요.

| 환경변수 | 기본 | 설명 |
| --- | --- | --- |
| `PORT` | 8787 | |
| `HOST` | 127.0.0.1 | nginx 뒤에 둘 때. 직접 공개하면 0.0.0.0 |
| `MINWON_BUNDLE` | 패키지 안 bundle.json | 파일 경로 또는 https 주소 |
| `REFRESH_MINUTES` | 60 | 주소에서 다시 받는 간격. 0이면 안 받음 |
| `RATE_LIMIT` | 60 | IP 하나당 1분 요청 수. 넘으면 429 |
| `TRUST_PROXY` | (없음) | 1이면 X-Forwarded-For 로 방문자 IP 판단 (nginx 뒤) |
| `MINWON_SITE` | https://minwon.aisen.kr | 상세·서식 링크를 만들 웹 주소 |

트래픽: 응답 1건이 대부분 2KB 안팎(가장 긴 민원 상세 약 10KB)이라 iwinv 기본 제공량(하루 20GB)으로 하루 수백만 건까지 감당합니다.

## 구조

```
mcp/
  src/data.ts     데이터 불러오기 (bundle.json — 파일 또는 웹 주소)
  src/server.ts   도구 5종 정의 (검색·판정은 ../src/lib/search.ts·judge.ts 를 그대로 import)
  src/stdio.ts    로컬 실행 입구
  src/http.ts     원격 서버 입구 (요청 제한·데이터 자동 갱신)
  test/smoke.ts   stdio·http 양쪽 실제 통신 점검
  build.mjs       esbuild 로 dist/ 한 파일씩 묶고 bundle.json 복사
```

웹의 검색·판정 코드(`src/lib`)를 고치면 MCP 도 다시 빌드(`npm run build`)해야 반영됩니다. 데이터만 고친 경우 원격 서버는 자동 갱신, 로컬은 다시 빌드하면 됩니다.
