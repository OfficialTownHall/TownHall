/* TownHall vertical themes (Next.js build).
   Admin -> Template -> Theme offers thumbnail selectors: "default"
   (Current / Default — TownHall, the site exactly as shipped)
   and "civil-government" (Civil & Local Government — City of
   Riverton, a fictional demo city). The choice persists server-side
   in SiteSetting "vertical_theme" via PATCH /api/admin/settings
   (allowlisted + validated there); the template route injects the
   active value as window.__TH__.verticalTheme and loads this script
   only when civil is active or on the Admin Theme page.
   Default: this script changes nothing except wiring the selector.
   Admin pages are NEVER restyled or rewritten by the app theme
   (permanent promo logo + original blue sidebar/hover/active);
   on Admin -> Theme this script only wires the selector cards.
   The logo/favicon are never swapped in either theme: the
   promotional townhall.software logo is permanent by default
   (a Styles upload may override the public header/footer).
   Civil: an overlay rewrites branding, demo content and imagery
   on public pages, including API-hydrated lists via
   MutationObserver; title/meta/OG/logo/company are already applied
   server-side (lib/vertical-theme.ts). Database/demo records are
   never modified (editable field values are not touched either);
   switching back to Default restores the original site exactly.
   Each theme has its own default colour scheme, shown with
   swatches + hex on its selector card (Default: TownHall Blue
   #2e7cc0/#f59e0b; Civil: #1b5e43/#b9975b): the settings endpoint
   resets any Styles colours server-side on an actual switch, so
   the new theme's default scheme applies (logo/font kept). */
