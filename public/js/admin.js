const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 800;
const JPEG_WEBP_QUALITY = 0.88;
const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);
const MIME_TO_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function normalizePastedFile(file, index = 0) {
  const mime = file.type || "image/png";
  const ext = MIME_TO_EXT[mime] || "png";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const suffix = index > 0 ? `-${index + 1}` : "";
  const hasCustomName = file.name && !/^image(\.[a-z0-9]+)?$/i.test(file.name);
  const filename = hasCustomName ? file.name : `pasted-${stamp}${suffix}.${ext}`;
  return new File([file], filename, {
    type: mime,
    lastModified: Date.now(),
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement loader
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not read "${file.name || "image"}" as an image.`));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function resizeImageFile(file, maxDimension = MAX_IMAGE_DIMENSION) {
  const decoded = await decodeImage(file);
  try {
    const { source, width, height } = decoded;
    if (!width || !height) {
      throw new Error(`Could not determine dimensions for "${file.name || "image"}".`);
    }

    const needsResize = width > maxDimension || height > maxDimension;
    const needsFormatConvert = !ALLOWED_TYPES.has(file.type);

    if (!needsResize && !needsFormatConvert) {
      return {
        file,
        width,
        height,
        resized: false,
      };
    }

    const scale = needsResize ? Math.min(maxDimension / width, maxDimension / height) : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize image resizer.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const targetType =
      file.type === "image/jpeg" || file.type === "image/webp" ? file.type : "image/png";
    const quality =
      targetType === "image/jpeg" || targetType === "image/webp" ? JPEG_WEBP_QUALITY : undefined;

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Could not resize "${file.name || "image"}".`));
        },
        targetType,
        quality
      );
    });

    const actualType = ALLOWED_TYPES.has(blob.type) ? blob.type : "image/png";
    const ext = MIME_TO_EXT[actualType] || "png";
    const baseName = (file.name || `screenshot-${Date.now()}`).replace(/\.[^.]+$/, "");
    const resizedFile = new File([blob], `${baseName}.${ext}`, {
      type: actualType,
      lastModified: Date.now(),
    });

    return {
      file: resizedFile,
      width: targetWidth,
      height: targetHeight,
      resized: needsResize,
    };
  } finally {
    decoded.cleanup();
  }
}

