"""재검수 대조표 만들기 — 검수 전(reviewed=false) 민원을 한 화면에 모은 HTML.

민원마다: 바뀐 칸의 2025판 검수값 → 지금 값(달라진 글자 표시) + 그 민원의 편람 원문 쪽 이미지.
화면에서 '맞음 / 고칠 곳 있음'과 메모를 고른 뒤 「결과 저장」 → 검수결과.json
→ py scripts/apply_review.py 검수결과.json 으로 '맞음'만 reviewed=true 반영.

  py scripts/review_sheet.py            # → review/검수표.html (git 제외)
  py scripts/review_sheet.py --old-rev <커밋>   # 옛 판 검수값을 가져올 커밋(기본: 2026판 이관 직전)

데이터는 읽기만 한다(아무것도 고치지 않음).
"""
import argparse
import difflib
import html
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "review" / "검수표.html"

# 2026판 이관 커밋(a85303b)의 바로 앞 = 2025판 검수값이 들어 있는 마지막 상태
DEFAULT_OLD_REV = "a85303b^"

FIELDS = [
    ("title", "민원명"), ("summary", "개요"), ("receivers", "접수처"), ("fee", "수수료"),
    ("methods", "신청 방법"), ("documents", "구비서류"), ("officerChecks", "담당공무원 확인사항"),
    ("dept", "처리과"), ("ledger", "공부대조"), ("approval", "최종결재"), ("period", "처리기간"),
    ("laws", "관련근거"), ("process", "처리 절차"), ("notes", "참고사항"),
]
LABEL = dict(FIELDS)


def lines(v):
    """칸 값 → 비교용 줄 목록"""
    if v is None or v == "" or v == []:
        return []
    if isinstance(v, str):
        return [v]
    out = []
    for x in v:
        if isinstance(x, dict) and "steps" in x:  # process
            head = f"[{x['channel']}] " if x.get("channel") else ""
            out.append(head + " → ".join(x["steps"]))
        else:
            out.append(str(x))
    return out


def esc(s):
    return html.escape(s, quote=False)


def char_diff(a, b):
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    out = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            out.append(esc(a[i1:i2]))
        if op in ("delete", "replace"):
            out.append(f"<del>{esc(a[i1:i2])}</del>")
        if op in ("insert", "replace"):
            out.append(f"<ins>{esc(b[j1:j2])}</ins>")
    return "".join(out)


def diff_html(old, new):
    """옛 줄 목록 → 새 줄 목록. 같은 줄은 그대로, 바뀐 줄은 글자 단위 표시"""
    sm = difflib.SequenceMatcher(None, old, new, autojunk=False)
    rows = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            rows += [f"<li>{esc(x)}</li>" for x in new[j1:j2]]
        elif op == "replace":
            a, b = old[i1:i2], new[j1:j2]
            for k in range(max(len(a), len(b))):
                if k < len(a) and k < len(b):
                    rows.append(f"<li class=chg>{char_diff(a[k], b[k])}</li>")
                elif k < len(a):
                    rows.append(f"<li class=gone><del>{esc(a[k])}</del></li>")
                else:
                    rows.append(f"<li class=chg><ins>{esc(b[k])}</ins></li>")
        elif op == "delete":
            rows += [f"<li class=gone><del>{esc(x)}</del></li>" for x in old[i1:i2]]
        elif op == "insert":
            rows += [f"<li class=chg><ins>{esc(x)}</ins></li>" for x in new[j1:j2]]
    return "<ul>" + "".join(rows) + "</ul>" if rows else "<p class=empty>(비어 있음)</p>"


def plain_html(v):
    ls = lines(v)
    return "<ul>" + "".join(f"<li>{esc(x)}</li>" for x in ls) + "</ul>" if ls else "<p class=empty>(비어 있음)</p>"


def git_old(rev, old_id):
    try:
        r = subprocess.run(["git", "show", f"{rev}:data/minwon/{old_id}.json"], cwd=ROOT,
                           capture_output=True, check=True)
        return json.loads(r.stdout.decode("utf-8"))
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return None


def parse_todo(todo):
    def grab(pat):
        m = re.search(pat, todo)
        return [x.strip() for x in m.group(1).split(",")] if m else []
    changed = grab(r"새 판 값으로 바뀐 칸: ([a-zA-Z, ]+)")
    strict = grab(r"\(특히 확인\): ([a-zA-Z, ]+)")
    extra = [s.strip() for s in todo.split("·") if "편람에" in s or "실무" in s]
    return changed, strict, extra


