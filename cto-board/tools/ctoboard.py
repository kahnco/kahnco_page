#!/usr/bin/env python3
"""CTO 보고판 쓰기 도구 — CTO 가 MCP 대신 쓰는 명령줄 도구.

Firestore · Storage REST 를 IAM 계정의 접근 토큰으로 부른다(보안 규칙 밖에서 쓴다).
프로젝트는 yourthoughts-5138d 로 고정. 닿을 수 있는 곳은 cto_ 로 시작하는 컬렉션과 저장소의 cto/ 아래뿐이다.

    ctoboard.py get <path>
    ctoboard.py list <collection> [--where seenByCto=false] [--order -savedAt] [--limit N]
    ctoboard.py set   <path> <json 파일 또는 -> [--if-version <updateTime>] [--look]
    ctoboard.py merge <path> <json 파일 또는 -> [--if-version <updateTime>] [--look]
    ctoboard.py upload <로컬 파일> <cto/ 아래 경로>
    ctoboard.py status --running "일 하나" "일 둘" ...

cto_items 를 set · merge 할 때 ts(날짜)가 없으면 지금 시각을 넣는다. merge 는 판에 이미 ts 가 있으면 그것을 그대로 둔다.
--look 을 주면 lookAt 도 지금으로 — 화면의 「볼 것」에 올라간다. 사장님이 본 시각은 cto_seen/<항목 id> 의 at 이다.

결과는 JSON 한 줄씩(표준 출력). 실패는 JSON 한 줄(표준 오류)과 종료 코드 1. 토큰은 어디에도 찍지 않는다.

인증: gcloud auth print-access-token --account=$CTOBOARD_ACCOUNT  (계정 이름은 리포에 적지 않는다 — cto-board/README.md)
에뮬레이터: --emulator 를 주면 cto-board/firebase.json 의 포트 · demo-kahnco-cto 프로젝트에만 닿는다(토큰 대신 owner).
"""
from __future__ import annotations

import argparse
import datetime as _dt
import json
import mimetypes
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

PROJECT = "yourthoughts-5138d"
DEFAULT_BUCKET = "yourthoughts-5138d.firebasestorage.app"
EMU_PROJECT = "demo-kahnco-cto"
EMU_BUCKET = "demo-kahnco-cto.appspot.com"
HERE = Path(__file__).resolve().parent
COLL_RE = re.compile(r"^cto_[a-z_]+$")
ID_RE = re.compile(r"^[^/\s]{1,200}$")
LOOPBACK = {"127.0.0.1", "localhost", "::1"}


class ToolError(Exception):
    pass


# ---------- Firestore 값 ↔ JSON ----------

def to_value(v):
    if v is None:
        return {"nullValue": None}
    if isinstance(v, bool):
        return {"booleanValue": v}
    if isinstance(v, int):
        return {"integerValue": str(v)}
    if isinstance(v, float):
        return {"doubleValue": v}
    if isinstance(v, str):
        return {"stringValue": v}
    if isinstance(v, list):
        return {"arrayValue": {"values": [to_value(x) for x in v]}}
    if isinstance(v, dict):
        return {"mapValue": {"fields": {str(k): to_value(x) for k, x in v.items()}}}
    raise ToolError(f"JSON 으로 옮길 수 없는 값: {type(v).__name__}")


def from_value(v):
    (kind, x), = v.items()
    if kind == "nullValue":
        return None
    if kind == "booleanValue":
        return bool(x)
    if kind == "integerValue":
        return int(x)
    if kind == "doubleValue":
        return float(x)
    if kind in ("stringValue", "timestampValue", "referenceValue", "bytesValue"):
        return x
    if kind == "arrayValue":
        return [from_value(y) for y in x.get("values", [])]
    if kind == "mapValue":
        return {k: from_value(y) for k, y in x.get("fields", {}).items()}
    if kind == "geoPointValue":
        return x
    raise ToolError(f"모르는 Firestore 값: {kind}")


def to_fields(d: dict) -> dict:
    if not isinstance(d, dict):
        raise ToolError("문서 내용은 JSON 객체여야 합니다")
    return {str(k): to_value(v) for k, v in d.items()}


def field_path(k: str) -> str:
    return k if re.match(r"^[A-Za-z_][A-Za-z_0-9]*$", k) else "`" + k.replace("\\", "\\\\").replace("`", "\\`") + "`"


