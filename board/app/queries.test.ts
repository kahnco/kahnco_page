import { getFirestore } from "firebase/firestore/lite";
import { initializeApp } from "firebase/app";
import { describe, expect, it } from "vitest";
import {
  clientScopeConstraint,
  memberScopeConstraint,
  peopleOfClientQuery,
  projectListConstraints,
  projectListQuery,
  projectsOfClientQuery,
  projectsWithMemberQuery,
} from "./queries";

describe("내 프로젝트 목록 질의", () => {
  it("언제나 조건 두 개를 단다: memberEmails 에 내 이메일, clientId 가 내 고객사", () => {
    expect(projectListConstraints("a@example.com", "client-1")).toEqual([
      { field: "memberEmails", op: "array-contains", value: "a@example.com" },
      { field: "clientId", op: "==", value: "client-1" },
    ]);
  });

  it("이메일은 언제나 소문자로 다듬어 보낸다 (규칙은 소문자로만 견준다)", () => {
    expect(projectListConstraints("  Mixed.Case@Example.COM ", "client-1")[0].value).toBe("mixed.case@example.com");
  });

  it("조건은 정확히 두 개이고 서로 다른 필드다", () => {
    const cs = projectListConstraints("u", "c");
    expect(cs).toHaveLength(2);
    expect(new Set(cs.map((c) => c.field))).toEqual(new Set(["memberEmails", "clientId"]));
  });

  it.each([
    ["", "client-1"],
    ["   ", "client-1"],
    ["a@example.com", ""],
    ["a@example.com", "  "],
    [undefined as unknown as string, "client-1"],
    ["a@example.com", undefined as unknown as string],
    [null as unknown as string, null as unknown as string],
  ])("값이 비면 질의를 만들지 않고 멈춘다 (%j, %j)", (email, clientId) => {
    expect(() => projectListConstraints(email, clientId)).toThrow(/목록 질의/);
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
      const q = filtersOf(projectListQuery(db, "A@Example.com", "client-1"));
      expect(q.path).toBe("boardProjects");
      expect(q.collectionGroup).toBeNull();
      expect(q.filters).toEqual(["clientId == client-1", "memberEmails array-contains a@example.com"]);
    });

    it("값이 비면 질의 객체도 만들어지지 않는다", () => {
      expect(() => projectListQuery(db, "a@example.com", "")).toThrow();
      expect(() => projectListQuery(db, "", "client-1")).toThrow();
    });

    it("관리 화면의 질의는 고객사 조건 하나를 달고 그 컬렉션만 묻는다", () => {
      const people = filtersOf(peopleOfClientQuery(db, "client-1"));
      expect(people).toEqual({ path: "boardPeople", collectionGroup: null, filters: ["clientId == client-1"] });
      const projects = filtersOf(projectsOfClientQuery(db, "client-1"));
      expect(projects).toEqual({ path: "boardProjects", collectionGroup: null, filters: ["clientId == client-1"] });
    });

    it("사람을 지울 때의 질의는 그 이메일(소문자)이 명단에 든 프로젝트를 고객사를 가리지 않고 묻는다", () => {
      const q = filtersOf(projectsWithMemberQuery(db, "  A@Example.com "));
      expect(q).toEqual({ path: "boardProjects", collectionGroup: null, filters: ["memberEmails array-contains a@example.com"] });
      expect(memberScopeConstraint("A@Example.com")).toEqual({ field: "memberEmails", op: "array-contains", value: "a@example.com" });
    });

    it.each(["", "  ", undefined as unknown as string])("사람을 지울 때의 질의도 이메일이 비면(%j) 만들어지지 않는다", (email) => {
      expect(() => memberScopeConstraint(email)).toThrow(/관리 질의/);
      expect(() => projectsWithMemberQuery(db, email)).toThrow(/관리 질의/);
    });

    it.each(["", "  ", undefined as unknown as string])("관리 화면의 질의도 고객사 번호가 비면(%j) 만들어지지 않는다", (clientId) => {
      expect(() => clientScopeConstraint(clientId)).toThrow(/관리 질의/);
      expect(() => peopleOfClientQuery(db, clientId)).toThrow(/관리 질의/);
      expect(() => projectsOfClientQuery(db, clientId)).toThrow(/관리 질의/);
    });
  });
});
