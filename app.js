const TASK_KEY = "tempo-tasks-v1";
const CLIENT_KEY = "tempo-clients-v1";
const LOG_KEY = "tempo-time-logs-v1";
const APPOINTMENT_KEY = "tempo-appointments-v1";
const TIMER_KEY = "tempo-active-timer-v1";
const TASK_TIMER_KEY = "tempo-active-task-timer-v1";
const COMPANY_LOGO_KEY = "tempo-company-logo-v1";
const ACTIVE_USER_KEY = "tempo-active-user-v1";
const GOOGLE_CLIENT_ID =
  "930286912001-s2ai4hr3j2mktqvuknqstjpdfq4hk3rl.apps.googleusercontent.com";
const LEGACY_MIGRATION_KEY = "tempo-legacy-data-assigned-v1";
const DEMO_TASK_SIGNATURES = new Map([
  [
    "Faire le point sur la semaine",
    {
      description: "Prendre quelques minutes pour organiser les priorités.",
      priority: "high",
      category: "Personnel",
      status: "doing",
    },
  ],
  [
    "Répondre aux messages importants",
    {
      description: "",
      priority: "normal",
      category: "Travail",
      status: "todo",
    },
  ],
  [
    "Préparer les prochaines étapes du projet",
    {
      description: "Noter les idées et les actions à lancer.",
      priority: "normal",
      category: "Travail",
      status: "todo",
    },
  ],
  [
    "S’accorder une vraie pause",
    {
      description: "Un moment pour souffler et repartir du bon pied.",
      priority: "low",
      category: "Personnel",
      status: "todo",
    },
  ],
]);
const cloud = window.tempoCloud;
const cloudEnabled = Boolean(window.tempoConfig?.url && window.tempoConfig?.key);
let activeUser = null;
const appointmentColorNames = ["lavender", "mint", "peach", "blue", "rose"];
const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const storageKey = (key) =>
  activeUser ? `${key}:${encodeURIComponent(activeUser.sub)}` : null;
const read = (key, fallback = []) => {
  if (cloud) return cloud.space[key] ?? fallback;
  const scopedKey = storageKey(key);
  if (!scopedKey) return fallback;
  try {
    return JSON.parse(localStorage.getItem(scopedKey)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  if (cloud) {
    cloud.space[key] = value;
    return cloud.change();
  }
  const scopedKey = storageKey(key);
  if (scopedKey) localStorage.setItem(scopedKey, JSON.stringify(value));
};
const remove = (key) => {
  if (cloud) {
    delete cloud.space[key];
    return cloud.change();
  }
  const scopedKey = storageKey(key);
  if (scopedKey) localStorage.removeItem(scopedKey);
};
let tasks = [],
  clients = [],
  timeLogs = [],
  appointments = [],
  activeTimer = null,
  activeTaskTimer = null;
let view = "all",
  filter = "all",
  editingId = null,
  editingClientId = null,
  detailClientId = null;
let draggedTaskId = null;
let calendarMode = "month",
  calendarDate = new Date(),
  editingAppointmentId = null;
const $ = (s) => document.querySelector(s);
function initializeUserData(user) {
  activeUser = user;
  view = "all";
  filter = "all";
  $("#search").value = "";
  document.querySelectorAll(".filter-chip").forEach((chip) =>
    chip.classList.toggle("selected", chip.dataset.filter === filter),
  );

  if (!cloud && !localStorage.getItem(LEGACY_MIGRATION_KEY)) {
    [TASK_KEY, CLIENT_KEY, LOG_KEY, APPOINTMENT_KEY, TIMER_KEY, TASK_TIMER_KEY]
      .forEach((key) => {
        const legacyData = localStorage.getItem(key);
        const scopedKey = storageKey(key);
        if (legacyData && !localStorage.getItem(scopedKey)) {
          if (key === TASK_KEY) {
            try {
              const oldTasks = JSON.parse(legacyData);
              const userTasks = Array.isArray(oldTasks)
                ? oldTasks.filter((task) => {
                    const demo = DEMO_TASK_SIGNATURES.get(task?.name);
                    return !demo || Object.entries(demo).some(
                      ([field, value]) => task[field] !== value,
                    );
                  })
                : oldTasks;
              localStorage.setItem(scopedKey, JSON.stringify(userTasks));
            } catch {
              localStorage.setItem(scopedKey, legacyData);
            }
          } else {
            localStorage.setItem(scopedKey, legacyData);
          }
        }
      });
    localStorage.setItem(LEGACY_MIGRATION_KEY, user.sub);
  }

  renderWorkspace();
  $(".app-shell").hidden = false;
  $("#auth-screen").hidden = true;
  $(".sidebar-bottom strong").textContent = user.firstName;
  $(".sidebar-bottom small").textContent = user.email;
  $("#profile-avatar").textContent = user.firstName.slice(0, 1).toUpperCase();
}

function renderWorkspace() {
  tasks = read(TASK_KEY, cloud ? [] : null);
  if (tasks === null) {
    tasks = [];
    write(TASK_KEY, tasks);
  }
  clients = read(CLIENT_KEY);
  timeLogs = read(LOG_KEY);
  appointments = read(APPOINTMENT_KEY);
  activeTimer = read(TIMER_KEY, null);
  activeTaskTimer = read(TASK_TIMER_KEY, null);

  renderCompanyLogo(read(COMPANY_LOGO_KEY, ""));
  render();
}
function renderCompanyLogo(logo) {
  const preview = $("#company-logo-preview");
  const image = $("#company-logo-image");
  const addLabel = $("#company-logo-add-label");
  image.removeAttribute("src");
  preview.hidden = !logo;
  addLabel.hidden = Boolean(logo);
  if (logo) image.src = logo;
}
function showCompanyLogoError(message = "") {
  const error = $("#company-logo-error");
  error.textContent = message;
  error.hidden = !message;
}
function showGoogleSignInError(message) {
  const error = $("#auth-error");
  error.textContent = message;
  error.hidden = false;
}
function parseGoogleCredential(credential) {
  const payload = credential
    .split(".")[1]
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const paddedPayload = payload + "=".repeat((4 - (payload.length % 4)) % 4);
  const payloadBytes = Uint8Array.from(atob(paddedPayload), (char) =>
    char.charCodeAt(0),
  );
  const claims = JSON.parse(new TextDecoder().decode(payloadBytes));

  // These browser-side claims select a local data space. They do not secure data.
  if (
    claims.aud !== GOOGLE_CLIENT_ID ||
    !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) ||
    !claims.sub ||
    claims.email_verified !== true
  ) {
    throw new Error("Le compte Google n’a pas pu être vérifié.");
  }

  return {
    sub: claims.sub,
    email: claims.email || "",
    firstName: claims.given_name || claims.name?.split(" ")[0] || "vous",
  };
}
async function openCloud(credential) {
  $("#open-signin").disabled = true;
  try {
    const user = await cloud.open(credential);
    if (!user) return showWelcome();
    localStorage.removeItem(ACTIVE_USER_KEY);
    if (cloud.empty) {
      const local = {};
      for (const key of [TASK_KEY, CLIENT_KEY, LOG_KEY, APPOINTMENT_KEY, TIMER_KEY, TASK_TIMER_KEY, COMPANY_LOGO_KEY]) {
        const raw = localStorage.getItem(key + ":" + encodeURIComponent(user.sub));
        if (raw && raw !== "[]" && raw !== "null") local[key] = JSON.parse(raw);
      }
      if (Object.keys(local).length && confirm("Importer vos données de cet appareil dans votre espace en ligne ? La copie locale sera conservée.")) {
        cloud.space = local;
        cloud.change();
      }
    }
    initializeUserData(user);
    $("#sync-panel").hidden = false;
    $("#signin-dialog").close();
  } catch (error) {
    activeUser = null;
    $(".app-shell").hidden = true;
    showWelcome();
    if (!$("#signin-dialog").open) $("#signin-dialog").showModal();
    if (!$("#google-signin-button").hasChildNodes()) setupGoogleSignIn();
    showGoogleSignInError(error.code === "42501"
      ? "Ce compte Google n’est pas invité sur Tempo."
      : "Impossible d’ouvrir votre espace en ligne. Vérifiez votre connexion puis réessayez.");
  } finally {
    $("#open-signin").disabled = false;
  }
}
function handleGoogleSignIn(response) {
  if (cloudEnabled) return openCloud(response.credential);
  try {
    const user = parseGoogleCredential(response.credential);
    $("#auth-error").hidden = true;
    initializeUserData(user);
    try {
      localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(user));
    } catch {
      // The current session still works if this browser cannot save it.
    }
    $("#signin-dialog").close();
  } catch (error) {
    showGoogleSignInError(
      error.message || "La connexion Google a échoué. Réessayez.",
    );
  }
}
function restoreActiveUser() {
  try {
    const user = JSON.parse(localStorage.getItem(ACTIVE_USER_KEY));
    if (
      !user ||
      typeof user.sub !== "string" ||
      !user.sub ||
      typeof user.email !== "string" ||
      typeof user.firstName !== "string" ||
      !user.firstName
    ) {
      throw new Error("Saved account is incomplete");
    }
    initializeUserData(user);
    return true;
  } catch {
    activeUser = null;
    try {
      localStorage.removeItem(ACTIVE_USER_KEY);
    } catch {
      // Storage may be unavailable in private browsing modes.
    }
    return false;
  }
}
function salutation(hour) {
  return hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
}

