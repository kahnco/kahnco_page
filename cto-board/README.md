# CTO 보고판 (cto.kahnco.me) — 1회차

claude.ai 아티팩트로 쓰던 CTO 보고판을 Firebase 로 옮긴 것입니다. 사장님 전용입니다.
고객 현황판(board.kahnco.me, 사이트 `kahnco-board`)과 **같은 Firebase 프로젝트 `yourthoughts-5138d`** 안에 **사이트만 하나 더**(`kahnco-cto`) 둡니다.
화면 · 자료 · 잠금은 고객 현황판과 따로입니다. 자료는 `cto_` 로 시작하는 컬렉션, 파일은 저장소의 `cto/` 아래에만 있습니다.

**실제 프로젝트에는 아직 아무것도 올리지 않았습니다.** 사이트 만들기 · 규칙 배포 · 자료 넣기 · 호스팅 배포 · 도메인 연결 없음.
확인은 전부 내 컴퓨터의 에뮬레이터(`demo-kahnco-cto`)에서 했습니다. 올리는 순서는 아래 「올리는 순서」에 있습니다.

## 잠금 한 문장

**이메일 · 비밀번호로 로그인했고 이메일 인증을 마친 계정이며, 그 이메일(소문자)의 문서가 허락 명단 `cto_readers` 에 있을 때만** `cto_*` 자료와 `cto/` 파일을 읽습니다.
그 밖의 계정은 「볼 수 없는 계정입니다」만 보이고, 화면은 판 자료를 한 번도 요청하지 않습니다(자기 명단 자리 하나만 물어봄).

- **가입 화면은 없습니다.** 같은 프로젝트라 계정도 하나입니다 — 고객 현황판(board.kahnco.me)에서 가입하고 인증한 계정으로 그대로 들어옵니다.
- 인증을 마치지 않은 계정은 「이메일 인증을 마쳐 주세요」 안내와 「인증 메일 다시 받기」만 봅니다. 규칙도 `email_verified == true` 를 함께 보므로 자기 명단 자리조차 읽지 못합니다.
- 「비밀번호를 잊었어요」는 그 이메일로 만든 계정이 있든 없든 같은 화면입니다. 틀린 비밀번호와 없는 계정도 같은 말입니다.
- 허락 이메일 두 개는 **리포에 적지 않습니다**(공개 리포). CTO 가 IAM 계정으로 `cto_readers/<이메일>` 문서를 넣습니다(「올리는 순서」 C3).
- 화면에서 쓸 수 있는 것은 둘뿐입니다. 둘 다 있는 항목(`cto_items/{id}`)에만 쓰고, 지우기는 안 됩니다.
  - `cto_answers/{id}` — `choice` · `note` · `savedAt` · `seenByCto`(반드시 `false`) 네 칸.
  - `cto_seen/{id}` — 사장님이 본 시각 `at` 한 칸(시각 형, 하루 넘는 앞날은 거절).