function formatImageActionMessage(verb, processed) {
  const count = processed.length;
  const noun = count === 1 ? "screenshot" : "screenshots";
  const resized = processed.filter((entry) => entry.resized);

  if (count === 1 && resized.length === 1) {
    return `${verb} 1 screenshot (resized to ${resized[0].width}×${resized[0].height}).`;
  }
  if (resized.length > 0) {
    return `${verb} ${count} ${noun} (${resized.length} resized to fit ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION}).`;
  }
  return `${verb} ${count} ${noun}.`;
}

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
    processingShots: false,

    pendingDelete: null,
    deleting: false,

    notice: "",
    noticeType: "success",
    noticeTimer: null,

    async init() {
      setupDialogLightDismissFallback(document.querySelector(".confirm-dialog"));
      setupAriaValidationSync();
      window.addEventListener("paste", (event) => {
        this.onWindowPaste(event);
      });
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

    thumbUrl(url, preset = "adminList") {
      return window.PortfolioThumbs ? window.PortfolioThumbs.url(url, preset) : url;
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

    async prepareImageFiles(files, { fromClipboard = false } = {}) {
      const prepared = [];
      for (const file of files) {
        const typeOk = fromClipboard
          ? file.type.startsWith("image/") && file.type !== "image/svg+xml"
          : ALLOWED_TYPES.has(file.type);
        if (!typeOk) {
          this.flash(`Unsupported file "${file.name}". Use PNG, JPEG, WebP, GIF, or AVIF.`, "error");
          return null;
        }

        const result = await resizeImageFile(file);
        if (result.file.size > MAX_IMAGE_BYTES) {
          this.flash(`"${result.file.name}" is larger than 4 MB.`, "error");
          return null;
        }
        prepared.push(result);
      }
      return prepared;
    },

    async onStageFiles(event) {
      const files = Array.from(event.target.files || []);
      event.target.value = "";
      if (!files.length) return;
      await this.stageImageFiles(files, { fromClipboard: false });
    },

    async stageImageFiles(files, { fromClipboard = false } = {}) {
      if (!files.length || this.processingShots) return;
      this.processingShots = true;
      try {
        const prepared = await this.prepareImageFiles(files, { fromClipboard });
        if (!prepared) return;

        for (const entry of prepared) {
          this.stagedFiles.push({
            key: `${Date.now()}-${Math.random()}`,
            file: entry.file,
            dimensions: `${entry.width}×${entry.height}`,
            caption: "",
            previewUrl: URL.createObjectURL(entry.file),
          });
        }
        const verb = fromClipboard ? "Pasted" : "Added";
        this.flash(formatImageActionMessage(verb, prepared));
      } catch (err) {
        this.flash(err.message || "Could not process image.", "error");
      } finally {
        this.processingShots = false;
      }
    },

    removeStagedFile(index) {
      const [removed] = this.stagedFiles.splice(index, 1);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
    },

    async handleIncomingImages(files, { fromClipboard = false } = {}) {
      if (!files.length) return;
      if (this.editingId) {
        await this.uploadImageFiles(files, { fromClipboard });
      } else {
        await this.stageImageFiles(files, { fromClipboard });
      }
    },

    onWindowPaste(event) {
      if (!this.authenticated || this.checkingSession) return;
      const dialog = document.querySelector(".confirm-dialog");
      if (dialog && dialog.open) return;

      const files = [];
      const items = Array.from(event.clipboardData?.items || []);
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/") && item.type !== "image/svg+xml") {
          const file = item.getAsFile();
          if (file) files.push(normalizePastedFile(file, files.length));
        }
      }

      if (files.length === 0 && event.clipboardData?.files?.length) {
        for (const file of Array.from(event.clipboardData.files)) {
          if (file.type.startsWith("image/") && file.type !== "image/svg+xml") {
            files.push(normalizePastedFile(file, files.length));
          }
        }
      }

      if (files.length === 0) return;

      event.preventDefault();
      this.handleIncomingImages(files, { fromClipboard: true });
    },

    async pasteFromClipboard() {
      if (!this.authenticated || this.checkingSession) return;
      if (this.editingId ? this.uploadingShots : this.processingShots) return;

      if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
        this.flash("Press ⌘V / Ctrl+V to paste an image from your clipboard.", "error");
        return;
      }

      try {
        const clipboardItems = await navigator.clipboard.read();
        const preferredTypes = [
          "image/png",
          "image/webp",
          "image/jpeg",
          "image/gif",
          "image/avif",
        ];
        const files = [];

        for (const item of clipboardItems) {
          const imageType =
            preferredTypes.find((type) => item.types.includes(type)) ||
            item.types.find((type) => type.startsWith("image/") && type !== "image/svg+xml");
          if (!imageType) continue;
          const blob = await item.getType(imageType);
          files.push(normalizePastedFile(new File([blob], "", { type: imageType }), files.length));
        }

        if (files.length === 0) {
          this.flash("No image found on the clipboard.", "error");
          return;
        }

        await this.handleIncomingImages(files, { fromClipboard: true });
      } catch (err) {
        if (err && err.name === "NotAllowedError") {
          this.flash("Clipboard access was blocked. Press ⌘V / Ctrl+V to paste instead.", "error");
        } else {
          this.flash(err?.message || "Could not read clipboard image. Try ⌘V / Ctrl+V.", "error");
        }
      }
    },

    syncScreenshotsFromItem(updatedItem) {
      const serverById = new Map(updatedItem.screenshots.map((shot) => [shot.id, shot]));
      const preserved = [];
      const seen = new Set();

      for (const localShot of this.form.screenshots) {
        const fresh = serverById.get(localShot.id);
        if (fresh) {
          preserved.push({ ...fresh, caption: localShot.caption });
          seen.add(localShot.id);
        }
      }

      for (const shot of updatedItem.screenshots) {
        if (!seen.has(shot.id)) {
          preserved.push({ ...shot });
        }
      }

      this.form.screenshots = preserved;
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
      event.target.value = "";
      if (!files.length || !this.editingId) return;
      await this.uploadImageFiles(files, { fromClipboard: false });
    },

    async uploadImageFiles(files, { fromClipboard = false } = {}) {
      if (!files.length || !this.editingId || this.uploadingShots) return;

      this.uploadingShots = true;
      try {
        const prepared = await this.prepareImageFiles(files, { fromClipboard });
        if (!prepared) return;

        let updatedItem = null;
        for (const entry of prepared) {
          const fd = new FormData();
          fd.append("files", entry.file, entry.file.name);
          const res = await fetch(`/api/admin/items/${this.editingId}/screenshots`, {
            method: "POST",
            body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Upload failed for ${entry.file.name}.`);
          updatedItem = data.item;
        }
        if (updatedItem) {
          this.upsertLocalItem(updatedItem);
          this.syncScreenshotsFromItem(updatedItem);
          const verb = fromClipboard ? "Pasted & uploaded" : "Uploaded";
          this.flash(formatImageActionMessage(verb, prepared));
        }
      } catch (err) {
        this.flash(err.message || "Upload failed.", "error");
      } finally {
        this.uploadingShots = false;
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
        this.syncScreenshotsFromItem(data.item);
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
