// 예시 프로젝트의 그림 · 영상을 다시 만든다. 평소에는 돌릴 일이 없다(만든 파일이 리포에 들어 있다).
//   node board/examples/make-media.ts
// drawings/ 의 SVG(손으로 그린 가상의 가게 화면. 실제 서비스의 화면이 아니다)를 Playwright 의 Chromium 으로 그려
// media/ 에 PNG 로 남기고, 「시간 고르기」 화면 여섯 장을 이어 붙여 12초짜리 영상(time.webm)을 만든다.
// 영상을 만들려면 컴퓨터에 ffmpeg 가 있어야 한다. 없으면 영상은 건너뛴다.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "motungi-order-app");
const drawings = resolve(here, "drawings");
const media = resolve(here, "media");

/** 「시간 고르기」 그림에서 고른 칸을 바꾼다. */
function timeFrame(svg: string, pick: string): string {
  const slot = /<rect ([^>]*?width="52" height="36"[^>]*?) fill="#[0-9a-f]+" \/><text ([^>]*?) fill="#[0-9a-f]+" ([^>]*?)>([0-9:]+)<\/text>/g;
  return svg
    .replace(slot, (_all, rect: string, t1: string, t2: string, label: string) =>
      label === pick
        ? `<rect ${rect} fill="#1d1d1f" /><text ${t1} fill="#fff" ${t2}>${label}</text>`
        : `<rect ${rect} fill="#e8e8ed" /><text ${t1} fill="#1d1d1f" ${t2}>${label}</text>`,
    )
    .replace(/오늘 오전 [0-9:]+에 받으러 갑니다/, `오늘 오전 ${pick}에 받으러 갑니다`);
}

const browser = await chromium.launch();
const context = await browser.newContext({ deviceScaleFactor: 2 });
const page = await context.newPage();

async function draw(svg: string, out: string) {
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!;
  await page.setViewportSize({ width: Number(w), height: Number(h) });
  await page.setContent(`<body style="margin:0;background:#fff">${svg}</body>`);
  await page.screenshot({ path: out });
}

for (const name of readdirSync(drawings).filter((n) => n.endsWith(".svg"))) {
  await draw(readFileSync(resolve(drawings, name), "utf8"), resolve(media, name.replace(/\.svg$/, ".png")));
}

// 영상: 고른 시간이 2초마다 바뀐다(6장 × 2초 = 12초).
const frames = mkdtempSync(resolve(tmpdir(), "board-clip-"));
const time = readFileSync(resolve(drawings, "time.svg"), "utf8");
const picks = ["8:00", "8:30", "9:00", "9:30", "10:00", "9:30"];
for (const [i, pick] of picks.entries()) await draw(timeFrame(time, pick), resolve(frames, `f${i}.png`));
await browser.close();

try {
  execFileSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-framerate", "1/2", "-i", resolve(frames, "f%d.png"), "-r", "10", "-c:v", "libvpx", "-b:v", "120k",
      "-pix_fmt", "yuv420p", "-an", "-map_metadata", "-1", "-fflags", "+bitexact", resolve(media, "time.webm")],
    { stdio: "inherit" },
  );
} catch {
  console.log("ffmpeg 가 없어 영상(time.webm)은 다시 만들지 않았습니다.");
}
rmSync(frames, { recursive: true, force: true });
console.log(`${media} 에 그림을 만들었습니다.`);