- `cto_items` · `cto_entries` · `cto_meta` · `cto_readers` 는 화면 쪽에서 아무도 쓰지 못합니다. CTO 는 REST(IAM)로 규칙 밖에서 씁니다.
- 파일: `cto/` 아래만, 허락 이메일만 받기(get). 목록 · 올리기 · 고치기 · 지우기는 화면 쪽에서 전부 거절.

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `rules/cto.firestore.rules` · `rules/cto.storage.rules` | CTO 보고판 규칙 조각. 고치는 곳은 여기 |
| `scripts/merge-rules.ts` | 고객 현황판 규칙(`board/*.rules`)에 조각을 끼워 `firestore.rules` · `storage.rules` 를 만든다. `--check` 는 최신인지만 본다 |
| `firestore.rules` · `storage.rules` | **만든 파일**(고치지 말 것). 이 프로젝트에 올릴 규칙 전체 |
| `firebase.json` · `.firebaserc` | 호스팅 대상 `cto` → 사이트 `kahnco-cto`, 응답 머리(CSP 등), 규칙, 에뮬레이터 포트(4951 · 4952 · 8951 · 9951 · 9952 — 고객 현황판과 안 겹침) |
| `storage.cors.json` | 저장소 CORS **정본 한 파일**(고객 현황판 · CTO 보고판 공용). 현황판 주소 둘: `GET` `HEAD` `POST` `PUT` + 이어 올리기 머리, CTO 주소 둘: `GET` `HEAD`. 설정은 덮어쓰기라 넷을 함께 적음. `board/` 에는 사본이 없음 |
| `app/index.html` · `app/gate.css` | 로그인 문의 뼈대와 모양. 고객 현황판의 모양 파일은 부르지 않음. 함께 쓰는 것은 `shared/design/tokens.css`(색 · 글꼴)뿐 |
| `app/cto.css` | 보고판 화면의 모양(12-27 시안 B) |
| `app/shared.test.ts` | 앱 폴더 밖에서 가져오는 것이 정해진 셋(`authErrors.ts` · `sendMail.ts` · `tokens.css`)뿐인지 지킴 |
| `app/items.ts` | 자료 가다듬기: 빠진 칸 채우기, 파일 경로, 고를 것 · 볼 것 · 진행 중 · 끝난 일 가르기(단위 시험 `items.test.ts`) |
| `app/data.ts` | `cto_*` 지켜보기, 답 이어 쓰기(네 칸), 본 시각 적기, 파일 주소(`cto/<경로>`) |
| `app/board/` | 화면(React). `Board` 뼈대 · `Pane` 열린 것 하나 · `Options` 선택지 · `Media` `Stage` 그림 · 영상 · `Say` 한마디 · `Detail` 자세히 · `Left` 남은 것 목록 · `Projects` 진행 중과 끝난 일 · `Viewer` 크게 보기 · `Embed` 자료 HTML |
| `app/main.ts` · `app/firebase.ts` | 이메일 · 비밀번호 로그인(재설정 메일 · 인증 메일 다시 받기) → 인증 확인 → 명단 확인 → 보고판 시작. 오류 문구와 메일 보내기는 고객 현황판 것(`board/app/authErrors.ts` · `sendMail.ts`)을 함께 씀 |
| `tools/ctoboard.py` | CTO 쓰기 도구(아래) |
| `tools/import_export.py` | 옛 보고판 내보내기(`board-export-1222`) → `cto_*` · `cto/` |
| `tests/` | 규칙 시험 · 합치기 시험 · 고객 현황판 시험을 합친 규칙으로 돌리는 끼움 파일 |
| `e2e/login.spec.ts` · `e2e/board.spec.ts` · `e2e/csp.spec.ts` · `e2e/shots.spec.ts` | 화면 시험(`yarn test:cto:e2e`): 로그인 문 / 보고판(고를 것 · 볼 것 · 이어 쓰기 · 끊김 · 340개) / 그림 남기기(환경 변수를 줄 때만) / 빌드한 묶음을 올라갈 응답 머리 아래에서(`scripts/serve-smoke.ts` 가 `dist-smoke` 로 빌드해 내어 줌) |
| `e2e/sample.ts` · `e2e/seed.ts` | 지어낸 예시 자료와 그것을 에뮬레이터에 넣는 스크립트 |

## 규칙 합치기 — 이 프로젝트의 규칙은 이제 여기서 올립니다

Firestore · Storage 규칙은 프로젝트에 **하나씩**뿐이라, 고객 현황판 규칙과 CTO 규칙을 한 파일로 합쳐 올려야 합니다.
`merge-rules.ts` 는 고객 현황판 규칙의 맨 끝 `  }\n}\n` 바로 앞에 조각을 끼우고 맨 위에 「만든 파일」 머리말 두 줄을 넣을 뿐, 원본 글자는 한 자도 바꾸지 않습니다.
합친 파일에서 조각과 머리말을 빼면 원본과 바이트 단위로 같다는 것을 시험이 확인합니다.