def main():
    sys.stdout.reconfigure(encoding="utf-8")  # Windows 콘솔(cp949)에서 '—' 출력 오류 방지
    ap = argparse.ArgumentParser()
    ap.add_argument("--old-rev", default=DEFAULT_OLD_REV)
    args = ap.parse_args()

    edition = json.loads((ROOT / "data/edition.json").read_text(encoding="utf-8"))
    emap = json.loads((ROOT / "data/edition_map.json").read_text(encoding="utf-8"))["minwon"]
    new_to_old = {n: o for o, n in emap.items() if n}

    cards = []
    for f in sorted((ROOT / "data/minwon").glob("M*.json")):
        m = json.loads(f.read_text(encoding="utf-8"))
        if m.get("reviewed"):
            continue
        todo = m.get("_todo", "")
        changed, strict, extra = parse_todo(todo)
        is_new = "새로 생긴" in todo
        old_id = new_to_old.get(m["id"])
        old = git_old(args.old_rev, old_id) if old_id and not is_new else None

        if is_new or not changed:
            show = [k for k, _ in FIELDS if lines(m.get(k))]
        else:
            show = [k for k, _ in FIELDS if k in changed or k in strict]
        if any("구비서류" in e for e in extra) and "documents" not in show:
            show.append("documents")

        blocks = []
        for k in show:
            tag = "<span class=strict>꼭 대조</span>" if k in strict else ""
            if old is not None and (k in changed or k in strict):
                body = diff_html(lines(old.get(k)), lines(m.get(k)))
            else:
                body = plain_html(m.get(k))
            blocks.append(f"<section class=field><h3>{LABEL[k]} {tag}</h3>{body}</section>")

        pages = m["sourcePages"]
        imgs = "".join(
            f'<a href="../public/pages/p{p}.webp" target="_blank"><img loading="lazy" src="../public/pages/p{p}.webp" alt="PDF {p}쪽"></a>'
            f'<p class=cap>PDF {p}쪽 · 인쇄 {p - edition["printedPageOffset"]}쪽</p>'
            for p in pages)
        badges = []
        if is_new:
            badges.append("<span class=b-new>새로 생긴 민원</span>")
        if strict:
            badges.append("<span class=b-strict>꼭 대조</span>")
        oldnote = f" · 2025판 {old_id}" if old_id and old_id != m["id"] else ""
        extra_html = "".join(f"<p class=extra>※ {esc(e)}</p>" for e in extra)
        legend = "" if old is None else "<p class=legend><ins>새로 들어온 글자</ins> <del>빠진 글자</del> — 2025판 검수값과 비교</p>"
        cards.append(f"""
<article class=card id="{m['id']}" data-id="{m['id']}">
  <header><h2>{m['id']} {esc(m['title'])}</h2><p class=meta>PDF {pages[0]}~{pages[-1]}쪽{oldnote} {''.join(badges)}</p>{extra_html}</header>
  <div class=cols>
    <div class=data>{legend}{''.join(blocks)}</div>
    <div class=pages>{imgs}</div>
  </div>
  <footer>
    <label><input type=radio name="r-{m['id']}" value=ok> 맞음 (검수 완료)</label>
    <label><input type=radio name="r-{m['id']}" value=fix> 고칠 곳 있음</label>
    <textarea placeholder="고칠 곳이나 메모 (예: 구비서류 3번째 줄 '사본' 빠짐)"></textarea>
  </footer>
</article>""")

    nav = "".join(f'<a href="#{c_id}" data-nav="{c_id}">{c_id}</a>'
                  for c_id in re.findall(r'data-id="(M\d+)"', "".join(cards)))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(TEMPLATE.replace("{{EDITION}}", esc(edition["label"]))
                   .replace("{{COUNT}}", str(len(cards)))
                   .replace("{{NAV}}", nav)
                   .replace("{{CARDS}}", "".join(cards)), encoding="utf-8")
    print(f"검수표: {OUT.relative_to(ROOT)} ({len(cards)}건) — 브라우저로 열어 주세요")


