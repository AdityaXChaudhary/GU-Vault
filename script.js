// ==========================================
// 1. SUPABASE CONFIGURATION (GU VAULT)
// ==========================================
const SUPABASE_URL = "https://pjhmznuifdhbvgwfpqry.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_7OCnXhxqs8BzXIxCV7E_0w_EneVq-QO";

// Admin Email (Can delete ANY note on GU Vault)
const ADMIN_EMAIL = "adityachaudharyy.in@gmail.com";

const ALLOWED_EXTENSIONS = ["pdf", "ppt", "pptx", "doc", "docx"];
const MAX_FILE_SIZE_MB = 25;

let currentUser = null;
let accessToken = null;
let allNotes = [];
let activeFormatFilter = "ALL";
let activeSemesterFilter = "ALL";
let searchQuery = "";
let authMode = "login";

// ==========================================
// 2. STARTUP
// ==========================================
(function init() {
    const savedSession = localStorage.getItem("guvault_session");
    if (savedSession) {
        try {
            const parsed = JSON.parse(savedSession);
            currentUser = parsed.user || null;
            accessToken = parsed.access_token || null;
        } catch (e) {
            localStorage.removeItem("guvault_session");
        }
    }
    updateAuthNavbar();
    fetchNotes();
})();

function isAdminUser() {
    if (!currentUser || !currentUser.email) return false;
    return currentUser.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

// ==========================================
// 3. AUTHENTICATION (SIGN UP / LOGIN / LOGOUT)
// ==========================================
function switchAuthTab(mode) {
    authMode = mode;
    const tabLogin = document.getElementById("tabLogin");
    const tabSignup = document.getElementById("tabSignup");
    const nameGroup = document.getElementById("nameGroup");
    const authTitle = document.getElementById("authTitle");
    const authSubmitBtn = document.getElementById("authSubmitBtn");

    if (mode === "signup") {
        tabSignup.classList.add("active");
        tabLogin.classList.remove("active");
        nameGroup.classList.remove("hidden");
        authTitle.textContent = "Join GU Vault";
        authSubmitBtn.textContent = "Create GU Vault Account";
    } else {
        tabLogin.classList.add("active");
        tabSignup.classList.remove("active");
        nameGroup.classList.add("hidden");
        authTitle.textContent = "GU Vault Sign In";
        authSubmitBtn.textContent = "Login to GU Vault";
    }
}

async function handleAuthSubmit(e) {
    e.preventDefault();

    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;
    const fullName = document.getElementById("authName").value.trim();
    const btn = document.getElementById("authSubmitBtn");

    btn.disabled = true;
    btn.textContent = "Processing...";

    try {
        if (authMode === "signup") {
            if (!fullName) {
                throw new Error("Please enter your full name so it appears on your GU Vault uploads.");
            }

            const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": SUPABASE_ANON_KEY
                },
                body: JSON.stringify({
                    email: email,
                    password: password,
                    data: { full_name: fullName }
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.msg || data.error_description || data.message || "Sign up failed");
            }

            if (data.access_token && data.user) {
                currentUser = data.user;
                accessToken = data.access_token;
                localStorage.setItem("guvault_session", JSON.stringify({ user: currentUser, access_token: accessToken }));
                updateAuthNavbar();
                renderNotes();
                showToast(`Welcome to GU Vault, ${fullName}!`, "fa-circle-check", "toast-success");
            } else {
                alert("Account created! Go to Supabase -> Authentication -> Providers -> Email and turn OFF 'Confirm email', then log in.");
            }
        } else {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": SUPABASE_ANON_KEY
                },
                body: JSON.stringify({
                    email: email,
                    password: password
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error_description || data.msg || data.message || "Invalid email or password");
            }

            currentUser = data.user;
            accessToken = data.access_token;
            localStorage.setItem("guvault_session", JSON.stringify({ user: currentUser, access_token: accessToken }));
            updateAuthNavbar();
            renderNotes();
            showToast(isAdminUser() ? "Signed in as GU Vault Admin!" : "Signed in to GU Vault!", "fa-circle-check", "toast-success");
        }

        document.getElementById("authForm").reset();
        document.getElementById("authModal").classList.add("hidden");
    } catch (err) {
        alert("Auth Error: " + err.message);
        showToast(err.message, "fa-circle-exclamation", "toast-error");
    } finally {
        btn.disabled = false;
        btn.textContent = authMode === "signup" ? "Create GU Vault Account" : "Login to GU Vault";
    }
}

