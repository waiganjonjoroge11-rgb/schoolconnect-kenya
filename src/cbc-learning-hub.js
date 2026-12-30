const KEC_GRADE_CATALOGUES = {
  "1": "https://lms.kec.ac.ke/course/index.php?categoryid=74",
  "2": "https://lms.kec.ac.ke/course/index.php?categoryid=80",
  "3": "https://lms.kec.ac.ke/course/index.php?categoryid=320",
  "4": "https://lms.kec.ac.ke/course/index.php?categoryid=92",
  "5": "https://lms.kec.ac.ke/course/index.php?categoryid=94",
  "6": "https://lms.kec.ac.ke/course/index.php?categoryid=151",
  "7": "https://lms.kec.ac.ke/course/index.php?categoryid=67",
  "8": "https://lms.kec.ac.ke/course/index.php?categoryid=107",
  "9": "https://lms.kec.ac.ke/course/index.php?categoryid=653"
};

function updateHub(hub) {
  const grade = hub.querySelector("[data-cbc-grade]");
  const subject = hub.querySelector("[data-cbc-subject]");
  const catalog = hub.querySelector("[data-cbc-catalog]");
  const search = hub.querySelector("[data-cbc-youtube-search]");
  const note = hub.querySelector("[data-cbc-grade-note]");
  const gradeValue = grade?.value || "3";
  const subjectValue = subject?.value || "all";
  const gradeLabel = "Grade " + gradeValue;
  if (catalog) {
    catalog.href = KEC_GRADE_CATALOGUES[gradeValue] || "https://lms.kec.ac.ke/";
    catalog.textContent = "Open official " + gradeLabel + " KEC catalogue ↗";
  }
  if (search) {
    const topic = subjectValue === "all" ? "all learning areas" : subjectValue;
    search.href = "https://www.youtube.com/results?search_query=" +
      encodeURIComponent("Kenya CBC " + gradeLabel + " " + topic + " lesson");
    search.textContent = "Find " + (subjectValue === "all" ? "lessons" : subjectValue) + " on YouTube ↗";
  }
  if (note) {
    note.textContent = gradeLabel + " official KEC catalogue selected" +
      (subjectValue === "all" ? " · all learning areas." : " · " + subjectValue + ".") +
      " KEC may require its own site to display some books; SchoolConnect PDF uploads remain readable here.";
  }
}

export function initCbcLearningHubs() {
  document.querySelectorAll("[data-cbc-hub]").forEach(hub => {
    updateHub(hub);
    hub.addEventListener("change", event => {
      if (event.target.matches("[data-cbc-grade], [data-cbc-subject]")) updateHub(hub);
    });
    hub.addEventListener("click", event => {
      const button = event.target.closest("[data-cbc-play-url]");
      if (!button) return;
      const input = hub.querySelector("[data-cbc-video-url]");
      const status = hub.querySelector("[data-cbc-video-status]");
      const frame = hub.querySelector("[data-cbc-video]");
      try {
        const url = new URL((input?.value || "").trim());
        const host = (url.hostname.startsWith("www.") ? url.hostname.slice(4) : url.hostname).toLowerCase();
        if (!["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
          throw new Error("Paste a YouTube video or playlist link.");
        }
        const segments = url.pathname.split("/").filter(Boolean);
        const videoId = host === "youtu.be"
          ? segments[0]
          : (url.searchParams.get("v") || (["embed", "shorts"].includes(segments[0]) ? segments[1] : "") || "");
        const playlistId = url.searchParams.get("list");
        if (!videoId && !playlistId) throw new Error("That YouTube link does not contain a video or playlist.");
        frame.src = videoId
          ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId) + (playlistId ? "?list=" + encodeURIComponent(playlistId) : "?rel=0")
          : "https://www.youtube-nocookie.com/embed/videoseries?list=" + encodeURIComponent(playlistId) + "&rel=0";
        if (status) status.textContent = "Loading the selected YouTube lesson in this page.";
        frame.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (error) {
        if (status) status.textContent = error.message || "Enter a valid YouTube video or playlist link.";
      }
    });
  });
}
