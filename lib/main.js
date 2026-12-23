const { CompositeDisposable, Disposable } = require("lumine");
const { readEngines, searchUrl, saveEngine } = require("./engines");

const MAX_QUERY = 2048;
// Engine names are string IDs. Keep the action in a separate ID space.
const ADD_ENGINE = { id: 0, name: "Add search engine…" };

function source({ target, currentTarget }) {
  // Mini editors participate too. An empty field inside another editor must
  // never fall through to a selection in the outer document.
  const element = target?.closest?.("lumine-text-editor");
  if (!element || element !== currentTarget) return;
  const mask = element.style.webkitTextSecurity;
  if (mask && mask !== "none") return;
  const editor = element.getModel();
  if (editor && !editor.isDestroyed()) return editor;
}

function selection(event) {
  const editor = source(event);
  if (!editor || editor.hasMultipleCursors()) return "";
  return editor.getSelectedText({ maxLength: MAX_QUERY })?.trim() ?? "";
}

// Core observes document selections, but input editors can be unregistered.
// Track only the focused mini editor in each window for live menu availability.
function observeInputs(window, owner) {
  const document = window.getDocument();
  let subscription;
  const focus = ({ target }) => {
    subscription?.dispose();
    const element = target?.closest?.("lumine-text-editor[mini]");
    subscription = element
      ?.getModel()
      ?.onDidChangeSelectionBufferRange(() =>
        lumine.commands.invalidateAvailability({ target: element }),
      );
  };
  const cleanup = new Disposable(() => {
    document.removeEventListener("focusin", focus, true);
    subscription?.dispose();
    closed.dispose();
    owner.remove(cleanup);
  });
  const closed = window.onWillDestroy(() => cleanup.dispose());
  owner.add(cleanup);
  document.addEventListener("focusin", focus, true);
  focus({ target: document.activeElement });
}

