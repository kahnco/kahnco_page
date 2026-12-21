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


if __name__ == "__main__":
    unittest.main()
