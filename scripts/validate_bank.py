#!/usr/bin/env python3
"""Self-contained validator for the `mybac-exam/v1` bank.

It replaces the dependency on `exams/validate.py` (which the bank may not ship
with every batch) so the pre-deploy gate always works:

    python3 scripts/validate_bank.py exams            # whole bank
    python3 scripts/validate_bank.py exams/arabic/x/exam.json
    python3 scripts/validate_bank.py exams --json

Exit code 0 = everything valid, 1 = at least one problem.
"""
import json
import os
import sys

EXPECTED = {
    "lecture": {"questions": 40, "mcq": 33, "essay": 7, "mcq_marks": 40, "essay_marks": 40, "total": 80},
    "unit": {"questions": 50, "mcq": 40, "essay": 10, "mcq_marks": 50, "essay_marks": 50, "total": 100},
    "term": {"questions": 100, "mcq": 80, "essay": 20, "mcq_marks": 100, "essay_marks": 100, "total": 200},
    # امتحان جاهز من المدرس: العدد والدرجات من الملف نفسه، مش من جدول ثابت
    "custom": None,
}
SECRET_KEYS = ("answer", "explanation_ar", "model_answer_ar", "marking_points", "marking_notes_ar")


def detect_scope(meta, questions):
    raw = str(meta.get("scope") or meta.get("kind") or meta.get("type") or "").lower()
    if raw in EXPECTED:
        return raw
    if raw == "lesson":
        return "lecture"
    n = len(questions)
    if n >= 90:
        return "term"
    if n > 45:
        return "unit"
    return "lecture"


