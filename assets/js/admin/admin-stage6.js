/* Gate 4 Stage 6 — Freebies, Media Library & Audio Player admin visibility.
   Layer over the existing admin-inline.js contracts only:
   - Settings save: PATCH /api/admin-data {kind:"setting",key,value} via the
     existing saveSetting() (freebies / audio_player payloads unchanged).
   - Uploads: existing signed routes only (freebie MP3 POST /api/admin-upload
     {fileName,fileSize,category}; cover/media image + MP3 via the existing
     uploadAdminImage/uploadAdminAudio; legacy track assetType "audio-player").
   - No backend/API/DB/auth/storage-policy/public-player change. Nothing here
     auto-saves, auto-publishes, auto-deletes an old file, or cleans orphans.
     Staged cleanup on Save stays the existing server behaviour.
   - F-02 is NOT fixed or worsened: a scheduled Freebie still enters the
     bottom-player pool before release (existing public behaviour); the admin
     now labels that honestly wherever it is shown. */
(function () {
  "use strict";
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const escHtml = typeof esc === "function" ? esc : (v) => String(v == null ? "" : v)
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDateOnly(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "").trim());
    if (!m) return String(v || "no date");
    return Number(m[3]) + " " + (MONTHS[Number(m[2]) - 1] || m[2]) + " " + m[1];
  }
  function fmtBytes(n) {
    if (!Number.isFinite(n) || n < 0) return "";
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }

  /* ---------------- single admin preview (one at a time, no autoplay) --- */
  const origStopPlaylist = typeof stopPlaylist === "function" ? stopPlaylist : null;
  let preview = null; // {audio, btn, url}
  function resetPlayBtn(btn) {
    if (!btn) return;
    btn.classList.remove("is-playing");
    btn.textContent = "▶";
    btn.setAttribute("aria-label", "Play preview");
    btn.setAttribute("aria-pressed", "false");
  }
  function stopPreview() {
    if (preview) {
      try { preview.audio.pause(); } catch (e) { /* already stopped */ }
      resetPlayBtn(preview.btn);
      preview = null;
    }
    if (origStopPlaylist) origStopPlaylist();
  }
  function pauseNativeAudios(except) {
    qa("audio").forEach((a) => { if (a !== except && !a.paused) a.pause(); });
  }
  function togglePreview(btn, url) {
    url = String(url || "").trim();
    if (!btn || !url) return;
    if (preview && preview.btn === btn) { stopPreview(); return; }
    stopPreview();
    pauseNativeAudios(null);
    const audio = new Audio(url);
    audio.preload = "none";
    preview = { audio, btn, url };
    btn.classList.add("is-playing");
    btn.textContent = "❚❚";
    btn.setAttribute("aria-label", "Stop preview");
    btn.setAttribute("aria-pressed", "true");
    audio.addEventListener("ended", () => { if (preview && preview.audio === audio) stopPreview(); });
    audio.addEventListener("error", () => {
      if (preview && preview.audio === audio) stopPreview();
      markAudioMaybeBroken(url);
      showToast("Preview could not play — the audio may be broken. Check the file URL.", "error");
    });
    const p = audio.play();
    if (p && p.catch) p.catch(() => {
      if (preview && preview.audio === audio) stopPreview();
      showToast("Preview could not play. Check the preview/download URL.", "error");
    });
  }
  function markAudioMaybeBroken(url) {
    if (typeof pvProbeCache !== "undefined" && pvProbeCache && url) {
      pvProbeCache.set(url, { state: "warn" });
      if (typeof pvUpdatePoolStatus === "function") pvUpdatePoolStatus(url);
      updatePoolHealth();
    }
  }
  // Existing freebie/legacy play buttons route through the same manager.
  if (typeof togglePlaylist === "function") {
    togglePlaylist = function (btn) { togglePreview(btn, btn && btn.dataset.playUrl); };
  }
  if (typeof stopPlaylist === "function") stopPlaylist = stopPreview;
  document.addEventListener("play", (e) => {
    if (e.target && e.target.tagName === "AUDIO") { stopPreview(); pauseNativeAudios(e.target); }
  }, true);
  window.addEventListener("hashchange", stopPreview);

  /* ---------------- upload pending registry (R-08 pattern) -------------- */
  const pendingByKey = new Map(); // key -> Set<seq>
  const latestSeq = new Map();    // key -> seq that may apply its result
  const retryJobs = new Map();    // key -> {file, run}
  let seqCounter = 0;
  const saving = { freebies: false, audio: false };
  const savedUploadIds = new Set(); // freebie ids whose upload was then saved

  function clearSavedUpload(key) {
    // A new (or failed) upload on a record voids its earlier "Saved" label,
    // so syncFreebieChrome can never repaint it over Uploaded/error/Retry.
    const m = /^freebie:([^:]+):/.exec(key);
    if (m) savedUploadIds.delete(m[1]);
  }
  function beginUpload(key) {
    clearSavedUpload(key);
    const seq = ++seqCounter;
    latestSeq.set(key, seq);
    if (!pendingByKey.has(key)) pendingByKey.set(key, new Set());
    pendingByKey.get(key).add(seq);
    syncSaveStates();
    // Lock legacy add/remove/move chrome the moment the upload starts.
    if (key.startsWith("legacy:") && typeof syncAudioChrome === "function") syncAudioChrome(false);
    return seq;
  }
  function endUpload(key, seq) {
    const set = pendingByKey.get(key);
    if (set) { set.delete(seq); if (!set.size) pendingByKey.delete(key); }
    syncSaveStates();
    if (key.startsWith("legacy:") && typeof syncAudioChrome === "function") syncAudioChrome(false);
  }
  function isCurrent(key, seq, row) {
    return latestSeq.get(key) === seq && (!row || row.isConnected);
  }
  function supersede(key) { latestSeq.set(key, ++seqCounter); }
  function anyPending(prefix) {
    for (const [key, set] of pendingByKey) if (key.startsWith(prefix) && set.size) return true;
    return false;
  }
  function syncSaveStates() {
    const fb = q("#saveFreebies"), ab = q("#saveAudioPlayer");
    if (fb && !saving.freebies) {
      const busy = anyPending("freebie:");
      fb.disabled = busy;
      fb.title = busy ? "Save is disabled until every upload finishes." : "";
      if (busy) setText(q("#freebieDirty"), "Unsaved changes — upload in progress; Save disabled until it finishes");
    }
    if (ab && !saving.audio) {
      const busy = anyPending("legacy:");
      ab.disabled = busy;
      ab.title = busy ? "Save is disabled until every upload finishes." : "";
      if (busy) setText(q("#audioDirty"), "Unsaved changes — upload in progress; Save disabled until it finishes");
    }
    if (saving.freebies) { const a = q("#addFreebie"); if (a) a.disabled = true; }
    // Legacy add/remove/move stay locked for the whole upload: adding or
    // removing a row re-renders every row, detaching the uploading row and
    // dropping its result. Recomputed here so the lock holds from upload
    // start to finish, not only when syncAudioChrome happens to run.
    const legacyBusy = saving.audio || anyPending("legacy:");
    const legacyRows = qa(".audio-track-row");
    const addTrack = q("#addAudioTrack");
    if (addTrack) addTrack.disabled = legacyBusy || legacyRows.length >= 12;
    legacyRows.forEach((row, i) => {
      const remove = q("[data-remove-audio-track]", row);
      if (remove) remove.disabled = legacyBusy;
      qa("[data-s6-move]", row).forEach((b) => {
        b.disabled = legacyBusy || (b.dataset.s6Move === "up" ? i === 0 : i === legacyRows.length - 1);
      });
    });
    const mediaBusy = anyPending("media:");
    const label = q(".media-upload"), input = q("#mediaUploadInput");
    if (label) label.classList.toggle("is-disabled", mediaBusy);
    if (input) input.disabled = mediaBusy;
  }
  window.addEventListener("beforeunload", (e) => {
    if (saving.freebies || saving.audio || anyPending("media:")) { e.preventDefault(); e.returnValue = ""; }
  });

  function setStatus(el, message, state, retryKey) {
    if (!el) return;
    el.dataset.s6UploadState = state || "idle";
    const details = el.closest && el.closest("details");
    if (details && state && state !== "idle") details.open = true;
    if (el.dataset.state !== undefined) el.dataset.state = state === "uploaded" || state === "saved" ? "success" : state;
    el.textContent = message;
    if (retryKey && retryJobs.has(retryKey)) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn alt s6-retry"; b.textContent = "Retry upload";
      b.dataset.s6Retry = retryKey;
      el.appendChild(b);
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-s6-retry]");
    if (!b) return;
    const job = retryJobs.get(b.dataset.s6Retry);
    if (job) { retryJobs.delete(b.dataset.s6Retry); job.run(job.file, true); }
  });

  /* ---------------- toolbars -------------------------------------------- */
  const freebieView = { filter: "all", sort: "manual" };
  const mediaView = { view: "grid", sort: "name", refs: "all" };

  function buildToolbars() {
    const fp = q("#freebiesPanel");
    if (fp && !q("[data-s6-freebie-tools]", fp)) {
      const bar = document.createElement("div");
      bar.className = "s6-toolbar"; bar.dataset.s6FreebieTools = "1";
      bar.innerHTML =
        '<label class="s6-filter">Status<select id="s6FreebieFilter" aria-label="Filter freebies by status">' +
        '<option value="all">All statuses</option><option value="published">Live</option>' +
        '<option value="scheduled">Scheduled</option><option value="draft">Draft</option></select></label>' +
        '<label class="s6-filter">Sort (view only)<select id="s6FreebieSort" aria-label="Sort freebies">' +
        '<option value="manual">Manual order (saved)</option><option value="newest">Release date, newest</option>' +
        '<option value="oldest">Release date, oldest</option><option value="title">Title A–Z</option></select></label>' +
        '<p class="s6-note">Use ↑ ↓ on a row to change the saved order. Sorting only changes this view. ' +
        '<b>Scheduled releases:</b> download stays locked until the release date, but the preview already ' +
        'plays in the bottom player pool before release (existing behaviour, F-02).</p>';
      const anchor = q(".list-toolbar", fp);
      if (anchor) anchor.after(bar); else fp.appendChild(bar);
      q("#s6FreebieFilter").addEventListener("change", (e) => { freebieView.filter = e.target.value; syncFreebieChrome(false); });
      q("#s6FreebieSort").addEventListener("change", (e) => { freebieView.sort = e.target.value; syncFreebieChrome(false); });
    }
    const mp = q("#mediaPanel");
    if (mp && !q("[data-s6-media-tools]", mp)) {
      const bar = document.createElement("div");
      bar.className = "s6-toolbar"; bar.dataset.s6MediaTools = "1";
      bar.innerHTML =
        '<label class="s6-filter">References<select id="s6MediaRefs" aria-label="Filter media by reference">' +
        '<option value="all">All files</option><option value="referenced">Referenced by loaded content</option>' +
        '<option value="session">Uploaded this session</option></select></label>' +
        '<label class="s6-filter">Sort<select id="s6MediaSort" aria-label="Sort media">' +
        '<option value="name">Name</option><option value="type">Type</option>' +
        '<option value="used">Most referenced</option></select></label>' +
        '<span class="s6-viewtoggle" role="group" aria-label="Media view">' +
        '<button type="button" data-s6-media-view="grid" class="is-active" aria-pressed="true">Grid</button>' +
        '<button type="button" data-s6-media-view="list" aria-pressed="false">List</button></span>' +
        '<p class="s6-note">Drop an image or MP3 anywhere on this panel, or use Upload. ' +
        'There is no delete here: referenced files are removed by removing the reference in content and ' +
        'saving that page (existing staged cleanup); unreferenced Storage files are not listed, so nothing ' +
        'here is ever labelled “unused”.</p>' +
        '<p class="s6-upload-status" id="s6MediaUploadStatus" role="status"></p>';
      const anchor = q("#mediaCount", mp);
      if (anchor) anchor.before(bar); else mp.appendChild(bar);
      q("#s6MediaRefs").addEventListener("change", (e) => { mediaView.refs = e.target.value; renderMedia(); });
      q("#s6MediaSort").addEventListener("change", (e) => { mediaView.sort = e.target.value; renderMedia(); });
      qa("[data-s6-media-view]", bar).forEach((b) => b.addEventListener("click", () => {
        mediaView.view = b.dataset.s6MediaView;
        qa("[data-s6-media-view]", bar).forEach((x) => {
          x.classList.toggle("is-active", x === b);
          x.setAttribute("aria-pressed", String(x === b));
        });
        renderMedia();
      }));
    }
    const pool = q("#poolPanel");
    if (pool && !q("#s6PoolHealth", pool)) {
      const health = document.createElement("p");
      health.className = "pool-health"; health.id = "s6PoolHealth"; health.setAttribute("role", "status");
      const summary = q("#poolSummary", pool);
      if (summary) summary.after(health); else pool.appendChild(health);
    }
  }

  /* ---------------- Freebies -------------------------------------------- */
  const origSyncFreebieChrome = syncFreebieChrome;
  function freebieInfoText(row) {
    const published = q("[data-freebie-published]", row).checked;
    const date = q("[data-freebie-date]", row).value;
    const state = freebieState({ published, release_date: date })[0];
    const download = q("[data-freebie-download]", row).value.trim();
    const previewUrl = q("[data-freebie-preview]", row).value.trim();
    const cover = q("[data-freebie-cover]", row).value.trim();
    const audio = previewUrl && download ? "Preview + download set"
      : download ? "Download set · preview falls back to download"
      : previewUrl ? "Preview set · download URL still needed"
      : "No audio yet";
    const head = state === "draft" ? "Draft · hidden from visitors · not in player pool"
      : state === "scheduled"
        ? "Scheduled · releases " + fmtDateOnly(date) + " · download locked until release · " +
          (previewUrl || download ? "preview already in player pool" : "no audio, not in pool yet")
        : "Live · download available";
    return head + " · " + audio + " · " + (cover ? "Cover set" : "No cover");
  }
  function enhanceRow(row, scope) {
    const head = q(scope === "freebie" ? ".freebie-entry-head" : ".audio-track-head", row);
    if (!head) return;
    if (!q("[data-s6-move-wrap]", row)) {
      const wrap = document.createElement("span");
      wrap.className = "s6-move-wrap"; wrap.dataset.s6MoveWrap = "1";
      wrap.innerHTML =
        '<button type="button" class="btn alt s6-move" data-s6-move="up" data-s6-scope="' + scope + '" aria-label="Move up" title="Move up">↑</button>' +
        '<button type="button" class="btn alt s6-move" data-s6-move="down" data-s6-scope="' + scope + '" aria-label="Move down" title="Move down">↓</button>';
      const controls = q(scope === "freebie" ? ".freebie-entry-controls" : ".audio-head-controls", row);
      if (controls) controls.prepend(wrap); else head.appendChild(wrap);
    }
    if (scope === "freebie" && !q("[data-s6-row-info]", row)) {
      const info = document.createElement("small");
      info.className = "s6-row-info"; info.dataset.s6RowInfo = "1";
      const meta = q("[data-freebie-meta]", row);
      if (meta) meta.after(info);
    }
  }
  syncFreebieChrome = function (reset) {
    origSyncFreebieChrome(reset);
    const rows = qa(".freebie-entry");
    const host = q("#freebieRows");
    if (host) host.classList.add("s6-rows");
    const search = (q("#freebieSearch")?.value || "").trim();
    const reorderLocked = freebieView.sort !== "manual" || freebieView.filter !== "all" || !!search;
    let shown = 0;
    rows.forEach((row, i) => {
      enhanceRow(row, "freebie");
      setText(q("[data-s6-row-info]", row), freebieInfoText(row));
      const state = q("[data-freebie-state]", row)?.dataset.state || "draft";
      const filterHit = freebieView.filter === "all" || state === freebieView.filter;
      if (!filterHit) row.style.display = "none";
      else if (row.style.display !== "none") shown++;
      else if (!search) { row.style.display = ""; shown++; }
      qa("[data-s6-move]", row).forEach((b) => {
        const edge = b.dataset.s6Move === "up" ? i === 0 : i === rows.length - 1;
        b.disabled = reorderLocked || edge || saving.freebies || anyPending("freebie:" + row.dataset.freebieId + ":");
        b.title = reorderLocked
          ? "Clear search/filter and use Manual order to reorder"
          : (b.dataset.s6Move === "up" ? "Move up (saved order)" : "Move down (saved order)");
      });
      const remove = q("[data-remove-freebie]", row);
      if (remove) remove.disabled = saving.freebies || anyPending("freebie:" + row.dataset.freebieId + ":");
      if (savedUploadIds.has(String(row.dataset.freebieId))) {
        const st = q("[data-freebie-upload-status]", row);
        const state = st && st.dataset.s6UploadState;
        // Never repaint "Saved" over a newer Uploaded/error/Retry state.
        if (st && !anyPending("freebie:" + row.dataset.freebieId + ":mp3") &&
            state !== "uploaded" && state !== "error" && state !== "uploading")
          setStatus(st, "Saved — this file is saved on the record.", "saved");
      }
    });
    // View-only sort: CSS order, DOM (saved) order untouched.
    const order = rows.map((row, i) => ({ row, i }));
    if (freebieView.sort === "title")
      order.sort((a, b) => q("[data-freebie-title]", a.row).value.localeCompare(q("[data-freebie-title]", b.row).value));
    else if (freebieView.sort === "newest" || freebieView.sort === "oldest")
      order.sort((a, b) => {
        const da = q("[data-freebie-date]", a.row).value || "9999-12-31";
        const db = q("[data-freebie-date]", b.row).value || "9999-12-31";
        return freebieView.sort === "newest" ? db.localeCompare(da) : da.localeCompare(db);
      });
    order.forEach(({ row }, pos) => { row.style.order = String(pos); });
    const addBtn = q("#addFreebie");
    if (addBtn && saving.freebies) addBtn.disabled = true;
    const rc = q("#freebieResultCount");
    if (rc && rows.length) setText(rc, "Showing " + shown + " of " + rows.length + " releases" +
      (freebieView.filter !== "all" ? " · " + freebieView.filter : ""));
    let empty = q("#s6FreebieFilterEmpty");
    if (rows.length && !shown && freebieView.filter !== "all") {
      if (!empty && host) {
        empty = document.createElement("div");
        empty.id = "s6FreebieFilterEmpty"; empty.className = "s6-empty"; empty.style.order = "9999";
        host.appendChild(empty);
      }
      if (empty) { empty.hidden = false; setText(empty, "No " + freebieView.filter + " releases. Clear the status filter to see all releases."); }
    } else if (empty) empty.hidden = true;
    syncSaveStates();
  };

  /* ---------------- Legacy audio tracks --------------------------------- */
  const origSyncAudioChrome = syncAudioChrome;
  syncAudioChrome = function (reset) {
    origSyncAudioChrome(reset);
    const rows = qa(".audio-track-row");
    const host = q("#audioTrackRows");
    if (host) host.classList.add("s6-rows");
    rows.forEach((row, i) => {
      enhanceRow(row, "legacy");
      const remove = q("[data-remove-audio-track]", row);
      if (remove) { remove.dataset.removeAudioTrack = String(i); remove.disabled = saving.audio || anyPending("legacy:"); }
      qa("[data-s6-move]", row).forEach((b) => {
        b.disabled = saving.audio || anyPending("legacy:") ||
          (b.dataset.s6Move === "up" ? i === 0 : i === rows.length - 1);
      });
      const summary = q(".pv-row-summary", row);
      if (summary) {
        const src = q("[data-audio-src]", row).value.trim();
        const cover = q("[data-audio-cover]", row).value.trim();
        const loop = q("[data-audio-loop]", row).checked;
        setText(summary, (src ? "File attached" : "No file yet") + " · " + (cover ? "Cover set" : "No cover") +
          " · " + (loop ? "Loop" : "No loop") + " · legacy, not in shuffle pool");
      }
    });
    const addTrack = q("#addAudioTrack");
    if (addTrack) addTrack.disabled = saving.audio || anyPending("legacy:") || rows.length >= 12;
    syncSaveStates();
  };

  /* Move up/down (saved order = DOM order for both lists) */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-s6-move]");
    if (!btn || btn.disabled) return;
    const scope = btn.dataset.s6Scope;
    const row = btn.closest(scope === "freebie" ? ".freebie-entry" : ".audio-track-row");
    if (!row) return;
    if (scope === "legacy" && (saving.audio || anyPending("legacy:"))) {
      showToast("Wait for the upload/save to finish before reordering tracks.", "error");
      return;
    }
    const sibling = btn.dataset.s6Move === "up" ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling || !(sibling.classList.contains("freebie-entry") || sibling.classList.contains("audio-track-row"))) return;
    if (btn.dataset.s6Move === "up") row.parentNode.insertBefore(row, sibling);
    else row.parentNode.insertBefore(sibling, row);
    if (scope === "freebie") syncFreebieChrome(false); else syncAudioChrome(false);
    const again = q('[data-s6-move="' + btn.dataset.s6Move + '"]', row);
    if (again && !again.disabled) again.focus();
  });

  /* ---------------- uploads: Freebies MP3 + cover ----------------------- */
  function putWithProgress(uploadUrl, file, contentType, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl, true);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.addEventListener("progress", (ev) => {
        if (ev.lengthComputable) onProgress(Math.round(ev.loaded / ev.total * 100));
      });
      xhr.addEventListener("load", () => xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error("Storage upload failed (" + xhr.status + "). Please try again.")));
      xhr.addEventListener("error", () => reject(new Error("Network error while uploading. Check your connection and try again.")));
      xhr.addEventListener("abort", () => reject(new Error("Upload cancelled.")));
      xhr.send(file);
    });
  }
  async function uploadFreebieMp3(row, file, confirmed) {
    if (saving.freebies) { showToast("Wait for the current save to finish.", "error"); return; }
    const key = "freebie:" + row.dataset.freebieId + ":mp3";
    const status = q("[data-freebie-upload-status]", row);
    const bar = q("[data-freebie-upload-bar]", row);
    const track = q("[data-freebie-upload-progress]", row);
    clearSavedUpload(key); // also covers validation failure / cancelled replace
    if (!/\.mp3$/i.test(file.name)) { setStatus(status, "Please choose an MP3 file (.mp3). Previous URLs kept.", "error"); return; }
    if (!file.size || file.size > 50 * 1024 * 1024) { setStatus(status, "This file is empty or larger than 50 MB. Previous URLs kept.", "error"); return; }
    const oldDownload = q("[data-freebie-download]", row).value.trim();
    const oldPreview = q("[data-freebie-preview]", row).value.trim();
    if (!confirmed && (oldDownload || oldPreview) &&
        !window.confirm("Replace the current MP3 for this release? The previous file stays in place until you Save all freebies.")) {
      setStatus(status, "Replace cancelled — current file kept.", "idle"); return;
    }
    const seq = beginUpload(key);
    row.dataset.uploading = "true";
    setStatus(status, "Uploading… preparing a secure upload. Save is disabled until it finishes.", "uploading");
    if (track) track.classList.add("is-visible");
    if (bar) bar.style.width = "0%";
    try {
      const category = q("[data-freebie-category]", row)?.value || "bgm";
      const response = await fetch("/api/admin-upload", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, fileSize: file.size, category }),
      });
      const signed = await response.json().catch(() => ({}));
      if (!response.ok || signed.ok === false) throw new Error(signed.message || "Could not prepare the upload.");
      if (!signed.uploadUrl || !signed.publicUrl) throw new Error("The upload server returned an incomplete response.");
      if (isCurrent(key, seq, row))
        setStatus(status, "Uploading " + file.name + " · 0% — Save is disabled until it finishes.", "uploading");
      await putWithProgress(signed.uploadUrl, file, "audio/mpeg", (pct) => {
        if (!isCurrent(key, seq, row)) return;
        if (bar) bar.style.width = pct + "%";
        setStatus(status, "Uploading " + file.name + " · " + pct + "% — Save is disabled until it finishes.", "uploading");
      });
      if (!isCurrent(key, seq, row)) {
        showToast("Upload finished but was not applied — a newer file or manual URL replaced it.");
        return;
      }
      const downloadUrl = new URL(signed.publicUrl);
      downloadUrl.searchParams.set("download", "");
      q("[data-freebie-download]", row).value = downloadUrl.href;
      q("[data-freebie-preview]", row).value = signed.publicUrl;
      const title = q("[data-freebie-title]", row);
      if (title && !title.value.trim()) title.value = file.name.replace(/\.mp3$/i, "").replace(/[_-]+/g, " ").trim();
      row.dataset.uploadPath = signed.path || "";
      retryJobs.delete(key);
      setStatus(status, "Uploaded — not saved yet. The previous file stays in place until you Save all freebies.", "uploaded");
      showToast("MP3 uploaded — not saved yet. Save all freebies to keep it.");
      syncFreebieChrome(false);
    } catch (err) {
      if (isCurrent(key, seq, row)) {
        retryJobs.set(key, { file, run: (f, c) => uploadFreebieMp3(row, f, c) });
        setStatus(status, "Upload failed — previous URLs kept. " + (err.message || "Please try again."), "error", key);
      }
    } finally {
      if (isCurrent(key, seq, row)) {
        delete row.dataset.uploading;
        if (track) track.classList.remove("is-visible");
      }
      endUpload(key, seq);
      if (row.isConnected) syncFreebieChrome(false);
    }
  }
  async function uploadFreebieCover(row, file, confirmed) {
    if (saving.freebies) { showToast("Wait for the current save to finish.", "error"); return; }
    const key = "freebie:" + row.dataset.freebieId + ":cover";
    const status = q("[data-freebie-cover-status]", row);
    clearSavedUpload(key); // also covers validation failure / cancelled replace
    if (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) { setStatus(status, "Use JPG, PNG, WebP, or AVIF images. Previous cover kept.", "error"); return; }
    if (file.size > 10 * 1024 * 1024) { setStatus(status, "Images must not exceed 10 MB. Previous cover kept.", "error"); return; }
    const old = q("[data-freebie-cover]", row).value.trim();
    if (!confirmed && old &&
        !window.confirm("Replace the current cover? The previous cover stays in place until you Save all freebies.")) {
      setStatus(status, "Replace cancelled — current cover kept.", "idle"); return;
    }
    const seq = beginUpload(key);
    setStatus(status, "Uploading cover… Save is disabled until it finishes.", "uploading");
    try {
      const url = await uploadAdminImage(file, "portfolio");
      if (!isCurrent(key, seq, row)) { showToast("Cover upload finished but was not applied — a newer cover or manual URL replaced it."); return; }
      const cover = q("[data-freebie-cover]", row);
      cover.value = url;
      cover.dispatchEvent(new Event("input", { bubbles: true }));
      retryJobs.delete(key);
      setStatus(status, "Uploaded — not saved yet. Save all freebies to keep this cover.", "uploaded");
      showToast("Cover uploaded — not saved yet.");
    } catch (err) {
      if (isCurrent(key, seq, row)) {
        retryJobs.set(key, { file, run: (f, c) => uploadFreebieCover(row, f, c) });
        setStatus(status, "Upload failed — previous cover kept. " + (err.message || "Please try again."), "error", key);
      }
    } finally {
      endUpload(key, seq);
      if (row.isConnected) syncFreebieChrome(false);
    }
  }

  /* ---------------- uploads: legacy track ------------------------------- */
  const legacyRowIds = new WeakMap();
  let legacyCounter = 0;
  function legacyKey(row) {
    if (!legacyRowIds.has(row)) legacyRowIds.set(row, "legacy:" + (++legacyCounter));
    return legacyRowIds.get(row);
  }
  async function uploadLegacy(row, file, confirmed) {
    if (saving.audio) { showToast("Wait for the current save to finish.", "error"); return; }
    const key = legacyKey(row) + ":audio";
    const status = q("[data-audio-upload-status]", row);
    const bar = q("[data-audio-progress-bar]", row);
    const progress = q("[data-audio-progress]", row);
    const allowed = { ".mp3": ["audio/mpeg", "audio/mp3"], ".wav": ["audio/wav", "audio/x-wav"],
      ".ogg": ["audio/ogg", "application/ogg"], ".m4a": ["audio/mp4", "audio/x-m4a", "audio/m4a"] };
    const ext = "." + String(file.name || "").split(".").pop().toLowerCase();
    if (!allowed[ext] || !allowed[ext].includes(String(file.type || "").toLowerCase())) {
      setStatus(status, "Use a valid MP3, WAV, OGG, or M4A audio file. Previous file kept.", "error"); return;
    }
    if (!file.size || file.size > 50 * 1024 * 1024) { setStatus(status, "File must be between 1 byte and 50 MB. Previous file kept.", "error"); return; }
    const old = q("[data-audio-src]", row).value.trim();
    if (!confirmed && old &&
        !window.confirm("Replace the current audio file for this old track? The previous file stays in place until you Save bottom player.")) {
      setStatus(status, "Replace cancelled — current file kept.", "idle"); return;
    }
    const seq = beginUpload(key);
    row.dataset.uploading = "true";
    if (progress) progress.classList.add("is-visible");
    if (bar) bar.style.width = "0%";
    setStatus(status, "Analysing loudness… Save is disabled until the upload finishes.", "uploading");
    try {
      const gain = await estimateTrackGain(file);
      const signed = await api("/api/admin-upload", { method: "POST",
        body: JSON.stringify({ assetType: "audio-player", fileName: file.name, fileSize: file.size, mimeType: file.type }) });
      if (!signed.uploadUrl || !signed.publicUrl) throw new Error("The upload server returned an incomplete response.");
      if (isCurrent(key, seq, row))
        setStatus(status, "Uploading " + file.name + " · 0% — Save is disabled until it finishes.", "uploading");
      await putWithProgress(signed.uploadUrl, file, file.type, (pct) => {
        if (!isCurrent(key, seq, row)) return;
        if (bar) bar.style.width = pct + "%";
        setStatus(status, "Uploading " + file.name + " · " + pct + "% — Save is disabled until it finishes.", "uploading");
      });
      if (!isCurrent(key, seq, row)) { showToast("Upload finished but was not applied — a newer file replaced it."); return; }
      q("[data-audio-src]", row).value = signed.publicUrl;
      const gainField = q("[data-audio-gain]", row);
      if (gainField) gainField.value = String(gain);
      q("[data-audio-file-name]", row).textContent = file.name;
      const wrap = q("[data-audio-preview-wrap]", row);
      if (wrap) {
        wrap.innerHTML = "";
        const audio = document.createElement("audio");
        audio.className = "audio-player-preview"; audio.controls = true; audio.preload = "none";
        audio.src = signed.publicUrl; wrap.appendChild(audio);
      }
      const title = q("[data-audio-title]", row);
      if (title && !title.value.trim()) title.value = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      retryJobs.delete(key);
      setStatus(status, "Uploaded — not saved yet. The previous file stays in place until you Save bottom player.", "uploaded");
      showToast("Audio uploaded — not saved yet. Save the bottom player to keep it.");
      syncAudioChrome(false);
    } catch (err) {
      if (isCurrent(key, seq, row)) {
        retryJobs.set(key, { file, run: (f, c) => uploadLegacy(row, f, c) });
        setStatus(status, "Upload failed — previous file kept. " + (err.message || "Please try again."), "error", key);
      }
    } finally {
      if (isCurrent(key, seq, row)) {
        delete row.dataset.uploading;
        if (progress) progress.classList.remove("is-visible");
      }
      endUpload(key, seq);
      if (row.isConnected) syncAudioChrome(false);
    }
  }

  /* Intercept file picks / drops before the legacy handlers (one path). */
  document.addEventListener("change", (e) => {
    const coverInput = e.target.closest && e.target.closest("[data-freebie-cover-file]");
    if (coverInput) {
      e.stopPropagation();
      const row = coverInput.closest(".freebie-entry");
      const file = coverInput.files && coverInput.files[0];
      coverInput.value = "";
      if (row && file) uploadFreebieCover(row, file, false);
      return;
    }
    const freebieInput = e.target.closest && e.target.closest("[data-freebie-file]");
    if (freebieInput) {
      e.stopPropagation();
      const row = freebieInput.closest(".freebie-entry");
      const file = freebieInput.files && freebieInput.files[0];
      freebieInput.value = "";
      if (row && file) uploadFreebieMp3(row, file, false);
      return;
    }
    const legacyInput = e.target.closest && e.target.closest("[data-audio-file]");
    if (legacyInput) {
      e.stopPropagation();
      const row = legacyInput.closest(".audio-track-row");
      const file = legacyInput.files && legacyInput.files[0];
      legacyInput.value = "";
      if (row && file) uploadLegacy(row, file, false);
    }
  }, true);

  function dragHasFiles(e) {
    return !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files"));
  }
  document.addEventListener("dragover", (e) => {
    if (!dragHasFiles(e)) return; // text/URL drags keep native behaviour
    const zone = e.target.closest && e.target.closest("[data-freebie-dropzone],[data-audio-dropzone],.freebie-cover-field,#mediaPanel");
    if (!zone) return;
    e.preventDefault(); e.stopPropagation();
    zone.classList.add(zone.id === "mediaPanel" ? "s6-dragover" : "is-dragover");
  }, true);
  document.addEventListener("dragleave", (e) => {
    const zone = e.target.closest && e.target.closest("[data-freebie-dropzone],[data-audio-dropzone],#mediaPanel");
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove("is-dragover", "s6-dragover");
  }, true);
  document.addEventListener("drop", (e) => {
    if (!dragHasFiles(e)) return;
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    const coverField = e.target.closest && e.target.closest(".freebie-cover-field");
    const freebieZone = e.target.closest && e.target.closest("[data-freebie-dropzone]");
    const legacyZone = e.target.closest && e.target.closest("[data-audio-dropzone]");
    const mediaPanel = e.target.closest && e.target.closest("#mediaPanel");
    if (!coverField && !freebieZone && !legacyZone && !mediaPanel) return;
    e.preventDefault(); e.stopPropagation();
    qa(".is-dragover,.s6-dragover").forEach((z) => z.classList.remove("is-dragover", "s6-dragover"));
    if (!file) return;
    if (e.dataTransfer.files.length > 1) showToast("One file at a time — only the first file was used.");
    if (coverField) uploadFreebieCover(coverField.closest(".freebie-entry"), file, false);
    else if (freebieZone) uploadFreebieMp3(freebieZone.closest(".freebie-entry"), file, false);
    else if (legacyZone) uploadLegacy(legacyZone.closest(".audio-track-row"), file, false);
    else uploadToMediaLibrary(file, false);
  }, true);

  /* Manual URL edits / Media picks supersede an in-flight upload result. */
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t.closest) return;
    const fRow = t.closest(".freebie-entry");
    if (fRow && t.matches("[data-freebie-download],[data-freebie-preview],[data-freebie-cover]"))
      savedUploadIds.delete(String(fRow.dataset.freebieId));
    if (fRow && t.matches("[data-freebie-download],[data-freebie-preview]"))
      supersede("freebie:" + fRow.dataset.freebieId + ":mp3");
    if (fRow && t.matches("[data-freebie-cover]"))
      supersede("freebie:" + fRow.dataset.freebieId + ":cover");
  }, true);

  /* ---------------- Media Library --------------------------------------- */
  const origCollectMedia = collectMedia;
  collectMedia = function () {
    const items = origCollectMedia();
    const byUrl = new Map(items.map((it) => [it.url, it]));
    (typeof mediaSessionUploads !== "undefined" ? mediaSessionUploads : []).forEach((u) => {
      const it = byUrl.get(u.url);
      if (it) {
        if (u.size != null) it.size = u.size;
        if (u.name) it.name = u.name;
        it.sessionUpload = true;
      }
    });
    return items;
  };
  function mediaExt(name) {
    const m = /\.([a-z0-9]+)(?:\?|$)/i.exec(String(name || ""));
    return m ? m[1].toUpperCase() : "";
  }
  mediaCardHtml = function (it, pick) {
    const ext = mediaExt(it.name);
    const thumb = it.type === "image"
      ? '<img src="' + escHtml(it.url) + '" alt="" loading="lazy" onerror="this.remove()">'
      : "♫";
    const size = it.size != null ? fmtBytes(it.size) : "size not in referenced data";
    const used = it.usedBy.length
      ? '<span class="media-used"><b>Used by</b> ' + escHtml(it.usedBy.join(" · ")) + "</span>"
      : '<span class="media-used">Uploaded this session · not referenced in loaded content yet — ' +
        "pick it into a field, then save that page.</span>";
    const play = it.type === "audio"
      ? '<button type="button" class="btn alt s6-play" data-s6-play="' + escHtml(it.url) +
        '" aria-label="Play preview" aria-pressed="false" title="Play preview">▶</button>'
      : "";
    let actions;
    if (pick) {
      actions = play + '<button type="button" class="btn" data-media-pick="' + escHtml(it.url) + '">Use this file</button>';
    } else {
      actions = play +
        '<button type="button" class="btn alt" data-media-copy="' + escHtml(it.url) + '">Copy URL</button>' +
        '<a class="btn alt" href="' + escHtml(it.url) + '" target="_blank" rel="noopener noreferrer">Open</a>' +
        '<span class="pv-media-use"><select aria-label="Use this file in" data-s6-use-in>' +
        '<option value="">Use in…</option><option value="freebies">Freebies</option>' +
        '<option value="audio">Bottom Player</option><option value="cms">Works &amp; Services</option>' +
        '<option value="identity">Site identity</option></select>' +
        '<button type="button" class="btn alt" data-s6-use-go="' + escHtml(it.url) + '">Go</button></span>';
    }
    return '<article class="media-card" data-pv-use="1"><div class="media-thumb">' + thumb + "</div>" +
      '<div class="media-body"><span class="media-name">' + escHtml(it.name) + "</span>" +
      '<span class="media-meta">' + escHtml(it.bucket) + " · " + (it.type === "audio" ? "Audio" : "Image") +
      (ext ? " " + ext : "") + (it.sessionUpload || it.session ? " · uploaded this session" : "") + "</span>" +
      '<span class="s6-media-size">' + escHtml(size) + "</span>" + used + "</div>" +
      '<div class="media-actions">' + actions + "</div></article>";
  };
  renderMedia = function () {
    const grid = q("#mediaGrid");
    if (!grid) return;
    buildToolbars();
    if (preview && preview.btn && !preview.btn.isConnected) stopPreview();
    const all = collectMedia();
    const query = (q("#mediaSearch")?.value || "").trim().toLowerCase();
    let items = all.filter((it) =>
      (mediaFilter === "all" || it.type === mediaFilter) &&
      (mediaView.refs === "all" || (mediaView.refs === "referenced" ? it.usedBy.length > 0 : it.usedBy.length === 0)) &&
      (!query || (it.name + " " + it.bucket + " " + it.usedBy.join(" ")).toLowerCase().includes(query)));
    if (mediaView.sort === "type")
      items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "image" ? -1 : 1));
    else if (mediaView.sort === "used")
      items.sort((a, b) => b.usedBy.length - a.usedBy.length || a.name.localeCompare(b.name));
    else items.sort((a, b) => a.name.localeCompare(b.name));
    grid.classList.toggle("s6-list", mediaView.view === "list");
    grid.innerHTML = items.length
      ? items.map((it) => mediaCardHtml(it, false)).join("")
      : '<div class="s6-empty">No media matches this search/filter. Clear the search, choose All files, or upload a cover or MP3.</div>';
    const sessionCount = (typeof mediaSessionUploads !== "undefined" ? mediaSessionUploads.length : 0);
    setText(q("#mediaCount"),
      "Showing " + items.length + " of " + all.length + " files referenced by loaded content" +
      (sessionCount ? " · " + sessionCount + " uploaded this session" : "") + ".");
  };

  async function uploadToMediaLibrary(file, confirmed) {
    const key = "media:library";
    const status = q("#s6MediaUploadStatus");
    const isAudio = /\.mp3$/i.test(file.name) || /^audio\//.test(file.type);
    if (isAudio && (!/\.mp3$/i.test(file.name) || (file.type && !["audio/mpeg", "audio/mp3"].includes(file.type.toLowerCase())))) {
      setStatus(status, "Use an MP3 audio file. Nothing was uploaded.", "error"); return;
    }
    if (isAudio && (!file.size || file.size > 50 * 1024 * 1024)) {
      setStatus(status, "MP3 files must be between 1 byte and 50 MB. Nothing was uploaded.", "error"); return;
    }
    if (!isAudio && !/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
      setStatus(status, "Use JPG, PNG, WebP, or AVIF images, or an MP3. Nothing was uploaded.", "error"); return;
    }
    if (!isAudio && file.size > 10 * 1024 * 1024) {
      setStatus(status, "Images must not exceed 10 MB. Nothing was uploaded.", "error"); return;
    }
    if (anyPending(key)) { showToast("An upload is already in progress — wait for it to finish."); return; }
    const seq = beginUpload(key);
    setStatus(status, "Uploading " + file.name + "…", "uploading");
    try {
      const url = isAudio ? await uploadAdminAudio(file) : await uploadAdminImage(file, "portfolio");
      mediaSessionUploads.unshift({ url, type: isAudio ? "audio" : "image", size: file.size, name: file.name });
      mediaFilter = isAudio ? "audio" : "image";
      qa("[data-media-filter]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.mediaFilter === mediaFilter)));
      mediaView.refs = "all";
      const refs = q("#s6MediaRefs"); if (refs) refs.value = "all";
      const search = q("#mediaSearch"); if (search) search.value = "";
      retryJobs.delete(key);
      setStatus(status, "Uploaded — not live yet. Pick it into a field, then save that page.", "uploaded");
      renderMedia();
      showToast("Uploaded to Media Library — not live yet. Pick it into a field, then save that page.");
    } catch (err) {
      retryJobs.set(key, { file, run: (f, c) => uploadToMediaLibrary(f, c) });
      setStatus(status, "Upload failed — nothing was added. " + (err.message || "Please try again."), "error", key);
    } finally {
      endUpload(key, seq);
    }
  }
  document.addEventListener("change", (e) => {
    const input = e.target.closest && e.target.closest("#mediaUploadInput");
    if (input) {
      e.stopPropagation();
      const file = input.files && input.files[0];
      input.value = "";
      if (file) uploadToMediaLibrary(file, false);
      return;
    }
    const picker = e.target.closest && e.target.closest("[data-pv-picker-upload]");
    if (picker) {
      e.stopPropagation();
      const file = picker.files && picker.files[0];
      picker.value = "";
      if (file) uploadFromPicker(file, picker);
    }
  }, true);

  async function uploadFromPicker(file, input) {
    const key = "media:picker";
    const label = input.closest("label");
    const isAudio = /\.mp3$/i.test(file.name) || /^audio\//.test(file.type);
    const want = typeof mediaPickType !== "undefined" ? mediaPickType : "all";
    if (want === "image" && isAudio) { showToast("This field needs an image (JPG, PNG, WebP, or AVIF).", "error"); return; }
    if (want === "audio" && !isAudio) { showToast("This field needs an MP3 audio file.", "error"); return; }
    if (isAudio && (!file.size || file.size > 50 * 1024 * 1024)) { showToast("MP3 files must be between 1 byte and 50 MB.", "error"); return; }
    if (!isAudio && (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type) || file.size > 10 * 1024 * 1024)) {
      showToast("Use JPG, PNG, WebP, or AVIF images up to 10 MB.", "error"); return;
    }
    const target = typeof mediaPickTarget !== "undefined" ? mediaPickTarget : null;
    if (target && target.value && target.value.trim() &&
        !window.confirm("Replace the current file in this field? The previous file stays in place until you save the page.")) {
      showToast("Replace cancelled — current file kept."); return;
    }
    if (anyPending(key)) { showToast("An upload is already in progress — wait for it to finish."); return; }
    const seq = beginUpload(key);
    const originalLabel = label ? label.firstChild.textContent : "";
    if (label && label.firstChild) label.firstChild.textContent = "Uploading… ";
    input.disabled = true;
    try {
      const url = isAudio ? await uploadAdminAudio(file) : await uploadAdminImage(file, "portfolio");
      mediaSessionUploads.unshift({ url, type: isAudio ? "audio" : "image", size: file.size, name: file.name });
      const stillTarget = isCurrent(key, seq) && target && target.isConnected &&
        typeof mediaPickTarget !== "undefined" && mediaPickTarget === target && !q("#mediaOverlay").hidden;
      if (stillTarget) {
        target.value = url;
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.dispatchEvent(new Event("change", { bubbles: true }));
        closeMediaPicker();
        showToast("Uploaded and selected — not live yet. Save this page to keep it.");
      } else {
        showToast("Uploaded to Media Library, but not applied — the picker selection changed while it uploaded. Pick it into a field, then save that page.");
      }
      renderMedia();
    } catch (err) {
      showToast("Upload failed — field unchanged. " + (err.message || "Please try again."), "error");
    } finally {
      input.disabled = false;
      if (label && label.firstChild) label.firstChild.textContent = originalLabel || "Upload & use file";
      endUpload(key, seq);
    }
  }

  /* Use-in Go (own cards; simplify layer skips data-pv-use cards) */
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-s6-use-go]");
    if (!go) return;
    const card = go.closest(".media-card");
    const sel = card && q("[data-s6-use-in]", card);
    if (!sel || !sel.value) { showToast("Choose where to use this file first."); return; }
    const url = go.dataset.s6UseGo;
    gotoPage(sel.value);
    showToast("Pick this file into its field, then save that page. URL copied: " + url);
    if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
  });

  /* ---------------- Audio Player pool ----------------------------------- */
  const origComputePool = window.pvComputePool;
  window.pvComputePool = function (works, categories, freebies) {
    const info = origComputePool(works, categories, freebies);
    const workById = new Map((works || []).filter(Boolean).map((w) => [String(w.work_id), w]));
    const freebieById = new Map((freebies || []).filter(Boolean).map((f) => [String(f.id), f]));
    [...info.pool, ...info.notInPool].forEach((entry) => {
      if (entry.workId != null) {
        const w = workById.get(String(entry.workId));
        if (w) { entry.cover = w.cover_image_url || ""; entry.artist = entry.artist || ""; }
      }
      if (entry.freebieId != null) {
        const f = freebieById.get(String(entry.freebieId));
        if (f) { entry.cover = f.cover_url || ""; entry.artist = f.artist || ""; }
      }
    });
    return info;
  };
  function poolRowHtml(entry, inPool) {
    const cover = entry.cover && /^(https?:\/\/|data:image\/)/i.test(entry.cover)
      ? '<span class="pool-cover"><img src="' + escHtml(entry.cover) + '" alt="" loading="lazy" onerror="this.remove()"></span>'
      : '<span class="pool-cover" aria-hidden="true">' + escHtml((entry.title || "♪").trim().charAt(0).toUpperCase() || "♪") + "</span>";
    const chips = '<span class="pool-chip">' + escHtml(entry.source) + "</span>" +
      (entry.scheduled ? '<span class="pool-chip is-scheduled">Scheduled — already in pool</span>' : "");
    let status;
    if (inPool) {
      const [text, cls] = pvProbeStatusText(entry.src);
      status = '<span class="pool-audio-status' + (cls ? " " + cls : "") + '" data-pool-status>' + escHtml(text) + "</span>";
    } else {
      status = '<span class="pool-reason">' + escHtml(entry.reason || "") + "</span>";
    }
    const availability = entry.src
      ? '<span class="pool-availability">HTTPS audio available</span>'
      : '<span class="pool-availability is-missing">No playable HTTPS audio</span>';
    const play = entry.src
      ? '<button type="button" class="btn alt s6-play" data-s6-play="' + escHtml(entry.src) +
        '" aria-label="Play preview" aria-pressed="false" title="Play preview">▶</button>'
      : "";
    const edit = entry.workIndex != null
      ? '<button type="button" class="btn alt" data-pool-edit-work="' + entry.workIndex + '">Edit</button>'
      : '<button type="button" class="btn alt" data-pool-edit-freebie="' + escHtml(entry.freebieId ?? "") + '">Edit</button>';
    return '<article class="pool-row"' + (entry.src ? ' data-pool-src="' + escHtml(entry.src) + '"' : "") + ">" +
      cover + '<div class="pool-row-main"><strong>' + escHtml(entry.title) + "</strong>" +
      (entry.artist ? '<span class="pool-artist">' + escHtml(entry.artist) + "</span>" : "") +
      '<span class="pool-chips">' + chips + "</span>" + availability + status + "</div>" + play + edit + "</article>";
  }
  let lastPoolInfo = null;
  function updatePoolHealth() {
    const el = q("#s6PoolHealth");
    if (!el || !lastPoolInfo) return;
    const info = lastPoolInfo;
    const missing = info.notInPool.filter((e) => /No audio yet/.test(e.reason || "")).length;
    const nonHttps = info.notInPool.filter((e) => /not HTTPS/.test(e.reason || "")).length;
    const duplicates = info.notInPool.filter((e) => /^Duplicate/.test(e.reason || "")).length;
    const unpublished = info.notInPool.filter((e) => /^(Draft|Archived)/.test(e.reason || "")).length;
    let ok = 0, warn = 0, checking = 0, unchecked = 0;
    info.pool.forEach((e) => {
      const r = typeof pvProbeCache !== "undefined" ? pvProbeCache.get(e.src) : null;
      if (!r) unchecked++;
      else if (r.state === "ok") ok++;
      else if (r.state === "checking") checking++;
      else warn++;
    });
    const parts = [];
    if (missing) parts.push(missing + " missing audio");
    if (nonHttps) parts.push(nonHttps + " non-HTTPS audio");
    if (duplicates) parts.push(duplicates + " duplicate (plays once)");
    if (unpublished) parts.push(unpublished + " draft/archived");
    let text = parts.length ? "Not in pool: " + parts.join(" · ") + ". " : "Nothing is being left out. ";
    text += "Audio check: " + ok + " OK";
    if (warn) text += " · " + warn + " may be broken";
    if (checking) text += " · " + checking + " checking…";
    if (unchecked) text += " · " + unchecked + " not checked yet (checked when this panel opens)";
    text += ".";
    setText(el, text);
  }
  const origProbePool = typeof pvProbePool === "function" ? pvProbePool : null;
  if (origProbePool) {
    pvProbePool = async function (pool) {
      const result = origProbePool(pool);
      updatePoolHealth();
      await result;
      updatePoolHealth();
    };
  }
  renderPoolPanel = function (probe) {
    const rows = q("#poolRows"), notRows = q("#poolNotRows"), summary = q("#poolSummary");
    if (!rows || !notRows || !summary) return;
    buildToolbars();
    if (preview && preview.btn && !preview.btn.isConnected) stopPreview();
    const cms = cmsSnapshot();
    const info = window.pvComputePool(cms.works || [], cms.categories || [],
      Array.isArray(settings.freebies) ? settings.freebies : []);
    window.__pvPoolInfo = info;
    lastPoolInfo = info;
    const enabled = q("#audioPlayerEnabled")?.checked !== false;
    const fromWorks = info.pool.filter((e) => e.source === "Works BGM").length;
    const fromFreebies = info.pool.filter((e) => e.source === "Freebies").length;
    const scheduled = info.pool.filter((e) => e.scheduled).length;
    setText(summary,
      info.pool.length + " track" + (info.pool.length === 1 ? "" : "s") + " in the shuffle pool (" +
      fromWorks + " Works BGM · " + fromFreebies + " Freebies" +
      (scheduled ? " · " + scheduled + " scheduled, already playing before release" : "") + "), " +
      info.notInPool.length + " not in pool. Based on saved Works and Freebies — unsaved edits appear after saving." +
      (enabled ? "" : " Bottom player is switched off here — after saving, none of these play."));
    rows.innerHTML = info.pool.length
      ? info.pool.map((e) => poolRowHtml(e, true)).join("")
      : '<div class="s6-empty">No tracks in the pool yet. Publish a BGM work with an MP3 preview, or a Freebie with audio.</div>';
    notRows.innerHTML = info.notInPool.length
      ? info.notInPool.map((e) => poolRowHtml(e, false)).join("")
      : '<div class="s6-empty">Nothing is being left out.</div>';
    const heads = qa("#poolPanel h3");
    if (heads[1]) setText(heads[1], "Not in pool (" + info.notInPool.length + ")");
    updatePoolHealth();
    if (probe) pvProbePool(info.pool);
  };

  /* ---------------- save locks (own save, identical payloads) ----------- */
  function lockPanel(panel, locked, snapshot) {
    qa("button,input,select,textarea", panel).forEach((el) => {
      if (locked) {
        if (!snapshot.has(el)) snapshot.set(el, el.disabled);
        el.disabled = true;
      } else if (snapshot.has(el)) {
        el.disabled = snapshot.get(el);
      }
    });
    if (!locked) snapshot.clear();
  }
  function saveErrorEl(bar, id) {
    let el = q("#" + id);
    if (!el && bar) {
      el = document.createElement("span");
      el.id = id; el.className = "s6-save-error"; el.setAttribute("role", "alert"); el.hidden = true;
      bar.prepend(el);
    }
    return el;
  }
  async function saveFreebiesLocked() {
    if (saving.freebies) return;
    if (anyPending("freebie:") || anyPending("media:picker")) { showToast("Wait for every upload to finish before saving.", "error"); return; }
    const rows = qa(".freebie-entry");
    const items = [];
    for (const row of rows) {
      const title = q("[data-freebie-title]", row);
      const date = q("[data-freebie-date]", row);
      const download = q("[data-freebie-download]", row);
      if (!title.checkValidity() || !date.checkValidity() || !download.checkValidity()) {
        row.classList.remove("is-collapsed");
        const t = q("[data-toggle-freebie]", row);
        if (t) { t.classList.add("is-open"); t.setAttribute("aria-expanded", "true"); }
        const adv = download.closest("details");
        if (adv) adv.open = true;
        row.scrollIntoView({ block: "center" });
        title.reportValidity() || date.reportValidity() || download.reportValidity();
        return;
      }
      const data = {
        id: row.dataset.freebieId,
        title: title.value.trim(),
        category: q("[data-freebie-category]", row).value,
        artist: q("[data-freebie-artist]", row).value,
        release_date: date.value,
        description: q("[data-freebie-description]", row).value.trim(),
        download_url: download.value.trim(),
        preview_url: q("[data-freebie-preview]", row).value.trim(),
        cover_url: q("[data-freebie-cover]", row).value.trim(),
        usage_note: q("[data-freebie-usage]", row).value.trim(),
        published: q("[data-freebie-published]", row).checked,
      };
      if (!data.title || !data.download_url || !data.release_date) {
        q("#globalMessage").textContent = "Each freebie needs a title, release date, and direct download URL.";
        return;
      }
      items.push(data);
    }
    const panel = q("#freebiesPanel"), bar = q("#freebieSaveBar");
    const errEl = saveErrorEl(bar, "s6FreebieSaveError");
    if (errEl) errEl.hidden = true;
    const uploadedIds = rows
      .filter((row) => q("[data-freebie-upload-status]", row)?.dataset.s6UploadState === "uploaded" ||
        q("[data-freebie-cover-status]", row)?.dataset.s6UploadState === "uploaded")
      .map((row) => String(row.dataset.freebieId));
    saving.freebies = true;
    const snapshot = new Map();
    lockPanel(panel, true, snapshot);
    const btn = q("#saveFreebies");
    const originalLabel = btn.textContent;
    btn.textContent = "Saving…";
    setText(q("#freebieDirty"), "Saving… controls locked");
    try {
      await saveSetting("freebies", items);
      uploadedIds.forEach((id) => savedUploadIds.add(id));
      renderFreebies();
      renderPoolPanel(false);
      if (typeof renderOverview === "function") renderOverview();
    } catch (err) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save failed — your draft is kept. " + (err.message || "Please try again.")); }
      q("#globalMessage").textContent = err.message || "Save failed.";
      syncFreebieChrome(false);
    } finally {
      saving.freebies = false;
      lockPanel(panel, false, snapshot);
      btn.textContent = originalLabel;
      syncFreebieChrome(false);
    }
  }
  async function saveAudioLocked() {
    if (saving.audio) return;
    if (anyPending("legacy:") || anyPending("media:picker")) { showToast("Wait for the audio upload to finish before saving.", "error"); return; }
    const rows = qa(".audio-track-row");
    const tracks = readAudioTracks();
    if (tracks.some((t) => !t.title || !t.src)) {
      const bad = rows.find((r) => !q("[data-audio-title]", r).value.trim() || !q("[data-audio-src]", r).value.trim());
      if (bad) { bad.classList.remove("is-collapsed"); bad.scrollIntoView({ block: "center" }); }
      q("#globalMessage").textContent = "Each track needs a title and an uploaded audio file. Remove any empty track.";
      return;
    }
    const panel = q("#audioPanel"), bar = q("#audioSaveBar");
    const errEl = saveErrorEl(bar, "s6AudioSaveError");
    if (errEl) errEl.hidden = true;
    saving.audio = true;
    const snapshot = new Map();
    lockPanel(panel, true, snapshot);
    const btn = q("#saveAudioPlayer");
    const originalLabel = btn.textContent;
    btn.textContent = "Saving…";
    setText(q("#audioDirty"), "Saving… controls locked");
    try {
      await saveSetting("audio_player", { enabled: q("#audioPlayerEnabled").checked, tracks });
      qa("[data-audio-upload-status]").forEach((st) => {
        if (st.dataset.s6UploadState === "uploaded")
          setStatus(st, "Saved — this file is saved on the track.", "saved");
      });
      renderPoolPanel(false);
    } catch (err) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save failed — your draft is kept. " + (err.message || "Please try again.")); }
      q("#globalMessage").textContent = err.message || "Save failed.";
    } finally {
      saving.audio = false;
      lockPanel(panel, false, snapshot);
      btn.textContent = originalLabel;
      syncAudioChrome(!errEl || errEl.hidden);
    }
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("#saveFreebies")) { e.preventDefault(); e.stopPropagation(); saveFreebiesLocked(); return; }
    if (e.target.closest("#saveAudioPlayer")) { e.preventDefault(); e.stopPropagation(); saveAudioLocked(); return; }
    const nav = e.target.closest("[data-tab],[data-goto-cms],[data-shell-nav]");
    if (nav && (saving.freebies || saving.audio) && !e.defaultPrevented) {
      e.preventDefault(); e.stopPropagation();
      showToast("Wait for the current save to finish.", "error");
    }
  }, true);

  /* ---------------- preview / remove / collapse guards ------------------ */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-media-pick]")) {
      // A manual pick wins over a picker-upload still in flight: supersede
      // its token so the late result cannot overwrite this choice, even if
      // the picker is reopened for the same field before the upload ends.
      supersede("media:picker");
      return; // existing pick handler runs
    }
    const play = e.target.closest("[data-s6-play]");
    if (play) { togglePreview(play, play.dataset.s6Play); return; }
    const playlistPlay = e.target.closest("[data-playlist-play]");
    if (playlistPlay) {
      e.stopPropagation();
      togglePreview(playlistPlay, playlistPlay.dataset.playUrl);
      return;
    }
    const toggle = e.target.closest("[data-toggle-freebie],[data-toggle-audio]");
    if (toggle) {
      const row = toggle.closest(".freebie-entry,.audio-track-row");
      if (row && !row.classList.contains("is-collapsed") && preview && row.contains(preview.btn)) stopPreview();
      return;
    }
    const removeFreebie = e.target.closest("[data-remove-freebie]");
    if (removeFreebie) {
      const row = removeFreebie.closest(".freebie-entry");
      if (saving.freebies || (row && anyPending("freebie:" + row.dataset.freebieId + ":"))) {
        e.preventDefault(); e.stopPropagation();
        showToast("Wait for the upload/save to finish before removing this release.", "error");
        return;
      }
      if (preview && row && row.contains(preview.btn)) stopPreview();
      return; // existing confirm + staged cleanup handler runs
    }
    if (e.target.closest("#addAudioTrack") && (saving.audio || anyPending("legacy:"))) {
      e.preventDefault(); e.stopPropagation();
      showToast("Wait for the upload/save to finish before adding a track.", "error");
      return;
    }
    const removeLegacy = e.target.closest("[data-remove-audio-track]");
    if (removeLegacy) {
      const row = removeLegacy.closest(".audio-track-row");
      if (saving.audio || anyPending("legacy:")) {
        e.preventDefault(); e.stopPropagation();
        showToast("Wait for the upload/save to finish before removing this track.", "error");
        return;
      }
      const title = row ? (q("[data-audio-title]", row).value.trim() || "this old track") : "this old track";
      if (!window.confirm('Remove "' + title + '" from the old track list? Nothing is deleted until you Save bottom player.')) {
        e.preventDefault(); e.stopPropagation();
        return;
      }
      if (preview && row && row.contains(preview.btn)) stopPreview();
      return; // existing remove handler runs
    }
    if (e.target.closest("#mediaPickerClose") ||
        (e.target.id === "mediaOverlay") ||
        e.target.closest("#cmsCancelEdit,#cmsCancelEditBottom")) {
      stopPreview();
      return;
    }
    const nav = e.target.closest("[data-tab],[data-goto-cms],[data-shell-nav],[data-ov-action],[data-pool-edit-work],[data-pool-edit-freebie]");
    if (nav && !e.defaultPrevented) stopPreview();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") stopPreview();
  }, true);

  /* Add-freebie / pool-jump must not land hidden behind a filter. */
  document.addEventListener("click", (e) => {
    if (e.target.closest("#addFreebie,[data-pool-edit-freebie]")) {
      setTimeout(() => {
        if (freebieView.filter !== "all") {
          freebieView.filter = "all";
          const sel = q("#s6FreebieFilter"); if (sel) sel.value = "all";
        }
        syncFreebieChrome(false);
      }, 80);
    }
  });

  /* ---------------- boot / keep enhanced after re-renders --------------- */
  function enhanceAll() {
    buildToolbars();
    qa(".freebie-entry").forEach((row) => enhanceRow(row, "freebie"));
    qa(".audio-track-row").forEach((row) => enhanceRow(row, "legacy"));
    if (preview && preview.btn && !preview.btn.isConnected) stopPreview();
    syncSaveStates();
  }
  let enhanceScheduled = false;
  const observer = new MutationObserver(() => {
    if (enhanceScheduled) return;
    enhanceScheduled = true;
    requestAnimationFrame(() => { enhanceScheduled = false; enhanceAll(); });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("admin-cms-loaded", () => { enhanceAll(); renderMedia(); });
  buildToolbars();
  enhanceAll();
  if (document.querySelector(".freebie-entry")) syncFreebieChrome(false);
  if (document.querySelector(".audio-track-row")) syncAudioChrome(false);
  renderMedia();
})();
