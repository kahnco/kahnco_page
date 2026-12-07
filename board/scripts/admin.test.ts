import { describe, expect, it } from "vitest";
import { addAdmin, adminKey, removeAdmin } from "./admin.ts";
import { deleteDocument, type EmulatorTarget } from "./emulator.ts";

const good: EmulatorTarget = {
  projectId: "demo-kahnco-board",
  auth: { host: "127.0.0.1", port: 9942 },
  firestore: { host: "127.0.0.1", port: 8941 },
};

describe("관리자 명단 스크립트", () => {
  it("이메일을 소문자로 다듬어 명단의 문서 번호로 쓴다", () => {
    expect(adminKey("  Admin@Studio.Example ")).toBe("admin@studio.example");
  });

  it.each([undefined, "", "admin", "admin@studio", "a/b@studio.example", "a b@studio.example"])(
    "이메일 모양이 아닌 %j 은 받지 않는다",
    (email) => {
      expect(() => adminKey(email)).toThrow(/이메일 모양이 아닙니다/);
    },
  );

  it("실제일 수 있는 프로젝트에는 요청을 보내지 않고 멈춘다", async () => {
    for (const projectId of ["yourthoughts-5138d", "kahnco-board", "my-demo-project"]) {
      const real: EmulatorTarget = { ...good, projectId };
      await expect(addAdmin(real, "admin@studio.example")).rejects.toThrow(/거절/);
      await expect(removeAdmin(real, "admin@studio.example")).rejects.toThrow(/거절/);
      await expect(deleteDocument(real, "boardAdmins/admin@studio.example")).rejects.toThrow(/거절/);
    }
  });

  it("내 컴퓨터가 아닌 주소에도 보내지 않는다", async () => {
    const far: EmulatorTarget = { ...good, firestore: { host: "firestore.googleapis.com", port: 443 } };
    await expect(addAdmin(far, "admin@studio.example")).rejects.toThrow(/거절/);
    await expect(removeAdmin(far, "admin@studio.example")).rejects.toThrow(/거절/);
  });
});