function showWelcome() {
  $("#welcome-greeting").textContent = salutation(new Date().getHours()) + " !";
  $("#auth-screen").hidden = false;
}

$("#close-signin").addEventListener("click", () => $("#signin-dialog").close());
$("#open-signin").addEventListener("click", () => {
  $("#signin-dialog").showModal();
  $("#auth-error").hidden = true;
  if (!$("#google-signin-button").hasChildNodes()) setupGoogleSignIn();
});

function setupGoogleSignIn() {
  if (!globalThis.google?.accounts?.id) {
    showGoogleSignInError(
      "Le service de connexion Google n’est pas disponible. Vérifiez votre connexion Internet.",
    );
    return;
  }
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: handleGoogleSignIn,
  });
  google.accounts.id.renderButton($("#google-signin-button"), {
    theme: "outline",
    size: "large",
    shape: "pill",
    text: "signin_with",
    locale: "fr",
  });
}
const esc = (s) =>
  String(s || "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const clientName = (id) => clients.find((c) => c.id === id)?.name || "";
const labelDate = (iso) => {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(d);
};
const labelDateTime = (iso) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
const durationLabel = (seconds) => {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
const taskDurationLabel = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};
const activeTimerSeconds = () =>
  activeTimer
    ? activeTimer.elapsed +
      (activeTimer.running
        ? Math.floor((Date.now() - activeTimer.startedAt) / 1000)
        : 0)
    : 0;
const activeTaskTimerSeconds = () =>
  activeTaskTimer
    ? Math.floor((Date.now() - activeTaskTimer.startedAt) / 1000)
    : 0;
const taskElapsed = (task) =>
  (task.timeSpentSeconds || 0) +
  (activeTaskTimer?.taskId === task.id
    ? Math.floor((Date.now() - activeTaskTimer.startedAt) / 1000)
    : 0);
function renderDayHeading(now, today, remaining) {
  const name = document.createElement("span");
  name.textContent = activeUser.firstName;
  $("#page-title").replaceChildren(salutation(now.getHours()) + ", ", name, " !");
  $("#greeting").textContent = $("#header-date").textContent;
  const hasCompleted = tasks.some((task) => task.date === today && task.status === "done");
  let message = "Que souhaitez-vous faire aujourd’hui ?";
  if (remaining === 1) message = "Il vous reste une tâche pour aujourd’hui.";
  else if (remaining > 1) message = `Il vous reste ${remaining} tâches pour aujourd’hui. À votre rythme !`;
  else if (hasCompleted) message = "Bravo, toutes vos tâches du jour sont terminées !";
  $("#page-subtitle").textContent = message;

  const count = appointments.filter(
    (appointment) => localDateKey(new Date(appointment.date)) === today,
  ).length;
  $("#day-agenda").textContent = count ? `Agenda · ${count} RDV` : "Mon agenda";
}

function render() {
  const sections = {
    tasks: $("#task-section"),
    clients: $("#clients-section"),
    time: $("#time-section"),
    appointments: $("#appointments-section"),
  };
  const sectionName = ["today", "upcoming", "all", "done", "archives"].includes(
    view,
  )
    ? "tasks"
    : view;
  document.body.classList.toggle(
    "board-view",
    view === "all" || view === "archives",
  );
  document.body.classList.toggle("archive-view", view === "archives");
  document.body.classList.toggle("calendar-view", view === "appointments");
  Object.entries(sections).forEach(
    ([k, el]) => (el.hidden = k !== sectionName),
  );
  document
    .querySelectorAll(".nav-item")
    .forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $("#open-task").hidden = sectionName !== "tasks" || view === "archives";
  $("#crumb").textContent = {
    today: "Aujourd’hui",
    upcoming: "À venir",
    all: "Tableau",
    done: "Terminées",
    archives: "Archives",
    clients: "Clients",
    time: "Suivi du temps",
    appointments: "Rendez-vous",
  }[view];
  const now = new Date(),
    hr = now.getHours();
  $("#header-date").textContent = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  $("#greeting").textContent =
    hr < 12
      ? "UN BON DÉPART, À VOTRE RYTHME"
      : hr < 18
        ? "VOTRE ESPACE, VOTRE RYTHME"
        : "PRENEZ LE TEMPS DE SOUFFLER";
  const today = todayISO(),
    week = new Date();
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const completed = tasks.filter(
      (t) =>
        t.status === "done" && t.completedAt && new Date(t.completedAt) >= week,
    ),
    dueToday = tasks.filter((t) => t.date === today && t.status !== "done");
  $("#today-count").textContent = dueToday.length;
  $("#archive-count").textContent = tasks.filter((t) => t.archivedAt).length;
  $("#client-count").textContent = clients.length;
  $("#summary-today").textContent = dueToday.length;
  $("#summary-progress").textContent = tasks.filter(
    (t) => t.status === "doing" && !t.archivedAt,
  ).length;
  $("#summary-done").textContent = completed.length;
  const weekTotal =
    tasks.filter(
      (t) =>
        t.date && new Date(`${t.date}T12:00:00`) >= week && t.status !== "done",
    ).length + completed.length;
  $("#week-progress").innerHTML =
    `${completed.length}<span> / ${weekTotal}</span>`;
  $("#week-bar").style.width =
    `${weekTotal ? Math.min(100, (completed.length / weekTotal) * 100) : 0}%`;
  const isHome = view === "today" || view === "all";
  $(".page-heading").classList.toggle("day-heading", isHome);
  $(".day-art").hidden = !isHome;
  $("#day-agenda").hidden = !isHome;
  if (isHome) {
    renderDayHeading(now, today, dueToday.length);
  } else {
    $("#page-title").textContent = $("#crumb").textContent;
    $("#page-subtitle").textContent = {
      upcoming: "Préparez vos prochaines étapes.",
      done: "Tous les petits pas accomplis.",
      archives: "Retrouvez les tâches terminées que vous avez mises de côté.",
      clients: "Un espace dédié à chaque collaboration.",
      time: "Suivez le temps consacré à chaque client.",
      appointments: "Gardez vos prochains échanges à portée de main.",
    }[view];
  }
  renderTaskList();
  renderClients();
  renderLogs();
  renderAppointments();
  updateTimer();
  fillClientSelects();
}
function timerCopy(task, elapsed) {
  const budget = task.estimateMinutes * 60;
  const time = taskDurationLabel(elapsed);
  if (task.status === "done" || !budget) {
    return `<strong>${time}</strong> <span>temps passé</span>`;
  }
  const difference = taskDurationLabel(Math.abs(budget - elapsed));
  const hint = elapsed > budget ? `+${difference} sur le prévu` : `${difference} restantes`;
  return `<strong>${time}</strong> <span>/ ${taskDurationLabel(budget)}</span>
    <small>${hint}</small>
    <div class="task-time-track"><span style="width:${Math.min(100, elapsed / budget * 100)}%"></span></div>`;
}

function renderTaskList() {
  const today = todayISO(),
    query = $("#search").value.trim().toLocaleLowerCase("fr");
  const archivedView = view === "archives";
  const names = {
    today: ["Votre journée", "Un pas après l’autre."],
    upcoming: [
      "Les prochains jours",
      "Gardez une vue d’ensemble, sans vous presser.",
    ],
    all: [
      "Tableau de tâches",
      "Faites avancer vos cartes, une étape à la fois.",
    ],
    done: ["Tout ce que vous avez accompli", "Chaque pas compte."],
    archives: [
      "Tâches archivées",
      "Les tâches archivées restent consultables et peuvent être restaurées dans le tableau.",
    ],
  };
  const [title, caption] = names[view] || names.today;
  $("#list-title").textContent = title;
  $("#list-caption").textContent = caption;
  $("#filter-row").hidden = archivedView;
  $("#empty-state h3").textContent = archivedView
    ? "Aucune tâche dans les archives."
    : "De la place pour de belles choses.";
  $("#empty-state p").textContent = archivedView
    ? "Archivez une tâche terminée pour la retrouver ici plus tard."
    : "Ajoutez une tâche pour donner le tempo à votre journée.";
  $("#empty-add").hidden = archivedView;
  let shown = tasks.filter((t) => {
    if (archivedView ? !t.archivedAt : t.archivedAt) return false;
    if (view === "today" && t.date !== today) return false;
    if (view === "upcoming" && !(t.date > today)) return false;
    if (view === "done" && t.status !== "done") return false;
    if (filter === "todo" && t.status !== "todo") return false;
    if (filter === "doing" && t.status !== "doing") return false;
    if (filter === "high" && t.priority !== "high") return false;
    return `${t.name} ${t.description} ${t.category} ${clientName(t.clientId)}`
      .toLocaleLowerCase("fr")
      .includes(query);
  });
  const sort = $("#sort").value;
  shown.sort((a, b) =>
    sort === "priority"
      ? { high: 0, normal: 1, low: 2 }[a.priority] -
        { high: 0, normal: 1, low: 2 }[b.priority]
      : sort === "created"
        ? b.created - a.created
        : (a.date || "9999").localeCompare(b.date || "9999"),
  );
  const columns = archivedView
    ? [["done", "Archivées"]]
    : [
        ["todo", "À faire"],
        ["doing", "En cours"],
        ["done", "Terminé"],
      ];
  const cards = (t) => {
    const done = t.status === "done";
    const running = activeTaskTimer?.taskId === t.id;
    const elapsed = taskElapsed(t);
    const category = t.clientId ? clientName(t.clientId) : t.category;
    const priority = { high: "↑ Haute", normal: "Normale", low: "↓ Basse" };
    const classes = ["task-card", done && "is-done", t.archivedAt && "is-archived", running && "timer-running"]
      .filter(Boolean).join(" ");
    const archived = t.archivedAt
      ? new Date(t.archivedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
      : "";
    return `
      <article class="${classes}" draggable="${!t.archivedAt}" data-task-card="${t.id}">
        <div class="task-card-head">
          <input class="task-check" type="checkbox" aria-label="Terminer ${esc(t.name)}"
            data-check="${t.id}" ${done ? "checked" : ""} ${t.archivedAt ? "disabled" : ""}>
          <button type="button" class="task-name" data-edit="${t.id}">${esc(t.name)}</button>
          <details class="task-menu">
            <summary aria-label="Options de la tâche ${esc(t.name)}">•••</summary>
            <div class="menu-popup">
              <button data-edit="${t.id}">Modifier</button>
              ${t.archivedAt ? `<button data-unarchive="${t.id}">Restaurer dans le tableau</button>
              ` : t.status === "done" ? `<button data-archive="${t.id}">Archiver la tâche</button>
              ` : `<button data-move-status="todo" data-task-id="${t.id}">Déplacer vers À faire</button>
              <button data-move-status="doing" data-task-id="${t.id}">Déplacer vers En cours</button>
              <button data-move-status="done" data-task-id="${t.id}">Déplacer vers Terminé</button>
              `}<button class="delete-action" data-delete="${t.id}">Supprimer</button>
            </div>
          </details>
        </div>
        ${t.description ? `<div class="task-description">${esc(t.description)}</div>` : ""}
        <div class="task-card-tags">
          ${category ? `<span class="tag">${esc(category)}</span>` : ""}
          <span class="priority ${esc(t.priority)}">${priority[t.priority] || "Normale"}</span>
          ${t.date ? `<span class="due-date ${t.date < today && !done ? "overdue" : ""}">${t.date === today ? "Aujourd’hui" : esc(labelDate(t.date))}</span>` : ""}
        </div>
        <div class="task-time">
          <div class="task-time-copy">${timerCopy(t, elapsed)}</div>
          ${done ? "" : `<button class="task-timer-button" data-task-timer="${t.id}">
            ${running ? "Ⅱ Pause" : elapsed ? "▶ Reprendre" : "▶ Démarrer"}
          </button>`}
        </div>
        ${archived ? `<small>Archivée le ${esc(archived)}</small>` : ""}
      </article>`;
  };
  $("#task-board").innerHTML = columns
    .map(([status, label]) => {
      const items = shown.filter((t) => t.status === status);
      return `<section class="kanban-column" data-drop-status="${status}"><header class="kanban-column-head"><h3>${label}</h3><span>${items.length}</span></header><div class="kanban-column-body">${items.length ? items.map(cards).join("") : '<div class="column-empty">Déposez une tâche ici</div>'}</div></section>`;
    })
    .join("");
  $("#empty-state").style.display = shown.length ? "none" : "block";
  $("#task-board").style.display = shown.length ? "grid" : "none";
}
function renderClients() {
  $("#client-grid").innerHTML = clients
    .map((c) => {
      const openTasks = tasks.filter(
          (t) => t.clientId === c.id && t.status !== "done",
        ).length,
        secs =
          timeLogs
            .filter((l) => l.clientId === c.id)
            .reduce((n, l) => n + l.seconds, 0) +
          (activeTimer?.clientId === c.id ? activeTimerSeconds() : 0);
      return `<button class="client-card" data-client-detail="${c.id}"><span class="client-avatar">${esc(c.name.trim().charAt(0).toUpperCase())}</span><span class="client-card-main"><strong>${esc(c.name)}</strong><small>${esc(c.email || c.phone || "Fiche client")}</small></span><span class="client-stats"><span>${openTasks} tâche${openTasks === 1 ? "" : "s"}</span><span>${formatHours(secs)}</span></span><span class="client-arrow">›</span></button>`;
    })
    .join("");
  $("#clients-empty").style.display = clients.length ? "none" : "block";
  $("#client-grid").style.display = clients.length ? "grid" : "none";
}
function renderLogs() {
  const total =
    timeLogs.reduce((n, l) => n + l.seconds, 0) +
    activeTimerSeconds() +
    activeTaskTimerSeconds();
  $("#total-time").textContent = formatHours(total);
  const logs = [...timeLogs].sort((a, b) => b.endedAt - a.endedAt).slice(0, 30);
  $("#time-logs").innerHTML = logs
    .map(
      (l) =>
        `<div class="log-row"><div><strong>${esc(l.note || "Session de travail")}</strong><small>${esc(clientName(l.clientId) || "Sans client")} · ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(l.endedAt))}</small></div><div class="log-actions"><span>${formatHours(l.seconds)}</span><button type="button" class="log-delete" data-log-index="${timeLogs.indexOf(l)}" aria-label="Supprimer la session ${esc(l.note || "Session de travail")}">Supprimer</button></div></div>`,
    )
    .join("");
  $("#logs-empty").style.display = logs.length ? "none" : "block";
}
function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function mondayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
function dateTimeValue(date, hour = 9) {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function renderAppointments() {
  const weekdays = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
  const first =
    calendarMode === "month"
      ? mondayOf(
          new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1),
        )
      : mondayOf(calendarDate);
  const count = calendarMode === "month" ? 42 : 7,
    appointmentsByDay = new Map();
  for (const a of appointments) {
    const key = localDateKey(new Date(a.date));
    if (!appointmentsByDay.has(key)) appointmentsByDay.set(key, []);
    appointmentsByDay.get(key).push(a);
  }
  for (const list of appointmentsByDay.values())
    list.sort((a, b) => new Date(a.date) - new Date(b.date));
  const monthLabel = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(calendarDate);
  if (calendarMode === "month")
    $("#calendar-label").textContent =
      monthLabel.charAt(0).toLocaleUpperCase("fr-FR") + monthLabel.slice(1);
  else {
    const last = new Date(first);
    last.setDate(first.getDate() + 6);
    const fmt = new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
    });
    $("#calendar-label").textContent =
      `${fmt.format(first)} – ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(last)}`;
  }
  document
    .querySelectorAll("[data-calendar-mode]")
    .forEach((b) =>
      b.classList.toggle("selected", b.dataset.calendarMode === calendarMode),
    );
  const headers = weekdays
    .map((d) => `<div class="calendar-weekday">${d}</div>`)
    .join("");
  const today = localDateKey(new Date());
  const cells = Array.from({ length: count }, (_, i) => {
    const date = new Date(first);
    date.setDate(first.getDate() + i);
    const key = localDateKey(date),
      items = appointmentsByDay.get(key) || [],
      visible = calendarMode === "month" ? items.slice(0, 3) : items;
    return `<div class="calendar-day ${calendarMode === "month" && date.getMonth() !== calendarDate.getMonth() ? "other-month" : ""} ${key === today ? "is-today" : ""}" data-calendar-date="${key}" tabindex="0" role="button" aria-label="Ajouter un rendez-vous le ${esc(new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(date))}"><div class="calendar-day-number">${date.getDate()}</div><div class="calendar-events">${visible
      .map((a, index) => {
        const color = appointmentColorNames.includes(a.color)
            ? a.color
            : appointmentColorNames[index % appointmentColorNames.length],
          note = a.notes?.trim() || "";
        return `<button class="calendar-event color-${color}" data-edit-appointment="${a.id}" title="${esc(a.title)}${note ? ` — Note : ${esc(note)}` : ""}" aria-label="${esc(a.title)} à ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(a.date))}${note ? `. Note : ${esc(note)}` : ""}"><time>${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(a.date))}</time><span>${esc(a.title)}</span>${a.clientId ? `<small>${esc(clientName(a.clientId))}</small>` : ""}${note ? `<small class="appointment-note">✎ ${esc(note)}</small>` : ""}</button>`;
      })
      .join(
        "",
      )}${calendarMode === "month" && items.length > 3 ? `<div class="calendar-more">+ ${items.length - 3} autre${items.length > 4 ? "s" : ""}</div>` : ""}</div></div>`;
  }).join("");
  $("#calendar-grid").innerHTML =
    `<div class="calendar-weekdays">${headers}</div><div class="calendar-days ${calendarMode === "week" ? "week-mode" : ""}">${cells}</div>`;
}
function formatHours(seconds) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}
function fillClientSelects() {
  const optionList = clients
    .map((c) => `<option value="${c.id}">${esc(c.name)}</option>`)
    .join("");
  for (const selector of [
    "#task-client",
    "#timer-client",
    "#appointment-client",
  ]) {
    const el = $(selector),
      value = el.value;
    el.innerHTML =
      (selector === "#appointment-client"
        ? '<option value="">Personnel / autre</option>'
        : selector === "#task-client"
          ? '<option value="">Aucun client</option>'
          : '<option value="">Choisir un client</option>') + optionList;
    if ([...el.options].some((o) => o.value === value)) el.value = value;
  }
  if (activeTimer && $("#timer-client"))
    $("#timer-client").value = activeTimer.clientId;
}
function updateTimer() {
  const seconds = activeTimer
    ? activeTimer.elapsed +
      (activeTimer.running
        ? Math.floor((Date.now() - activeTimer.startedAt) / 1000)
        : 0)
    : 0;
  $("#timer-display").textContent = durationLabel(seconds);
  $("#timer-toggle").textContent = activeTimer?.running
    ? "Pause"
    : activeTimer
      ? "Reprendre"
      : "Démarrer";
  $("#timer-stop").disabled = !activeTimer;
  $("#timer-hint").textContent = activeTimer
    ? `${activeTimer.running ? "En cours" : "En pause"} · ${clientName(activeTimer.clientId)}${activeTimer.note ? " · " + activeTimer.note : ""}`
    : "Choisissez un client pour démarrer le minuteur.";
}
function openTask(task, clientId = "") {
  editingId = task?.id || null;
  const f = $("#task-form");
  f.reset();
  $("#dialog-title").textContent = task
    ? "Modifier la tâche"
    : "Nouvelle tâche";
  $("#task-name").value = task?.name || "";
  $("#task-description").value = task?.description || "";
  $("#task-date").value = task?.date ?? (view === "today" ? todayISO() : "");
  $("#task-priority").value = task?.priority || "normal";
  $("#task-category").value = task?.category || "Personnel";
  $("#task-status").value = task?.status || "todo";
  $("#task-estimate").value = task?.estimateMinutes
    ? task.estimateMinutes / 60
    : "";
  fillClientSelects();
  $("#task-client").value = task?.clientId || clientId || "";
  $("#task-dialog").showModal();
  $("#task-name").focus();
}
function openClient(client) {
  editingClientId = client?.id || null;
  $("#client-form").reset();
  $("#client-dialog-title").textContent = client
    ? "Modifier la fiche"
    : "Nouveau client";
  $("#client-name").value = client?.name || "";
  $("#client-email").value = client?.email || "";
  $("#client-phone").value = client?.phone || "";
  $("#client-notes").value = client?.notes || "";
  $("#client-dialog").showModal();
}
function showClientDetail(id) {
  const c = clients.find((x) => x.id === id);
  if (!c) return;
  detailClientId = id;
  const ct = tasks.filter(
    (t) => t.clientId === id && !["done"].includes(t.status),
  );
  const docs = c.docs || [];
  const sec =
    timeLogs
      .filter((l) => l.clientId === id)
      .reduce((n, l) => n + l.seconds, 0) +
    (activeTimer?.clientId === id ? activeTimerSeconds() : 0) +
    (activeTaskTimer &&
    tasks.find((t) => t.id === activeTaskTimer.taskId)?.clientId === id
      ? activeTaskTimerSeconds()
      : 0);
  const next = appointments
    .filter((a) => a.clientId === id && new Date(a.date) >= new Date())
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
  $("#client-detail-content").innerHTML =
    `<div class="detail-head"><div><div class="eyebrow">ESPACE CLIENT</div><h2>${esc(c.name)}</h2><p>${esc([c.email, c.phone].filter(Boolean).join(" · ") || "Coordonnées à compléter")}</p></div><div class="detail-head-actions"><button class="secondary-button" data-edit-client="${id}">Modifier</button><button class="icon-button" data-close-detail aria-label="Fermer">×</button></div></div>${c.notes ? `<div class="client-notes"><strong>Notes</strong><p>${esc(c.notes)}</p></div>` : ""}<div class="detail-stats"><div><small>Tâches ouvertes</small><strong>${ct.length}</strong></div><div><small>Temps suivi</small><strong>${formatHours(sec)}</strong></div><div><small>Prochain rendez-vous</small><strong>${next ? esc(labelDateTime(next.date)) : "Aucun"}</strong></div></div><div class="detail-columns"><section><div class="detail-section-head"><h3>Tâches</h3><button class="text-button" data-new-client-task="${id}">＋ Ajouter</button></div>${ct.length ? ct.map((t) => `<div class="detail-task"><span class="detail-status ${t.status}"></span><span>${esc(t.name)}</span><small>${t.date ? esc(labelDate(t.date)) : ""}</small></div>`).join("") : '<p class="muted-copy">Aucune tâche ouverte pour ce client.</p>'}</section><section><div class="detail-section-head"><h3>Documents à recevoir</h3></div><form id="doc-form" data-client-id="${id}" class="doc-add"><input name="docName" class="text-input" placeholder="Ex. Devis signé" required maxlength="100"><button class="secondary-button">Ajouter</button></form><div class="doc-list">${docs.map((d) => `<label class="doc-item ${d.done ? "doc-done" : ""}"><input type="checkbox" data-doc-toggle="${d.id}" ${d.done ? "checked" : ""}><span>${esc(d.name)}</span><button type="button" class="doc-remove" data-doc-delete="${d.id}" aria-label="Supprimer ${esc(d.name)}">×</button></label>`).join("") || '<p class="muted-copy">Ajoutez les pièces à demander ou à vérifier.</p>'}</div></section></div>`;
  $("#client-detail-dialog").showModal();
}
function pauseTaskTimer() {
  if (!activeTaskTimer) return;
  const task = tasks.find((t) => t.id === activeTaskTimer.taskId);
  if (task) {
    const seconds = Math.max(
      0,
      Math.floor((Date.now() - activeTaskTimer.startedAt) / 1000),
    );
    task.timeSpentSeconds = (task.timeSpentSeconds || 0) + seconds;
    if (seconds) {
      timeLogs.push({
        id: uid(),
        taskId: task.id,
        clientId: task.clientId || "",
        note: `Tâche : ${task.name}`,
        seconds,
        endedAt: Date.now(),
      });
      write(LOG_KEY, timeLogs);
    }
    write(TASK_KEY, tasks);
  }
  activeTaskTimer = null;
  remove(TASK_TIMER_KEY);
}
function pauseClientTimer() {
  if (!activeTimer) return;
  const seconds = activeTimerSeconds();
  if (seconds) {
    timeLogs.push({
      id: uid(),
      clientId: activeTimer.clientId,
      note: activeTimer.note || "Session de travail",
      seconds,
      endedAt: Date.now(),
    });
    write(LOG_KEY, timeLogs);
  }
  activeTimer = null;
  remove(TIMER_KEY);
}
function remindTaskEstimate(task) {
  if (
    !task ||
    !task.estimateMinutes ||
    task.estimateReminderSent ||
    taskElapsed(task) < task.estimateMinutes * 60
  )
    return;
  task.estimateReminderSent = true;
  write(TASK_KEY, tasks);
  const message = `Le temps prévu pour « ${task.name} » est écoulé. Vous pouvez faire une pause ou ajuster votre estimation.`;
  $("#task-timer-reminder-text").textContent = message;
  const reminder = $("#task-timer-reminder");
  reminder.hidden = false;
  reminder.classList.remove("reminder-show");
  requestAnimationFrame(() => reminder.classList.add("reminder-show"));
  if ("Notification" in window && Notification.permission === "granted")
    new Notification("Tempo · Temps prévu écoulé", {
      body: `Le temps prévu pour « ${task.name} » est écoulé.`,
    });
}
$(".reminder-close").addEventListener("click", () => {
  $("#task-timer-reminder").hidden = true;
});
$("#open-task").addEventListener("click", () => openTask());
$("#day-agenda").addEventListener("click", () => {
  calendarDate = new Date();
  calendarMode = "week";
  $('.nav-item[data-view="appointments"]').click();
});
$("#empty-add").addEventListener("click", () => openTask());
document
  .querySelectorAll(".close-dialog")
  .forEach((b) => b.addEventListener("click", () => $("#task-dialog").close()));
