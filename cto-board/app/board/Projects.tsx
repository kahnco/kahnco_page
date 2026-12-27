import { useId, useMemo, useState, type ReactNode } from "react";
import { ago, projectName, type Done, type Project } from "../items.ts";

const PAGE = 20;

interface ProjectsProps {
  active: Project[]; resting: Project[]; done: Done[]; now: number;
  /** 볼 것이 있을 때는 진행 중도 한 줄로 접는다. */
  folded: boolean;
  current?: string;
  onOpen: (key: string) => void;
}

/** 프로젝트마다 한 줄 + 쉬는 것 한 줄 + 끝난 일 한 줄. */
export function Projects({ active, resting, done, now, folded, current, onOpen }: ProjectsProps) {
  const row = (p: Project) => <ProjectRow key={p.id} project={p} now={now} current={current} onOpen={onOpen} />;
  const rest = resting.length > 0 && <Fold key="rest" label={`쉬는 프로젝트 ${resting.length}`}><ul className="rows">{resting.map(row)}</ul></Fold>;
  return (
    <ul className="rows">
      {folded ? active.length + resting.length > 0 && <Fold key="doing" label={`진행 중 ${active.length}`}><ul className="rows">{active.map(row)}{rest}</ul></Fold> : <>{active.map(row)}{rest}</>}
      {done.length > 0 && <Fold key="done" label={`끝난 일 ${done.length}`}><DoneList done={done} current={current} onOpen={onOpen} /></Fold>}
    </ul>
  );
}

function Fold({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" className="fold" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div id={id}>{children}</div>}
    </li>
  );
}

/** 한 프로젝트: 이름, 지금 하는 일, 멈춘 지 며칠. 누르면 그 프로젝트의 진행 중인 일들. */
function ProjectRow({ project, now, current, onOpen }: { project: Project; now: number; current?: string; onOpen: (key: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const text = <><b>{project.name}</b><span>{project.now}</span><small>{ago(project.last, now)}</small></>;
  if (!project.items.length) return <li><div className="pjr">{text}</div></li>;
  return (
    <li>
      <button type="button" className="pjr" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{text}</button>
      {open && <ul className="lines" id={id}>{project.items.map((it) => <Line key={it.id} name={it.name} current={it.id === current} onOpen={() => onOpen(it.id)} />)}</ul>}
    </li>
  );
}

const Line = ({ project, name, current, onOpen }: { project?: string; name: string; current: boolean; onOpen: () => void }) => (
  <li><button type="button" className="ln" aria-current={current || undefined} onClick={onOpen}>{project && <b>{project}</b>}{name}</button></li>
);

/** 끝난 일. 최근 20개, 「더 보기」로 20개씩, 프로젝트로 거르기. */
function DoneList({ done, current, onOpen }: { done: Done[]; current?: string; onOpen: (key: string) => void }) {
  const [group, setGroup] = useState("");
  const [count, setCount] = useState(PAGE);
  const groups = useMemo(() => [...new Set(done.flatMap((d) => d.groups))], [done]);
  const mine = group ? done.filter((d) => d.groups.includes(group)) : done;
  return (
    <>
      {groups.length > 1 && (
        <select className="filter" aria-label="프로젝트로 거르기" value={group} onChange={(e) => { setGroup(e.target.value); setCount(PAGE); }}>
          <option value="">모든 프로젝트</option>
          {groups.map((g) => <option key={g} value={g}>{projectName(g)}</option>)}
        </select>
      )}
      <ul className="lines">
        {mine.slice(0, count).map((d) => <Line key={d.key} project={d.groups.map(projectName).join(" · ")} name={d.name} current={d.key === current} onOpen={() => onOpen(d.key)} />)}
      </ul>
      {mine.length > count && <button type="button" className="txt more" onClick={() => setCount(count + PAGE)}>더 보기</button>}
    </>
  );
}
