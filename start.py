from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.split('?')[0] == '/data/simtower.json':
            return str(ROOT / 'data/simtower.json')
        return super().translate_path(path)


if __name__ == '__main__':
    port = int(os.getenv('PORT', 8086))
    with ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=ROOT / 'dist')) as server:
        print(f'SimTower: http://127.0.0.1:{port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
