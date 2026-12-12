"""Local HTTP server and SQLite storage for the grade tracker."""
import argparse
import json
import errno
import sys
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parent
COURSE_ORDER = ["AS", "CSMAGT", "DPROT", "MALW", "NS", "TMA", "BLOCKCHAIN"]
COURSES = set(COURSE_ORDER)
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.mjs": ("app.mjs", "text/javascript; charset=utf-8"),
    "/courses.mjs": ("courses.mjs", "text/javascript; charset=utf-8"),
}


def valid_draft(data):
    if not isinstance(data, dict) or set(data) != {"grades", "detail", "count", "attendance", "target"}:
        return False
    if type(data["detail"]) is not bool or not isinstance(data["grades"], dict):
        return False
    if len(data["grades"]) > 80:
        return False
    values = [data["count"], data["attendance"], data["target"], *data["grades"].values()]
    return all(isinstance(value, str) and len(value) <= 12 for value in values) and all(
        re.fullmatch(r"[a-z0-9]{1,16}", key) for key in data["grades"]
    )


class Handler(BaseHTTPRequestHandler):
    def respond(self, code, content, content_type):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def send_json(self, code, payload):
        self.respond(code, json.dumps(payload, ensure_ascii=False).encode(), "application/json")

    def do_GET(self):
        if self.path == "/api/grades":
            with closing(sqlite3.connect(self.server.database)) as db:
                rows = db.execute("SELECT course, draft FROM grades").fetchall()
            self.send_json(200, {course: json.loads(draft) for course, draft in rows})
        elif self.path == "/api/enrolled":
            with closing(sqlite3.connect(self.server.database)) as db:
                row = db.execute("SELECT value FROM settings WHERE key = 'enrolled'").fetchone()
            try:
                stored = json.loads(row[0]) if row else COURSE_ORDER
            except (TypeError, ValueError):
                stored = COURSE_ORDER
            self.send_json(200, {"courses": [course for course in COURSE_ORDER if course in stored]})
        elif self.path in ASSETS:
            name, content_type = ASSETS[self.path]
            self.respond(200, (ROOT / "web" / name).read_bytes(), content_type)
        else:
            self.send_error(404)

    def do_PUT(self):
        if self.path == "/api/enrolled":
            self.save_enrollment()
            return
        course = self.path.removeprefix("/api/grades/")
        if course not in COURSES or self.path != "/api/grades/" + course:
            self.send_error(404)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8192:
                raise ValueError("Invalid length")
            draft = json.loads(self.rfile.read(length))
            if not valid_draft(draft):
                raise ValueError("Invalid draft")
        except (ValueError, UnicodeError, RecursionError):
            self.send_json(400, {"error": "Invalid data."})
            return

        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                db.execute(
                    "INSERT INTO grades (course, draft) VALUES (?, ?) "
                    "ON CONFLICT(course) DO UPDATE SET draft = excluded.draft",
                    (course, json.dumps(draft, ensure_ascii=False)),
                )
        except sqlite3.Error:
            self.send_json(500, {"error": "Could not save grades."})
            return
        self.send_json(200, {"saved": True})

    def save_enrollment(self):
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4096:
                raise ValueError("Invalid length")
            data = json.loads(self.rfile.read(length))
            selected = data["courses"]
            if not isinstance(selected, list) or len(selected) > len(COURSE_ORDER):
                raise ValueError("Invalid selection")
            if not all(isinstance(course, str) and course in COURSES for course in selected):
                raise ValueError("Invalid course")
            if len(set(selected)) != len(selected) or not selected:
                raise ValueError("Invalid selection")
        except (ValueError, TypeError, KeyError, UnicodeError, RecursionError):
            self.send_json(400, {"error": "Invalid data."})
            return

        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                db.execute(
                    "INSERT INTO settings (key, value) VALUES ('enrolled', ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (json.dumps([course for course in COURSE_ORDER if course in selected]),),
                )
        except sqlite3.Error:
            self.send_json(500, {"error": "Could not save your selection."})
            return
        self.send_json(200, {"saved": True})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    args.data.mkdir(parents=True, exist_ok=True)
    database = args.data / "notas.sqlite3"
    with closing(sqlite3.connect(database)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS grades (course TEXT PRIMARY KEY, draft TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    try:
        with ThreadingHTTPServer((args.host, args.port), Handler) as server:
            server.database = database
            port = server.server_address[1]
            print(f"Open http://localhost:{port} in your browser. Press Ctrl+C to stop.", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
    except OSError as e:
        if e.errno != errno.EADDRINUSE:
            raise
        print(f"Sista Mista... Port {args.port} is already in use.", file=sys.stderr)
        print(f"Try 'bash init.sh --port {args.port + 1}' (or another free port prolly idk)", file=sys.stderr)
        raise SystemExit(1)

if __name__ == "__main__":
    main()
