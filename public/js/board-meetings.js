/**
 * board-meetings.html — page script.
 *
 * "Search Meeting" is a calendar date picker (flatpickr, vendored), not a
 * text search: picking a date shows only the meetings on that date.
 * There is no Clear button: deleting the chosen date from the input
 * returns to all meetings. The picker input itself is wired by
 * js/site.js (any input[data-flatpickr] gets a calendar, dateFormat
 * "m/d/Y", as on the reports page); this file only attaches the onChange
 * filter to the instance site.js created. The calendar icon inside the
 * input is also wired by site.js (a [data-calendar-icon] button inside
 * a .date-field wrapper opens the picker).
 *
 * Meeting dates come from the mockup rows themselves (month + day only —
 * the mockup prints no year), stored on each row as data-meeting-date
 * ("MM-DD"), so the filter compares month/day only.
 */
document.addEventListener("DOMContentLoaded", () => {
  var input = document.getElementById("meeting-date");
  var rows = Array.prototype.slice.call(
    document.querySelectorAll("#meetings-list-items > li")
  );
  var emptyMsg = document.getElementById("no-meetings");
  if (!input || rows.length === 0) return;

  function monthDay(date) {
    var m = String(date.getMonth() + 1);
    var d = String(date.getDate());
    return (m.length < 2 ? "0" + m : m) + "-" + (d.length < 2 ? "0" + d : d);
  }

  function applyFilter(selected) {
    var wanted = selected ? monthDay(selected) : null;
    var visible = 0;
    rows.forEach(function (row) {
      var match = !wanted || row.getAttribute("data-meeting-date") === wanted;
      row.classList.toggle("hidden", !match);
      if (match) visible += 1;
    });
    if (emptyMsg) emptyMsg.classList.toggle("hidden", visible !== 0);
  }

  function attachOnChange(picker) {
    if (picker && typeof picker.set === "function") {
      picker.set("onChange", function (dates) {
        applyFilter(dates && dates[0] ? dates[0] : null);
      });
    }
  }

  if (input._flatpickr) {
    attachOnChange(input._flatpickr);
  } else if (typeof window.flatpickr !== "undefined") {
    // Fallback if site.js did not wire the input (e.g. flatpickr loaded late).
    attachOnChange(window.flatpickr(input, { dateFormat: "m/d/Y" }));
  }

  // No Clear button: if the user deletes the chosen date from the input,
  // show all meetings again.
  input.addEventListener("input", function () {
    if (input.value.trim() === "") applyFilter(null);
  });
});
