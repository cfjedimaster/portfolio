const CATEGORY_ICONS = {
  All: "✦",
  Games: "🕹️",
  Bots: "🤖",
  Software: "⚙️",
  Sites: "🌐",
};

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

function parseSlugFromPath(pathname) {
  const match = pathname.match(/^\/item\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

document.addEventListener("alpine:init", () => {
  window.Alpine.data("portfolioApp", () => ({
    items: [],
    loading: true,
    error: "",
    view: "home",
    categories: ["All", "Games", "Bots", "Software", "Sites"],
    activeCategory: "All",
    spotlightIndex: 0,
    spotlightAnimate: false,
    isRolling: false,
    selectedItem: null,
    selectedShotIndex: 0,
    copied: false,

    async init() {
      const dialog = document.querySelector(".lightbox-dialog");
      setupDialogLightDismissFallback(dialog);

      window.addEventListener("popstate", () => {
        this.syncFromUrl();
      });

      await this.loadItems();
    },

    async loadItems() {
      this.loading = true;
      this.error = "";
      try {
        const res = await fetch("/api/items");
        if (!res.ok) {
          throw new Error("Could not load projects right now.");
        }
        const data = await res.json();
        this.items = Array.isArray(data.items) ? data.items : [];
        if (this.items.length > 0) {
          this.spotlightIndex = Math.floor(Math.random() * this.items.length);
        }
        await this.syncFromUrl();
      } catch (err) {
        this.error = err.message || "Something went wrong loading the portfolio.";
      } finally {
        this.loading = false;
      }
    },

    async syncFromUrl() {
      const slug = parseSlugFromPath(window.location.pathname);
      if (!slug) {
        this.view = "home";
        this.selectedItem = null;
        document.title = "Raymond Camden — Portfolio";
        return;
      }

      let found = this.items.find((item) => item.slug === slug);
      if (!found) {
        try {
          const res = await fetch(`/api/items/${encodeURIComponent(slug)}`);
          if (res.ok) {
            const data = await res.json();
            found = data.item;
          }
        } catch {
          // Fall through to not-found state
        }
      }

      if (found) {
        this.selectedItem = found;
        this.selectedShotIndex = 0;
        this.view = "detail";
        document.title = `${found.name} — Raymond Camden`;
      } else {
        this.selectedItem = null;
        this.view = "not-found";
        document.title = "Project Not Found — Raymond Camden";
      }
    },

    get spotlightItem() {
      if (this.items.length === 0) return null;
      return this.items[this.spotlightIndex] || this.items[0];
    },

    get filteredItems() {
      if (this.activeCategory === "All") return this.items;
      return this.items.filter((item) => item.category === this.activeCategory);
    },

    get activeShot() {
      if (!this.selectedItem || !this.selectedItem.screenshots.length) return null;
      return this.selectedItem.screenshots[this.selectedShotIndex] || this.selectedItem.screenshots[0];
    },

    get relatedItems() {
      if (!this.selectedItem) return [];
      const sameCategory = this.items.filter(
        (item) => item.id !== this.selectedItem.id && item.category === this.selectedItem.category
      );
      const others = this.items.filter(
        (item) => item.id !== this.selectedItem.id && item.category !== this.selectedItem.category
      );
      return [...sameCategory, ...others].slice(0, 3);
    },

    get shareUrl() {
      if (!this.selectedItem) return window.location.href;
      return `${window.location.origin}/item/${encodeURIComponent(this.selectedItem.slug)}`;
    },

    get lightboxCaption() {
      if (!this.selectedItem) return "";
      const shot = this.activeShot;
      if (shot && shot.caption) {
        return `${this.selectedItem.name} — ${shot.caption}`;
      }
      return this.selectedItem.name;
    },

    categoryIcon(cat) {
      return CATEGORY_ICONS[cat] || "✦";
    },

    categoryBadge(cat) {
      return `${this.categoryIcon(cat)} ${cat}`;
    },

    thumbUrl(url, preset = "card") {
      return window.PortfolioThumbs ? window.PortfolioThumbs.url(url, preset) : url;
    },

    thumbSrcSet(url, preset = "card") {
      return window.PortfolioThumbs ? window.PortfolioThumbs.srcSet(url, preset) : null;
    },

    rollSpotlight() {
      if (this.items.length <= 1) return;
      this.isRolling = false;
      this.spotlightAnimate = false;

      requestAnimationFrame(() => {
        this.isRolling = true;
        this.spotlightAnimate = true;
        const offset = 1 + Math.floor(Math.random() * (this.items.length - 1));
        this.spotlightIndex = (this.spotlightIndex + offset) % this.items.length;

        setTimeout(() => {
          this.isRolling = false;
        }, 440);
      });
    },

    selectItem(item) {
      if (!item) return;
      this.selectedItem = item;
      this.selectedShotIndex = 0;
      this.copied = false;
      this.view = "detail";

      const targetPath = `/item/${encodeURIComponent(item.slug)}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ slug: item.slug }, "", targetPath);
      }
      document.title = `${item.name} — Raymond Camden`;
      this.$nextTick(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      });
    },

    goHome() {
      this.view = "home";
      this.selectedItem = null;
      this.copied = false;
      if (window.location.pathname !== "/") {
        window.history.pushState({}, "", "/");
      }
      document.title = "Raymond Camden — Portfolio";
      this.$nextTick(() => {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      });
    },

    jumpToRandom() {
      const others = this.items.filter((item) => !this.selectedItem || item.id !== this.selectedItem.id);
      if (others.length === 0) return;
      const pick = others[Math.floor(Math.random() * others.length)];
      this.selectItem(pick);
    },

    async copyShareLink() {
      try {
        await navigator.clipboard.writeText(this.shareUrl);
        this.copied = true;
        setTimeout(() => {
          this.copied = false;
        }, 1600);
      } catch {
        // Fallback if clipboard API is unavailable
        const input = document.createElement("input");
        input.value = this.shareUrl;
        document.body.append(input);
        input.select();
        document.execCommand("copy");
        input.remove();
        this.copied = true;
        setTimeout(() => {
          this.copied = false;
        }, 1600);
      }
    },

    openLightbox() {
      if (!this.activeShot) return;
      const dialog = document.querySelector(".lightbox-dialog");
      if (dialog) dialog.showModal();
    },

    closeLightbox() {
      const dialog = document.querySelector(".lightbox-dialog");
      if (dialog && dialog.open) dialog.close();
    },
  }));
});
