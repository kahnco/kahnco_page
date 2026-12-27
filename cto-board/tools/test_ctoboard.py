"""ctoboard.py 단위 시험(네트워크 없음).  python3 -I -m unittest discover -s cto-board/tools"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ctoboard as cb  # noqa: E402


class Values(unittest.TestCase):
    def test_round_trip(self):
        d = {"s": "가", "i": 3, "f": 1.5, "b": False, "n": None, "l": [1, "x", {"k": True}], "m": {"a": [], "b": {}}}
        self.assertEqual({k: cb.from_value(v) for k, v in cb.to_fields(d).items()}, d)

    def test_bool_is_not_int(self):
        self.assertEqual(cb.to_value(True), {"booleanValue": True})

    def test_field_path_quotes_odd_keys(self):
        self.assertEqual(cb.field_path("savedAt"), "savedAt")
        self.assertEqual(cb.field_path("a-b"), "`a-b`")


class Guards(unittest.TestCase):
    def test_only_cto_collections(self):
        cb.check_doc_path("cto_answers/x-1")
        for bad in ("boardPeople/x", "cto_items", "cto_items/a/b", "../x/y", "cto_items/a b"):
            with self.assertRaises(cb.ToolError):
                cb.check_doc_path(bad)
        with self.assertRaises(cb.ToolError):
            cb.check_coll("boardProjects")

    def test_only_cto_objects(self):
        cb.check_object_path("cto/dg31/kr.mp4")
        for bad in ("other/x", "cto/../x", "cto/", "ctox/a"):
            with self.assertRaises(cb.ToolError):
                cb.check_object_path(bad)

    def test_prod_needs_account(self):
        import os
        old = os.environ.pop("CTOBOARD_ACCOUNT", None)
        try:
            with self.assertRaises(cb.ToolError):
                cb.Client(emulator=False)
        finally:
            if old is not None:
                os.environ["CTOBOARD_ACCOUNT"] = old


class Args(unittest.TestCase):
    def test_order_with_dash(self):
        self.assertEqual(cb.fix_order(["list", "cto_answers", "--order", "-savedAt"]), ["list", "cto_answers", "--order=-savedAt"])

    def test_where(self):
        self.assertEqual(cb.parse_where("seenByCto=false"), ("seenByCto", False))
        self.assertEqual(cb.parse_where("status=open"), ("status", "open"))


class FakeClient:
    """네트워크 대신 넘어온 것을 적어 두는 연결."""
    docs: dict = {}
    wrote: list = []

    def __init__(self, emulator=False):
        pass

    def get(self, path):
        cb.check_doc_path(path)
        return {"path": path, "data": self.docs[path]} if path in self.docs else None

    def query(self, coll, where, order, limit):
        cb.check_coll(coll)
        return [{"path": p, "data": d} for p, d in self.docs.items() if p.startswith(coll + "/")]

    def write(self, path, data, merge, if_version=None):
        self.wrote.append((path, data, merge))
        return {"path": path}


class Stamp(unittest.TestCase):
    NOW = "2026-12-27T04:00:00.000Z"

    def run_main(self, argv, doc=None, docs=None):
        import contextlib
        import io
        from unittest import mock
        FakeClient.docs, FakeClient.wrote = docs or {}, []
        out = io.StringIO()
        with mock.patch.object(cb, "Client", FakeClient), mock.patch.object(cb, "now_iso", lambda: self.NOW), \
                mock.patch.object(cb, "read_json", lambda _s: dict(doc or {})), contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = cb.main(argv)
        return code, FakeClient.wrote, out.getvalue()

    def test_set_without_ts_gets_now(self):
        for doc in ({"title": "가"}, {"title": "가", "ts": None}, {"title": "가", "ts": ""}):
            _, wrote, _ = self.run_main(["set", "cto_items/a", "-"], doc, {"cto_items/a": {"ts": "2026-12-01T00:00:00Z"}})
            self.assertEqual(wrote, [("cto_items/a", {"title": "가", "ts": self.NOW}, False)])

    def test_given_ts_is_kept(self):
        for cmd in ("set", "merge"):
            _, wrote, _ = self.run_main([cmd, "cto_items/a", "-"], {"ts": "2026-12-01T00:00:00Z"})
            self.assertEqual(wrote[0][1], {"ts": "2026-12-01T00:00:00Z"})

    def test_merge_fills_only_when_board_has_none(self):
        _, wrote, _ = self.run_main(["merge", "cto_items/a", "-"], {"status": "done"}, {"cto_items/a": {"title": "가"}})
        self.assertEqual(wrote[0][1], {"status": "done", "ts": self.NOW})
        _, wrote, _ = self.run_main(["merge", "cto_items/a", "-"], {"status": "done"}, {"cto_items/a": {"ts": "2026-12-01T00:00:00Z"}})
        self.assertEqual(wrote[0][1], {"status": "done"})
        _, wrote, _ = self.run_main(["merge", "cto_items/new", "-"], {"title": "가"})
        self.assertEqual(wrote[0][1], {"title": "가", "ts": self.NOW})

    def test_look(self):
        _, wrote, _ = self.run_main(["set", "cto_items/a", "-", "--look"], {"title": "가"})
        self.assertEqual(wrote[0][1], {"title": "가", "ts": self.NOW, "lookAt": self.NOW})
        _, wrote, _ = self.run_main(["merge", "cto_items/a", "-", "--look"], {}, {"cto_items/a": {"ts": "2026-12-01T00:00:00Z"}})
        self.assertEqual(wrote[0][1], {"lookAt": self.NOW})

    def test_other_collections_untouched(self):
        _, wrote, _ = self.run_main(["merge", "cto_answers/a", "-"], {"seenByCto": True})
        self.assertEqual(wrote[0][1], {"seenByCto": True})
        code, wrote, _ = self.run_main(["merge", "cto_answers/a", "-", "--look"], {"seenByCto": True})
        self.assertEqual((code, wrote), (1, []))

    def test_seen_is_readable(self):
        docs = {"cto_seen/a": {"at": "2026-12-27T03:00:00Z"}, "cto_items/a": {}}
        code, _, out = self.run_main(["get", "cto_seen/a"], docs=docs)
        self.assertEqual((code, "2026-12-27T03:00:00Z" in out), (0, True))
        code, _, out = self.run_main(["list", "cto_seen"], docs=docs)
        self.assertEqual((code, len(out.splitlines())), (0, 1))
        self.assertEqual(cb.from_value({"timestampValue": "2026-12-27T03:00:00Z"}), "2026-12-27T03:00:00Z")


if __name__ == "__main__":
    unittest.main()
