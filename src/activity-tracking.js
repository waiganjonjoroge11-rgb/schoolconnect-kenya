const TRACKABLE_ROLES = new Set(["teacher", "student"]);

export function initActivityTracking({ db, getProfile }) {
  let lastPageKey = "";

  async function record(action, targetType, targetLabel, metadata = {}) {
    const profile = getProfile();
    if (!profile?.id || !profile?.school_id || !TRACKABLE_ROLES.has(profile.role)) return;
    const safeMetadata = {};
    if (metadata.subject) safeMetadata.subject = String(metadata.subject).slice(0, 100);
    if (metadata.className) safeMetadata.className = String(metadata.className).slice(0, 100);
    const { error } = await db.from("school_activity_logs").insert({
      school_id: profile.school_id,
      actor_id: profile.id,
      actor_role: profile.role,
      action,
      target_type: String(targetType || "workspace").slice(0, 40),
      target_label: String(targetLabel || "School workspace").replace(/\\s+/g, " ").trim().slice(0, 180),
      metadata: safeMetadata
    });
    if (error) console.warn("School activity could not be recorded:", error.message);
  }

  function recordPageView() {
    const profile = getProfile();
    if (!profile?.id || !TRACKABLE_ROLES.has(profile.role)) return;
    const panel = document.querySelector(".panel:not(.hidden)");
    const panelName = panel?.querySelector("h1,h2")?.textContent?.trim() || profile.role + " workspace";
    const key = profile.id + ":" + (panel?.id || panelName);
    if (key === lastPageKey) return;
    lastPageKey = key;
    void record("page_view", "workspace", panelName);
  }

  document.addEventListener("click", event => {
    const control = event.target.closest("button, a, [role='button']");
    if (!control || control.disabled || control.closest("#loginView,#signupView,#recoveryView")) return;
    const profile = getProfile();
    if (!profile || !TRACKABLE_ROLES.has(profile.role)) return;

    const rawLabel = control.dataset.activityLabel
      || control.closest(".student-book")?.querySelector("b")?.textContent
      || control.closest(".student-featured-ebook")?.querySelector("h3,h4")?.textContent
      || control.textContent
      || control.getAttribute("aria-label")
      || "";
    const label = String(rawLabel).replace(/\\s+/g, " ").trim().slice(0, 180);
    if (!label) return;

    const lower = label.toLowerCase();
    const isVideoPicker = !!control.dataset.grade3Query || /watch|play|video/.test(lower);
    const isBookPicker = !!control.dataset.grade3Ebook;
    const isExternalResource = control.tagName === "A" && /youtube|kec\\.ac\\.ke|kicd/i.test(control.href || "");
    const action = isVideoPicker ? "opened"
      : isBookPicker || isExternalResource || /read|open|view|book|lesson|homework|assignment|subject|grade|resource/.test(lower) ? "opened"
      : /save|submit|publish|upload|record|mark/.test(lower) ? "submitted"
      : "interacted";
    const targetType = isVideoPicker ? "video"
      : isBookPicker || /book|read|ebook|e-book|pdf/.test(lower) || (isExternalResource && /kec\\.ac\\.ke|kicd/i.test(control.href || "")) ? "ebook"
      : /homework|assignment/.test(lower) ? "homework"
      : /lesson|subject|grade/.test(lower) ? "lesson"
      : "workspace";
    void record(action, targetType, label);
  }, true);

  document.addEventListener("play", event => {
    if (!(event.target instanceof HTMLMediaElement)) return;
    const profile = getProfile();
    if (!profile || !TRACKABLE_ROLES.has(profile.role)) return;
    const title = document.querySelector("#studentVideoTitle,#teacherVideoTitle,#grade3VideoHeading")?.textContent?.trim() || "Video lesson";
    void record("played", "video", title);
  }, true);

  return { recordPageView, record };
}
