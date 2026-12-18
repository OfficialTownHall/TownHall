/* TownHall profile / expert search (expert-search.html).
 * Reached by clicking a skill in the Experience list on a member
 * profile (expert-search.html?tag=<skill>); also searchable
 * directly. In the Next.js app it reads GET /api/members?tag=&q=
 * (privacy enforced server-side). On the static site there is no
 * API, so it searches the built-in member directory below (the
 * seeded members and their skills) plus the signed-in member's
 * own saved skills from Complete Profile (localStorage), so a
 * skill you just added still finds you. */
(function () {
  "use strict";

  /* Subpath installs (e.g. /townhall/demo): prefix root-absolute URLs. */
  var BASE = ((window.__TH__ || {}).basePath || "").replace(/\/+$/, "");
  function bp(p) {
    p = String(p == null ? "" : p);
    if (!BASE || p.charAt(0) !== "/" || p === BASE || p.indexOf(BASE + "/") === 0) return p;
    return BASE + p;
  }
  function bpData(v) {
    if (!BASE || v == null) return v;
    if (typeof v === "string") return /^\/(uploads|images)\//.test(v) ? bp(v) : v;
    if (Array.isArray(v)) return v.map(bpData);
    if (typeof v === "object") { var o = {}; for (var k in v) o[k] = bpData(v[k]); return o; }
    return v;
  }
  var DIRECTORY = [
    { name: "Brian Modansky", username: "DavinciEffect", title: "Cooperative Founder", expertTags: ["Cooperative Governance", "Web Hosting", "Community Building"] },
    { name: "Sarah Lindqvist", username: "sarah.lindqvist", title: "Board Member", expertTags: ["Board Governance", "Financial Reporting", "Transparency"] },
    { name: "Marcus Webb", username: "marcus.webb", title: "Moderator", expertTags: ["Moderation", "Member Education", "Community"] },
    { name: "Priya Nair", username: "priya.nair", title: "Web Developer", expertTags: ["WordPress", "PHP", "Front-End Development"] },
    { name: "Diego Alvarez", username: "diego.alvarez", title: "Site Owner", expertTags: ["E-Commerce", "Site Migrations", "Small Business"] },
    { name: "Emily Chen", username: "emily.chen", title: "Community Member", expertTags: ["Community Forums", "Member Support", "Advocacy"] },
    { name: "Aisha Rahman", username: "aisha.rahman", title: "Sustainability Advocate", expertTags: ["Sustainability", "Green Energy", "Infrastructure"] },
    { name: "Nora Fitzgerald", username: "nora.fitzgerald", title: "Security-Minded Member", expertTags: ["Account Security", "Authentication", "Privacy"] },
    { name: "Ken Watanabe", username: "ken.watanabe", title: "Hardware Enthusiast", expertTags: ["Networking", "IPv6", "Server Hardware"] }
  ];

  function ownTags() {
    try {
      var saved = JSON.parse(localStorage.getItem("townhall.completeProfile.v1") || "null");
      var own = saved && (Array.isArray(saved.skills) ? saved.skills : saved.tags);
      if (Array.isArray(own)) return own.filter(Boolean);
    } catch (e) { /* storage unavailable */ }
    return [];
  }

  function directory() {
    var tags = ownTags();
    return DIRECTORY.map(function (m, i) {
      if (i !== 0 || !tags.length) return m;
      var merged = m.expertTags.slice();
      tags.forEach(function (t) {
        if (!merged.some(function (x) { return x.toLowerCase() === String(t).toLowerCase(); })) merged.push(t);
      });
      return { name: m.name, username: m.username, title: m.title, expertTags: merged };
    });
  }

  function matches(member, q) {
    if (!q) return true;
    var needle = q.trim().toLowerCase();
    if (!needle) return true;
    if (member.name.toLowerCase().indexOf(needle) !== -1) return true;
    if ((member.username || "").toLowerCase().indexOf(needle) !== -1) return true;
    return (member.expertTags || []).some(function (t) {
      return t.toLowerCase().indexOf(needle) !== -1;
    });
  }

  function profileHref(member) {
    /* App: the member's profile address (/<profileUrl> or
       /<username>) is a real route. Static directory entries have
       no app route, so they keep the profile page link. */
    var slug = member.profileUrl || member.username;
    if (window.__TH__ && slug &&
        /^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(slug))
      return bp("/" + encodeURIComponent(slug));
    return member.id
      ? "member-profile.html?id=" + encodeURIComponent(member.id)
      : "member-profile.html";
  }

  function render(members, q) {
    var list = document.getElementById("expert-results");
    var status = document.getElementById("expert-search-status");
    if (!list) return;
    list.innerHTML = "";
    members.forEach(function (m) {
      var card = document.createElement("article");
      card.className = "rounded-xl border border-gray-300 bg-white p-6 shadow-sm";
      var h = document.createElement("h3");
      h.className = "text-2xl font-semibold";
      var nameLink = document.createElement("a");
      nameLink.href = profileHref(m);
      nameLink.className = "text-brand hover:text-brand-dark hover:underline";
      nameLink.textContent = m.name;
      h.appendChild(nameLink);
      /* Profile photo beside the name: uploaded photo, else the
         faded default. */
      var head = document.createElement("div");
      head.className = "flex items-center gap-4";
      var photo = document.createElement("img");
      photo.src = (m.avatar && !/avatar-default\.svg/.test(m.avatar))
        ? bp(m.avatar) : bp("/images/avatar-default.svg");
      photo.alt = "";
      photo.className = "h-14 w-14 shrink-0 rounded-full object-cover";
      head.appendChild(photo);
      head.appendChild(h);
      card.appendChild(head);
      var meta = document.createElement("p");
      meta.className = "mt-1 text-lg text-gray-600";
      meta.textContent = [m.title, m.username ? "@" + m.username : ""].filter(Boolean).join(" · ");
      if (meta.textContent) card.appendChild(meta);
      var tags = document.createElement("ul");
      tags.className = "mt-4 flex flex-wrap gap-2";
      (m.expertTags || []).forEach(function (t) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = "expert-search.html?tag=" +
          encodeURIComponent(String(t).split(/\s+—\s+/)[0].trim());
        a.className = "inline-flex rounded-md bg-[#f0f0f0] px-4 py-1.5 text-base text-gray-700 hover:bg-gray-200 hover:underline";
        if (q && t.toLowerCase() === q.trim().toLowerCase()) a.setAttribute("aria-current", "true");
        a.textContent = t;
        li.appendChild(a);
        tags.appendChild(li);
      });
      card.appendChild(tags);
      list.appendChild(card);
    });
    if (status) {
      status.textContent = members.length
        ? members.length + (members.length === 1 ? " member" : " members") +
          (q ? ' with skills matching "' + q + '"' : " in the member directory")
        : 'No members found with skills matching "' + q + '". Try another skill or name.';
    }
  }

  function search(q) {
    var url = bp("/api/members") + (q ? "?tag=" + encodeURIComponent(q) : "");
    return fetch(url, { headers: { Accept: "application/json" } })
      .then(function (r) {
        if (!r.ok) throw new Error("api " + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.members)) throw new Error("bad payload");
        return data.members;
      })
      .catch(function () {
        /* Static site (no API): search the built-in directory. */
        return directory().filter(function (m) { return matches(m, q); });
      });
  }

  function init() {
    var input = document.getElementById("expert-search-input");
    var form = document.getElementById("expert-search-form");
    if (!input) return;
    var params = new URLSearchParams(window.location.search);
    var initial = params.get("tag") || params.get("q") || "";
    input.value = initial;
    var run = function (q) {
      search(q).then(function (members) { render(members, q); });
    };
    run(initial);
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = input.value.trim();
        var next = "expert-search.html" + (q ? "?tag=" + encodeURIComponent(q) : "");
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", next);
        }
        run(q);
      });
    }
    input.addEventListener("input", function () { run(input.value.trim()); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
