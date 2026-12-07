# 고객 현황판 — 1단계: 규칙과 시험

고객이 이메일로 로그인해 자기 프로젝트의 진행 상황을 보는 현황판의 첫 조각입니다.
이 폴더에는 **잠금 규칙, 자료 구조, 규칙 시험**만 있습니다. 화면은 아직 없습니다.

실제 Firebase 프로젝트에는 아무것도 올리지 않았습니다. 시험은 전부 내 컴퓨터의 에뮬레이터에서 돕니다.

## 잠금 규칙 한 문장

로그인한 사람의 고유 번호가 그 프로젝트의 「볼 수 있는 사람」 목록(`memberUids`)에 있고,
그 사람이 살아 있는 등록자이며 프로젝트와 같은 고객사일 때만, 서버가 그 프로젝트의 글 · 그림 · 영상을 내어 준다.

여기서 허용하지 않은 것은 전부 거절됩니다. 고객이 쓸 수 있는 것은 답 만들기와 열람 기록 만들기 둘뿐입니다.

## 파일

| 파일 | 내용 |
| --- | --- |
| `firestore.rules` | 글과 기록의 규칙. 기본 DB 전체를 다스립니다 |
| `storage.rules` | 그림 · 영상 파일의 규칙 |
| `model.ts` | 자료 구조의 TypeScript 형과 컬렉션 이름 |
| `firebase.json` | 현황판 전용 Firebase 설정(규칙 위치, 에뮬레이터 포트, 나중에 쓸 호스팅 대상 `board`) |
| `tests/` | 규칙 시험 47개 |
| `vitest.config.ts`, `tsconfig.json` | 시험 전용 설정 |

### 왜 설정 파일을 따로 두었나

리포 루트의 `firebase.json` 은 **한 글자도 바꾸지 않았습니다.** 루트 설정에 규칙을 넣으면,
사이트를 배포하려고 루트에서 `firebase deploy` 를 치는 순간 규칙까지 실제 프로젝트에 올라갈 수 있습니다.
현황판 설정을 `board/firebase.json` 에 따로 두면 사이트 배포와 현황판 배포가 서로 닿지 않습니다.
이 폴더에는 `.firebaserc` 를 일부러 두지 않았습니다. 그래서 여기서 치는 명령은 `--project` 를 적지 않으면 어느 프로젝트에도 닿지 않습니다.

## 자료 구조

예전 수집기 자료와 섞이지 않도록 최상위 이름은 모두 `board` 로 시작합니다.

```
boardClients/{clientId}                    고객사. 화면 쪽에서는 읽지 못함
  name, active, createdAt

boardPeople/{uid}                          사람. 문서 번호 = 로그인 계정의 고유 번호. 자기 문서만 읽음
  email(소문자), name, clientId, active, createdAt

boardProjects/{projectId}                  프로젝트. 번호는 무작위 20자
  clientId, title, state, headline, week, weeksTotal,
  askOpen, updatedAt, deliveredAt, memberUids[]

boardProjects/{projectId}/items/{itemId}   한 일 · 하는 중 · 확인해 주실 것 · 남은 일
  kind("done"|"doing"|"ask"|"todo"), title, body, when, order, mediaIds[],
  before, after, (ask 만) why, options[], due

boardProjects/{projectId}/answers/{id}     답. 고객이 만들기만 함. 고치기 · 지우기 불가
  itemId, choice, memo, byUid, byEmail, byName, at(서버 시각)

boardProjects/{projectId}/media/{mediaId}  그림 · 영상 정보
  path, type, w, h, caption, seconds

boardProjects/{projectId}/events/{id}      열람 기록. 고객이 만들기만 함. 고객은 읽지 못함
  type("view"|"media"), byUid, at(서버 시각)

Storage: boardProjects/{projectId}/media/{파일}
```

## 규칙이 하는 일

