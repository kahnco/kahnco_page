import { describe, expect, it } from "vitest";
import { isDeletedProject } from "../../model";
import {
  clientDeleteBlocked,
  clientDeleteQuestion,
  ClientNotEmpty,
  personDeleteQuestion,
  PROJECT_DELETE_NOTE,
  projectDeleteQuestion,
} from "./remove";

describe("지우기 전에 묻는 문장", () => {
  it("프로젝트: 함께 지워지는 것(항목 · 그림과 영상 · 답)과 접근이 끊기는 사람 수를 적는다", () => {
    expect(projectDeleteQuestion("모퉁이빵집 예약 주문 앱", { items: 17, media: 13, answers: 3 }, 4)).toBe(
      "「모퉁이빵집 예약 주문 앱」 프로젝트를 지울까요? 항목 17개 · 그림과 영상 13개 · 답 3건이 함께 지워집니다. 볼 수 있는 사람 4명은 바로 볼 수 없게 됩니다. 지우면 화면에서는 되돌릴 수 없습니다.",
    );
  });

  it("프로젝트: 0인 것은 적지 않는다. 조사는 마지막 낱말에 맞춘다", () => {
    expect(projectDeleteQuestion("앱", { items: 2, media: 0, answers: 0 }, 0)).toBe("「앱」 프로젝트를 지울까요? 항목 2개가 함께 지워집니다. 지우면 화면에서는 되돌릴 수 없습니다.");
    expect(projectDeleteQuestion("앱", { items: 2, media: 5, answers: 0 }, 1)).toContain("항목 2개 · 그림과 영상 5개가 함께 지워집니다. 볼 수 있는 사람 1명은");
    expect(projectDeleteQuestion("앱", { items: 0, media: 0, answers: 1 }, 0)).toContain("답 1건이 함께 지워집니다.");
  });

  it("프로젝트: 아직 아무것도 올리지 않았으면 그렇게 말한다", () => {
    expect(projectDeleteQuestion("새 프로젝트", { items: 0, media: 0, answers: 0 }, 0)).toBe(
      "「새 프로젝트」 프로젝트를 지울까요? 아직 올린 내용이 없는 프로젝트입니다. 지우면 화면에서는 되돌릴 수 없습니다.",
    );
  });

  it("프로젝트: 화면에서는 바로 사라지고 서버의 것은 나중에 지워진다는 것을 숨기지 않는다", () => {
    expect(PROJECT_DELETE_NOTE).toContain("바로 사라집니다");
    expect(PROJECT_DELETE_NOTE).toContain("정리 작업 때 완전히 지워집니다");
  });

  it("사람: 배정된 프로젝트에서도 빠진다는 것과, 보낸 답은 남는다는 것을 적는다", () => {
    expect(personDeleteQuestion("윤서진", 2)).toBe(
      "윤서진 님을 지울까요? 배정된 프로젝트 2개에서도 빠지고, 이 이메일로는 바로 아무것도 볼 수 없게 됩니다. 이미 보낸 답은 기록에 남습니다. 다시 보게 하려면 사람을 새로 추가해 배정해야 합니다.",
    );
    expect(personDeleteQuestion("민소라", 0)).toBe(
      "민소라 님을 지울까요? 이 이메일로는 바로 아무것도 볼 수 없게 됩니다. 이미 보낸 답은 기록에 남습니다. 다시 보게 하려면 사람을 새로 추가해 배정해야 합니다.",
    );
  });

  it("고객사: 비어 있으면 묻고, 남은 것이 있으면 무엇이 몇 개 남았는지와 먼저 할 일을 말한다", () => {
    expect(clientDeleteQuestion("달빛공방")).toBe("「달빛공방」 고객사를 지울까요? 남아 있는 프로젝트와 사람이 없습니다. 지우면 되돌릴 수 없습니다.");
    expect(clientDeleteBlocked(0, 0)).toBeNull();
    expect(clientDeleteBlocked(2, 3)).toBe("프로젝트 2개와 사람 3명이 남아 있어 지울 수 없습니다. 먼저 프로젝트와 사람을 지워 주세요.");
    expect(clientDeleteBlocked(1, 0)).toBe("프로젝트 1개가 남아 있어 지울 수 없습니다. 먼저 프로젝트를 지워 주세요.");
    expect(clientDeleteBlocked(0, 4)).toBe("사람 4명이 남아 있어 지울 수 없습니다. 먼저 사람을 지워 주세요.");
  });

  it("지우려는 순간 비어 있지 않으면 던지는 오류가 같은 문장을 싣는다", () => {
    const err = new ClientNotEmpty(1, 2);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("프로젝트 1개와 사람 2명이 남아 있어 지울 수 없습니다. 먼저 프로젝트와 사람을 지워 주세요.");
    expect([err.projects, err.people]).toEqual([1, 2]);
  });
});

describe("지움 표시 판정(규칙의 live 와 같은 뜻)", () => {
  it("deletedAt 필드가 있기만 하면 지운 것이다. 예전 문서처럼 필드가 없으면 살아 있는 것이다", () => {
    expect(isDeletedProject({})).toBe(false);
    expect(isDeletedProject({ title: "앱", memberEmails: [] } as { deletedAt?: unknown })).toBe(false);
    expect(isDeletedProject({ deletedAt: { seconds: 1 } })).toBe(true);
    expect(isDeletedProject({ deletedAt: null })).toBe(true);
    expect(isDeletedProject(undefined)).toBe(false);
  });
});
