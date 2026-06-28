const TOKEN_KEY = "resume-tracker-token";

const statusOrder = ["Wishlist", "Applied", "Interview", "Offer", "Rejected"];
const priorityRank = { High: 1, Medium: 2, Low: 3 };

const authView = document.querySelector("#authView");
const appView = document.querySelector("#appView");
const authForm = document.querySelector("#authForm");
const authName = document.querySelector("#authName");
const authEmail = document.querySelector("#authEmail");
const authPassword = document.querySelector("#authPassword");
const authError = document.querySelector("#authError");
const authSubmit = document.querySelector("#authSubmit");
const authToggle = document.querySelector("#authToggle");
const nameField = document.querySelector("#nameField");
const accountLabel = document.querySelector("#accountLabel");
const logoutButton = document.querySelector("#logoutButton");

const form = document.querySelector("#applicationForm");
const applicationId = document.querySelector("#applicationId");
const applicationsBody = document.querySelector("#applicationsBody");
const emptyState = document.querySelector("#emptyState");
const statsGrid = document.querySelector("#statsGrid");
const searchInput = document.querySelector("#searchInput");
const statusFilter = document.querySelector("#statusFilter");
const sortSelect = document.querySelector("#sortSelect");
const resetButton = document.querySelector("#resetButton");
const seedButton = document.querySelector("#seedButton");
const exportButton = document.querySelector("#exportButton");

let applications = [];
let currentUser = null;
let authMode = "register";

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}),
      ...(options.headers || {})
    }
  });

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Something went wrong");
  }
  return payload;
}

function showAuth(error = "") {
  authView.hidden = false;
  appView.hidden = true;
  authError.textContent = error;
}

function showApp() {
  authView.hidden = true;
  appView.hidden = false;
  accountLabel.textContent = currentUser ? currentUser.email : "";
}

function setAuthMode(mode) {
  authMode = mode;
  const isRegister = authMode === "register";
  nameField.hidden = !isRegister;
  authName.required = isRegister;
  authSubmit.textContent = isRegister ? "Create account" : "Log in";
  authToggle.textContent = isRegister ? "Log in" : "Create account";
  authError.textContent = "";
}

async function bootstrap() {
  const token = getToken();
  if (!token) {
    showAuth();
    return;
  }

  try {
    const payload = await api("/api/me");
    currentUser = payload.user;
    showApp();
    await loadApplications();
  } catch {
    clearToken();
    showAuth("Session expired. Please log in again.");
  }
}

async function loadApplications() {
  const payload = await api("/api/applications");
  applications = payload.applications;
  resetForm();
  renderApplications();
}

function getFormData() {
  const data = new FormData(form);
  return {
    id: applicationId.value,
    company: data.get("company").trim(),
    role: data.get("role").trim(),
    status: data.get("status"),
    priority: data.get("priority"),
    date: data.get("date"),
    deadline: data.get("deadline"),
    location: data.get("location").trim(),
    link: data.get("link").trim(),
    contact: data.get("contact").trim(),
    notes: data.get("notes").trim()
  };
}

function setFormData(application) {
  applicationId.value = application.id;
  form.company.value = application.company;
  form.role.value = application.role;
  form.status.value = application.status;
  form.priority.value = application.priority;
  form.date.value = application.date;
  form.deadline.value = application.deadline;
  form.location.value = application.location;
  form.link.value = application.link;
  form.contact.value = application.contact;
  form.notes.value = application.notes;
  document.querySelector("#formTitle").textContent = "Edit application";
  form.company.focus();
}

function resetForm() {
  form.reset();
  applicationId.value = "";
  form.date.valueAsDate = new Date();
  document.querySelector("#formTitle").textContent = "New application";
}

