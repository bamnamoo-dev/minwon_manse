"""재검수표 결과 반영 — 검수결과.json 에서 담당자가 '맞음'으로 고른 민원만 검수 완료로 바꾼다.

  py scripts/apply_review.py 검수결과.json           # 바꿀 내용만 보여 줌(파일 안 고침)
  py scripts/apply_review.py 검수결과.json --write   # 실제로 반영

'맞음'  → "reviewed": true, "_todo" 삭제, updatedAt = 오늘 (다른 칸은 손대지 않음)
'고칠 곳 있음' → 고치지 않고 메모만 출력 (담당자 확인 후 따로 수정)
"""
import argparse
import datetime
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("result", help="검수표에서 저장한 검수결과.json")
    ap.add_argument("--write", action="store_true", help="실제로 파일을 고친다")
    args = ap.parse_args()

    res = json.loads(Path(args.result).read_text(encoding="utf-8"))
    today = datetime.date.today().isoformat()
    ok, fix = [], []
    for mid, r in sorted(res.items()):
        f = ROOT / "data/minwon" / f"{mid}.json"
        if not f.exists():
            print(f"! {mid}: 파일 없음 — 건너뜀")
            continue
        if r.get("result") == "ok":
            text = f.read_text(encoding="utf-8")
            m = json.loads(text)
            if m.get("reviewed"):
                print(f"- {mid}: 이미 검수 완료 — 건너뜀")
                continue
            ok.append(mid)
            if args.write:
                m["reviewed"] = True
                m.pop("_todo", None)
                m["updatedAt"] = today
                f.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
            if r.get("memo"):
                print(f"  {mid} 메모: {r['memo']}")
        elif r.get("result") == "fix" or r.get("memo"):
            fix.append((mid, r.get("memo", "")))

    print(f"\n검수 완료로 {'바꿈' if args.write else '바꿀 것'}: {len(ok)}건 {' '.join(ok)}")
    if fix:
        print(f"고칠 곳 있음(손대지 않음): {len(fix)}건")
        for mid, memo in fix:
            print(f"  {mid}: {memo or '(메모 없음)'}")
    if not args.write and ok:
        print("\n실제로 반영하려면 --write 를 붙여 다시 실행하세요. 반영 후 npm run validate")


if __name__ == "__main__":
    main()
