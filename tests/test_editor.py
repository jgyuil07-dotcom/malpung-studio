"""No paid API calls. Run from the repository root with unittest discover."""
import json
import tempfile
import threading
import unittest
import http.client
from pathlib import Path
from unittest.mock import patch
import cloud
import start
import language
import register_ja
import fetch_models


class Editor(unittest.TestCase):
    def test_style(self):
        self.assertEqual(register_ja.adjust("行きたい？", "가고 싶으세요?", {}), "가고 싶어?")
        self.assertEqual(register_ja.adjust("行きたいですか？", "가고 싶어?", {}), "가고 싶어요?")

    def test_glossary(self):
        def unexpected(*args):
            self.fail("The local glossary should resolve this line")
        self.assertEqual(language.local_translate(["艦長！"], {"genre":"sf","glossary":"艦長=선장"}, unexpected), ["선장!"])
        with self.assertRaises(ValueError):
            language.dictionary(language.normalize({"glossary":"bad term"}))

    def test_no_implicit_cloud(self):
        with patch.object(cloud, "key_value", side_effect=AssertionError):
            with self.assertRaises(cloud.UserError):
                cloud.run({"ticket":"missing","part":0},lambda *args: None,lambda: False)

    def test_clean_profile(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(cloud,"HOME",Path(tmp)):
            self.assertFalse(cloud.status()["saved"])
            self.assertEqual(cloud.status()["key"], "")

    def test_download_guard(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(fetch_models, "MODELS", Path(tmp)):
            with self.assertRaises(ValueError):
                fetch_models.require_models({"texts":["こんにちは"]})
            f = Path(tmp) / "sample"
            f.write_bytes(b"old")
            import io
            response = io.BytesIO(b"bad")
            response.url = "https://huggingface.co/test"
            with patch.object(fetch_models,"urlopen",return_value=response):
                with self.assertRaises(ValueError):
                    fetch_models.fetch(f,dict(bytes=3,sha256="0"*64,url=response.url))
            self.assertEqual(f.read_bytes(), b"old")

    def test_asset_and_origin_boundaries(self):
        with start.LocalServer(("127.0.0.1",0),start.API) as server:
            server.host = "127.0.0.1:" + str(server.server_port)
            worker = threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            try:
                def request(path,headers=None):
                    c = http.client.HTTPConnection(*server.server_address,timeout=5)
                    try:
                        if headers is None:
                            c.request("GET",path)
                        else:
                            c.request("POST",path,"{}",headers)
                        r = c.getresponse()
                        return r.status,r.read()
                    finally:
                        c.close()
                for name in start.assets:
                    self.assertEqual(request(name)[0],200,name)
                self.assertEqual(request("/cloud.py")[0],404)
                self.assertEqual(request("/ping",{"X-Malpung":"local","Origin":"https://example.org"})[0],403)
                self.assertEqual(request("/ping",{"Origin":"http://"+server.host})[0],403)
                headers = {"Origin":"http://"+server.host,"X-Malpung":"local"}
                self.assertTrue(json.loads(request("/ping",headers)[1])["ok"])
            finally:
                server.shutdown()
                worker.join()

if __name__ == "__main__":
    unittest.main()
