export function initEmergencyAlerts({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const types = [
    ["medical", "Medical emergency"],
    ["security", "Security / safety threat"],
    ["fire", "Fire / evacuation"],
    ["accident", "Accident / injury"],
    ["missing_person", "Missing learner / person"],
    ["other", "Other urgent incident"]
  ];
  let loading = false;

  const schoolHost = $("schoolEmergencyPanel");
  const teacherHost = $("teacherEmergencyPanel");

  function hostFor(profile) {
    return profile?.role === "teacher" ? teacherHost : schoolHost;
  }

  function renderForm(host, role) {
    if (!host) return;
    host.innerHTML = `
      <div class="emergency-heading">
        <div><p class="eyebrow">URGENT SCHOOL RESPONSE</p><h3>Emergency alert</h3>
        <p class="muted form-help">${role === "teacher" ? "Send an urgent alert to your school management team." : "Send an urgent alert to staff and teachers at your school."}</p></div>
        <span class="emergency-sos-mark">SOS</span>
      </div>
      <form class="emergency-form" data-emergency-form>
        <div><label>Emergency type</label><select name="alert_type" required>${types.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("")}</select></div>
        <div><label>What is happening? *</label><textarea name="message" rows="3" maxlength="1200" required placeholder="Describe the emergency, exact location and help needed."></textarea></div>
        <button class="btn btn-danger emergency-send" type="submit">🚨 SEND EMERGENCY ALERT</button>
        <p class="form-message" data-emergency-message role="status"></p>
      </form>
      <div class="emergency-feed-heading"><h4>School emergency alerts</h4><button type="button" class="btn btn-quiet" data-emergency-refresh>Refresh</button></div>
      <div class="emergency-feed" data-emergency-feed><p class="empty">Loading emergency alerts…</p></div>`;
    host.querySelector("[data-emergency-form]")?.addEventListener("submit", sendAlert);
    host.querySelector("[data-emergency-refresh]")?.addEventListener("click", () => load());
    host.querySelector("[data-emergency-feed]")?.addEventListener("click", updateStatus);
  }

  async function sendAlert(event) {
    event.preventDefault();
    const profile = getProfile();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    const message = form.querySelector("[data-emergency-message]");
    if (!profile?.school_id || !profile?.id) {
      message.textContent = "Your account is not linked to a school. Contact school management.";
      return;
    }
    const data = new FormData(form);
    const incident = String(data.get("message") || "").trim();
    if (!incident) { message.textContent = "Please describe the emergency."; return; }
    button.disabled = true;
    button.textContent = "Sending alert…";
    message.textContent = "";
    try {
      const { error } = await db.from("emergency_alerts").insert({
        school_id: profile.school_id,
        created_by: profile.id,
        alert_type: String(data.get("alert_type") || "other"),
        message: incident,
        status: "open"
      });
      if (error) throw error;
      form.reset();
      message.textContent = "Emergency alert sent to your school. Keep this page open for acknowledgement.";
      await load();
    } catch (error) {
      message.textContent = "Alert could not be sent: " + (error?.message || "Please try again.");
    } finally {
      button.disabled = false;
      button.textContent = "🚨 SEND EMERGENCY ALERT";
    }
  }

  async function updateStatus(event) {
    const button = event.target.closest("[data-emergency-status]");
    if (!button) return;
    const profile = getProfile();
    if (!profile || !["school_admin","super_admin"].includes(profile.role)) return;
    const id = button.dataset.id, status = button.dataset.emergencyStatus;
    button.disabled = true;
    const patch = { status };
    if (status === "acknowledged") patch.acknowledged_at = new Date().toISOString();
    if (status === "resolved") patch.resolved_at = new Date().toISOString();
    try {
      const { error } = await db.from("emergency_alerts").update(patch).eq("id", id).eq("school_id", profile.school_id);
      if (error) throw error;
      await load();
    } catch (error) {
      button.disabled = false;
      const host = hostFor(profile);
      const note = host?.querySelector("[data-emergency-message]");
      if (note) note.textContent = "Could not update alert: " + (error?.message || "Please try again.");
    }
  }

  async function load() {
    if (loading) return;
    const profile = getProfile();
    if (!profile?.school_id || !["school_admin","super_admin","teacher"].includes(profile.role)) return;
    const host = hostFor(profile);
    if (!host) return;
    loading = true;
    const feed = host.querySelector("[data-emergency-feed]");
    if (feed && !feed.dataset.loaded) feed.innerHTML = '<p class="empty">Loading emergency alerts…</p>';
    try {
      const { data, error } = await db.from("emergency_alerts")
        .select("id,school_id,created_by,alert_type,message,status,created_at,acknowledged_at,resolved_at")
        .eq("school_id", profile.school_id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      const alerts = data || [];
      const ids = [...new Set(alerts.map(x => x.created_by).filter(Boolean))];
      let people = {};
      if (ids.length) {
        const peopleResult = await db.from("profiles").select("id,full_name,role").in("id", ids);
        if (!peopleResult.error) people = Object.fromEntries((peopleResult.data || []).map(x => [x.id, x]));
      }
      const admin = ["school_admin","super_admin"].includes(profile.role);
      if (!feed) return;
      feed.dataset.loaded = "true";
      // Teachers only see alerts that still need acknowledgement. Once management acknowledges an alert, remove it from the teacher dashboard; administrators retain the full status history.
      const visibleAlerts = admin ? alerts : alerts.filter(alert => (alert.status || "open") === "open");
      feed.innerHTML = visibleAlerts.length ? visibleAlerts.map(alert => {
        const sender = people[alert.created_by] || {};
        const label = types.find(x => x[0] === alert.alert_type)?.[1] || alert.alert_type;
        const status = alert.status || "open";
        const actions = admin && status !== "resolved"
          ? '<div class="emergency-actions">'+(status === "open" ? '<button class="btn btn-quiet" data-emergency-status="acknowledged" data-id="'+esc(alert.id)+'" type="button">Acknowledge</button>' : '')+'<button class="btn btn-danger" data-emergency-status="resolved" data-id="'+esc(alert.id)+'" type="button">Mark resolved</button></div>'
          : '';
        return '<article class="emergency-card status-'+esc(status)+'"><div class="emergency-card-top"><strong>'+esc(label)+'</strong><span class="emergency-status">'+esc(status.replaceAll("_"," "))+'</span></div><p>'+esc(alert.message)+'</p><div class="emergency-meta"><span>'+esc(sender.full_name || "School user")+' · '+esc(sender.role || "member")+'</span><time>'+esc(new Date(alert.created_at).toLocaleString())+'</time></div>'+actions+'</article>';
      }).join("") : '<p class="empty">No active emergency alerts. Acknowledged alerts are cleared from this teacher view.</p>';
    } catch (error) {
      if (feed) feed.innerHTML = '<p class="empty">Could not load emergency alerts: '+esc(error?.message || "Please refresh.")+'</p>';
    } finally { loading = false; }
  }

  function loadForCurrentUser() {
    const profile = getProfile();
    if (!profile?.school_id) return;
    if (schoolHost) schoolHost.classList.toggle("hidden", !["school_admin","super_admin"].includes(profile.role));
    if (teacherHost) teacherHost.classList.toggle("hidden", profile.role !== "teacher");
    const host = hostFor(profile);
    if (host && !host.dataset.emergencyReady) {
      renderForm(host, profile.role);
      host.dataset.emergencyReady = "true";
    }
    load();
  }

  loadForCurrentUser();
  return { load: loadForCurrentUser };
}
