'use strict';
/* يقرأ فيد يوتيوب الرسمي لكل مدرس ويصنّف الفيديوهات:
   ملخصات الدروس (الوحدة + الدرس) أو مراجعات، ويستبعد الشورتس/الترفيه/الصفوف التانية.
   الاستخدام: node scripts/youtube-sections.js [--json] */
const CHANNELS = [
  { key: 'eldahaby', name: 'مستر أحمد الدهبي', channel: 'UCzw157EYTqVJY2ZP_Dt-yFA', subject: 'history', tier: 'normal', grade: '2bac' },
  { key: 'adel', name: 'مستر أحمد عادل', channel: 'UCFRnk922CMuYcQACFBEomcg', subject: 'history', tier: 'normal', grade: 'mixed' },
  { key: 'gomaa', name: 'مستر جمعة السيد', channel: 'UCjViyKSzgSyETEOCbYaW0Dg', subject: 'history', tier: 'normal', grade: 'mixed' },
  { key: 'salah', name: 'مستر محمد صلاح', channel: 'UCdur25RCItdfoXA89ORWSkw', subject: 'arabic', tier: 'top', grade: 'mixed' },
  { key: 'maaboud', name: 'مستر عبد المعبود', channel: 'UCuFTsaKokXaSn3LlbvA9tdg', subject: 'physics', tier: 'top', grade: 'mixed' },
];

const NOISE = /(شورت|مسلسل|تيتانيك|تركاية|اكسبلور|فيديو|حلقة|كلام مؤرخين|شاهد عيان|باكدج|باكيدج|تفاصيل|هدية|شركة|رجالة|اعلان|إعلان)/;
const OTHER_GRADE = /(اولى ثانوي|أولى ثانوي|اولي ثانوي|تالته ثانوي|تالتة ثانوي|ثالثة ثانوي|اعدادي|إعدادي|3\s*ث|٣\s*ث|ثانوية عامة)/;
const SECONDARY_BAC = /(تانية بكالوريا|تانيه بكالوريا|2 بكالوريا|٢ بكالوريا|بكالوريا 2027|بكالوريا٢٠٢٧|بكالوريا ٢٠٢٧)/;

function unitOf(title) {
  const map = { 'الاولى': 1, 'الأولى': 1, 'اولى': 1, 'أولى': 1, 'التانية': 2, 'الثانية': 2, 'تانية': 2, 'تانيه': 2, 'التالتة': 3, 'الثالثة': 3, 'تالتة': 3 };
  const m = /الوحدة\s+(الاولى|الأولى|اولى|أولى|التانية|الثانية|تانية|تانيه|التالتة|الثالثة|تالتة)/.exec(title);
  return m ? map[m[1]] || 0 : 0;
}
function lessonOf(title) {
  const map = { 'الاول': 1, 'الأول': 1, 'اول': 1, 'أول': 1, 'التانى': 2, 'الثاني': 2, 'تاني': 2, 'التالت': 3, 'الثالث': 3, 'تالت': 3, 'الرابع': 4, 'رابع': 4, 'الخامس': 5, 'خامس': 5, 'السادس': 6 };
  const m = /الدرس\s+(الاول|الأول|اول|أول|التانى|الثاني|تاني|التالت|الثالث|تالت|الرابع|رابع|الخامس|خامس|السادس)/.exec(title);
  return m ? map[m[1]] || 0 : 0;
}
function classify(title) {
  const t = String(title || '');
  /* الفيزياء بتتقسّم «محاضرة N» مش وحدة/درس */
  const lec = /محاضرة\s*(\d{1,2})/.exec(t);
  if (lec && !OTHER_GRADE.test(t) && !NOISE.test(t)) {
    return { section: 'lessons', unit: Math.ceil(Number(lec[1]) / 8), lesson: Number(lec[1]), lecture: Number(lec[1]) };
  }
  if (OTHER_GRADE.test(t)) return { section: 'skip', why: 'صف تاني' };
  if (NOISE.test(t)) return { section: 'skip', why: 'مش درس' };
  const isReview = /مراجعة|مراجعات|المراجعة/.test(t);
  const unit = unitOf(t);
  const lesson = lessonOf(t);
  if (isReview) return { section: 'reviews', unit: unit || 0, lesson: 0 };
  if (unit || lesson) return { section: 'lessons', unit, lesson };
  if (SECONDARY_BAC.test(t)) return { section: 'lessons', unit: 0, lesson: 0 };
  return { section: 'skip', why: 'مش واضح' };
}

async function feedOnce(channelId, withHeaders) {
  const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId;
  const opts = withHeaders
    ? { headers: { 'accept-language': 'ar,en;q=0.8', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36', cookie: 'CONSENT=YES+1' } }
    : {};
  const res = await fetch(url, opts);
  const text = await res.text();
  return [...text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => {
    const e = m[1];
    const get = (re) => (re.exec(e) || [])[1] || '';
    return {
      id: get(/<yt:videoId>([^<]*)<\/yt:videoId>/),
      title: get(/<title>([^<]*)<\/title>/),
      published: get(/<published>([^<]*)<\/published>/).slice(0, 10),
    };
  });
}

/* يوتيوب بيردّ بشكل مختلف حسب الهيدرز، فبنجرب الاتنين */
async function feed(channelId) {
  let items = [];
  try { items = await feedOnce(channelId, false); } catch (e) { items = []; }
  if (!items.length) {
    try { items = await feedOnce(channelId, true); } catch (e) { items = []; }
  }
  return items;
}

async function main() {
  const out = [];
  for (const ch of CHANNELS) {
    let items = [];
    try { items = await feed(ch.channel); } catch (e) { items = []; }
    const videos = items.map((v) => Object.assign({}, v, classify(v.title)));
    out.push(Object.assign({}, ch, { count: items.length, videos }));
  }
  if (process.argv.includes('--json')) {
    process.stdout.write(JSON.stringify(out, null, 2));
    return;
  }
  for (const ch of out) {
    console.log('\n== ' + ch.name + (ch.tier === 'top' ? '  ⭐' : '') + ' — ' + ch.subject + ' — ' + ch.count + ' فيديو في الفيد');
    ch.videos.forEach((v) => {
      const where = v.section === 'reviews' ? `مراجعات${v.unit ? ' · و' + v.unit : ''}`
        : v.section === 'lessons' ? `ملخصات${v.unit ? ' · و' + v.unit : ''}${v.lesson ? ' · د' + v.lesson : ''}`
          : 'مستبعد (' + (v.why || '') + ')';
      console.log(`  ${v.published}  ${v.id}  ${where}  ${v.title.slice(0, 70)}`);
    });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
