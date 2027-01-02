'use strict';
/* قارئ صفحات الصور — المسار الافتراضي على الموبايل والتابلت.
   كل صفحة JPEG جاهزة من السيرفر (/files/:id/pages/:n)، مفيش pdf.js ولا canvas،
   فبيشتغل على أي جهاز. فيه تنقّل، عدّاد صفحات، تحميل متأخر + تحميل مسبق للصفحة اللي بعدها. */
function escHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function imageReaderPage(ctx, data) {
  const { file, lesson, subject } = data;
  const lang = ctx.lang;
  const title = lang === 'en' ? (file.title_en || file.title_ar) : file.title_ar;
  const backHref = lesson ? '/library/l/' + lesson.id : (subject ? '/library/s/' + subject.slug : '/library');
  const dl = file.allow_download ? `<a class="rd-dl" href="/files/${file.id}/content?download=1">تحميل</a>` : '';
  return `<!doctype html>
<html lang="${lang === 'en' ? 'en' : 'ar'}" dir="${lang === 'en' ? 'ltr' : 'rtl'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes">
<meta name="theme-color" content="#0b1020">
<title>${escHtml(title)}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;background:#0b1020;color:#e8ecf8;font-family:system-ui,"Segoe UI",Tahoma,sans-serif}
.rd-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;padding:8px 10px;padding-top:calc(8px + env(safe-area-inset-top,0px));background:#0b1020;border-bottom:1px solid #1e2742;font-size:14px}
.rd-bar a{color:#cfe0ff;text-decoration:none;border:1px solid #2a3757;border-radius:8px;padding:6px 10px;white-space:nowrap}
.rd-title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.rd-adv{background:#6c4cf1;border-color:#6c4cf1;color:#fff}
.rd-pages{padding:8px 8px 76px}
.rd-page{margin:0 auto 10px;max-width:1400px;background:#fff;border-radius:6px;overflow:hidden;min-height:60vh;display:flex;align-items:center;justify-content:center}
.rd-page img{display:block;width:100%;height:auto}
.rd-page .ph{color:#8a93ad;font-size:14px;padding:40px 0}
.rd-foot{position:fixed;inset-inline:0;bottom:0;z-index:6;display:flex;align-items:center;justify-content:center;gap:10px;padding:10px;padding-bottom:calc(10px + env(safe-area-inset-bottom,0px));background:#0b1020ee;border-top:1px solid #1e2742;backdrop-filter:blur(6px)}
.rd-foot button{min-width:56px;min-height:44px;border-radius:10px;border:1px solid #2a3757;background:#141c33;color:#e8ecf8;font-size:18px}
.rd-foot button:disabled{opacity:.4}
.rd-count{min-width:110px;text-align:center;font-size:14px;color:#cfe0ff}
</style>
</head>
<body>
<div class="rd-bar">
  <a href="${backHref}">رجوع</a>
  <span class="rd-title">${escHtml(title)}</span>
  <a class="rd-adv" href="/library/f/${file.id}?viewer=advanced">العارض المتقدم</a>
  ${dl}
</div>
<div class="rd-pages" id="pages"><div class="rd-page"><span class="ph">بيحمّل الملف…</span></div></div>
<div class="rd-foot">
  <button id="prev" aria-label="الصفحة السابقة">›</button>
  <span class="rd-count" id="count" dir="ltr">— / —</span>
  <button id="next" aria-label="الصفحة التالية">‹</button>
</div>
<script>
(function(){
  var fileId = ${Number(file.id)};
  var box = document.getElementById('pages');
  var count = document.getElementById('count');
  var prev = document.getElementById('prev'), next = document.getElementById('next');
  var total = 0, built = [], io = null, current = 1;
  var W = Math.min(1800, Math.max(900, Math.round((window.screen && screen.width ? screen.width : 900) * 1.6)));

  function src(n){ return '/files/' + fileId + '/pages/' + n + '?w=' + W; }

  function setCount(){
    count.textContent = total ? (current + ' / ' + total) : '— / —';
    prev.disabled = current <= 1;
    next.disabled = !total || current >= total;
  }

  function build(n){
    total = n;
    box.replaceChildren();
    built = [];
    if(!n){ box.innerHTML = '<div class="rd-page"><span class="ph">مش قادر أقرا عدد الصفحات.</span></div>'; setCount(); return; }
    for(var i = 1; i <= n; i++){
      var d = document.createElement('div');
      d.className = 'rd-page';
      d.dataset.n = i;
      d.innerHTML = '<span class="ph">صفحة ' + i + '</span>';
      box.appendChild(d);
      built.push(d);
    }
    setCount();
    /* أول صفحة تتحمّل فورًا من غير ما نستنى السكرول أو الـIntersectionObserver */
    if(built.length) { load(built[0], 1); current = 1; setCount(); preload(2); }
    if(io) io.disconnect();
    io = new IntersectionObserver(function(list){
      list.forEach(function(x){
        if(x.isIntersecting){
          var d = x.target, n2 = +d.dataset.n;
          load(d, n2);
          current = n2; setCount();
          preload(n2 + 1);
          preload(n2 - 1);
        }
      });
    }, {root: null, rootMargin: '600px 0px'});
    built.forEach(function(d){ io.observe(d); });
  }

  function load(d, n){
    if(d.dataset.done) return;
    d.dataset.done = '1';
    var img = new Image();
    img.decoding = 'async';
    img.loading = 'eager';
    img.alt = 'صفحة ' + n;
    img.onload = function(){ d.replaceChildren(img); };
    img.onerror = function(){ d.innerHTML = '<span class="ph">الصفحة ' + n + ' مش ظاهرة — جرّب تحديث الصفحة.</span>'; };
    img.src = src(n);
  }
  function preload(n){ if(n >= 1 && n <= total){ var i = new Image(); i.src = src(n); } }

  function go(n){
    if(n < 1 || n > total) return;
    current = n; setCount();
    var d = built[n-1];
    if(d){ load(d, n); d.scrollIntoView({behavior:'smooth', block:'start'}); }
  }
  prev.onclick = function(){ go(current - 1); };
  next.onclick = function(){ go(current + 1); };

  /* سحب بإصبع واحد على الحواف = الصفحة اللي بعدها/قبلها (السكرول العادي بيفضل شغال) */
  var tx = 0, ty = 0;
  box.addEventListener('touchstart', function(e){ if(e.touches.length === 1){ tx = e.touches[0].clientX; ty = e.touches[0].clientY; } }, {passive:true});
  box.addEventListener('touchend', function(e){
    if(e.changedTouches.length !== 1) return;
    var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    if(Math.abs(dx) > 80 && Math.abs(dy) < 60) go(dx > 0 ? current - 1 : current + 1);
  }, {passive:true});

  /* لو السيرفر اتأخر أو مش قادر يجهّز الصفحات، بنعرض رسالة + لينك يفتح الملف نفسه
     بدل ما الطالب يقف على «بيحمّل الملف…» للأبد. */
  function failText(t){
    box.innerHTML = '<div class="rd-page"><span class="ph">' + t + '</span></div>';
    count.textContent = '— / —';
  }
  var done = false;
  var timer = setTimeout(function(){
    if(done) return;
    done = true;
    failText('الملف بيتأخر في التجهيز. <a style="color:#9db8ff" href="/files/' + fileId + '/content" target="_blank" rel="noopener">افتح الملف نفسه</a>');
  }, 9000);
  fetch('/files/' + fileId + '/pages', {credentials:'same-origin'})
    .then(function(r){ return r.json(); })
    .then(function(j){
      if(done) return;
      done = true; clearTimeout(timer);
      var n = Number(j && j.pages) || 0;
      if(n) return build(n);
      failText('مش قادر أجهّز صفحات الملف دلوقتي. <a style="color:#9db8ff" href="/files/' + fileId + '/content" target="_blank" rel="noopener">افتح الملف نفسه</a>');
    })
    .catch(function(){
      if(done) return;
      done = true; clearTimeout(timer);
      failText('حصلت مشكلة في تحميل الملف. <a style="color:#9db8ff" href="/files/' + fileId + '/content" target="_blank" rel="noopener">افتح الملف نفسه</a>');
    });
})();
</script>
</body>
</html>`;
}

module.exports = { imageReaderPage };
