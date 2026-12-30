#!/usr/bin/env python3
"""تحقق من ملف امتحان mybac-exam/v1 وبناء نسخة الطالب (بدون إجابات).

مستويات: lecture (40 سؤالًا) / unit (50) / term (100) / custom (امتحان جاهز بأي عدد).

    python3 validate.py <exam.json> [--public]
"""
import json, sys, os, copy

SPECS = {
    'lecture': {'total': 40, 'mcq': 33, 'essay': 7,  'mcq_marks': 40,  'essay_marks': 40,  'total_marks': 80},
    'unit':    {'total': 50, 'mcq': 40, 'essay': 10, 'mcq_marks': 50,  'essay_marks': 50,  'total_marks': 100},
    'term':    {'total': 100,'mcq': 80, 'essay': 20, 'mcq_marks': 100, 'essay_marks': 100, 'total_marks': 200},
    'custom':  None,   # امتحان جاهز من المدرس: العدد والدرجات من الملف نفسه
}

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print('usage: validate.py <exam.json> [--public]'); return 2
    path = args[0]
    make_public = '--public' in sys.argv
    errs = []
    d = json.load(open(path, encoding='utf-8'))
    base = os.path.dirname(os.path.abspath(path))

    if d.get('schema') != 'mybac-exam/v1':
        errs.append('schema لازم يكون mybac-exam/v1')
    if not d.get('lecture', {}).get('youtube_id') and d.get('exam', {}).get('scope') == 'lecture':
        errs.append('lecture.youtube_id ناقص (مطلوب لامتحان المحاضرة)')

    ex = d.get('exam', {})
    scope = ex.get('scope')
    if scope not in SPECS:
        errs.append(f"exam.scope لازم يكون lecture أو unit أو term أو custom (وجد: {scope})")
        spec = SPECS['lecture']
    elif scope == 'custom':
        spec = {'total': len(qs0 := d.get('questions', [])),
                'mcq': len([q for q in d.get('questions', []) if q.get('type') == 'mcq']),
                'essay': len([q for q in d.get('questions', []) if q.get('type') == 'essay']),
                'mcq_marks': sum(q.get('marks', 0) for q in d.get('questions', []) if q.get('type') == 'mcq'),
                'essay_marks': sum(q.get('marks', 0) for q in d.get('questions', []) if q.get('type') == 'essay'),
                'total_marks': sum(q.get('marks', 0) for q in d.get('questions', []))}
    else:
        spec = SPECS[scope]
    if scope in ('unit', 'term', 'custom') and not ex.get('scope_ref_ar'):
        errs.append('exam.scope_ref_ar مطلوب لامتحان الوحدة/الترم (اسم الوحدة أو الترم)')

    qs = d.get('questions', [])
    mcq = [q for q in qs if q.get('type') == 'mcq']
    es = [q for q in qs if q.get('type') == 'essay']

    if len(qs) != spec['total']: errs.append(f"عدد الأسئلة {len(qs)} مش {spec['total']}")
    if len(mcq) != spec['mcq']: errs.append(f"عدد الاختياري {len(mcq)} مش {spec['mcq']}")
    if len(es) != spec['essay']: errs.append(f"عدد المقالي {len(es)} مش {spec['essay']}")
    if sum(q.get('marks', 0) for q in mcq) != spec['mcq_marks']:
        errs.append(f"درجات الاختياري {sum(q.get('marks',0) for q in mcq)} مش {spec['mcq_marks']}")
    if sum(q.get('marks', 0) for q in es) != spec['essay_marks']:
        errs.append(f"درجات المقالي {sum(q.get('marks',0) for q in es)} مش {spec['essay_marks']}")
    if ex.get('total_marks') != sum(q.get('marks', 0) for q in qs):
        errs.append('exam.total_marks مش مطابق لمجموع درجات الأسئلة')
    if ex.get('total_questions') != len(qs):
        errs.append('exam.total_questions مش مطابق')
    if [q.get('no') for q in qs] != list(range(1, len(qs) + 1)):
        errs.append('ترقيم الأسئلة مش متسلسل من 1')

    ids = set()
    passages = {p.get('id') for p in d.get('passages', [])}
    for p in d.get('passages', []):
        img = p.get('image')
        if img and not os.path.exists(os.path.join(base, img)):
            errs.append(f"صورة النص مش موجودة: {img}")

    for q in qs:
        qid = q.get('id')
        if qid in ids: errs.append(f'id مكرر: {qid}')
        ids.add(qid)
        if q.get('difficulty') not in ('medium', 'hard'):
            errs.append(f'{qid}: difficulty لازم medium أو hard')
        if not q.get('stem_ar'):
            errs.append(f'{qid}: نص السؤال ناقص')
        pid = q.get('passage_id')
        if pid and pid not in passages:
            errs.append(f'{qid}: passage_id {pid} مش موجود في passages')
        if q.get('type') == 'mcq':
            opts = q.get('options', [])
            if len(opts) != 4: errs.append(f'{qid}: لازم 4 اختيارات')
            keys = [o.get('key') for o in opts]
            if keys != ['أ', 'ب', 'ج', 'د']: errs.append(f'{qid}: مفاتيح الاختيارات لازم أ ب ج د')
            if q.get('answer') not in keys: errs.append(f'{qid}: answer مش من مفاتيح الاختيارات')
            if not q.get('explanation_ar'): errs.append(f'{qid}: explanation_ar ناقص')
            if q.get('marks') not in (1, 2): errs.append(f'{qid}: درجة الاختياري لازم 1 أو 2')
        elif q.get('type') == 'essay':
            if not q.get('model_answer_ar'): errs.append(f'{qid}: model_answer_ar ناقص')
            pts = q.get('marking_points', [])
            if not pts: errs.append(f'{qid}: marking_points ناقصة')
            elif sum(p.get('marks', 0) for p in pts) != q.get('marks'):
                errs.append(f"{qid}: مجموع نقاط التصحيح {sum(p.get('marks',0) for p in pts)} مش {q.get('marks')}")

    if errs:
        print('فشل التحقق:')
        for e in errs: print(' -', e)
        return 1

    print(f"تم التحقق: {os.path.basename(os.path.dirname(path))} — {scope} — {len(qs)} سؤال، "
          f"{sum(q['marks'] for q in qs)} درجة ({spec['mcq_marks']} اختياري / {spec['essay_marks']} مقالي)")

    if make_public:
        pub = copy.deepcopy(d)
        for q in pub['questions']:
            for k in ('answer', 'explanation_ar', 'model_answer_ar', 'marking_points'):
                q.pop(k, None)
        pub.setdefault('exam', {})['answer_key_locked'] = True
        out = os.path.join(os.path.dirname(os.path.abspath(path)), 'exam.public.json')
        json.dump(pub, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('كتبت:', out)
    return 0

if __name__ == '__main__':
    sys.exit(main())
