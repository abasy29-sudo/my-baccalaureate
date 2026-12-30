'use strict';
/**
 * «النماذج الاسترشادية» — the guidance-model library, kept separate from the
 * exam engine's own pages.
 *
 * The bank agent delivers one booklet per model (handwritten pages, PDF or
 * scanned images). This loader reads models/index.json and serves the files; a
 * subject with no model yet simply shows the empty state, so the section can go
 * live before the content does.
 *
 * models/index.json:
 * {
 *   "schema": "mybac-models/v1",
 *   "updated_at": "2026-12-30",
 *   "models": [
 *     {
 *       "model_id": "ar-model-01",
 *       "subject": { "slug": "arabic", "name_ar": "اللغة العربية" },
 *       "term": "term1",                        // term1 | term2 (optional)
 *       "scope_ar": "الترم الأول",              // label shown on the card
 *       "title_ar": "النموذج الاسترشادي الأول",
 *       "file": "arabic/model-01.pdf",           // relative to the models dir
 *       "answers_file": "arabic/model-01-answers.pdf",  // optional
 *       "pages": 12,
 *       "minutes": 180,                          // optional: how long it should take
 *       "marks": 80,                             // optional
 *       "notes_ar": "…"                          // optional one-liner
 *     }
 *   ]
 * }
 */
const fs = require('fs');
const path = require('path');

const SUBJECT_ORDER = ['arabic', 'history', 'english', 'physics'];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function loadModels(dir) {
  const state = { dir, models: [], subjects: new Map(), problems: [] };
  const indexPath = path.join(dir, 'index.json');
  if (!fs.existsSync(indexPath)) return state;

  let index;
  try {
    index = readJson(indexPath);
  } catch (err) {
    state.problems.push(`index.json: ${err.message}`);
    return state;
  }

  for (const raw of index.models || []) {
    const subject = raw.subject || {};
    const slug = subject.slug || '';
    const model = {
      id: raw.model_id,
      subjectSlug: slug,
      subject: subject.name_ar || slug,
      term: raw.term || '',
      scope: raw.scope_ar || (raw.term === 'term2' ? 'الترم الثاني' : raw.term === 'term1' ? 'الترم الأول' : ''),
      title: raw.title_ar || raw.model_id,
      file: raw.file || '',
      answersFile: raw.answers_file || '',
      pages: raw.pages || null,
      minutes: raw.minutes || null,
      marks: raw.marks || null,
      notes: raw.notes_ar || '',
    };
    if (!model.id || !model.file) {
      state.problems.push(`model without id/file: ${JSON.stringify(raw).slice(0, 80)}`);
      continue;
    }
    const filePath = path.join(dir, model.file);
    if (!fs.existsSync(filePath)) {
      state.problems.push(`${model.id}: file missing (${model.file})`);
      continue;
    }
    model.kind = /\.pdf$/i.test(model.file) ? 'pdf' : 'image';
    state.models.push(model);
    if (!state.subjects.has(slug)) {
      state.subjects.set(slug, { slug, name: model.subject, count: 0 });
    }
    state.subjects.get(slug).count += 1;
  }

  state.models.sort((a, b) => {
    const sa = SUBJECT_ORDER.indexOf(a.subjectSlug);
    const sb = SUBJECT_ORDER.indexOf(b.subjectSlug);
    if (sa !== sb) return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb);
    return String(a.id).localeCompare(String(b.id));
  });
  return state;
}

module.exports = { loadModels, SUBJECT_ORDER };