- **멤버 확인** — 프로젝트 문서의 `memberUids` 에 내 번호가 있고, 내 `boardPeople` 문서가 `active` 이며, 내 `clientId` 가 프로젝트의 `clientId` 와 같아야 합니다. 셋 가운데 하나라도 아니면 거절됩니다.
- **접근 끊기** — `memberUids` 에서 빼거나 사람 문서의 `active` 를 끄면, 이미 로그인된 상태여도 다음 요청부터 거절됩니다.
- **프로젝트 목록** — 「`memberUids` 에 내 번호」와 「`clientId` 가 내 고객사」 두 조건을 모두 단 질의만 통과합니다. 조건이 없거나 하나뿐이거나 남의 값이면 거절됩니다. 화면은 먼저 자기 사람 문서를 읽어 `clientId` 를 알아낸 뒤 목록을 묻습니다.
- **컬렉션 그룹 질의** — 여러 프로젝트의 항목 · 답을 한 번에 읽는 질의는 맞는 규칙이 없어 전부 거절됩니다.
- **답** — 필드는 7개뿐. `byUid` · `byEmail` · `byName` 은 본인 것이어야 하고(`byEmail` 은 로그인 표의 이메일과도 같아야 함), `at` 은 서버 시각, `itemId` 는 그 프로젝트에 실제로 있는 `ask` 항목이어야 합니다. 답을 바꾸려면 새 답을 하나 더 만듭니다.
- **열람 기록** — 필드는 3개뿐. 자기 번호, 서버 시각, 자기 프로젝트.
- **그림 · 영상** — 파일 하나 받기만 됩니다. 폴더 목록 보기 · 올리기 · 고치기 · 지우기는 거절됩니다.
- **Storage 의 문서 읽기 한도** — Storage 규칙은 한 번 판정에 Firestore 문서를 2개까지, 기본 DB 에서만 읽을 수 있습니다. 여기서는 프로젝트 문서 1개와 내 사람 문서 1개, **정확히 2개**를 읽습니다. 여유가 없으므로 Storage 규칙에 문서를 더 읽는 조건을 붙일 수 없습니다.
- **예전 컬렉션** — `community_keywords`, `news_keywords`, `raw_news`, `raw_posts` 는 화면 쪽에서 누구도 읽고 쓰지 못하게 이름을 적어 막았습니다. 관리자 권한(서버 함수 · 스크립트)은 규칙의 영향을 받지 않습니다.

## 시험 돌리기

필요한 것: Java(에뮬레이터용), Firebase CLI(`firebase --version` 15.5.1 에서 확인), `yarn install`.

```bash
yarn test:rules        # 에뮬레이터를 띄우고 시험 47개를 돌린 뒤 스스로 끕니다
yarn typecheck:rules   # model.ts 와 시험의 형 검사
```

- 에뮬레이터 이름은 `demo-kahnco-board` 입니다. `demo-` 로 시작하는 이름은 실제 프로젝트에 닿지 않습니다.
- 포트는 `board/firebase.json` 에 있습니다(Firestore 8941, Storage 9941, 허브 4941, 로그 4942). 다른 작업과 겹치지 않게 기본값을 피했습니다. Firestore 에뮬레이터는 9150 도 함께 씁니다.
- `yarn test` (사이트 시험)에는 이 시험이 들어가지 않습니다.

시험 묶음

| 번호 | 무엇을 보나 | 파일 |
| --- | --- | --- |
| 1 | 로그인하지 않으면 아무것도 읽지 못함 | `firestore-read.test.ts` |
| 2 | 다른 고객사의 프로젝트를 번호로도, 목록 질의로도, 컬렉션 그룹 질의로도 읽지 못함 | `firestore-read.test.ts` |
| 3 | 자기 프로젝트만 정확히 보임. 둘이면 둘 다. 빠지면 바로 막힘 | `firestore-read.test.ts` |
| 4 | 답은 자기 프로젝트의 질문에 만들기만. 남의 이름 · 지어낸 시각 · 다른 프로젝트 · 그 밖의 쓰기 전부 거절 | `firestore-write.test.ts` |
| 5 | 열람 기록은 자기 번호로, 자기 프로젝트에, 만들기만 | `firestore-write.test.ts` |
| 6 | 그림 · 영상은 멤버만 받음. 공개 읽기 없음. 고객은 올리기 · 지우기 불가 | `storage.test.ts` |
| 7 | 예전 컬렉션과 규칙에 없는 경로는 누구에게나 거절 | `firestore-read.test.ts`, `storage.test.ts` |
| 8 | 조건이 맞지 않는 목록 질의는 거절 | `firestore-read.test.ts` |