function handleLogout() {
    currentUser = null;
    accessToken = null;
    localStorage.removeItem("guvault_session");
    updateAuthNavbar();
    renderNotes();
    showToast("Logged out of GU Vault", "fa-right-from-bracket", "toast-info");
}

function getUserDisplayName(user) {
    if (!user) return "Anonymous";
    return (user.user_metadata && user.user_metadata.full_name)
        ? user.user_metadata.full_name
        : user.email.split("@")[0];
}

function updateAuthNavbar() {
    const loggedOutNav = document.getElementById("loggedOutNav");
    const loggedInNav = document.getElementById("loggedInNav");
    const userNameDisplay = document.getElementById("userNameDisplay");
    const userAvatar = document.getElementById("userAvatar");
    const uploadingAsLabel = document.getElementById("uploadingAsLabel");

    if (currentUser && accessToken) {
        const displayName = getUserDisplayName(currentUser);
        loggedOutNav.classList.add("hidden");
        loggedInNav.classList.remove("hidden");

        if (isAdminUser()) {
            userNameDisplay.innerHTML = `${escapeHTML(displayName)} <span class="admin-badge">Admin</span>`;
        } else {
            userNameDisplay.textContent = displayName;
        }

        userAvatar.textContent = displayName.charAt(0).toUpperCase();
        if (uploadingAsLabel) uploadingAsLabel.textContent = displayName;
    } else {
        loggedOutNav.classList.remove("hidden");
        loggedInNav.classList.add("hidden");
    }
}

// ==========================================
// 4. UPLOAD & STRICT FORMAT VALIDATION
// ==========================================
function handleOpenUpload() {
    if (!currentUser || !accessToken) {
        document.getElementById("authModal").classList.remove("hidden");
        showToast("Please sign up or login first to upload to GU Vault.", "fa-lock", "toast-info");
        return;
    }
    updateAuthNavbar();
    document.getElementById("uploadModal").classList.remove("hidden");
}

function closeUploadModal() {
    document.getElementById("uploadModal").classList.add("hidden");
    document.getElementById("uploadForm").reset();
    document.getElementById("fileErrorMsg").classList.add("hidden");
    document.getElementById("selectedFileText").textContent = "Click to browse or drag & drop your file here";
}

function validateFile(file) {
    if (!file) return { valid: false, message: "Please select a file." };

    const ext = file.name.split(".").pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
        return {
            valid: false,
            message: `Invalid file type (.${ext}). Only PDF, PPT, PPTX, DOC, and DOCX are allowed.`
        };
    }

    const sizeMB = file.size / (1024 * 1024);
    if (sizeMB > MAX_FILE_SIZE_MB) {
        return {
            valid: false,
            message: `File is too large (${sizeMB.toFixed(1)} MB). Max limit is ${MAX_FILE_SIZE_MB} MB.`
        };
    }

    return { valid: true, ext: ext.toUpperCase(), sizeFormatted: `${sizeMB.toFixed(2)} MB` };
}

function handleFileChange(input) {
    const file = input.files && input.files[0];
    const fileErrorMsg = document.getElementById("fileErrorMsg");
    const selectedFileText = document.getElementById("selectedFileText");

    if (!file) return;
    const check = validateFile(file);
    if (!check.valid) {
        fileErrorMsg.querySelector("span").textContent = check.message;
        fileErrorMsg.classList.remove("hidden");
        input.value = "";
        selectedFileText.textContent = "Click to browse or drag & drop your file here";
    } else {
        fileErrorMsg.classList.add("hidden");
        selectedFileText.innerHTML = `<span class="file-selected-name">${escapeHTML(file.name)}</span> (${check.sizeFormatted})`;
    }
}

