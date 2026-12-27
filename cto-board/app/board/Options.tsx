import { useEffect, useState } from "react";
import { fileUrl } from "../data.ts";
import type { Clip, Item, Option } from "../items.ts";

interface OptionsProps {
  item: Item;
  /** 고른 것. 아직이면 빈 글자. */
  picked: string;
  /** 보냈거나 보내는 중: 고르지 않은 것은 흐리게. */
  settled: boolean;
  /** 끝난 항목이라 바꿀 수 없다. */
  locked: boolean;
  onPick: (key: string) => void;
  onZoom: (clips: Clip[], at: number, name: string) => void;
}

/** 선택지. 그림을 누르면 크게, 이름을 누르면 바로 보낸다. */
export function Options({ item, picked, settled, locked, onPick, onZoom }: OptionsProps) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [ratio, setRatio] = useState(0);
  const paths = item.options.map((o) => o.image ?? "").join("\n");
  useEffect(() => {
    let live = true;
    setUrls({});
    for (const p of new Set(paths.split("\n").filter(Boolean))) void fileUrl(p).then((r) => live && typeof r === "object" && setUrls((u) => ({ ...u, [p]: r.url })));
    return () => { live = false; };
  }, [paths]);

  const drop = (path: string) => setUrls(({ [path]: _, ...rest }) => rest);
  const withImage = item.options.filter((o) => o.image && urls[o.image]);
  const clips = withImage.map((o): Clip => ({ kind: "image", path: o.image!, label: o.label }));
  const n = item.options.length;
  // 글만이면 한 줄씩. 아주 넓은 그림도 한 줄씩, 정사각형이거나 세로인 그림은 셋까지, 나머지는 둘씩.
  const cols = !withImage.length || n === 1 || ratio >= 2.2 ? 1 : ratio && ratio <= 1.25 ? (n === 4 ? 2 : Math.min(n, 3)) : 2;
  const image = (o: Option) => o.image && urls[o.image] && (
    <button type="button" className="oimg" aria-label={`${o.label} 크게 보기`} onClick={() => onZoom(clips, withImage.indexOf(o), item.name)}>
      <img src={urls[o.image]} alt="" onLoad={(e) => { if (o === withImage[0]) setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight); }} onError={() => drop(o.image!)} />
    </button>
  );
  return (
    <div className={`opts c${cols}${withImage.length ? " pics" : ""}${settled ? " settled" : ""}`} role="group" aria-labelledby="now-h">
      {item.options.map((o) => (
        <div className="opt" key={o.key}>
          {image(o)}
          <button type="button" className="pick" aria-pressed={picked === o.key} disabled={locked} onClick={() => onPick(o.key)}>
            {o.recommended && <i>추천</i>}
            <b>{o.label}</b>
            {o.desc && <small>{o.desc}</small>}
          </button>
        </div>
      ))}
    </div>
  );
}
