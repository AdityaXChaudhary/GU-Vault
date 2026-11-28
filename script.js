// ==========================================
// 1. SUPABASE CONFIGURATION
// ==========================================
const SUPABASE_URL = "https://pjhmznuifdhbvgwfpqry.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_7OCnXhxqs8BzXIxCV7E_0w_EneVq-QO";

const ALLOWED_EXTENSIONS = ["pdf", "ppt", "pptx", "doc", "docx"];
const MAX_FILE_SIZE_MB = 25;

let currentUser = null;
let accessToken = null;
let allNotes = [];
let activeFormatFilter = "ALL";
let searchQuery = "";
let authMode = "login";

// ==========================================
// 2. STARTUP
// ==========================================
(function init() {
    const savedSession = localStorage.getItem("noteshare_session");
    if (savedSession) {
        try {
            const parsed = JSON.parse(savedSession);
            currentUser = parsed.user || null;
            accessToken = parsed.access_token || null;
        } catch (e) {
            localStorage.removeItem("noteshare_session");
        }
    }
    updateAuthNavbar();
    fetchNotes();
})();

// ==========================================
// 3. AUTHENTICATION (DIRECT SUPABASE AUTH API)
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
        authTitle.textContent = "Create Account";
        authSubmitBtn.textContent = "Sign Up";
    } else {
        tabLogin.classList.add("active");
        tabSignup.classList.remove("active");
        nameGroup.classList.add("hidden");
        authTitle.textContent = "Welcome Back";
        authSubmitBtn.textContent = "Login";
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
                throw new Error("Please enter your full name so it appears on your uploads.");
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
                localStorage.setItem("noteshare_session", JSON.stringify({ user: currentUser, access_token: accessToken }));
                updateAuthNavbar();
                showToast(`Welcome, ${fullName}! Account created.`, "fa-circle-check", "toast-success");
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
            localStorage.setItem("noteshare_session", JSON.stringify({ user: currentUser, access_token: accessToken }));
            updateAuthNavbar();
            showToast("Logged in successfully!", "fa-circle-check", "toast-success");
        }

        document.getElementById("authForm").reset();
        document.getElementById("authModal").classList.add("hidden");
    } catch (err) {
        alert("Auth Error: " + err.message);
        showToast(err.message, "fa-circle-exclamation", "toast-error");
    } finally {
        btn.disabled = false;
        btn.textContent = authMode === "signup" ? "Sign Up" : "Login";
    }
}

function handleLogout() {
    currentUser = null;
    accessToken = null;
    localStorage.removeItem("noteshare_session");
    updateAuthNavbar();
    showToast("Logged out", "fa-right-from-bracket", "toast-info");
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
        userNameDisplay.textContent = displayName;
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
        showToast("Please sign up or login first to upload notes.", "fa-lock", "toast-info");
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
    const description = document.getElementById("noteDesc").value.trim();
    const authorName = getUserDisplayName(currentUser);
    const btn = document.getElementById("submitUploadBtn");

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Uploading...`;

    try {
        // 1. Upload binary file to Supabase Storage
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

        // 2. Insert Note Record into PostgreSQL Database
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

        showToast("Notes published successfully!", "fa-circle-check", "toast-success");
        closeUploadModal();
        await fetchNotes();
    } catch (err) {
        alert("Upload Error: " + err.message);
        showToast("Upload failed: " + err.message, "fa-circle-exclamation", "toast-error");
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-upload"></i> <span>Publish Notes</span>`;
    }
}

// ==========================================
// 5. FETCH, FILTER & RENDER NOTES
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
    renderNotes();
}

function setFormatFilter(format, btnEl) {
    activeFormatFilter = format;
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    btnEl.classList.add("active");
    renderNotes();
}

function handleSearch(val) {
    searchQuery = val.toLowerCase().trim();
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

    const filtered = allNotes.filter((note) => {
        const ext = (note.file_ext || "").toUpperCase();
        const matchesFormat =
            activeFormatFilter === "ALL" ||
            (activeFormatFilter === "PDF" && ext === "PDF") ||
            (activeFormatFilter === "PPT" && (ext === "PPT" || ext === "PPTX")) ||
            (activeFormatFilter === "DOC" && (ext === "DOC" || ext === "DOCX"));

        const matchesSearch =
            !searchQuery ||
            (note.title || "").toLowerCase().includes(searchQuery) ||
            (note.subject || "").toLowerCase().includes(searchQuery) ||
            (note.author_name || "").toLowerCase().includes(searchQuery);

        return matchesFormat && matchesSearch;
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

    filtered.forEach((note) => {
        const { icon, badgeClass } = getFileBadgeAndIcon(note.file_ext);
        const dateStr = new Date(note.created_at).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });

        const card = document.createElement("div");
        card.className = "glass-card note-card";

        card.innerHTML = `
            <div>
                <div class="note-card-top">
                    <span class="subject-tag">${escapeHTML(note.subject)}</span>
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

                <button type="button" onclick="downloadNote('${note.id}', '${escapeHTML(note.file_url)}', '${escapeHTML(note.file_name)}')" class="download-btn">
                    <i class="fa-solid fa-download"></i>
                    <span>Download</span>
                </button>
            </div>
        `;
        container.appendChild(card);
    });
}

// ==========================================
// 6. DOWNLOAD FOR ALL USERS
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
// 7. HELPERS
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