**주의(중요)** — 이 브랜치가 들어간 뒤에는 규칙을 **`cto-board/firebase.json` 으로만** 올립니다.
`board/firebase.json` 으로 규칙을 올리면(`--config board/firebase.json --only firestore:rules,storage`) CTO 조각이 빠진 규칙이 올라가 CTO 보고판이 전부 막힙니다(새는 쪽이 아니라 막히는 쪽).
고객 현황판 규칙을 고칠 때는 `board/*.rules` 를 고치고 → `yarn cto:merge-rules` → `cto-board` 쪽으로 올립니다. 올리기 전 `--check` 가 predeploy 로 걸려 있어 합친 파일이 낡았으면 배포가 멈춥니다.
(`board/firebase.json` 의 규칙 경로를 합친 파일로 바꾸는 일은 고객 현황판 설정을 건드리는 것이라 이번에 하지 않았습니다 — 「남은 문제」.)

## 바로 돌려 보기 (에뮬레이터)

```bash
yarn cto:emulators                         # 터미널 1 — Auth 9952 · Firestore 8951 · Storage 9951
# 터미널 2
node cto-board/e2e/seed.ts                 # 에뮬레이터를 비우고 예시 자료 · 계정을 넣는다(계정은 끝에 찍힌다)
yarn dev:cto                               # http://127.0.0.1:5951
```

## 시험

| 명령 | 무엇 | 결과(12-27) |
| --- | --- | --- |
| `yarn typecheck:cto` | 형 검사 | 통과 |
| `yarn test:cto:unit` | 자료 가다듬기 + 밖에 기대지 않는지 | 20 통과 |
| `python3 -I -m unittest discover -s cto-board/tools` | 쓰기 도구 단위 시험 | 14 통과 |
| `yarn test:cto:rules` | CTO 규칙 18 + 합치기 5 (CTO 에뮬레이터) | 23 통과 |
| `yarn test:cto:board-rules` | 고객 현황판 규칙 시험 **전부를 합친 규칙으로** + 바꿔 읽기 확인 1개 (고객 현황판 에뮬레이터) | 145 통과 (144 + 1) |
| `yarn test:cto:e2e` | 보고판 22 + 로그인 문 6 + CSP 1. 그림용 2개는 환경 변수를 줄 때만 | 29 통과 |

앞의 셋과 빌드는 `.github/workflows/cto-board.yml` 이 PR 과 main 마다 돌립니다(배포는 하지 않음). `board/` 만 고쳐도 돕니다.

규칙 시험이 보는 것: 허락 이메일(대소문자 섞인 것 포함)은 문서 · 목록 · 파일을 읽음 / 다른 이메일 · 인증 안 된 허락 이메일 · 비로그인 · **고객 현황판 사람 · 고객 현황판 관리자**는 `cto_*` 문서 · 목록 · 파일 · 답 쓰기 전부 거절 /
답은 네 필드만(다른 필드 · `seenByCto:true` · 빠진 필드 · 틀린 형 · 4000자 넘는 메모 거절), 없는 항목에 답 거절, 답 지우기 거절 / 본 시각은 `at` 한 칸 · 시각 형 · 있는 항목만, 지우기 거절 / items · entries · meta · readers 쓰기 거절 / 명단은 자기 자리만 / 파일 올리기 · 목록 · `cto/` 밖 거절.

고객 현황판 시험은 한 글자도 고치지 않았습니다. `tests/use-merged-rules.ts` 가 시험이 `board/*.rules` 를 읽는 순간에만 합친 파일을 돌려줍니다(`tests/swap-check.test.ts` 가 정말 바꿔 읽었는지 확인).

## CTO 쓰기 도구 `tools/ctoboard.py`

MCP 대신 쓰는 명령줄 도구입니다. 프로젝트 `yourthoughts-5138d` 고정, `cto_` 컬렉션과 `cto/` 파일만 만집니다(다른 경로는 도구가 거절).
인증은 `gcloud auth print-access-token --account=$CTOBOARD_ACCOUNT` — 계정은 환경 변수로 줍니다(리포에 적지 않음. 브리프 · `~/.claude/playbook/infra/gcp-notes.md` 의 프로젝트 소유 계정).
결과는 JSON 한 줄씩, 실패는 표준 오류에 JSON 한 줄 + 종료 코드 1. 토큰은 찍지 않습니다.