module.exports = {
  activate() {
    const owner = this;
    this.hosts = new Set();
    this.disposables = new CompositeDisposable(
      lumine.config.observe("web-search", (settings) => {
        this.engines = readEngines(settings);
        lumine.commands.invalidateAvailability();
      }),
      lumine.commands.add("lumine-text-editor", {
        "web-search:search": {
          description: "Send the selection to a search engine in your default browser.",
          isAvailable: (event) => Boolean(this.engineFor(event) && selection(event)),
          didDispatch: (event) => this.open(this.engineFor(event), selection(event)),
        },
        "web-search:search-with": {
          description: "Choose an engine for this selection without changing the default.",
          isAvailable: (event) => Boolean(selection(event)),
          didDispatch: (event) => {
            const query = selection(event);
            if (query) return this.pick(event, query);
          },
        },
        "web-search:search-for": {
          description: "Edit a query before sending it to the default search engine.",
          isAvailable: (event) => Boolean(this.engines.preferred && source(event)),
          didDispatch: (event) => this.prompt(event),
        },
      }),
      lumine.commands.add("lumine-workspace", {
        "web-search:edit-engine": {
          description: "Change the name or URL of a custom search engine.",
          isAvailable: () => this.engines.custom.length > 0,
          didDispatch: (event) =>
            this.editEngine(event.context?.window ?? lumine.workspace.getMainWindow()),
        },
        "web-search:select-default": {
          description: "Choose the engine for future web searches.",
          didDispatch: (event) => this.pick(event),
        },
      }),
      lumine.contextMenu.add({
        "lumine-text-editor": [
          {
            label: "Search the Web",
            command: "web-search:search",
            group: "selection",
            order: 30,
            shouldDisplay: () => Boolean(this.engines.preferred),
            created() {
              const { name } = owner.engines.preferred;
              this.label = `Search with ${name}`;
              this.commandDetail = { engine: name };
            },
          },
          {
            label: "Search With",
            group: "selection",
            order: 40,
            shouldDisplay: () => this.engines.visible.length > 0,
            created() {
              this.submenu = owner.engines.visible.map(({ name }) => ({
                label: name,
                command: "web-search:search",
                commandDetail: { engine: name },
              }));
            },
          },
        ],
      }),
    );
    this.disposables.add(
      lumine.workspace.observeWindows((window) => observeInputs(window, this.disposables)),
    );
  },

  engineFor(event) {
    const name = event.detail?.engine;
    return name == null ? this.engines.preferred : this.engines.find(name);
  },

  async open(engine, query) {
    if (!engine || !query || query.length > MAX_QUERY) return;
    const owner = this.disposables;
    try {
      await lumine.shell.openExternal(searchUrl(engine, query));
    } catch {
      // Shell errors may include the URL and the user's selection.
      if (!owner.disposed)
        lumine.notifications.addWarning("Unable to open the web search in your browser.");
    }
  },

  async show(host, options) {
    this.hosts.add(host);
    host.onDidDestroy(() => this.hosts.delete(host));
    host.onDidHide(() => {
      this.hosts.delete(host);
      queueMicrotask(() => host.destroy());
    });
    try {
      await host.show(options);
    } catch (error) {
      await host.destroy();
      throw error;
    }
  },

  pick(event, query) {
    const choosingDefault = query === undefined;
    const window =
      event.context?.window ??
      lumine.workspace.getFocusedWindow() ??
      lumine.workspace.getMainWindow();
    const items = () => [
      ADD_ENGINE,
      ...(choosingDefault ? this.engines.all : this.engines.visible),
    ];
    const initial = items();
    const host = lumine.workspace.addSelectList(
      {
        items: initial,
        selection: { initial: { id: initial[1]?.name ?? ADD_ENGINE.id } },
        itemsClassList: ["mark-active"],
        placeholderText: choosingDefault ? "Select default search engine" : "Search with…",
        getItemId: (engine) => engine.id ?? engine.name,
        search: { worker: false, getFilterText: (engine) => engine.name },
        renderItem: (engine, { highlight }) => {
          const primary = highlight(engine.name);
          if (engine === ADD_ENGINE) return { primary, icon: ["icon-plus"] };
          return {
            primary,
            className: engine === this.engines.preferred ? ["active"] : [],
            secondary: new URL(engine.template).hostname,
          };
        },
      },
      {
        window,
        crumb: choosingDefault ? "Default Search Engine" : "Search With",
        className: "web-search",
      },
    );
    const list = host.getModel();
    list.onDidConfirmSelection(({ item }) => {
      if (!host.isVisible()) return;
      if (item === ADD_ENGINE) {
        return this.engineForm(window, (name) => {
          if (host.isVisible())
            return list.update({ query: "", items: items(), selection: { initial: { id: name } } });
        });
      }
      host.hide();
      if (choosingDefault) lumine.config.set("web-search.defaultEngine", item.name);
      else void this.open(item, query);
    });
    return this.show(host);
  },

  editEngine(window) {
    const host = lumine.workspace.addSelectList(
      {
        items: this.engines.custom,
        getItemId: (item) => item.name,
        search: { worker: false, getFilterText: (item) => item.name },
        renderItem: (item, { highlight }) => ({
          primary: highlight(item.name),
          secondary: new URL(item.template).hostname,
        }),
      },
      { window, crumb: "Edit search engine", className: "web-search" },
    );
    host.getModel().onDidConfirmSelection(({ item }) => {
      if (host.isVisible()) this.engineForm(window, () => host.hide(), item);
    });
    return this.show(host);
  },

  engineForm(window, onAdded, original) {
    const host = lumine.workspace.addInputDialog(
      {
        fields: [
          {
            id: "name",
            placeholderText: "Search engine name",
            infoMessage: "Enter a unique name for the search engine.",
          },
          {
            id: "url",
            placeholderText: "https://example.org/search?q={query}",
            infoMessage: "Use {query} for the selected text in the HTTPS URL.",
          },
        ],
      },
      { window, className: "web-search" },
    );
    const dialog = host.getModel();
    dialog.onDidConfirm(({ values }) => {
      if (!host.isVisible()) return;
      const name = values.name.trim();
      const errors = saveEngine(name, values.url.trim(), original);
      if (errors) {
        for (const [id, message] of Object.entries(errors))
          dialog.setFieldStatus(id, { type: "error", message });
        dialog.focusField(Object.keys(errors)[0]);
        return;
      }
      if (lumine.workspace.popModal(window)) onAdded(name);
    });
    return this.show(host, {
      crumb: original ? "Edit engine" : "New search engine",
      values: original ? { name: original.name, url: original.template } : {},
    }).catch(() => {
      if (!this.disposables.disposed)
        lumine.notifications.addWarning("Unable to open the search engine dialog.");
    });
  },

  prompt(event) {
    const engine = this.engines.preferred;
    if (!engine || !source(event)) return;
    const host = lumine.workspace.addInputDialog(
      {
        placeholderText: "Enter a search query",
        infoMessage: `Search with ${engine.name}`,
        maxQueryLength: MAX_QUERY,
      },
      { window: event.context?.window, crumb: "Search For", className: "web-search" },
    );
    host.getModel().onDidConfirm(({ query }) => {
      if (!this.hosts.has(host) || !query.trim()) return;
      host.hide();
      void this.open(engine, query.trim());
    });
    return this.show(host, { query: selection(event).replace(/\s+/g, " ") });
  },

  deactivate() {
    this.disposables.dispose();
    const hosts = [...this.hosts];
    this.hosts.clear();
    return Promise.all(hosts.map((host) => host.destroy()));
  },

  provideBackgroundTips() {
    return {
      packageName: "web-search",
      tips: [
        "{% if keys['web-search:search-with'] %}Use {{ 'web-search:search-with' | keystroke }} to choose where to search for selected text.{% else %}Right-click selected text and choose Search With to look it up in your browser.{% endif %}",
      ],
    };
  },
};