def check_doc_path(path: str) -> list[str]:
    parts = path.strip("/").split("/")
    if len(parts) % 2 or not parts or not COLL_RE.match(parts[0]) or not all(ID_RE.match(p) for p in parts):
        raise ToolError(f"문서 경로는 cto_<이름>/<문서> 모양이어야 합니다: {path}")
    return parts


def check_coll(coll: str) -> str:
    if not COLL_RE.match(coll):
        raise ToolError(f"컬렉션은 cto_ 로 시작해야 합니다: {coll}")
    return coll


def check_object_path(p: str) -> str:
    if not p.startswith("cto/") or ".." in p.split("/") or p.endswith("/") or "//" in p:
        raise ToolError(f"저장소 경로는 cto/ 아래여야 합니다: {p}")
    return p


# ---------- 연결 ----------

class Client:
    def __init__(self, emulator: bool = False, account: str | None = None, bucket: str | None = None):
        self.emulator = emulator
        if emulator:
            emu = json.loads((HERE.parent / "firebase.json").read_text())["emulators"]
            for k in ("firestore", "storage"):
                if emu[k]["host"] not in LOOPBACK:
                    raise ToolError("에뮬레이터 주소가 이 컴퓨터가 아닙니다")
            self.project = EMU_PROJECT
            self.fs_base = f"http://{emu['firestore']['host']}:{emu['firestore']['port']}"
            self.st_base = f"http://{emu['storage']['host']}:{emu['storage']['port']}"
            self.bucket = EMU_BUCKET
            self._token = "owner"
        else:
            self.project = PROJECT
            self.fs_base = "https://firestore.googleapis.com"
            self.st_base = "https://storage.googleapis.com"
            self.bucket = bucket or os.environ.get("CTOBOARD_BUCKET") or DEFAULT_BUCKET
            self.account = account or os.environ.get("CTOBOARD_ACCOUNT")
            if not self.account:
                raise ToolError("CTOBOARD_ACCOUNT(gcloud 계정)를 정해 주세요 — cto-board/README.md 의 「CTO 쓰기 도구」")
            self._token = None
        self.root = f"projects/{self.project}/databases/(default)/documents"

    def token(self) -> str:
        if self._token is None:
            r = subprocess.run(["gcloud", "auth", "print-access-token", f"--account={self.account}"],
                               capture_output=True, text=True)
            if r.returncode != 0 or not r.stdout.strip():
                raise ToolError("gcloud 접근 토큰을 받지 못했습니다(재인증이 필요할 수 있습니다): " + r.stderr.strip()[-300:])
            self._token = r.stdout.strip()
        return self._token

    def call(self, method: str, url: str, body=None, raw: bytes | None = None, ctype: str | None = None):
        headers = {"Authorization": f"Bearer {self.token()}"}
        if not self.emulator:
            headers["x-goog-user-project"] = self.project
        data = None
        if raw is not None:
            data = raw
            headers["Content-Type"] = ctype or "application/octet-stream"
        elif body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=600) as res:
                txt = res.read().decode() or "{}"
                return res.status, json.loads(txt)
        except urllib.error.HTTPError as e:
            txt = e.read().decode(errors="replace")
            try:
                msg = json.loads(txt).get("error", {})
                msg = msg.get("message", txt) if isinstance(msg, dict) else str(msg)
            except ValueError:
                msg = txt
            return e.code, {"__error__": msg[:500]}

    # ----- Firestore -----
    def doc_url(self, path: str) -> str:
        parts = check_doc_path(path)
        return f"{self.fs_base}/v1/{self.root}/" + "/".join(urllib.parse.quote(p, safe="") for p in parts)

    @staticmethod
    def out(d: dict) -> dict:
        path = d["name"].split("/documents/", 1)[1]
        return {"path": path, "updateTime": d.get("updateTime"), "data": {k: from_value(v) for k, v in d.get("fields", {}).items()}}

    def get(self, path: str) -> dict | None:
        code, j = self.call("GET", self.doc_url(path))
        if code == 404:
            return None
        if code != 200:
            raise ToolError(f"get {path}: {code} {j.get('__error__')}")
        return self.out(j)

    def write(self, path: str, data: dict, merge: bool, if_version: str | None = None) -> dict:
        # 사전 조건은 commit 본문(currentDocument)에 싣는다. 주소 뒤 ?currentDocument.updateTime= 은 에뮬레이터가 읽지 못한다(실측).
        check_doc_path(path)
        w: dict = {"update": {"name": f"{self.root}/{path.strip('/')}", "fields": to_fields(data)}}
        if merge:
            if not data:
                raise ToolError("merge 할 내용이 비었습니다")
            w["updateMask"] = {"fieldPaths": [field_path(k) for k in data]}
        if if_version:
            w["currentDocument"] = {"updateTime": if_version}
        code, j = self.call("POST", f"{self.fs_base}/v1/projects/{self.project}/databases/(default)/documents:commit", {"writes": [w]})
        if code != 200:
            hint = " (다른 쪽이 먼저 고쳤습니다 — get 으로 다시 읽으세요)" if code in (400, 409, 412) and if_version else ""
            raise ToolError(f"{'merge' if merge else 'set'} {path}: {code} {j.get('__error__')}{hint}")
        return self.get(path) or {"path": path}

    def commit_set(self, docs: list[tuple[str, dict]]) -> int:
        """여러 문서를 통째로 쓴다(옮기기용). 한 번에 200개씩."""
        n = 0
        for i in range(0, len(docs), 200):
            writes = [{"update": {"name": f"{self.root}/{p}", "fields": to_fields(d)}} for p, d in docs[i:i + 200]]
            for p, _ in docs[i:i + 200]:
                check_doc_path(p)
            code, j = self.call("POST", f"{self.fs_base}/v1/projects/{self.project}/databases/(default)/documents:commit", {"writes": writes})
            if code != 200:
                raise ToolError(f"commit: {code} {j.get('__error__')}")
            n += len(writes)
        return n

    def query(self, coll: str, where: tuple[str, object] | None, order: str | None, limit: int | None) -> list[dict]:
        check_coll(coll)
        sq: dict = {"from": [{"collectionId": coll}]}
        desc = bool(order and order.startswith("-"))
        ofield = order.lstrip("-") if order else None
        if where:
            sq["where"] = {"fieldFilter": {"field": {"fieldPath": field_path(where[0])}, "op": "EQUAL", "value": to_value(where[1])}}
        # 같은 필드면 서버에서 정렬한다. 다른 필드로 거르고 정렬하면 복합 색인이 필요하므로 여기서 정렬한다(판은 수백 건).
        server_order = ofield and (not where or where[0] == ofield)
        if server_order:
            sq["orderBy"] = [{"field": {"fieldPath": field_path(ofield)}, "direction": "DESCENDING" if desc else "ASCENDING"}]
            if limit:
                sq["limit"] = limit
        elif limit and not ofield:
            sq["limit"] = limit
        code, j = self.call("POST", f"{self.fs_base}/v1/{self.root}:runQuery", {"structuredQuery": sq})
        if code != 200:
            raise ToolError(f"list {coll}: {code} {(j if isinstance(j, dict) else {}).get('__error__')}")
        docs = [self.out(r["document"]) for r in j if "document" in r]
        if ofield and not server_order:
            have = sorted((d for d in docs if d["data"].get(ofield) is not None),
                          key=lambda d: str(d["data"][ofield]), reverse=desc)
            docs = have + [d for d in docs if d["data"].get(ofield) is None]  # 그 필드가 없는 문서는 맨 뒤
            if limit:
                docs = docs[:limit]
        return docs

    # ----- Storage -----
    def upload(self, local: str, dest: str) -> dict:
        check_object_path(dest)
        p = Path(local)
        if not p.is_file():
            raise ToolError(f"파일이 없습니다: {local}")
        ctype = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        if ctype.startswith("text/"):
            ctype += "; charset=utf-8"
        meta = {"name": dest, "contentType": ctype, "metadata": {"firebaseStorageDownloadTokens": str(uuid.uuid4())}}
        boundary = "ctoboard-" + uuid.uuid4().hex
        body = (f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(meta)}\r\n"
                f"--{boundary}\r\nContent-Type: {ctype}\r\n\r\n").encode() + p.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
        url = f"{self.st_base}/upload/storage/v1/b/{urllib.parse.quote(self.bucket, safe='')}/o?uploadType=multipart"
        code, j = self.call("POST", url, raw=body, ctype=f"multipart/related; boundary={boundary}")
        if code not in (200, 201):
            raise ToolError(f"upload {dest}: {code} {j.get('__error__')}")
        return {"uploaded": dest, "bytes": p.stat().st_size, "contentType": ctype}


