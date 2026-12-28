"""Local browser fixtures. No production calls."""
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2] / 'public'
record = dict(code='HH04c12R17R22e23k30r33p41C44s57s58s85C86g', rating=3, bikjang=1,
              id=1, revision=1, archived=0, moves=5, unit='r', updated='2026-12-23')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        kwargs.setdefault('directory', str(ROOT))
        super().__init__(*args, **kwargs)

    def do_GET(self):
        if self.path.split('?')[0] in ['/admin', '/media', '/thumbnail', '/longform', '/shortform', '/play']:
            self.path = self.path.split('?')[0] + '.html'
        super().do_GET()


def api(route):
    if 'link=1' in route.request.url:
        route.fulfill(json={'id': 1, 'revision': 1, 'public_key': 'a'*32})
    elif 'latest=' in route.request.url:
        route.fulfill(json={'id': 1})
    elif 'page=' in route.request.url:
        route.fulfill(json={'rows': [record], 'total': 1, 'hidden': 0})
    elif '/api/position/1' in route.request.url:
        route.fulfill(json={'code': record['code'], 'bikjang': record['bikjang']})
    else:
        route.abort()