```bash
export CTOBOARD_ACCOUNT=<IAM 계정>
T=cto-board/tools/ctoboard.py
python3 -I $T list cto_answers --where seenByCto=false --order -savedAt --limit 20   # 새 답
python3 -I $T get cto_answers/<id>                                                    # updateTime 이 같이 나온다
echo '{"seenByCto":true}' | python3 -I $T merge cto_answers/<id> - --if-version <updateTime>   # 그 사이 사장님이 고쳤으면 거절
python3 -I $T set cto_items/<id> item.json                                            # 통째로 쓰기
python3 -I $T set cto_items/<id> item.json --look                                     # 「볼 것」으로 올린다(lookAt 도 지금)
python3 -I $T list cto_seen --order -at --limit 20                                    # 사장님이 언제 보셨나
python3 -I $T upload ./shot.png cto/dg99/shot.png                                     # 화면에서는 images: ["dg99/shot.png"]
python3 -I $T status --running "덕아웃 담당: 시험 중" "밤지기 담당: 그림 다시"         # cto_meta/status (lastCheck 는 지금)
```

- **`cto_items` 의 날짜**: `ts` 가 없으면 지금 시각을 넣습니다. `merge` 는 판에 이미 `ts` 가 있으면 건드리지 않습니다(글자만 고쳐도 날짜가 바뀌지 않게). 12-23 뒤 37개가 날짜 없이 올라간 일을 막는 것입니다.
- `--where` 와 `--order` 가 다른 필드면 거르기는 서버, 정렬 · 개수 자르기는 도구에서 합니다(복합 색인이 필요 없게. 판은 수백 건).
- `--if-version` 은 Firestore 의 `updateTime` 사전 조건입니다. commit 본문에 싣습니다(주소 뒤 `?currentDocument.updateTime=` 은 에뮬레이터가 읽지 못함 — 실측).
- `upload` 는 GCS JSON API 로 올리고 `firebaseStorageDownloadTokens` 를 붙입니다(화면이 `getDownloadURL` 로 주소를 얻을 수 있게).
- `--emulator` 를 주면 `cto-board/firebase.json` 의 포트 · `demo-kahnco-cto` 로만 갑니다.

## 옮기기 (`tools/import_export.py`)

- `docs` — `board-export-1222/data.json` 의 items 213 · entries 83 · answers 185 를 `cto_items/<id>` · `cto_entries/<id>` · `cto_answers/<id>` 로 **필드 그대로** 씁니다(200개씩 commit). 에뮬레이터에서 481건 확인.
- `plan` — 올릴 파일 목록. `media-paths.txt` 의 경로와 **경로 전체가 같은** 파일을 `~/IdeaProjects/cto/board` · `~/IdeaProjects/cto/reports` 아래 어느 깊이에서든 찾습니다(실제로 대부분 `board/up/<경로>`).
  이름만 같은 다른 폴더의 파일(예: 다른 보고서의 `after.png`)은 쓰지 않습니다. 「자료 펼쳐 보기」 HTML 안의 상대 경로 그림과, 자료 링크의 상대 경로(`dg38/report.html` 등 — `media-paths.txt` 에 없음)도 같은 규칙으로 찾습니다.
- `media` — 찾은 파일을 `cto/<경로>` 로 올립니다.
- 12-22 결과: 목록 368개 중 **찾음 249 · 못 찾음 119**, 링크 파일 4개 중 2개 찾음, 자료 HTML 안 그림 16개 추가 → **올릴 파일 267개 · 160,329,603바이트(약 153MiB)**.
- 못 찾은 파일은 화면에서 「저장소에 없는 파일 N개 보기」 한 줄로 보입니다(깨진 그림 대신). 아래 수는 옛 화면에서 센 것입니다. 에뮬레이터 화면에서 이 줄 73종이 전부 「못 찾음」 목록에 든 것(1개는 링크 파일 — 지금은 찾아서 올림)이고, 찾은 파일이 잘못 이 줄로 나온 것은 0개였습니다.

## 화면 (12-27 부터 「한 번에 하나」)

지금 볼 것 하나를 크게 열고, 남은 것은 얇은 목록으로 둡니다(PC 는 왼쪽, 폰은 아래). 맨 위 한 줄이 「고를 것 1, 볼 것 2」 / 「지금은 안 보셔도 됩니다」 / 「다 보셨습니다」. 탭 제목에는 고를 것 수.

