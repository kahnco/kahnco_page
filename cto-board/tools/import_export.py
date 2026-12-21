#!/usr/bin/env python3
"""옛 보고판(claude.ai 아티팩트)에서 내보낸 자료를 CTO 보고판(cto_*)으로 옮긴다.

    import_export.py plan  [--export DIR] [--out plan.json]     파일 찾기: 올릴 목록 · 못 찾은 목록 · 크기 합계
    import_export.py docs  --emulator [--export DIR]            data.json → cto_items · cto_entries · cto_answers
    import_export.py media --emulator --plan plan.json [--limit N]   찾은 파일을 cto/<경로> 로 올리기

이번 회차는 에뮬레이터에만 돌린다(--emulator 없이는 docs · media 가 멈춘다). 실제 프로젝트로 옮기는 것은
사장님께 여쭌 뒤 CTO 가 --prod 로 돌린다(cto-board/README.md 의 「올리는 순서」).

파일 찾기 규칙: media-paths.txt 의 경로(예: dg31/kr.mp4)와 **경로 전체가 같은** 파일을
~/IdeaProjects/cto/board 와 ~/IdeaProjects/cto/reports 아래 어느 깊이에서든 찾는다(예: board/up/dg31/kr.mp4).
이름만 같은 파일(다른 폴더의 after.png 등)은 쓰지 않는다. 여럿이면 얕은 것 → board 쪽 → 사전순.
찾은 「자료 펼쳐 보기」 HTML 안에서 상대 경로로 부르는 그림 · 영상도 같은 규칙으로 찾아 목록에 넣는다.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ctoboard import Client, ToolError, emit  # noqa: E402

CTO = Path.home() / "IdeaProjects" / "cto"
DEFAULT_EXPORT = CTO / "board-export-1222"
ROOTS = [CTO / "board", CTO / "reports"]
INNER_RE = re.compile(r"""(?:src|poster)\s*=\s*["']([\w][\w\-.]*(?:/[\w\-.]+)*\.(?:png|jpe?g|webp|gif|mp4))["']""", re.I)


def index_roots() -> dict[str, list[Path]]:
    idx: dict[str, list[Path]] = defaultdict(list)
    for r in ROOTS:
        if r.is_dir():
            for f in r.rglob("*"):
                if f.is_file() and not any(part.startswith(".") for part in f.relative_to(r).parts):
                    idx[f.name].append(f)
    return idx


def find(rel: str, idx: dict[str, list[Path]]) -> Path | None:
    want = tuple(Path(rel).parts)
    cands = []
    for f in idx.get(Path(rel).name, []):
        for ri, r in enumerate(ROOTS):
            try:
                parts = f.relative_to(r).parts
            except ValueError:
                continue
            if parts[-len(want):] == want:
                cands.append((len(parts), ri, str(f), f))
    return min(cands)[3] if cands else None


def plan(export: Path) -> dict:
    paths = [l.strip() for l in (export / "media-paths.txt").read_text().splitlines() if l.strip()]
    idx = index_roots()
    found, missing, seen = [], [], set()

    def add(rel: str, why: str):
        if rel in seen:
            return
        seen.add(rel)
        f = find(rel, idx)
        if f:
            found.append({"path": rel, "local": str(f), "bytes": f.stat().st_size, "from": why})
        else:
            missing.append({"path": rel, "from": why})

    for p in paths:
        add(p, "media-paths")
    # 「자료 링크」의 상대 경로(예: dg38/report.html)는 media-paths.txt 에 없다. data.json 에서 따로 모은다.
    data = json.loads((export / "data.json").read_text())
    for coll in ("items", "entries"):
        for doc in data.get(coll, {}).values():
            for l in doc.get("links") or []:
                u = (l or {}).get("url", "")
                if isinstance(u, str) and re.match(r"^[\w][\w\-./]*$", u) and ".." not in u.split("/"):
                    add(u, "link")
    # 자료 펼쳐 보기 HTML 안의 그림 · 영상(화면이 「HTML 폴더/상대 경로」로 부른다)
    for item in list(found):
        if item["path"].endswith(".html"):
            base = item["path"].rsplit("/", 1)[0] + "/" if "/" in item["path"] else ""
            for m in INNER_RE.finditer(Path(item["local"]).read_text(errors="replace")):
                add(base + m.group(1), "embed:" + item["path"])
    listed = [x for x in found if x["from"] == "media-paths"]
    return {
        "summary": {
            "listed": len(paths),
            "listedFound": len(listed),
            "listedMissing": sum(1 for x in missing if x["from"] == "media-paths"),
            "linkFound": sum(1 for x in found if x["from"] == "link"),
            "linkMissing": sum(1 for x in missing if x["from"] == "link"),
            "embedInnerFound": sum(1 for x in found if x["from"].startswith("embed:")),
            "embedInnerMissing": sum(1 for x in missing if x["from"].startswith("embed:")),
            "uploadFiles": len(found),
            "uploadBytes": sum(x["bytes"] for x in found),
        },
        "found": found,
        "missing": missing,
    }


def load_export(export: Path) -> dict:
    d = json.loads((export / "data.json").read_text())
    for k in ("items", "entries", "answers"):
        if not isinstance(d.get(k), dict):
            raise ToolError(f"data.json 에 {k} 가 없습니다")
    return d


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="import_export.py")
    ap.add_argument("cmd", choices=["plan", "docs", "media"])
    ap.add_argument("--export", type=Path, default=DEFAULT_EXPORT)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--plan", type=Path)
    ap.add_argument("--limit", type=int)
    ap.add_argument("--emulator", action="store_true")
    ap.add_argument("--prod", action="store_true", help="실제 프로젝트(사장님 허락 뒤에만)")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "plan":
            p = plan(a.export)
            if a.out:
                a.out.write_text(json.dumps(p, ensure_ascii=False, indent=1))
            emit(p["summary"])
            return 0
        if a.emulator == a.prod:
            raise ToolError("--emulator 또는 --prod 중 하나를 꼭 주세요(이번 회차는 --emulator 만)")
        c = Client(emulator=a.emulator)
        if a.cmd == "docs":
            d = load_export(a.export)
            docs = [(f"cto_items/{k}", v) for k, v in d["items"].items()]
            docs += [(f"cto_entries/{k}", v) for k, v in d["entries"].items()]
            docs += [(f"cto_answers/{k}", v) for k, v in d["answers"].items()]
            n = c.commit_set(docs)
            emit({"written": n, "items": len(d["items"]), "entries": len(d["entries"]), "answers": len(d["answers"])})
            return 0
        if a.cmd == "media":
            if not a.plan:
                raise ToolError("--plan <plan.json> 을 주세요(plan 으로 만든 것)")
            p = json.loads(a.plan.read_text())
            todo = p["found"][: a.limit] if a.limit else p["found"]
            done = total = 0
            for x in todo:
                c.upload(x["local"], "cto/" + x["path"])
                done += 1
                total += x["bytes"]
            emit({"uploaded": done, "bytes": total})
            return 0
    except ToolError as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
