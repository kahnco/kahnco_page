import type { Stage } from "../model";
import { filled, rows } from "./guide";

/**
 * 프로젝트 문서의 stages 를 화면이 쓰는 모양으로. 이름 없는 칸은 버린다.
 * 지금 단계가 정확히 하나가 아니면 어디까지 왔는지 말할 수 없으므로 줄을 그리지 않는다(빈 목록).
 */
export function toStages(value: unknown): Stage[] {
  const stages = rows(value).flatMap((s): Stage[] =>
    filled(s.title) ? [{ title: s.title, ...(filled(s.when) ? { when: s.when } : {}), ...(s.now === true ? { now: true } : {}) }] : [],
  );
  return stages.filter((s) => s.now).length === 1 ? stages : [];
}

/** 「1~3일차」는 착수한 날부터 센 날이다. 단계 줄 밖에서 홀로 읽힐 때는 「착수」를 붙인다. */
const fromStart = (when: string) => (/^\d+(~\d+)?일차$/.test(when) ? `착수 ${when}` : when);

/** 단계 줄 아래 한 줄: 몇 번째 단계인지와 다음 단계. 끝난 프로젝트이거나 지금 단계를 모르면 null. */
export function stageLine(stages: readonly Stage[], finished: boolean): { at: string; rest: string } | null {
  const now = stages.findIndex((s) => s.now);
  if (finished || now < 0) return null;
  const next = stages[now + 1];
  const after = next ? `다음은 ${next.title}${next.when ? `(${fromStart(next.when)})` : ""}` : "마지막 단계입니다";
  return { at: `${now + 1} / ${stages.length} 단계`, rest: ` · ${stages[now].title} · ${after}` };
}

export type StageStep = "done" | "now" | "next";

/** 칸마다 끝남 · 지금 · 다음. 끝난 프로젝트는 전부 끝남. */
export function stageSteps(stages: readonly Stage[], finished: boolean): StageStep[] {
  const now = stages.findIndex((s) => s.now);
  return stages.map((_, i) => (finished || i < now ? "done" : i === now ? "now" : "next"));
}
