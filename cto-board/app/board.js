// [cto-board] 원본 보고판(board-export-1222/index.html)의 스크립트를 그대로 옮겼다.
// 바꾼 곳은 「[cto-board]」 표시가 있는 줄뿐이다: 자료를 읽고 쓰는 자리(api.db) · 파일 주소(api.mediaUrl) · 옛 보고판에만 있는 파일 한 줄.
/* eslint-disable */
export function startBoard(api) {
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function safeUrl(u) { return typeof u === "string" && (/^https:\/\//.test(u) || /^[\w][\w\-./]*$/.test(u)); }
  function openViewer(u, alt) {
    var v = el("div", "viewer"); v.setAttribute("role", "dialog"); v.setAttribute("aria-label", "그림 크게 보기");
    var top = el("div", "viewer-top"); var zoom = el("button", null, "원래 크기"); var close = el("button", null, "닫기");
    var body = el("div", "viewer-body"); var im = el("img", "fit"); setMedia(im, "src", u, null); im.alt = alt || ""; // [cto-board]
    function toggle() { var full = im.classList.toggle("full"); im.classList.toggle("fit", !full); zoom.textContent = full ? "화면에 맞춤" : "원래 크기"; }
    function shut() { document.removeEventListener("keydown", onKey); v.remove(); document.body.style.overflow = ""; }
    function onKey(e) { if (e.key === "Escape") shut(); }
    zoom.addEventListener("click", toggle); im.addEventListener("click", toggle); close.addEventListener("click", shut);
    body.addEventListener("click", function (e) { if (e.target === body) shut(); });
    document.addEventListener("keydown", onKey);
    top.appendChild(zoom); top.appendChild(close); body.appendChild(im); v.appendChild(top); v.appendChild(body);
    document.body.style.overflow = "hidden"; document.body.appendChild(v); close.focus();
  }
  function when(ts) {
    var d = new Date(ts); if (isNaN(d)) return String(ts || "");
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  // [cto-board] 상대 경로(그림 · 영상 · 자료)는 저장소 cto/<경로> 의 내려받기 주소로 바꿔 넣는다. 없는 파일은 그 자리를 한 줄로 바꾼다.
  function setMedia(node, attr, u, holder) {
    if (/^https:\/\//.test(u)) { node.setAttribute(attr, u); return; }
    api.mediaUrl(u).then(function (r) {
      if (r.url) { node.setAttribute(attr, r.url); if (node.tagName === "SOURCE" && node.parentNode && node.parentNode.load) node.parentNode.load(); return; }
      if (holder && holder.parentNode) holder.replaceWith(el("p", "gone", (r.missing ? "옛 보고판에 있음 · " : "파일을 불러오지 못했습니다 · ") + u));
    });
  }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var TABS = [["all", "전체"], ["firewood", "밤지기"], ["dugout", "덕아웃"], ["peerclub", "피어클럽"], ["kmong", "외주"], ["lightson", "점등"], ["sunrelight", "해로 가는 배"], ["walk-quiet", "워카"], ["verafable", "verafable"], ["ceothebusiness", "ceothebusiness"], ["common", "공통"]];
  var ALIAS = { "새 게임": "firewood", "밤지기": "firewood", "덕아웃": "dugout", "피어클럽": "peerclub", "크몽": "kmong", "외주": "kmong", "점등": "lightson", "워카": "walk-quiet" };
  function groupOf(project) { var p = ALIAS[project] || project; return TABS.some(function (t) { return t[0] === p && p !== "all"; }) ? p : "common"; }

  var db = null, items = [], answers = {}, entries = [], saving = false;
  var draft = {}; try { draft = JSON.parse(lsGet("cto-board-draft", "{}")) || {}; } catch (e) { draft = {}; }
  var filter = lsGet("cto-board-filter", "open"); if (["open", "todo", "saved", "working", "done"].indexOf(filter) < 0) filter = "open";
  var tab = "all", seenAtLoad = lsGet("cto-board-seen", ""), openIds = {}, showAllReports = false;
  function saveDraft() { lsSet("cto-board-draft", JSON.stringify(draft)); }

  function answerOf(id) { return answers[id] || null; }
  function current(id) {
    var d = draft[id], a = answerOf(id);
    return { choice: d && "choice" in d ? d.choice : (a ? a.choice || "" : ""), note: d && "note" in d ? d.note : (a ? (a.note || "") : "") };
  }
  function isDirty(id) {
    var d = draft[id]; if (!d) return false;
    var a = answerOf(id) || {}, c = current(id);
    return c.choice !== (a.choice || "") || c.note !== (a.note || "");
  }
  function dirtyIds() { return items.filter(function (it) { return it.status !== "done" && isDirty(it.id); }).map(function (it) { return it.id; }); }
  function needsAnswer(it) { if (it.status === "done" || !(it.options || []).length) return false; var a = answerOf(it.id); return !(a && a.choice) || isDirty(it.id); }
  function inTab(group) { return tab === "all" || tab === group; }
  function entryGroups(en) { var ps = en.projects && en.projects.length ? en.projects : ["CTO"]; return ps.map(groupOf); }

  function refreshBar() {
    var n = dirtyIds().length;
    $("save").disabled = saving || n === 0 || !db;
    if (saving) $("msg").textContent = "저장하는 중입니다.";
    else if (!db) $("msg").textContent = "지금은 읽기만 됩니다.";
    else if (n) $("msg").textContent = "저장하지 않은 선택이 " + n + "건 있습니다.";
    else if (!$("msg").dataset.keep) $("msg").textContent = "고른 것이 없습니다.";
  }

  function renderTabs() {
    var box = $("tabs"); if (!box) return; box.textContent = "";
    TABS.forEach(function (t) {
      var n = items.filter(function (it) { return needsAnswer(it) && (t[0] === "all" || groupOf(it.project) === t[0]); }).length;
      var b = el("button", "tab"); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(tab === t[0])); b.id = "tab-" + t[0];
      b.appendChild(el("span", null, t[1])); if (n) b.appendChild(el("span", "n", String(n)));
      b.addEventListener("click", function () { tab = t[0]; lsSet("cto-board-tab", tab); renderAll(); });
      box.appendChild(b);
    });
  }

  function mediaInto(box, o, alt) {
    var vids = (o.videos || []).filter(function (v) { return v && safeUrl(v.src); });
    if (vids.length) {
      var vg = el("div", "videos");
      vids.forEach(function (v) {
        var f = el("figure"); var vd = el("video"); vd.controls = true; vd.playsInline = true; vd.preload = "metadata"; setMedia(vd, "src", v.src, f); if (v.loop) vd.loop = true; // [cto-board]
        if (safeUrl(v.poster)) setMedia(vd, "poster", v.poster, null); // [cto-board]
        vd.setAttribute("aria-label", v.label || alt || "영상");
        f.appendChild(vd); if (v.label) f.appendChild(el("figcaption", null, v.label)); vg.appendChild(f);
      });
      box.appendChild(vg);
    }
    var imgs = (o.images || []).filter(safeUrl);
    if (imgs.length) {
      var g = el("div", "media");
      imgs.forEach(function (u) { var a = el("button"); a.type = "button"; a.setAttribute("aria-label", "그림 크게 보기"); var im = el("img"); setMedia(im, "src", u, a); im.alt = alt || ""; im.loading = "lazy"; a.appendChild(im); /* [cto-board] */ a.addEventListener("click", function () { openViewer(u, alt); }); g.appendChild(a); });
      g.appendChild(el("p", "hint", "그림을 누르면 크게 보입니다."));
      box.appendChild(g);
    }
    (o.embeds || []).forEach(function (em) {
      if (!em || !/^[\w][\w\-./]*\.html$/.test(em.path || "")) return;
      var det = el("details", "embed"); det.appendChild(el("summary", null, em.label || "자료 펼쳐 보기"));
      var host = el("div", "embed-body"); host.appendChild(el("p", "state", "불러오는 중입니다.")); det.appendChild(host);
      var loaded = false;
      det.addEventListener("toggle", function () {
        if (!det.open || loaded) return; loaded = true;
        // [cto-board] 자료 HTML 도 저장소에서 받는다. 없으면 「옛 보고판에 있음」.
        api.mediaUrl(em.path).then(function (m) { if (!m.url) { var er = new Error(m.missing ? "missing" : "bad"); er.missing = m.missing; throw er; } return fetch(m.url, { cache: "no-cache" }); }).then(function (r) { if (!r.ok) throw new Error("bad"); return r.text(); }).then(function (t) {
          var doc = new DOMParser().parseFromString(t, "text/html");
          doc.querySelectorAll("script,iframe,object,embed,link,meta,title").forEach(function (n) { n.remove(); });
          var base = em.path.indexOf("/") >= 0 ? em.path.slice(0, em.path.lastIndexOf("/") + 1) : "";
          doc.querySelectorAll("img[src],video[src],source[src]").forEach(function (n) { var s = n.getAttribute("src") || ""; if (/^[\w][\w\-.]*(\/[\w\-.]+)*\.(png|jpe?g|webp|gif|mp4)$/i.test(s)) { n.removeAttribute("src"); n.setAttribute("data-cto-src", base + s); } else if (!/^data:image\//.test(s)) n.remove(); });
          doc.querySelectorAll("[onclick]").forEach(function (n) { n.removeAttribute("onclick"); });
          var css = ""; doc.querySelectorAll("style").forEach(function (s) { css += s.textContent; s.remove(); });
          css = css.split(':root:not([data-theme="light"])').join(":host").split(':root[data-theme="dark"]').join(':host-context([data-theme="dark"])').split(":root").join(":host");
          var faces = css.match(/@font-face\s*\{[^}]*\}/g); if (faces) { var fs = document.createElement("style"); fs.textContent = faces.join("\n"); document.head.appendChild(fs); }
          host.textContent = "";
          var inner = el("div"); var sh = inner.attachShadow({ mode: "open" });
          var st = document.createElement("style"); st.textContent = css + " :host{display:block;font:16px/1.6 var(--font);color:var(--fg)} main{padding-block:8px 16px!important;max-width:none!important} h1{font-size:22px!important} h2{font-size:19px!important} img{cursor:zoom-in} img.zoom{max-width:none!important;width:auto!important;cursor:zoom-out}";
          sh.appendChild(st); var wrap = document.createElement("div"); wrap.innerHTML = doc.body.innerHTML; sh.appendChild(wrap);
          wrap.querySelectorAll("[data-cto-src]").forEach(function (n) { setMedia(n, "src", n.getAttribute("data-cto-src"), n.tagName === "SOURCE" ? null : n); }); // [cto-board]
          wrap.addEventListener("click", function (e) { if (e.target && e.target.tagName === "IMG") e.target.classList.toggle("zoom"); });
          if (wrap.querySelector("img")) host.appendChild(el("p", "zoom-hint", "그림을 누르면 원래 크기로 커집니다. 다시 누르면 돌아갑니다."));
          host.appendChild(inner);
        }).catch(function (e) { host.textContent = ""; if (e && e.missing) { host.appendChild(el("p", "gone", "옛 보고판에 있음 · " + em.path)); return; } /* [cto-board] */ loaded = false; host.appendChild(el("p", "state", "자료를 불러오지 못했습니다. 접었다가 다시 펼쳐 주세요.")); });
      });
      box.appendChild(det);
    });
    (o.links || []).forEach(function (l) { if (l && safeUrl(l.url)) { var a = el("a", null, l.label || l.url); var p = el("p"); setMedia(a, "href", l.url, p); /* [cto-board] */ a.target = "_blank"; a.rel = "noopener"; p.appendChild(a); box.appendChild(p); } });
  }

  function row(key, meta, title, stateText, stateCls) {
    var det = el("details", "row"); det.dataset.key = key; if (openIds[key]) det.open = true;
    det.addEventListener("toggle", function () { if (det.open) openIds[key] = 1; else delete openIds[key]; });
    var s = el("summary"); var m = el("div", "row-main");
    m.appendChild(el("span", "row-meta", meta)); m.appendChild(el("span", "row-title", title));
    s.appendChild(m); var st = el("span", "row-state" + (stateCls ? " " + stateCls : ""), stateText || ""); st.id = "rs-" + key; s.appendChild(st); s.appendChild(el("span", "chev"));
    det.appendChild(s); var body = el("div", "body"); det.appendChild(body);
    return { det: det, body: body };
  }

  function rowState(it) {
    var a = answerOf(it.id), picked = (it.options || []).filter(function (o) { return o.key === current(it.id).choice; })[0];
    if (isDirty(it.id)) return [(picked ? picked.label + " · " : "") + "저장 전", "todo"];
    if (a && a.choice) return [(picked ? picked.label : "답함") + (a.seenByCto ? " · 처리 중" : " · 저장됨"), "saved"];
    return ["고르기 전", "todo"];
  }
  function paintState(id) {
    var it = items.filter(function (x) { return x.id === id; })[0]; if (!it) return;
    var rs = $("rs-item-" + id); if (rs) { var r = rowState(it); rs.textContent = r[0]; rs.className = "row-state " + r[1]; }
    var st = $("state-" + id); if (!st) return; var a = answerOf(id);
    if (isDirty(id)) { st.className = "state dirty"; st.textContent = "아직 저장하지 않았습니다. 맨 아래 「저장」을 눌러 주세요."; }
    else if (a && (a.choice || a.note)) { st.className = "state saved"; st.textContent = when(a.savedAt) + " 저장됨. " + (a.seenByCto ? "CTO 가 읽었고 처리 중입니다." : "CTO 가 다음 확인 때 읽습니다."); }
    else { st.className = "state"; st.textContent = ""; }
  }

  function itemRow(it, open) {
    var rsv = !(it.options || []).length ? (it.status === "done" ? ["끝남", ""] : ["진행 중", "saved"]) : (open ? rowState(it) : ["끝남", ""]);
    var r = row("item-" + it.id, when(it.ts) + (isStale(it) ? " · 멈춤" : ""), it.short || it.title || it.id, rsv[0], rsv[1]), box = r.body;
    if (it.line) box.appendChild(el("p", "line1", it.line));
    if (it.short && it.title && it.title !== it.short) box.appendChild(el("p", "refline", it.title));
    var ex = el("div", "explain"); (it.explain || []).forEach(function (t) { ex.appendChild(el("p", /^제 판정\s*[:：]/.test(t) ? "verdict" : null, t)); }); if (ex.childNodes.length) box.appendChild(ex);
    if ((it.howToCheck || []).length) { box.appendChild(el("div", "sub", "확인하는 방법")); var ol = el("ol", "steps"); it.howToCheck.forEach(function (t) { ol.appendChild(el("li", null, t)); }); box.appendChild(ol); }
    if ((it.whatToJudge || []).length) { box.appendChild(el("div", "sub", "보실 것")); var ul = el("ul", "steps"); it.whatToJudge.forEach(function (t) { ul.appendChild(el("li", null, t)); }); box.appendChild(ul); }
    mediaInto(box, it, it.title);
    var cur = current(it.id), a = answerOf(it.id);
    if (open) {
      if (it.ctoNote) { var rn = el("div", "result"); rn.appendChild(el("b", null, "CTO 가 남긴 말")); String(it.ctoNote).split(/\n+/).forEach(function (t) { if (t.trim()) rn.appendChild(el("p", null, t)); }); box.appendChild(rn); }
      if (!(it.options || []).length) { if (it.result) { var rw = el("div", "result"); rw.appendChild(el("b", null, "지금까지")); String(it.result).split(/\n+/).forEach(function (t) { if (t.trim()) rw.appendChild(el("p", null, t)); }); box.appendChild(rw); } return r.det; }
      var fs = el("fieldset", "opts"); fs.appendChild(el("legend", "sub", "선택"));
      (it.options || []).forEach(function (o, i) {
        var lab = el("label", "opt"); var rd = el("input"); rd.type = "radio"; rd.name = "opt-" + it.id; rd.value = o.key; rd.id = "opt-" + it.id + "-" + i; rd.checked = cur.choice === o.key;
        rd.addEventListener("change", function () { draft[it.id] = draft[it.id] || {}; draft[it.id].choice = o.key; saveDraft(); paintState(it.id); renderTabs(); refreshBar(); });
        var t = el("span"); t.appendChild(el("b", null, o.label)); if (o.recommended) t.appendChild(el("span", "rec", "CTO 추천")); if (o.desc) t.appendChild(el("span", "d", o.desc));
        lab.appendChild(rd); lab.appendChild(t); fs.appendChild(lab);
      });
      box.appendChild(fs);
      var ta = el("textarea"); ta.id = "note-" + it.id; ta.placeholder = it.notePlaceholder || "덧붙일 말이 있으면 적어 주세요. 비워 둬도 됩니다."; ta.value = cur.note; ta.setAttribute("aria-label", "덧붙일 말");
      ta.addEventListener("input", function () { draft[it.id] = draft[it.id] || {}; draft[it.id].note = ta.value; saveDraft(); paintState(it.id); refreshBar(); });
      box.appendChild(ta);
      var st = el("div", "state"); st.id = "state-" + it.id; box.appendChild(st);
    } else {
      var picked = (it.options || []).filter(function (o) { return a && o.key === a.choice; })[0];
      var res = el("div", "result");
      res.appendChild(el("p", null, "고르신 것: " + (picked ? picked.label : (a && a.choice) || "선택 없음") + (a && a.note ? " — " + a.note : "")));
      if (it.result) res.appendChild(el("p", null, "처리: " + it.result));
      box.appendChild(res);
    }
    return r.det;
  }

  function keepFocus(fn) {
    var a = document.activeElement, id = a && a.id, pos = a && a.tagName === "TEXTAREA" ? [a.selectionStart, a.selectionEnd] : null, y = window.scrollY;
    fn();
    if (id) { var n = $(id); if (n) { n.focus({ preventScroll: true }); if (pos && n.setSelectionRange) n.setSelectionRange(pos[0], pos[1]); } }
    window.scrollTo(0, y);
  }

  // 상태: todo 고르기 전(또는 저장 전) · saved 저장했고 CTO 가 아직 안 읽음 · working CTO 가 읽고 처리 중 · done 끝남
  function stateOf(it) {
    if (it.status === "done") return "done";
    var a = answerOf(it.id);
    if (!(a && a.choice) || isDirty(it.id)) return "todo";
    return a.seenByCto ? "working" : "saved";
  }
  var FILTERS = [["open", "열린 것 전부"], ["todo", "답 대기"], ["saved", "저장됨 · 확인 전"], ["working", "처리 중"], ["done", "완료"]];
  var EMPTY = { open: "지금은 열려 있는 것이 없습니다.", todo: "답을 기다리는 것이 없습니다.", saved: "저장하고 확인을 기다리는 것이 없습니다.", working: "처리 중인 것이 없습니다.", done: "끝난 것이 아직 없습니다." };
  function matches(it, f) { var s = stateOf(it); return f === "open" ? s !== "done" : s === f; }

  function renderItems() {
    var mine = items.filter(function (it) { return inTab(groupOf(it.project)); });
    var fb = $("filters"); fb.textContent = "";
    FILTERS.forEach(function (f) {
      var n = mine.filter(function (it) { return matches(it, f[0]); }).length;
      var b = el("button", "filter"); b.type = "button"; b.id = "filter-" + f[0]; b.setAttribute("aria-pressed", String(filter === f[0]));
      b.appendChild(el("span", null, f[1])); b.appendChild(el("span", "n", String(n)));
      b.addEventListener("click", function () { filter = f[0]; lsSet("cto-board-filter", filter); renderAll(); });
      fb.appendChild(b);
    });
    var order = { todo: 0, saved: 1, working: 2, done: 3 };
    var list = mine.filter(function (it) { return matches(it, filter); }).sort(function (x, y) {
      if (filter === "done") return String(y.doneAt || y.ts).localeCompare(String(x.doneAt || x.ts));
      return order[stateOf(x)] - order[stateOf(y)] || (x.rank || 99) - (y.rank || 99) || String(y.ts).localeCompare(String(x.ts));
    });
    var o = $("open"); o.textContent = "";
    if (!list.length) o.appendChild(el("p", "empty", EMPTY[filter]));
    list.forEach(function (it) { var open = it.status !== "done"; o.appendChild(itemRow(it, open)); if (open) paintState(it.id); });
    var waiting = mine.filter(function (it) { return stateOf(it) === "todo"; }).length;
    $("open-count").textContent = waiting ? "답을 기다리는 것 " + waiting + "건" : "답을 기다리는 것 없음";
  }

  function renderEntries() {
    var r = $("reports"); r.textContent = "";
    var list = entries.filter(function (en) { return tab === "all" || entryGroups(en).indexOf(tab) >= 0; }).sort(function (x, y) { return String(y.ts).localeCompare(String(x.ts)); });
    if (!list.length) { r.appendChild(el("p", "empty", tab === "all" ? "아직 보고가 없습니다. 00시 · 06시 · 12시 · 18시에 하나씩 붙습니다." : "이 프로젝트에 해당하는 보고가 아직 없습니다.")); return; }
    var shown = showAllReports ? list : list.slice(0, 8);
    shown.forEach(function (en) {
      var isNew = seenAtLoad && String(en.ts) > seenAtLoad;
      var rr = row("entry-" + en.id, when(en.ts) + ((en.projects || []).length ? " · " + en.projects.join(" · ") : ""), en.title || "보고", isNew ? "새 보고" : "", isNew ? "todo" : ""), a = rr.body;
      if (en.summary) a.appendChild(el("p", null, en.summary));
      (en.sections || []).forEach(function (s) {
        if (tab !== "all" && s.project && groupOf(s.project) !== tab) return;
        a.appendChild(el("div", "sub", s.heading || "")); var ul = el("ul", "lines"); (s.lines || []).forEach(function (t) { ul.appendChild(el("li", null, t)); }); a.appendChild(ul);
      });
      mediaInto(a, en, en.title);
      r.appendChild(rr.det);
    });
    if (list.length > shown.length) { var b = el("button", "more", "지난 보고 " + (list.length - shown.length) + "건 더 보기"); b.type = "button"; b.addEventListener("click", function () { showAllReports = true; renderEntries(); }); r.appendChild(b); }
    if (entries.length) lsSet("cto-board-seen", entries.map(function (e) { return String(e.ts); }).sort().pop());
  }

  // 두 판: 질문(답이 필요한 것) · 한 일(진행 중인 일 + 끝난 일 · 보고). 칩 없이 판 자체를 나눈다.
  var view = lsGet("cto-board-view", "q"); if (view !== "q" && view !== "w") view = "q";
  function isQuestion(it) { return (it.options || []).length > 0; }
  function entryRow(en) {
    var isNew = seenAtLoad && String(en.ts) > seenAtLoad;
    var rr = row("entry-" + en.id, when(en.ts) + ((en.projects || []).length ? " · " + en.projects.join(" · ") : ""), en.title || "보고", isNew ? "새 보고" : "", isNew ? "todo" : ""), a = rr.body;
    if (en.summary) a.appendChild(el("p", null, en.summary));
    (en.sections || []).forEach(function (s) {
      if (tab !== "all" && s.project && groupOf(s.project) !== tab) return;
      a.appendChild(el("div", "sub", s.heading || "")); var ul = el("ul", "lines"); (s.lines || []).forEach(function (t) { ul.appendChild(el("li", null, t)); }); a.appendChild(ul);
    });
    mediaInto(a, en, en.title);
    return rr.det;
  }
  function sec(box, title, lead, nodes, emptyText) {
    var s = el("section"); var h = el("div", "sec-head"); h.appendChild(el("h2", null, title)); h.appendChild(el("span", "count", nodes.length + "건")); s.appendChild(h);
    if (lead) s.appendChild(el("p", "lead", lead));
    var list = el("div"); if (!nodes.length) list.appendChild(el("p", "empty", emptyText)); nodes.forEach(function (n) { list.appendChild(n); }); s.appendChild(list);
    box.appendChild(s); return list;
  }
  function renderViews() {
    var mine = items.filter(function (it) { return inTab(groupOf(it.project)); });
    var qTodo = mine.filter(function (it) { return isQuestion(it) && stateOf(it) === "todo"; });
    var qWait = mine.filter(function (it) { return isQuestion(it) && (stateOf(it) === "saved" || stateOf(it) === "working"); });
    var wOpen = mine.filter(function (it) { return !isQuestion(it) && it.status !== "done"; });
    var vb = $("views"); vb.textContent = "";
    [["q", "질문", qTodo.length, qTodo.length > 0], ["w", "한 일", wOpen.length, false]].forEach(function (v) {
      var b = el("button", "view-btn"); b.type = "button"; b.setAttribute("role", "tab"); b.id = "view-" + v[0]; b.setAttribute("aria-selected", String(view === v[0]));
      b.appendChild(el("span", null, v[1])); b.appendChild(el("span", "n" + (v[3] ? " hot" : ""), v[0] === "q" ? "답 대기 " + v[2] : "진행 중 " + v[2]));
      b.addEventListener("click", function () { view = v[0]; lsSet("cto-board-view", view); renderAll(); window.scrollTo(0, 0); });
      vb.appendChild(b);
    });
    var box = $("view"); box.textContent = "";
    var byRank = function (x, y) { return (x.rank || 99) - (y.rank || 99) || String(y.ts).localeCompare(String(x.ts)); };
    if (view === "q") {
      sec(box, "답을 기다리는 것", "고르고 맨 아래 「저장」을 누르시면 CTO 가 읽고 처리합니다.", qTodo.sort(byRank).map(function (it) { return itemRow(it, true); }), "지금 답을 기다리는 질문이 없습니다.");
      sec(box, "답하셨고 CTO 가 처리 중", "", qWait.sort(byRank).map(function (it) { return itemRow(it, true); }), "처리 중인 답이 없습니다.");
      qTodo.concat(qWait).forEach(function (it) { paintState(it.id); });
    } else {
      sec(box, "진행 중인 일", "답하실 것은 없습니다. 지금 담당이 하고 있는 일과 CTO 판정입니다.", wOpen.sort(function (x, y) { return String(y.ts).localeCompare(String(x.ts)); }).map(function (it) { return itemRow(it, true); }), "진행 중인 일이 없습니다.");
      var done = mine.filter(function (it) { return it.status === "done"; }).map(function (it) { return { t: String(it.doneAt || it.ts || ""), node: function () { return itemRow(it, isQuestion(it) ? false : true); } }; });
      var ens = entries.filter(function (en) { return tab === "all" || entryGroups(en).indexOf(tab) >= 0; }).map(function (en) { return { t: String(en.ts || ""), node: function () { return entryRow(en); } }; });
      var all = done.concat(ens).sort(function (x, y) { return y.t.localeCompare(x.t); });
      var shown = showAllReports ? all : all.slice(0, 10);
      var list = sec(box, "끝난 일 · 지난 보고", "새것이 맨 위", shown.map(function (x) { return x.node(); }), "끝난 일이 아직 없습니다.");
      if (all.length > shown.length) { var mb = el("button", "more", "지난 것 " + (all.length - shown.length) + "건 더 보기"); mb.type = "button"; mb.addEventListener("click", function () { showAllReports = true; renderAll(); }); list.appendChild(mb); }
      if (entries.length) lsSet("cto-board-seen", entries.map(function (e) { return String(e.ts); }).sort().pop());
    }
  }
  function isStale(it) { return it.status !== "done" && !isQuestion(it) && (Date.now() - new Date(it.ts).getTime()) > 3 * 864e5; }
  function labelOf(g) { var t = TABS.filter(function (x) { return x[0] === g; })[0]; return t ? t[1] : g; }
  function groupsInfo() {
    var gs = {};
    function get(g) { return gs[g] || (gs[g] = { id: g, items: [], entries: [] }); }
    items.forEach(function (it) { get(groupOf(it.project)).items.push(it); });
    entries.forEach(function (en) { entryGroups(en).forEach(function (g) { get(g).entries.push(en); }); });
    return Object.keys(gs).map(function (k) {
      var g = gs[k];
      g.todo = g.items.filter(function (it) { return isQuestion(it) && stateOf(it) === "todo"; });
      g.run = g.items.filter(function (it) { return !isQuestion(it) && it.status !== "done" && !isStale(it); });
      g.stale = g.items.filter(isStale);
      g.last = g.items.map(function (it) { return String(it.ts || ""); }).concat(g.entries.map(function (e) { return String(e.ts || ""); })).sort().pop() || "";
      if (g.todo.length) { g.st = "답할 것 " + g.todo.length; g.need = true; }
      else if (g.run.length) g.st = "진행 중 · " + when(g.run.map(function (x) { return String(x.ts); }).sort().pop());
      else if (g.stale.length) g.st = "멈춤 · " + when(g.last);
      else g.st = "끝남 · " + when(g.last);
      g.score = (g.todo.length ? 2 : 0) + (g.run.length ? 1 : 0);
      return g;
    }).sort(function (a, b) { return b.score - a.score || b.last.localeCompare(a.last); });
  }
  function renderBoard() {
    var gs = groupsInfo();
    if (!gs.length) return;
    if (!gs.some(function (g) { return g.id === tab; })) tab = gs[0].id;
    var ask = $("ask"); ask.textContent = "";
    var allTodo = []; gs.forEach(function (g) { g.todo.forEach(function (it) { allTodo.push([g, it]); }); });
    if (allTodo.length) {
      ask.appendChild(el("b", null, "답하실 것 " + allTodo.length + "개"));
      allTodo.forEach(function (p) { var b = el("button", "ask-link", labelOf(p[0].id) + " — " + (p[1].short || p[1].title)); b.type = "button"; b.addEventListener("click", function () { tab = p[0].id; openIds["item-" + p[1].id] = 1; lsSet("cto-board-tab", tab); renderAll(); }); var d = el("div"); d.appendChild(b); ask.appendChild(d); });
    }
    var pl = $("plist"); pl.textContent = "";
    gs.forEach(function (g) {
      var b = el("button", "pitem"); b.type = "button"; b.id = "proj-" + g.id; b.setAttribute("aria-current", String(g.id === tab));
      b.appendChild(el("span", "pn", labelOf(g.id))); b.appendChild(el("span", "ps" + (g.need ? " need" : ""), g.st));
      b.addEventListener("click", function () { tab = g.id; lsSet("cto-board-tab", tab); showAllReports = false; renderAll(); window.scrollTo(0, 0); });
      pl.appendChild(b);
    });
    var g = gs.filter(function (x) { return x.id === tab; })[0], box = $("view"); box.textContent = "";
    box.appendChild(el("h1", "pt", labelOf(g.id))); box.appendChild(el("p", "pnow", g.st));
    var heroIt = g.items.filter(function (it) { return (it.images || []).filter(safeUrl).length; }).sort(function (x, y) { return String(y.ts).localeCompare(String(x.ts)); })[0];
    if (heroIt) { var u = heroIt.images.filter(safeUrl)[0]; var hb = el("button", "hero"); hb.type = "button"; hb.setAttribute("aria-label", "그림 크게 보기"); var im = el("img"); setMedia(im, "src", u, hb); /* [cto-board] */ im.alt = heroIt.short || heroIt.title || ""; hb.appendChild(im); hb.addEventListener("click", function () { openViewer(u, im.alt); }); box.appendChild(hb); box.appendChild(el("p", "cap", (heroIt.short || heroIt.title) + " · " + when(heroIt.ts))); }
    var qs = g.items.filter(function (it) { return isQuestion(it) && stateOf(it) !== "done"; }).sort(function (x, y) { return (x.rank || 99) - (y.rank || 99); });
    if (qs.length) { sec(box, "답하실 것", "고르고 맨 아래 「저장」을 누르시면 CTO 가 읽고 처리합니다.", qs.map(function (it) { return itemRow(it, true); }), ""); qs.forEach(function (it) { paintState(it.id); }); }
    var flow = g.items.filter(function (it) { return qs.indexOf(it) < 0; }).map(function (it) { return { t: String(it.doneAt || it.ts || ""), node: function () { return itemRow(it, isQuestion(it) ? false : true); } }; })
      .concat(g.entries.map(function (en) { return { t: String(en.ts || ""), node: function () { return entryRow(en); } }; }))
      .sort(function (x, y) { return y.t.localeCompare(x.t); });
    var shown = showAllReports ? flow : flow.slice(0, 12);
    var list = sec(box, "한 일", "새것이 맨 위 · 누르면 펼쳐집니다", shown.map(function (x) { return x.node(); }), "아직 없습니다.");
    if (flow.length > shown.length) { var mb = el("button", "more", "지난 것 " + (flow.length - shown.length) + "건 더 보기"); mb.type = "button"; mb.addEventListener("click", function () { showAllReports = true; renderAll(); }); list.appendChild(mb); }
    if (entries.length) lsSet("cto-board-seen", entries.map(function (e) { return String(e.ts); }).sort().pop());
  }
  tab = ""; // 열 때마다 답할 것 · 진행 중인 프로젝트가 먼저
  function renderAll() { keepFocus(function () { renderBoard(); }); refreshBar(); var bar = document.querySelector(".bar"); if (bar) bar.hidden = dirtyIds().length === 0 && !items.some(function (it) { return isQuestion(it) && stateOf(it) === "todo" && (groupOf(it.project) === tab); }); }

  function renderStatus(s) {
    var box = $("status");
    if (!s) { box.textContent = "CTO 상태 정보가 아직 없습니다."; return; }
    var parts = [];
    if (s.lastCheck) parts.push("마지막 확인 " + (isNaN(new Date(s.lastCheck)) ? s.lastCheck : when(s.lastCheck)));
    var run = Array.isArray(s.running) ? s.running : (s.running ? [s.running] : []);
    if (run.length) parts.push("지금 도는 일: " + run.join(" · "));
    box.textContent = parts.join(" · ") || "대기 중";
  }
  function notice(t) { var n = $("notice"); n.textContent = t; n.hidden = !t; }

  $("save").addEventListener("click", async function () {
    if (!db || saving) return;
    var ids = dirtyIds(); if (!ids.length) return;
    saving = true; refreshBar();
    var ok = 0, bad = 0;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i], c = current(id);
      try { await db.doc("answers/" + id).set({ choice: c.choice, note: c.note, savedAt: new Date().toISOString(), seenByCto: false }); delete draft[id]; ok++; }
      catch (e) { bad++; }
    }
    saveDraft(); saving = false;
    $("msg").dataset.keep = "1";
    $("msg").textContent = bad ? ok + "건 저장, " + bad + "건은 저장하지 못했습니다. 잠시 뒤 「저장」을 다시 눌러 주세요." : ok + "건 저장했습니다. CTO 가 2시간 안에 읽고 처리합니다.";
    renderAll();
  });

  async function start() {
    var timer = setTimeout(function () { notice("자료를 아직 불러오지 못했습니다. 연결이 느리면 잠시 뒤에 나타납니다."); }, 10000);
    function arrived() { clearTimeout(timer); notice(""); }
    function failed() { clearTimeout(timer); notice("자료를 불러오지 못했습니다. 페이지를 다시 열어 주세요."); }
    try { db = await api.db(); } catch (e) { db = null; } // [cto-board] claude.ai 저장소 대신 Firebase(cto_*)
    if (!db) { clearTimeout(timer); notice("자료를 불러올 수 없습니다. 페이지를 다시 열어 주세요."); /* [cto-board] */ $("view").textContent = ""; $("status").textContent = ""; refreshBar(); return; }
    db.collection("items").onSnapshot(function (s) { items = s.docs.map(function (d) { var x = Object.assign({}, d.data()); x.id = d.id; return x; }); arrived(); renderAll(); }, failed);
    db.collection("answers").onSnapshot(function (s) { answers = {}; s.docs.forEach(function (d) { answers[d.id] = d.data(); }); renderAll(); }, failed);
    db.collection("entries").onSnapshot(function (s) { entries = s.docs.map(function (d) { var x = Object.assign({}, d.data()); x.id = d.id; return x; }); arrived(); renderAll(); }, failed);
    db.doc("meta/status").onSnapshot(function (s) { renderStatus(s.exists ? s.data() : null); }, function () {});
    refreshBar();
  }
  start();
}
