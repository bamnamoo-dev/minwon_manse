"""
source/민원서식.hwpx + source/민원편람(2026).pdf → public/forms/민원/*.hwpx + *.pdf
2026 개정판 민원편람 Ⅴ장 통파일에서 아직 연결되지 않은 67건의 민원 서식을
61개 고유 서식 파일(공통 법정서식은 공유)로 분리·추출하고,
data/forms_files.json 및 public/forms/forms_catalog.json 에 연결한다.

※ source/ 원본은 읽기만 하며 절대 수정하지 않는다.
※ 기존 public/forms/민원/ 파일은 건드리지 않는다.
"""
import copy
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
import fitz

ROOT = Path(__file__).resolve().parent.parent
HWPX_SRC = ROOT / "source" / "민원서식.hwpx"
PDF_SRC = ROOT / "source" / "민원편람(2026).pdf"
FORMS_DIR = ROOT / "public" / "forms" / "민원"
FORMS_FILES_JSON = ROOT / "data" / "forms_files.json"
CATALOG_JSON = ROOT / "public" / "forms" / "forms_catalog.json"

# (파일 stem, 시작 block, 끝 block(포함), PDF 쪽 목록, 서식함 category_id, [(민원ID, 편람 forms[].name), ...])
# block 인덱스는 section0.xml 최상위 <hp:p> 를 다중 직계 <hp:tbl> 기준으로 펼친 원자 블록 인덱스
SPECS = [
    ("정원외관리증명서", 14, 14, [148], "student", [("M05", "정원외관리증명서 서식")]),
    ("학교생활기록부 기재사항 정정신청서", 43, 44, [155], "student", [("M09", "학교생활기록부 기재사항 정정신청서 서식")]),
    ("폐쇄학교 제적증명서(국문)", 50, 50, [161], "closed_school", [("M12", "제적증명서 서식")]),
    ("폐쇄학교 성적증명서(국문)", 52, 52, [163], "closed_school", [("M13", "성적증명서 서식")]),
    ("교육급여수급자 신청서", 55, 56, [166, 167], "student", [("M14", "교육급여수급자 신청서 서식")]),
    ("연수이수확인원", 143, 143, [179], "teacher_civil", [("M19", "연수이수확인원 서식")]),
    ("수상확인원", 145, 145, [181], "teacher_civil", [("M20", "수상확인원 서식")]),
    ("교원(원장)자격인정검정원서", 148, 150, [184, 185, 186], "teacher_civil", [("M21", "관련 서식"), ("M22", "관련 서식")]),
    ("교원자격무시험검정원서", 164, 164, [200], "teacher_civil", [("M23", "관련 서식"), ("M24", "관련 서식")]),
    ("임용서류 확인원(기간제교원)", 168, 168, [204], "teacher_civil", [("M26", "(기간제교원) 임용서류 확인원 서식")]),
    ("검정고시 합격증서 기재사항 변경 신청서", 221, 221, [235], "ged", [("M39", "검정고시 합격증서 기재사항 변경 신청 서식")]),
    ("검정고시용 졸업(제적·정원외관리·면제)증명서", 223, 223, [237], "ged", [("M40", "검정고시용 졸업(졸업예정, 제적, 정원외관리, 면제)증명서 서식")]),
    ("유치원 학교설립계획서", 227, 228, [241, 242], "kindergarten", [("M41", "유치원 설립계획 승인신청서 서식"), ("M43", "유치원 위치변경계획 승인신청 공문 서식")]),
    ("유치원 설립인가 신청서", 231, 232, [245, 246], "kindergarten", [("M42", "관련 서식")]),
    ("유치원 변경인가 신청서", 237, 238, [251, 252], "kindergarten", [
        ("M44", "유치원 위치변경 인가신청 공문 서식"),
        ("M45", "유치원 규칙변경 인가신청 공문 서식"),
        ("M46", "유치원 설립자 변경인가 신청 공문 서식"),
    ]),
    ("유치원 폐쇄인가 신청서", 246, 247, [260, 261], "kindergarten", [("M47", "유치원 폐쇄인가 신청 공문 서식")]),
    ("법인 설립허가 신청서", 252, 252, [266], "corporation", [("M48", "관련 서식"), ("M49", "관련 서식")]),
    ("학교법인 설립허가 신청서", 258, 258, [273], "corporation", [("M50", "관련 서식")]),
    ("학교법인 합병인가 신청 공문", 260, 284, [275], "corporation", [("M51", "학교법인 합병인가 신청 공문 서식")]),
    ("학교법인 해산인가 신청서", 286, 286, [277], "corporation", [("M52", "학교법인 해산인가 신청서 서식")]),
    ("학교법인 정관변경 보고 공문", 288, 312, [279], "corporation", [("M53", "학교법인 정관변경 보고 공문 서식")]),
    ("학교법인 임원취임 승인 신청서", 315, 318, [282, 283], "corporation", [("M54", "관련 서식")]),
    ("학교법인 기본재산 처분허가 신청 공문", 320, 342, [285], "corporation", [("M55", "학교법인 기본재산 처분허가 신청 공문서식")]),
    ("학교법인 기본재산 용도변경 허가신청 공문", 344, 369, [287], "corporation", [("M56", "학교법인 기본재산 용도변경 허가신청 공문서식")]),
    ("학교법인 기본재산 담보·차입허가 신청 공문", 371, 391, [289], "corporation", [("M57", "학교법인 기본재산 용도변경 허가신청 공문서식")]),
    ("학원 설립·운영 등록신청서", 396, 397, [294, 295], "academy", [("M58", "학원 설립·운영 등록신청서 서식")]),
    ("학원 설립·운영자 변경 등록신청서", 399, 400, [297, 298], "academy", [("M59", "학원 설립 운영자 변경 등록 신청서 서식")]),
    ("학원 변경등록 신청서", 402, 402, [300], "academy", [("M60", "학원 변경 등록 신청서 서식")]),
    ("학원 휴원(폐원) 신고서", 404, 404, [302], "academy", [("M61", "학원 휴(폐)원 신고서 서식")]),
    ("학원 설립·운영 조건부 등록신청서", 406, 407, [304, 305], "academy", [("M62", "학원 설립·운영 조건부 등록신청서 서식")]),
    ("학원 시설·설비 완성보고서", 409, 409, [307], "academy", [("M63", "학원시설·설비 완성 보고서 서식")]),
    ("학원운영 사실확인원", 411, 411, [309], "academy", [("M64", "학원운영 사실 확인원 서식")]),
    ("학원운영 휴원 사실확인원", 413, 413, [311], "academy", [("M65", "학원운영 휴원 사실 확인원 서식")]),
    ("학원운영 폐원 사실확인원", 415, 415, [313], "academy", [("M66", "학원운영 폐원 사실 확인원 서식")]),
    ("학원운영자 사실확인서", 417, 417, [315], "academy", [("M67", "학원운영자 사실 확인서 서식")]),
    ("학원 설립자 변경 사실확인원", 419, 419, [317], "academy", [("M68", "학원 설립자 변경 사실 확인원 서식")]),
    ("학원강사 사실확인서", 421, 421, [319], "academy", [("M69", "학원강사 사실확인서 신청 서식")]),
    ("교습소 설립·운영 신고서", 427, 427, [324], "tutor", [("M70", "교습소 설립·운영 신고서 서식")]),
    ("교습소 변경신고서", 429, 429, [326], "tutor", [("M71", "교습소 변경 신고서 서식")]),
    ("교습소 휴소(폐소) 신고서", 431, 431, [328], "tutor", [("M72", "교습소 휴소(폐소) 신고서 서식")]),
    ("교습소 운영자 사실확인서", 433, 433, [330], "tutor", [("M73", "교습소 운영자 사실 확인서 서식")]),
    ("개인과외교습자 신고서", 435, 436, [332, 333], "tutor", [("M74", "개인과외교습자 신고서 서식")]),
    ("개인과외교습자 변경신고서", 438, 438, [335], "tutor", [("M75", "개인과외교습자 변경신고서 서식")]),
    ("개인과외교습자 신고증명서 재발급 신청서", 440, 440, [337], "tutor", [("M76", "개인과외교습자 신고증명서 재발급 신청서 서식")]),
    ("개인과외교습자 사실확인서", 442, 442, [339], "tutor", [("M77", "개인과외교습자 사실확인서 서식")]),
    ("학교형태의 평생교육시설 등록신청서", 448, 448, [344], "lifelong", [("M78", "학교 형태의 평생교육시설 등록신청서 서식")]),
    ("평생교육시설 설치신고서", 450, 451, [346, 347], "lifelong", [("M79", "관련 서식")]),
    ("평생교육시설 설치자 지위승계 신고서", 453, 454, [349, 350], "lifelong", [("M80", "평생교육시설 설치자 지위승계 신고서 서식")]),
    ("학력인정시설 지정신청서", 456, 457, [352, 353], "lifelong", [("M81", "학력인정 시설 지정 신청서 서식")]),
    ("장애인평생교육시설 등록신청서", 459, 459, [355], "lifelong", [("M82", "장애인 평생교육시설 등록신청서 서식")]),
    ("대안교육기관 등록 서류", 463, 597, [359, 360, 361, 362, 363, 364, 365, 366, 367, 368], "alternative", [("M83", "대안교육기관등록을 위한 서류")]),
    ("대안교육기관 변경등록 신청서", 599, 599, [370], "alternative", [("M84", "대안교육기관변경등록을 위한 서류")]),
    ("대안교육기관 폐쇄 신고서", 601, 601, [372], "alternative", [("M85", "대안교육기관 폐쇄 신고를 위한 서류")]),
    ("진정·질의·건의서", 612, 612, [375], "contract_other", [("M86", "(진정, 질의, 건의)서 서식")]),
    ("학교시설 일시사용(변경) 허가 신청서", 616, 616, [379], "contract_other", [("M88", "학교 시설 일시사용(변경) 허가 신청서 서식")]),
    ("학교시설사업 시행계획 승인신청 공문", 619, 643, [382], "contract_other", [("M89", "관련 서식")]),
    ("학교시설 건축·축조승인 신청 공문", 645, 669, [384], "contract_other", [("M90", "학교시설 건축·축조승인 신청 공문 서식")]),
    ("폐쇄학교 졸업증명서(영문)", 724, 743, [391], "english_curriculum", [("M91", "(3) 폐쇄학교 졸업증명서")]),
    ("폐쇄학교 제적증명서(영문)", 785, 805, [394], "english_curriculum", [("M91", "(6) 폐교학교 제적증명서")]),
    ("퇴직예정증명서(영문)", 837, 837, [411], "english_curriculum", [("M91", "(18) 퇴직예정증명서")]),
    ("영어 민원신청서", 860, 865, [413, 414], "english_curriculum", [("M91", "(20) 영어 민원신청서")]),
]

