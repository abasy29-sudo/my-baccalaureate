# النماذج الاسترشادية — عقد الملفات

القسم ده منفصل عن امتحانات المحاضرات: هنا بتنزل نماذج امتحانات كاملة بخط اليد، مادة مادة.

## الشكل

```
models/
  index.json
  README.md
  arabic/
    model-01.pdf          (أو صفحات PNG/JPG: model-01-p1.png …)
    model-01-answers.pdf  (اختياري)
```

## index.json

```json
{
  "schema": "mybac-models/v1",
  "updated_at": "2026-12-30",
  "models": [
    {
      "model_id": "ar-model-01",
      "subject": { "slug": "arabic", "name_ar": "اللغة العربية" },
      "term": "term1",
      "scope_ar": "الترم الأول",
      "title_ar": "النموذج الاسترشادي الأول — اللغة العربية",
      "file": "arabic/model-01.pdf",
      "answers_file": "arabic/model-01-answers.pdf",
      "pages": 12,
      "minutes": 180,
      "marks": 80,
      "notes_ar": "على شكل ورقة الامتحان، بخط اليد"
    }
  ]
}
```

- `model_id` و`file` مطلوبين. أي نموذج ملفه مش موجود بيتخطى مع سطر في اللوج (مش بيكسر الصفحة).
- `kind` بيتحدد من الامتداد: `.pdf` بيتعرض في عارض، وأي صورة بتتعرض كصفحة.
- `subject.slug` من: `arabic`, `history`, `english`, `physics` — التقسيم في الصفحة بيهم.
- لما `models` تفضل فاضية، الصفحة بتعرض «لسه مفيش نماذج نزلت» + أسماء المواد اللي مستنية.
