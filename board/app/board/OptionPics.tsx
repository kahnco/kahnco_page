import type { MediaView } from "../data";
import { Shot, type Zoomed } from "./Shot";

interface OptionPicsProps {
  /** 선택지 이름. 그림의 읽어 주는 이름과 크게 보기의 설명 앞에 붙는다. */
  label: string;
  /** 선택지 설명. 있으면 그림 위에 보인다. */
  desc: string;
  /** 설명 문단의 id. 라디오 단추가 aria-describedby 로 가리킨다. */
  descId: string;
  pics: MediaView[];
  onZoom: (z: Zoomed) => void;
}

/**
 * 그림이 있는 선택지의 아래 칸: 설명 한 문단과 그림 줄(가로로 밀어 본다).
 * 그림은 시안 그대로(기기 틀까지 그린 것) 크게 놓고, 누르면 크게 보기에서 이 선택지의 그림들을 좌우로 넘긴다.
 * 라디오의 <label> 밖에 있어 그림을 눌러도 선택은 바뀌지 않는다.
 */
export function OptionPics({ label, desc, descId, pics, onZoom }: OptionPicsProps) {
  const named = pics.map((m, i) => ({ media: m, cap: m.caption || `${i + 1}번째 화면` }));
  const set = named.map((p) => ({ media: p.media, label: `${label} · ${p.cap}` }));
  return (
    <div className="opg">
      {desc && (
        <p className="opd" id={descId}>
          {desc}
        </p>
      )}
      <ol className="opg-s" aria-label={`${label} 화면 ${pics.length}장`}>
        {named.map((p, i) => (
          <li key={p.media.id}>
            <figure>
              <Shot media={p.media} label={set[i].label} plain onZoom={(z) => onZoom({ ...z, set, at: i })} />
              <figcaption>{p.cap}</figcaption>
            </figure>
          </li>
        ))}
      </ol>
    </div>
  );
}
