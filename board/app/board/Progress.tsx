import { pastCells, reelCells, type BoardView } from "../data";
import { Line, type LineProps } from "./Line";
import { More } from "./More";
import { Past } from "./Past";
import { Reel } from "./Reel";
import { Rows } from "./Rows";
import { hasSchedule, Schedule } from "./Schedule";
import type { Zoomed } from "./Shot";

/**
 * 「진행」 카드. 처음에는 「지금」(만드는 중의 첫째)과 「다음」(남은 일의 첫째) 두 줄만 보인다.
 * 상세 글이나 첨부가 있는 줄은 누르면 그 자리에서 펼쳐진다.
 * 나머지(더 만드는 중인 것 · 이번에 만든 화면 · 남은 일 · 일정 · 끝난 일)는 「… 보기」를 누르면 펼쳐진다.
 */
export function Progress({ board, onZoom, onFile }: { board: BoardView; onZoom: (z: Zoomed) => void; onFile: () => void }) {
  const open: Pick<LineProps, "media" | "onZoom" | "onFile"> = { media: board.media, onZoom, onFile };
  const { project, items } = board;
  const finished = project.state === "끝남";
  const [now, ...doing] = items.filter((it) => it.kind === "doing");
  const [next, ...todo] = items.filter((it) => it.kind === "todo");
  const done = items.filter((it) => it.kind === "done").reverse();
  const cells = reelCells(board);
  const schedule = !finished && hasSchedule(project);

  const counts = [
    doing.length > 0 && `만드는 중 ${doing.length}개`,
    todo.length > 0 && `남은 일 ${todo.length}개`,
    done.length > 0 && `끝난 일 ${done.length}개`,
  ].filter(Boolean);
  // 셀 것이 없어도 그림이나 일정이 접혀 있으면 그 이름으로 알린다.
  const label = (counts.length > 0 ? counts : [cells.length > 0 && "만든 화면", schedule && "일정"].filter(Boolean)).join(" · ");

  return (
    <section className="card prog" id="progress" aria-labelledby="progress-h">
      <h2 id="progress-h">진행</h2>
      {items.every((it) => it.kind === "ask") && (
        <p className="none">{finished ? "남겨 둔 진행 내용이 없습니다." : "아직 올린 진행 내용이 없습니다. 작업을 시작하면 여기에 올려 드립니다."}</p>
      )}
      {(now || next) && (
        <ol className="nx">
          {now && (
            <li className="now">
              <Line item={now} when="지금" {...open} />
            </li>
          )}
          {next && (
            <li>
              <Line item={next} when={["다음", next.when].filter(Boolean).join(" · ")} {...open} />
            </li>
          )}
        </ol>
      )}
      {label && (
        <More label={label}>
          <Rows title="만드는 중" kind="doing" items={doing} {...open} />
          {cells.length > 0 && <Reel cells={cells} onZoom={onZoom} />}
          <Rows title="남은 일" kind="todo" items={todo} {...open} />
          {schedule && <Schedule project={project} />}
          <Rows title="끝난 일" kind="done" items={done} {...open}>
            <Past cells={pastCells(board)} onZoom={onZoom} />
          </Rows>
        </More>
      )}
    </section>
  );
}