function getVisibleApplications() {
  const query = searchInput.value.trim().toLowerCase();
  const selectedStatus = statusFilter.value;

  return applications
    .filter((application) => {
      const fields = [
        application.company,
        application.role,
        application.location,
        application.contact,
        application.notes
      ].join(" ").toLowerCase();

      return (!query || fields.includes(query)) && (selectedStatus === "All" || application.status === selectedStatus);
    })
    .sort((a, b) => {
      if (sortSelect.value === "deadline") {
        return (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31");
      }

      if (sortSelect.value === "company") {
        return a.company.localeCompare(b.company);
      }

      if (sortSelect.value === "priority") {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }

      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

function renderStats() {
  const counts = Object.fromEntries(statusOrder.map((status) => [status, 0]));
  applications.forEach((application) => {
    counts[application.status] += 1;
  });

  statsGrid.innerHTML = [
    ["Total", applications.length],
    ...statusOrder.map((status) => [status, counts[status]])
  ]
    .map(([label, count]) => `
      <article class="stat">
        <span>${label}</span>
        <strong>${count}</strong>
      </article>
    `)
    .join("");
}

function renderApplications() {
  const visible = getVisibleApplications();

  applicationsBody.innerHTML = visible
    .map((application) => {
      const link = application.link
        ? `<a href="${escapeAttribute(application.link)}" target="_blank" rel="noreferrer">Open posting</a>`
        : `<span class="muted">${escapeHtml(application.location || "No location")}</span>`;

      return `
        <tr>
          <td class="company-cell">
            <strong>${escapeHtml(application.company)}</strong>
            ${link}
          </td>
          <td>
            <strong>${escapeHtml(application.role)}</strong>
            <div class="muted">${escapeHtml(application.notes || application.location || "")}</div>
          </td>
          <td><span class="pill status-${application.status}">${application.status}</span></td>
          <td><span class="priority-${application.priority.toLowerCase()}">${application.priority}</span></td>
          <td>${formatDate(application.deadline) || '<span class="muted">None</span>'}</td>
          <td>${escapeHtml(application.contact || "None")}</td>
          <td>
            <div class="row-actions">
              <button class="icon-button" type="button" title="Edit" aria-label="Edit ${escapeAttribute(application.company)}" data-action="edit" data-id="${application.id}">Edit</button>
              <button class="icon-button" type="button" title="Delete" aria-label="Delete ${escapeAttribute(application.company)}" data-action="delete" data-id="${application.id}">Del</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  emptyState.hidden = visible.length > 0;
  renderStats();
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${value}T00:00:00`)
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function exportCsv() {
  const headers = ["Company", "Role", "Status", "Priority", "Date", "Deadline", "Location", "Link", "Contact", "Notes"];
  const rows = applications.map((application) => [
    application.company,
    application.role,
    application.status,
    application.priority,
    application.date,
    application.deadline,
    application.location,
    application.link,
    application.contact,
    application.notes
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell || "").replaceAll('"', '""')}"`).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "resume-tracker.csv";
  link.click();
  URL.revokeObjectURL(url);
}

async function loadSamples() {
  if (applications.length > 0 && !confirm("Replace current applications with sample data?")) return;

  const samples = [
    {
      company: "Northstar Robotics",
      role: "Software Engineering Intern",
      status: "Interview",
      priority: "High",
      date: "2026-06-10",
      deadline: "2026-07-02",
      location: "Seattle, WA",
      link: "https://example.com/northstar",
      contact: "Maya Chen",
      notes: "Technical screen scheduled."
    },
    {
      company: "Civic Labs",
      role: "Full Stack Intern",
      status: "Applied",
      priority: "Medium",
      date: "2026-06-18",
      deadline: "2026-07-15",
      location: "Remote",
      link: "",
      contact: "Campus referral",
      notes: "Resume and transcript sent."
    },
    {
      company: "Atlas Bio",
      role: "Data Engineering Intern",
      status: "Wishlist",
      priority: "Low",
      date: "2026-06-28",
      deadline: "",
      location: "Boston, MA",
      link: "https://example.com/atlas",
      contact: "",
      notes: "Tailor resume for Python and SQL."
    }
  ];

  const payload = await api("/api/applications", {
    method: "PUT",
    body: JSON.stringify({ applications: samples })
  });
  applications = payload.applications;
  resetForm();
  renderApplications();
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  authError.textContent = "";

  try {
    const path = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const payload = await api(path, {
      method: "POST",
      body: JSON.stringify({
        name: authName.value,
        email: authEmail.value,
        password: authPassword.value
      })
    });

    setToken(payload.token);
    currentUser = payload.user;
    authForm.reset();
    showApp();
    await loadApplications();
  } catch (error) {
    authError.textContent = error.message;
  }
});

authToggle.addEventListener("click", () => {
  setAuthMode(authMode === "register" ? "login" : "register");
});

logoutButton.addEventListener("click", () => {
  clearToken();
  currentUser = null;
  applications = [];
  renderApplications();
  showAuth();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const nextApplication = getFormData();
  const isEdit = Boolean(nextApplication.id);
  const path = isEdit ? `/api/applications/${encodeURIComponent(nextApplication.id)}` : "/api/applications";
  const method = isEdit ? "PUT" : "POST";
  const payload = await api(path, {
    method,
    body: JSON.stringify(nextApplication)
  });

  if (isEdit) {
    applications = applications.map((application) =>
      application.id === payload.application.id ? payload.application : application
    );
  } else {
    applications.unshift(payload.application);
  }

  resetForm();
  renderApplications();
});

applicationsBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const application = applications.find((item) => item.id === button.dataset.id);
  if (!application) return;

  if (button.dataset.action === "edit") {
    setFormData(application);
  }

  if (button.dataset.action === "delete" && confirm(`Delete ${application.company}?`)) {
    await api(`/api/applications/${encodeURIComponent(application.id)}`, { method: "DELETE" });
    applications = applications.filter((item) => item.id !== application.id);
    renderApplications();
  }
});

[searchInput, statusFilter, sortSelect].forEach((control) => {
  control.addEventListener("input", renderApplications);
});

resetButton.addEventListener("click", resetForm);
seedButton.addEventListener("click", loadSamples);
exportButton.addEventListener("click", exportCsv);

setAuthMode("register");
bootstrap();