async function handleUploadSubmit(e) {
    e.preventDefault();

    if (!currentUser || !accessToken) {
        alert("Please log in first.");
        return;
    }

    const fileInput = document.getElementById("fileInput");
    const file = fileInput.files && fileInput.files[0];
    const validation = validateFile(file);

    if (!validation.valid) {
        const fileErrorMsg = document.getElementById("fileErrorMsg");
        fileErrorMsg.querySelector("span").textContent = validation.message;
        fileErrorMsg.classList.remove("hidden");
        return;
    }

    const title = document.getElementById("noteTitle").value.trim();
    const subject = document.getElementById("noteSubject").value.trim();
    const semester = parseInt(document.getElementById("noteSemester").value, 10) || 1;
    const description = document.getElementById("noteDesc").value.trim();
    const authorName = getUserDisplayName(currentUser);
    const btn = document.getElementById("submitUploadBtn");

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Uploading to GU Vault...`;

    try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${currentUser.id}/${Date.now()}_${safeName}`;

        const storageRes = await fetch(`${SUPABASE_URL}/storage/v1/object/notes-files/${storagePath}`, {
            method: "POST",
            headers: {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": `Bearer ${accessToken}`,
                "Content-Type": file.type || "application/octet-stream"
            },
            body: file
        });

        if (!storageRes.ok) {
            const errData = await storageRes.json();
            throw new Error(errData.message || errData.error || "Storage upload failed");
        }

        const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/notes-files/${storagePath}`;

        const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/notes`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": `Bearer ${accessToken}`,
                "Prefer": "return=minimal"
            },
            body: JSON.stringify({
                title: title,
                subject: subject,
                semester: semester,
                description: description,
                file_name: file.name,
                file_ext: validation.ext,
                file_size: validation.sizeFormatted,
                file_url: publicUrl,
                author_id: currentUser.id,
                author_name: authorName,
                downloads: 0
            })
        });

        if (!dbRes.ok) {
            const dbErr = await dbRes.json();
            throw new Error(dbErr.message || "Database insert failed");
        }

        showToast("Published to GU Vault!", "fa-circle-check", "toast-success");
        closeUploadModal();
        await fetchNotes();
    } catch (err) {
        alert("Upload Error: " + err.message);
        showToast("Upload failed: " + err.message, "fa-circle-exclamation", "toast-error");
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-upload"></i> <span>Publish to GU Vault</span>`;
    }
}

// ==========================================
// 5. DELETE NOTE (ADMIN = ALL | USER = OWN ONLY)
// ==========================================
async function deleteNote(noteId, btnEl) {
    if (!currentUser || !accessToken) {
        showToast("Please log in first.", "fa-lock", "toast-error");
        return;
    }

    const note = allNotes.find((n) => n.id === noteId);
    if (!note) return;

    const canDelete = isAdminUser() || (note.author_id && note.author_id === currentUser.id);
    if (!canDelete) {
        showToast("Permission denied: You can only delete your own uploads.", "fa-ban", "toast-error");
        return;
    }

    const confirmMsg = isAdminUser() && note.author_id !== currentUser.id
        ? `[Admin Action] Permanently delete "${note.title}" uploaded by ${note.author_name}?`
        : `Permanently delete your note "${note.title}"?`;

    if (!confirm(confirmMsg)) return;

    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
    }

    try {
        // 1. Delete database row (enforced by Supabase RLS)
        const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/notes?id=eq.${noteId}`, {
            method: "DELETE",
            headers: {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": `Bearer ${accessToken}`
            }
        });

        if (!dbRes.ok) {
            const errData = await dbRes.json();
            throw new Error(errData.message || "Failed to delete note from database.");
        }

        // 2. Also remove the file from Supabase Storage bucket
        if (note.file_url && note.file_url.includes("/notes-files/")) {
            const storagePath = note.file_url.split("/notes-files/")[1];
            if (storagePath) {
                await fetch(`${SUPABASE_URL}/storage/v1/object/notes-files/${storagePath}`, {
                    method: "DELETE",
                    headers: {
                        "apikey": SUPABASE_ANON_KEY,
                        "Authorization": `Bearer ${accessToken}`
                    }
                });
            }
        }

        // 3. Remove from local array and update UI immediately
        allNotes = allNotes.filter((n) => n.id !== noteId);
        updateHeroStats();
        renderNotes();
        showToast("Note deleted from GU Vault.", "fa-trash-can", "toast-info");
    } catch (err) {
        alert("Delete Error: " + err.message);
        showToast("Delete failed: " + err.message, "fa-circle-exclamation", "toast-error");
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = `<i class="fa-solid fa-trash-can"></i>`;
        }
    }
}

// ==========================================
// 6. FETCH, FILTER (FORMAT + SEMESTER + SEARCH) & RENDER
// ==========================================
async function fetchNotes() {
    const loadingState = document.getElementById("loadingState");
    const notesContainer = document.getElementById("notesContainer");

    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/notes?select=*&order=created_at.desc`, {
            headers: {
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
            }
        });

        const data = await res.json();
        allNotes = Array.isArray(data) ? data : [];
    } catch (err) {
        console.error("Fetch notes error:", err);
        allNotes = [];
    }

    loadingState.classList.add("hidden");
    notesContainer.classList.remove("hidden");
    updateHeroStats();
    renderNotes();
}

