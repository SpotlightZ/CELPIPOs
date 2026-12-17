"""Connect the JS integration test to a real Handler and an isolated SQLite DB over stdio."""
import base64
import json
import pathlib
import sys
import tempfile

sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent))
from test_server import call, server

with tempfile.TemporaryDirectory() as folder:
    server.DATA=pathlib.Path(folder)
    server.init()
    for line in sys.stdin:
        data=json.loads(line)
        try:
            body=data.get('body')
            if data.get('binary'): body=base64.b64decode(body)
            reply,cookie=call(data['method'],data['path'],body,data.get('cookie',''))
            binary=isinstance(reply,bytes)
            print(json.dumps({'body':base64.b64encode(reply).decode() if binary else reply,
                              'binary':binary,'cookie':cookie}),flush=True)
        except Exception as exc:
            print(json.dumps({'failed':str(exc)}),flush=True)
