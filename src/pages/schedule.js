'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const DAY_NAMES = [
  { ar: 'الأحد', en: 'Sunday' }, { ar: 'الاتنين', en: 'Monday' }, { ar: 'التلات', en: 'Tuesday' },
  { ar: 'الأربع', en: 'Wednesday' }, { ar: 'الخميس', en: 'Thursday' }, { ar: 'الجمعة', en: 'Friday' },
  { ar: 'السبت', en: 'Saturday' },
];
const PRIORITIES = [
  { id: 'high', ar: 'مهم', en: 'High' },
  { id: 'normal', ar: 'عادي', en: 'Normal' },
  { id: 'low', ar: 'لاحقًا', en: 'Low' },
];

function hhmm(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function dayKey(d) { return d.toISOString().slice(0, 10); }
function startOfWeek(d) {
  const x = new Date(d.getTime());
  x.setHours(0, 0, 0, 0);
  return new Date(x.getTime() - x.getDay() * 86400000);
}
function subjectLabel(subjects, id, lang) {
  const s = subjects.find((x) => Number(x.id) === Number(id));
  return s ? (lang === 'en' ? s.name_en : s.name_ar) : '';
}

function taskCard(ctx, t, subjects, today) {
  const { lang } = ctx;
  const late = !t.done && t.day < today;
  return `<div class="sch-task ${t.done ? 'is-done' : ''} ${late ? 'is-late' : ''}">
    <form method="post" action="/schedule/toggle" class="sch-task__check">
      <input type="hidden" name="id" value="${t.id}"><input type="hidden" name="view" value="${esc(ctx.query.view || 'week')}">
      <button class="iconbtn" title="${L(lang, 'تم / لم يتم', 'Done / not done')}">${icon(t.done ? 'check' : 'flag')}</button>
    </form>
    <div class="sch-task__body">
      <strong>${esc(t.title)}</strong>
      <small>${hhmm(t.start_min)} · ${t.duration_min} ${L(lang, 'دقيقة', 'min')}${t.subject_id ? ' · ' + esc(subjectLabel(subjects, t.subject_id, lang)) : ''}</small>
    </div>
    ${badge(L(lang, (PRIORITIES.find((p) => p.id === t.priority) || PRIORITIES[1]).ar, (PRIORITIES.find((p) => p.id === t.priority) || PRIORITIES[1]).en), t.priority === 'high' ? 'brand' : 'muted')}
    <form method="post" action="/schedule/delete" onsubmit="return confirm('${L(lang, 'حذف المهمة؟', 'Delete this task?')}')">
      <input type="hidden" name="id" value="${t.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button>
    </form>
  </div>`;
}

function schedulePage(ctx, { tasks, subjects, view, anchor, weekStart, monthGrid, today, slots }) {
  const { lang } = ctx;
  slots = slots || [];
  const slotCard = (slot) => `<div class="sch-slot">
    <span class="sch-slot__ic">${icon('clock')}</span>
    <div class="sch-slot__body"><strong>${esc(slot.title || 'درس')}</strong><small>${hhmm(slot.start_min)} · ${slot.duration_min} ${L(lang, 'دقيقة', 'min')}${slot.teacher ? ' · ' + esc(slot.teacher) : ''}${slot.subject_id ? ' · ' + esc(subjectLabel(subjects, slot.subject_id, lang)) : ''}</small></div>
    <form method="post" action="/schedule/slot/delete" onsubmit="return confirm('${L(lang, 'حذف الموعد؟', 'Delete this lesson time?')}')"><input type="hidden" name="id" value="${slot.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
  </div>`;
  const addForm = `
    <form method="post" action="/schedule" class="form form--grid">
      <label class="field"><span>${L(lang, 'اليوم', 'Day')}</span><input class="input" type="date" name="day" value="${esc(anchor)}" required></label>
      <label class="field"><span>${L(lang, 'الساعة', 'Time')}</span><input class="input" type="time" name="time" value="16:00" required></label>
      <label class="field"><span>${L(lang, 'المدة (دقيقة)', 'Minutes')}</span><input class="input" type="number" name="duration" min="10" max="480" value="60"></label>
      <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id"><option value="">—</option>${subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
      <label class="field field--wide"><span>${L(lang, 'المهمة', 'Task')}</span><input class="input" name="title" required maxlength="120" placeholder="${L(lang, 'مثلاً: مراجعة فصل الكهربية', 'e.g. revise the electricity chapter')}"></label>
      <label class="field"><span>${L(lang, 'الأولوية', 'Priority')}</span><select class="input" name="priority">${PRIORITIES.map((p) => `<option value="${p.id}">${esc(L(lang, p.ar, p.en))}</option>`).join('')}</select></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'أضف للمذاكرة', 'Add to schedule')}</button></div>
    </form>`;

  let main = '';
  if (view === 'month') {
    const head = DAY_NAMES.map((d) => `<div class="sch-mhead">${esc(L(lang, d.ar, d.en))}</div>`).join('');
    const cells = monthGrid.map((cell) => {
      if (!cell.day) return '<div class="sch-mcell sch-mcell--empty"></div>';
      const count = cell.tasks.length;
      const done = cell.tasks.filter((t) => t.done).length;
      return `<a class="sch-mcell ${cell.key === today ? 'is-today' : ''}" href="/schedule?view=week&date=${cell.key}">
        <span class="sch-mcell__n">${Number(cell.key.slice(-2))}</span>
        ${count ? `<span class="sch-mcell__count">${done}/${count}</span>` : ''}
      </a>`;
    }).join('');
    main = `<section class="card"><div class="card__head"><h3>${L(lang, 'الشهر', 'Month')}</h3>
      <span class="tiny">${esc(anchor.slice(0, 7))}</span></div>
      <div class="sch-month">${head}${cells}</div></section>`;
  } else {
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(weekStart.getTime() + i * 86400000);
      const key = dayKey(d);
      const dayTasks = tasks.filter((t) => t.day === key).sort((a, b) => a.start_min - b.start_min);
      days.push(`<section class="card sch-day ${key === today ? 'is-today' : ''}">
        <div class="card__head"><h3>${esc(L(lang, DAY_NAMES[i].ar, DAY_NAMES[i].en))}</h3><span class="tiny">${esc(key)}</span></div>
        ${(() => { const daySlots = slots.filter((x) => Number(x.day) === i); return daySlots.length ? daySlots.map(slotCard).join('') : ''; })()}
        ${dayTasks.length ? dayTasks.map((t) => taskCard(ctx, t, subjects, today)).join('') : (slots.some((x) => Number(x.day) === i) ? '' : `<p class="empty-inline">${L(lang, 'فاضي', 'Free')}</p>`)}
      </section>`);
    }
    main = `<div class="sch-week">${days.join('')}</div>`;
  }

  const pending = tasks.filter((t) => !t.done && t.day < today).length;
  const body = `
  ${pageHead(ctx, L(lang, 'جدول المذاكرة', 'Study schedule'), L(lang, 'خطط أسبوعك: مهام بوقت ومدة وأولوية، وعلّم على اللي خلص.', 'Plan your week: tasks with a time, a duration and a priority. Tick off what is done.'),
    `<a class="btn btn--ghost btn--sm" href="/schedule?view=${view === 'week' ? 'month' : 'week'}&date=${esc(anchor)}">${icon('calendar')}${view === 'week' ? L(lang, 'عرض الشهر', 'Month view') : L(lang, 'عرض الأسبوع', 'Week view')}</a>`)}
  <div class="sch-toolbar">
    <a class="btn btn--ghost btn--sm" href="/schedule?view=${view}&date=${esc(dayKey(new Date(weekStart.getTime() - (view === 'month' ? 30 : 7) * 86400000)))}">${icon('back')}</a>
    <span class="tiny">${esc(view === 'month' ? anchor.slice(0, 7) : dayKey(weekStart) + ' → ' + dayKey(new Date(weekStart.getTime() + 6 * 86400000)))}</span>
    <a class="btn btn--ghost btn--sm" href="/schedule?view=${view}&date=${esc(dayKey(new Date(weekStart.getTime() + (view === 'month' ? 30 : 7) * 86400000)))}">${icon('next')}</a>
    ${pending ? `<form method="post" action="/schedule/move-unfinished"><button class="btn btn--ghost btn--sm">${icon('arrow')}${L(lang, `انقل ${pending} مهمة فاتت لليوم`, `Move ${pending} unfinished to today`)}</button></form>` : ''}
  </div>
  ${main}
  <section class="card"><div class="card__head"><h3>${L(lang, 'موعد درس ثابت', 'Recurring lesson time')}</h3><span class="tiny">${slots.length}</span></div>
    <p class="hint">${L(lang, 'بيتكرر كل أسبوع في نفس اليوم والوقت، وبيظهر في الجدول فوق، وبيجيلك تنبيه قبلها بنص ساعة.', 'Repeats every week on the same day and time, shows in the schedule above, and reminds you 30 minutes before.')}</p>
    ${slots.length ? `<div class="sch-slots">${slots.map((x) => `<div class="sch-slot sch-slot--row"><span class="sch-slot__day">${esc(L(lang, DAY_NAMES[x.day] ? DAY_NAMES[x.day].ar : '', DAY_NAMES[x.day] ? DAY_NAMES[x.day].en : ''))}</span><div class="sch-slot__body"><strong>${esc(x.title || 'درس')}</strong><small>${hhmm(x.start_min)} · ${x.duration_min} ${L(lang, 'دقيقة', 'min')}${x.teacher ? ' · ' + esc(x.teacher) : ''}</small></div><form method="post" action="/schedule/slot/delete"><input type="hidden" name="id" value="${x.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form></div>`).join('')}</div>` : ''}
    <form method="post" action="/schedule/slot" class="form form--grid">
      <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id"><option value="">—</option>${subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
      <label class="field"><span>${L(lang, 'المدرس', 'Teacher')}</span><input class="input" name="teacher" maxlength="80" placeholder="${L(lang, 'اسم المدرس', 'Teacher name')}"></label>
      <label class="field"><span>${L(lang, 'اليوم', 'Day')}</span><select class="input" name="day">${DAY_NAMES.map((d, i) => `<option value="${i}">${esc(L(lang, d.ar, d.en))}</option>`).join('')}</select></label>
      <label class="field"><span>${L(lang, 'الساعة', 'Time')}</span><input class="input" type="time" name="time" value="17:00" required></label>
      <label class="field"><span>${L(lang, 'المدة (دقيقة)', 'Minutes')}</span><input class="input" type="number" name="duration" min="15" max="300" value="60"></label>
      <label class="field field--wide"><span>${L(lang, 'عنوان الدرس (اختياري)', 'Lesson title (optional)')}</span><input class="input" name="title" maxlength="120" placeholder="${L(lang, 'مثلاً: مراجعة الوحدة الأولى', 'e.g. unit 1 revision')}"></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'أضف موعد درس', 'Add a lesson time')}</button></div>
    </form>
  </section>
  <section class="card"><div class="card__head"><h3>${L(lang, 'مهمة جديدة', 'New task')}</h3></div>${addForm}</section>`;
  return layout(ctx, { title: L(lang, 'جدول المذاكرة', 'Study schedule'), active: 'schedule', body });
}

module.exports = { schedulePage, PRIORITIES, DAY_NAMES, startOfWeek, dayKey, hhmm };
