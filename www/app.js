// Browser testing par empty ('') rahega.
// Phone APK banane se pehle yahan apna PythonAnywhere ya PC ka local IP URL daal dena:
// e.g. 'https://yourname.pythonanywhere.com'
const API_BASE = "https://abhi11.pythonanywhere.com";

let allDoctors = [];
let selectedSpecialty = "All";
let currentUser = JSON.parse(localStorage.getItem("medibook_user") || "null");
let authMode = "patient";
let bookingDoctor = null;
let selectedSlot = "";
let selectedVisitType = "In-person";

document.addEventListener("DOMContentLoaded", () => {
  const today = new Date().toISOString().split("T")[0];
  document.getElementById("bookingDate").value = today;
  document.getElementById("bookingDate").min = today;

  renderHeaderAuth();
  renderAccountTab();
  loadDoctors();
});

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 2800);
}

function escapeHtml(text) {
  return String(text || "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-view").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.remove("active"));

  document.getElementById(`tab-${tabName}`).classList.add("active");
  const navBtn = document.querySelector(`.nav-item[data-tab="${tabName}"]`);
  if (navBtn) navBtn.classList.add("active");

  if (tabName === "appointments") loadAppointments();
  if (tabName === "account") renderAccountTab();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function runHomeSearch() {
  const q = document.getElementById("homeSearchInput").value.trim();
  document.getElementById("doctorSearchInput").value = q;
  switchTab("doctors");
  loadDoctors();
}

function selectSpecialty(spec, btn) {
  selectedSpecialty = spec;
  document.querySelectorAll("#specialtyChips .chip").forEach((c) => c.classList.remove("active"));
  btn.classList.add("active");
  loadDoctors();
}

async function loadDoctors() {
  const q = document.getElementById("doctorSearchInput").value.trim();
  const params = new URLSearchParams();
  if (q) params.append("q", q);
  if (selectedSpecialty && selectedSpecialty !== "All") params.append("specialty", selectedSpecialty);

  try {
    const res = await fetch(`${API_BASE}/api/doctors?${params.toString()}`);
    const data = await res.json();
    allDoctors = data.doctors || [];

    renderDoctorCards("allDoctorsList", allDoctors);
    if (!q && selectedSpecialty === "All") {
      renderDoctorCards("homeDoctorsList", allDoctors.slice(0, 3));
    }
  } catch (err) {
    showToast("Server connect nahi hua. Backend run karo.");
  }
}

function renderDoctorCards(containerId, list) {
  const el = document.getElementById(containerId);
  if (!list.length) {
    el.innerHTML = `<div class="info-card"><p class="muted">No doctors found for this search.</p></div>`;
    return;
  }

  el.innerHTML = list.map((d) => `
    <div class="doctor-card">
      <div class="doc-top">
        <div class="doc-avatar">${escapeHtml(d.initials)}</div>
        <div>
          <div class="doc-name">${escapeHtml(d.name)}</div>
          <div class="doc-spec">${escapeHtml(d.specialty)}</div>
          <div class="doc-meta">${escapeHtml(d.experience)} • ${escapeHtml(d.clinic)} • ★ ${d.rating}</div>
        </div>
      </div>
      <div class="doc-bottom">
        <div class="doc-fee">₹${d.fee} <span>/ visit</span></div>
        <div class="doc-actions">
          <button class="btn-outline-sm" onclick="openProfile(${d.id})">View profile</button>
          <button class="btn-teal-sm" onclick="openBooking(${d.id})">Book now</button>
        </div>
      </div>
    </div>
  `).join("");
}

function startQuickBook() {
  if (allDoctors.length) openBooking(allDoctors[0].id);
  else switchTab("doctors");
}

function openProfile(doctorId) {
  const doc = allDoctors.find((d) => d.id === doctorId);
  if (!doc) return;

  document.getElementById("profileModalBody").innerHTML = `
    <div class="doc-top">
      <div class="doc-avatar">${escapeHtml(doc.initials)}</div>
      <div>
        <div class="doc-name">${escapeHtml(doc.name)}</div>
        <div class="doc-spec">${escapeHtml(doc.specialty)}</div>
        <div class="doc-meta">${escapeHtml(doc.experience)} • ★ ${doc.rating}</div>
      </div>
    </div>
    <p class="muted" style="margin: 10px 0;"><strong>Clinic:</strong> ${escapeHtml(doc.clinic)}</p>
    <p class="muted" style="line-height: 1.5;">${escapeHtml(doc.bio)}</p>
    <p style="margin-top: 12px; font-weight: 700;">Consultation Fee: ₹${doc.fee} / visit</p>
    <button class="btn-teal full" onclick="closeModal('profileModal'); openBooking(${doc.id});">Book Appointment</button>
  `;
  document.getElementById("profileModal").classList.remove("hidden");
}