NEW_CATEGORIES = [
    {"id": "kindergarten", "name": "🏫 유치원", "badge": ""},
    {"id": "corporation", "name": "🏢 법인", "badge": ""},
    {"id": "academy", "name": "📚 학원", "badge": ""},
    {"id": "tutor", "name": "✏️ 교습소·교습자", "badge": ""},
    {"id": "lifelong", "name": "📖 평생교육", "badge": ""},
    {"id": "alternative", "name": "🌱 대안교육기관", "badge": ""},
]


def strip_page_ctrls(p_el: ET.Element) -> None:
    for run in list(p_el):
        if not run.tag.endswith("}run"):
            continue
        for sub in list(run):
            if sub.tag.endswith("}ctrl"):
                if any(c.tag.split("}")[-1] in ("header", "footer", "pageNum", "pageHiding", "autoNum") for c in sub):
                    run.remove(sub)


def clone_block(children: list[ET.Element], p_idx: int, tbl_idx: int | None) -> ET.Element:
    p = copy.deepcopy(children[p_idx])
    strip_page_ctrls(p)
    if tbl_idx is not None:
        ti = 0
        for run in list(p):
            if not run.tag.endswith("}run"):
                continue
            for sub in list(run):
                if sub.tag.endswith("}tbl"):
                    if ti != tbl_idx:
                        run.remove(sub)
                    ti += 1
            if len(run) == 0 and not (run.text and run.text.strip()):
                p.remove(run)
    return p