# ---------- 명령 ----------

def read_json(src: str) -> dict:
    txt = sys.stdin.read() if src == "-" else Path(src).read_text(encoding="utf-8")
    d = json.loads(txt)
    if not isinstance(d, dict):
        raise ToolError("JSON 객체를 주세요")
    return d


def parse_where(s: str) -> tuple[str, object]:
    if "=" not in s:
        raise ToolError("--where 는 필드=값 모양입니다(예: seenByCto=false)")
    k, v = s.split("=", 1)
    try:
        val = json.loads(v)
    except ValueError:
        val = v
    return k, val


def emit(o) -> None:
    print(json.dumps(o, ensure_ascii=False))


def now_iso() -> str:
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def stamp(path: str, data: dict, current: dict | None, look: bool, now: str) -> dict:
    """cto_items 에 날짜가 빠진 채 올라가지 않게 한다. current 는 merge 할 때 판에 있는 문서의 내용(set 이면 None)."""
    if not path.strip("/").startswith("cto_items/"):
        if look:
            raise ToolError("--look 은 cto_items 에만 씁니다")
        return data
    out = dict(data)
    if not out.get("ts"):
        out.pop("ts", None)  # 빈 ts 로 판의 날짜를 지우지 않는다
        if not (current or {}).get("ts"):
            out["ts"] = now
    if look:
        out["lookAt"] = now
    return out


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="ctoboard.py", description="CTO 보고판 쓰기 도구")
    ap.add_argument("--emulator", action="store_true", help="로컬 에뮬레이터(cto-board/firebase.json)에만")
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("get"); g.add_argument("path")
    ls = sub.add_parser("list"); ls.add_argument("collection"); ls.add_argument("--where"); ls.add_argument("--order"); ls.add_argument("--limit", type=int)
    for name in ("set", "merge"):
        s = sub.add_parser(name); s.add_argument("path"); s.add_argument("src", help="JSON 파일 또는 - (표준 입력)"); s.add_argument("--if-version", dest="if_version")
        s.add_argument("--look", action="store_true", help="볼 것으로 올린다(lookAt = 지금)")
    u = sub.add_parser("upload"); u.add_argument("local"); u.add_argument("dest")
    st = sub.add_parser("status"); st.add_argument("--running", nargs="*", default=None, help="지금 도는 일(없으면 비움)")
    st.add_argument("--last-check", dest="last_check", help="기본값은 지금")
    return ap