TEMPLATE = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>민원 재검수표</title>
<style>
:root{--paper:#f4f6fa;--surface:#fff;--ink:#1b2333;--ink2:#465065;--muted:#7a8396;--line:#dde2ea;--navy:#1f2f57;--accent:#2f5bd3;--accent-soft:#e8eefc;--ins:#fff1a8;--del:#9aa3b2}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.6 "Pretendard","Malgun Gothic",sans-serif}
.top{position:sticky;top:0;z-index:5;background:var(--navy);color:#fff;padding:12px 20px;display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center}
.top h1{font-size:17px;margin:0}.top .prog{font-size:14px;opacity:.9}.top .bar{flex:1;min-width:120px;height:6px;background:#ffffff33;border-radius:3px;overflow:hidden}.top .bar i{display:block;height:100%;background:#8fb0ff;width:0}
.top button{background:#fff;color:var(--navy);border:0;border-radius:6px;padding:7px 14px;font-weight:600;cursor:pointer}
.top label{font-size:14px}
nav{background:var(--surface);border-bottom:1px solid var(--line);padding:8px 20px;display:flex;flex-wrap:wrap;gap:6px}
nav a{font-size:13px;padding:2px 8px;border-radius:4px;border:1px solid var(--line);color:var(--ink2);text-decoration:none}
nav a.ok{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}nav a.fix{background:#fde8e8;border-color:#d66;color:#b33}
main{max-width:1500px;margin:0 auto;padding:16px}
.help{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:12px 16px;color:var(--ink2);font-size:14px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;margin:18px 0;overflow:hidden;scroll-margin-top:70px}
.card.done-ok{border-color:var(--accent)}.card.done-fix{border-color:#d66}
.card header{padding:14px 18px;border-bottom:1px solid var(--line)}.card h2{margin:0;font-size:18px}
.meta{margin:2px 0 0;color:var(--muted);font-size:13px}
.b-new,.b-strict,.strict{display:inline-block;font-size:12px;font-weight:600;padding:0 7px;border-radius:4px;margin-left:6px}
.b-new{background:var(--accent-soft);color:var(--accent)}.b-strict,.strict{background:#fde8e8;color:#b33}
.extra{margin:6px 0 0;color:#b33;font-size:14px}
.cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
@media(max-width:900px){.cols{grid-template-columns:1fr}}
.data{padding:12px 18px;border-right:1px solid var(--line)}
.pages{padding:12px;background:var(--paper);max-height:90vh;overflow:auto}
.pages img{width:100%;display:block;border:1px solid var(--line);background:#fff}.cap{margin:2px 0 12px;font-size:12px;color:var(--muted);text-align:center}
.field h3{font-size:14px;margin:12px 0 4px;color:var(--navy)}
.field ul{margin:0;padding-left:20px}.field li{margin:2px 0}
li.chg{background:#fffbe6}li.gone{opacity:.7}
ins{background:var(--ins);text-decoration:none;border-radius:2px}del{color:var(--del);text-decoration:line-through}
.legend{font-size:12px;color:var(--muted);margin:0 0 4px}.empty{color:var(--muted);margin:0}
footer{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;padding:12px 18px;border-top:1px solid var(--line);background:#fafbfd}
footer textarea{flex:1 1 100%;min-height:44px;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:6px}
</style></head><body>
<div class=top>
  <h1>민원 재검수표 · {{EDITION}}</h1>
  <span class=prog id=prog>0 / {{COUNT}}</span><span class=bar><i id=bar></i></span>
  <label><input type=checkbox id=hide> 끝난 것 숨기기</label>
  <button id=save>결과 저장</button>
</div>
<nav>{{NAV}}</nav>
<main>
<p class=help>왼쪽 데이터와 오른쪽 편람 원문(PDF 쪽 이미지, 누르면 크게)을 대조해 주세요.
<ins>노란 글자</ins>는 2025판 검수 뒤 새로 들어온 글자, <del>회색 줄 글자</del>는 빠진 글자입니다.
다 보면 「결과 저장」 → 받은 <b>검수결과.json</b>을 알려 주시면 '맞음'만 검수 완료로 반영합니다.
고른 내용은 이 브라우저에만 임시 저장됩니다.</p>
{{CARDS}}
</main>
<script>
const KEY="minwon_manse.review";
let st={};try{st=JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){}
const cards=[...document.querySelectorAll(".card")];
function keep(){try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}}
function paint(){
  let n=0;
  for(const c of cards){const id=c.dataset.id,s=st[id]||{};const r=s.result;
    c.classList.toggle("done-ok",r==="ok");c.classList.toggle("done-fix",r==="fix");
    const a=document.querySelector(`[data-nav="${id}"]`);a.className=r||"";
    c.style.display=document.getElementById("hide").checked&&r?"none":"";
    if(r)n++;}
  document.getElementById("prog").textContent=`${n} / ${cards.length}`;
  document.getElementById("bar").style.width=`${n/cards.length*100}%`;
}
for(const c of cards){const id=c.dataset.id,s=st[id]||{};
  for(const r of c.querySelectorAll("input[type=radio]")){r.checked=s.result===r.value;
    r.onchange=()=>{st[id]={...st[id],result:r.value};keep();paint()}}
  const t=c.querySelector("textarea");t.value=s.memo||"";t.oninput=()=>{st[id]={...st[id],memo:t.value};keep()};
}
document.getElementById("hide").onchange=paint;
document.getElementById("save").onclick=()=>{
  const out={};for(const c of cards){const s=st[c.dataset.id];if(s&&(s.result||s.memo))out[c.dataset.id]={result:s.result||"",memo:s.memo||""}}
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:"application/json"}));
  a.download="검수결과.json";a.click();
};
paint();
</script>
</body></html>
"""

if __name__ == "__main__":
    main()
