/* TownHall vertical themes (Next.js build).
   Admin -> Template -> Theme offers thumbnail selectors: "default"
   (Current / Default — TownHall, the site exactly as shipped),
   "civil-government" (Civil & Local Government — City of
   Riverton), "non-profit" (Non-Profit — Bright Futures
   Foundation), "credit-unions" (Harbor Federal Credit Union),
   "homeowners-associations" (Maple Grove Homeowners Association),
   "healthcare" (Willow Creek Health Alliance), "education"
   (Riverbend School District), "technology" (Northstar Technology
   Collective) and "trade-associations" (United Builders Trade
   Association) — every organisation a fictional demo. The
   choice persists server-side in SiteSetting "vertical_theme" via
   PATCH /api/admin/settings (allowlisted + validated there); the
   template route injects the active value as
   window.__TH__.verticalTheme and loads this script only when a
   vertical theme is active or on the Admin Theme page.
   Default: this script changes nothing except wiring the selector.
   Admin pages are NEVER restyled or rewritten by the app theme
   (permanent promo logo + original blue sidebar/hover/active);
   on Admin -> Theme this script only wires the selector cards.
   The logo/favicon are never swapped in either theme: the
   promotional townhall.software logo is permanent by default
   (a Styles upload may override the public header/footer).
   Any vertical theme: an overlay rewrites branding, demo content
   and imagery on public pages, including API-hydrated lists via
   MutationObserver; title/meta/OG/logo/company are already applied
   server-side (lib/vertical-theme.ts). Database/demo records are
   never modified (editable field values are not touched either);
   switching back to Default restores the original site exactly.
   Each theme has its own default colour scheme, shown with
   swatches + hex on its selector card — no two themes share a
   scheme (Default: TownHall Blue #2e7cc0/#f59e0b; Civil:
   #1b5e43/#b9975b; Non-Profit #665c99/#8fbc6b; Credit Unions
   #114a73/#b57e10; Home Owners Associations #5c7a3f/#c96f3b;
   Healthcare #0f7a94/#e4572e; Education #2f4da1/#f2b705;
   Technology #5b5bd6/#22b8cf; Trade Associations
   #8a3b2e/#d6b25e): the settings endpoint
   resets any Styles colours server-side on an actual switch, so
   the new theme's default scheme applies (logo/font kept). */