$("#task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const d = new FormData(e.currentTarget),
    prior = tasks.find((t) => t.id === editingId),
    status = d.get("status"),
    estimateMinutes = Math.round((Number(d.get("estimate")) || 0) * 60);
  if (status === "done" && activeTaskTimer?.taskId === editingId)
    pauseTaskTimer();
  const task = {
    id: editingId || uid(),
    name: d.get("name").trim(),
    description: d.get("description").trim(),
    date: d.get("date"),
    priority: d.get("priority"),
    category: d.get("category"),
    status,
    clientId: d.get("clientId") || "",
    estimateMinutes,
    estimateReminderSent:
      estimateMinutes === prior?.estimateMinutes
        ? !!prior?.estimateReminderSent
        : false,
    timeSpentSeconds: prior?.timeSpentSeconds || 0,
    created: prior?.created || Date.now(),
    completedAt: status === "done" ? prior?.completedAt || Date.now() : null,
    archivedAt: status === "done" ? prior?.archivedAt || null : null,
  };
  tasks = editingId
    ? tasks.map((t) => (t.id === editingId ? task : t))
    : [task, ...tasks];
  write(TASK_KEY, tasks);
  $("#task-dialog").close();
  render();
});
$("#add-client").addEventListener("click", () => openClient());
$("#empty-client-add").addEventListener("click", () => openClient());
document
  .querySelectorAll(".close-client")
  .forEach((b) =>
    b.addEventListener("click", () => $("#client-dialog").close()),
  );