function openBooking(doctorId) {
  if (!currentUser) {
    showToast("Booking ke liye pehle Patient Login karo.");
    openAuthModal("patient");
    return;
  }
  if (currentUser.role !== "patient") {
    showToast("Doctor account se booking nahi hoti. Patient login karo.");
    return;
  }

  bookingDoctor = allDoctors.find((d) => d.id === doctorId);
  if (!bookingDoctor) return;

  selectedSlot = "";
  document.getElementById("bookingNotes").value = "";
  document.getElementById("bookingDoctorSummary").innerHTML = `
    <strong>${escapeHtml(bookingDoctor.name)}</strong> (${escapeHtml(bookingDoctor.specialty)})<br/>
    ${escapeHtml(bookingDoctor.clinic)} • ₹${bookingDoctor.fee} / visit
  `;

  document.getElementById("bookingModal").classList.remove("hidden");
  loadRealTimeSlots();
}

function selectVisitType(type, btn) {
  selectedVisitType = type;
  document.querySelectorAll(".visit-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
}

async function loadRealTimeSlots() {
  if (!bookingDoctor) return;
  const dateVal = document.getElementById("bookingDate").value;
  const grid = document.getElementById("slotsGrid");
  grid.innerHTML = `<p class="muted">Loading slots...</p>`;
  selectedSlot = "";

  try {
    const res = await fetch(`${API_BASE}/api/doctors/${bookingDoctor.id}/slots?date=${dateVal}`);
    const data = await res.json();
    grid.innerHTML = (data.slots || []).map((s) => `
      <button class="slot-btn" ${s.available ? "" : "disabled"} onclick="pickSlot('${s.time}', this)">
        ${s.time}
      </button>
    `).join("");
  } catch (err) {
    grid.innerHTML = `<p class="muted">Could not load slots.</p>`;
  }
}

function pickSlot(time, btn) {
  selectedSlot = time;
  document.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("selected"));
  btn.classList.add("selected");
}

