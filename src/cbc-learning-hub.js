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
  });
}
