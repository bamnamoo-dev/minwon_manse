# Phase 6 작업 지시서 — 대국민용(모바일) 화면 + 창구 QR

> 2026-11-27 확정. 개발 에이전트(안티그라비티 등)에 아래 「지시서」를 그대로 붙여 넣는다.
> 배경·결정 이유: `docs/민원만세_개발계획서.md` 0장·3-3·5장 Phase 6·9장

## 결정 사항
| 항목 | 결정 | 이유 |
|---|---|---|
| 검수 전(`reviewed=false`) 민원 | 대국민용에서 **제외** | 틀린 안내가 민원인에게 나가는 위험 > 검색 안 되는 불편 |
| QR 주소 | **영문 고정 별칭** `#/public/<별칭>`, `data/public_links.json`(사람이 관리) | 민원 번호(M02 등)는 개정판마다 바뀜 → 인쇄한 QR이 틀린 민원을 가리키게 됨. 민원 JSON에 넣으면 추출·검수 보호 규칙과 충돌 |
| 대국민 데이터 분리 | `officerChecks`·`process`·`guides` 제외 | 화면 단순화·용량 절감 (**보안 아님**: 편람은 공개 자료이고 bundle.json도 같은 사이트에 있음) |
| PWA | 만들지 않음, fetch `cache: "no-cache"` | 옛 안내가 캐시에 남는 위험 없이 배포 즉시 최신 |
| 대국민 판별기 | 출생연도 추정 없음, 졸업 연·월 직접 입력 | 추정 결과를 민원인이 확정으로 오해할 위험 |
| HWP 서식 | PDF 먼저, HWP는 접어 두기 | 모바일은 PDF가 기본, 직접 작성할 사람을 위해 HWP는 남김 |
| 화면 안 이동 주소 | 별칭 없는 민원은 `#/public/m/<ID>` (QR에는 쓰지 않음) | 「검정고시」처럼 분류 버튼으로 연 민원도 상세를 볼 수 있게. 인쇄되는 주소는 별칭만 |
| 발급 시스템 매뉴얼 | 대국민용에서 제외 | 나이스·학교증명발급시스템 캡처는 담당자 내부 화면 |
| 판별 결과 경로 | 연도표 `channels[].group`으로 묶어 표시(예: NEIS·증명발급시스템 → 방문) | 민원인에게는 둘 다 「교육기관 방문」 |

## 지시서
```
C:\dev\minwon_manse 프로젝트. AGENTS.md 규칙을 먼저 읽고 따를 것. 시작 전 git pull.
목표: 담당자용(PC)과 대국민용(모바일) 두 갈래. 계획은 docs/민원만세_개발계획서.md 「Phase 6」, 결정 이유는 docs/Phase6_작업지시서.md.

1. 대국민용 데이터 (scripts/build_data.ts)
   - public/data/bundle_public.json 따로 생성: officerChecks, process, guides 제외 (목적: 화면 단순화·용량 절감. 보안 아님, 원본은 공개 편람)
   - reviewed=false 민원은 bundle_public 에서 제외
   - 앱의 데이터 fetch 는 cache: "no-cache" 로 받기
2. 대국민 고정 주소
   - data/public_links.json (사람이 관리): { "영문별칭": "민원ID" } 예: { "cert-graduation": "M02" }
   - data/minwon/*.json 은 고치지 않는다. build_data 에서 합친다
   - 라우트 #/public/<별칭>. 별칭이 없는 민원은 대국민 상세 주소를 만들지 않는다
   - validate.ts: 별칭 중복, 없는 민원ID, 제외된(reviewed=false) 민원을 가리키는 별칭은 오류
   - 처음에는 M01~M20 중 학생·교직원 증명서만 별칭 초안을 만들고 목록을 보여 줄 것(담당자가 확정한 뒤 다음 단계)
3. 대국민 화면
   - 첫 화면 상황별 버튼은 data/public_quick.json 에서 읽기(코드에 민원 이름 쓰지 않기). 버튼은 별칭이나 분류로 연결, validate 에서 검사
   - 찾는 민원이 없을 때 "해당 기관에 문의" 안내
   - 서식은 PDF 먼저, HWP는 접어 두기
   - "편람 기반 비공식 안내, 최종 확인은 해당 기관" 문구
   - 모바일 화면 기준, 디자인은 AGENTS.md 디자인 기준(의미 색·NavyHero) 따름
4. 대국민 판별기: 출생연도 추정 없이 졸업 연·월 직접 입력. 월을 모르고 기준 연도와 같으면 "확인 필요". 입력값은 컴포넌트 상태에만 (주소·localStorage 금지)
5. QR (qrcode.react): 담당자 민원 상세에 #/public/<별칭> QR 표시(별칭 있는 민원만) + 여러 장 일괄 인쇄 화면
6. PWA(서비스 워커)는 만들지 않는다

각 단계마다 npm run validate, npm test, npm run build 통과 후 로컬 커밋. 대국민 화면·별칭 검사 테스트 추가.
끝나면 AGENTS.md(데이터·라우트·앱 구조)와 계획서 9장 진행 현황을 실제 구현대로 고칠 것.
푸시하지 말 것(master 푸시 = 배포).
```

## 진행
- [x] 1단계 데이터 (2026-11-27): `bundle_public.json`(민원 91 · 별칭 20 · 248KB, 담당자용 505KB), `data/public_links.json`·`data/public_quick.json` 초안, validate 검사, `src/lib/public.test.ts`, fetch no-cache
- [x] 별칭·버튼 초안 담당자 확정 (2026-11-27, 초안 그대로)
- [x] 2·3단계 화면 (2026-11-27): `#/public` 첫 화면(검색·상황별 버튼·분류별 전체), 상세(발급처 판별·신원 확인·서식), 375px 휴대폰 폭 확인
  - 판별기: `forPublic` — 출생연도 추정 없음, 경로는 `issuance_years.json` `channels[].publicLabel` 로 묶음(`mergeForPublic`, 둘 중 하나라도 되면 가능), 담당자용 안내 문구 복사 없음
  - 신원 확인은 증명서(즉시형)에만 — 인허가·신고 같은 기간형 민원에는 안 보임
- [ ] 4단계 QR · [ ] 5단계 문서 정리

## 담당자 확인 지점
1. 2단계: 별칭 초안 확정 — QR로 인쇄되면 바꾸기 어려움
2. 3단계: `public_quick.json` 버튼 구성 확정 (참고: 「전학」은 편람에 민원이 없고 업무안내에만 있음)
3. 끝: `npm run dev` 휴대폰 화면 확인 → 승인 후 푸시