function updateHeroStats() {
    const filesStat = document.getElementById("totalFilesStat");
    const authorsStat = document.getElementById("totalAuthorsStat");
    const downloadsStat = document.getElementById("totalDownloadsStat");

    const uniqueAuthors = new Set(allNotes.map((n) => (n.author_name || "").trim().toLowerCase()).filter(Boolean));
    const totalDownloads = allNotes.reduce((sum, n) => sum + (Number(n.downloads) || 0), 0);

    if (filesStat) filesStat.textContent = allNotes.length;
    if (authorsStat) authorsStat.textContent = uniqueAuthors.size;
    if (downloadsStat) downloadsStat.textContent = totalDownloads;
}

function setFormatFilter(format, btnEl) {
    activeFormatFilter = format;
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    btnEl.classList.add("active");
    renderNotes();
}

function setSemesterFilter(semValue) {
    activeSemesterFilter = semValue;
    renderNotes();
}

function handleSearch(val) {
    searchQuery = val.toLowerCase().trim();
    renderNotes();
}

function resetAllFilters() {
    activeFormatFilter = "ALL";
    activeSemesterFilter = "ALL";
    searchQuery = "";

    document.querySelectorAll(".filter-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.format === "ALL");
    });

    const semSelect = document.getElementById("semesterFilter");
    if (semSelect) semSelect.value = "ALL";

    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.value = "";

    renderNotes();
}

function getFileBadgeAndIcon(ext) {
    const upper = (ext || "").toUpperCase();
    if (upper === "PDF") {
        return {
            icon: `<i class="fa-solid fa-file-pdf file-icon icon-pdf"></i>`,
            badgeClass: "badge-pdf"
        };
    }
    if (upper === "PPT" || upper === "PPTX") {
        return {
            icon: `<i class="fa-solid fa-file-powerpoint file-icon icon-ppt"></i>`,
            badgeClass: "badge-ppt"
        };
    }
    return {
        icon: `<i class="fa-solid fa-file-word file-icon icon-doc"></i>`,
        badgeClass: "badge-doc"
    };
}

