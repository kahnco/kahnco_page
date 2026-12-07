import { getBlob, ref } from "firebase/storage";
import { useEffect, useRef, useState } from "react";
import { storage } from "./firebase";

// 그림 · 영상 파일을 받는 길은 이것 하나다.
//
// SDK 의 getBlob 은 로그인 표를 요청 머리(Authorization)에 실어 파일을 받는다. 주소에는 아무 표시도 붙지 않는다.
// 받은 내용은 이 탭 안에서만 통하는 주소(blob:)로 바꿔 <img> · <video> 에 건다.
// getDownloadURL 은 쓰지 않는다. 그 주소에는 토큰(token=…)이 붙어 있어, 복사해 넘기면 로그인 없이도 열리기 때문이다.
// 화면 어디에도(주소, 그림의 src, 요청) token= 이 나오면 안 된다. 화면 시험이 이것을 본다.

const urls = new Map<string, Promise<string>>();

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
};

/** 파일 이름의 확장자로 정한 종류. 서버가 알려 준 종류보다 이것을 믿는다. */
export function contentTypeOf(path: string): string | undefined {
  return TYPES[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];
}

/** 로그인한 사람의 자격으로 파일을 받아 이 탭 안의 주소로 돌려준다. 같은 파일은 한 번만 받는다. */
export function mediaUrl(path: string): Promise<string> {
  let hit = urls.get(path);
  if (!hit) {
    hit = getBlob(ref(storage, path)).then((blob) => {
      const type = contentTypeOf(path);
      return URL.createObjectURL(type && blob.type !== type ? new Blob([blob], { type }) : blob);
    });
    // 실패한 것은 붙들어 두지 않는다. 다음에 그 자리가 다시 보이면 한 번 더 받아 본다.
    hit.catch(() => urls.delete(path));
    urls.set(path, hit);
  }
  return hit;
}

/** 받아 둔 것을 모두 놓는다. 현황판을 떠날 때(다른 프로젝트 · 로그아웃) 부른다. */
export function releaseMedia(): void {
  for (const pending of urls.values()) pending.then(URL.revokeObjectURL, () => undefined);
  urls.clear();
}

export type MediaState = "idle" | "loading" | "ready" | "failed";

/**
 * 그 자리가 화면 가까이 왔을 때 파일을 받는다. 받기 전 · 받는 중 · 실패한 자리는 같은 크기의 빈 틀이다.
 * path 가 없으면(그림 정보가 없는 항목) 받지 않고 실패한 자리로 둔다.
 */
export function useMedia<T extends Element>(path: string | undefined) {
  const spot = useRef<T>(null);
  const [state, setState] = useState<MediaState>(path ? "idle" : "failed");
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    const el = spot.current;
    if (!path || !el) {
      setState("failed");
      return;
    }
    let alive = true;
    setState("idle");
    setUrl(undefined);
    const load = () => {
      setState("loading");
      mediaUrl(path).then(
        (u) => {
          if (!alive) return;
          setUrl(u);
          setState("ready");
        },
        () => alive && setState("failed"),
      );
    };
    if (typeof IntersectionObserver === "undefined") {
      load();
      return () => {
        alive = false;
      };
    }
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          seen.disconnect();
          load();
        }
      },
      { rootMargin: "240px" },
    );
    seen.observe(el);
    return () => {
      alive = false;
      seen.disconnect();
    };
  }, [path]);

  return { spot, state, url };
}
