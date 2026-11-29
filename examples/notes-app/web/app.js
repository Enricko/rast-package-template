(() => {
  "use strict";

  const APP_NAME = "notes";
  const APP_VERSION = "1.0.0";
  const hostEl = document.getElementById("notes");
  const editor = document.getElementById("editor");
  const nameEl = document.getElementById("doc-name");
  const dirtyEl = document.getElementById("doc-dirty");
  const countsEl = document.getElementById("status-counts");
  const modeEl = document.getElementById("status-mode");
  const wrapBtn = document.getElementById("btn-wrap");
  const openBtn = document.getElementById("btn-open");
  const saveBtn = document.getElementById("btn-save");
  const saveAsBtn = document.getElementById("btn-save-as");
  const fileInput = document.getElementById("file-input");

  const inRastHost = () => hostEl.getAttribute("data-host") === "page";

  let docName = "untitled.md";
  let dirty = false;
  let nextSaveId = 1;
  const pendingSaves = new Map();

  // Preferences stored in localStorage are automatically synced per account
  // by RAST's web_storage.js (in both the browser and server app windows).
  function loadWrap() {
    try {
      return localStorage.getItem("notes.wrap") !== "off";
    } catch {
      return true;
    }
  }

  function applyWrap(on) {
    editor.classList.toggle("nowrap", !on);
    wrapBtn.textContent = on ? "Wrap: On" : "Wrap: Off";
    try {
      localStorage.setItem("notes.wrap", on ? "on" : "off");
    } catch {
      // Ignore storage errors outside a host.
    }
  }

  function emit(kind, detail = {}) {
    hostEl.dispatchEvent(new CustomEvent(`${APP_NAME}:${kind}`, { detail }));
  }

  // Send a desktop notification (bottom-right popup + Notification Center)
  // when running inside RAST 0.9.23+. Falls back silently when standalone.
  function notify(title, body = "", kind = "info", extra = {}) {
    if (!inRastHost()) return;
    emit("notify", { title, body, kind, persist: true, ...extra });
  }

  function updateStatus() {
    const text = editor.value;
    const lines = text.length === 0 ? 0 : text.split("\n").length;
    countsEl.textContent = `${lines} lines, ${text.length} chars`;
    nameEl.textContent = docName;
    dirtyEl.hidden = !dirty;
    modeEl.textContent = inRastHost() ? "RAST Host" : "Standalone";
  }

  function setDirty(value) {
    if (dirty === value) return;
    dirty = value;
    updateStatus();
    emit("dirty", { dirty });
  }

  function toArrayBuffer(bytes) {
    if (bytes instanceof ArrayBuffer) return bytes;
    if (ArrayBuffer.isView(bytes)) {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    return new ArrayBuffer(0);
  }

  function loadDocument(name, bytes) {
    const decoder = new TextDecoder("utf-8");
    docName = name || "untitled.md";
    editor.value = decoder.decode(toArrayBuffer(bytes));
    dirty = false;
    updateStatus();
    emit("dirty", { dirty: false });
  }

  function saveDocument(saveAs = false) {
    const bytes = new TextEncoder().encode(editor.value).buffer;
    if (!inRastHost()) {
      const blob = new Blob([bytes], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = docName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDirty(false);
      return Promise.resolve({ saved: true, name: docName });
    }

    const id = nextSaveId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingSaves.delete(id);
        reject(new Error("save timed out waiting for RAST"));
      }, 30000);
      pendingSaves.set(id, {
        resolve: () => {
          clearTimeout(timer);
          setDirty(false);
          notify("Note saved", docName, "success");
          resolve({ saved: true, name: docName });
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      emit("save", { name: docName, bytes, id, saveAs });
    });
  }

  // --------------------------------------------------- RAST file events

  hostEl.addEventListener(`${APP_NAME}:open`, (event) => {
    const detail = event.detail || {};
    loadDocument(String(detail.name || "untitled.md"), detail.bytes);
  });

  hostEl.addEventListener(`${APP_NAME}:saved`, (event) => {
    const detail = event.detail || {};
    const waiter = pendingSaves.get(detail.id);
    if (waiter) {
      pendingSaves.delete(detail.id);
      waiter.resolve();
    } else {
      setDirty(false);
    }
  });

  // ------------------------------------------------ UI event listeners

  editor.addEventListener("input", () => {
    setDirty(true);
    updateStatus();
  });

  wrapBtn.addEventListener("click", () => {
    applyWrap(editor.classList.contains("nowrap"));
  });

  openBtn.addEventListener("click", () => {
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    loadDocument(file.name, await file.arrayBuffer());
  });

  saveBtn.addEventListener("click", () => {
    void saveDocument(false);
  });

  saveAsBtn.addEventListener("click", () => {
    void saveDocument(true);
  });

  addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void saveDocument(event.shiftKey);
    }
  });

  // ---------------------------------------------- AI Agent command API

  const COMMANDS = [
    { id: "text.insert", label: "Insert text at the cursor", params: { text: "string" }, enabled: true },
    { id: "text.replace", label: "Replace the entire document text", params: { text: "string" }, enabled: true },
    { id: "text.clear", label: "Clear the document", params: {}, enabled: true },
    { id: "file.save", label: "Save the current document", params: {}, enabled: true },
    { id: "file.saveAs", label: "Save the document under a new name", params: { name: "string?" }, enabled: true },
    { id: "view.wrap", label: "Toggle or set line wrapping", params: { enabled: "boolean?" }, enabled: true },
  ];

  async function executeCommand(command, params = {}) {
    switch (command) {
      case "text.insert": {
        const text = String(params.text ?? "");
        const start = editor.selectionStart ?? editor.value.length;
        const end = editor.selectionEnd ?? editor.value.length;
        editor.setRangeText(text, start, end, "end");
        setDirty(true);
        updateStatus();
        return { ok: true, length: editor.value.length };
      }
      case "text.replace": {
        editor.value = String(params.text ?? "");
        setDirty(true);
        updateStatus();
        return { ok: true, length: editor.value.length };
      }
      case "text.clear": {
        editor.value = "";
        setDirty(true);
        updateStatus();
        return { ok: true, length: 0 };
      }
      case "file.save":
        return await saveDocument(false);
      case "file.saveAs":
        if (params.name) docName = String(params.name);
        return await saveDocument(true);
      case "view.wrap": {
        const next = typeof params.enabled === "boolean" ? params.enabled : editor.classList.contains("nowrap");
        applyWrap(next);
        return { ok: true, wrap: next };
      }
      default:
        throw new Error(`unknown command ${command}`);
    }
  }

  // RAST's web_bridge.js discovers window[APP_NAME].request. Any method this
  // app leaves out (such as ui.screenshot, ui.click, ui.text, ui.key) throws
  // "unknown method ..." so AI Agent's server window handles it directly.
  window[APP_NAME] = {
    async request(method, params = {}) {
      switch (method) {
        case "engine.commands": {
          const search = String(params.search ?? "").trim().toLowerCase();
          const list = search
            ? COMMANDS.filter((c) => c.id.toLowerCase().includes(search) || c.label.toLowerCase().includes(search))
            : COMMANDS;
          return { commands: list };
        }
        case "engine.execute":
          return await executeCommand(String(params.command ?? ""), params.params ?? {});
        case "document.inspect": {
          const includeText = params.text !== false;
          const text = editor.value;
          const lines = text.length === 0 ? 0 : text.split("\n").length;
          return {
            name: docName,
            dirty,
            lines,
            length: text.length,
            ...(includeText ? { text } : {}),
          };
        }
        default:
          throw new Error(`unknown method ${method}`);
      }
    },
  };

  // Start up: restore settings, hide standalone Open button when RAST hosts
  // files, and signal readiness to web_bridge.js.
  applyWrap(loadWrap());
  if (inRastHost()) openBtn.hidden = true;
  updateStatus();
  emit("ready", { version: 1, appVersion: APP_VERSION });
})();
