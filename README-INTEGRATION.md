# محرك امتحانات المحاضرات والامتحانات الشاملة — My Baccalaureate

محرك امتحانات كامل، مستقل، من غير أي dependency جديدة (Node stdlib بس)، بيقرا بنك الأسئلة بصيغة
`mybac-exam/v1` اللي agent البنك بيطلّعه، وبيشتغل كـ Express middleware أو كـ http handler عادي.

فيه تلات مستويات بنفس الكود:

| المستوى | الأسئلة | اختياري / مقالي | الدرجات | المدة |
|---|---|---|---|---|
| امتحان محاضرة (`scope: lecture`) | 40 | 33 / 7 | 40 / 40 = 80 | 90 أو 120 |
| امتحان وحدة (`scope: unit`) | 50 | 40 / 10 | 50 / 50 = 100 | 120 أو 180 |
| امتحان ترم (`scope: term`) | 100 | 80 / 20 | 100 / 100 = 200 | 180 أو 240 |

المدد بتيجي من `exam.duration_options_minutes` في ملف البنك، ولو الملف مش حاططها بتُستخدم القيم
الافتراضية فوق (قابلة للتعديل من `durationsByKind` في الإعدادات).

## اللي بيعمله

- **صفحة واحدة للاتنين**: «امتحانات المحاضرات» و«امتحانات شاملة» (وحدات + ترم) جنب بعض، مع فلتر مادة.
- **مؤقّت من السيرفر**: البداية بتتسجّل على السيرفر (`endsAt`)، والعداد في الصفحة بيتزامن معاها،
  ولما الوقت يخلص التسليم بيتم تلقائيًا حتى لو الصفحة مقفولة.
- **حفظ تلقائي** لكل إجابة كل ١٠ ثواني (لو النت قطع مش بيخسر اللي كتبه).
- **صورة النص فوق الأسئلة اللي بتشاور عليها بس** — كل مقطع بيتعرض مرة واحدة، فوق أول سؤال
  `passage_id` بتاعه، مش كل النصوص مكبوسة في أول الامتحان.
- **القفل في السيرفر مش في الزرار**: `/answers` و`/answer-key.pdf` بيرجعوا **403** قبل التسليم،
  وملف الطالب (`exam.public.json`) هو اللي بيتعرض في ورقة الامتحان — مفيش أي إجابة في الـHTML.
- **تصحيح تلقائي للاختياري** بمقارنة حرف الاختيار (`أ/ب/ج/د`) ودرجة كل سؤال من البنك.
- **مطابقة المقالي**: إجابة الطالب جنب الإجابة النموذجية، ونقاط التوزيع بتظهر واحدة واحدة (✓/✗)،
  والدرجة المقترحة = مجموع درجات النقاط اللي اتطابقت، وقابلة للتعديل يدويًا من صفحة النتيجة.
- **قسم «النماذج الاسترشادية» منفصل** (`/lecture-exams/models`): نماذج امتحانات كاملة بخط اليد لكل مادة،
  بتنزل مادة مادة، مع عارض PDF وملف إجابات اختياري. القسم بيظهر فاضي بشكل محترم لحد ما أول نموذج ينزل.
- **حذف المحاولة**: صاحب المحاولة يقدر يحذفها من صفحة النتيجة أو من «امتحاناتي»،
  ولو مرّرت `isAdmin` يقدر الأدمن يحذف محاولة أي حد.
- **حالة البنك** (`/lecture-exams/api/bank`): عدد الامتحانات بكل نوع ومادة + أي مشاكل تحميل —
  دي اللي تتفحص بعد كل deploy عشان تتأكد إن الدفعة نزلت.
- **ملف إجابات تفصيلي** بعد التسليم: كل سؤال + الإجابة الصحيحة + التفسير + الإجابة النموذجية
  ونقاط الدرجة، وطبع/PDF + ملف `answer-key.pdf` الجاهز من البنك.

## الملفات

```
src/lecture-exams/
  index.js        الراوتر: المسارات، المؤقّت، القفل، التصحيح، الـhelpers
  bank.js         قراءة البنك (mybac-exam/v1) + حماية نسخة الطالب
  grade.js        تصحيح الاختياري ومطابقة نقاط المقالي
  render.js       صفحات HTML (RTL، بنفس كلاسات السايت)
  models.js       قراءة مكتبة النماذج الاسترشادية (models/index.json)
  shell.js        الهيكل (sidebar + topbar + footer) بنفس ماركب السايت
  nav-data.js     عناصر القائمة مسحوبة من السايت
  exam.css        ستايلات المحرك (فوق app.css)
  client.js       المؤقّت + الحفظ التلقائي + تأكيد التسليم
exams/            بنك الأسئلة (index.json + فولدر لكل امتحان)
models/           مكتبة النماذج الاسترشادية (index.json + ملفات PDF/صور)
dev-server.js     سيرفر محلي للتشغيل والاختبار
test/flow.sh      اختبار شامل بالـcurl (٥٤ فحص)
test/levels.sh    اختبار التلات مستويات على fixtures
test/models.sh    اختبار قسم النماذج الاسترشادية (٢٠ فحص)
test/fixtures/    امتحان وحدة + ترم مولّدين للاختبار الآلي فقط
```

