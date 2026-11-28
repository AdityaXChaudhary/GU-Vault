// ==========================================
// 1. SUPABASE CONFIGURATION
// ==========================================
const SUPABASE_URL = "https://pjhmznuifdhbvgwfpqry.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_7OCnXhxqs8BzXIxCV7E_0w_EneVq-QO";

let sb = null;
try {
    if (window.supabase && typeof window.supabase.createClient === "function") {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
} catch (initErr) {
    console.error("Supabase init error:", initErr);
}

const ALLOWED_EXTENSIONS = ["pdf", "ppt", "pptx", "doc", "docx"];
const MAX_FILE_SIZE_MB = 25;

let currentUser = null;
let allNotes = [];
let activeFormatFilter = "ALL";
let searchQuery = "";
let authMode = "login";

// ==========================================
// 2. IMMEDIATE INITIALIZATION (Fixes missed DOMContentLoaded)
// ==========================================
function initApp() {
    setupAuthUI();
    setupUploadUI();
    setupFilterUI();

    if (!sb) {
        alert("Supabase SDK failed to load. Check your internet connection or ad blocker.");
        return;
    }

    checkUserSession();
    fetchNotes();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
} else {
    initApp();
}

// ==========================================
// 3. MODAL HELPERS
// ==========================================
function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) {
        alert("Modal not found in HTML: " + modalId);
        return;
    }
    modal.classList.remove("hidden");
    modal.style.display = "flex";
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add("hidden");
    modal.style.display = "none";
}

// ==========================================
// 4. AUTHENTICATION (SIGN UP / LOGIN / LOGOUT)
// ==========================================
async function checkUserSession() {
    if (!sb) return;
    try {
        const { data, error } = await sb.auth.getSession();
        if (error) console.error("getSession error:", error.message);
        currentUser = (data && data.session) ? data.session.user : null;
        updateAuthNavbar();

        sb.auth.onAuthStateChange((_event, newSession) => {
            currentUser = newSession ? newSession.user : null;
            updateAuthNavbar();
        });
    } catch (err) {
        console.error("Session check error:", err);
    }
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

    if (!loggedOutNav || !loggedInNav) return;

    if (currentUser) {
        const displayName = getUserDisplayName(currentUser);
        loggedOutNav.classList.add("hidden");
        loggedInNav.classList.remove("hidden");
        if (userNameDisplay) userNameDisplay.textContent = displayName;
        if (userAvatar) userAvatar.textContent = displayName.charAt(0).toUpperCase();
        if (uploadingAsLabel) uploadingAsLabel.textContent = displayName;
    } else {
        loggedOutNav.classList.remove("hidden");
        loggedInNav.classList.add("hidden");
    }
}

function setupAuthUI() {
    const authModal = document.getElementById("authModal");
    const openAuthBtn = document.getElementById("openAuthBtn");
    const closeAuthBtn = document.getElementById("closeAuthBtn");
    const tabLogin = document.getElementById("tabLogin");
    const tabSignup = document.getElementById("tabSignup");
    const nameGroup = document.getElementById("nameGroup");
    const authTitle = document.getElementById("authTitle");
    const authSubmitBtn = document.getElementById("authSubmitBtn");
    const authForm = document.getElementById("authForm");
    const logoutBtn = document.getElementById("logoutBtn");

    if (openAuthBtn) {
        openAuthBtn.onclick = function (e) {
            e.preventDefault();
            openModal("authModal");
        };
    }

    if (closeAuthBtn) {
        closeAuthBtn.onclick = function (e) {
            e.preventDefault();
            closeModal("authModal");
        };
    }

    if (authModal) {
        authModal.onclick = function (e) {
            if (e.target === authModal) closeModal("authModal");
        };
    }

    if (tabLogin && tabSignup) {
        tabLogin.onclick = function () {
            authMode = "login";
            tabLogin.classList.add("active");
            tabSignup.classList.remove("active");
            if (nameGroup) nameGroup.classList.add("hidden");
            if (authTitle) authTitle.textContent = "Welcome Back";
            if (authSubmitBtn) authSubmitBtn.textContent = "Login";
        };

        tabSignup.onclick = function () {
            authMode = "signup";
            tabSignup.classList.add("active");
            tabLogin.classList.remove("active");
            if (nameGroup) nameGroup.classList.remove("hidden");
            if (authTitle) authTitle.textContent = "Create Account";
            if (authSubmitBtn) authSubmitBtn.textContent = "Sign Up";
        };
    }

    if (authForm) {
        authForm.onsubmit = async function (e) {
            e.preventDefault();
            if (!sb) {
                alert("Supabase client is not initialized.");
                return;
            }

            const email = document.getElementById("authEmail").value.trim();
            const password = document.getElementById("authPassword").value;
            const fullNameInput = document.getElementById("authName");
            const fullName = fullNameInput ? fullNameInput.value.trim() : "";

            if (authSubmitBtn) {
                authSubmitBtn.disabled = true;
                authSubmitBtn.textContent = "Processing...";
            }

            try {
                if (authMode === "signup") {
                    if (!fullName) {
                        throw new Error("Please enter your full name so it appears on your uploads.");
                    }
                    const { data, error } = await sb.auth.signUp({
                        email: email,
                        password: password,
                        options: {
                            data: { full_name: fullName }
                        }
                    });
                    if (error) throw error;

                    if (data && data.user && !data.session) {
                        alert("Account created! Go to Supabase -> Authentication -> Providers -> Email and turn OFF 'Confirm email', then log in.");
                    } else {
                        showToast(`Welcome, ${fullName}! Account created.`, "fa-circle-check", "toast-success");
                    }
                } else {
                    const { error } = await sb.auth.signInWithPassword({
                        email: email,
                        password: password
                    });
                    if (error) throw error;
                    showToast("Logged in successfully!", "fa-circle-check", "toast-success");
                }

                authForm.reset();
                closeModal("authModal");
            } catch (err) {
                alert("Auth Error: " + (err.message || "Authentication failed."));
                showToast(err.message || "Authentication failed.", "fa-circle-exclamation", "toast-error");
            } finally {
                if (authSubmitBtn) {
                    authSubmitBtn.disabled = false;
                    authSubmitBtn.textContent = authMode === "signup" ? "Sign Up" : "Login";
                }
            }
        };
    }

    if (logoutBtn) {
        logoutBtn.onclick = async function () {
            if (!sb) return;
            await sb.auth.signOut();
            currentUser = null;
            updateAuthNavbar();
            showToast("Logged out", "fa-right-from-bracket", "toast-info");
        };
    }
}