- **고를 것** — 끝나지 않았고 답이 없는 질문(선택지가 있거나 `status` 가 `waiting` · `ask`). `rank` 순서. 선택지를 누르면 바로 보내지고 「보냈습니다 · 바꾸기」. 적어 둔 글이 있으면 같이 갑니다. 3.5초 뒤 다음 것으로.
- **볼 것** — `lookAt` 이 본 시각(`cto_seen` 의 `at`)보다 뒤이고 고를 것이 아닌 것. `lookAt` 이 없으면 볼 것이 아닙니다. 재생 · 크게 보기 · 자세히 · 링크 · 한마디 가운데 하나를 하면 「봄」. 누를 것이 하나도 없는 항목은 화면에 5초 떠 있으면 「봄」. `lookAt` 을 새로 적으면 다시 볼 것이 됩니다.
- **한마디** — `cto_answers/{id}` 에 고른 것 없이 글만. 앞 글이 있으면 줄을 바꿔 잇습니다(합쳐서 4000자까지). 서버의 지금 답을 읽고 쓰므로 다른 기기의 글을 덮지 않습니다.
- **진행 중** — 프로젝트마다 한 줄. `cto_meta/status.running` 에 그 프로젝트의 말이 있으면 그것(「덕아웃 담당: 녹음 중」 처럼 앞에 프로젝트), 없으면 진행 중 항목의 가장 최근 `line`. 7일 넘게 멈춘 것은 「쉬는 프로젝트 N」. 줄을 펼치면 항목이 나오고, 답하신 질문도 거기서 바꿀 수 있습니다.
- **끝난 일** — `done` 과 옛 보고(`cto_entries`). 최근 20개 + 「더 보기」 + 프로젝트로 거르기.
- 새 자료가 와도 열린 것은 바뀌지 않습니다. 적던 글은 그 브라우저에 남습니다.

### 항목에 적는 칸

| 칸 | 뜻 |
| --- | --- |
| `lookAt` | 볼 것을 올린 시각(ISO). `--look` 이 넣음 |
| `short` | 이름. 16자 안쪽이 좋음(없으면 `title`) |
| `line` | 제목 아래 바로 보이는 한 줄(없으면 `title`). 나머지 글은 「자세히」 안 |
| `options[].image` | 선택지마다 그림 하나. 비율에 따라 한 줄에 1 · 2 · 3개 |
| `videos[]` | `{src, label, poster}`. 모두 세로면 나란히. `poster` 가 있으면 빨리 뜸 |
| `file` | 해 볼 파일 `{name, how, url}`. `url` 이 없으면 「채팅으로 보냈습니다」 |

- 이미 한마디가 적힌 항목을 나중에 질문으로 바꾸면 「답이 있는 질문」이 되어 고를 것에 나오지 않습니다. 새로 여쭐 때는 새 id 로 올립니다.
- **파일 경로**: `images: ["dg99/a.png"]` 와 `["cto/dg99/a.png"]` 를 같은 파일로 읽습니다. 한글 · 빈칸이 든 이름, `{src, label}` 모양도 됩니다.
- 저장소에 없는 파일은 「저장소에 없는 파일 N개」 한 줄로 모읍니다.

## 올리는 순서 (사장님께 여쭌 뒤 — 이번 회차에서는 하나도 하지 않음)