def fix_order(argv: list[str]) -> list[str]:
    """--order -savedAt 을 --order=-savedAt 으로(argparse 는 - 로 시작하는 값을 옵션으로 본다)."""
    out, i = [], 0
    while i < len(argv):
        if argv[i] == "--order" and i + 1 < len(argv):
            out.append("--order=" + argv[i + 1]); i += 2
        else:
            out.append(argv[i]); i += 1
    return out


def main(argv: list[str] | None = None) -> int:
    a = build_parser().parse_args(fix_order(sys.argv[1:] if argv is None else argv))
    try:
        c = Client(emulator=a.emulator)
        if a.cmd == "get":
            d = c.get(a.path)
            emit(d if d else {"path": a.path, "missing": True})
            return 0 if d else 1
        if a.cmd == "list":
            for d in c.query(a.collection, parse_where(a.where) if a.where else None, a.order, a.limit):
                emit(d)
            return 0
        if a.cmd in ("set", "merge"):
            data, merge, is_item = read_json(a.src), a.cmd == "merge", a.path.strip("/").startswith("cto_items/")
            current = (c.get(a.path) or {}).get("data") if merge and is_item and not data.get("ts") else None
            emit(c.write(a.path, stamp(a.path, data, current, a.look, now_iso()), merge=merge, if_version=a.if_version))
            return 0
        if a.cmd == "upload":
            emit(c.upload(a.local, a.dest))
            return 0
        if a.cmd == "status":
            data: dict = {"lastCheck": a.last_check or now_iso()}
            if a.running is not None:
                data["running"] = a.running
            emit(c.write("cto_meta/status", data, merge=True))
            return 0
    except ToolError as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 2


if __name__ == "__main__":
    sys.exit(main())
