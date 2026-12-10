const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function setupDialogLightDismissFallback(dialog) {
  if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!inside) {
      dialog.close();
    }
  });
}

function setupAriaValidationSync() {
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  const sync = (el) => {
    if (!el.matches?.("input, select, textarea")) return;
    const invalid = el.matches(":user-invalid");
    el.setAttribute("aria-invalid", invalid ? "true" : "false");
    linkError(el, invalid);
  };

  document.querySelectorAll("input, select, textarea").forEach((el) => sync(el));
  document.addEventListener("blur", (e) => sync(e.target), true);
  document.addEventListener("input", (e) => {
    if (e.target.hasAttribute("aria-invalid")) sync(e.target);
  });
  document.addEventListener("change", (e) => sync(e.target), true);
  document.addEventListener("invalid", (e) => sync(e.target), true);
}

function emptyForm() {
  return {
    name: "",
    slug: "",
    category: "Games",
    link: "",
    source: "",
    description: "",
    screenshots: [],
  };
}

document.addEventListener("alpine:init", () => {
  window.Alpine.data("adminApp", () => ({
    checkingSession: true,
    authenticated: false,
    password: "",
    authBusy: false,
    authError: "",

    categories: ["Games", "Bots", "Software", "Sites"],
    items: [],
    loadingItems: false,
    searchQuery: "",
    filterCategory: "All",

    editingId: null,
    slugTouched: false,
    form: emptyForm(),
    stagedFiles: [],
    saving: false,
    uploadingShots: false,

    pendingDelete: null,
    deleting: false,

    notice: "",
    noticeType: "success",
    noticeTimer: null,

    async init() {
      setupDialogLightDismissFallback(document.querySelector(".confirm-dialog"));
      setupAriaValidationSync();
      await this.checkSession();
    },

    flash(message, type = "success") {
      this.notice = message;
      this.noticeType = type;
      clearTimeout(this.noticeTimer);
      this.noticeTimer = setTimeout(() => {
        this.notice = "";
      }, 4500);
    },

    async checkSession() {
      this.checkingSession = true;
      try {
        const res = await fetch("/api/admin/session");
        const data = await res.json();
        this.authenticated = Boolean(data.authenticated);
        if (this.authenticated) {
          await this.loadItems();
        }
      } catch {
        this.authenticated = false;
      } finally {
        this.checkingSession = false;
      }
    },

    async login() {
      this.authBusy = true;
      this.authError = "";
      try {
        const res = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: this.password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          this.authError = data.error || "Sign in failed.";
          return;
        }
        this.password = "";
        this.authenticated = true;
        await this.loadItems();
      } catch {
        this.authError = "Network error while signing in.";
      } finally {
        this.authBusy = false;
      }
    },

    async logout() {
      await fetch("/api/admin/logout", { method: "POST" });
      this.authenticated = false;
      this.items = [];
      this.startCreate();
    },

    async loadItems() {
      this.loadingItems = true;
      try {
        const res = await fetch("/api/items");
        if (!res.ok) throw new Error("Failed to load projects.");
        const data = await res.json();
        this.items = Array.isArray(data.items) ? data.items : [];
      } catch (err) {
        this.flash(err.message || "Could not load projects.", "error");
      } finally {
        this.loadingItems = false;
      }
    },

    get filteredItems() {
      const q = this.searchQuery.trim().toLowerCase();
      return this.items.filter((item) => {
        const catOk = this.filterCategory === "All" || item.category === this.filterCategory;
        const textOk =
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q);
        return catOk && textOk;
      });
    },

    clearStagedFiles() {
      for (const entry of this.stagedFiles) {
        URL.revokeObjectURL(entry.previewUrl);
      }
      this.stagedFiles = [];
      const fileInput = document.querySelector(".staged-file-input");
      if (fileInput) fileInput.value = "";
    },

    resetFormValidationState() {
      const formEl = document.querySelector(".project-form");
      if (!formEl) return;
      formEl.reset();
      formEl.querySelectorAll("input, select, textarea").forEach((el) => {
        el.setAttribute("aria-invalid", "false");
        const errorId = el.dataset.error;
        if (!errorId) return;
        const ids = (el.getAttribute("aria-describedby") || "")
          .split(/\s+/)
          .filter((id) => id && id !== errorId);
        if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
        else el.removeAttribute("aria-describedby");
      });
    },

    startCreate() {
      this.editingId = null;
      this.slugTouched = false;
      this.clearStagedFiles();
      this.resetFormValidationState();
      this.form = emptyForm();
    },

    startEdit(item) {
      this.clearStagedFiles();
      this.resetFormValidationState();
      this.editingId = item.id;
      this.slugTouched = true;
      this.form = {
        name: item.name,
        slug: item.slug,
        category: item.category,
        link: item.link,
        source: item.source || "",
        description: item.description,
        screenshots: item.screenshots.map((s) => ({ ...s })),
      };
    },

    onNameInput() {
      if (!this.editingId && !this.slugTouched) {
        this.form.slug = slugify(this.form.name);
      }
    },

    validateFiles(files) {
      for (const file of files) {
        if (!ALLOWED_TYPES.has(file.type)) {
          this.flash(`Unsupported file "${file.name}". Use PNG, JPEG, WebP, GIF, or AVIF.`, "error");
          return false;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          this.flash(`"${file.name}" is larger than 4 MB.`, "error");
          return false;
        }
      }
      return true;
    },

    onStageFiles(event) {
      const files = Array.from(event.target.files || []);
      if (!files.length) return;
      if (!this.validateFiles(files)) {
        event.target.value = "";
        return;
      }

      for (const file of files) {
        this.stagedFiles.push({
          key: `${Date.now()}-${Math.random()}`,
          file,
          caption: "",
          previewUrl: URL.createObjectURL(file),
        });
      }
      event.target.value = "";
    },

    removeStagedFile(index) {
      const [removed] = this.stagedFiles.splice(index, 1);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
    },

    async saveProject() {
      const formEl = document.querySelector(".project-form");
      if (formEl && !formEl.reportValidity()) return;

      this.saving = true;
      try {
        if (this.editingId) {
          const res = await fetch(`/api/admin/items/${this.editingId}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: this.form.name,
              slug: this.form.slug,
              category: this.form.category,
              link: this.form.link,
              source: this.form.source,
              description: this.form.description,
              screenshots: this.form.screenshots.map((shot, idx) => ({
                id: shot.id,
                caption: shot.caption,
                sortOrder: idx,
              })),
            }),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Could not update project.");

          this.upsertLocalItem(data.item);
          this.startEdit(data.item);
          this.flash(`Saved "${data.item.name}".`);
        } else {
          const res = await fetch("/api/admin/items", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: this.form.name,
              slug: this.form.slug,
              category: this.form.category,
              link: this.form.link,
              source: this.form.source,
              description: this.form.description,
            }),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Could not create project.");

          let created = data.item;

          if (this.stagedFiles.length > 0) {
            for (const entry of this.stagedFiles) {
              const fd = new FormData();
              fd.append("files", entry.file, entry.file.name);
              fd.append("captions", entry.caption || "");
              const upRes = await fetch(`/api/admin/items/${created.id}/screenshots`, {
                method: "POST",
                body: fd,
              });
              const upData = await upRes.json().catch(() => ({}));
              if (!upRes.ok) {
                throw new Error(upData.error || `Created project, but failed uploading ${entry.file.name}.`);
              }
              created = upData.item;
            }
          }

          this.upsertLocalItem(created);
          this.startEdit(created);
          this.flash(`Created "${created.name}".`);
        }
      } catch (err) {
        this.flash(err.message || "Save failed.", "error");
      } finally {
        this.saving = false;
      }
    },

    async uploadScreenshots(event) {
      const files = Array.from(event.target.files || []);
      if (!files.length || !this.editingId) return;
      if (!this.validateFiles(files)) {
        event.target.value = "";
        return;
      }

      this.uploadingShots = true;
      try {
        let updatedItem = null;
        for (const file of files) {
          const fd = new FormData();
          fd.append("files", file, file.name);
          const res = await fetch(`/api/admin/items/${this.editingId}/screenshots`, {
            method: "POST",
            body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Upload failed for ${file.name}.`);
          updatedItem = data.item;
        }
        if (updatedItem) {
          this.upsertLocalItem(updatedItem);
          this.startEdit(updatedItem);
          this.flash(`Uploaded ${files.length} ${files.length === 1 ? "screenshot" : "screenshots"}.`);
        }
      } catch (err) {
        this.flash(err.message || "Upload failed.", "error");
      } finally {
        this.uploadingShots = false;
        event.target.value = "";
      }
    },

    moveShot(index, delta) {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= this.form.screenshots.length) return;
      const copy = [...this.form.screenshots];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      this.form.screenshots = copy;
    },

    async deleteScreenshot(screenshotId) {
      try {
        const res = await fetch(`/api/admin/screenshots/${screenshotId}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not delete screenshot.");
        this.upsertLocalItem(data.item);
        this.startEdit(data.item);
        this.flash("Screenshot removed.");
      } catch (err) {
        this.flash(err.message || "Could not delete screenshot.", "error");
      }
    },

    askDeleteItem(item) {
      this.pendingDelete = item;
      const dialog = document.querySelector(".confirm-dialog");
      if (dialog) dialog.showModal();
    },

    closeDeleteDialog() {
      const dialog = document.querySelector(".confirm-dialog");
      if (dialog && dialog.open) dialog.close();
      this.pendingDelete = null;
    },

    async confirmDeleteItem() {
      if (!this.pendingDelete) return;
      const target = this.pendingDelete;
      this.deleting = true;
      try {
        const res = await fetch(`/api/admin/items/${target.id}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not delete project.");

        this.items = this.items.filter((item) => item.id !== target.id);
        if (this.editingId === target.id) {
          this.startCreate();
        }
        this.closeDeleteDialog();
        this.flash(`Deleted "${target.name}".`);
      } catch (err) {
        this.flash(err.message || "Delete failed.", "error");
      } finally {
        this.deleting = false;
      }
    },

    upsertLocalItem(item) {
      const idx = this.items.findIndex((existing) => existing.id === item.id);
      if (idx >= 0) {
        this.items.splice(idx, 1, item);
      } else {
        this.items.unshift(item);
      }
    },
  }));
});