(function () {
  "use strict";
  var KEY = "vertical_theme";
  var CIVIL = "civil-government";
  var BASE = ((window.__TH__ || {}).basePath || "").replace(/\/+$/, "");
  function get() {
    return (window.__TH__ || {}).verticalTheme === CIVIL ? CIVIL : "default";
  }
  function set(v) {
    return fetch(BASE + "/api/admin/settings", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ settings: { vertical_theme: v === CIVIL ? CIVIL : "default" } })
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          throw new Error(body.error || ("Could not save theme (" + res.status + ")"));
        });
      }
      return res.json().catch(function () { return {}; });
    });
  }
  window.TownHallVerticalTheme = { get: get, set: set, KEY: KEY, CIVIL: CIVIL };

  var prefix = /\/admin\//.test(location.pathname) ? "../" : "";
  var IMG = {
    meeting: prefix + "images/civil/civil-audience-meeting.jpg",
    ballot: prefix + "images/civil/civil-ballot-box.jpg",
    townhall: prefix + "images/civil/civil-townhall.jpg",
    meetings: prefix + "images/civil/civil-meetings.jpg",
    residents: prefix + "images/civil/civil-residents.jpg",
    budget: prefix + "images/civil/civil-budget-analytics.jpg",
    projects: prefix + "images/civil/civil-projects.jpg"
  };
  var ROTATE = [IMG.meeting, IMG.townhall, IMG.ballot, IMG.meetings, IMG.residents, IMG.projects, IMG.budget];


  /* ---- Theme-switch overlay: logo + spinner until complete ----
     Shown the moment a selector card is clicked, kept across the
     reload that applies the new theme (sessionStorage flag + the
     route's early inline script on Admin > Theme), and removed only
     once the reloaded page has finished loading. On error it is
     removed and the cards are re-enabled. */
  var SWITCH_KEY = "th-theme-switching";
  function switchLabel(choice) {
    return choice === CIVIL
      ? "Switching to Civil & Local Government…"
      : "Switching to Current / Default…";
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

  /* ---- Selector cards (Admin -> Theme); present in both themes ---- */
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
      status.textContent = current === CIVIL
        ? "Civil & Local Government is active for every visitor: the site is showing the City of Riverton demo. Choose Current / Default to restore the original TownHall site and its TownHall Blue default colour scheme (#2e7cc0 / #f59e0b)."
        : "Current / Default is active for every visitor: the original TownHall site, unchanged. Choose Civil & Local Government to show the City of Riverton demo across the whole site, with its default colour scheme (#1b5e43 / #b9975b).";
    }
  }

  var isAdminPage = /\/admin\//.test(location.pathname) ||
    /\/admin-login(\.html)?$/.test(location.pathname);
  if (get() !== CIVIL || isAdminPage) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireSelector);
    else wireSelector();
    return; /* Default theme / admin panel: no other changes, ever. */
  }

  /* ---- Civil & Local Government overlay ---- */
  document.documentElement.setAttribute("data-vertical-theme", CIVIL);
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

  function transform(text) {
    if (!text || !/[A-Za-z]/.test(text)) return text;
    var out = text;
    for (var i = 0; i < PHRASES.length; i++) {
      if (out.indexOf(PHRASES[i][0]) !== -1) out = out.split(PHRASES[i][0]).join(PHRASES[i][1]);
    }
    /* Protect "Council Member(s)" (a phrase replacement) from the
       generic Member -> Resident vocabulary below. */
    out = out.split("Council Members").join("\u0001")
             .split("Council Member").join("\u0002");
    for (var j = 0; j < WORDS.length; j++) out = out.replace(WORDS[j][0], WORDS[j][1]);
    return out.split("\u0001").join("Council Members")
              .split("\u0002").join("Council Member");
  }

  function civilImage(src) {
    var s = src.toLowerCase();
    if (/logo|favicon/.test(s)) return null; /* promo logo is permanent */
    /* Profile defaults + member uploads are never themed: the
       generic TownHall cover (cover-default.svg) and the faded
       default profile photo (avatar-default.svg) show in both
       themes until a member uploads their own, and an uploaded
       cover/photo/gallery image always wins over civil stock. */
    if (/cover-default\.svg|avatar-default\.svg/.test(s)) return null;
    if (/uploads\/(profile|avatar)\//.test(s)) return null;
    if (/avatar|profile-avatar|author|isaiah|paul|brian\.jpg/.test(s)) return null; /* keep people */
    if (/ballot|voting|vote\.svg/.test(s)) return IMG.ballot;
    if (/meeting|laptop-meeting/.test(s)) return IMG.meeting;
    if (/analytics|uptime|statistics|data/.test(s)) return IMG.budget;
    if (/project|sprint|roadmap/.test(s)) return IMG.projects;
    if (/member-profile-cover|residents|community/.test(s)) return IMG.residents;
    if (/server|nvidia|php|nextjs|future-programming|redundancy|hero-|blog-|uploads\/blog\/|about-|cooperative|globe|hex-bg|login-hero|news-|related-|laptop\.svg|question\.svg|experience-/.test(s)) {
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
        if (label === "AI") a.textContent = "Utilities";
        else if (label === "Coop") a.textContent = "Library";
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
          if (src && src.indexOf("images/civil/") === -1 && src.indexOf("uploads/login/") === -1 &&
              src.indexOf("uploads/about/") === -1 &&
              el.id !== "profile-cover-img" && el.id !== "profile-main-photo" &&
              !el.hasAttribute("data-profile-photo") &&
              !el.hasAttribute("data-profile-photo-viewer") &&
              !el.hasAttribute("data-profile-photo-owner") &&
              !el.hasAttribute("data-login-image") &&
              !el.hasAttribute("data-about-custom-image") && !/^data:/.test(src)) {
            var repl = civilImage(src);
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
        if (/uploaded|hero|top-bar|footer-large|server/.test(st) && st.indexOf("images/civil/") === -1) {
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
    var title = transform(document.title || "TownHall");
    if (!/Riverton/.test(title)) title = /TownHall/.test(title) ? title.replace(/TownHall/, "City of Riverton TownHall") : title + " — City of Riverton TownHall";
    if (!keepTitle) document.title = title;
    var desc = "City of Riverton TownHall: petitions, public comment, city council meetings, " +
      "roads, parks, zoning, budget, public safety, utilities, library and transit — " +
      "residents deciding local government priorities together.";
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
    meta('meta[property="og:site_name"]', "content", "City of Riverton TownHall");
    var ogImg = document.head.querySelector('meta[property="og:image"]');
    if (!keepImage && (!ogImg || (ogImg.getAttribute("content") || "").indexOf("images/civil/") === -1)) meta('meta[property="og:image"]', "content", IMG.meeting);
    meta('meta[name="twitter:card"]', "content", "summary_large_image");
    if (!keepTitle) meta('meta[name="twitter:title"]', "content", title);
    if (!keepDesc) meta('meta[name="twitter:description"]', "content", desc);
    var twImg = document.head.querySelector('meta[name="twitter:image"]');
    if (!keepImage && (!twImg || (twImg.getAttribute("content") || "").indexOf("images/civil/") === -1)) meta('meta[name="twitter:image"]', "content", IMG.meeting);
    /* Favicon is the promo logo in both themes — never swapped. */
  }

  function start() {
    var page = (location.pathname.split("/").pop() || "index").replace(/\.html$/, "");
    var h = 0;
    for (var i = 0; i < page.length; i++) h = (h * 31 + page.charCodeAt(i)) >>> 0;
    document.documentElement.style.setProperty(
      "--civil-subheader-image",
      "url('../images/civil/" + ROTATE[h % ROTATE.length].split("/").pop() + "')");
    applyMeta();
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
