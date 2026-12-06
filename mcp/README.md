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
npm test             # 실제 MCP 통신으로 55개 점검 (build 는 매번 ../data 에서 bundle.json 을 새로 만든다)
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

**설치 없이 원격 서버로** — Claude(웹·Desktop) 설정 > 커넥터 > 사용자 지정 커넥터 추가 → 주소 `https://mcp.aisen.kr/mcp` (아래 2절)

npm 에 배포한 뒤에는 `"command": "npx", "args": ["-y", "minwon-manse-mcp"]` 로 바뀝니다.

## 2. 원격 서버 — https://mcp.aisen.kr/mcp (2026-12-06 운영 시작)

설치 없이 주소만 등록하면 누구나 쓰는 방식입니다. 서버는 iwinv VPS(Ubuntu 22.04, 다른 서비스와 함께 씀).

| 항목 | 설정 |
| --- | --- |
| 주소 | `https://mcp.aisen.kr/mcp` (상태 확인 `/health`) — DNS: Vercel 의 aisen.kr 에 `mcp` A 기록 |
| 실행 | `minwon-mcp.service` ([deploy/minwon-mcp.service](deploy/minwon-mcp.service)) — 127.0.0.1:8787, www-data, 메모리 상한 150MB |
| Node | `/opt/node22` (시스템에 설치하지 않음 — 이 서비스만 씀) |
| 파일 | `/srv/minwon_manse/mcp` — 저장소 전체가 아니라 빌드한 `dist/` + `package.json`·`package-lock.json` + `npm ci --omit=dev` |
| nginx | `sites-available/mcp.aisen.kr` 한 파일 ([deploy/nginx-mcp.conf](deploy/nginx-mcp.conf)), 접속 기록 끔, 인증서 certbot(자동 갱신) |

- `MINWON_BUNDLE` 이 웹 주소라 **웹에 배포된 데이터를 그대로** 받아 쓰고, 60분마다 새로 받습니다. **데이터만 고친 경우 서버에서 할 일 없음**(GitHub 푸시 → 웹 배포 → 60분 안에 MCP 반영).
- 상태 없는(stateless) Streamable HTTP 입니다.

**코드(`mcp/src`, `src/lib`)를 고친 경우 서버 갱신** — 이 PC에서:

```bash
cd mcp && npm run build && npm test
scp dist/http.js dist/stdio.js dist/bundle.json root@<서버>:/srv/minwon_manse/mcp/dist/
# 라이브러리 버전을 바꿨으면 package.json·package-lock.json 도 올리고 서버에서
#   cd /srv/minwon_manse/mcp && PATH=/opt/node22/bin:$PATH npm ci --omit=dev
ssh root@<서버> "systemctl restart minwon-mcp && sleep 3 && curl -s 127.0.0.1:8787/health"
```

- 되돌리기: `systemctl disable --now minwon-mcp` → `rm /etc/nginx/sites-enabled/mcp.aisen.kr` → `nginx -t && systemctl reload nginx` (다른 사이트 영향 없음)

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