function renderNotes() {
    const container = document.getElementById("notesContainer");
    const emptyState = document.getElementById("emptyState");
    const countBadge = document.getElementById("notesCountBadge");
    const resetBtn = document.getElementById("resetFiltersBtn");

    const hasActiveFilter = activeFormatFilter !== "ALL" || activeSemesterFilter !== "ALL" || searchQuery !== "";
    if (resetBtn) resetBtn.classList.toggle("hidden", !hasActiveFilter);

    const filtered = allNotes.filter((note) => {
        const ext = (note.file_ext || "").toUpperCase();
        const semNum = String(note.semester || 1);

        const matchesFormat =
            activeFormatFilter === "ALL" ||
            (activeFormatFilter === "PDF" && ext === "PDF") ||
            (activeFormatFilter === "PPT" && (ext === "PPT" || ext === "PPTX")) ||
            (activeFormatFilter === "DOC" && (ext === "DOC" || ext === "DOCX"));

        const matchesSemester =
            activeSemesterFilter === "ALL" || semNum === String(activeSemesterFilter);

        const semText = `sem ${semNum} semester ${semNum}`;
        const matchesSearch =
            !searchQuery ||
            (note.title || "").toLowerCase().includes(searchQuery) ||
            (note.subject || "").toLowerCase().includes(searchQuery) ||
            (note.author_name || "").toLowerCase().includes(searchQuery) ||
            semText.includes(searchQuery);

        return matchesFormat && matchesSemester && matchesSearch;
    });

    countBadge.textContent = filtered.length;
    container.innerHTML = "";

    if (filtered.length === 0) {
        container.classList.add("hidden");
        emptyState.classList.remove("hidden");
        return;
    }

    container.classList.remove("hidden");
    emptyState.classList.add("hidden");

    const adminLoggedIn = isAdminUser();

    filtered.forEach((note) => {
        const { icon, badgeClass } = getFileBadgeAndIcon(note.file_ext);
        const semLabel = `Sem ${note.semester || 1}`;
        const dateStr = new Date(note.created_at).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });

        // Show Delete button ONLY if current user is Admin OR owns this note
        const canDelete = Boolean(
            currentUser &&
            accessToken &&
            (adminLoggedIn || (note.author_id && note.author_id === currentUser.id))
        );

        const deleteBtnHTML = canDelete
            ? `<button type="button" onclick="deleteNote('${note.id}', this)" class="delete-btn" title="${adminLoggedIn && note.author_id !== currentUser.id ? "Admin Delete" : "Delete your note"}">
                   <i class="fa-solid fa-trash-can"></i>
               </button>`
            : "";

        const card = document.createElement("div");
        card.className = "glass-card note-card";

        card.innerHTML = `
            <div>
                <div class="note-card-top">
                    <div class="card-tags-left">
                        <span class="sem-tag">${escapeHTML(semLabel)}</span>
                        <span class="subject-tag">${escapeHTML(note.subject)}</span>
                    </div>
                    <span class="format-badge ${badgeClass}">${escapeHTML(note.file_ext)} • ${escapeHTML(note.file_size)}</span>
                </div>

                <div class="note-body">
                    ${icon}
                    <div>
                        <h4 class="note-title">${escapeHTML(note.title)}</h4>
                        ${note.description ? `<p class="note-desc">${escapeHTML(note.description)}</p>` : ""}
                    </div>
                </div>
            </div>

            <div class="note-footer">
                <div class="author-info">
                    <div class="author-avatar">
                        ${escapeHTML(note.author_name).charAt(0).toUpperCase()}
                    </div>
                    <div class="author-meta">
                        <p class="author-name" title="Uploaded by ${escapeHTML(note.author_name)}">
                            ${escapeHTML(note.author_name)}
                        </p>
                        <p class="note-stats">${dateStr} • <span id="dl-${note.id}">${note.downloads || 0}</span> downloads</p>
                    </div>
                </div>

                <div class="card-actions-group">
                    ${deleteBtnHTML}
                    <button type="button" onclick="downloadNote('${note.id}', '${escapeHTML(note.file_url)}', '${escapeHTML(note.file_name)}')" class="download-btn">
                        <i class="fa-solid fa-download"></i>
                        <span>Download</span>
                    </button>
                </div>
            </div>
        `;
        container.appendChild(card);
    });
}

// ==========================================
// 7. DOWNLOAD FOR ALL USERS
// ==========================================
async function downloadNote(noteId, fileUrl, fileName) {
    try {
        showToast(`Downloading ${fileName}...`, "fa-download", "toast-info");

        const response = await fetch(fileUrl);
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(blobUrl);

        const note = allNotes.find((n) => n.id === noteId);
        if (note) {
            note.downloads = (note.downloads || 0) + 1;
            const counterEl = document.getElementById(`dl-${noteId}`);
            if (counterEl) counterEl.textContent = note.downloads;
            updateHeroStats();

            await fetch(`${SUPABASE_URL}/rest/v1/notes?id=eq.${noteId}`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": SUPABASE_ANON_KEY,
                    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
                },
                body: JSON.stringify({ downloads: note.downloads })
            });
        }
    } catch (err) {
        window.open(fileUrl, "_blank");
    }
}

// ==========================================
// 8. CLIPBOARD-SAFE HTML ESCAPE & TOAST
// ==========================================
function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = String(str || "");
    const q = String.fromCharCode(38) + "quot;";
    return div.innerHTML.split('"').join(q);
}

function showToast(message, iconClass, colorClass) {
    const toast = document.getElementById("toast");
    const toastMsg = document.getElementById("toastMsg");
    const toastIcon = document.getElementById("toastIcon");

    if (!toast || !toastMsg || !toastIcon) return;

    toastMsg.textContent = message;
    toastIcon.className = `fa-solid ${iconClass} ${colorClass}`;
    toast.classList.add("show");

    setTimeout(() => {
        toast.classList.remove("show");
    }, 3200);
}