$("#client-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const d = new FormData(e.currentTarget),
    prior = clients.find((c) => c.id === editingClientId),
    client = {
      id: editingClientId || uid(),
      name: d.get("name").trim(),
      email: d.get("email").trim(),
      phone: d.get("phone").trim(),
      notes: d.get("notes").trim(),
      docs: prior?.docs || [],
      created: prior?.created || Date.now(),
    };
  clients = editingClientId
    ? clients.map((c) => (c.id === editingClientId ? client : c))
    : [client, ...clients];
  write(CLIENT_KEY, clients);
  $("#client-dialog").close();
  render();
  if (detailClientId === client.id) showClientDetail(client.id);
});
function openAppointment(appointment = null, dayKey = "") {
  editingAppointmentId = appointment?.id || null;
  $("#appointment-form").reset();
  fillClientSelects();
  $("#appointment-dialog-title").textContent = appointment
    ? "Modifier le rendez-vous"
    : "Nouveau rendez-vous";
  $("#delete-appointment").hidden = !appointment;
  $("#appointment-title").value = appointment?.title || "";
  $("#appointment-client").value = appointment?.clientId || "";
  $("#appointment-notes").value = appointment?.notes || "";
  const color = appointmentColorNames.includes(appointment?.color)
    ? appointment.color
    : "auto";
  $(`#appointment-form input[name="color"][value="${color}"]`).checked = true;
  if (appointment) {
    const d = new Date(appointment.date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    $("#appointment-date").value = d.toISOString().slice(0, 16);
  } else if (dayKey) {
    $("#appointment-date").value = dateTimeValue(
      new Date(`${dayKey}T12:00:00`),
    );
  } else {
    $("#appointment-date").value = dateTimeValue(
      new Date(Date.now() + 3600000),
      new Date(Date.now() + 3600000).getHours(),
    );
  }
  $("#appointment-dialog").showModal();
  $("#appointment-title").focus();
}
$("#add-appointment").addEventListener("click", () => openAppointment());
document
  .querySelectorAll(".close-appointment")
  .forEach((b) =>
    b.addEventListener("click", () => $("#appointment-dialog").close()),
  );
$("#appointment-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const d = new FormData(e.currentTarget),
    color = d.get("color"),
    appointment = {
      id: editingAppointmentId || uid(),
      title: d.get("title").trim(),
      clientId: d.get("clientId"),
      date: new Date(d.get("date")).toISOString(),
      notes: d.get("notes").trim(),
      color: color === "auto" ? "" : color,
    };
  appointments = editingAppointmentId
    ? appointments.map((a) => (a.id === editingAppointmentId ? appointment : a))
    : [...appointments, appointment];
  write(APPOINTMENT_KEY, appointments);
  $("#appointment-dialog").close();
  editingAppointmentId = null;
  calendarDate = new Date(appointment.date);
  render();
});
$("#delete-appointment").addEventListener("click", () => {
  if (!editingAppointmentId) return;
  appointments = appointments.filter((a) => a.id !== editingAppointmentId);
  write(APPOINTMENT_KEY, appointments);
  editingAppointmentId = null;
  $("#appointment-dialog").close();
  renderAppointments();
});
$("#calendar-prev").addEventListener("click", () => {
  if (calendarMode === "month")
    calendarDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth() - 1,
      1,
    );
  else {
    calendarDate = new Date(calendarDate);
    calendarDate.setDate(calendarDate.getDate() - 7);
  }
  renderAppointments();
});
$("#calendar-next").addEventListener("click", () => {
  if (calendarMode === "month")
    calendarDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth() + 1,
      1,
    );
  else {
    calendarDate = new Date(calendarDate);
    calendarDate.setDate(calendarDate.getDate() + 7);
  }
  renderAppointments();
});
$("#calendar-today").addEventListener("click", () => {
  calendarDate = new Date();
  renderAppointments();
});
document.querySelectorAll("[data-calendar-mode]").forEach((b) =>
  b.addEventListener("click", () => {
    calendarMode = b.dataset.calendarMode;
    renderAppointments();
  }),
);
document.addEventListener("click", (e) => {
  const edit = e.target.closest("[data-edit-appointment]");
  if (edit) {
    const appointment = appointments.find(
      (a) => a.id === edit.dataset.editAppointment,
    );
    if (appointment) openAppointment(appointment);
    return;
  }
  const day = e.target.closest("[data-calendar-date]");
  if (day) {
    openAppointment(null, day.dataset.calendarDate);
  }
});
document.addEventListener("click", (e) => {
  const nav = e.target.closest(".nav-item");
  if (nav) {
    view = nav.dataset.view;
    filter = "all";
    document
      .querySelectorAll(".filter-chip")
      .forEach((n) =>
        n.classList.toggle("selected", n.dataset.filter === "all"),
      );
    render();
    return;
  }
  const chip = e.target.closest(".filter-chip");
  if (chip) {
    filter = chip.dataset.filter;
    document
      .querySelectorAll(".filter-chip")
      .forEach((n) => n.classList.toggle("selected", n === chip));
    renderTaskList();
    return;
  }
  const taskTimer = e.target.closest("[data-task-timer]");
  if (taskTimer) {
    const task = tasks.find((t) => t.id === taskTimer.dataset.taskTimer);
    if (!task || task.status === "done") return;
    if (activeTaskTimer?.taskId === task.id) {
      pauseTaskTimer();
    } else {
      pauseTaskTimer();
      pauseClientTimer();
      task.status = "doing";
      task.completedAt = null;
      activeTaskTimer = { taskId: task.id, startedAt: Date.now() };
      write(TASK_TIMER_KEY, activeTaskTimer);
      write(TASK_KEY, tasks);
    }
    render();
    return;
  }
  const check = e.target.closest("[data-check]");
  if (check) {
    const t = tasks.find((x) => x.id === check.dataset.check);
    if (check.checked && activeTaskTimer?.taskId === t.id) pauseTaskTimer();
    t.status = check.checked ? "done" : "todo";
    t.completedAt = check.checked ? Date.now() : null;
    write(TASK_KEY, tasks);
    render();
    return;
  }
  const edit = e.target.closest("[data-edit]");
  if (edit) {
    openTask(tasks.find((t) => t.id === edit.dataset.edit));
    return;
  }
  const del = e.target.closest("[data-delete]");
  if (del) {
    if (activeTaskTimer?.taskId === del.dataset.delete) pauseTaskTimer();
    tasks = tasks.filter((t) => t.id !== del.dataset.delete);
    write(TASK_KEY, tasks);
    render();
    return;
  }
  const card = e.target.closest("[data-client-detail]");
  if (card) {
    showClientDetail(card.dataset.clientDetail);
    return;
  }
  const editC = e.target.closest("[data-edit-client]");
  if (editC) {
    $("#client-detail-dialog").close();
    openClient(clients.find((c) => c.id === editC.dataset.editClient));
    return;
  }
  const newCT = e.target.closest("[data-new-client-task]");
  if (newCT) {
    $("#client-detail-dialog").close();
    view = "all";
    openTask(null, newCT.dataset.newClientTask);
    return;
  }
  if (e.target.closest("[data-close-detail]")) {
    $("#client-detail-dialog").close();
    return;
  }
  const docToggle = e.target.closest("[data-doc-toggle]");
  if (docToggle) {
    const c = clients.find((x) => x.id === detailClientId),
      doc = c.docs.find((d) => d.id === docToggle.dataset.docToggle);
    if (doc) doc.done = docToggle.checked;
    write(CLIENT_KEY, clients);
    showClientDetail(detailClientId);
    return;
  }
  const docDel = e.target.closest("[data-doc-delete]");
  if (docDel) {
    const c = clients.find((x) => x.id === detailClientId);
    c.docs = c.docs.filter((d) => d.id !== docDel.dataset.docDelete);
    write(CLIENT_KEY, clients);
    showClientDetail(detailClientId);
    return;
  }
  const apDel = e.target.closest("[data-delete-appointment]");
  if (apDel) {
    appointments = appointments.filter(
      (a) => a.id !== apDel.dataset.deleteAppointment,
    );
    write(APPOINTMENT_KEY, appointments);
    renderAppointments();
  }
});
function archiveTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task || task.status !== "done" || task.archivedAt) return;
  task.archivedAt = Date.now();
  write(TASK_KEY, tasks);
  render();
}
function restoreTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task || !task.archivedAt) return;
  delete task.archivedAt;
  task.status = "done";
  write(TASK_KEY, tasks);
  view = "all";
  render();
}
function moveTask(id, status) {
  const task = tasks.find((t) => t.id === id);
  if (!task || task.archivedAt || task.status === status) return;
  if (status === "done" && activeTaskTimer?.taskId === id) pauseTaskTimer();
  task.status = status;
  task.completedAt = status === "done" ? Date.now() : null;
  task.archivedAt = null;
  write(TASK_KEY, tasks);
  render();
}
document.addEventListener("dragstart", (e) => {
  const card = e.target.closest("[data-task-card]");
  if (!card) return;
  draggedTaskId = card.dataset.taskCard;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", draggedTaskId);
  requestAnimationFrame(() => card.classList.add("is-dragging"));
});
document.addEventListener("dragend", (e) => {
  e.target.closest("[data-task-card]")?.classList.remove("is-dragging");
  draggedTaskId = null;
  document
    .querySelectorAll(".kanban-column.is-over")
    .forEach((col) => col.classList.remove("is-over"));
});
document.addEventListener("dragover", (e) => {
  const col = e.target.closest("[data-drop-status]");
  if (!col) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".kanban-column.is-over").forEach((item) => {
    if (item !== col) item.classList.remove("is-over");
  });
  col.classList.add("is-over");
});
document.addEventListener("dragleave", (e) => {
  const col = e.target.closest("[data-drop-status]");
  if (col && !col.contains(e.relatedTarget)) col.classList.remove("is-over");
});
document.addEventListener("drop", (e) => {
  const col = e.target.closest("[data-drop-status]");
  if (!col) return;
  e.preventDefault();
  const id = e.dataTransfer.getData("text/plain") || draggedTaskId;
  col.classList.remove("is-over");
  if (id) moveTask(id, col.dataset.dropStatus);
});
document.addEventListener("click", (e) => {
  const move = e.target.closest("[data-move-status]");
  if (move) {
    e.preventDefault();
    moveTask(move.dataset.taskId, move.dataset.moveStatus);
  }
});
document.addEventListener("click", (e) => {
  const archive = e.target.closest("[data-archive]");
  if (archive) {
    e.preventDefault();
    archiveTask(archive.dataset.archive);
    return;
  }
  const restore = e.target.closest("[data-unarchive]");
  if (restore) {
    e.preventDefault();
    restoreTask(restore.dataset.unarchive);
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "doc-form") return;
  e.preventDefault();
  const c = clients.find((x) => x.id === e.target.dataset.clientId),
    d = new FormData(e.target),
    name = d.get("docName").trim();
  if (!c || !name) return;
  c.docs = [...(c.docs || []), { id: uid(), name, done: false }];
  write(CLIENT_KEY, clients);
  showClientDetail(c.id);
});
$("#timer-toggle").addEventListener("click", () => {
  if (!activeTimer) {
    const clientId = $("#timer-client").value;
    if (!clientId) {
      $("#timer-hint").textContent = "Choisissez un client avant de démarrer.";
      return;
    }
    pauseTaskTimer();
    activeTimer = {
      clientId,
      note: $("#timer-note").value.trim(),
      startedAt: Date.now(),
      elapsed: 0,
      running: true,
    };
  } else if (activeTimer.running) {
    activeTimer.elapsed += Math.floor(
      (Date.now() - activeTimer.startedAt) / 1000,
    );
    activeTimer.running = false;
  } else {
    activeTimer.startedAt = Date.now();
    activeTimer.running = true;
  }
  write(TIMER_KEY, activeTimer);
  render();
});
$("#timer-stop").addEventListener("click", () => {
  if (!activeTimer) return;
  const seconds = activeTimerSeconds();
  if (seconds > 0) {
    timeLogs.push({
      id: uid(),
      clientId: activeTimer.clientId,
      note: activeTimer.note,
      seconds,
      endedAt: Date.now(),
    });
    write(LOG_KEY, timeLogs);
  }
  activeTimer = null;
  remove(TIMER_KEY);
  $("#timer-note").value = "";
  render();
});
$("#time-logs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-log-index]");
  if (!button) return;
  const index = Number(button.dataset.logIndex);
  const session = timeLogs[index];
  if (!session || !confirm("Supprimer cette session de suivi du temps ?")) return;
  const task = tasks.find((item) => item.id === session.taskId);
  if (task) {
    task.timeSpentSeconds = Math.max(0, (task.timeSpentSeconds || 0) - session.seconds);
    write(TASK_KEY, tasks);
  }
  timeLogs.splice(index, 1);
  write(LOG_KEY, timeLogs);
  render();
});
document.querySelectorAll(".filter-chip").forEach((b) =>
  b.addEventListener("click", () => {
    filter = b.dataset.filter;
    document
      .querySelectorAll(".filter-chip")
      .forEach((n) => n.classList.toggle("selected", n === b));
    renderTaskList();
  }),
);
$("#search").addEventListener("input", renderTaskList);
$("#sort").addEventListener("change", renderTaskList);
$("#theme-button").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  localStorage.setItem(
    "tempo-dark",
    document.body.classList.contains("dark") ? "1" : "0",
  );
});
if (localStorage.getItem("tempo-dark") === "1")
  document.body.classList.add("dark");
