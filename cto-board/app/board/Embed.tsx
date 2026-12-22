import { useEffect, useRef, useState } from "react";
import { More } from "../../../board/app/board/More.tsx";
import { fileUrl } from "../data.ts";

const FILE = /\.(png|jpe?g|webp|gif|mp4|webm)$/i;

/** 자료 HTML 에서 실행되는 것을 걷어내고, 스타일이 이 화면에 번지지 않게 그림자 뿌리(shadow root) 안에 그린다. */
async function draw(host: HTMLElement, path: string) {
  const got = await fileUrl(path);
  if (typeof got === "string") throw new Error(got);
  const res = await fetch(got.url, { cache: "no-cache" });
  if (!res.ok) throw new Error("failed");
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  doc.querySelectorAll("script,iframe,object,embed,link,meta,title,base,form").forEach((n) => n.remove());
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  doc.querySelectorAll("*").forEach((n) => {
    for (const a of [...n.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
  });
  // 자료 안의 상대 경로 그림도 같은 폴더의 저장소 파일이다.
  doc.querySelectorAll("img[src],video[src],source[src]").forEach((n) => {
    const src = n.getAttribute("src") ?? "";
    if (/^data:image\//.test(src)) return;
    n.removeAttribute("src");
    if (/^[\w][\w\-./]*$/.test(src) && FILE.test(src) && !src.includes("..")) n.setAttribute("data-file", dir + src);
    else n.remove();
  });
  let css = [...doc.querySelectorAll("style")].map((s) => { s.remove(); return s.textContent ?? ""; }).join("\n");
  css = css.replaceAll(':root:not([data-theme="light"])', ":host").replaceAll(':root[data-theme="dark"]', ':host-context([data-theme="dark"])').replaceAll(":root", ":host");
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `${css} :host{display:block;font:16px/1.6 var(--sans);color:var(--text)} main{padding-block:8px 16px!important;max-width:none!important} h1{font-size:22px!important} h2{font-size:19px!important} img{max-width:100%;cursor:zoom-in} img.zoom{max-width:none!important;width:auto!important;cursor:zoom-out}`;
  const body = document.createElement("div");
  body.append(...doc.body.childNodes);
  root.replaceChildren(style, body);
  body.addEventListener("click", (e) => e.target instanceof HTMLImageElement && e.target.classList.toggle("zoom"));
  body.querySelectorAll("[data-file]").forEach((n) => void fileUrl(n.getAttribute("data-file")!).then((r) => {
    if (typeof r === "string") return n.remove();
    n.setAttribute("src", r.url);
    if (n.parentElement instanceof HTMLVideoElement) n.parentElement.load();
  }));
}

/** 펼쳐 보는 자료(HTML). 펼칠 때 받는다. */
export function Embed({ path, label }: { path: string; label: string }) {
  return <More label={/보기$/.test(label) ? label.replace(/\s*(펼쳐\s*)?보기$/, "") : label}><Page path={path} /></More>;
}
function Page({ path }: { path: string }) {
  const top = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "missing" | "failed">("idle");
  useEffect(() => {
    // 접힌 <details> 안에도 그려지므로, 펼쳐질 때를 기다렸다가 받는다.
    const box = top.current?.closest("details");
    if (!box) return;
    let busy = false;
    const open = () => {
      if (!box.open || busy || !host.current) return;
      busy = true;
      setState("loading");
      draw(host.current, path).then(() => setState("ready"), (e: Error) => { busy = false; setState(e.message === "missing" ? "missing" : "failed"); });
    };
    box.addEventListener("toggle", open);
    return () => box.removeEventListener("toggle", open);
  }, [path]);
  return (
    <div className="embed" ref={top}>
      {state === "loading" && <p className="quiet">불러오는 중입니다.</p>}
      {state === "missing" && <p className="quiet">저장소에 없는 파일입니다 · {path}</p>}
      {state === "failed" && <p className="quiet">자료를 불러오지 못했습니다. 접었다가 다시 펼쳐 주세요.</p>}
      <div ref={host} />
    </div>
  );
}
