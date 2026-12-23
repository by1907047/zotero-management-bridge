// Windows main-window close behavior and optional tray support. No shell, network, or library access.
var BridgeTray = {
  session: null,

  pref: "extensions.zoteroManagementBridge.closeAction",
  windows: new Map(),
  quitting: false,
  quitObserver: { observe() { BridgeTray.quitting = true; } },

  action() {
    const choice = Services.prefs.getStringPref(this.pref, "ask");
    return ["hide", "exit"].includes(choice) ? choice : "ask";
  },

  remember(choice) {
    Services.prefs.setStringPref(this.pref, choice);
    this.refresh();
  },

  onClose(win, event) {
    if (this.quitting || event.defaultPrevented) return;
    // Zotero 10's custom toolbarbutton calls window.close() inline. Intercept
    // its command before the target handler, separately from native Alt+F4.
    if (event.type === "command") {
      if (event.target.ownerDocument !== win.document ||
          !event.target.matches?.("toolbarbutton.titlebar-close")) return;
      event.stopImmediatePropagation();
    } else if (!event.cancelable || (event.target !== win &&
        event.target !== win.document && event.target !== win.document.documentElement)) return;
    event.preventDefault();
    if (this.prompting) return;
    this.prompting = true;
    try {
      let action = this.action();
      const remember = { value: false };
      if (action === "ask") {
        const zh = /^zh/i.test(Zotero.locale);
        const ps = Services.prompt;
        const result = ps.confirmEx(win, zh ? "关闭 Zotero" : "Close Zotero",
          zh ? "要隐藏到系统托盘继续运行，还是退出 Zotero？" :
            "Keep Zotero running in the system tray or exit the application?",
          ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING +
          ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL +
          ps.BUTTON_POS_2 * ps.BUTTON_TITLE_IS_STRING,
          zh ? "隐藏到托盘" : "Hide to tray", null, zh ? "退出 Zotero" : "Exit Zotero",
          zh ? "记住我的选择" : "Remember my choice", remember);
        if (result !== 0 && result !== 2) return;
        action = result === 0 ? "hide" : "exit";
      }
      if (action === "hide") {
        if (!this.session) this.start(win);
        else if (this.session.win === win) win.minimize();
        else throw new Error("The tray is already active for another Zotero window.");
      }
      if (remember.value) this.remember(action);
      if (action === "exit") {
        // Use the application's normal quit path so unsaved work can veto it.
        if (typeof win.goQuitApplication === "function") win.goQuitApplication(event);
        else win.document.getElementById("cmd_quitApplication").doCommand();
      }
    } catch (e) {
      this.error(win, e);
    } finally {
      this.prompting = false;
    }
  },

  addCloseMenu(win, popup) {
    const zh = /^zh/i.test(Zotero.locale);
    const menu = win.document.createXULElement("menu");
    menu.id = "zmb-close-action";
    menu.setAttribute("label", zh ? "关闭主窗口时" : "When closing the main window");
    const choices = win.document.createXULElement("menupopup");
    menu.appendChild(choices);
    const options = new Map();
    for (const [key, label] of [
      ["ask", zh ? "每次询问" : "Ask every time"],
      ["hide", zh ? "隐藏到托盘" : "Hide to tray"],
      ["exit", zh ? "退出 Zotero" : "Exit Zotero"]
    ]) {
      const radio = win.document.createXULElement("menuitem");
      radio.setAttribute("type", "radio");
      radio.setAttribute("name", "zmb-close-choice");
      radio.setAttribute("label", label);
      radio.addEventListener("command", () => this.remember(key));
      choices.appendChild(radio);
      options.set(key, radio);
    }
    popup.appendChild(menu);
    const listener = event => this.onClose(win, event);
    win.addEventListener("close", listener, true);
    win.addEventListener("command", listener, true);
    if (!this.windows.size) Services.obs.addObserver(this.quitObserver, "quit-application-granted");
    this.windows.set(win, { menu, options, listener });
  },

  attach(win) {
    if (!Zotero.isWin || this.windows.has(win)) return;
    const popup = win.document.getElementById("menu_ToolsPopup");
    if (!popup) return;
    this.addCloseMenu(win, popup);
    this.refresh();
  },

  refresh() {
    for (const { options } of this.windows.values()) {
      for (const [key, radio] of options) radio.setAttribute("checked", String(key === this.action()));
    }
  },

  error(win, e) {
    Zotero.logError(e);
    if (!win.closed) Services.prompt.alert(win, "Zotero Management Bridge", String(e));
  },

  detach(win) {
    const entry = this.windows.get(win);
    if (entry) {
      win.removeEventListener("close", entry.listener, true);
      win.removeEventListener("command", entry.listener, true);
      entry.menu.remove();
      this.windows.delete(win);
      if (!this.windows.size) Services.obs.removeObserver(this.quitObserver, "quit-application-granted");
    }
    if (this.session && this.session.win === win) this.stop();
  },

  stop() {
    const s = this.session;
    if (s && s.flag.exists()) s.flag.remove(false);
  },

  ensureHelper(zip, exe) {
    const { classes: cc, interfaces: ci } = Components;
    const entry = "windows/BridgeTray.exe";
    const size = zip.getEntry(entry).realSize;
    if (!size) throw new Error("Missing or empty tray helper");
    const read = stream => {
      try {
        const binary = cc["@mozilla.org/binaryinputstream;1"].createInstance(ci.nsIBinaryInputStream);
        binary.setInputStream(stream);
        return binary.readBytes(size);
      } finally { stream.close(); }
    };
    const expected = read(zip.getInputStream(entry));
    const matches = () => {
      if (exe.fileSize !== size) return false;
      const stream = cc["@mozilla.org/network/file-input-stream;1"].createInstance(ci.nsIFileInputStream);
      stream.init(exe, 0x01, 0, 0);
      return read(stream) === expected;
    };

    if (exe.exists()) {
      if (exe.isSymlink() || !exe.isFile()) throw new Error("Unexpected tray helper path");
      // Gecko may mark extracted files read-only. Never delete a matching helper.
      if (matches()) return;
      if (!(exe.permissions & 0o200)) exe.permissions |= 0o200;
      exe.remove(false);
    }
    zip.extract(entry, exe);
    if (!exe.exists() || !matches()) throw new Error("Extracted tray helper did not match the XPI");
  },

  start(win) {
    const { classes: cc, interfaces: ci } = Components;
    const uri = Services.io.newURI(ZoteroManagementBridge.rootURI).QueryInterface(ci.nsIJARURI);
    const xpi = uri.JARFile.QueryInterface(ci.nsIFileURL).file;
    const dir = Services.dirsvc.get("ProfD", ci.nsIFile);
    dir.append("zotero-management-bridge");
    const flag = dir.clone();
    flag.append("tray.running");
    flag.createUnique(ci.nsIFile.NORMAL_FILE_TYPE, 0o600);
    const exe = dir.clone();
    // Windows remembers notification preferences by executable path.
    exe.append("Zotero Management Bridge.exe");
    const session = { win, flag };
    this.session = session;
    const finish = () => {
      if (this.session === session) this.session = null;
      this.refresh();
      try { if (flag.exists()) flag.remove(false); } catch (e) { Zotero.logError(e); }
    };
    try {
      const zip = cc["@mozilla.org/libjar/zip-reader;1"].createInstance(ci.nsIZipReader);
      zip.open(xpi);
      try {
        this.ensureHelper(zip, exe);
      } finally { zip.close(); }
      const proc = cc["@mozilla.org/process/util;1"].createInstance(ci.nsIProcess);
      proc.init(exe);
      const args = [String(Services.appinfo.processID), flag.path];
      // Prefer the initiating library window when a separate PDF reader is open.
      try {
        const handle = win.docShell.treeOwner.QueryInterface(ci.nsIInterfaceRequestor)
          .getInterface(ci.nsIBaseWindow).nativeHandle;
        if (/^0x[0-9a-f]+$/i.test(handle)) args.push(handle.slice(2));
      } catch (_) { /* Older Gecko versions may not expose nativeHandle. */ }
      proc.runwAsync(args, args.length, { observe: (_, topic) => {
        finish();
        if (win.closed || this.quitting) return;
        // Gecko reports every nonzero exit code as process-failed. Code 10
        // is our explicit Exit Zotero action, including on that notification.
        const code = proc.exitValue;
        if (code === 10) {
          try {
            if (typeof win.goQuitApplication === "function") win.goQuitApplication({});
            else win.document.getElementById("cmd_quitApplication").doCommand();
          } catch (e) {
            win.restore();
            this.error(win, e);
          }
          return;
        }
        if (topic !== "process-finished" || code !== 0) {
          win.restore();
          if (this.action() === "hide") this.remember("ask");
          const message = /^zh/i.test(Zotero.locale) ?
            "托盘程序异常退出，已恢复主窗口。返回码 " : "Tray helper stopped unexpectedly. Exit code ";
          this.error(win, new Error(message + code + " (" + topic + ")"));
        }
      }});
      this.refresh();
    } catch (e) {
      finish();
      throw e;
    }
  }
};