def main() -> None:
    with zipfile.ZipFile(HWPX_SRC) as z:
        sec_bytes = z.read("Contents/section0.xml")
        hpf_bytes = z.read("Contents/content.hpf")

    ns_sec: dict[str, str] = {}
    for _, elem in ET.iterparse(zipfile.ZipFile(HWPX_SRC).open("Contents/section0.xml"), events=["start-ns"]):
        ns_sec[elem[0]] = elem[1]
        ET.register_namespace(elem[0], elem[1])

    root = ET.fromstring(sec_bytes)
    children = list(root)
    sec_pr = next(copy.deepcopy(el) for el in children[0].iter() if el.tag.endswith("}secPr"))
    col_pr_ctrl = next(
        (copy.deepcopy(el) for el in children[0].iter() if el.tag.endswith("}ctrl") and any(c.tag.endswith("}colPr") for c in el)),
        None,
    )
    hpf_clean = re.sub(rb'<opf:item\s+id="image\d+"[^>]*/>', b"", hpf_bytes)

    # 원자 블록 테이블 구축
    blocks: list[tuple[int, int | None]] = []
    for i, ch in enumerate(children):
        runs = [r for r in ch if r.tag.endswith("}run")]
        dtbls = [x for r in runs for x in r if x.tag.endswith("}tbl")]
        if len(dtbls) > 1:
            for ti in range(len(dtbls)):
                blocks.append((i, ti))
        else:
            blocks.append((i, None))

    def write_hwpx(out_path: Path, start_b: int, end_b: int) -> int:
        p_list = [clone_block(children, *blocks[b]) for b in range(start_b, end_b + 1)]
        # 앞뒤 완전 빈 문단 정리(서식 내용만 남김)
        def has_content(p: ET.Element) -> bool:
            return any(el.tag.endswith("}tbl") for el in p.iter()) or any(
                (t.text or "").strip() for t in p.iter() if t.tag.endswith("}t")
            )

        while len(p_list) > 1 and not has_content(p_list[0]):
            p_list.pop(0)
        while len(p_list) > 1 and not has_content(p_list[-1]):
            p_list.pop()

        new_root = ET.Element(root.tag, root.attrib)
        first_p = copy.deepcopy(p_list[0])
        first_p.set("pageBreak", "0")
        first_run = next((ch for ch in first_p if ch.tag.endswith("}run")), None)
        if first_run is None:
            hp_ns = ns_sec.get("hp", "http://www.hancom.co.kr/hwpml/2011/paragraph")
            first_run = ET.Element(f"{{{hp_ns}}}run", {"charPrIDRef": "0"})
            first_p.insert(0, first_run)
        if col_pr_ctrl is not None:
            first_run.insert(0, copy.deepcopy(col_pr_ctrl))
        first_run.insert(0, copy.deepcopy(sec_pr))

        new_root.append(first_p)
        for p in p_list[1:]:
            new_root.append(p)

        refs = [el.attrib.get("binaryItemIDRef") for el in new_root.iter() if el.attrib.get("binaryItemIDRef")]
        assert not refs, f"{out_path.name}: unexpected BinData refs {refs}"

        sec_xml = ET.tostring(new_root, encoding="utf-8", xml_declaration=True)
        with zipfile.ZipFile(HWPX_SRC, "r") as zin, zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                fn = item.filename
                if fn.startswith("BinData/") or fn == "Preview/PrvImage.png":
                    continue
                if fn == "Contents/section0.xml":
                    zout.writestr(fn, sec_xml)
                elif fn == "Contents/content.hpf":
                    zout.writestr(fn, hpf_clean)
                elif fn == "Preview/PrvText.txt":
                    txt = "\n".join(
                        "".join(t.text for t in p.iter() if t.tag.endswith("}t") and t.text).strip()
                        for p in [first_p] + p_list[1:]
                    )
                    zout.writestr(fn, txt[:2000].encode("utf-8"))
                elif fn == "mimetype":
                    zout.writestr(fn, zin.read(fn), compress_type=zipfile.ZIP_STORED)
                else:
                    zout.writestr(fn, zin.read(fn))
        return out_path.stat().st_size

    pdf_doc = fitz.open(PDF_SRC)
    total_hwpx = 0
    total_pdf = 0

    for stem, sb, eb, pages, _cat, _links in SPECS:
        hwpx_path = FORMS_DIR / f"{stem}.hwpx"
        pdf_path = FORMS_DIR / f"{stem}.pdf"
        hs = write_hwpx(hwpx_path, sb, eb)
        new_pdf = fitz.open()
        for p in pages:
            new_pdf.insert_pdf(pdf_doc, from_page=p - 1, to_page=p - 1)
        new_pdf.save(pdf_path, garbage=4, deflate=True)
        new_pdf.close()
        ps = pdf_path.stat().st_size
        total_hwpx += hs
        total_pdf += ps
    pdf_doc.close()

    # data/forms_files.json 갱신
    ff = json.loads(FORMS_FILES_JSON.read_text(encoding="utf-8"))
    added_links = 0
    for stem, _sb, _eb, _pages, _cat, links in SPECS:
        rel = f"민원/{stem}"
        for mid, form_name in links:
            arr = ff["minwon"].setdefault(mid, [])
            if not any(x.get("form") == form_name for x in arr):
                arr.append({"form": form_name, "file": rel})
                added_links += 1
    # 민원 번호 순으로 정렬
    ff["minwon"] = dict(sorted(ff["minwon"].items(), key=lambda kv: int(kv[0][1:])))
    FORMS_FILES_JSON.write_text(json.dumps(ff, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # public/forms/forms_catalog.json 갱신
    cat_data = json.loads(CATALOG_JSON.read_text(encoding="utf-8"))
    existing_cat_ids = {c["id"] for c in cat_data["categories"]}
    # contract_other 앞에 새 분류 삽입
    insert_at = next((i for i, c in enumerate(cat_data["categories"]) if c["id"] == "contract_other"), len(cat_data["categories"]))
    for nc in NEW_CATEGORIES:
        if nc["id"] not in existing_cat_ids:
            cat_data["categories"].insert(insert_at, nc)
            insert_at += 1

    existing_hwp_files = {it["hwp_file"] for it in cat_data["items"]}
    next_num = len(cat_data["items"]) + 1
    added_catalog = 0
    for stem, _sb, _eb, pages, cat_id, _links in SPECS:
        hwp_fn = f"{stem}.hwpx"
        if hwp_fn in existing_hwp_files:
            continue
        cat_data["items"].append({
            "id": f"form_{next_num:03d}",
            "category_id": cat_id,
            "form_no": "",
            "title": stem,
            "page": len(pages),
            "pdf_file": f"{stem}.pdf",
            "hwp_file": hwp_fn,
            "category": "민원",
            "file_type": "hwpx",
            "tags": ["민원", stem],
        })
        next_num += 1
        added_catalog += 1

    cat_data["total_count"] = len(cat_data["items"])
    # 분류별 배지 건수 갱신
    counts: dict[str, int] = {}
    for it in cat_data["items"]:
        counts[it["category_id"]] = counts.get(it["category_id"], 0) + 1
    for c in cat_data["categories"]:
        c["badge"] = f"{cat_data['total_count']}종" if c["id"] == "all" else f"{counts.get(c['id'], 0)}종"

    CATALOG_JSON.write_text(json.dumps(cat_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"추출 완료: {len(SPECS)}종 (.hwpx {total_hwpx/1024/1024:.2f}MB + .pdf {total_pdf/1024/1024:.2f}MB = {(total_hwpx+total_pdf)/1024/1024:.2f}MB)")
    print(f"forms_files.json 추가 연결: {added_links}건 (민원 {len(ff['minwon'])}건)")
    print(f"forms_catalog.json 추가: {added_catalog}종 (전체 {cat_data['total_count']}종)")


if __name__ == "__main__":
    main()
