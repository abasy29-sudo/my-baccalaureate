'use strict';
const { esc, L, icon, layout, pageHead, badge, countdownCard, avatar } = require('../views');

function barChart(labels, values, opts = {}) {
  const max = Math.max(1, ...values);
  const w = 100 / Math.max(1, values.length);
  const bars = values.map((v, i) => {
    const h = Math.round((v / max) * 100);
    return `<div class="chart__col" title="${esc(String(v))}">
      <div class="chart__bar" style="height:${h}%"></div>
      <span class="chart__label">${esc(labels[i] || '')}</span>
    </div>`;
  }).join('');
  return `<div class="chart ${opts.cls || ''}">${bars}</div>`;
}

function statsPage(ctx, s) {
  const { lang } = ctx;
  const level = Math.floor(Math.sqrt(s.xp / 50)) + 1;
  const nextXp = Math.pow(level, 2) * 50;
  const prevXp = Math.pow(level - 1, 2) * 50;
  const pct = Math.min(100, Math.round(((s.xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100));

  const subjectRows = s.bySubject.map((r) => `<tr>
    <td>${esc(lang === 'en' ? r.name_en : r.name_ar)}</td>
    <td>${Math.round((r.hours || 0) * 10) / 10}</td>
    <td>${r.right + r.wrong ? `${r.right}/${r.right + r.wrong}` : '—'}</td>
    <td>${r.right + r.wrong ? badge(`${Math.round((r.right / (r.right + r.wrong)) * 100)}%`, r.right / (r.right + r.wrong) >= 0.6 ? 'brand' : 'muted') : '—'}</td>
  </tr>`).join('');

  const badges = s.badges.map((b) => `<span class="xp-badge ${b.on ? 'is-on' : ''}" title="${esc(L(lang, b.ar, b.en))}">${icon('shield')}${esc(L(lang, b.ar, b.en))}</span>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'الإحصائيات', 'Statistics'), L(lang, 'كل اللي عملته في مكان واحد: ساعات، محاضرات، ملازم، امتحانات، ونقاط قوتك وضعفك.', 'Everything you have done in one place: hours, lectures, booklets, exams, and where you are strong or weak.'))}
  ${countdownCard(ctx)}
  <section class="card profile-strip">
    ${avatar(ctx.user, 'avatar--lg')}
    <div class="profile-strip__text">
      <strong>${esc(ctx.user.name || '')}</strong>
      <small>${L(lang, `المستوى ${level} · ${s.xp} نقطة`, `Level ${level} · ${s.xp} XP`)}</small>
    </div>
    <a class="btn btn--ghost btn--sm" href="/settings">${L(lang, 'غيّر صورتك', 'Change your photo')}</a>
  </section>
  <div class="stats">
    <div class="stat"><div><div class="stat__value">${Math.round(s.hours * 10) / 10}</div><div class="stat__label">${L(lang, 'ساعة مذاكرة', 'study hours')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${s.lecturesDone}</div><div class="stat__label">${L(lang, 'محاضرة خلصتها', 'lectures finished')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${s.booklets}</div><div class="stat__label">${L(lang, 'ملزمة فتحتها', 'booklets opened')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${s.exams}</div><div class="stat__label">${L(lang, 'امتحان', 'exams')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${s.avg}%</div><div class="stat__label">${L(lang, 'متوسط الامتحانات', 'exam average')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${s.right}/${s.right + s.wrong}</div><div class="stat__label">${L(lang, 'صح / غلط', 'right / wrong')}</div></div></div>
  </div>

  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'المستوى', 'Level')}</h3><span class="tiny">${s.xp} XP</span></div>
      <div class="level">
        <div class="level__num">${level}</div>
        <div class="level__bar"><div class="level__fill" style="width:${pct}%"></div></div>
        <p class="hint">${L(lang, `${nextXp - s.xp} نقطة للمستوى اللي بعده`, `${nextXp - s.xp} XP to the next level`)}</p>
      </div>
      <div class="xp-badges">${badges}</div>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'آخر ٧ أيام', 'Last 7 days')}</h3></div>
      ${barChart(s.weekLabels, s.weekValues)}
      <p class="hint">${L(lang, 'الأعمدة بعدد النشاطات في اليوم (محاضرة، امتحان، بطاقة، مهمة).', 'Bars count activity per day (lecture, exam, card, task).')}</p>
    </section>
  </div>

  <section class="card">
    <div class="card__head"><h3>${L(lang, 'موادك', 'Your subjects')}</h3></div>
    <div class="table-wrap"><table class="table"><thead><tr>
      <th>${L(lang, 'المادة', 'Subject')}</th><th>${L(lang, 'ساعات', 'Hours')}</th><th>${L(lang, 'صح/غلط', 'Right/wrong')}</th><th>${L(lang, 'الدقة', 'Accuracy')}</th>
    </tr></thead><tbody>${subjectRows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش بيانات لسه.', 'No data yet.')}</p></td></tr>`}</tbody></table></div>
  </section>

  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'نقاط قوتك', 'Strong points')}</h3></div>
      ${s.strong.length ? `<div class="chips">${s.strong.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : `<p class="empty-inline">${L(lang, 'لسه مش باين — حل شوية أسئلة.', 'Not enough data yet — answer some questions.')}</p>`}
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'نقاط ضعفك', 'Weak points')}</h3></div>
      ${s.weak.length ? `<div class="chips">${s.weak.map((x) => `<span class="chip chip--warn">${esc(x)}</span>`).join('')}</div>
      <a class="btn btn--primary btn--sm" href="/exams">${icon('exam')}${L(lang, 'امتحان على نقاط ضعفي', 'Exam on my weak points')}</a>` : `<p class="empty-inline">${L(lang, 'مفيش ضعف واضح لحد دلوقتي.', 'No clear weak spot yet.')}</p>`}
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الإحصائيات', 'Statistics'), active: 'stats', body });
}

module.exports = { statsPage, barChart };
