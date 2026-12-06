"""시연 영상 합치기: 모션그래픽(out/mg_*.mp4) + Playground 녹화(rec/case*) + 내레이션(audio/*.mp3) + 자막 → out/민원만세_시연.mp4
사용: py compose.py
- 녹화는 실제 화면 그대로. 타이핑은 2배, 답을 기다리는 구간은 2초로 줄이고 그동안 「빨리 감기」 표시를 띄운다.
"""
import json, subprocess, re, os, sys
from pathlib import Path

H = Path(__file__).resolve().parent
os.chdir(H)
OUT = H / "out"
FPS = 30
FONT = "C\\:/Windows/Fonts/malgunbd.ttf"


def run(args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def dur(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).decode())


def rec_clip(case, min_len):
    """녹화 프레임 → 시간 조정한 영상. (영상 경로, 길이, 빨리 감기 표시 구간) 반환"""
    d = H / "rec" / case
    frames = json.loads((d / "frames.json").read_text(encoding="utf-8"))
    m = json.loads((d / "marks.json").read_text(encoding="utf-8"))
    w0, w1 = m["send"] + 0.6, m["answerDone"]
    wait = max(w1 - w0, 0.01)
    real_wait = m["answerDone"] - m["send"]

    def M(t):  # 실제 시각 → 영상 시각
        o = 0.0
        a, b = m["typeStart"], m["send"]
        o += min(t, a) - frames[0]["t"]
        if t > a: o += (min(t, b) - a) / 2
        if t > b: o += min(t, w0) - b
        if t > w0: o += (min(t, w1) - w0) * (2.0 / wait)
        if t > w1: o += t - w1
        return o

    lines = []
    for i, f in enumerate(frames):
        nxt = M(frames[i + 1]["t"]) if i + 1 < len(frames) else M(m["end"])
        lines.append(f"file '{(d / f['f']).as_posix()}'\nduration {max(nxt - M(f['t']), 1 / FPS):.4f}")
    total = M(m["end"])
    hold = max(0.0, min_len - total)
    lines[-1] = lines[-1].rsplit("duration", 1)[0] + f"duration {max(M(m['end']) - M(frames[-1]['t']), 1 / FPS) + hold:.4f}"
    lines.append(f"file '{(d / frames[-1]['f']).as_posix()}'")
    lst = OUT / f"{case}.txt"
    lst.write_text("\n".join(lines), encoding="utf-8")
    badge = (M(w0), M(w1))
    out = OUT / f"rec_{case}.mp4"
    vf = (f"scale=1920:1080:flags=lanczos,fps={FPS},"
          f"drawbox=x=1180:y=92:w=700:h=60:color=0x142049@0.92:t=fill:enable='between(t,{badge[0]:.2f},{badge[1]:.2f})',"
          f"drawtext=fontfile='{FONT}':text='▶▶ 답 기다리는 시간 빨리 감기 (실제 {real_wait:.0f}초)':fontsize=28:fontcolor=white:x=1202:y=106:"
          f"enable='between(t,{badge[0]:.2f},{badge[1]:.2f})'")
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-r", str(FPS), str(out)])
    return out, dur(out)


def srt_items(p):
    txt = p.read_text(encoding="utf-8").strip()
    items = []
    for blk in re.split(r"\n\s*\n", txt):
        ln = blk.splitlines()
        a, b = [x.strip() for x in ln[1].split("-->")]
        ts = lambda s: (lambda h, mi, se: int(h) * 3600 + int(mi) * 60 + float(se.replace(",", ".")))(*s.split(":"))
        items.append((ts(a), ts(b), " ".join(ln[2:])))
    return items


def fmt(t):
    h, r = divmod(t, 3600); mi, s = divmod(r, 60)
    return f"{int(h):02d}:{int(mi):02d}:{s:06.3f}".replace(".", ",")


# (영상, 내레이션, 내레이션 시작 초)
plan = [("mg_s1", "s1", 2.0), ("mg_s2", "s2", 0.5),
        ("mg_c3", None, 0), ("case1", "s3", 1.0),
        ("mg_c4", None, 0), ("case2", "s4", 1.0),
        ("mg_c5", None, 0), ("case3", "s5", 1.0),
        ("mg_c6", None, 0), ("case4", "s6", 1.0),
        ("mg_s7", "s7", 0.5), ("mg_s8", "s8", 0.5), ("mg_s9", "s9", 0.5)]

if sys.argv[1:] == ["rec"]:  # 녹화 영상만 시험
    for c, n in [("case1", "s3"), ("case2", "s4"), ("case3", "s5"), ("case4", "s6")]:
        print(c, rec_clip(c, 1.0 + dur(H / "audio" / f"{n}.mp3") + 0.8))
    sys.exit()

clips, t, audio, subs = [], 0.0, [], []
for name, nar, off in plan:
    nd = dur(H / "audio" / f"{nar}.mp3") if nar else 0
    if name.startswith("case"):
        p, d = rec_clip(name, off + nd + 0.8)
    else:
        p = OUT / f"{name}.mp4"; d = dur(p)
    if nar:
        audio.append((H / "audio" / f"{nar}.mp3", t + off))
        subs += [(t + off + a, t + off + b, s) for a, b, s in srt_items(H / "audio" / f"{nar}.srt")]
    clips.append(p)
    print(f"{name:7s} {t:6.1f}s ~ {t + d:6.1f}s  (내레이션 {nd:4.1f}s)")
    t += d

(OUT / "all.txt").write_text("\n".join(f"file '{c.as_posix()}'" for c in clips), encoding="utf-8")
run(["-f", "concat", "-safe", "0", "-i", str(OUT / "all.txt"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-r", str(FPS), str(OUT / "video_only.mp4")])

(OUT / "subs.srt").write_text("\n\n".join(f"{i + 1}\n{fmt(a)} --> {fmt(b)}\n{s}" for i, (a, b, s) in enumerate(subs)), encoding="utf-8")

args = ["-i", str(OUT / "video_only.mp4")]
for p, _ in audio: args += ["-i", str(p)]
mix = "".join(f"[{i + 1}:a]adelay={int(st * 1000)}|{int(st * 1000)}[a{i}];" for i, (_, st) in enumerate(audio))
mix += "".join(f"[a{i}]" for i in range(len(audio))) + f"amix=inputs={len(audio)}:normalize=0[aout]"
style = "FontName=Malgun Gothic,Bold=1,FontSize=17,PrimaryColour=&H00FFFFFF,OutlineColour=&H30492014,BorderStyle=3,Outline=6,Shadow=0,MarginV=28"
vf = f"subtitles=out/subs.srt:force_style='{style}'"
run(args + ["-filter_complex", mix + f";[0:v]{vf}[vout]", "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19",
            "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(OUT / "민원만세_시연.mp4")])
print(f"완성: out/민원만세_시연.mp4  {dur(OUT / '민원만세_시연.mp4'):.1f}초")
