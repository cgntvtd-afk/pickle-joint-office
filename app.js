/* 합동 비서실 — app logic (Supabase Realtime) */
(function () {
  "use strict";

  var cfg = window.OFFICE_CONFIG || {};
  var configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    cfg.SUPABASE_URL.indexOf("http") === 0 && cfg.SUPABASE_ANON_KEY.length > 20);

  var db = null;
  if (configured && window.supabase) {
    db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      realtime: { params: { eventsPerSecond: 10 } }
    });
  }

  var NICK_KEY = "jointOffice.nickname";
  var kind = "메모";
  var messages = [];
  var agendas = [];
  var presenceChannel = null;
  var msgChannel = null;
  var agendaChannel = null;
  var reloadTimer = null;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s); };

  /* ---------------- helpers ---------------- */
  function initials(name) {
    var n = String(name || "?").trim();
    if (!n) return "?";
    var first = n.replace(/\(.*\)/g, "").trim();
    return first ? first.slice(0, 1).toUpperCase() : "?";
  }

  function fmtTime(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var now = new Date();
    var diff = (now - d) / 1000;
    if (diff >= 0 && diff < 60) return "방금";
    if (diff >= 0 && diff < 3600) return Math.floor(diff / 60) + "분 전";
    var sameDay = d.toDateString() === now.toDateString();
    var hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    if (sameDay) return "오늘 " + hm;
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "어제 " + hm;
    return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + hm;
  }

  var toastTimer = null;
  function toast(msg, isErr) {
    var el = $("toast");
    el.textContent = msg;
    el.className = "toast" + (isErr ? " err" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  function setLive(state, text) {
    var pill = $("livePill");
    pill.className = "live-pill " + state;
    $("liveText").textContent = text;
  }

  /* ---------------- nickname ---------------- */
  function getNick() {
    try { return localStorage.getItem(NICK_KEY) || ""; } catch (e) { return ""; }
  }
  function setNick(v) {
    try { localStorage.setItem(NICK_KEY, v); } catch (e) {}
    renderNick();
    if (presenceChannel) { presenceChannel.untrack(); presenceChannel.track({ name: v }); }
  }
  function renderNick() {
    var n = getNick();
    var shown = n || "닉네임";
    $("nickName").textContent = shown;
    $("nickAvatar").textContent = initials(n);
    $("composerAs").textContent = shown;
    $("agendaAs").textContent = shown;
  }

  function askNick(force) {
    var modal = $("nickModal");
    $("nickInput").value = getNick();
    modal.hidden = false;
    setTimeout(function () { $("nickInput").focus(); }, 40);
  }

  function saveNick() {
    var v = $("nickInput").value.trim();
    if (!v) { $("nickInput").focus(); return; }
    if (v.length > 40) v = v.slice(0, 40);
    setNick(v);
    $("nickModal").hidden = true;
    toast("'" + v + "'(으)로 입장했습니다.");
  }

  /* ---------------- board: messages ---------------- */
  function renderMessages() {
    var list = $("msgList");
    var filter = $("msgFilter").value;
    var rows = messages.filter(function (m) { return filter === "all" || m.kind === filter; });
    list.innerHTML = "";

    if (!rows.length) {
      var e = document.createElement("div");
      e.className = "empty";
      e.innerHTML = "<b>아직 기록이 없습니다.</b>첫 메모를 남겨 보세요.";
      list.appendChild(e);
      return;
    }

    rows.forEach(function (m) {
      var card = document.createElement("article");
      card.className = "card msg";
      card.dataset.kind = m.kind;

      var av = document.createElement("div");
      av.className = "avatar";
      av.textContent = initials(m.author);

      var body = document.createElement("div");
      body.className = "msg-body";

      var head = document.createElement("div");
      head.className = "msg-head";
      var author = document.createElement("span");
      author.className = "msg-author";
      author.textContent = m.author;
      var b = document.createElement("span");
      b.className = "badge";
      b.dataset.kind = m.kind;
      b.textContent = m.kind;
      var t = document.createElement("span");
      t.className = "msg-time";
      t.textContent = fmtTime(m.created_at);
      head.appendChild(author); head.appendChild(b); head.appendChild(t);

      if (getNick() && m.author === getNick()) {
        var del = document.createElement("button");
        del.className = "btn danger-ghost";
        del.type = "button";
        del.textContent = "삭제";
        del.title = "이 기록 삭제";
        del.addEventListener("click", function () { deleteMessage(m); });
        head.appendChild(del);
      }

      var text = document.createElement("div");
      text.className = "msg-text";
      text.textContent = m.body;

      body.appendChild(head);
      body.appendChild(text);
      card.appendChild(av);
      card.appendChild(body);
      list.appendChild(card);
    });
  }

  function sortMessages() {
    messages.sort(function (a, b) {
      return new Date(b.created_at) - new Date(a.created_at) || b.id - a.id;
    });
  }

  function loadMessages() {
    if (!db) return;
    return db.from("office_messages")
      .select("id,author,kind,body,created_at")
      .order("created_at", { ascending: false })
      .limit(200)
      .then(function (res) {
        if (res.error) { toast("기록을 불러오지 못했습니다: " + res.error.message, true); return; }
        messages = res.data || [];
        sortMessages();
        renderMessages();
        renderActivity();
      });
  }

  function submitMessage(ev) {
    ev.preventDefault();
    if (!db) { toast("Supabase 설정이 필요합니다.", true); return; }
    var nick = getNick();
    if (!nick) { askNick(); return; }
    var tx = $("msgBody").value.trim();
    if (!tx) return;
    var btn = $("msgSubmit");
    btn.disabled = true;
    db.from("office_messages").insert({ author: nick, kind: kind, body: tx })
      .then(function (res) {
        btn.disabled = false;
        if (res.error) { toast("등록 실패: " + res.error.message, true); return; }
        $("msgBody").value = "";
        // realtime will usually deliver it; refresh in case the socket is down
        loadMessages();
      })
      .catch(function (err) { btn.disabled = false; toast("등록 실패: " + err.message, true); });
  }

  function deleteMessage(m) {
    if (!db) return;
    if (!confirm("이 기록을 삭제할까요?\n\n" + m.author + ": " + m.body.slice(0, 60))) return;
    db.from("office_messages").delete().eq("id", m.id).then(function (res) {
      if (res.error) { toast("삭제 실패: " + res.error.message, true); return; }
      messages = messages.filter(function (x) { return x.id !== m.id; });
      renderMessages();
      toast("삭제했습니다.");
    });
  }

  /* ---------------- agendas ---------------- */
  function addOptionInput(value) {
    var wrap = $("optionInputs");
    if (wrap.children.length >= 6) { toast("후보는 6개까지 추가할 수 있습니다."); return; }
    var input = document.createElement("input");
    input.type = "text";
    input.className = "field";
    input.autocomplete = "off";
    input.placeholder = "예: 2026-12-03 19:00";
    input.setAttribute("aria-label", "후보 날짜와 시간");
    input.value = value || "";
    wrap.appendChild(input);
  }

  // "2026-12-03 19:00", "2026.12.3 19:00", "12/3 19:00", "12월 3일 19시" 등을 허용
  function parseOption(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    var pm = /오후/.test(s), am = /오전/.test(s);
    s = s
      .replace(/년|월/g, "-")
      .replace(/일/g, " ")
      .replace(/시/g, ":")
      .replace(/분/g, "")
      .replace(/오후|오전/g, "")
      .replace(/([-./])\s+/g, "$1")
      .replace(/\s+/g, " ")
      .trim();

    var y = null, mo = null, d = null, hh = 19, mi = 0, m;
    m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:\s+(\d{1,2})(?::(\d{1,2}))?)?/);
    if (m) {
      y = +m[1]; mo = +m[2]; d = +m[3];
      if (m[4]) hh = +m[4];
      if (m[5]) mi = +m[5];
    } else {
      m = s.match(/^(\d{1,2})[-./](\d{1,2})(?:\s+(\d{1,2})(?::(\d{1,2}))?)?/);
      if (!m) return null;
      y = new Date().getFullYear(); mo = +m[1]; d = +m[2];
      if (m[3]) hh = +m[3];
      if (m[4]) mi = +m[4];
    }
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && hh >= 0 && hh <= 23 && mi >= 0 && mi <= 59)) return null;
    if (hh > 0 && hh < 12) {
      if (pm) hh += 12;
      else if (am) { /* 그대로 */ }
    } else if (hh === 12 && am) {
      hh = 0;
    }
    var dt = new Date(y, mo - 1, d, hh, mi);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function collectOptions() {
    var out = [];
    var bad = [];
    Array.prototype.forEach.call($("optionInputs").children, function (input) {
      var v = String(input.value || "").trim();
      if (!v) return;
      var d = parseOption(v);
      if (!d) { bad.push(v); input.style.borderColor = "#e6a8a0"; return; }
      input.style.borderColor = "";
      out.push(formatOption(d));
    });
    if (bad.length) {
      toast("날짜를 읽지 못했습니다: " + bad[0] + " (예: 2026-12-03 19:00)", true);
      return [];
    }
    // de-duplicate
    return out.filter(function (v, i) { return out.indexOf(v) === i; });
  }

  function formatOption(d) {
    var days = ["일", "월", "화", "수", "목", "금", "토"];
    return d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + " (" +
      days[d.getDay()] + ") " + String(d.getHours()).padStart(2, "0") + ":" +
      String(d.getMinutes()).padStart(2, "0");
  }

  function loadAgendas() {
    if (!db) return;
    return db.from("office_agendas")
      .select("id,title,note,created_by,created_at,office_options(id,label,position,office_votes(id,voter,choice,created_at))")
      .order("created_at", { ascending: false })
      .limit(60)
      .then(function (res) {
        if (res.error) { toast("안건을 불러오지 못했습니다: " + res.error.message, true); return; }
        agendas = res.data || [];
        renderAgendas();
      });
  }

  function renderAgendas() {
    var list = $("agendaList");
    list.innerHTML = "";
    if (!agendas.length) {
      var e = document.createElement("div");
      e.className = "empty";
      e.innerHTML = "<b>진행 중인 안건이 없습니다.</b>안건과 후보 날짜를 등록하면 참석 여부를 함께 체크할 수 있습니다.";
      list.appendChild(e);
      return;
    }
    var nick = getNick();

    agendas.forEach(function (a) {
      var card = document.createElement("article");
      card.className = "card agenda";

      var top = document.createElement("div");
      top.className = "agenda-top";
      var left = document.createElement("div");
      var h = document.createElement("h3");
      h.className = "agenda-title";
      h.textContent = a.title;
      var meta = document.createElement("div");
      meta.className = "agenda-meta";
      meta.textContent = a.created_by + " · " + fmtTime(a.created_at);
      left.appendChild(h); left.appendChild(meta);

      var del = document.createElement("button");
      del.className = "btn danger-ghost";
      del.type = "button";
      del.textContent = "안건 삭제";
      del.addEventListener("click", function () {
        if (!confirm("안건과 참석 표시를 모두 지울까요?\n\n" + a.title)) return;
        db.from("office_agendas").delete().eq("id", a.id).then(function (r) {
          if (r.error) { toast("삭제 실패: " + r.error.message, true); return; }
          loadAgendas();
        });
      });
      top.appendChild(left);

      if (nick && a.created_by === nick) top.appendChild(del);
      card.appendChild(top);

      if (a.note) {
        var note = document.createElement("p");
        note.className = "agenda-note";
        note.textContent = a.note;
        card.appendChild(note);
      }

      var opts = (a.office_options || []).slice().sort(function (x, y) { return x.position - y.position; });
      var optList = document.createElement("div");
      optList.className = "opt-list";

      opts.forEach(function (o) {
        var votes = o.office_votes || [];
        var mine = votes.filter(function (v) { return v.voter === nick; })[0] || null;
        var box = document.createElement("div");
        box.className = "opt" + (mine ? " mine" : "");

        var head = document.createElement("div");
        head.className = "opt-head";
        var label = document.createElement("span");
        label.className = "opt-label";
        label.textContent = o.label;

        var right = document.createElement("div");
        right.style.display = "flex";
        right.style.alignItems = "center";
        right.style.gap = "8px";

        var tally = document.createElement("span");
        tally.className = "opt-tally";
        var yes = votes.filter(function (v) { return v.choice === "참석"; }).length;
        var no = votes.filter(function (v) { return v.choice === "불참"; }).length;
        var mid = votes.filter(function (v) { return v.choice === "보류"; }).length;
        tally.textContent = "참석 " + yes + " · 불참 " + no + " · 보류 " + mid;

        var actions = document.createElement("div");
        actions.className = "opt-actions";
        ["참석", "불참", "보류"].forEach(function (choice) {
          var vb = document.createElement("button");
          vb.type = "button";
          vb.className = "vote-btn" + (mine && mine.choice === choice ? " on" : "");
          vb.dataset.choice = choice;
          vb.textContent = choice;
          vb.addEventListener("click", function () { vote(o.id, choice, mine); });
          actions.appendChild(vb);
        });

        right.appendChild(tally);
        right.appendChild(actions);
        head.appendChild(label);
        head.appendChild(right);
        box.appendChild(head);

        if (votes.length) {
          var vwrap = document.createElement("div");
          vwrap.className = "voters";
          votes.slice().sort(function (x, y) { return new Date(x.created_at) - new Date(y.created_at); })
            .forEach(function (v) {
              var chip = document.createElement("span");
              chip.className = "voter";
              chip.dataset.choice = v.choice;
              chip.textContent = v.voter + " " + v.choice;
              vwrap.appendChild(chip);
            });
          box.appendChild(vwrap);
        }

        optList.appendChild(box);
      });

      card.appendChild(optList);
      list.appendChild(card);
    });
  }

  function vote(optionId, choice, mine) {
    if (!db) return;
    var nick = getNick();
    if (!nick) { askNick(); return; }
    if (mine && mine.choice === choice) {
      // toggle off
      db.from("office_votes").delete().eq("id", mine.id).then(function (r) {
        if (r.error) { toast("변경 실패: " + r.error.message, true); return; }
        loadAgendas();
      });
      return;
    }
    db.from("office_votes")
      .upsert({ option_id: optionId, voter: nick, choice: choice }, { onConflict: "option_id,voter" })
      .then(function (r) {
        if (r.error) { toast("변경 실패: " + r.error.message, true); return; }
        loadAgendas();
      });
  }

  function submitAgenda(ev) {
    ev.preventDefault();
    if (!db) { toast("Supabase 설정이 필요합니다.", true); return; }
    var nick = getNick();
    if (!nick) { askNick(); return; }
    var title = $("agendaTitle").value.trim();
    if (!title) { toast("안건 제목을 입력해 주세요.", true); $("agendaTitle").focus(); return; }
    var note = $("agendaNote").value.trim();
    var opts = collectOptions();
    if (!opts.length) { toast("후보 날짜를 하나 이상 넣어 주세요.", true); return; }

    db.from("office_agendas").insert({ title: title, note: note || null, created_by: nick })
      .select("id").single()
      .then(function (res) {
        if (res.error) { toast("등록 실패: " + res.error.message, true); return; }
        var id = res.data.id;
        var rows = opts.map(function (label, i) { return { agenda_id: id, label: label, position: i }; });
        return db.from("office_options").insert(rows).then(function (r2) {
          if (r2.error) { toast("후보 등록 실패: " + r2.error.message, true); return; }
          $("agendaTitle").value = "";
          $("agendaNote").value = "";
          $("optionInputs").innerHTML = "";
          addOptionInput(); addOptionInput();
          loadAgendas();
          toast("안건을 등록했습니다.");
        });
      });
  }

  /* ---------------- presence ---------------- */
  function renderPresence() {
    if (!presenceChannel) return;
    var state = presenceChannel.presenceState();
    var people = [];
    Object.keys(state).forEach(function (key) {
      var metas = state[key] || [];
      metas.forEach(function (m) {
        if (m && m.name && people.indexOf(m.name) === -1) people.push(m.name);
      });
    });
    var me = getNick();
    if (me && people.indexOf(me) === -1) people.unshift(me);

    $("onlineCount").textContent = people.length;
    $("presenceCount").textContent = people.length + "명";
    $("presenceSub").textContent = people.length
      ? "이 페이지를 열어 둔 비서 " + people.length + "명이 접속 중입니다."
      : "이 페이지를 열어 둔 비서들이 실시간으로 표시됩니다.";

    var grid = $("presenceGrid");
    grid.innerHTML = "";
    if (!people.length) {
      var e = document.createElement("div");
      e.className = "empty";
      e.style.gridColumn = "1 / -1";
      e.innerHTML = "<b>접속 중인 비서가 없습니다.</b>이 페이지를 열면 여기에 표시됩니다.";
      grid.appendChild(e);
      return;
    }
    people.forEach(function (name) {
      var p = document.createElement("div");
      p.className = "person";
      var av = document.createElement("div");
      av.className = "avatar";
      av.textContent = initials(name);
      var txt = document.createElement("div");
      var n = document.createElement("div");
      n.className = "person-name";
      n.textContent = name;
      var s = document.createElement("div");
      s.className = "person-sub";
      s.textContent = name === me ? "나 · 접속 중" : "접속 중";
      txt.appendChild(n); txt.appendChild(s);
      p.appendChild(av); p.appendChild(txt);
      grid.appendChild(p);
    });
  }

  function renderActivity() {
    var box = $("activityList");
    if (!box) return;
    box.innerHTML = "";
    var cutoff = Date.now() - 24 * 3600 * 1000;
    var seen = {};
    var rows = [];
    messages.forEach(function (m) {
      var t = new Date(m.created_at).getTime();
      if (t < cutoff) return;
      var k = m.author;
      if (!seen[k]) { seen[k] = { name: k, count: 0, last: m.created_at }; rows.push(seen[k]); }
      seen[k].count++;
      if (new Date(m.created_at) > new Date(seen[k].last)) seen[k].last = m.created_at;
    });
    if (!rows.length) {
      var e = document.createElement("div");
      e.className = "empty";
      e.innerHTML = "<b>최근 활동이 없습니다.</b>";
      box.appendChild(e);
      return;
    }
    rows.forEach(function (r) {
      var row = document.createElement("div");
      row.className = "activity-row";
      var who = document.createElement("span");
      who.className = "who";
      who.textContent = r.name;
      var meta = document.createElement("span");
      meta.className = "muted small";
      meta.textContent = r.count + "건 · 마지막 " + fmtTime(r.last);
      row.appendChild(who); row.appendChild(meta);
      box.appendChild(row);
    });
  }

  /* ---------------- realtime wiring ---------------- */
  function scheduleAgendaReload() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(function () { loadAgendas(); }, 250);
  }

  function connect() {
    if (!db) {
      setLive("off", "설정 필요");
      $("setupBanner").hidden = false;
      renderMessages();
      renderAgendas();
      return;
    }
    setLive("", "연결 중");

    presenceChannel = db.channel("office-presence", {
      config: { presence: { key: getNick() || ("guest-" + Math.random().toString(36).slice(2, 8)) } }
    });
    presenceChannel
      .on("presence", { event: "sync" }, renderPresence)
      .on("presence", { event: "join" }, renderPresence)
      .on("presence", { event: "leave" }, renderPresence)
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") {
          setLive("on", "실시간 연결");
          if (getNick()) presenceChannel.track({ name: getNick() });
          renderPresence();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setLive("off", "연결 끊김");
        }
      });

    msgChannel = db.channel("office-messages")
      .on("postgres_changes", { event: "*", schema: "public", table: "office_messages" }, function (payload) {
        if (payload.eventType === "INSERT") {
          var m = payload.new;
          if (!messages.some(function (x) { return x.id === m.id; })) {
            messages.push(m);
            sortMessages();
            renderMessages();
            renderActivity();
          }
        } else if (payload.eventType === "DELETE") {
          messages = messages.filter(function (x) { return x.id !== payload.old.id; });
          renderMessages();
          renderActivity();
        } else if (payload.eventType === "UPDATE") {
          messages = messages.map(function (x) { return x.id === payload.new.id ? payload.new : x; });
          renderMessages();
        }
      })
      .subscribe();

    agendaChannel = db.channel("office-agendas")
      .on("postgres_changes", { event: "*", schema: "public", table: "office_agendas" }, scheduleAgendaReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "office_options" }, scheduleAgendaReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "office_votes" }, scheduleAgendaReload)
      .subscribe();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    renderNick();
    addOptionInput();
    addOptionInput();

    // tabs
    document.querySelectorAll(".tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".tab").forEach(function (b) {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".panel").forEach(function (p) { p.classList.remove("active"); });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        $("panel-" + btn.dataset.tab).classList.add("active");
      });
    });

    // kind picker
    $("kindPicker").addEventListener("click", function (ev) {
      var b = ev.target.closest(".kind");
      if (!b) return;
      document.querySelectorAll(".kind").forEach(function (x) { x.classList.remove("active"); });
      b.classList.add("active");
      kind = b.dataset.kind;
    });

    $("msgForm").addEventListener("submit", submitMessage);
    $("msgBody").addEventListener("keydown", function (ev) {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
        ev.preventDefault();
        $("msgForm").requestSubmit ? $("msgForm").requestSubmit() : submitMessage(ev);
      }
    });
    $("msgFilter").addEventListener("change", renderMessages);
    $("msgRefresh").addEventListener("click", function () { loadMessages(); toast("새로고침했습니다."); });

    $("agendaForm").addEventListener("submit", submitAgenda);
    $("addOption").addEventListener("click", function () { addOptionInput(); });
    $("agendaRefresh").addEventListener("click", function () { loadAgendas(); toast("새로고침했습니다."); });

    $("nickChip").addEventListener("click", function () { askNick(true); });
    $("nickSave").addEventListener("click", saveNick);
    $("nickInput").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); saveNick(); }
    });

    function tick() {
      var d = new Date();
      $("footClock").textContent = d.toLocaleString("ko-KR", { hour12: false });
    }
    tick();
    setInterval(tick, 30000);

    // first visit: ask for a name
    if (!getNick()) askNick();

    loadMessages();
    loadAgendas();
    connect();

    setInterval(function () {
      if (db && msgChannel && msgChannel.state !== "joined") { loadMessages(); }
    }, 60000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
