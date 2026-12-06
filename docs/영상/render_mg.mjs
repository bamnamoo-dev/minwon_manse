// 모션그래픽 장면 → mp4. 사용: node render_mg.mjs s1 [s2 ...]  (프레임마다 render(t) 후 캡처, 30fps)
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch, connectPage, sleep } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const FPS = Number(process.env.FPS || 30);
const scenes = process.argv.slice(2);
const port = Number(process.env.PORT || 9341);
const proc = await launch({ port, profile: resolve(here, `frames/_edge_profile_${port}`), headless: true });
const page = await connectPage(port);
await page.send("Page.enable");
await page.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
mkdirSync(resolve(here, "out"), { recursive: true });

for (const sc of scenes) {
  const url = pathToFileURL(resolve(here, "mg.html")).href + "?scene=" + sc;
  await page.send("Page.navigate", { url });
  await sleep(800);
  for (let k = 0; k < 100 && !(await page.eval(`location.search.includes("scene=${sc}") && !!window.ready`)); k++) await sleep(200);
  await page.eval("window.ready.then(() => true)");
  const dur = await page.eval("window.DURATION");
  if (process.env.STILLS) { // 확인용 정지 화면: STILLS="1,5,9"
    const { writeFileSync } = await import("node:fs");
    for (const ts of process.env.STILLS.split(",")) {
      await page.eval(`window.render(${ts}); 0`);
      const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
      writeFileSync(resolve(here, `out/still_${sc}_${ts}.jpg`), Buffer.from(data, "base64"));
    }
    continue;
  }
  const n = Math.round(dur * FPS);
  const out = resolve(here, `out/mg_${sc}.mp4`);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-threads", "4", "-preset", "fast", "-pix_fmt", "yuv420p", "-crf", "18", "-r", String(FPS), out], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < n; i++) {
    await page.eval(`window.render(${(i / FPS).toFixed(4)}); 0`);
    const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
    if (!ff.stdin.write(Buffer.from(data, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  console.log(`${sc}: ${n} frames → ${out}`);
}
page.close();
proc.kill();
