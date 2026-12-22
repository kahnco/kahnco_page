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

export type StageStep = "done" | "now" | "next";

/** 칸마다 끝남 · 지금 · 다음. 끝난 프로젝트는 전부 끝남. */
export function stageSteps(stages: readonly Stage[], finished: boolean): StageStep[] {
  const now = stages.findIndex((s) => s.now);
  return stages.map((_, i) => (finished || i < now ? "done" : i === now ? "now" : "next"));
}
