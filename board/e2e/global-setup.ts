import { seed } from "../scripts/seed.ts";

/** 시험 전에 에뮬레이터를 비우고 지어낸 자료를 넣는다. 에뮬레이터가 아니면 여기서 멈춘다. */
export default async function globalSetup() {
  await seed();
}
