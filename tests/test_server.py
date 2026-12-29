import os
import sys
import tempfile
import unittest
from pathlib import Path

os.environ["IPTV_DATA"] = tempfile.mkdtemp()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402


class ServerTests(unittest.TestCase):
    def test_login_from_fields_and_link(self):
        want = ("http://example.com:8080", "me", "a b")
        self.assertEqual(server.parse_login({"server": "example.com:8080", "username": "me", "password": "a b"}), want)
        self.assertEqual(server.parse_login({"server": "http://example.com:8080/get.php?username=me&password=a+b&type=m3u"}), want)

    def test_bad_logins(self):
        for body in ({}, {"server": "ftp://x", "username": "a", "password": "b"}, {"server": "http://x:abc"}, {"server": "x"}):
            with self.assertRaises(server.AppError):
                server.parse_login(body)

    def test_password_round_trip(self):
        hidden = server.protect("p@ss/1")
        self.assertNotIn("p@ss", hidden)
        self.assertEqual(server.unprotect(hidden), "p@ss/1")

    def test_playlist_links_go_through_the_app(self):
        out = server.rewrite_playlist('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.bin"\nseg.ts\n', "http://h/a/list.m3u8")
        self.assertIn('URI="/hls?u=http%3A%2F%2Fh%2Fa%2Fk.bin"', out)
        self.assertIn("\n/hls?u=http%3A%2F%2Fh%2Fa%2Fseg.ts", out)

    def test_packet_start(self):
        packet = b"\x47" + bytes(187)
        self.assertEqual(server.packet_start(b"x" * 50 + packet * 5), 50)
        self.assertIsNone(server.packet_start(bytes(2000)))


if __name__ == "__main__":
    unittest.main()
