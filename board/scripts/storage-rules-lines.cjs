// Storage 에뮬레이터가 통째로 멈추는 버릇(firebase-tools 15.5.1)을 고치는 끼움 코드.
// 에뮬레이터를 띄우는 firebase CLI 프로세스에만 실린다(board/scripts/emulators.ts 가 NODE_OPTIONS 로 싣는다).
//
// 무슨 일인가
//   Storage 에뮬레이터는 규칙을 따로 뜬 Java 프로세스(cloud-storage-rules-runtime)에 맡기고, 표준 출력으로 한 줄에 하나씩 오는
//   JSON 답을 읽는다. 그런데 CLI 는 「읽을 때마다 한 덩이 = 답 하나」라고 믿고 덩이를 통째로 JSON.parse 한다
//   (lib/emulator/storage/rules/runtime.js 의 stdout "data" 처리).
//   그림 여러 장을 한꺼번에 받을 때처럼 답 두 개가 한 덩이로 붙어 오면 파싱이 실패하고, 그 두 요청은 영영 답을 받지 못한다.
//   그 가운데 하나가 「Firestore 문서를 달라」는 요청이면 Java 쪽이 그 문서를 끝없이 기다려, 뒤따르는 모든 파일 요청이 멈춘다.
//   컴퓨터가 바쁠수록(CLI 가 출력을 늦게 읽을수록) 답이 붙어 올 가능성이 커진다. 실제 서버의 일이 아니다.
//
// 고치는 방법
//   규칙 실행기의 표준 출력에 달리는 "data" 듣는이를 감싸, 덩이를 줄 단위로 다시 나눠 한 줄씩 넘긴다.
//   줄이 중간에 잘려 와도(다음 덩이에 이어짐) 이어 붙인다. CLI 가 이미 한 줄씩 받는다면 아무것도 달라지지 않는다.

const cp = require("node:child_process");
const { StringDecoder } = require("node:string_decoder");

/** 스트림의 "data" 듣는이가 언제나 온전한 한 줄씩 받게 한다. */
function splitLines(stream) {
  const on = stream.on;
  const wrap = function (event, listener) {
    if (event !== "data") return on.call(this, event, listener);
    const decoder = new StringDecoder("utf8");
    let rest = "";
    return on.call(this, "data", (chunk) => {
      rest += typeof chunk === "string" ? chunk : decoder.write(chunk);
      const lines = rest.split("\n");
      rest = lines.pop();
      for (const line of lines) if (line.trim() !== "") listener(Buffer.from(line, "utf8"));
    });
  };
  stream.on = wrap;
  stream.addListener = wrap;
  return stream;
}

const isRulesRuntime = (args) => Array.isArray(args) && args.some((a) => /cloud-storage-rules-runtime/.test(String(a)));

function install() {
  const spawn = cp.spawn;
  cp.spawn = function (command, args) {
    const child = spawn.apply(this, arguments);
    if (child.stdout && isRulesRuntime(args)) {
      splitLines(child.stdout);
      process.stderr.write("i  board: Storage 규칙 실행기의 출력을 줄 단위로 나눠 읽습니다(board/scripts/storage-rules-lines.cjs)\n");
    }
    return child;
  };
}

module.exports = { splitLines, isRulesRuntime };

// NODE_OPTIONS 로 실렸을 때만 끼운다(시험이 import 할 때는 끼우지 않는다).
const SELF = /\s*--require\s+("[^"]*storage-rules-lines\.cjs"|\S*storage-rules-lines\.cjs)/;
if (SELF.test(process.env.NODE_OPTIONS ?? "")) {
  install();
  // 이 프로세스가 띄우는 다른 프로세스(시험 실행기, 개발 서버)에는 싣지 않는다.
  process.env.NODE_OPTIONS = process.env.NODE_OPTIONS.replace(SELF, "").trim();
  if (process.env.NODE_OPTIONS === "") delete process.env.NODE_OPTIONS;
}