(function () {
  "use strict";
  var KEY = "vertical_theme";
  var CIVIL = "civil-government";
  var NONPROFIT = "non-profit";
  var THEME_IDS = ["default", CIVIL, NONPROFIT, "credit-unions",
    "homeowners-associations", "healthcare", "education",
    "technology", "trade-associations"];
  var BASE = ((window.__TH__ || {}).basePath || "").replace(/\/+$/, "");
  function get() {
    var v = (window.__TH__ || {}).verticalTheme;
    return THEME_IDS.indexOf(v) !== -1 ? v : "default";
  }
  function set(v) {
    return fetch(BASE + "/api/admin/settings", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ settings: { vertical_theme: THEME_IDS.indexOf(v) !== -1 ? v : "default" } })
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          throw new Error(body.error || ("Could not save theme (" + res.status + ")"));
        });
      }
      return res.json().catch(function () { return {}; });
    });
  }
  window.TownHallVerticalTheme = { get: get, set: set, KEY: KEY, CIVIL: CIVIL, NONPROFIT: NONPROFIT, THEMES: THEME_IDS.slice() };

  var inAdmin = /\/admin\//.test(location.pathname);

  /* Per-theme About Us example explainer video (Brian 2026-12-20):
     swap the shipped Cooperative player for the active theme's own
     narrated/captioned video. Admin-custom YouTube/upload players
     carry no [data-about-theme-video] marker and are never touched. */
  function applyAboutVideo() {
    var v = document.querySelector("[data-about-theme-video]");
    if (!v || inAdmin) return;
    var slug = get() === "default" ? "cooperative" : get();
    var base = prefix + "videos/about-" + slug;
    if (v.getAttribute("src") !== base + ".mp4?v=intro-v7") {
      v.setAttribute("src", base + ".mp4?v=intro-v7");
      v.setAttribute("poster", base + ".jpg?v=intro-v7");
      var track = v.querySelector("track");
      if (track) track.setAttribute("src", base + ".vtt?v=intro-v7");
      v.load();
    }
  }

  var prefix = /\/admin\//.test(location.pathname) ? "../" : "";
  var CIVIL_IMG = {
    meeting: prefix + "images/civil/civil-audience-meeting.jpg",
    ballot: prefix + "images/civil/civil-ballot-box.jpg",
    townhall: prefix + "images/civil/civil-townhall.jpg",
    meetings: prefix + "images/civil/civil-meetings.jpg",
    residents: prefix + "images/civil/civil-residents.jpg",
    budget: prefix + "images/civil/civil-budget-analytics.jpg",
    projects: prefix + "images/civil/civil-projects.jpg"
  };
  var NP_IMG = {
    meeting: prefix + "images/nonprofit/nonprofit-volunteers.jpg",
    ballot: prefix + "images/nonprofit/nonprofit-food-pantry.jpg",
    townhall: prefix + "images/nonprofit/nonprofit-community.jpg",
    meetings: prefix + "images/nonprofit/nonprofit-mentoring.jpg",
    residents: prefix + "images/nonprofit/nonprofit-supporters.jpg",
    budget: prefix + "images/nonprofit/nonprofit-impact.jpg",
    projects: prefix + "images/nonprofit/nonprofit-programs.jpg"
  };
  var isNP = get() === NONPROFIT;
  var isCivil = get() === CIVIL;
  function slugImg(slug) {
    var base = prefix + "images/" + slug + "/" + slug + "-";
    return {
      meeting: base + "meeting.jpg", ballot: base + "ballot.jpg",
      townhall: base + "community.jpg", meetings: base + "meetings.jpg",
      residents: base + "members.jpg", budget: base + "impact.jpg",
      projects: base + "projects.jpg"
    };
  }
  var IMG = isNP ? NP_IMG : isCivil ? CIVIL_IMG : slugImg(get());
  var IMG_DIR = isNP ? "images/nonprofit/"
    : isCivil ? "images/civil/" : "images/" + get() + "/";
  var ROTATE = [IMG.meeting, IMG.townhall, IMG.ballot, IMG.meetings, IMG.residents, IMG.projects, IMG.budget];


  /* ---- Theme-switch overlay: logo + spinner until complete ----
     Shown the moment a selector card is clicked, kept across the
     reload that applies the new theme (sessionStorage flag + the
     route's early inline script on Admin > Theme), and removed only
     once the reloaded page has finished loading. On error it is
     removed and the cards are re-enabled. */
  var SWITCH_KEY = "th-theme-switching";
  var SWITCH_LABELS = {
    "civil-government": "Switching to Civil & Local Government…",
    "non-profit": "Switching to Non-Profit…",
    "credit-unions": "Switching to Credit Unions…",
    "homeowners-associations": "Switching to Home Owners Associations…",
    healthcare: "Switching to Healthcare…",
    education: "Switching to Education…",
    technology: "Switching to Technology…",
    "trade-associations": "Switching to Trade Associations…"
  };
  function switchLabel(choice) {
    return SWITCH_LABELS[choice] || "Switching to Current / Default…";
  }
  function showSwitchOverlay(choice) {
    var existing = document.getElementById("th-theme-switch-overlay");
    if (existing) {
      var t = existing.querySelector("[data-th-switch-text]");
      if (t && choice) t.textContent = switchLabel(choice);
      return existing;
    }
    if (!document.getElementById("th-theme-switch-style")) {
      var style = document.createElement("style");
      style.id = "th-theme-switch-style";
      style.textContent =
        "@keyframes th-theme-spin{to{transform:rotate(360deg)}}" +
        "#th-theme-switch-overlay .th-theme-spinner{animation:th-theme-spin .8s linear infinite}" +
        "@media (prefers-reduced-motion:reduce){#th-theme-switch-overlay .th-theme-spinner{animation-duration:2.4s}}";
      (document.head || document.documentElement).appendChild(style);
    }
    var overlay = document.createElement("div");
    overlay.id = "th-theme-switch-overlay";
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    overlay.setAttribute("aria-label", "Switching theme, please wait");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;gap:1.25rem;background:#ffffff;" +
      "transition:opacity .25s ease";
    var logo = document.createElement("img");
    logo.src = (BASE ? BASE + "/images/app-logo.svg" : prefix + "images/app-logo.svg");
    logo.alt = "TownHall";
    logo.style.cssText = "width:220px;max-width:70vw;height:auto";
    var spinner = document.createElement("div");
    spinner.className = "th-theme-spinner";
    spinner.setAttribute("aria-hidden", "true");
    spinner.style.cssText =
      "width:44px;height:44px;border-radius:9999px;border:5px solid #dbe9f3;" +
      "border-top-color:#2e7cc0";
    var text = document.createElement("p");
    text.setAttribute("data-th-switch-text", "");
    text.textContent = switchLabel(choice);
    text.style.cssText = "margin:0;font:600 1rem/1.4 system-ui,sans-serif;color:#0d1b2e";
    overlay.appendChild(logo);
    overlay.appendChild(spinner);
    overlay.appendChild(text);
    (document.body || document.documentElement).appendChild(overlay);
    return overlay;
  }
  function hideSwitchOverlay() {
    try { sessionStorage.removeItem(SWITCH_KEY); } catch (e) {}
    var overlay = document.getElementById("th-theme-switch-overlay");
    if (!overlay) return;
    overlay.style.opacity = "0";
    setTimeout(function () { overlay.remove(); }, 260);
  }
  function finishSwitchOverlay() {
    var started = Date.now();
    function done() {
      var wait = Math.max(0, 450 - (Date.now() - started));
      setTimeout(hideSwitchOverlay, wait);
    }
    if (document.readyState === "complete") done();
    else window.addEventListener("load", done, { once: true });
    setTimeout(hideSwitchOverlay, 8000); /* never trap the admin */
  }

  var THEME_INFO = {
    "civil-government": { label: "Civil & Local Government", org: "City of Riverton", branded: "Riverton", scheme: ["#1b5e43", "#b9975b"], subnav: ["Utilities", "Library"], keep: ["Council Members", "Council Member"],
      desc: "City of Riverton TownHall: petitions, public comment, city council meetings, roads, parks, zoning, budget, public safety, utilities, library and transit — residents deciding local government priorities together." },
    "non-profit": { label: "Non-Profit", org: "Bright Futures Foundation", branded: "Bright Futures", scheme: ["#665c99", "#8fbc6b"], subnav: ["Grants", "Volunteers"], keep: ["Board Members", "Board Member"],
      desc: "Bright Futures Foundation TownHall: petitions, supporter forums, community meetings, after-school tutoring, the food pantry, volunteer mentors, programs and grants — supporters deciding community priorities together." },
    "credit-unions": { label: "Credit Unions", org: "Harbor Federal Credit Union", branded: "Harbor Federal", scheme: ["#114a73", "#b57e10"], subnav: ["Loans", "Branches"], keep: ["Board Members", "Board Member"] },
    "homeowners-associations": { label: "Home Owners Associations", org: "Maple Grove Homeowners Association", branded: "Maple Grove", scheme: ["#5c7a3f", "#c96f3b"], subnav: ["Amenities", "Landscaping"], keep: ["Board Members", "Board Member"] },
    healthcare: { label: "Healthcare", org: "Willow Creek Health Alliance", branded: "Willow Creek", scheme: ["#0f7a94", "#e4572e"], subnav: ["Clinics", "Wellness"], keep: ["Board Members", "Board Member"] },
    education: { label: "Education", org: "Riverbend School District", branded: "Riverbend", scheme: ["#2f4da1", "#f2b705"], subnav: ["Schools", "Programs"], keep: ["School Board Members", "School Board Member"] },
    technology: { label: "Technology", org: "Northstar Technology Collective", branded: "Northstar", scheme: ["#5b5bd6", "#22b8cf"], subnav: ["Guilds", "Projects"], keep: ["Board Members", "Board Member"] },
    "trade-associations": { label: "Trade Associations", org: "United Builders Trade Association", branded: "United Builders", scheme: ["#8a3b2e", "#d6b25e"], subnav: ["Chapters", "Training"], keep: ["Board Members", "Board Member"] }
  };

  /* ---- Selector cards (Admin -> Theme); present in every theme ---- */
  function wireSelector() {
    var cards = document.querySelectorAll("[data-vertical-theme-option]");
    if (!cards.length) return;
    var switching = null;
    try { switching = sessionStorage.getItem(SWITCH_KEY); } catch (e) {}
    if (switching) { showSwitchOverlay(switching); finishSwitchOverlay(); }
    var current = get();
    cards.forEach(function (card) {
      var active = card.getAttribute("data-vertical-theme-option") === current;
      card.setAttribute("aria-checked", active ? "true" : "false");
      card.classList.toggle("vertical-theme-selected", active);
      var badge = card.querySelector("[data-vertical-theme-badge]");
      if (badge) badge.classList.toggle("hidden", !active);
      card.addEventListener("click", function () {
        var choice = card.getAttribute("data-vertical-theme-option");
        if (choice === get() || card.disabled) return;
        cards.forEach(function (c) { c.disabled = true; });
        var st = document.querySelector("[data-vertical-theme-status]");
        if (st) st.textContent = "Saving theme…";
        try { sessionStorage.setItem(SWITCH_KEY, choice); } catch (e) {}
        showSwitchOverlay(choice);
        set(choice).then(function () {
          /* Overlay stays up across the reload (sessionStorage flag);
             wireSelector removes it once the new theme is loaded. */
          location.reload();
        }).catch(function (err) {
          hideSwitchOverlay();
          cards.forEach(function (c) { c.disabled = false; });
          if (st) st.textContent = err.message || "Could not save the theme. Please try again.";
        });
      });
    });
    var status = document.querySelector("[data-vertical-theme-status]");
    if (status) {
      var info = THEME_INFO[current];
      status.textContent = info
        ? info.label + " is active for every visitor: the site is showing the " +
          info.org + " demo, with its default colour scheme (Primary " +
          info.scheme[0] + " · Accent " + info.scheme[1] + "). Choose Current / " +
          "Default to restore the original TownHall site and its TownHall Blue " +
          "default colour scheme (#2e7cc0 / #f59e0b), or another theme above — " +
          "no two themes share a colour scheme."
        : "Current / Default is active for every visitor: the original TownHall " +
          "site, unchanged, with its TownHall Blue default colour scheme " +
          "(#2e7cc0 / #f59e0b). Choose another theme above to show that " +
          "vertical's fictional-organisation demo across the whole site, with " +
          "its own default colour scheme — no two themes share a scheme.";
    }
  }

  var isAdminPage = /\/admin\//.test(location.pathname) ||
    /\/admin-login(\.html)?$/.test(location.pathname);
  if (get() === "default" || isAdminPage) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireSelector);
    else wireSelector();
    return; /* Default theme / admin panel: no other changes, ever. */
  }

  /* ---- Vertical overlay (any non-default theme) ---- */
  document.documentElement.setAttribute("data-vertical-theme", get());
  /* Avoid a flash of the default branding: hide until first apply.
     The template route already injects this hide style server-side;
     only add one when it is absent, and always remove every copy. */
  function unhide() {
    document.querySelectorAll("#vertical-theme-hide").forEach(function (s) { s.remove(); });
  }
  if (!document.getElementById("vertical-theme-hide")) {
    var hide = document.createElement("style");
    hide.id = "vertical-theme-hide";
    hide.textContent = "html{visibility:hidden!important}";
    (document.head || document.documentElement).appendChild(hide);
  }
  setTimeout(unhide, 3000); /* never leave the page hidden */

  /* Curated phrase map for the shipped demo content (petitions, blog,
     forums, meetings, projects, roadmap, notifications), longest first. */
  var PHRASES = [
    ["I petition to add website statistics to the member homepage", "I petition to publish the city budget dashboard on the homepage"],
    ["I petition to include a free SSL certificate with every site", "I petition to include a free library card with every resident account"],
    ["One-Click WordPress Installs, Managed by the Cooperative", "Online Permit Applications, Managed by the City"],
    ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Resident Portal? Why We're Building Riverton's TownHall Online"],
    ["Email Hosting With Every Plan: What Members Asked For", "Free Park Wi-Fi: What Residents Asked For"],
    ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into City Council Decisions"],
    ["Member Workshops: Build a Faster Website This Winter", "Library Workshops: Get Help With Permits This Winter"],
    ["Green Energy for the Server Hall: Our Next Big Vote", "Solar Panels for City Hall: Our Next Big Vote"],
    ["IPv6 for Every Member Site: What Changes and Why", "Fiber Broadband for Every Neighborhood: What Changes and Why"],
    ["Free Site Migrations: Move to the Coop Without Downtime", "Free Home Weatherization: Lower Your Utility Bills"],
    ["Daily Backups for Every Member Site Are Here", "Weekly Street Sweeping for Every Neighborhood Is Here"],
    ["Meet the Members: Why We Own Our Hosting Together", "Meet the Residents: Why We Decide Riverton's Future Together"],
    ["Website Statistics on Your Homepage: Know Your Numbers", "City Budget Dashboard on Your Homepage: Know Your Numbers"],
    ["Protect Your Account With Two-Factor Authentication", "Protect Your Resident Account With Two-Factor Authentication"],
    ["nVidea Comes Out With New Chip", "Electric Buses Join the Riverton Transit Fleet"],
    ["The Future of Programming", "The Future of City Services"],
    ["Voting System Comes Online", "Resident Voting System Comes Online"],
    ["Monthly Meeting Coming Soon", "Monthly City Council Meeting Coming Soon"],
    ["Board of Directors Meeting", "City Council Meeting"],
    ["Member Town Hall — Open Forum", "Resident Town Hall — Open Forum"],
    ["Online — TownHall video room", "City Hall and online — TownHall video room"],
    ["Vote: daily backups petition results", "Vote: street sweeping petition results"],
    ["Q1 server budget review", "Q1 road-repair budget review"],
    ["Member Q&A with the board", "Resident Q&A with the mayor and council"],
    ["Workshops program kickoff", "Library workshops program kickoff"],
    ["New member introductions", "New resident introductions"],
    ["Annual membership report", "Annual city services report"],
    ["Green-energy upgrade timeline", "Solar panel timeline"],
    ["Server capacity update", "Road crew capacity update"],
    ["monthly uptime report", "monthly road-repair report"],
    ["Green-energy upgrade proposal", "Solar panel proposal"],
    ["Workshop budget", "Library workshop budget"],
    ["Membership report", "City services report"],
    ["Daily backups with one-click restore", "Weekly street sweeping in every neighborhood"],
    ["Forum threads for every category", "Neighborhood forums for every district"],
    ["Free site migration service", "Free home weatherization service"],
    ["Green-energy server hall upgrade", "Solar panels for City Hall and the library"],
    ["IPv6 for all member sites", "Fiber broadband for all neighborhoods"],
    ["Email hosting with every plan", "Free public Wi-Fi in every city park"],
    ["Member workshops platform", "Library workshops platform"],
    ["Homepage statistics dashboard", "City budget dashboard"],
    ["Nightly backup job with restore testing", "Nightly water-system testing route"],
    ["Seed relevant forum threads in every category", "Seed relevant neighborhood threads in every district"],
    ["Migration checklist and DNS cutover runbook", "Permit checklist and inspection runbook"],
    ["Solar and cooling quotes for board approval", "Solar quotes for city council approval"],
    ["IPv6 addressing plan and DNS records", "Fiber broadband plan and street map"],
    ["Managed WordPress update pipeline", "Online permit review pipeline"],
    ["Mailbox provisioning with SPF, DKIM and DMARC", "Park Wi-Fi provisioning and signage"],
    ["Workshop recordings archive and forum follow-up", "Library workshop recordings archive and forum follow-up"],
    ["Homepage statistics widgets for members", "City budget widgets for residents"],
    ["Draft plain-language terms summary", "Draft plain-language city charter summary"],
    ["Member directory with expertise search", "Resident directory with neighborhood search"],
    ["Fund a community support fund", "Fund a neighborhood improvement fund"],
    ["IPv6 rollout plan for member sites", "Fiber broadband rollout plan for neighborhoods"],
    ["Terms summary and statistics groundwork", "Charter summary and budget dashboard groundwork"],
    ["Board-approved petition projects", "Council-approved petition projects"],
    ["Homepage statistics and DNS redundancy", "Budget dashboard and road-repair reporting"],
    ["Make it easy to access website traffic reports from the homepage", "Make it easy to access city budget reports from the homepage"],
    ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make roads and utilities safer and more reliable"],
    ["Turn the approved terms of service into an understandable video", "Turn the approved city charter into an understandable video"],
    ["A member-funded pool for members facing hardship", "A city-funded pool for residents facing hardship"],
    ["Find members by hosting, security, and development skills", "Find residents by neighborhood, skills, and volunteer interests"],
    ["Servers, plans, performance, and infrastructure", "Roads, parks, utilities, and city infrastructure"],
    ["Account safety, abuse prevention, and hardening", "Emergency services, safety, and prevention"],
    ["New features and improvements to TownHall itself", "New city services and improvements to TownHall itself"],
    ["AI assistants and automation for the cooperative", "Digital services and automation for the city"],
    ["Bandwidth, peering, DNS, and connectivity", "Streets, transit, sidewalks, and connectivity"],
    ["Governance, membership, and cooperative policy", "Governance, residency, and city policy"],
    ["Cyber Security", "Public Safety & Emergency Services"],
    ["Bringing Board Members and Members Together", "Bringing Council Members and Residents Together"],
    ["TownHall Meetings", "City of Riverton Council Meetings"],
    ["Coopertive Web Hosting", "City Services"],
    ["Cooperative Web Hosting", "City Services"],
    ["New Server Row Is Live: What Members Should Notice", "New Community Center Is Open: What Residents Should Notice"],
    ["Scheduled Maintenance Window This Sunday Night", "Scheduled Road Closure This Sunday Night"],
    ["Daily Backups Are Now On for Every Member Site", "Weekly Street Sweeping Is Now On for Every Neighborhood"],
    ["Monthly Uptime Report: November Numbers Published", "Monthly Road-Repair Report: November Numbers Published"],
    ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Residents: Start Here"],
    ["Board Meeting Recap: Budgets, Servers, and Workshops", "City Council Recap: Budgets, Roads, and Library Workshops"],
    ["Green-Energy Upgrade: Updated Quotes and Vote Date", "Solar Panels for City Hall: Updated Quotes and Vote Date"],
    ["Member Workshops Return This Winter: Topic Requests", "Library Workshops Return This Winter: Topic Requests"],
    ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become City Council Decisions: A Refresher"],
    ["Speeding Up a Shared Hosting Site: Where to Start", "Reporting a Pothole on Your Street: Where to Start"],
    ["Speeding Up a Shared Hosting Site: First Steps", "Reporting a Pothole on Your Street: First Steps"],
    ["One-Click WordPress: Tips for a Clean First Install", "Online Permits: Tips for a Clean First Application"],
    ["Email at Your Own Domain: Setup Questions Answered", "Utility Bills at Your New Home: Setup Questions Answered"],
    ["Migrating From Another Host Without Downtime", "Moving to Riverton Without the Headaches"],
    ["SSL Certificates: Why the Padlock Matters", "Library Cards: Why Yours Matters"],
    ["When Does a Site Outgrow Shared Hosting?", "When Does a Neighborhood Need a New Park?"],
    ["Scaling for a Product Launch: A Member Checklist", "Preparing for a Block Party: A Resident Checklist"],
    ["Scaling for a Product Launch: Checklist", "Preparing for a Block Party: Checklist"],
    ["Load Balancing Explained in Plain Language", "Traffic Flow Explained in Plain Language"],
    ["Cloud Backups and Snapshots: What Is the Difference?", "Recycling and Yard Waste: What Is the Difference?"],
    ["Monitoring Your Site: Alerts That Actually Help", "Monitoring Road Closures: Alerts That Actually Help"],
    ["Choosing a Dedicated Server: Sizing Without Overspending", "Choosing a Recycling Bin: Sizing Without Overspending"],
    ["GPU Servers for AI Workloads: Member Experiences", "Electric Buses for Transit Routes: Resident Experiences"],
    ["Server Security Hardening: The Basics That Matter", "Home Safety Inspections: The Basics That Matter"],
    ["Cooling and Power: Inside the Server Hall", "Crews and Equipment: Inside the Public Works Yard"],
    ["When to Add RAM and When to Optimise Code", "When to Add Library Hours and When to Rearrange Shelves"],
    ["Enterprise Hosting for Organisations: What to Ask First", "Utility Services for Organisations: What to Ask First"],
    ["Redundancy and Failover: Planning for the Bad Day", "Emergency Preparedness: Planning for the Bad Day"],
    ["Compliance and Data Ownership in a Cooperative", "Public Records and Data Ownership in a City"],
    ["High-Traffic Campaigns: Capacity Planning Together", "Busy Festival Weekends: Capacity Planning Together"],
    ["Support SLAs and Escalation: How It Works Here", "Public Works Response Times: How It Works Here"],
    ["Holiday Support Hours and Emergency Cover", "Holiday City Services Hours and Emergency Cover"],
    ["New Member Onboarding Checklist Published", "New Resident Welcome Checklist Published"],
    ["Annual General Meeting Date Announced", "Annual City Budget Hearing Date Announced"],
    ["Cooperative Finances: Quarterly Summary", "City Finances: Quarterly Summary"],
    ["Choosing a Plan: How Much Storage Do You Need?", "Choosing a Bin: How Much Recycling Space Do You Need?"],
    ["When Does Cloud Hosting Beat Shared Hosting?", "When Does Curbside Pickup Beat a Trip to the Depot?"],
    ["Dedicated Server Sizing for Busy Stores", "Parking Planning for Busy Shops"],
    ["Managed Updates on Dedicated Servers", "Managed Updates for City Facilities"],
    ["Enterprise Uptime Reporting and SLAs Explained", "Utility Reliability Reporting Explained"],
    ["Security Reviews for Enterprise Members", "Safety Reviews for City Departments"],
    ["New servers are online in the cooperative server hall, adding capacity and redundancy for every member site.", "The new Riverton Community Center is open, adding meeting rooms, a library branch and program space for every neighborhood."],
    ["Efficient cooling and new hardware are making the server hall faster while using less power.", "New equipment and better scheduling are making road repairs faster while using less fuel."],
    ["When one server fails, another takes over in seconds — here is how redundancy protects every member site.", "When one water main breaks, a backup takes over — here is how redundancy protects every home."],
    ["We publish our uptime numbers for every member to see — here is what the latest data says about reliability.", "We publish our road-repair numbers for every resident to see — here is what the latest data says about street conditions."],
    ["Our next servers needed serious horsepower for AI workloads — here is why the board voted for NVIDIA.", "Our next transit fleet needed to be cleaner and quieter — here is why the council voted for electric buses."],
    ["AI assistants now write boilerplate and review code alongside us — but they have not replaced judgement.", "Online permits now handle routine applications alongside city staff — but they have not replaced judgement."],
    ["Budgets, server purchases, and new member benefits — a plain-language rundown of the board's decisions.", "Budgets, road repairs, and new resident benefits — a plain-language rundown of the council's decisions."],
    ["Petition: Code This Design in Next.js", "Petition: Build the Resident Portal"],
    ["Member-Owned Hosting", "Resident-Led City Government"],
    ["I petition to add an AI help assistant to the member dashboard", "I petition to add an AI help assistant to the resident services portal"],
    ["I petition to add automatic daily backups for every member site", "I petition to fund weekly street sweeping in every neighborhood"],
    ["I petition to add one-click WordPress installs for all members", "I petition to add online permit applications for all residents"],
    ["I petition to create a member-run support forum", "I petition to create a resident-run neighborhood forum"],
    ["I petition to enable IPv6 for all member sites", "I petition to extend fiber broadband to every city neighborhood"],
    ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund solar panels for City Hall and the public library"],
    ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at City Hall and online"],
    ["I petition to offer free email hosting with every plan", "I petition to offer free public Wi-Fi in every city park"],
    ["I petition to offer free site migration help for new members", "I petition to offer free utility-bill help for new residents"],
    ["I petition to publish a public uptime report every month", "I petition to publish a public road-repair report every month"],
    ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for resident accounts"],
    ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly computer workshops at the public library"],
    ["Make terms of service into an understandable video", "Make the city charter into an understandable video"],
    ["Make TOS into an understandable video", "Make the city charter into an understandable video"],
    ["Add global DNS redundancy — 100% uptime", "Repair every pothole on Main Street this spring"],
    ["Add global DNS redundancy 100% Uptime", "Repair every pothole on Main Street this spring"],
    ["Add website statistics to the homepage", "Publish the city budget dashboard on the homepage"],
    ["Should Website Statistics Be Added To The Homepage?", "Should The City Budget Dashboard Be Added To The Homepage?"],
    ["Add extra RAM to all servers", "Add evening hours to all library branches"],
    ["Upgrade RAM on all servers", "Extend hours at all library branches"],
    ["TownHall Added New Servers", "City of Riverton Opens New Community Center"],
    ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the New Public Works Yard: Faster Road Repairs"],
    ["How Server Redundancy Keeps Your Site Online", "How Backup Water Mains Keep Your Tap Running"],
    ["Reading the Numbers: What Our Uptime Data Tells Us", "Reading the Numbers: What Our Road-Condition Data Tells Us"],
    ["Why We Chose NVIDIA for Our Next Servers", "Why We Chose Electric Buses for Our Next Transit Fleet"],
    ["How AI Is Changing the Way We Write Code", "How Online Permits Are Changing City Services"],
    ["What Members Decided at the Last Board Meeting", "What Residents Decided at the Last City Council Meeting"],
    ["Web Hosting Cooperative News", "City of Riverton News"],
    ["Cooperative Membership Grew Again This Quarter", "Riverton's Population Grew Again This Quarter"],
    ["New Servers Are Online — What Members Need To Know", "New Community Center Is Open — What Residents Need To Know"],
    ["Our Uptime Report Is Now Public Every Month", "Our Road-Repair Report Is Now Public Every Month"],
    ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Residents"],
    ["Board Decisions From The December Meeting", "City Council Decisions From The December Meeting"],
    ["Monthly Member Meeting — Agenda And Questions", "Monthly City Council Meeting — Agenda And Questions"],
    ["Office Hours With The Board — December", "Office Hours With The Mayor — December"],
    ["Welcome New Members — Introduce Yourself", "Welcome New Residents — Introduce Yourself"],
    ["Holiday Support Schedule And Emergency Cover", "Holiday City Services Schedule And Emergency Cover"],
    ["New Support Hours And Response Targets", "New City Hall Hours And Response Targets"],
    ["Planned Maintenance Window This Sunday", "Planned Road Closure On Elm Street This Sunday"],
    ["Backing Up Before A Big Site Change", "Preparing Your Home Before Winter Storm Season"],
    ["Choosing A PHP Version For Older Sites", "Choosing A Recycling Bin Size For Older Homes"],
    ["How Do I Speed Up My Shared Hosting Site?", "How Do I Report A Pothole On My Street?"],
    ["Free SSL Certificates — Renewal Questions", "Free Library Cards — Renewal Questions"],
    ["WordPress Updates Without Breaking Your Site", "Zoning Updates Without Surprising Your Neighborhood"],
    ["Email Deliverability: SPF, DKIM And DMARC Basics", "Utility Bills: Reading Your Water And Sewer Charges"],
    ["Capacity Planning For Seasonal Peaks", "Budget Planning For Seasonal Snow Removal"],
    ["Cost Controls For Growing Cloud Sites", "Cost Controls For Growing City Departments"],
    ["Database Scaling: When To Split Reads And Writes", "Transit Planning: When To Add A New Bus Route"],
    ["Dedicated Server Hardening Checklist", "Public Safety Building Inspection Checklist"],
    ["Dedicated Server Monitoring Setup", "Streetlight Monitoring Setup"],
    ["Enterprise Backups And Disaster Recovery Planning", "Emergency Preparedness And Disaster Recovery Planning"],
    ["Enterprise Support Escalation Paths", "Public Works Escalation Paths"],
    ["Firewall Rules Members Actually Use", "Parking Rules Residents Actually Use"],
    ["High Availability Across Two Locations", "Library Services Across Two Locations"],
    ["IPv6 firewall rules for dual-stack", "Stormwater rules for new developments"],
    ["Kernel Updates With Minimal Downtime", "Road Resurfacing With Minimal Traffic Delays"],
    ["Load Balancing For A Busy Community Site", "Traffic Flow For A Busy Downtown"],
    ["Migrating From Shared To Dedicated", "Moving From A Rental To Your First Home"],
    ["Scaling Up For A Traffic Spike Without Downtime", "Preparing Parks For A Busy Summer Season"],
    ["Single Sign-On For Enterprise Teams", "Single Sign-On For City Departments"],
    ["Staging Environments That Match Production", "Pilot Programs That Match The Final Rollout"],
    ["Anycast location health checks", "Neighborhood park condition checks"],
    ["Audit Logs And Compliance Reporting", "Public Records And Compliance Reporting"],
    ["Authenticator enrollment for admin accounts", "Authenticator enrollment for staff accounts"],
    ["Build TownHall in Next.js and React", "Build Riverton's Resident Portal"],
    ["Membership fee breakdown chart", "Property tax breakdown chart"],
    ["Migration intake form and checklist", "Permit intake form and checklist"],
    ["Monitoring Alerts That Actually Help", "Road-Closure Alerts That Actually Help"],
    ["One-click WordPress staging clone", "One-click permit application draft"],
    ["Petition discussion notifications", "Petition discussion notifications"],
    ["Server hall power metering dashboard", "City facilities energy dashboard"],
    ["Weekly restore drill report", "Weekly road-crew progress report"],
    ["Workshop calendar and signup page", "Library workshop calendar and signup page"],
    ["Write a technical brief for the developers", "Write a staff report for the planning commission"],
    ["Announcements & Company News", "Announcements & City News"],
    ["TownHall Announcements", "City of Riverton Announcements"],
    ["Anycast DNS expansion", "Downtown streetscape expansion"],
    ["Board meeting notes archive", "City council meeting notes archive"],
    ["Cooperative webhosting landing refresh", "City services landing page refresh"],
    ["Free site migration program", "Free home weatherization program"],
    ["Green energy server hall plan", "Green energy City Hall plan"],
    ["IPv6 dual-stack rollout", "Fiber broadband rollout"],
    ["Infrastructure and Financial Reporting", "Infrastructure and Budget Reporting"],
    ["Member profile experience badges", "Resident profile recognition badges"],
    ["Member workshop series", "Library workshop series"],
    ["Nightly backup restore testing", "Nightly water-system testing"],
    ["One-click WordPress installs", "Online permit applications"],
    ["Petition discussion improvements", "Petition discussion improvements"],
    ["TownHall voting history export", "TownHall voting history export"],
    ["Transparent pricing report", "Transparent budget report"],
    ["Two-factor authentication for member accounts", "Two-factor authentication for resident accounts"],
    ["Update to the TOS", "Update to the city charter"],
    ["Coopertive Web Hosting", "City Services"],
    ["Web Hosting", "Roads"],
    ["Cyber Security", "Safety"],
    ["Development", "Parks"],
    ["Networking", "Transit"],
    ["Innovation", "Zoning"],
    ["Active Sprint: Release 1.2", "Active Sprint: FY2026"],
    ["Release 1.2", "FY2026"],
    ["Active Sprint: Release 1.6", "Active Sprint: FY2026"],
    ["Release 1.6", "FY2026"],
    ["Shared Web Hosting", "Roads & Streets"],
    ["Dedicated Hosting", "Parks & Recreation"],
    ["Cloud Hosting", "Public Safety"],
    ["Enterprise Hosting", "Utilities & Water"],
    ["Cooperative Web Hosting", "City Services"],
    ["Coopertive Web Hosting", "City Services"],
    ["Cooperative webhosting", "City services"],
    ["cooperative-webhosting", "city-services"],
    ["Internet Cooperative Association", "City of Riverton"],
    ["Copyright © 2026 TownHall", "Copyright © 2026 City of Riverton"],
    ["TownHall Blog", "City of Riverton Blog"],
    ["TownHall Forums", "City of Riverton Forums"],
    ["webhosting.coop", "riverton.gov"],
    ["WebHosting", "Riverton"],
    ["Board Meetings", "City Council Meetings"],
    ["board meeting", "city council meeting"],
    ["Board Meeting", "City Council Meeting"],
    ["the Board", "the City Council"],
    ["Board Member", "Council Member"],
    ["board member", "council member"],
    ["Cooperative Founder", "Former Mayor"],
    ["Hardware Enthusiast", "Parks Volunteer"],
    ["Security-Minded Member", "Neighborhood Watch Resident"],
    ["Site Owner", "Homeowner"],
    ["Sustainability Advocate", "Sustainability Advocate"],
    ["Web Developer", "City Planner"],
    ["Community Member", "Community Resident"],
    ["We have added a new row of servers to the TownHall hall, and your sites will feel the difference. The new machines bring faster processors, more memory, and solid-state storage, so pages load quicker and traffic spikes are handled with room to spare.",
     "We have opened the new Riverton Community Center, and every neighborhood will feel the difference. The new building brings a public library branch, meeting rooms and a gym, so programs run longer hours and busy weekends are handled with room to spare."],
    ["Web Hosting", "City Services"],
    ["Website Statistics", "City Budget Dashboard"]
  ];

  /* Generic vocabulary, applied after phrases. */
  var WORDS = [
    [/\bweb hosting\b/gi, "city services"],
    [/\bhosting plans?\b/gi, "city services"],
    [/\bhosting\b/gi, "city services"],
    [/\bserver hall\b/gi, "public works yard"],
    [/\bservers\b/gi, "city facilities"],
    [/\bserver\b/gi, "city facility"],
    [/\buptime\b/gi, "service reliability"],
    [/\bGitHub\b/g, "City Website"],
    [/\bMembers\b/g, "Residents"],
    [/\bmembers\b/g, "residents"],
    [/\bMember\b/g, "Resident"],
    [/\bmember\b/g, "resident"],
    [/\bMembership\b/g, "Residency"],
    [/\bmembership\b/g, "residency"],
    [/\bCooperative\b/g, "City"],
    [/\bcooperative\b/g, "city"],
    [/\bco-op\b/gi, "city"],
    [/\bCompany\b/g, "City"],
    [/\bcompany\b/g, "city"],
    [/\bCustomers\b/g, "Residents"],
    [/\bcustomers\b/g, "residents"],
    [/\bCustomer\b/g, "Resident"],
    [/\bcustomer\b/g, "resident"]
  ];

  /* Non-Profit (Bright Futures Foundation) phrase map for the same
     shipped demo content, longest first: petitions become tutoring,
     food pantry and volunteer-mentor proposals; blog/forums/
     meetings/projects become programs, grants and supporter
     community content. */
  var NP_PHRASES = [
    ["I petition to add website statistics to the member homepage", "I petition to publish the impact dashboard on the homepage"],
    ["I petition to include a free SSL certificate with every site", "I petition to include a free school-supply kit with every program registration"],
    ["One-Click WordPress Installs, Managed by the Cooperative", "Online Program Enrollment, Managed by the Foundation"],
    ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Volunteer Portal? Why We're Building Bright Futures' TownHall Online"],
    ["Email Hosting With Every Plan: What Members Asked For", "After-School Tutoring for Every Student: What Families Asked For"],
    ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into Foundation Board Decisions"],
    ["Member Workshops: Build a Faster Website This Winter", "Volunteer Mentor Training: Help a Student This Winter"],
    ["Green Energy for the Server Hall: Our Next Big Vote", "A Bigger Food Pantry: Our Next Big Vote"],
    ["IPv6 for Every Member Site: What Changes and Why", "Tutoring at Every Neighborhood School: What Changes and Why"],
    ["Free Site Migrations: Move to the Coop Without Downtime", "Free Family Resource Navigation: Get Help Without the Runaround"],
    ["Daily Backups for Every Member Site Are Here", "Weekend Food Pantry Hours Are Here"],
    ["Meet the Members: Why We Own Our Hosting Together", "Meet the Supporters: Why We Build Brighter Futures Together"],
    ["Website Statistics on Your Homepage: Know Your Numbers", "Impact Dashboard on Your Homepage: Know Your Numbers"],
    ["Protect Your Account With Two-Factor Authentication", "Protect Your Supporter Account With Two-Factor Authentication"],
    ["nVidea Comes Out With New Chip", "New Grant Funds 200 More Tutoring Places"],
    ["The Future of Programming", "The Future of After-School Tutoring"],
    ["Voting System Comes Online", "Supporter Voting System Comes Online"],
    ["Monthly Meeting Coming Soon", "Monthly Community Meeting Coming Soon"],
    ["Board of Directors Meeting", "Foundation Board Meeting"],
    ["Member Town Hall — Open Forum", "Supporter Town Hall — Open Forum"],
    ["Online — TownHall video room", "Community Center and online — TownHall video room"],
    ["Vote: daily backups petition results", "Vote: weekend food pantry petition results"],
    ["Q1 server budget review", "Q1 program budget review"],
    ["Member Q&A with the board", "Supporter Q&A with the foundation board"],
    ["Workshops program kickoff", "Volunteer mentor training kickoff"],
    ["New member introductions", "New supporter introductions"],
    ["Annual membership report", "Annual impact report"],
    ["Green-energy upgrade timeline", "Food pantry expansion timeline"],
    ["Server capacity update", "Tutoring capacity update"],
    ["monthly uptime report", "monthly impact report"],
    ["Green-energy upgrade proposal", "Food pantry expansion proposal"],
    ["Workshop budget", "Mentor training budget"],
    ["Membership report", "Impact report"],
    ["Daily backups with one-click restore", "Weekend food pantry with fresh produce"],
    ["Forum threads for every category", "Supporter forums for every program"],
    ["Free site migration service", "Free family resource navigation service"],
    ["Green-energy server hall upgrade", "Food pantry refrigeration and community garden upgrade"],
    ["IPv6 for all member sites", "After-school tutoring at all neighborhood schools"],
    ["Email hosting with every plan", "Free after-school tutoring for every student"],
    ["Member workshops platform", "Volunteer mentor training platform"],
    ["Homepage statistics dashboard", "Homepage impact dashboard"],
    ["Nightly backup job with restore testing", "Nightly food pantry inventory and freshness checks"],
    ["Seed relevant forum threads in every category", "Seed relevant supporter threads in every program forum"],
    ["Migration checklist and DNS cutover runbook", "Family intake checklist and referral runbook"],
    ["Solar and cooling quotes for board approval", "Pantry refrigeration quotes for board approval"],
    ["IPv6 addressing plan and DNS records", "Tutoring site plan and school partnerships"],
    ["Managed WordPress update pipeline", "Online program enrollment pipeline"],
    ["Mailbox provisioning with SPF, DKIM and DMARC", "Mentor matching, screening and training"],
    ["Workshop recordings archive and forum follow-up", "Mentor training recordings archive and forum follow-up"],
    ["Homepage statistics widgets for members", "Homepage impact widgets for supporters"],
    ["Draft plain-language terms summary", "Draft plain-language annual report summary"],
    ["Member directory with expertise search", "Supporter directory with volunteer skills search"],
    ["Fund a community support fund", "Fund an emergency family support fund"],
    ["IPv6 rollout plan for member sites", "Tutoring rollout plan for neighborhood schools"],
    ["Terms summary and statistics groundwork", "Annual report summary and impact dashboard groundwork"],
    ["Board-approved petition projects", "Board-approved petition programs"],
    ["Homepage statistics and DNS redundancy", "Impact dashboard and food pantry reporting"],
    ["Make it easy to access website traffic reports from the homepage", "Make it easy to access program impact reports from the homepage"],
    ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make tutoring and food programs reach more families"],
    ["Turn the approved terms of service into an understandable video", "Turn the approved annual report into an understandable video"],
    ["A member-funded pool for members facing hardship", "A supporter-funded pool for families facing hardship"],
    ["Find members by hosting, security, and development skills", "Find supporters by tutoring, mentoring, and volunteer skills"],
    ["Servers, plans, performance, and infrastructure", "Tutoring, mentoring, food programs, and family support"],
    ["Account safety, abuse prevention, and hardening", "Family support, food security, and emergency help"],
    ["New features and improvements to TownHall itself", "New programs and improvements to TownHall itself"],
    ["AI assistants and automation for the cooperative", "Volunteer matching and automation for the foundation"],
    ["Bandwidth, peering, DNS, and connectivity", "Grants, partnerships, schools, and community sites"],
    ["Governance, membership, and cooperative policy", "Governance, giving, and foundation policy"],
    ["Cyber Security", "Food & Family Support"],
    ["Bringing Board Members and Members Together", "Bringing Board Members and Supporters Together"],
    ["TownHall Meetings", "Bright Futures Foundation Meetings"],
    ["Coopertive Web Hosting", "Our Programs"],
    ["Cooperative Web Hosting", "Our Programs"],
    ["New Server Row Is Live: What Members Should Notice", "New Learning Center Is Open: What Families Should Notice"],
    ["Scheduled Maintenance Window This Sunday Night", "Food Pantry Closed This Sunday Night"],
    ["Daily Backups Are Now On for Every Member Site", "Weekend Food Pantry Is Now Open for Every Family"],
    ["Monthly Uptime Report: November Numbers Published", "Monthly Impact Report: November Numbers Published"],
    ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Supporters: Start Here"],
    ["Board Meeting Recap: Budgets, Servers, and Workshops", "Board Meeting Recap: Budgets, Programs, and Grants"],
    ["Green-Energy Upgrade: Updated Quotes and Vote Date", "Food Pantry Expansion: Updated Quotes and Vote Date"],
    ["Member Workshops Return This Winter: Topic Requests", "Volunteer Mentor Training Returns This Winter: Topic Requests"],
    ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Foundation Programs: A Refresher"],
    ["Speeding Up a Shared Hosting Site: Where to Start", "Signing Up for After-School Tutoring: Where to Start"],
    ["Speeding Up a Shared Hosting Site: First Steps", "Signing Up for After-School Tutoring: First Steps"],
    ["One-Click WordPress: Tips for a Clean First Install", "Online Enrollment: Tips for a Clean First Application"],
    ["Email at Your Own Domain: Setup Questions Answered", "Weekend Meal Kits for Your Family: Questions Answered"],
    ["Migrating From Another Host Without Downtime", "Joining a Program Without the Headaches"],
    ["SSL Certificates: Why the Padlock Matters", "School-Supply Kits: Why Yours Matters"],
    ["When Does a Site Outgrow Shared Hosting?", "When Does a Student Need a Volunteer Mentor?"],
    ["Scaling for a Product Launch: A Member Checklist", "Preparing for the School Year: A Family Checklist"],
    ["Scaling for a Product Launch: Checklist", "Preparing for the School Year: Checklist"],
    ["Load Balancing Explained in Plain Language", "Grant Funding Explained in Plain Language"],
    ["Cloud Backups and Snapshots: What Is the Difference?", "Food Pantry and Meal Kits: What Is the Difference?"],
    ["Monitoring Your Site: Alerts That Actually Help", "Tracking Program Impact: Numbers That Actually Help"],
    ["Choosing a Dedicated Server: Sizing Without Overspending", "Choosing a Volunteer Role: Finding Your Fit"],
    ["GPU Servers for AI Workloads: Member Experiences", "Volunteer Mentors for Tutoring: Supporter Experiences"],
    ["Server Security Hardening: The Basics That Matter", "Mentor Screening: The Basics That Matter"],
    ["Cooling and Power: Inside the Server Hall", "Shelves and Smiles: Inside the Food Pantry"],
    ["When to Add RAM and When to Optimise Code", "When to Add Tutoring Hours and When to Rearrange Groups"],
    ["Enterprise Hosting for Organisations: What to Ask First", "Grants for Community Organisations: What to Ask First"],
    ["Redundancy and Failover: Planning for the Bad Day", "Emergency Family Support: Planning for the Bad Day"],
    ["Compliance and Data Ownership in a Cooperative", "Transparency and Donor Trust in a Foundation"],
    ["High-Traffic Campaigns: Capacity Planning Together", "Back-to-School Drive: Capacity Planning Together"],
    ["Support SLAs and Escalation: How It Works Here", "Family Support Response Times: How It Works Here"],
    ["Holiday Support Hours and Emergency Cover", "Holiday Program Hours and Emergency Cover"],
    ["New Member Onboarding Checklist Published", "New Supporter Welcome Checklist Published"],
    ["Annual General Meeting Date Announced", "Annual Impact Gala Date Announced"],
    ["Cooperative Finances: Quarterly Summary", "Foundation Finances: Quarterly Summary"],
    ["Choosing a Plan: How Much Storage Do You Need?", "Choosing a Program: How Much Tutoring Do You Need?"],
    ["When Does Cloud Hosting Beat Shared Hosting?", "When Does Group Tutoring Beat One-to-One Mentoring?"],
    ["Dedicated Server Sizing for Busy Stores", "Food Pantry Stocking for Busy Weekends"],
    ["Managed Updates on Dedicated Servers", "Managed Updates for Program Sites"],
    ["Enterprise Uptime Reporting and SLAs Explained", "Grant Impact Reporting Explained"],
    ["Security Reviews for Enterprise Members", "Safeguarding Reviews for Program Partners"],
    ["New servers are online in the cooperative server hall, adding capacity and redundancy for every member site.", "The new Bright Futures Learning Center is open, adding tutoring rooms, a food pantry and mentor space for every neighborhood."],
    ["Efficient cooling and new hardware are making the server hall faster while using less power.", "New volunteers and better scheduling are making tutoring sessions reach more students every week."],
    ["When one server fails, another takes over in seconds — here is how redundancy protects every member site.", "When one food delivery falls through, partner pantries step in — here is how our network protects every family."],
    ["We publish our uptime numbers for every member to see — here is what the latest data says about reliability.", "We publish our impact numbers for every supporter to see — here is what the latest data says about our programs."],
    ["Our next servers needed serious horsepower for AI workloads — here is why the board voted for NVIDIA.", "Our next tutoring expansion needed serious funding — here is why the board applied for the new grant."],
    ["AI assistants now write boilerplate and review code alongside us — but they have not replaced judgement.", "Online enrollment now handles routine sign-ups alongside our staff — but it has not replaced judgement."],
    ["Budgets, server purchases, and new member benefits — a plain-language rundown of the board's decisions.", "Budgets, grants, and new family benefits — a plain-language rundown of the board's decisions."],
    ["Petition: Code This Design in Next.js", "Petition: Launch the Volunteer Mentor Portal"],
    ["Member-Owned Hosting", "Community-Powered Giving"],
    ["I petition to add an AI help assistant to the member dashboard", "I petition to add a volunteer matching assistant to the supporter dashboard"],
    ["I petition to add automatic daily backups for every member site", "I petition to fund a weekend food pantry for every neighborhood"],
    ["I petition to add one-click WordPress installs for all members", "I petition to add online program enrollment for all families"],
    ["I petition to create a member-run support forum", "I petition to create a supporter-run volunteer mentor forum"],
    ["I petition to enable IPv6 for all member sites", "I petition to extend after-school tutoring to every neighborhood school"],
    ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund food pantry refrigeration and a community garden"],
    ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the community center and online"],
    ["I petition to offer free email hosting with every plan", "I petition to offer free after-school tutoring for every student"],
    ["I petition to offer free site migration help for new members", "I petition to offer free family resource navigation for new families"],
    ["I petition to publish a public uptime report every month", "I petition to publish a public impact report every month"],
    ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for supporter accounts"],
    ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly volunteer mentor training for supporters"],
    ["Make terms of service into an understandable video", "Make the annual report into an understandable video"],
    ["Make TOS into an understandable video", "Make the annual report into an understandable video"],
    ["Add global DNS redundancy — 100% uptime", "Stock the food pantry shelves every weekend"],
    ["Add global DNS redundancy 100% Uptime", "Stock the food pantry shelves every weekend"],
    ["Add website statistics to the homepage", "Publish the impact dashboard on the homepage"],
    ["Should Website Statistics Be Added To The Homepage?", "Should The Impact Dashboard Be Added To The Homepage?"],
    ["Add extra RAM to all servers", "Add evening tutoring hours at all program sites"],
    ["Upgrade RAM on all servers", "Extend hours at all tutoring sites"],
    ["TownHall Added New Servers", "Bright Futures Opens New Learning Center"],
    ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the Food Pantry: Fresher, Fuller, Friendlier"],
    ["How Server Redundancy Keeps Your Site Online", "How Partner Pantries Keep Every Family Fed"],
    ["Reading the Numbers: What Our Uptime Data Tells Us", "Reading the Numbers: What Our Impact Data Tells Us"],
    ["Why We Chose NVIDIA for Our Next Servers", "Why We Applied for the Tutoring Grant"],
    ["How AI Is Changing the Way We Write Code", "How Volunteer Mentors Are Changing After-School Tutoring"],
    ["What Members Decided at the Last Board Meeting", "What Supporters Decided at the Last Board Meeting"],
    ["Web Hosting Cooperative News", "Bright Futures Foundation News"],
    ["Cooperative Membership Grew Again This Quarter", "Our Supporter Community Grew Again This Quarter"],
    ["New Servers Are Online — What Members Need To Know", "New Learning Center Is Open — What Families Need To Know"],
    ["Our Uptime Report Is Now Public Every Month", "Our Impact Report Is Now Public Every Month"],
    ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Supporters"],
    ["Board Decisions From The December Meeting", "Foundation Board Decisions From The December Meeting"],
    ["Monthly Member Meeting — Agenda And Questions", "Monthly Supporter Meeting — Agenda And Questions"],
    ["Office Hours With The Board — December", "Office Hours With The Executive Director — December"],
    ["Welcome New Members — Introduce Yourself", "Welcome New Supporters — Introduce Yourself"],
    ["Holiday Support Schedule And Emergency Cover", "Holiday Program Schedule And Emergency Cover"],
    ["New Support Hours And Response Targets", "New Pantry Hours And Response Targets"],
    ["Planned Maintenance Window This Sunday", "Planned Food Pantry Restock This Sunday"],
    ["Backing Up Before A Big Site Change", "Preparing Your Family Before the School Year"],
    ["Choosing A PHP Version For Older Sites", "Choosing A Tutoring Group For Older Students"],
    ["How Do I Speed Up My Shared Hosting Site?", "How Do I Sign My Child Up For Tutoring?"],
    ["Free SSL Certificates — Renewal Questions", "Free School-Supply Kits — Renewal Questions"],
    ["WordPress Updates Without Breaking Your Site", "Program Updates Without Surprising Your Family"],
    ["Email Deliverability: SPF, DKIM And DMARC Basics", "Meal Kits: Reading Your Weekend Menu"],
    ["Capacity Planning For Seasonal Peaks", "Grant Planning For Seasonal Programs"],
    ["Cost Controls For Growing Cloud Sites", "Cost Controls For Growing Programs"],
    ["Database Scaling: When To Split Reads And Writes", "Tutoring Groups: When To Split By Reading Level"],
    ["Dedicated Server Hardening Checklist", "Mentor Safeguarding Checklist"],
    ["Dedicated Server Monitoring Setup", "Food Pantry Inventory Setup"],
    ["Enterprise Backups And Disaster Recovery Planning", "Emergency Family Support And Disaster Recovery Planning"],
    ["Enterprise Support Escalation Paths", "Family Support Escalation Paths"],
    ["Firewall Rules Members Actually Use", "Pantry Rules Families Actually Use"],
    ["High Availability Across Two Locations", "Tutoring Across Two Locations"],
    ["IPv6 firewall rules for dual-stack", "Food safety rules for pantry volunteers"],
    ["Kernel Updates With Minimal Downtime", "Program Schedule Updates With Minimal Disruption"],
    ["Load Balancing For A Busy Community Site", "Volunteer Scheduling For A Busy Community Center"],
    ["Migrating From Shared To Dedicated", "Moving From Group Tutoring To A Volunteer Mentor"],
    ["Scaling Up For A Traffic Spike Without Downtime", "Preparing Programs For A Busy Summer Season"],
    ["Single Sign-On For Enterprise Teams", "Single Sign-On For Program Partners"],
    ["Staging Environments That Match Production", "Pilot Programs That Match The Final Rollout"],
    ["Anycast location health checks", "Neighborhood program site checks"],
    ["Audit Logs And Compliance Reporting", "Grant Logs And Compliance Reporting"],
    ["Authenticator enrollment for admin accounts", "Authenticator enrollment for staff accounts"],
    ["Build TownHall in Next.js and React", "Launch the Volunteer Mentor Portal"],
    ["Membership fee breakdown chart", "Donation breakdown chart"],
    ["Migration intake form and checklist", "Family intake form and checklist"],
    ["Monitoring Alerts That Actually Help", "Impact Alerts That Actually Help"],
    ["One-click WordPress staging clone", "One-click program enrollment draft"],
    ["Server hall power metering dashboard", "Program site energy dashboard"],
    ["Weekly restore drill report", "Weekly pantry stock report"],
    ["Workshop calendar and signup page", "Mentor training calendar and signup page"],
    ["Write a technical brief for the developers", "Write a grant proposal for the funders"],
    ["Announcements & Company News", "Announcements & Foundation News"],
    ["TownHall Announcements", "Bright Futures Foundation Announcements"],
    ["Anycast DNS expansion", "Neighborhood tutoring expansion"],
    ["Board meeting notes archive", "Foundation board meeting notes archive"],
    ["Cooperative webhosting landing refresh", "Programs landing page refresh"],
    ["Free site migration program", "Free family resource navigation program"],
    ["Green energy server hall plan", "Community garden and pantry plan"],
    ["IPv6 dual-stack rollout", "After-school tutoring rollout"],
    ["Infrastructure and Financial Reporting", "Programs and Grant Reporting"],
    ["Member profile experience badges", "Supporter profile recognition badges"],
    ["Member workshop series", "Volunteer mentor training series"],
    ["Nightly backup restore testing", "Nightly food pantry freshness checks"],
    ["One-click WordPress installs", "Online program enrollment"],
    ["Transparent pricing report", "Transparent grant spending report"],
    ["Two-factor authentication for member accounts", "Two-factor authentication for supporter accounts"],
    ["Update to the TOS", "Update to the annual report"],
    ["Web Hosting", "Tutoring"],
    ["Development", "Volunteers"],
    ["Networking", "Grants"],
    ["Innovation", "Community"],
    ["Active Sprint: Release 1.2", "Active Program Cycle: FY2026"],
    ["Release 1.2", "FY2026 Grant Cycle"],
    ["Active Sprint: Release 1.6", "Active Program Cycle: FY2026"],
    ["Release 1.6", "FY2026 Grant Cycle"],
    ["Shared Web Hosting", "After-School Tutoring"],
    ["Dedicated Hosting", "Food Pantry"],
    ["Cloud Hosting", "Volunteer Mentors"],
    ["Enterprise Hosting", "Programs & Grants"],
    ["Cooperative webhosting", "Our programs"],
    ["cooperative-webhosting", "our-programs"],
    ["Internet Cooperative Association", "Bright Futures Foundation"],
    ["Copyright © 2026 TownHall", "Copyright © 2026 Bright Futures Foundation"],
    ["TownHall Blog", "Bright Futures Foundation Blog"],
    ["TownHall Forums", "Bright Futures Foundation Forums"],
    ["webhosting.coop", "brightfutures.org"],
    ["WebHosting", "BrightFutures"],
    ["Board Meetings", "Board & Volunteer Meetings"],
    ["Board Meeting", "Board & Volunteer Meeting"],
    ["the Board", "the Foundation Board"],
    ["Cooperative Founder", "Foundation Founder"],
    ["Hardware Enthusiast", "Volunteer Mentor"],
    ["Security-Minded Member", "Food Pantry Volunteer"],
    ["Site Owner", "Monthly Donor"],
    ["Web Developer", "Tutoring Coordinator"],
    ["Community Member", "Community Supporter"],
    ["We have added a new row of servers to the TownHall hall, and your sites will feel the difference. The new machines bring faster processors, more memory, and solid-state storage, so pages load quicker and traffic spikes are handled with room to spare.",
     "We have opened the new Bright Futures Learning Center, and every family will feel the difference. The new building brings tutoring rooms, a food pantry and mentor space, so programs run longer hours and busy weekends are handled with room to spare."],
    ["Website Statistics", "Impact Dashboard"]
  ];

  /* Non-Profit generic vocabulary, applied after phrases:
     members become supporters, projects become programs. */
  var NP_WORDS = [
    [/\bweb hosting\b/gi, "community programs"],
    [/\bhosting plans?\b/gi, "giving programs"],
    [/\bhosting\b/gi, "community programs"],
    [/\bserver hall\b/gi, "community center"],
    [/\bservers\b/gi, "program sites"],
    [/\bserver\b/gi, "program site"],
    [/\buptime\b/gi, "program reliability"],
    [/\bGitHub\b/g, "Donate"],
    [/\bMembers\b/g, "Supporters"],
    [/\bmembers\b/g, "supporters"],
    [/\bMember\b/g, "Supporter"],
    [/\bmember\b/g, "supporter"],
    [/\bMembership\b/g, "Supporter Community"],
    [/\bmembership\b/g, "supporter community"],
    [/\bProjects\b/g, "Programs"],
    [/\bprojects\b/g, "programs"],
    [/\bProject\b/g, "Program"],
    [/\bproject\b/g, "program"],
    [/\bCooperative\b/g, "Foundation"],
    [/\bcooperative\b/g, "foundation"],
    [/\bco-op\b/gi, "foundation"],
    [/\bCompany\b/g, "Foundation"],
    [/\bcompany\b/g, "foundation"],
    [/\bCustomers\b/g, "Families"],
    [/\bcustomers\b/g, "families"],
    [/\bCustomer\b/g, "Family"],
    [/\bcustomer\b/g, "family"]
  ];

  /* Additional verticals (Credit Unions, Home Owners Associations,
     Healthcare, Education, Technology, Trade Associations): same
     pattern as Civil / Non-Profit — a curated phrase map re-presents
     the shipped demo content (petitions, blog, meetings, forums,
     projects, member roles) for the vertical, generic vocabulary
     after phrases, tinted imagery from images/<slug>/. Database /
     seed records are never modified; petitions stay at 0 votes /
     INCOMPLETE exactly as seeded. */
  var EXTRA_THEMES = {
    "credit-unions": {
      label: "Credit Unions", org: "Harbor Federal Credit Union",
      branded: "Harbor Federal", scheme: ["#114a73", "#b57e10"],
      desc: "Harbor Federal Credit Union TownHall: petitions, member forums, annual meetings, checking and savings, auto and home loans, credit cards, branches and financial education — members deciding their credit union's priorities together.",
      subnav: ["Loans", "Branches"], keep: ["Board Members", "Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the member savings dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include free credit monitoring with every checking account"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "One-Tap Mobile Deposits, Managed by Harbor Federal"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Member App? Why We're Building Harbor Federal's TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Free Checking With Every Account: What Members Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into Credit Union Board Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Money Workshops: Build a Stronger Budget This Winter"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A New Branch on Harbor Avenue: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "Contactless Cards for Every Member: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Free Account Switching: Move to Harbor Federal Without the Hassle"],
        ["Daily Backups for Every Member Site Are Here", "Same-Day Mobile Deposits Are Here for Every Member"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Members: Why We Own Our Credit Union Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "Member Savings Dashboard on Your Homepage: Know Your Numbers"],
        ["Protect Your Account With Two-Factor Authentication", "Protect Your Account With Two-Factor Authentication"],
        ["nVidea Comes Out With New Chip", "New Low-Rate Auto Loans Join the Harbor Federal Lineup"],
        ["The Future of Programming", "The Future of Member Banking"],
        ["Voting System Comes Online", "Member Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Annual Member Meeting Coming Soon"],
        ["Board of Directors Meeting", "Board of Directors Meeting"],
        ["Member Town Hall — Open Forum", "Member Town Hall — Open Forum"],
        ["Online — TownHall video room", "Harbor Avenue branch and online — TownHall video room"],
        ["Q1 server budget review", "Q1 loan portfolio review"],
        ["Member Q&A with the board", "Member Q&A with the board and CEO"],
        ["Workshops program kickoff", "Financial education workshops kickoff"],
        ["New member introductions", "New member introductions"],
        ["Annual membership report", "Annual member report"],
        ["Green-energy upgrade timeline", "New branch timeline"],
        ["Server capacity update", "Branch capacity update"],
        ["monthly uptime report", "monthly member savings report"],
        ["Daily backups with one-click restore", "Mobile deposits with same-day credit"],
        ["Forum threads for every category", "Member forums for every topic"],
        ["Free site migration service", "Free account switching service"],
        ["Green-energy server hall upgrade", "Harbor Avenue branch renovation"],
        ["IPv6 for all member sites", "Contactless cards for all members"],
        ["Email hosting with every plan", "Free checking with every account"],
        ["Member workshops platform", "Financial education workshops platform"],
        ["Homepage statistics dashboard", "Homepage member savings dashboard"],
        ["Nightly backup job with restore testing", "Nightly fraud monitoring and card alerts"],
        ["Seed relevant forum threads in every category", "Seed relevant member threads in every forum"],
        ["Migration checklist and DNS cutover runbook", "Account switching checklist and direct-deposit runbook"],
        ["Solar and cooling quotes for board approval", "Branch renovation quotes for board approval"],
        ["IPv6 addressing plan and DNS records", "Contactless card rollout plan and branch signage"],
        ["Managed WordPress update pipeline", "Mobile app update pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Card provisioning with fraud alerts and limits"],
        ["Workshop recordings archive and forum follow-up", "Money workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage savings widgets for members"],
        ["Draft plain-language terms summary", "Draft plain-language fee schedule summary"],
        ["Member directory with expertise search", "Member directory with branch and advisor search"],
        ["Fund a community support fund", "Fund a member hardship assistance fund"],
        ["Board-approved petition projects", "Board-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access savings and loan reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make branches and the mobile app faster and more reliable"],
        ["A member-funded pool for members facing hardship", "A member-funded pool for members facing hardship"],
        ["Find members by hosting, security, and development skills", "Find members by branch, savings goals, and volunteer interests"],
        ["Servers, plans, performance, and infrastructure", "Accounts, loans, branches, and member services"],
        ["Account safety, abuse prevention, and hardening", "Account safety, fraud prevention, and card security"],
        ["New features and improvements to TownHall itself", "New member services and improvements to TownHall itself"],
        ["AI assistants and automation for the cooperative", "Mobile banking and automation for the credit union"],
        ["Bandwidth, peering, DNS, and connectivity", "Branches, ATMs, cards, and payments"],
        ["Governance, membership, and cooperative policy", "Governance, membership, and credit union policy"],
        ["Cyber Security", "Fraud & Card Security"],
        ["Bringing Board Members and Members Together", "Bringing Board Members and Members Together"],
        ["TownHall Meetings", "Harbor Federal Credit Union Meetings"],
        ["Coopertive Web Hosting", "Member Services"],
        ["Cooperative Web Hosting", "Member Services"],
        ["New Server Row Is Live: What Members Should Notice", "New Harbor Avenue Branch Is Open: What Members Should Notice"],
        ["Scheduled Maintenance Window This Sunday Night", "Scheduled Mobile Banking Maintenance This Sunday Night"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly Member Savings Report: November Numbers Published"],
        ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Members: Start Here"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "Board Meeting Recap: Budgets, Loans, and Workshops"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Board Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Launch the Member Mobile App"],
        ["Member-Owned Hosting", "Member-Owned Banking"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add a savings goal assistant to the member dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to add automatic round-up savings for every member"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add one-tap mobile deposits for all members"],
        ["I petition to create a member-run support forum", "I petition to create a member-run money tips forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to issue contactless cards to all members"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the Harbor Avenue branch renovation"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the branch and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free checking with every account"],
        ["I petition to offer free site migration help for new members", "I petition to offer free account switching help for new members"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public member savings report every month"],
        ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for member accounts"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly money skills workshops for members"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of board decisions"],
        ["Add website statistics to the homepage", "Publish the member savings dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The Member Savings Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add Saturday hours to all branches"],
        ["Upgrade RAM on all servers", "Extend hours at all branches"],
        ["TownHall Added New Servers", "Harbor Federal Opens New Branch"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the New Branch: Faster, Friendlier Service"],
        ["Web Hosting Cooperative News", "Harbor Federal Credit Union News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Membership Grew Again This Quarter"],
        ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Members"],
        ["Monthly Member Meeting — Agenda And Questions", "Annual Member Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The CEO — December"],
        ["Welcome New Members — Introduce Yourself", "Welcome New Members — Introduce Yourself"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Raise My Mobile Deposit Limit?"],
        ["Free SSL Certificates — Renewal Questions", "Free Credit Monitoring — Enrollment Questions"],
        ["Build TownHall in Next.js and React", "Launch the Member Mobile App"],
        ["Announcements & Company News", "Announcements & Credit Union News"],
        ["TownHall Announcements", "Harbor Federal Announcements"],
        ["Board meeting notes archive", "Board meeting notes archive"],
        ["Shared Web Hosting", "Checking & Savings"],
        ["Dedicated Hosting", "Auto & Home Loans"],
        ["Cloud Hosting", "Credit Cards"],
        ["Enterprise Hosting", "Business Accounts"],
        ["Cooperative webhosting", "Member services"],
        ["cooperative-webhosting", "member-services"],
        ["Internet Cooperative Association", "Harbor Federal Credit Union"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 Harbor Federal Credit Union"],
        ["TownHall Blog", "Harbor Federal Credit Union Blog"],
        ["TownHall Forums", "Harbor Federal Credit Union Forums"],
        ["webhosting.coop", "harborfederal.example"],
        ["WebHosting", "HarborFederal"],
        ["Board Meetings", "Member Meetings"],
        ["Board Meeting", "Member Meeting"],
        ["Cooperative Founder", "Credit Union Founder"],
        ["Hardware Enthusiast", "Savings Enthusiast"],
        ["Security-Minded Member", "Fraud-Aware Member"],
        ["Site Owner", "Homeowner"],
        ["Web Developer", "Loan Officer"],
        ["Community Member", "Community Member"],
        ["Website Statistics", "Member Savings Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "member banking"],
        [/\bhosting plans?\b/gi, "account plans"],
        [/\bhosting\b/gi, "member banking"],
        [/\bserver hall\b/gi, "main branch"],
        [/\bservers\b/gi, "branches"],
        [/\bserver\b/gi, "branch"],
        [/\buptime\b/gi, "service reliability"],
        [/\bGitHub\b/g, "Online Banking"],
        [/\bCooperative\b/g, "Credit Union"],
        [/\bcooperative\b/g, "credit union"],
        [/\bco-op\b/gi, "credit union"],
        [/\bCompany\b/g, "Credit Union"],
        [/\bcompany\b/g, "credit union"],
        [/\bCustomers\b/g, "Members"],
        [/\bcustomers\b/g, "members"],
        [/\bCustomer\b/g, "Member"],
        [/\bcustomer\b/g, "member"]
      ]
    },
    "homeowners-associations": {
      label: "Home Owners Associations", org: "Maple Grove Homeowners Association",
      branded: "Maple Grove", scheme: ["#5c7a3f", "#c96f3b"],
      desc: "Maple Grove Homeowners Association TownHall: petitions, homeowner forums, board meetings, landscaping, the clubhouse and pool, architectural reviews, dues and neighborhood events — homeowners deciding community priorities together.",
      subnav: ["Amenities", "Landscaping"], keep: ["Board Members", "Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the community budget dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include a free guest pass with every household"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "Online Architectural Reviews, Managed by the Association"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Homeowner Portal? Why We're Building Maple Grove's TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Pool Hours for Every Household: What Homeowners Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into HOA Board Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Homeowner Workshops: Winterize Your Home This Season"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A Renovated Clubhouse and Pool: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "New Street Lighting for Every Street: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Welcome Packets: Move to Maple Grove Without the Guesswork"],
        ["Daily Backups for Every Member Site Are Here", "Weekly Landscaping for Every Common Area Is Here"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Homeowners: Why We Run Our Community Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "Community Budget Dashboard on Your Homepage: Know Your Numbers"],
        ["nVidea Comes Out With New Chip", "New Playground Equipment Arrives at Maple Grove Park"],
        ["The Future of Programming", "The Future of Our Neighborhood"],
        ["Voting System Comes Online", "Homeowner Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Monthly HOA Board Meeting Coming Soon"],
        ["Board of Directors Meeting", "HOA Board Meeting"],
        ["Member Town Hall — Open Forum", "Homeowner Town Hall — Open Forum"],
        ["Online — TownHall video room", "Clubhouse and online — TownHall video room"],
        ["Q1 server budget review", "Q1 landscaping budget review"],
        ["Member Q&A with the board", "Homeowner Q&A with the board"],
        ["Workshops program kickoff", "Homeowner workshops kickoff"],
        ["New member introductions", "New homeowner introductions"],
        ["Annual membership report", "Annual community report"],
        ["Green-energy upgrade timeline", "Clubhouse renovation timeline"],
        ["Server capacity update", "Pool capacity update"],
        ["monthly uptime report", "monthly community budget report"],
        ["Daily backups with one-click restore", "Weekly landscaping and common-area care"],
        ["Forum threads for every category", "Homeowner forums for every street"],
        ["Free site migration service", "New homeowner welcome service"],
        ["Green-energy server hall upgrade", "Clubhouse and pool renovation"],
        ["IPv6 for all member sites", "Street lighting for all streets"],
        ["Email hosting with every plan", "Pool and clubhouse access for every household"],
        ["Member workshops platform", "Homeowner workshops platform"],
        ["Homepage statistics dashboard", "Homepage community budget dashboard"],
        ["Nightly backup job with restore testing", "Nightly common-area lighting checks"],
        ["Seed relevant forum threads in every category", "Seed relevant homeowner threads in every forum"],
        ["Migration checklist and DNS cutover runbook", "Move-in checklist and architectural review runbook"],
        ["Solar and cooling quotes for board approval", "Clubhouse renovation quotes for board approval"],
        ["IPv6 addressing plan and DNS records", "Street lighting plan and neighborhood map"],
        ["Managed WordPress update pipeline", "Online architectural review pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Guest pass provisioning and pool check-in"],
        ["Workshop recordings archive and forum follow-up", "Homeowner workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage budget widgets for homeowners"],
        ["Draft plain-language terms summary", "Draft plain-language covenants summary"],
        ["Member directory with expertise search", "Homeowner directory with street search"],
        ["Fund a community support fund", "Fund a neighborhood improvement fund"],
        ["Board-approved petition projects", "Board-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access community budget reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make the clubhouse, pool and trails safer and more welcoming"],
        ["A member-funded pool for members facing hardship", "A homeowner-funded pool for neighbors facing hardship"],
        ["Find members by hosting, security, and development skills", "Find homeowners by street, skills, and volunteer interests"],
        ["Servers, plans, performance, and infrastructure", "Landscaping, amenities, dues, and common areas"],
        ["Account safety, abuse prevention, and hardening", "Neighborhood safety, lighting, and watch programs"],
        ["New features and improvements to TownHall itself", "New amenities and improvements to TownHall itself"],
        ["AI assistants and automation for the cooperative", "Online reviews and automation for the association"],
        ["Bandwidth, peering, DNS, and connectivity", "Streets, trails, lighting, and parking"],
        ["Governance, membership, and cooperative policy", "Governance, dues, and association policy"],
        ["Cyber Security", "Safety & Lighting"],
        ["Bringing Board Members and Members Together", "Bringing Board Members and Homeowners Together"],
        ["TownHall Meetings", "Maple Grove HOA Meetings"],
        ["Coopertive Web Hosting", "Community Amenities"],
        ["Cooperative Web Hosting", "Community Amenities"],
        ["New Server Row Is Live: What Members Should Notice", "Renovated Clubhouse Is Open: What Homeowners Should Notice"],
        ["Scheduled Maintenance Window This Sunday Night", "Scheduled Pool Closure This Sunday Night"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly Community Budget Report: November Numbers Published"],
        ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Homeowners: Start Here"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "Board Meeting Recap: Budgets, Landscaping, and Amenities"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Board Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Renovate the Clubhouse and Pool"],
        ["Member-Owned Hosting", "Homeowner-Led Community"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add an amenities booking assistant to the homeowner dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to fund weekly landscaping for every common area"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add online architectural reviews for all homeowners"],
        ["I petition to create a member-run support forum", "I petition to create a homeowner-run neighborhood forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to install street lighting on all streets"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the clubhouse and pool renovation"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the clubhouse and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free guest passes with every household"],
        ["I petition to offer free site migration help for new members", "I petition to offer welcome help for new homeowners"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public community budget report every month"],
        ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for homeowner accounts"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly home care workshops for homeowners"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of board decisions"],
        ["Add website statistics to the homepage", "Publish the community budget dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The Community Budget Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add evening hours to the clubhouse and pool"],
        ["Upgrade RAM on all servers", "Extend hours at the clubhouse and pool"],
        ["TownHall Added New Servers", "Maple Grove Opens Renovated Clubhouse"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the Renovated Clubhouse: Brighter and More Welcoming"],
        ["Web Hosting Cooperative News", "Maple Grove Homeowners Association News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Neighborhood Grew Again This Quarter"],
        ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Homeowners"],
        ["Monthly Member Meeting — Agenda And Questions", "Monthly HOA Board Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The Board — December"],
        ["Welcome New Members — Introduce Yourself", "Welcome New Homeowners — Introduce Yourself"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Submit an Architectural Review?"],
        ["Free SSL Certificates — Renewal Questions", "Guest Passes — Renewal Questions"],
        ["Build TownHall in Next.js and React", "Renovate the Clubhouse and Pool"],
        ["Announcements & Company News", "Announcements & Community News"],
        ["TownHall Announcements", "Maple Grove Announcements"],
        ["Board meeting notes archive", "Board meeting notes archive"],
        ["Shared Web Hosting", "Landscaping & Grounds"],
        ["Dedicated Hosting", "Clubhouse & Pool"],
        ["Cloud Hosting", "Trails & Parks"],
        ["Enterprise Hosting", "Dues & Reserves"],
        ["Cooperative webhosting", "Community amenities"],
        ["cooperative-webhosting", "community-amenities"],
        ["Internet Cooperative Association", "Maple Grove Homeowners Association"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 Maple Grove Homeowners Association"],
        ["TownHall Blog", "Maple Grove Homeowners Association Blog"],
        ["TownHall Forums", "Maple Grove Homeowners Association Forums"],
        ["webhosting.coop", "maplegrovehoa.example"],
        ["WebHosting", "MapleGrove"],
        ["Board Meetings", "HOA Board Meetings"],
        ["Board Meeting", "HOA Board Meeting"],
        ["Cooperative Founder", "Association Founder"],
        ["Hardware Enthusiast", "Garden Enthusiast"],
        ["Security-Minded Member", "Neighborhood Watch Homeowner"],
        ["Site Owner", "Homeowner"],
        ["Web Developer", "Landscape Committee Chair"],
        ["Community Member", "Community Homeowner"],
        ["Website Statistics", "Community Budget Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "community amenities"],
        [/\bhosting plans?\b/gi, "amenity passes"],
        [/\bhosting\b/gi, "community amenities"],
        [/\bserver hall\b/gi, "clubhouse"],
        [/\bservers\b/gi, "amenities"],
        [/\bserver\b/gi, "amenity"],
        [/\buptime\b/gi, "amenity availability"],
        [/\bGitHub\b/g, "Homeowner Portal"],
        [/\bMembers\b/g, "Homeowners"],
        [/\bmembers\b/g, "homeowners"],
        [/\bMember\b/g, "Homeowner"],
        [/\bmember\b/g, "homeowner"],
        [/\bMembership\b/g, "Homeowner Community"],
        [/\bmembership\b/g, "homeowner community"],
        [/\bCooperative\b/g, "Association"],
        [/\bcooperative\b/g, "association"],
        [/\bco-op\b/gi, "association"],
        [/\bCompany\b/g, "Association"],
        [/\bcompany\b/g, "association"],
        [/\bCustomers\b/g, "Homeowners"],
        [/\bcustomers\b/g, "homeowners"],
        [/\bCustomer\b/g, "Homeowner"],
        [/\bcustomer\b/g, "homeowner"]
      ]
    },
    healthcare: {
      label: "Healthcare", org: "Willow Creek Health Alliance",
      branded: "Willow Creek", scheme: ["#0f7a94", "#e4572e"],
      desc: "Willow Creek Health Alliance TownHall: petitions, patient forums, community health meetings, primary care, clinics, wellness programs, health education and patient support — patients and families deciding care priorities together.",
      subnav: ["Clinics", "Wellness"], keep: ["Board Members", "Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the community health dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include a free wellness check with every patient account"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "Online Appointment Booking, Managed by Willow Creek"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Patient Portal? Why We're Building Willow Creek's TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Same-Week Appointments: What Patients Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into Health Alliance Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Wellness Workshops: Stay Healthy This Winter"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A New Community Clinic: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "Telehealth for Every Patient: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Free Care Navigation: Switch to Willow Creek Without the Runaround"],
        ["Daily Backups for Every Member Site Are Here", "Evening Clinic Hours Are Here for Every Patient"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Patients: Why We Shape Our Care Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "Community Health Dashboard on Your Homepage: Know Your Numbers"],
        ["Protect Your Account With Two-Factor Authentication", "Protect Your Patient Account With Two-Factor Authentication"],
        ["nVidea Comes Out With New Chip", "New Mobile Clinic Joins the Willow Creek Fleet"],
        ["The Future of Programming", "The Future of Community Healthcare"],
        ["Voting System Comes Online", "Patient Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Monthly Community Health Meeting Coming Soon"],
        ["Board of Directors Meeting", "Health Alliance Board Meeting"],
        ["Member Town Hall — Open Forum", "Patient Town Hall — Open Forum"],
        ["Online — TownHall video room", "Willow Creek clinic and online — TownHall video room"],
        ["Q1 server budget review", "Q1 clinic budget review"],
        ["Member Q&A with the board", "Patient Q&A with the care team"],
        ["Workshops program kickoff", "Wellness workshops kickoff"],
        ["New member introductions", "New patient introductions"],
        ["Annual membership report", "Annual community health report"],
        ["Green-energy upgrade timeline", "New clinic timeline"],
        ["Server capacity update", "Clinic capacity update"],
        ["monthly uptime report", "monthly community health report"],
        ["Daily backups with one-click restore", "Evening clinic hours with same-week booking"],
        ["Forum threads for every category", "Patient forums for every care topic"],
        ["Free site migration service", "Free care navigation service"],
        ["Green-energy server hall upgrade", "Community clinic expansion"],
        ["IPv6 for all member sites", "Telehealth for all patients"],
        ["Email hosting with every plan", "Free wellness checks with every account"],
        ["Member workshops platform", "Wellness workshops platform"],
        ["Homepage statistics dashboard", "Homepage community health dashboard"],
        ["Nightly backup job with restore testing", "Nightly lab results and refill checks"],
        ["Seed relevant forum threads in every category", "Seed relevant patient threads in every forum"],
        ["Migration checklist and DNS cutover runbook", "Care transfer checklist and records runbook"],
        ["Solar and cooling quotes for board approval", "Clinic expansion quotes for board approval"],
        ["IPv6 addressing plan and DNS records", "Telehealth rollout plan and clinic directory"],
        ["Managed WordPress update pipeline", "Online appointment booking pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Patient portal provisioning with secure messaging"],
        ["Workshop recordings archive and forum follow-up", "Wellness workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage health widgets for patients"],
        ["Draft plain-language terms summary", "Draft plain-language patient guide summary"],
        ["Member directory with expertise search", "Provider directory with specialty search"],
        ["Fund a community support fund", "Fund a patient assistance fund"],
        ["Board-approved petition projects", "Board-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access community health reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make clinics and telehealth faster and more reliable"],
        ["A member-funded pool for members facing hardship", "A community-funded pool for patients facing hardship"],
        ["Find members by hosting, security, and development skills", "Find providers by specialty, clinic, and language"],
        ["Servers, plans, performance, and infrastructure", "Clinics, appointments, wellness, and patient support"],
        ["Account safety, abuse prevention, and hardening", "Patient safety, privacy, and care quality"],
        ["New features and improvements to TownHall itself", "New care services and improvements to TownHall itself"],
        ["AI assistants and automation for the cooperative", "Telehealth and automation for the alliance"],
        ["Bandwidth, peering, DNS, and connectivity", "Clinics, pharmacies, labs, and referrals"],
        ["Governance, membership, and cooperative policy", "Governance, patient rights, and alliance policy"],
        ["Cyber Security", "Patient Safety & Privacy"],
        ["Bringing Board Members and Members Together", "Bringing Board Members and Patients Together"],
        ["TownHall Meetings", "Willow Creek Health Alliance Meetings"],
        ["Coopertive Web Hosting", "Care & Clinics"],
        ["Cooperative Web Hosting", "Care & Clinics"],
        ["New Server Row Is Live: What Members Should Notice", "New Community Clinic Is Open: What Patients Should Notice"],
        ["Scheduled Maintenance Window This Sunday Night", "Scheduled Patient Portal Maintenance This Sunday Night"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly Community Health Report: November Numbers Published"],
        ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Patients: Start Here"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "Board Meeting Recap: Budgets, Clinics, and Wellness"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Board Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Launch the Patient Portal"],
        ["Member-Owned Hosting", "Patient-Centered Care"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add an appointment assistant to the patient dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to add automatic prescription refills for every patient"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add online appointment booking for all patients"],
        ["I petition to create a member-run support forum", "I petition to create a patient-run support forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to enable telehealth for all patients"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the community clinic expansion"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the clinic and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free wellness checks with every account"],
        ["I petition to offer free site migration help for new members", "I petition to offer free care navigation help for new patients"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public community health report every month"],
        ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for patient accounts"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly wellness workshops for patients"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of board decisions"],
        ["Add website statistics to the homepage", "Publish the community health dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The Community Health Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add evening hours to all clinics"],
        ["Upgrade RAM on all servers", "Extend hours at all clinics"],
        ["TownHall Added New Servers", "Willow Creek Opens New Community Clinic"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the New Clinic: Calmer, Faster Care"],
        ["Web Hosting Cooperative News", "Willow Creek Health Alliance News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Patient Community Grew Again This Quarter"],
        ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Patients"],
        ["Monthly Member Meeting — Agenda And Questions", "Monthly Community Health Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The Care Team — December"],
        ["Welcome New Members — Introduce Yourself", "Welcome New Patients — Introduce Yourself"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Book a Same-Week Appointment?"],
        ["Free SSL Certificates — Renewal Questions", "Free Wellness Checks — Booking Questions"],
        ["Build TownHall in Next.js and React", "Launch the Patient Portal"],
        ["Announcements & Company News", "Announcements & Alliance News"],
        ["TownHall Announcements", "Willow Creek Announcements"],
        ["Board meeting notes archive", "Board meeting notes archive"],
        ["Shared Web Hosting", "Primary Care"],
        ["Dedicated Hosting", "Specialty Clinics"],
        ["Cloud Hosting", "Telehealth"],
        ["Enterprise Hosting", "Wellness Programs"],
        ["Cooperative webhosting", "Care and clinics"],
        ["cooperative-webhosting", "care-and-clinics"],
        ["Internet Cooperative Association", "Willow Creek Health Alliance"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 Willow Creek Health Alliance"],
        ["TownHall Blog", "Willow Creek Health Alliance Blog"],
        ["TownHall Forums", "Willow Creek Health Alliance Forums"],
        ["webhosting.coop", "willowcreekhealth.example"],
        ["WebHosting", "WillowCreek"],
        ["Board Meetings", "Community Health Meetings"],
        ["Board Meeting", "Community Health Meeting"],
        ["Cooperative Founder", "Alliance Founder"],
        ["Hardware Enthusiast", "Wellness Advocate"],
        ["Security-Minded Member", "Patient Safety Advocate"],
        ["Site Owner", "Family Caregiver"],
        ["Web Developer", "Care Coordinator"],
        ["Community Member", "Community Patient"],
        ["Website Statistics", "Community Health Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "patient care"],
        [/\bhosting plans?\b/gi, "care plans"],
        [/\bhosting\b/gi, "patient care"],
        [/\bserver hall\b/gi, "main clinic"],
        [/\bservers\b/gi, "clinics"],
        [/\bserver\b/gi, "clinic"],
        [/\buptime\b/gi, "appointment availability"],
        [/\bGitHub\b/g, "Patient Portal"],
        [/\bMembers\b/g, "Patients"],
        [/\bmembers\b/g, "patients"],
        [/\bMember\b/g, "Patient"],
        [/\bmember\b/g, "patient"],
        [/\bMembership\b/g, "Patient Community"],
        [/\bmembership\b/g, "patient community"],
        [/\bCooperative\b/g, "Alliance"],
        [/\bcooperative\b/g, "alliance"],
        [/\bco-op\b/gi, "alliance"],
        [/\bCompany\b/g, "Alliance"],
        [/\bcompany\b/g, "alliance"],
        [/\bCustomers\b/g, "Patients"],
        [/\bcustomers\b/g, "patients"],
        [/\bCustomer\b/g, "Patient"],
        [/\bcustomer\b/g, "patient"]
      ]
    },
    education: {
      label: "Education", org: "Riverbend School District",
      branded: "Riverbend", scheme: ["#2f4da1", "#f2b705"],
      desc: "Riverbend School District TownHall: petitions, parent forums, school board meetings, classrooms, buses, school meals, sports, arts and after-school programs — families and staff deciding school priorities together.",
      subnav: ["Schools", "Programs"], keep: ["School Board Members", "School Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the district dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include a free school-supply kit with every enrollment"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "Online Enrollment, Managed by the District"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Family Portal? Why We're Building Riverbend's TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Free School Meals for Every Student: What Families Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into School Board Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Family Workshops: Support Reading at Home This Winter"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A Renovated Library and Gym: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "Chromebooks for Every Classroom: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Free Enrollment Help: Join Riverbend Without the Paperwork Chase"],
        ["Daily Backups for Every Member Site Are Here", "After-School Programs Are Here for Every Student"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Families: Why We Shape Our Schools Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "District Dashboard on Your Homepage: Know Your Numbers"],
        ["Protect Your Account With Two-Factor Authentication", "Protect Your Family Account With Two-Factor Authentication"],
        ["nVidea Comes Out With New Chip", "New Electric Buses Join the Riverbend Fleet"],
        ["The Future of Programming", "The Future of Our Classrooms"],
        ["Voting System Comes Online", "Family Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Monthly School Board Meeting Coming Soon"],
        ["Board of Directors Meeting", "School Board Meeting"],
        ["Member Town Hall — Open Forum", "Family Town Hall — Open Forum"],
        ["Online — TownHall video room", "Riverbend High School and online — TownHall video room"],
        ["Q1 server budget review", "Q1 district budget review"],
        ["Member Q&A with the board", "Family Q&A with the school board"],
        ["Workshops program kickoff", "Family workshops kickoff"],
        ["New member introductions", "New family introductions"],
        ["Annual membership report", "Annual district report"],
        ["Green-energy upgrade timeline", "Library renovation timeline"],
        ["Server capacity update", "Classroom capacity update"],
        ["monthly uptime report", "monthly district report"],
        ["Daily backups with one-click restore", "After-school programs with late buses"],
        ["Forum threads for every category", "Parent forums for every school"],
        ["Free site migration service", "Free enrollment help service"],
        ["Green-energy server hall upgrade", "Library and gym renovation"],
        ["IPv6 for all member sites", "Chromebooks for all classrooms"],
        ["Email hosting with every plan", "Free school meals for every student"],
        ["Member workshops platform", "Family workshops platform"],
        ["Homepage statistics dashboard", "Homepage district dashboard"],
        ["Nightly backup job with restore testing", "Nightly bus route and safety checks"],
        ["Seed relevant forum threads in every category", "Seed relevant parent threads in every school forum"],
        ["Migration checklist and DNS cutover runbook", "Enrollment checklist and records transfer runbook"],
        ["Solar and cooling quotes for board approval", "Library renovation quotes for board approval"],
        ["IPv6 addressing plan and DNS records", "Chromebook rollout plan and classroom inventory"],
        ["Managed WordPress update pipeline", "Online enrollment pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Family portal provisioning with secure messaging"],
        ["Workshop recordings archive and forum follow-up", "Family workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage district widgets for families"],
        ["Draft plain-language terms summary", "Draft plain-language family handbook summary"],
        ["Member directory with expertise search", "Staff directory with school search"],
        ["Fund a community support fund", "Fund a student assistance fund"],
        ["Board-approved petition projects", "Board-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access district reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make classrooms, buses and libraries safer and more reliable"],
        ["A member-funded pool for members facing hardship", "A community-funded pool for families facing hardship"],
        ["Find members by hosting, security, and development skills", "Find staff by school, subject, and program"],
        ["Servers, plans, performance, and infrastructure", "Classrooms, buses, meals, and after-school programs"],
        ["Account safety, abuse prevention, and hardening", "Student safety, wellbeing, and support"],
        ["New features and improvements to TownHall itself", "New programs and improvements to TownHall itself"],
        ["AI assistants and automation for the cooperative", "Family portal and automation for the district"],
        ["Bandwidth, peering, DNS, and connectivity", "Buses, routes, schools, and programs"],
        ["Governance, membership, and cooperative policy", "Governance, enrollment, and district policy"],
        ["Cyber Security", "Student Safety & Wellbeing"],
        ["Bringing Board Members and Members Together", "Bringing School Board Members and Families Together"],
        ["TownHall Meetings", "Riverbend School District Meetings"],
        ["Coopertive Web Hosting", "Schools & Programs"],
        ["Cooperative Web Hosting", "Schools & Programs"],
        ["New Server Row Is Live: What Members Should Notice", "Renovated Library Is Open: What Families Should Notice"],
        ["Scheduled Maintenance Window This Sunday Night", "Scheduled Family Portal Maintenance This Sunday Night"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly District Report: November Numbers Published"],
        ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Families: Start Here"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "School Board Recap: Budgets, Buses, and Programs"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become School Board Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Launch the Family Portal"],
        ["Member-Owned Hosting", "Community-Led Education"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add a homework help assistant to the family dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to add after-school programs for every student"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add online enrollment for all families"],
        ["I petition to create a member-run support forum", "I petition to create a parent-run support forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to provide Chromebooks for all classrooms"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the library and gym renovation"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the high school and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free school meals for every student"],
        ["I petition to offer free site migration help for new members", "I petition to offer free enrollment help for new families"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public district report every month"],
        ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for family accounts"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly family workshops for parents"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of school board decisions"],
        ["Add website statistics to the homepage", "Publish the district dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The District Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add evening hours to all school libraries"],
        ["Upgrade RAM on all servers", "Extend hours at all school libraries"],
        ["TownHall Added New Servers", "Riverbend Opens Renovated Library"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the Renovated Library: Brighter and More Welcoming"],
        ["Web Hosting Cooperative News", "Riverbend School District News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Enrollment Grew Again This Quarter"],
        ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Families"],
        ["Monthly Member Meeting — Agenda And Questions", "Monthly School Board Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The Superintendent — December"],
        ["Welcome New Members — Introduce Yourself", "Welcome New Families — Introduce Yourself"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Enroll My Child Online?"],
        ["Free SSL Certificates — Renewal Questions", "Free School-Supply Kits — Pickup Questions"],
        ["Build TownHall in Next.js and React", "Launch the Family Portal"],
        ["Announcements & Company News", "Announcements & District News"],
        ["TownHall Announcements", "Riverbend Announcements"],
        ["Board meeting notes archive", "School board meeting notes archive"],
        ["Shared Web Hosting", "Elementary Schools"],
        ["Dedicated Hosting", "Middle & High Schools"],
        ["Cloud Hosting", "Buses & Meals"],
        ["Enterprise Hosting", "Sports & Arts"],
        ["Cooperative webhosting", "Schools and programs"],
        ["cooperative-webhosting", "schools-and-programs"],
        ["Internet Cooperative Association", "Riverbend School District"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 Riverbend School District"],
        ["TownHall Blog", "Riverbend School District Blog"],
        ["TownHall Forums", "Riverbend School District Forums"],
        ["webhosting.coop", "riverbendschools.example"],
        ["WebHosting", "Riverbend"],
        ["Board Meetings", "School Board Meetings"],
        ["Board Meeting", "School Board Meeting"],
        ["Board Member", "School Board Member"],
        ["Cooperative Founder", "District Founder"],
        ["Hardware Enthusiast", "Robotics Club Mentor"],
        ["Security-Minded Member", "Student Safety Advocate"],
        ["Site Owner", "Parent Volunteer"],
        ["Web Developer", "Teacher"],
        ["Community Member", "Community Parent"],
        ["Website Statistics", "District Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "school programs"],
        [/\bhosting plans?\b/gi, "program plans"],
        [/\bhosting\b/gi, "school programs"],
        [/\bserver hall\b/gi, "district office"],
        [/\bservers\b/gi, "schools"],
        [/\bserver\b/gi, "school"],
        [/\buptime\b/gi, "bus reliability"],
        [/\bGitHub\b/g, "Family Portal"],
        [/\bMembers\b/g, "Parents"],
        [/\bmembers\b/g, "parents"],
        [/\bMember\b/g, "Parent"],
        [/\bmember\b/g, "parent"],
        [/\bMembership\b/g, "School Community"],
        [/\bmembership\b/g, "school community"],
        [/\bCooperative\b/g, "District"],
        [/\bcooperative\b/g, "district"],
        [/\bco-op\b/gi, "district"],
        [/\bCompany\b/g, "District"],
        [/\bcompany\b/g, "district"],
        [/\bCustomers\b/g, "Families"],
        [/\bcustomers\b/g, "families"],
        [/\bCustomer\b/g, "Family"],
        [/\bcustomer\b/g, "family"]
      ]
    },
    technology: {
      label: "Technology", org: "Northstar Technology Collective",
      branded: "Northstar", scheme: ["#5b5bd6", "#22b8cf"],
      desc: "Northstar Technology Collective TownHall: petitions, member forums, guild meetings, open-source projects, mentorship, hack nights, training and shared infrastructure — members deciding the collective's priorities together.",
      subnav: ["Guilds", "Projects"], keep: ["Board Members", "Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the collective dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include a free cloud sandbox with every membership"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "One-Click Project Sandboxes, Managed by the Collective"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Member Portal? Why We're Building Northstar's TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Shared Cloud Credits With Every Membership: What Members Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into Collective Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Member Workshops: Ship an Open-Source Project This Winter"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A Bigger Hack Space: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "IPv6 for Every Member Project: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Free Project Migrations: Move to Northstar Without Downtime"],
        ["Daily Backups for Every Member Site Are Here", "Daily Backups for Every Member Project Are Here"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Members: Why We Build Our Tools Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "Collective Dashboard on Your Homepage: Know Your Numbers"],
        ["nVidea Comes Out With New Chip", "New GPU Cluster Joins the Northstar Lab"],
        ["The Future of Programming", "The Future of Open-Source Programming"],
        ["Voting System Comes Online", "Member Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Monthly Guild Meeting Coming Soon"],
        ["Board of Directors Meeting", "Steering Committee Meeting"],
        ["Member Town Hall — Open Forum", "Member Town Hall — Open Forum"],
        ["Online — TownHall video room", "Northstar hack space and online — TownHall video room"],
        ["Q1 server budget review", "Q1 infrastructure budget review"],
        ["Member Q&A with the board", "Member Q&A with the steering committee"],
        ["Workshops program kickoff", "Mentorship program kickoff"],
        ["New member introductions", "New member introductions"],
        ["Annual membership report", "Annual collective report"],
        ["Green-energy upgrade timeline", "Hack space expansion timeline"],
        ["Server capacity update", "Lab capacity update"],
        ["monthly uptime report", "monthly infrastructure report"],
        ["Daily backups with one-click restore", "Daily backups with one-click restore"],
        ["Forum threads for every category", "Guild forums for every discipline"],
        ["Free site migration service", "Free project migration service"],
        ["Green-energy server hall upgrade", "Hack space and lab upgrade"],
        ["IPv6 for all member sites", "IPv6 for all member projects"],
        ["Email hosting with every plan", "Cloud credits with every membership"],
        ["Member workshops platform", "Member workshops platform"],
        ["Homepage statistics dashboard", "Homepage collective dashboard"],
        ["Nightly backup job with restore testing", "Nightly backup job with restore testing"],
        ["Seed relevant forum threads in every category", "Seed relevant guild threads in every forum"],
        ["Migration checklist and DNS cutover runbook", "Project migration checklist and DNS cutover runbook"],
        ["Solar and cooling quotes for board approval", "Lab equipment quotes for steering approval"],
        ["IPv6 addressing plan and DNS records", "IPv6 addressing plan and DNS records"],
        ["Managed WordPress update pipeline", "Managed deployment pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Sandbox provisioning with quotas and alerts"],
        ["Workshop recordings archive and forum follow-up", "Workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage collective widgets for members"],
        ["Draft plain-language terms summary", "Draft plain-language code of conduct summary"],
        ["Member directory with expertise search", "Member directory with skills search"],
        ["Fund a community support fund", "Fund a member hardship support fund"],
        ["Board-approved petition projects", "Steering-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access project and infrastructure reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make shared infrastructure faster and more redundant"],
        ["Find members by hosting, security, and development skills", "Find members by engineering, design, and data skills"],
        ["Servers, plans, performance, and infrastructure", "Projects, guilds, mentorship, and shared infrastructure"],
        ["Account safety, abuse prevention, and hardening", "Account safety, abuse prevention, and hardening"],
        ["AI assistants and automation for the cooperative", "AI assistants and automation for the collective"],
        ["Governance, membership, and cooperative policy", "Governance, membership, and collective policy"],
        ["Bringing Board Members and Members Together", "Bringing Steering Members and Members Together"],
        ["TownHall Meetings", "Northstar Technology Collective Meetings"],
        ["Coopertive Web Hosting", "Member Projects"],
        ["Cooperative Web Hosting", "Member Projects"],
        ["New Server Row Is Live: What Members Should Notice", "New Hack Space Is Open: What Members Should Notice"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly Infrastructure Report: November Numbers Published"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "Guild Meeting Recap: Budgets, Projects, and Workshops"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Collective Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Build the Open-Source Member Portal"],
        ["Member-Owned Hosting", "Member-Owned Technology"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add an AI help assistant to the member dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to add automatic daily backups for every member project"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add one-click project sandboxes for all members"],
        ["I petition to create a member-run support forum", "I petition to create a member-run support forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to enable IPv6 for all member projects"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the hack space and lab upgrade"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the hack space and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free cloud credits with every membership"],
        ["I petition to offer free site migration help for new members", "I petition to offer free project migration help for new members"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public infrastructure report every month"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly engineering workshops for members"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of steering decisions"],
        ["Add website statistics to the homepage", "Publish the collective dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The Collective Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add extra RAM to all lab machines"],
        ["Upgrade RAM on all servers", "Upgrade RAM on all lab machines"],
        ["TownHall Added New Servers", "Northstar Opens New Hack Space"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the New Lab: Faster, Cooler, Quieter"],
        ["Web Hosting Cooperative News", "Northstar Technology Collective News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Membership Grew Again This Quarter"],
        ["Monthly Member Meeting — Agenda And Questions", "Monthly Guild Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The Steering Committee — December"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Speed Up My Member Project?"],
        ["Free SSL Certificates — Renewal Questions", "Free Cloud Sandboxes — Quota Questions"],
        ["Build TownHall in Next.js and React", "Build the Open-Source Member Portal"],
        ["Announcements & Company News", "Announcements & Collective News"],
        ["TownHall Announcements", "Northstar Announcements"],
        ["Board meeting notes archive", "Guild meeting notes archive"],
        ["Shared Web Hosting", "Open-Source Projects"],
        ["Dedicated Hosting", "Hack Space & Lab"],
        ["Cloud Hosting", "Mentorship"],
        ["Enterprise Hosting", "Training & Courses"],
        ["Cooperative webhosting", "Member projects"],
        ["cooperative-webhosting", "member-projects"],
        ["Internet Cooperative Association", "Northstar Technology Collective"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 Northstar Technology Collective"],
        ["TownHall Blog", "Northstar Technology Collective Blog"],
        ["TownHall Forums", "Northstar Technology Collective Forums"],
        ["webhosting.coop", "northstarcollective.example"],
        ["WebHosting", "Northstar"],
        ["Board Meetings", "Guild Meetings"],
        ["Board Meeting", "Guild Meeting"],
        ["Cooperative Founder", "Collective Founder"],
        ["Hardware Enthusiast", "Hardware Enthusiast"],
        ["Security-Minded Member", "Security-Minded Member"],
        ["Site Owner", "Project Maintainer"],
        ["Web Developer", "Software Engineer"],
        ["Community Member", "Community Member"],
        ["Website Statistics", "Collective Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "member projects"],
        [/\bhosting plans?\b/gi, "membership plans"],
        [/\bhosting\b/gi, "shared infrastructure"],
        [/\bserver hall\b/gi, "lab"],
        [/\bCooperative\b/g, "Collective"],
        [/\bcooperative\b/g, "collective"],
        [/\bco-op\b/gi, "collective"],
        [/\bCompany\b/g, "Collective"],
        [/\bcompany\b/g, "collective"],
        [/\bCustomers\b/g, "Members"],
        [/\bcustomers\b/g, "members"],
        [/\bCustomer\b/g, "Member"],
        [/\bcustomer\b/g, "member"]
      ]
    },
    "trade-associations": {
      label: "Trade Associations", org: "United Builders Trade Association",
      branded: "United Builders", scheme: ["#8a3b2e", "#d6b25e"],
      desc: "United Builders Trade Association TownHall: petitions, member forums, chapter meetings, apprenticeships, safety training, licensing, workforce development and industry advocacy — member companies deciding association priorities together.",
      subnav: ["Chapters", "Training"], keep: ["Board Members", "Board Member"],
      phrases: [
        ["I petition to add website statistics to the member homepage", "I petition to publish the workforce dashboard on the homepage"],
        ["I petition to include a free SSL certificate with every site", "I petition to include a free safety course with every membership"],
        ["One-Click WordPress Installs, Managed by the Cooperative", "Online License Renewals, Managed by the Association"],
        ["What Is Next.js? Why We're Building the Coop Townhall with Next.js", "What Is the Apprenticeship Portal? Why We're Building United Builders' TownHall Online"],
        ["Email Hosting With Every Plan: What Members Asked For", "Safety Training With Every Membership: What Member Companies Asked For"],
        ["How TownHall Petitions Turn Ideas Into Board Decisions", "How TownHall Petitions Turn Ideas Into Association Decisions"],
        ["Member Workshops: Build a Faster Website This Winter", "Trade Workshops: Build a Stronger Crew This Winter"],
        ["Green Energy for the Server Hall: Our Next Big Vote", "A New Training Center: Our Next Big Vote"],
        ["IPv6 for Every Member Site: What Changes and Why", "Digital Permits for Every Job Site: What Changes and Why"],
        ["Free Site Migrations: Move to the Coop Without Downtime", "Free Membership Onboarding: Join United Builders Without the Paperwork Chase"],
        ["Daily Backups for Every Member Site Are Here", "Monthly Safety Training Is Here for Every Crew"],
        ["Meet the Members: Why We Own Our Hosting Together", "Meet the Member Companies: Why We Build Our Industry Together"],
        ["Website Statistics on Your Homepage: Know Your Numbers", "Workforce Dashboard on Your Homepage: Know Your Numbers"],
        ["Protect Your Account With Two-Factor Authentication", "Protect Your Company Account With Two-Factor Authentication"],
        ["nVidea Comes Out With New Chip", "New Apprenticeship Class Joins United Builders"],
        ["The Future of Programming", "The Future of the Building Trades"],
        ["Voting System Comes Online", "Member Voting System Comes Online"],
        ["Monthly Meeting Coming Soon", "Monthly Chapter Meeting Coming Soon"],
        ["Board of Directors Meeting", "Association Board Meeting"],
        ["Member Town Hall — Open Forum", "Member Town Hall — Open Forum"],
        ["Online — TownHall video room", "Training center and online — TownHall video room"],
        ["Q1 server budget review", "Q1 training budget review"],
        ["Member Q&A with the board", "Member Q&A with the board"],
        ["Workshops program kickoff", "Apprenticeship program kickoff"],
        ["New member introductions", "New member company introductions"],
        ["Annual membership report", "Annual industry report"],
        ["Green-energy upgrade timeline", "Training center timeline"],
        ["Server capacity update", "Training capacity update"],
        ["monthly uptime report", "monthly workforce report"],
        ["Daily backups with one-click restore", "Monthly safety training with certification"],
        ["Forum threads for every category", "Chapter forums for every trade"],
        ["Free site migration service", "Free membership onboarding service"],
        ["Green-energy server hall upgrade", "Training center expansion"],
        ["IPv6 for all member sites", "Digital permits for all job sites"],
        ["Email hosting with every plan", "Safety training with every membership"],
        ["Member workshops platform", "Trade workshops platform"],
        ["Homepage statistics dashboard", "Homepage workforce dashboard"],
        ["Nightly backup job with restore testing", "Nightly job-site safety checklist reviews"],
        ["Seed relevant forum threads in every category", "Seed relevant chapter threads in every forum"],
        ["Migration checklist and DNS cutover runbook", "Onboarding checklist and licensing runbook"],
        ["Solar and cooling quotes for board approval", "Training center quotes for board approval"],
        ["IPv6 addressing plan and DNS records", "Digital permit plan and chapter directory"],
        ["Managed WordPress update pipeline", "Online license renewal pipeline"],
        ["Mailbox provisioning with SPF, DKIM and DMARC", "Member provisioning with safety certifications"],
        ["Workshop recordings archive and forum follow-up", "Trade workshop recordings archive and forum follow-up"],
        ["Homepage statistics widgets for members", "Homepage workforce widgets for member companies"],
        ["Draft plain-language terms summary", "Draft plain-language bylaws summary"],
        ["Member directory with expertise search", "Member company directory with trade search"],
        ["Fund a community support fund", "Fund an apprenticeship scholarship fund"],
        ["Board-approved petition projects", "Board-approved petition projects"],
        ["Make it easy to access website traffic reports from the homepage", "Make it easy to access workforce reports from the homepage"],
        ["Reinvest funds to make server architecture faster and more redundant", "Reinvest funds to make training and safety programs stronger and more accessible"],
        ["A member-funded pool for members facing hardship", "A member-funded pool for workers facing hardship"],
        ["Find members by hosting, security, and development skills", "Find member companies by trade, chapter, and specialty"],
        ["Servers, plans, performance, and infrastructure", "Apprenticeships, safety, licensing, and workforce development"],
        ["Account safety, abuse prevention, and hardening", "Job-site safety, training, and certification"],
        ["New features and improvements to TownHall itself", "New member services and improvements to TownHall itself"],
        ["AI assistants and automation for the cooperative", "Digital permits and automation for the association"],
        ["Bandwidth, peering, DNS, and connectivity", "Chapters, training centers, and job sites"],
        ["Governance, membership, and cooperative policy", "Governance, membership, and association policy"],
        ["Cyber Security", "Safety & Certification"],
        ["Bringing Board Members and Members Together", "Bringing Board Members and Member Companies Together"],
        ["TownHall Meetings", "United Builders Trade Association Meetings"],
        ["Coopertive Web Hosting", "Member Services"],
        ["Cooperative Web Hosting", "Member Services"],
        ["New Server Row Is Live: What Members Should Notice", "New Training Center Is Open: What Member Companies Should Notice"],
        ["Scheduled Maintenance Window This Sunday Night", "Scheduled Member Portal Maintenance This Sunday Night"],
        ["Monthly Uptime Report: November Numbers Published", "Monthly Workforce Report: November Numbers Published"],
        ["Welcome to Our Newest Members: Start Here", "Welcome to Our Newest Member Companies: Start Here"],
        ["Board Meeting Recap: Budgets, Servers, and Workshops", "Board Meeting Recap: Budgets, Training, and Advocacy"],
        ["How Petitions Become Board Decisions: A Refresher", "How Petitions Become Board Decisions: A Refresher"],
        ["Petition: Code This Design in Next.js", "Petition: Launch the Apprenticeship Portal"],
        ["Member-Owned Hosting", "Member-Led Advocacy"],
        ["I petition to add an AI help assistant to the member dashboard", "I petition to add a licensing assistant to the member dashboard"],
        ["I petition to add automatic daily backups for every member site", "I petition to add monthly safety training for every crew"],
        ["I petition to add one-click WordPress installs for all members", "I petition to add online license renewals for all member companies"],
        ["I petition to create a member-run support forum", "I petition to create a member-run trade forum"],
        ["I petition to enable IPv6 for all member sites", "I petition to enable digital permits for all job sites"],
        ["I petition to fund a green-energy upgrade for the server hall", "I petition to fund the training center expansion"],
        ["I petition to hold quarterly open town hall meetings online", "I petition to hold quarterly open town hall meetings at the training center and online"],
        ["I petition to offer free email hosting with every plan", "I petition to offer free safety training with every membership"],
        ["I petition to offer free site migration help for new members", "I petition to offer free onboarding help for new member companies"],
        ["I petition to publish a public uptime report every month", "I petition to publish a public workforce report every month"],
        ["I petition to require two-factor authentication for member accounts", "I petition to require two-factor authentication for company accounts"],
        ["I petition to run free monthly web skills workshops for members", "I petition to run free monthly trade workshops for member companies"],
        ["I petition to publish plain-language summaries of board decisions", "I petition to publish plain-language summaries of board decisions"],
        ["Add website statistics to the homepage", "Publish the workforce dashboard on the homepage"],
        ["Should Website Statistics Be Added To The Homepage?", "Should The Workforce Dashboard Be Added To The Homepage?"],
        ["Add extra RAM to all servers", "Add evening classes to all training centers"],
        ["Upgrade RAM on all servers", "Extend hours at all training centers"],
        ["TownHall Added New Servers", "United Builders Opens New Training Center"],
        ["Inside the Server Hall: Faster, Cooler, Quieter", "Inside the New Training Center: Safer, Stronger Crews"],
        ["Web Hosting Cooperative News", "United Builders Trade Association News"],
        ["Cooperative Membership Grew Again This Quarter", "Our Membership Grew Again This Quarter"],
        ["TownHall Voting Is Live For All Members", "TownHall Voting Is Live For All Member Companies"],
        ["Monthly Member Meeting — Agenda And Questions", "Monthly Chapter Meeting — Agenda And Questions"],
        ["Office Hours With The Board — December", "Office Hours With The Board — December"],
        ["Welcome New Members — Introduce Yourself", "Welcome New Member Companies — Introduce Yourself"],
        ["How Do I Speed Up My Shared Hosting Site?", "How Do I Renew My License Online?"],
        ["Free SSL Certificates — Renewal Questions", "Safety Certifications — Renewal Questions"],
        ["Build TownHall in Next.js and React", "Launch the Apprenticeship Portal"],
        ["Announcements & Company News", "Announcements & Association News"],
        ["TownHall Announcements", "United Builders Announcements"],
        ["Board meeting notes archive", "Board meeting notes archive"],
        ["Shared Web Hosting", "Apprenticeships"],
        ["Dedicated Hosting", "Safety Training"],
        ["Cloud Hosting", "Licensing"],
        ["Enterprise Hosting", "Advocacy"],
        ["Cooperative webhosting", "Member services"],
        ["cooperative-webhosting", "member-services"],
        ["Internet Cooperative Association", "United Builders Trade Association"],
        ["Copyright © 2026 TownHall", "Copyright © 2026 United Builders Trade Association"],
        ["TownHall Blog", "United Builders Trade Association Blog"],
        ["TownHall Forums", "United Builders Trade Association Forums"],
        ["webhosting.coop", "unitedbuilders.example"],
        ["WebHosting", "UnitedBuilders"],
        ["Board Meetings", "Chapter Meetings"],
        ["Board Meeting", "Chapter Meeting"],
        ["Cooperative Founder", "Association Founder"],
        ["Hardware Enthusiast", "Tool Enthusiast"],
        ["Security-Minded Member", "Safety-Minded Member"],
        ["Site Owner", "Company Owner"],
        ["Web Developer", "Master Builder"],
        ["Community Member", "Community Member"],
        ["Website Statistics", "Workforce Dashboard"]
      ],
      words: [
        [/\bweb hosting\b/gi, "member services"],
        [/\bhosting plans?\b/gi, "membership plans"],
        [/\bhosting\b/gi, "member services"],
        [/\bserver hall\b/gi, "training center"],
        [/\bservers\b/gi, "training centers"],
        [/\bserver\b/gi, "training center"],
        [/\buptime\b/gi, "training availability"],
        [/\bGitHub\b/g, "Member Portal"],
        [/\bMembers\b/g, "Member Companies"],
        [/\bmembers\b/g, "member companies"],
        [/\bCooperative\b/g, "Association"],
        [/\bcooperative\b/g, "association"],
        [/\bco-op\b/gi, "association"],
        [/\bCompany\b/g, "Association"],
        [/\bcompany\b/g, "association"],
        [/\bCustomers\b/g, "Member Companies"],
        [/\bcustomers\b/g, "member companies"],
        [/\bCustomer\b/g, "Member Company"],
        [/\bcustomer\b/g, "member company"]
      ]
    }
  };

  var ACTIVE_INFO = THEME_INFO[get()] || THEME_INFO[CIVIL];
  var ACTIVE_EXTRA = EXTRA_THEMES[get()] || null;
  if (ACTIVE_EXTRA) {
    ACTIVE_INFO.desc = ACTIVE_EXTRA.desc;
  }
  var ACTIVE_PHRASES = ACTIVE_EXTRA ? ACTIVE_EXTRA.phrases
    : isNP ? NP_PHRASES : PHRASES;
  var ACTIVE_WORDS = ACTIVE_EXTRA ? ACTIVE_EXTRA.words
    : isNP ? NP_WORDS : WORDS;
  /* "Council Member(s)" (Civil) / "Board Member(s)" (most themes) /
     "School Board Member(s)" (Education) must survive the generic
     Member -> Resident/Supporter/Homeowner/… words. */
  var KEEP_PLURAL = ACTIVE_INFO.keep[0];
  var KEEP_SINGLE = ACTIVE_INFO.keep[1];

  function transform(text) {
    if (!text || !/[A-Za-z]/.test(text)) return text;
    var out = text;
    for (var i = 0; i < ACTIVE_PHRASES.length; i++) {
      if (out.indexOf(ACTIVE_PHRASES[i][0]) !== -1) out = out.split(ACTIVE_PHRASES[i][0]).join(ACTIVE_PHRASES[i][1]);
    }
    out = out.split(KEEP_PLURAL).join("\u0001")
             .split(KEEP_SINGLE).join("\u0002");
    for (var j = 0; j < ACTIVE_WORDS.length; j++) out = out.replace(ACTIVE_WORDS[j][0], ACTIVE_WORDS[j][1]);
    return out.split("\u0001").join(KEEP_PLURAL)
              .split("\u0002").join(KEEP_SINGLE);
  }

  function themeImage(src) {
    var s = src.toLowerCase();
    if (/logo|favicon/.test(s)) return null; /* promo logo is permanent */
    /* Profile defaults + member uploads are never themed: the
       generic TownHall cover (cover-default.svg) and the faded
       default profile photo (avatar-default.svg) show in every
       theme until a member uploads their own, and an uploaded
       cover/photo/gallery image always wins over themed stock. */
    if (/cover-default\.svg|avatar-default\.svg/.test(s)) return null;
    if (/uploads\/(profile|avatar)\//.test(s)) return null;
    if (/avatar|profile-avatar|author|isaiah|paul|brian\.jpg/.test(s)) return null; /* keep people */
    if (/ballot|voting|vote\.svg/.test(s)) return IMG.ballot;
    if (/meeting|laptop-meeting/.test(s)) return IMG.meeting;
    if (/analytics|uptime|statistics|data/.test(s)) return IMG.budget;
    if (/project|sprint|roadmap/.test(s)) return IMG.projects;
    if (/member-profile-cover|residents|community/.test(s)) return IMG.residents;
    if (/server|nvidia|php|nextjs|future-programming|redundancy|hero-|blog-|uploads\/blog\/|about-|cooperative|globe|hex-bg|login-council-meeting|news-|related-|laptop\.svg|question\.svg|experience-/.test(s)) {
      var h = 0;
      for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return ROTATE[h % ROTATE.length];
    }
    return null;
  }

  var applying = false;
  function apply(root) {
    if (applying || !root) return;
    applying = true;
    try {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          var p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (/^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
          if (p.closest("[data-vertical-keep]")) return NodeFilter.FILTER_REJECT;
          if (p.closest("[contenteditable]")) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (n) {
        var t = transform(n.nodeValue);
        if (t !== n.nodeValue) n.nodeValue = t;
      });
      if (root.querySelectorAll) root.querySelectorAll("#subnav .subnav-link").forEach(function (a) {
        var label = a.textContent.trim();
        if (label === "AI") a.textContent = ACTIVE_INFO.subnav[0];
        else if (label === "Coop") a.textContent = ACTIVE_INFO.subnav[1];
      });
      var els = root.querySelectorAll ? root.querySelectorAll("img,[alt],[title],[placeholder],[aria-label]") : [];
      els.forEach(function (el) {
        if (el.closest && el.closest("[data-vertical-keep]")) return;
        ["alt", "title", "placeholder", "aria-label"].forEach(function (a) {
          var v = el.getAttribute && el.getAttribute(a);
          if (v) { var t = transform(v); if (t !== v) el.setAttribute(a, t); }
        });
        if (el.tagName === "IMG") {
          var src = el.getAttribute("src") || "";
          if (src && src.indexOf(IMG_DIR) === -1 && src.indexOf("uploads/login/") === -1 &&
              src.indexOf("uploads/about/") === -1 &&
              el.id !== "profile-cover-img" && el.id !== "profile-main-photo" &&
              !el.hasAttribute("data-profile-photo") &&
              !el.hasAttribute("data-profile-photo-viewer") &&
              !el.hasAttribute("data-profile-photo-owner") &&
              !el.hasAttribute("data-login-image") &&
              !el.hasAttribute("data-about-custom-image") && !/^data:/.test(src)) {
            var repl = themeImage(src);
            if (repl && repl !== src) { el.setAttribute("src", repl); el.removeAttribute("srcset"); }
          }
        }
      });
      /* Inline background images (hero/top-bar/footer bands). */
      if (root.querySelectorAll) root.querySelectorAll("[style*='background']").forEach(function (el) {
        var st = el.getAttribute("style") || "";
        if (el.matches(".hex-bg,.subpage-header-bg,.footer-bg")) {
          if (el.style.backgroundImage) el.style.backgroundImage = "";
          return;
        }
        if (/uploaded|hero|top-bar|footer-large|server/.test(st) && st.indexOf(IMG_DIR) === -1) {
          el.style.backgroundImage = "url('" + IMG.meeting + "')";
        }
      });
    } finally { applying = false; }
  }

  function applyMeta() {
    /* Admin CONTENT > About Us: a customized About title /
       description / share image wins in both themes — the server
       flags them data-about-meta-* on <html> (lib/about-page.ts). */
    var keepTitle = document.documentElement.hasAttribute("data-about-meta-title");
    var keepDesc = document.documentElement.hasAttribute("data-about-meta-description");
    var keepImage = document.documentElement.hasAttribute("data-about-meta-image");
    var org = ACTIVE_INFO.org;
    var title = transform(document.title || "TownHall");
    if (title.indexOf(ACTIVE_INFO.branded) === -1) title = /TownHall/.test(title) ? title.replace(/TownHall/, org + " TownHall") : title + " — " + org + " TownHall";
    if (!keepTitle) document.title = title;
    var desc = ACTIVE_INFO.desc;
    function meta(sel, attr, val) {
      var m = document.head.querySelector(sel);
      if (!m) { m = document.createElement("meta"); document.head.appendChild(m); }
      var parts = sel.match(/\[([^=]+)="([^"]+)"\]/);
      if (parts) m.setAttribute(parts[1], parts[2]);
      m.setAttribute(attr, val);
    }
    if (!keepDesc) meta('meta[name="description"]', "content", desc);
    if (!keepTitle) meta('meta[property="og:title"]', "content", title);
    if (!keepDesc) meta('meta[property="og:description"]', "content", desc);
    meta('meta[property="og:site_name"]', "content", org + " TownHall");
    var ogImg = document.head.querySelector('meta[property="og:image"]');
    if (!keepImage && (!ogImg || (ogImg.getAttribute("content") || "").indexOf(IMG_DIR) === -1)) meta('meta[property="og:image"]', "content", IMG.meeting);
    meta('meta[name="twitter:card"]', "content", "summary_large_image");
    if (!keepTitle) meta('meta[name="twitter:title"]', "content", title);
    if (!keepDesc) meta('meta[name="twitter:description"]', "content", desc);
    var twImg = document.head.querySelector('meta[name="twitter:image"]');
    if (!keepImage && (!twImg || (twImg.getAttribute("content") || "").indexOf(IMG_DIR) === -1)) meta('meta[name="twitter:image"]', "content", IMG.meeting);
    /* Favicon is the promo logo in every theme — never swapped. */
  }

  function start() {
    var page = (location.pathname.split("/").pop() || "index").replace(/\.html$/, "");
    var h = 0;
    for (var i = 0; i < page.length; i++) h = (h * 31 + page.charCodeAt(i)) >>> 0;
    document.documentElement.style.setProperty(
      isNP ? "--nonprofit-subheader-image"
        : isCivil ? "--civil-subheader-image"
        : "--" + get() + "-subheader-image",
      "url('../" + IMG_DIR + ROTATE[h % ROTATE.length].split("/").pop() + "')");
    applyMeta();
    applyAboutVideo();
    apply(document.body);
    wireSelector();
    unhide();
    var pending = false;
    var obs = new MutationObserver(function () {
      if (applying || pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; apply(document.body); applyMeta(); });
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
