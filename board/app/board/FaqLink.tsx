/** 「자주 묻는 질문」의 한 질문으로 내려가는 링크. 내려가기 전에 접힌 목록과 그 답을 펼치고, 초점도 그 질문으로 옮긴다. */
export function FaqLink({ id, q }: { id: string; q: string }) {
  const open = () => {
    const entry = document.getElementById(id);
    if (!(entry instanceof HTMLDetailsElement)) return;
    for (let el: Element | null = entry; el; el = el.parentElement?.closest("details") ?? null) (el as HTMLDetailsElement).open = true;
    // 내려가는 것은 브라우저가 한다(#주소). 「뒤로」를 누르면 읽던 단계로 돌아온다.
    requestAnimationFrame(() => entry.querySelector("summary")?.focus({ preventScroll: true }));
  };
  return (
    <a className="lk" href={`#${id}`} onClick={open}>
      자주 묻는 질문 「{q}」 보기
    </a>
  );
}
