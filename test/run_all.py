#!/usr/bin/env python3
"""Run every check with the dev server as a child of this process.

Backgrounding a server with `&` inside a bash call is unreliable in the sandbox
(the child gets reaped), so the whole suite runs from one foreground process.

    python3 test/run_all.py
"""
import os
import signal
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY = sys.executable


def wait_for(url, timeout=15.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as res:
                if res.status < 500:
                    return True
        except Exception:
            time.sleep(0.25)
    return False


def start(env_extra, port):
    env = dict(os.environ)
    env.update(env_extra)
    env["PORT"] = str(port)
    env["LEX_TEST_HOOKS"] = "1"
    log = open(f"/tmp/lex-server-{port}.log", "w")
    proc = subprocess.Popen(["node", "dev-server.js"], cwd=ROOT, env=env,
                            stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    ok = wait_for(f"http://localhost:{port}/lecture-exams/api/bank")
    return proc, ok


def run_suite(name, script, base, data_dir=None):
    env = dict(os.environ)
    env["BASE"] = base
    if data_dir:
        env["DATA_DIR"] = data_dir
    print(f"\n########## {name} ##########")
    res = subprocess.run(["bash", script], cwd=ROOT, env=env)
    return res.returncode == 0


def main():
    results = []

    # 1) real bank (exams/ + empty models/)
    srv, ok = start({}, 8099)
    if not ok:
        print("server on 8099 did not come up; log:")
        print(open("/tmp/lex-server-8099.log").read()[-2000:])
        srv.kill()
        return 1
    try:
        results.append(run_suite("flow (real bank)", "test/flow.sh", "http://localhost:8099/lecture-exams",
                                 os.path.join(ROOT, "data")))
    finally:
        srv.terminate()

    # 2) three exam levels on fixtures
    srv, ok = start({"EXAMS_DIR": os.path.join(ROOT, "test/fixtures/exams"),
                     "DATA_DIR": "/tmp/lex-fix"}, 8100)
    if ok:
        try:
            results.append(run_suite("levels (fixtures)", "test/levels.sh",
                                     "http://localhost:8100/lecture-exams", "/tmp/lex-fix"))
        finally:
            srv.terminate()
    else:
        print("server on 8100 did not come up")
        results.append(False)

    # 3) models section on fixtures
    srv, ok = start({"MODELS_DIR": os.path.join(ROOT, "test/fixtures/models"),
                     "DATA_DIR": "/tmp/lex-models"}, 8101)
    if ok:
        try:
            results.append(run_suite("models (fixtures)", "test/models.sh",
                                     "http://localhost:8101/lecture-exams", "/tmp/lex-models"))
        finally:
            srv.terminate()
    else:
        print("server on 8101 did not come up")
        results.append(False)

    print("\n==================================")
    for name, passed in zip(["flow", "levels", "models"], results):
        print(f"  {name}: {'PASS' if passed else 'FAIL'}")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
