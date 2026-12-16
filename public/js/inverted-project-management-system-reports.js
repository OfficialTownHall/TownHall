/**
 * inverted-project-management-system-reports.html — page script.
 *
 * TEMPORARY PLACEHOLDER DATA — no live data is wired in yet.
 * The bar chart and the numbers to its right come from ONE dataset so they
 * always correlate. Change the dataset below and both update together.
 *
 * Placeholder dataset (Created vs. Resolved per month, Jan–Jun):
 *   CREATED  = [14, 18, 22, 26, 30, 20]   (sum 130)
 *   RESOLVED = [10, 16, 20, 24, 28, 18]   (sum 116)
 * Numbers beside the chart are computed from it:
 *   Today         = Created in June                  = 20
 *   This Week     = Created in May + June            = 30 + 20 = 50
 *   This Month    = Created + Resolved in June       = 20 + 18 = 38
 *   This Year     = Created total, Jan–Jun           = 130
 *   This Year     = Resolved total, Jan–Jun          = 116
 *   Total         = Created + Resolved, Jan–Jun      = 246
 * (The mockup prints different, internally inconsistent figures —
 * 20 / 67 / 28 / 22 / 23 / 322 — which cannot be derived from any one
 * dataset, so the computed values above intentionally replace them.)
 *
 * The "Project Status" doughnut uses the mockup's printed legend values
 * (OPEN 4, IN PROGRESS 2, QA TESTING 1, COMPLETED 120) verbatim, even
 * though they sum to 127 while the mockup also says "Total: 33 Projects".
 */
document.addEventListener("DOMContentLoaded", () => {
  /* ---------- Shared placeholder dataset ---------- */
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "June"];
  var CREATED = [14, 18, 22, 26, 30, 20];
  var RESOLVED = [10, 16, 20, 24, 28, 18];
  var STATUS_LABELS = ["OPEN", "IN PROGRESS", "QA TESTING", "COMPLETED"];
  var STATUS_VALUES = [4, 2, 1, 120]; // mockup legend values, verbatim
  var STATUS_COLORS = ["#2e9e44", "#155282", "#f2622e", "#d1d5db"];

  function sum(arr) {
    return arr.reduce(function (a, b) { return a + b; }, 0);
  }

  /* ---------- Numbers beside the bar chart (computed from the dataset) ---------- */
  function fillStats() {
    var createdTotal = sum(CREATED);
    var resolvedTotal = sum(RESOLVED);
    var values = {
      today: CREATED[5],
      week: CREATED[4] + CREATED[5],
      month: CREATED[5] + RESOLVED[5],
      "year-created": createdTotal,
      "year-resolved": resolvedTotal,
      total: createdTotal + resolvedTotal,
    };
    document.querySelectorAll("[data-stat]").forEach(function (el) {
      var key = el.getAttribute("data-stat");
      if (values[key] !== undefined) el.textContent = String(values[key]);
    });
  }
  fillStats();

  /* ---------- Charts ---------- */
  if (typeof window.Chart === "undefined") return;

  function statusChartConfig() {
    return {
      type: "doughnut",
      data: {
        labels: STATUS_LABELS,
        datasets: [{ data: STATUS_VALUES, backgroundColor: STATUS_COLORS, borderWidth: 2, borderColor: "#ffffff" }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: { legend: { display: false } },
      },
    };
  }

  function statsChartConfig() {
    return {
      type: "bar",
      data: {
        labels: MONTHS,
        datasets: [
          { label: "Created", data: CREATED, backgroundColor: "#155282" },
          { label: "Resolved", data: RESOLVED, backgroundColor: "#f2622e" },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, max: 35, ticks: { stepSize: 5 } },
          x: { grid: { display: false } },
        },
      },
    };
  }

  var statusCanvas = document.getElementById("statusChart");
  if (statusCanvas) new window.Chart(statusCanvas, statusChartConfig());
  var statsCanvas = document.getElementById("statsChart");
  if (statsCanvas) new window.Chart(statsCanvas, statsChartConfig());

  /* ---------- "Created vs. Resolved" dropdown: picking an option only
   * changes the label for now (placeholder options; the mockup shows no
   * data for them). ---------- */
  var statLabel = document.querySelector(".stat-label");
  document.querySelectorAll(".stat-option").forEach(function (opt) {
    opt.addEventListener("click", function () {
      if (statLabel) statLabel.textContent = opt.textContent.trim();
    });
  });

  /* ---------- Expand modals: charts inside a modal can only be built
   * after the modal HTML is injected, so initialise them on open.
   * (site.js's own trigger handler runs first and opens the modal.) ---------- */
  document.addEventListener("click", function (e) {
    var trigger = e.target.closest("[data-modal-open]");
    if (!trigger) return;
    var id = trigger.getAttribute("data-modal-open");
    setTimeout(function () {
      if (id === "expand-report-status") {
        var c = document.getElementById("statusChartModal");
        if (c && !window.Chart.getChart(c)) new window.Chart(c, statusChartConfig());
      }
      if (id === "expand-report-stats") {
        var s = document.getElementById("statsChartModal");
        if (s && !window.Chart.getChart(s)) new window.Chart(s, statsChartConfig());
        fillStats(); // modal [data-stat] cells only exist once it is open
      }
      if (id === "expand-report-activity") {
        fillStats();
      }
    }, 0);
  });
});