프로젝트 `yourthoughts-5138d` · 호스팅 사이트 `kahnco-cto`(https://kahnco-cto.web.app) · 맞춤 도메인 `cto.kahnco.me`.
명령은 리포 루트에서 칩니다. `<계정>` 은 프로젝트 소유 IAM 계정입니다.

| 순서 | 할 일 | 누가 |
| --- | --- | --- |
| 1 | board.kahnco.me 에서 가입 · 이메일 인증, 승인된 도메인 추가(권장) | 사장님 ①② |
| 2 | 사이트 만들기 | CTO C1 |
| 3 | 지금 규칙 받아 두기 → 합친 규칙 올리기 | CTO C2 |
| 4 | 허락 명단 두 줄 | CTO C3 |
| 5 | 저장소 CORS | CTO C4 |
| 6 | 자료 · 파일 옮기기 | CTO C5 |
| 7 | 빌드 → 호스팅(먼저 `kahnco-cto.web.app`) → 사장님이 열어 봄 | CTO C6 · 사장님 |
| 8 | 맞춤 도메인 `cto.kahnco.me`(DNS) | 사장님 ③ |

### 사장님이 콘솔에서 하실 것

- **① 계정** — 허락 명단에 넣을 이메일로 board.kahnco.me 에서 가입하고 메일의 인증 링크를 누릅니다(이미 했으면 그대로). 콘솔에서 켤 로그인 방법은 없습니다 — 고객 현황판이 쓰는 「이메일/비밀번호」를 함께 씁니다.
- **② 승인된 도메인(권장)** — Authentication → 설정 → 승인된 도메인에 `kahnco-cto.web.app`, `cto.kahnco.me` 추가. 재설정 · 인증 메일의 링크를 처리한 뒤 보고판으로 돌아오는 버튼에 쓰입니다. 빠져도 로그인은 되고 메일도 갑니다(돌아오는 버튼만 없음). 되돌리기: 목록에서 빼기.
- **③ DNS(가비아, `kahnco.me` 의 DNS 관리)** — 호스팅 → `kahnco-cto` → 맞춤 도메인 추가 → `cto.kahnco.me`. 콘솔이 보여 주는 값을 넣습니다. 보통은:
  - **CNAME** — 호스트 `cto`, 값 `kahnco-cto.web.app.`(끝에 점). 콘솔이 A 레코드 `199.36.158.100` 을 보여 주면 그것을 넣습니다.
  - **TXT** — 호스트 `cto`, 값 `hosting-site=kahnco-cto`(소유 확인용, 콘솔이 보여 줄 때만). TTL 600.
  - 되돌리기: 가비아에서 그 두 줄 삭제, 콘솔에서 맞춤 도메인 삭제.

### CTO 가 칠 명령

**C1. 사이트 만들기**
```bash
firebase hosting:sites:create kahnco-cto --project yourthoughts-5138d
```
되돌리기: `firebase hosting:sites:delete kahnco-cto --project yourthoughts-5138d`

**C2. 규칙** — 먼저 지금 올라가 있는 규칙이 `board/*.rules` 와 같은지 봅니다(다르면 멈추고 여쭙니다 — 합친 규칙이 지금 것을 덮어씁니다).
```bash
# 지금 규칙 받아 두기(되돌리기용): Firebase 콘솔 → Firestore/Storage → 규칙 → 지금 버전을 복사해 /tmp/live.firestore.rules · /tmp/live.storage.rules 로 저장
diff /tmp/live.firestore.rules board/firestore.rules && diff /tmp/live.storage.rules board/storage.rules
node cto-board/scripts/merge-rules.ts --check
firebase deploy --config cto-board/firebase.json --project yourthoughts-5138d --only firestore:rules,storage
```
- Storage 규칙이 Firestore(`cto_readers`)를 읽으므로 `roles/firebaserules.firestoreServiceAgent` 가 필요합니다. 고객 현황판을 올릴 때 이미 주었다면 그대로 됩니다(고객 현황판 README 「실제로 올리기」 2번).
- 되돌리기: `firebase deploy --config board/firebase.json --project yourthoughts-5138d --only firestore:rules,storage` — 고객 현황판 규칙만 다시 올라갑니다(CTO 쪽은 전부 막힘, 고객 쪽은 이전과 같음).

**C3. 허락 명단** — 브리프의 허락 이메일 두 개를 **소문자로** 넣습니다.
```bash
export CTOBOARD_ACCOUNT=<계정>
python3 -I cto-board/tools/ctoboard.py set cto_readers/<허락 이메일 1> - <<< '{}'
python3 -I cto-board/tools/ctoboard.py set cto_readers/<허락 이메일 2> - <<< '{}'
```
되돌리기(한 사람 빼기): Firebase 콘솔 → Firestore → `cto_readers` 에서 그 문서 삭제.

**C4. 저장소 CORS**(자료 펼쳐 보기가 HTML 을 `fetch` 로 받으므로 필요. 그림 · 영상 태그는 CORS 없이 뜸)
```bash
gcloud storage buckets describe gs://yourthoughts-5138d.firebasestorage.app --format="default(cors_config)" --project yourthoughts-5138d --account <계정>   # 지금 값 확인
gcloud storage buckets update gs://yourthoughts-5138d.firebasestorage.app --cors-file=cto-board/storage.cors.json --project yourthoughts-5138d --account <계정>
```
이 파일 하나가 고객 현황판과 CTO 보고판 둘 다의 정본입니다(고객 현황판 문서의 CORS 명령도 같은 파일). 되돌리기: `--clear-cors` 후 이전 값을 이 파일에서 다시 적용.

**C5. 자료 · 파일 옮기기** — 내보낸 뒤 사장님이 옛 보고판에서 더 답하셨으면 먼저 다시 내보냅니다(답은 내보낸 때의 것).
```bash
python3 -I cto-board/tools/import_export.py docs  --prod
python3 -I cto-board/tools/import_export.py plan  --out /tmp/cto-plan.json
python3 -I cto-board/tools/import_export.py media --prod --plan /tmp/cto-plan.json   # 267개 · 약 153MiB
python3 -I cto-board/tools/ctoboard.py status --running
```
되돌리기: `firebase firestore:delete cto_items --recursive -y --project yourthoughts-5138d`(cto_entries · cto_answers · cto_meta 도 같은 식), `gcloud storage rm -r gs://yourthoughts-5138d.firebasestorage.app/cto/ --account <계정>`.

**C6. 빌드 · 호스팅**
```bash
cp cto-board/.env.production.example cto-board/.env.production.local   # board/.env.production.local 의 같은 네 값을 VITE_CTO_* 로 채운다
yarn build:cto
firebase deploy --config cto-board/firebase.json --project yourthoughts-5138d --only hosting:cto
```
- `--only hosting:cto` 는 사이트 `kahnco-cto` 하나만 올립니다. 사이트 · 블로그 · 고객 현황판 · 규칙은 건드리지 않습니다.
- 확인: `https://kahnco-cto.web.app` 을 허락 계정으로 열어 판이 보이는지, 다른 계정으로 「볼 수 없는 계정입니다」만 보이는지, 그림 · 영상 · 자료 펼쳐 보기, 답 저장 → `ctoboard.py list cto_answers --where seenByCto=false` 에 나오는지.
- 되돌리기: `firebase hosting:disable --site kahnco-cto --project yourthoughts-5138d`(사이트를 내림) 또는 콘솔 → 호스팅 → 출시 기록에서 이전 버전으로.

## 확인하지 못한 것 (실제 프로젝트에서 처음 보게 될 것)

- 실제 서버에서의 로그인 · 재설정 · 인증 메일. CSP 아래의 로그인 · 재설정 요청 · 판 읽기는 `e2e/csp.spec.ts` 가 에뮬레이터로 봤고, 저장소 그림 · 영상은 CSP 아래에서 보지 않았습니다.
- 메일의 링크는 프로젝트 전체 설정(「작업 URL」)을 따릅니다. 고객 현황판 쪽에서 그것을 `board.kahnco.me/reset` 으로 바꾸면 여기서 보낸 재설정 · 인증 메일도 고객 현황판 화면에서 열립니다(처리는 되고, 끝나면 `cto.kahnco.me` 를 직접 엽니다).
- 운영 저장소에서 `getDownloadURL` 이 GCS JSON API 로 올린 파일(토큰 메타데이터 붙임)에 주소를 주는지 — 에뮬레이터에서는 됨.
- `ctoboard.py` 의 운영 쪽(gcloud 토큰, `x-goog-user-project`, GCS 올리기). 에뮬레이터에서만 돌렸습니다.
- 내려받기 주소(`...&token=`)는 주소를 아는 사람이면 규칙 없이 받을 수 있는 주소입니다(Firebase 의 보통 방식). 화면 밖으로 주소가 새지 않는 한 문제는 없지만, 더 잠그려면 나중에 `getBlob`(매번 규칙 확인) 방식으로 바꿀 수 있습니다 — 영상은 통째로 받게 되는 대가가 있습니다.