$("#company-logo-input").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  showCompanyLogoError();
  if (!file) return;

  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    showCompanyLogoError("Choisissez un logo PNG, JPG ou WebP.");
    return;
  }
  if (file.size > 1024 * 1024) {
    showCompanyLogoError("Le logo doit faire moins de 1 Mo.");
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      write(COMPANY_LOGO_KEY, reader.result);
      renderCompanyLogo(reader.result);
    } catch {
      showCompanyLogoError("Impossible d’enregistrer ce logo sur cet appareil.");
    }
  });
  reader.addEventListener("error", () =>
    showCompanyLogoError("Le fichier n’a pas pu être lu. Réessayez."),
  );
  reader.readAsDataURL(file);
});
$("#company-logo-remove").addEventListener("click", () => {
  remove(COMPANY_LOGO_KEY);
  renderCompanyLogo("");
  showCompanyLogoError();
});
$("#signout-button").addEventListener("click", () => {
  if (cloud) return cloud.logout();
  try {
    localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    // The app can still close the current session if storage is unavailable.
  }
  activeUser = null;
  tasks = [];
  clients = [];
  timeLogs = [];
  appointments = [];
  activeTimer = null;
  activeTaskTimer = null;
  $(".app-shell").hidden = true;
  showWelcome();
  $("#google-signin-button").replaceChildren();
  if (globalThis.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  $("#open-signin").focus();
});
setInterval(() => {
  if (!activeUser) return;
  if (activeTimer?.running) {
    $("#timer-display").textContent = durationLabel(activeTimerSeconds());
    renderClients();
    renderLogs();
  }
  if (activeTaskTimer) {
    const task = tasks.find((t) => t.id === activeTaskTimer.taskId);
    if (task) {
      remindTaskEstimate(task);
      const copy = $("#task-board .timer-running .task-time-copy");
      if (copy) copy.innerHTML = timerCopy(task, taskElapsed(task));
    }
    renderClients();
    renderLogs();
  }
}, 1000);
if (cloudEnabled) {
  $(".auth-footnote").textContent = "Vos données sont synchronisées dans votre espace personnel en ligne. La première ouverture nécessite Internet.";
  if (cloud) {
    cloud.canRefresh = () => activeUser && !draggedTaskId && !$("dialog[open]");
    cloud.onUpdate = renderWorkspace;
  }
  $("#cloud-logout").onclick = () => cloud.logout();
  $("#reload-sync").onclick = () => location.reload();
  $("#resolve-sync").onclick = () => {
    cloud.recover();
    $("#reload-sync").hidden = false;
  };
  $("#recover-sync").onclick = () => {
    if (cloud.recover()) initializeUserData(activeUser);
  };
  openCloud();
} else if (window.tempoConfig && !restoreActiveUser()) showWelcome();
else if (!window.tempoConfig) {
  $("#open-signin").disabled = true;
  $("#welcome-greeting").textContent = "Configuration indisponible. Rechargez la page.";
}

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Tempo n’a pas pu être préparée pour une utilisation hors ligne.", error);
    });
  });
}