규칙을 고칠 때는, 고친 줄을 일부러 풀어 보고 시험이 실패하는지 확인한 뒤 되돌립니다.

## 설계 글과 달라진 점

| 설계 | 지금 | 이유 |
| --- | --- | --- |
| 고객 자료 전용 새 Firebase 프로젝트 | 사이트와 같은 프로젝트 `yourthoughts-5138d` | 사장님 결정. 그 프로젝트의 로그인 기능은 켠 적이 없고 예전 앱은 쓰지 않음 |
| `clients`, `people`, `projects` | `boardClients`, `boardPeople`, `boardProjects` | 같은 DB 에 예전 자료가 있어 이름이 겹치지 않게 함. Storage 경로도 같은 이름 |
| 규칙 파일이 현황판 것뿐 | 규칙이 기본 DB 전체를 다스림. 예전 컬렉션 4개를 이름으로 막음 | 같은 DB 를 쓰므로 |
| 권한의 출처는 `memberUids` 한 곳 | `memberUids` + 사람의 `active` + 고객사 일치 | 설계가 꼽은 가장 현실적인 사고(사람을 엉뚱한 프로젝트에 넣음)를 규칙에서도 한 번 더 막음. 그 대신 목록 질의에 `clientId` 조건이 하나 더 필요하고, Storage 의 문서 읽기 한도 2개를 다 씀 |
| 답 필드 6개(`byUid`, `byName` …) | 7개. `byEmail` 추가 | 누가 답했는지를 이메일로도 남기고, 로그인 표의 이메일과 같은지 규칙이 확인 |
| 답 규칙에 항목 확인 없음 | `itemId` 가 그 프로젝트의 `ask` 항목이어야 함 | 없는 질문이나 끝난 일에 답이 쌓이지 않게 |
| Storage 읽기 허용 | 파일 하나 받기만 허용, 폴더 목록은 거절 | 파일 이름을 훑어볼 길을 없앰 |

## 아직 하지 않은 것

- 로그인 화면, 메일 속 링크 처리, 로그아웃
- 프로젝트 목록 화면, 현황판 화면, 답 보내기 화면
- 관리 스크립트(고객 · 사람 · 프로젝트 추가, 접근 끊기, 판 올리기, 답 읽기, 명단 점검)
- 배포 일체: 규칙 올리기, 호스팅 사이트 만들기, 하위 도메인 연결, 로그인 기능 켜기, 결제 계정 연결
- 실제 서버에서의 시험. 지금 통과한 것은 에뮬레이터뿐입니다
- 미리보기 상태(사장님이 먼저 보고 공개)를 규칙에 반영하는 일. 설계 8장 질문 5가 정해지면 넣습니다

## 배포할 때 사장님이 정하실 것

- **지금 실제 프로젝트에 어떤 Firestore · Storage 규칙이 올라가 있는지는 확인하지 않았습니다.** 이 규칙을 올리면 지금 규칙을 통째로 바꿉니다. 올리기 전에 지금 규칙을 받아 저장해 두고 비교해야 합니다.
- 예전 컬렉션을 화면(웹 · 앱)에서 직접 읽던 것이 남아 있다면 이 규칙을 올린 뒤 읽지 못하게 됩니다. 서버 함수는 영향이 없습니다.
- 기본 Storage 저장소가 아직 없는 것으로 보입니다. 저장소를 만들려면 결제 계정 연결이 필요하고, 어느 지역에 둘지 정해야 합니다(설계 6장).
- 호스팅 대상 `board` 는 설정에 이름만 있습니다. 사이트를 만든 뒤 `firebase target:apply hosting board <사이트 이름>` 으로 이어야 하고, 그때 이 폴더에 `.firebaserc` 가 생깁니다.
- 규칙만으로 막지 못하는 것: 멤버가 자기 프로젝트의 그림에 대해 공개 내려받기 주소(토큰이 붙은 주소)를 만들 수 있는지, 그 주소가 접근을 끊은 뒤에도 열리는지는 **에뮬레이터로 확인하지 못했습니다.** 실제 서버에서 시험해 보고, 열린다면 접근을 끊을 때 토큰도 함께 지우는 것을 관리 스크립트에 넣어야 합니다.