## خطوات الدمج على السايت

1. **انسخ التلات فولدرات** لداخل الريبو:
   ```
   src/lecture-exams/     ->  src/lecture-exams/
   exams/                 ->  exams/            (أو أي مسار، ومرّره في examsDir)
   models/                ->  models/           (أو أي مسار، ومرّره في modelsDir)
   ```
2. **اربطه في السيرفر** بعد ما تعرّف المستخدم (بعد middleware الجلسة/اللوجين، مش قبله):
   ```js
   const lectureExams = require('./src/lecture-exams');

   const exams = lectureExams({
     basePath: '/lecture-exams',
     examsDir: path.join(__dirname, 'exams'),
     modelsDir: path.join(__dirname, 'models'),
     // لو عايز المحاولات تتبع حساب أحمد بدل كوكي المتصفح:
     currentUser: (req) => (req.session && req.session.user) || null,
   });

   app.use('/lecture-exams', exams);
   ```
   مع `app.use('/lecture-exams', ...)` المسارات بقت شغالة على `/lecture-exams` و`/lecture-exams/e/:id`
   و`/lecture-exams/a/:attemptId` … إلخ.

   > ملاحظة: المحرك بيشتغل من غير `currentUser` كمان (بيستخدم كوكي `lex_uid`)، بس الأفضل تمرّره
   > عشان المحاولة تفضل مع أحمد لو فتح من موبايل تاني.

3. **زر «امتحان المحاضرة» في صفحة المحاضرة**. المحرك بيطلّع helper جاهز:
   ```js
   const ex = exams.forYoutube(lecture.youtube_id);   // أو null
   ```
   وفي التمبلت:
   ```html
   <% if (ex) { %>
     <a class="btn btn--primary btn--sm" href="<%= exams.urlFor(ex.slug) %>">
       امتحان المحاضرة — <%= ex.questions.length %> سؤال
     </a>
   <% } %>
   ```
   وكمان `exams.examsForSubject('arabic')` لصفحة المادة، و`GET /lecture-exams/api/exams` بيرجّع
   JSON بكل الامتحانات (`examId, kind, youtubeId, unit, term, questions, marks, durations, url`).

4. **لينكين في القائمة**: «امتحانات المحاضرات» و«النماذج الاسترشادية»:
   ```html
   <a class="nav__item" href="/lecture-exams">
     <span class="nav__ic"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h7l4 4V21H7z"/><path d="M14 3.5v4h4"/><path d="m9.5 14 2 2 3.5-3.5"/></svg></span>
     <span class="nav__label">امتحانات المحاضرات</span>
   </a>
   <a class="nav__item" href="/lecture-exams/models">
     <span class="nav__ic"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="12" height="15" rx="1.8"/><path d="M8 4.5v15"/><path d="M18.5 7.5v12.8a1.2 1.2 0 0 1-1.7 1.1l-1.3-.6"/><path d="M12.5 9h3M12.5 12h3M12.5 15h2"/></svg></span>
     <span class="nav__label">النماذج الاسترشادية</span>
   </a>
   ```
   (المحرك بيرسم القائمة بنفسه في صفحته، وبيعلّم العنصر النشط حسب الصفحة.)

5. **التخزين**: افتراضيًا المحاولات بتتكتب في `data/lecture-exams.json`. على Railway القرص مؤقت
   (بيتمسح مع كل deploy)، فالأفضل تخزّنها في نفس SQLite بتاع السايت. مرّر `store` في الإعدادات
   بأي كائن فيه الدوال دي (نفس التوقيعات):
   ```js
   store.get(id)            // => attempt | null
   store.put(attempt)       // => attempt
   store.byUser(uid)        // => attempts[]
   store.findOpen(uid, examId) // => attempt | null
   ```
   الشكل اللي بيتخزن: `{ id, examId, uid, owner, minutes, startedAt, endsAt, submittedAt,
   autoSubmitted, answers:{qid: value}, essayMarks:{qid: number}, result:{...} }`.
   (`test/` و`dev-server.js` مش محتاجين يتنقلوا للسايت.)

## الإعدادات (`lectureExams(options)`)

| الخيار | الافتراضي | المعنى |
|---|---|---|
| `basePath` | `/lecture-exams` | جذر المسارات |
| `examsDir` | `<repo>/exams` | مكان البنك |
| `dataDir` | `<repo>/data` | مكان ملف المحاولات (لو ممرّتش `store`) |
| `assetBase` | `''` | بادئة أصول السايت (`''` = نفس الدومين) |
| `currentUser` | `null` | `(req) => user` لربط المحاولة بالحساب |
| `durationsByKind` | `{lecture:[90,120], unit:[120,180], term:[180,240]}` | مدد افتراضية لما البنك ميحطهاش |
| `store` | JSON file | تخزين بديل (SQLite) |
| `isAdmin` | `null` | `(req) => boolean` — يسمح بحذف محاولات أي حد |
| `modelsDir` | `<repo>/models` | مكان مكتبة النماذج الاسترشادية |
| `testHooks` | `false` | مسارات اختبار (`/__test/...`) — **تسيبها false في البرودكشن** |