def check_file(path):
    problems = []
    try:
        d = json.load(open(path, encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return [f"not valid JSON: {exc}"], {}

    if d.get("schema") != "mybac-exam/v1":
        problems.append(f"schema is {d.get('schema')!r}, expected 'mybac-exam/v1'")

    qs = d.get("questions") or []
    if not isinstance(qs, list) or not qs:
        return problems + ["no questions"], {}

    meta = d.get("exam") or {}
    scope = detect_scope(meta, qs)
    exp = EXPECTED[scope]
    mcq = [q for q in qs if q.get("type") == "mcq"]
    essay = [q for q in qs if q.get("type") == "essay"]
    mcq_marks = sum(q.get("marks", 0) for q in mcq)
    essay_marks = sum(q.get("marks", 0) for q in essay)

    if exp is None:
        # custom: نتأكد بس إن الدرجات متطابقة والامتحان مش فاضي
        if not mcq and not essay:
            problems.append("custom: no questions")
        if meta.get("total_marks") not in (None, mcq_marks + essay_marks):
            problems.append(f"exam.total_marks {meta.get('total_marks')} != {mcq_marks + essay_marks}")
    else:
        if len(qs) != exp["questions"]:
            problems.append(f"{scope}: {len(qs)} questions, expected {exp['questions']}")
        if len(mcq) != exp["mcq"]:
            problems.append(f"{scope}: {len(mcq)} mcq, expected {exp['mcq']}")
        if len(essay) != exp["essay"]:
            problems.append(f"{scope}: {len(essay)} essay, expected {exp['essay']}")
        if mcq_marks != exp["mcq_marks"]:
            problems.append(f"mcq marks {mcq_marks}, expected {exp['mcq_marks']}")
        if essay_marks != exp["essay_marks"]:
            problems.append(f"essay marks {essay_marks}, expected {exp['essay_marks']}")
        if meta.get("total_marks") not in (None, mcq_marks + essay_marks):
            problems.append(f"exam.total_marks {meta.get('total_marks')} != {mcq_marks + essay_marks}")

    lecture = d.get("lecture") or {}
    ids = [lecture.get("youtube_id")] + list(meta.get("lecture_ids") or [])
    if scope == "lecture" and not any(ids):
        problems.append("lecture exam without youtube_id / lecture_ids")

    numbering = [q.get("no") for q in qs]
    if numbering != list(range(1, len(qs) + 1)):
        problems.append("question numbering is not 1..n")

    ids_seen = set()
    for q in qs:
        qid = q.get("id")
        if not qid:
            problems.append("question without id")
        elif qid in ids_seen:
            problems.append(f"duplicate question id {qid}")
        ids_seen.add(qid)
        if q.get("type") == "mcq":
            keys = [o.get("key") for o in q.get("options") or []]
            if len(keys) < 2:
                problems.append(f"{qid}: fewer than 2 options")
            if q.get("answer") not in keys:
                problems.append(f"{qid}: answer {q.get('answer')!r} is not one of {keys}")
            if not q.get("explanation_ar"):
                problems.append(f"{qid}: no explanation_ar")
        elif q.get("type") == "essay":
            if not q.get("model_answer_ar"):
                problems.append(f"{qid}: no model_answer_ar")
            points = q.get("marking_points") or []
            if not points:
                problems.append(f"{qid}: no marking_points")
            else:
                total = sum(p.get("marks", 0) for p in points)
                if abs(total - q.get("marks", 0)) > 0.001:
                    problems.append(f"{qid}: marking points total {total} != question marks {q.get('marks')}")
        else:
            problems.append(f"{qid}: unknown type {q.get('type')!r}")

    base = os.path.dirname(os.path.abspath(path))
    for p in d.get("passages") or []:
        image = p.get("image")
        if not image:
            problems.append(f"passage {p.get('id')}: no image")
        elif not os.path.exists(os.path.join(base, image)):
            problems.append(f"passage {p.get('id')}: image missing ({image})")

    # the student copy must not carry answers
    pub_path = os.path.join(base, "exam.public.json")
    if os.path.exists(pub_path):
        try:
            pub = json.load(open(pub_path, encoding="utf-8"))
            leaked = [q.get("id") for q in pub.get("questions", []) if any(k in q for k in SECRET_KEYS)]
            if leaked:
                problems.append(f"exam.public.json leaks answers in {len(leaked)} questions")
            if len(pub.get("questions", [])) != len(qs):
                problems.append("exam.public.json question count differs from exam.json")
        except Exception as exc:  # noqa: BLE001
            problems.append(f"exam.public.json: {exc}")

    stats = {"scope": scope, "questions": len(qs), "marks": mcq_marks + essay_marks}
    return problems, stats


def collect(target):
    if os.path.isdir(target):
        files = []
        for root, _dirs, names in os.walk(target):
            if os.path.basename(root) == "schema":
                continue
            variants = [n for n in names if n.startswith("exam.") and n.endswith(".json") and not n.startswith("exam.public")]
            for name in sorted(names):
                if name.startswith("exam.public"):
                    continue
                if name == "exam.json":
                    # A folder with per-teacher copies keeps exam.json as a leftover;
                    # the site serves the per-teacher files, so don't gate on the leftover.
                    if any(n != "exam.json" for n in variants):
                        continue
                    files.append(os.path.join(root, name))
                elif name.startswith("exam.") and name.endswith(".json"):
                    files.append(os.path.join(root, name))
        return sorted(files)
    return [target]


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    as_json = "--json" in argv
    if not args:
        print("usage: validate_bank.py <exams-dir|exam.json> [--json]")
        return 2

    files = collect(args[0])
    results = []
    bad = 0
    for path in files:
        problems, stats = check_file(path)
        if problems:
            bad += 1
        results.append({"file": os.path.relpath(path), "problems": problems, "stats": stats})

    if as_json:
        print(json.dumps({"checked": len(files), "failed": bad, "results": results}, ensure_ascii=False, indent=1))
    else:
        for r in results:
            if r["problems"]:
                print(f"FAIL {r['file']}")
                for p in r["problems"]:
                    print(f"     - {p}")
        scopes = {}
        for r in results:
            s = r["stats"].get("scope")
            if s:
                scopes[s] = scopes.get(s, 0) + 1
        print(f"checked {len(files)} exam files, failed {bad}, by scope {scopes}")
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