// ==========================================
// 5. STRICT FILE VALIDATION & UPLOAD
// ==========================================
function validateFile(file) {
    if (!file) return { valid: false, message: "Please select a file." };

    const fileName = file.name;
    const ext = fileName.split(".").pop().toLowerCase();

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

function setupUploadUI() {
    const openUploadBtn = document.getElementById("openUploadBtn");
    const closeUploadBtn = document.getElementById("closeUploadBtn");
    const uploadModal = document.getElementById("uploadModal");
    const dropZone = document.getElementById("dropZone");
    const fileInput = document.getElementById("fileInput");
    const selectedFileText = document.getElementById("selectedFileText");
    const fileErrorMsg = document.getElementById("fileErrorMsg");
    const uploadForm = document.getElementById("uploadForm");
    const submitUploadBtn = document.getElementById("submitUploadBtn");

    if (openUploadBtn) {
        openUploadBtn.onclick = function (e) {
            e.preventDefault();
            if (!currentUser) {
                openModal("authModal");
                showToast("Please sign up or login first to upload notes.", "fa-lock", "toast-info");
                return;
            }
            updateAuthNavbar();
            openModal("uploadModal");
        };
    }

    if (closeUploadBtn) {
        closeUploadBtn.onclick = function (e) {
            e.preventDefault();
            closeModal("uploadModal");
            if (uploadForm) uploadForm.reset();
            if (fileErrorMsg) fileErrorMsg.classList.add("hidden");
            if (selectedFileText) selectedFileText.textContent = "Click to browse or drag & drop your file here";
        };
    }

    if (uploadModal) {
        uploadModal.onclick = function (e) {
            if (e.target === uploadModal) closeModal("uploadModal");
        };
    }

    if (dropZone && fileInput) {
        dropZone.onclick = function () {
            fileInput.click();
        };

        dropZone.ondragover = function (e) {
            e.preventDefault();
            dropZone.classList.add("drag-active");
        };

        dropZone.ondragleave = function () {
            dropZone.classList.remove("drag-active");
        };

        dropZone.ondrop = function (e) {
            e.preventDefault();
            dropZone.classList.remove("drag-active");
            if (e.dataTransfer.files.length) {
                fileInput.files = e.dataTransfer.files;
                handleFileSelection(e.dataTransfer.files[0]);
            }
        };

        fileInput.onchange = function (e) {
            if (e.target.files.length) {
                handleFileSelection(e.target.files[0]);
            }
        };
    }

    function handleFileSelection(file) {
        const check = validateFile(file);
        if (!check.valid) {
            if (fileErrorMsg) {
                const span = fileErrorMsg.querySelector("span");
                if (span) span.textContent = check.message;
                fileErrorMsg.classList.remove("hidden");
            }
            if (fileInput) fileInput.value = "";
            if (selectedFileText) selectedFileText.textContent = "Click to browse or drag & drop your file here";
        } else {
            if (fileErrorMsg) fileErrorMsg.classList.add("hidden");
            if (selectedFileText) {
                selectedFileText.innerHTML = `<span class="file-selected-name">${escapeHTML(file.name)}</span> (${check.sizeFormatted})`;
            }
        }
    }

    if (uploadForm) {
        uploadForm.onsubmit = async function (e) {
            e.preventDefault();

            if (!currentUser) {
                alert("Please log in first.");
                return;
            }

            const file = fileInput && fileInput.files ? fileInput.files[0] : null;
            const validation = validateFile(file);
            if (!validation.valid) {
                if (fileErrorMsg) {
                    const span = fileErrorMsg.querySelector("span");
                    if (span) span.textContent = validation.message;
                    fileErrorMsg.classList.remove("hidden");
                }
                return;
            }

            const title = document.getElementById("noteTitle").value.trim();
            const subject = document.getElementById("noteSubject").value.trim();
            const description = document.getElementById("noteDesc").value.trim();
            const authorName = getUserDisplayName(currentUser);

            if (submitUploadBtn) {
                submitUploadBtn.disabled = true;
                submitUploadBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Uploading...`;
            }

            try {
                const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
                const storagePath = `${currentUser.id}/${Date.now()}_${safeName}`;

                const { error: uploadError } = await sb.storage
                    .from("notes-files")
                    .upload(storagePath, file);

                if (uploadError) throw uploadError;

                const { data: urlData } = sb.storage
                    .from("notes-files")
                    .getPublicUrl(storagePath);

                const { error: dbError } = await sb.from("notes").insert([{
                    title: title,
                    subject: subject,
                    description: description,
                    file_name: file.name,
                    file_ext: validation.ext,
                    file_size: validation.sizeFormatted,
                    file_url: urlData.publicUrl,
                    author_id: currentUser.id,
                    author_name: authorName,
                    downloads: 0
                }]);

                if (dbError) throw dbError;

                showToast("Notes published successfully!", "fa-circle-check", "toast-success");
                closeModal("uploadModal");
                uploadForm.reset();
                if (selectedFileText) selectedFileText.textContent = "Click to browse or drag & drop your file here";
                await fetchNotes();

            } catch (err) {
                alert("Upload Error: " + err.message);
                showToast("Upload failed: " + err.message, "fa-circle-exclamation", "toast-error");
            } finally {
                if (submitUploadBtn) {
                    submitUploadBtn.disabled = false;
                    submitUploadBtn.innerHTML = `<i class="fa-solid fa-upload"></i> <span>Publish Notes</span>`;
                }
            }
        };
    }
}

// ==========================================
// 6. FETCH, FILTER & RENDER NOTES
// ==========================================
async function fetchNotes() {
    const loadingState = document.getElementById("loadingState");
    const notesContainer = document.getElementById("notesContainer");

    if (!sb) return;

    const { data, error } = await sb
        .from("notes")
        .select("*")
        .order("created_at", { ascending: false });

    if (loadingState) loadingState.classList.add("hidden");
    if (notesContainer) notesContainer.classList.remove("hidden");

    if (error) {
        showToast("Error loading notes: " + error.message, "fa-circle-exclamation", "toast-error");
        return;
    }

    allNotes = data || [];
    renderNotes();
}

function setupFilterUI() {
    const pills = document.querySelectorAll(".filter-pill");
    const searchInput = document.getElementById("searchInput");

    pills.forEach((pill) => {
        pill.onclick = function () {
            pills.forEach((p) => p.classList.remove("active"));
            pill.classList.add("active");
            activeFormatFilter = pill.dataset.format;
            renderNotes();
        };
    });

    if (searchInput) {
        searchInput.oninput = function (e) {
            searchQuery = e.target.value.toLowerCase().trim();
            renderNotes();
        };
    }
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

    if (!container) return;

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

    if (countBadge) countBadge.textContent = filtered.length;
    container.innerHTML = "";

    if (filtered.length === 0) {
        container.classList.add("hidden");
        if (emptyState) emptyState.classList.remove("hidden");
        return;
    }

    container.classList.remove("hidden");
    if (emptyState) emptyState.classList.add("hidden");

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

                <button type="button" data-id="${note.id}" data-url="${escapeHTML(note.file_url)}" data-filename="${escapeHTML(note.file_name)}" class="download-btn">
                    <i class="fa-solid fa-download"></i>
                    <span>Download</span>
                </button>
            </div>
        `;
        container.appendChild(card);
    });

    document.querySelectorAll(".download-btn").forEach((btn) => {
        btn.onclick = function () {
            downloadNote(btn.dataset.id, btn.dataset.url, btn.dataset.filename);
        };
    });
}

// ==========================================
// 7. FORCE DIRECT DOWNLOAD FOR ALL USERS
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
        if (note && sb) {
            note.downloads = (note.downloads || 0) + 1;
            const counterEl = document.getElementById(`dl-${noteId}`);
            if (counterEl) counterEl.textContent = note.downloads;

            await sb.from("notes").update({ downloads: note.downloads }).eq("id", noteId);
        }
    } catch (err) {
        window.open(fileUrl, "_blank");
    }
}

// ==========================================
// 8. HELPERS
// ==========================================
function escapeHTML(str) {
    return String(str || "")
        .replace(/\x26/g, "&")
        .replace(/\x3C/g, "<")
        .replace(/\x3E/g, ">")
        .replace(/\x22/g, """);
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