async function confirmBooking() {
  if (!selectedSlot) {
    showToast("Please select a time slot.");
    return;
  }

  const payload = {
    patient_id: currentUser.id,
    patient_name: currentUser.name,
    doctor_id: bookingDoctor.id,
    date: document.getElementById("bookingDate").value,
    time_slot: selectedSlot,
    visit_type: selectedVisitType,
    notes: document.getElementById("bookingNotes").value.trim()
  };

  try {
    const res = await fetch(`${API_BASE}/api/appointments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Booking failed.");
      loadRealTimeSlots();
      return;
    }

    closeModal("bookingModal");
    showToast("Appointment booked successfully!");
    switchTab("appointments");
  } catch (err) {
    showToast("Network error while booking.");
  }
}

async function loadAppointments() {
  const container = document.getElementById("appointmentsContainer");
  const heading = document.getElementById("appointmentsHeading");

  if (!currentUser) {
    heading.textContent = "My Appointments";
    container.innerHTML = `
      <div class="info-card">
        <p class="muted">Sign in to view or manage appointments.</p>
        <button class="btn-teal" style="margin-top:12px;" onclick="openAuthModal('patient')">Patient Login</button>
        <button class="btn-outline" style="margin-top:12px; margin-left:8px;" onclick="openAuthModal('doctor')">Doctor Login</button>
      </div>
    `;
    return;
  }

  heading.textContent = currentUser.role === "doctor" ? "Patient Schedule" : "My Appointments";
  const params = new URLSearchParams({
    user_id: currentUser.id,
    role: currentUser.role,
    doctor_id: currentUser.doctor_id || ""
  });

  try {
    const res = await fetch(`${API_BASE}/api/appointments?${params.toString()}`);
    const data = await res.json();
    const list = data.appointments || [];

    if (!list.length) {
      container.innerHTML = `<div class="info-card"><p class="muted">No appointments yet.</p></div>`;
      return;
    }

    container.innerHTML = list.map((a) => `
      <div class="appt-card">
        <div class="section-head" style="margin-bottom:6px;">
          <strong>${currentUser.role === "doctor" ? escapeHtml(a.patient_name) : escapeHtml(a.doctor_name)}</strong>
          <span class="status-badge status-${a.status}">${a.status}</span>
        </div>
        <p class="muted">${escapeHtml(a.specialty)} • ${escapeHtml(a.clinic)}</p>
        <p class="muted">${escapeHtml(a.date)} at ${escapeHtml(a.time_slot)} • <strong>${escapeHtml(a.visit_type)}</strong></p>
        <p class="muted">Fee: ₹${a.fee}</p>
        ${a.notes ? `<p class="muted">Notes: ${escapeHtml(a.notes)}</p>` : ""}
        <div style="margin-top: 10px; display:flex; gap:8px;">
          ${a.status === "Confirmed" ? `<button class="btn-outline-sm" onclick="updateStatus(${a.id}, 'Cancelled')">Cancel</button>` : ""}
          ${currentUser.role === "doctor" && a.status === "Confirmed" ? `<button class="btn-teal-sm" onclick="updateStatus(${a.id}, 'Completed')">Mark Done</button>` : ""}
        </div>
      </div>
    `).join("");
  } catch (err) {
    container.innerHTML = `<div class="info-card"><p class="muted">Failed to load appointments.</p></div>`;
  }
}

async function updateStatus(apptId, status) {
  await fetch(`${API_BASE}/api/appointments/${apptId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
  showToast(`Appointment marked ${status}.`);
  loadAppointments();
}

/* Auth */
function openAuthModal(mode) {
  setAuthMode(mode || "patient");
  document.getElementById("authModal").classList.remove("hidden");
}

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".auth-tab").forEach((b) => b.classList.remove("active"));
  document.getElementById("signupOnlyFields").classList.toggle("hidden", mode !== "signup");

  if (mode === "patient") {
    document.getElementById("tabBtnPatient").classList.add("active");
    document.getElementById("authTitle").textContent = "Patient Login";
    document.getElementById("authSubmitBtn").textContent = "Patient Login";
    document.getElementById("demoHint").textContent = "Demo Patient: patient@medibook.com / 123456";
  } else if (mode === "doctor") {
    document.getElementById("tabBtnDoctor").classList.add("active");
    document.getElementById("authTitle").textContent = "Doctor Login";
    document.getElementById("authSubmitBtn").textContent = "Doctor Login";
    document.getElementById("demoHint").textContent = "Demo Doctor: doctor@medibook.com / 123456";
  } else {
    document.getElementById("tabBtnSignup").classList.add("active");
    document.getElementById("authTitle").textContent = "Create Patient Account";
    document.getElementById("authSubmitBtn").textContent = "Sign Up";
    document.getElementById("demoHint").textContent = "Create a free account to book appointments.";
  }
}

async function submitAuth() {
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  const url = authMode === "signup" ? `${API_BASE}/api/auth/signup` : `${API_BASE}/api/auth/login`;
  const payload = authMode === "signup"
    ? {
        name: document.getElementById("authName").value.trim(),
        phone: document.getElementById("authPhone").value.trim(),
        email,
        password
      }
    : { email, password, role: authMode };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Authentication failed.");
      return;
    }

    currentUser = data.user;
    localStorage.setItem("medibook_user", JSON.stringify(currentUser));
    closeModal("authModal");
    renderHeaderAuth();
    renderAccountTab();
    showToast(`Welcome, ${currentUser.name}!`);
  } catch (err) {
    showToast("Backend server not reachable.");
  }
}

function logout() {
  currentUser = null;
  localStorage.removeItem("medibook_user");
  renderHeaderAuth();
  renderAccountTab();
  showToast("Logged out.");
}

function renderHeaderAuth() {
  const area = document.getElementById("headerAuthArea");
  if (currentUser) {
    area.innerHTML = `<button class="btn-outline-sm" onclick="switchTab('account')">${escapeHtml(currentUser.name.split(" ")[0])}</button>`;
  } else {
    area.innerHTML = `<button class="btn-teal-sm" onclick="openAuthModal('patient')">Sign In</button>`;
  }
}

function renderAccountTab() {
  const card = document.getElementById("accountCard");
  if (!currentUser) {
    card.innerHTML = `
      <h3>Welcome to MediBook</h3>
      <p class="muted">Log in as a patient to book appointments, or as a doctor to manage visits.</p>
      <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
        <button class="btn-teal-sm" onclick="openAuthModal('patient')">Patient Login</button>
        <button class="btn-outline-sm" onclick="openAuthModal('doctor')">Doctor Login</button>
        <button class="btn-outline-sm" onclick="openAuthModal('signup')">Sign Up</button>
      </div>
    `;
  } else {
    card.innerHTML = `
      <h3>${escapeHtml(currentUser.name)}</h3>
      <p class="muted">${escapeHtml(currentUser.email)}</p>
      <p class="muted">Role: <strong style="text-transform:capitalize;">${escapeHtml(currentUser.role)}</strong></p>
      <button class="btn-outline-sm" style="margin-top:14px;" onclick="logout()">Logout</button>
    `;
  }
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}