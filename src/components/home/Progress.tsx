import { BOARD_ITEMS, BOARD_SHOTS, PROGRESS_EXAMPLE_HREF, STEPS } from "../../data/home";
import { BrowserFrame, PhoneFrame } from "../site/DeviceFrame";

// 「이렇게 일합니다」 바로 아래. 진행 순서 여섯 단계 + 현황판 소개(회색 타일).
// 예시 현황판은 React 라우트가 아닌 정적 페이지라 <a> 로 연다(Link 아님).
export default function Progress() {
  return (
    <>
      <section className="proc" id="process">
        <div className="proc-l">
          <h2 className="reveal">
            작업은 이렇게
            <br />
            진행됩니다
          </h2>
          <p className="sub reveal">
            상담부터 인수인계까지 여섯 단계입니다. 새로 시작하는 프로젝트부터 현황판으로 진행 상황을 보여 드립니다.
          </p>
        </div>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li className="reveal" key={s.title}>
              <span className="n tnum">{i + 1}</span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="board" id="board">
        <div className="board-in">
          <h2 className="reveal">진행 상황은 현황판 하나로 보여 드립니다</h2>
          <p className="sub reveal">
            개발자가 쓰는 관리 도구를 배우실 필요가 없습니다. 메일로 받은 링크를 누르면 지금까지 만든 화면과, 정해 주셔야 할
            것이 보입니다. 다른 분은 볼 수 없고, 휴대폰에서도 그대로 보입니다.
          </p>
          <p className="go">
            <a className="lk" href={PROGRESS_EXAMPLE_HREF}>
              예시 현황판 열어 보기
            </a>
          </p>
          <dl className="four">
            {BOARD_ITEMS.map((b) => (
              <div className="reveal" key={b.name}>
                <dt>{b.name}</dt>
                <dd>{b.body}</dd>
              </div>
            ))}
          </dl>
          <p className="cap">예시 프로젝트의 현황판입니다. 가상의 가게이며 실제 고객이 아닙니다.</p>
          <a className="vis" href={PROGRESS_EXAMPLE_HREF} aria-label="예시 현황판 열어 보기">
            <BrowserFrame {...BOARD_SHOTS.browser} />
            <PhoneFrame {...BOARD_SHOTS.phone} />
          </a>
        </div>
      </section>
    </>
  );
}
