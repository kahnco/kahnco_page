import { useEffect, useState } from "react";
import { fileUrl, type FileResult } from "../data.ts";

/** 바깥 주소나 저장소 파일로 가는 링크. 새 탭에서 연다. */
export function FileLink({ url, label, onOpen }: { url: string; label: string; onOpen?: () => void }) {
  const [got, setGot] = useState<FileResult>();
  useEffect(() => {
    let live = true;
    void fileUrl(url).then((r) => live && setGot(r));
    return () => { live = false; };
  }, [url]);
  if (got === "missing" || got === "failed") return <>{label} · {got === "missing" ? "저장소에 없는 파일입니다" : "불러오지 못했습니다"}</>;
  return <a className="lk" href={got?.url} target="_blank" rel="noopener noreferrer" onClick={onOpen}>{label}</a>;
}