## النماذج الاسترشادية

قسم منفصل تمامًا عن الامتحانات، ومحتواه من agent البنك كملازم بخط اليد:

```
models/
  index.json
  arabic/model-01.pdf   (أو صور PNG/JPG)
```

- الصفحة: `/lecture-exams/models` — مقسّمة بالمادة، وكل كارت فيه العنوان والترم والصفحات والمدة والدرجات،
  وأزرار «افتح النموذج» و«تحميل» و«ملف الإجابات» (لو موجود).
- العارض: `/lecture-exams/models/f/<model_id>` — PDF جوه إطار، أو صورة لو الملف صورة.
- الملفات: `/lecture-exams/models/file/<model_id>/paper` و`/answers` (مسار محمي ضد الخروج من الفولدر).
- أي نموذج ملفه مش موجود بيتخطى مع سطر في اللوج، مش بيكسر الصفحة.
- العقد الكامل في `models/README.md`. و`modelsForSubject('arabic')` جاهزة لصفحة المادة.

## البنك لما الدرس ليه أكتر من مدرس

الفيزياء (وأي مادة ليها أكتر من مدرس) بتوصل بنسخة امتحان لكل `youtube_id` في نفس الفولدر:

```
physics/01-speed-vectors/
  exam.mkGyk0QTQS0.json        + exam.public.mkGyk0QTQS0.json
  exam.BPuXwLE0sc4.json        + exam.public.BPuXwLE0sc4.json
  exam.OHJEkR5UIbA.json        + exam.public.OHJEkR5UIbA.json
  answer-key.pdf  passages/
```

- التحميل بيمشي على `exams/index.json`: كل إدخال فيه `files.exam` و`files.public` و
  `teacher_ar` و`youtube_id`. أي فولدر مش في الفهرس بيتقرا باللف على `exam*.json`
  (مع تجاهل `exam.public*` وأي ملف مش `mybac-exam/v1`).
- `exams.forYoutube(id)` بيرجّع **نسخة المدرس صاحبة الفيديو ده بالظبط** (`lecture.youtube_id === id`)،
  ولو مفيش، بيرجع أي امتحان بيغطي الفيديو ده في `lecture_ids`. بيرجّع `null` لو مفيش.
- صفحة الامتحانات بتعرض الدرس **مرة واحدة** مهما كان عدد نسخه، وعليها «N نسخ — نسخة لكل مدرس»
  وأسماء المدرسين، عشان الصفحة ما تبقاش مليانة تكرار.

## عقد البيانات

المحرك بيقرا اللي agent البنك بيطلّعه زي ما هو: `exams/index.json` + فولدر لكل امتحان فيه
`exam.json` (بالإجابات) و`exam.public.json` (نسخة الطالب) و`passages/*.png` و`answer-key.pdf`.
الشرح الكامل في `exams/README.md`، والتحقق: `python3 exams/validate.py exams/arabic/<dir>/exam.json`.

حماية إضافية: لو `exam.public.json` فيه أي حقل إجابة بالغلط، المحرك بيشيله وقت التحميل وبيسجّل
خطأ في اللوج — القفل مش معتمد على إن البنك مثالي.

## لما البنك يكبر (دفعة جديدة)

مفيش أي تعديل كود مطلوب مع كل دفعة:

1. فكّ الدفعة فوق `exams/` (الفولدرات الجديدة + `index.json` المحدّث).
2. `python3 exams/validate.py <exam.json>` لو عايز تتأكد.
3. deploy.
4. افتح `GET /lecture-exams/api/bank` — لازم عدد الامتحانات يزيد، و`problems` تفضل `[]`.
   المحرك كمان بيلف على الفولدرات، فأي امتحان جديد ملفه موجود بيظهر حتى لو الفهرس اتأخر.

الامتحانات بتظهر لوحدها في قسمها (محاضرات / شاملة)، والدروس اللي ليها أكتر من مدرس بتتجمّع
في كارت واحد.

## التشغيل والاختبار محليًا

```bash
node dev-server.js                  # http://localhost:8099/lecture-exams
python3 test/run_all.py             # يشغّل التلات مجموعات (flow + levels + models) ≈ ٩٦ فحص
# أو واحدة واحدة:
LEX_TEST_HOOKS=1 node dev-server.js & bash test/flow.sh      # ٦٠ فحص
EXAMS_DIR=$PWD/test/fixtures/exams DATA_DIR=/tmp/lex-fix PORT=8100 LEX_TEST_HOOKS=1 node dev-server.js &
BASE=http://localhost:8100/lecture-exams DATA_DIR=/tmp/lex-fix bash test/levels.sh   # ٢٢ فحص للمستويات
```

`dev-server.js` بيحمّل `app.css` واللوجو من الدومين الحي (`ASSET_BASE`)، فالصفحات بتظهر بشكلها
النهائي بالظبط زي على السايت.
