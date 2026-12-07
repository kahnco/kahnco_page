import { getFirestore } from "firebase/firestore/lite";
import { initializeApp } from "firebase/app";
import { describe, expect, it } from "vitest";
import { projectListConstraints, projectListQuery } from "./queries";

describe("내 프로젝트 목록 질의", () => {
  it("언제나 조건 두 개를 단다: memberUids 에 내 번호, clientId 가 내 고객사", () => {
    expect(projectListConstraints("uid-1", "client-1")).toEqual([
      { field: "memberUids", op: "array-contains", value: "uid-1" },
      { field: "clientId", op: "==", value: "client-1" },
    ]);
  });

  it("조건은 정확히 두 개이고 서로 다른 필드다", () => {
    const cs = projectListConstraints("u", "c");
    expect(cs).toHaveLength(2);
    expect(new Set(cs.map((c) => c.field))).toEqual(new Set(["memberUids", "clientId"]));
  });

  it.each([
    ["", "client-1"],
    ["   ", "client-1"],
    ["uid-1", ""],
    ["uid-1", "  "],
    [undefined as unknown as string, "client-1"],
    ["uid-1", undefined as unknown as string],
    [null as unknown as string, null as unknown as string],
  ])("값이 비면 질의를 만들지 않고 멈춘다 (%j, %j)", (uid, clientId) => {
    expect(() => projectListConstraints(uid, clientId)).toThrow(/목록 질의/);
  });

  describe("실제 Firestore 질의 객체", () => {
    const db = getFirestore(initializeApp({ projectId: "demo-kahnco-board", apiKey: "x" }, "query-test"));

    // SDK 가 서버로 보낼 질의의 속을 들여다본다. 조건이 빠지면 여기서 걸린다.
    function filtersOf(q: unknown) {
      const inner = (q as { _query: { path: { segments: string[] }; filters: unknown[]; collectionGroup: unknown } })
        ._query;
      return {
        path: inner.path.segments.join("/"),
        collectionGroup: inner.collectionGroup,
        filters: (inner.filters as { field: { segments: string[] }; op: string; value: { stringValue: string } }[])
          .map((f) => `${f.field.segments.join(".")} ${f.op} ${f.value.stringValue}`)
          .sort(),
      };
    }

    it("boardProjects 에 조건 두 개가 그대로 실린다", () => {
      const q = filtersOf(projectListQuery(db, "uid-1", "client-1"));
      expect(q.path).toBe("boardProjects");
      expect(q.collectionGroup).toBeNull();
      expect(q.filters).toEqual(["clientId == client-1", "memberUids array-contains uid-1"]);
    });

    it("값이 비면 질의 객체도 만들어지지 않는다", () => {
      expect(() => projectListQuery(db, "uid-1", "")).toThrow();
      expect(() => projectListQuery(db, "", "client-1")).toThrow();
    });
  });
});
