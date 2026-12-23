const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
let pref, response, check, prompts = 0, hides = 0, exits = 0, observers = 0;
const ps = {
  BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536,
  BUTTON_TITLE_IS_STRING: 127, BUTTON_TITLE_CANCEL: 2,
  confirmEx(win, title, body, flags, hide, cancel, exit, label, box) {
    prompts++;
    assert.equal(hide, "隐藏到托盘");
    assert.equal(exit, "退出 Zotero");
    assert.equal(label, "记住我的选择");
    assert.equal(box.value, false);
    box.value = check;
    return response;
  }
};
const context = {
  Services: {
    prefs: { getStringPref: (k, fallback) => pref ?? fallback, setStringPref: (k, v) => { pref = v; } },
    prompt: ps,
    obs: { addObserver: () => observers++, removeObserver: () => observers-- }
  },
  Zotero: { isWin: true, locale: "zh-CN" }
};
vm.runInNewContext(fs.readFileSync(require.resolve("../plugin/src/tray.js"), "utf8"), context);
const tray = context.BridgeTray;
const listeners = new Map();
const node = () => ({
  ownerGlobal: win, setAttribute() {}, appendChild() {}, remove() {},
  addEventListener(name, fn) { this[name] = fn; }
});
const win = {
  document: { getElementById: id => id === "menu_ToolsPopup" ? node() : null, createXULElement: node },
  addEventListener(name, fn) { listeners.set(name, fn); },
  removeEventListener(name, fn) { assert.equal(listeners.get(name), fn); listeners.delete(name); },
  goQuitApplication() { exits++; }
};
const realStart = tray.start;
tray.start = target => { assert.equal(target, win); hides++; };
function close(result, remember, target = win) {
  response = result;
  check = remember;
  let prevented = false;
  listeners.get("close")({target, cancelable: true, preventDefault() { prevented = true; }});
  return prevented;
}
tray.attach(win);
assert.equal(observers, 1);
function command(button) {
  let stopped = false;
  listeners.get("command")({ type: "command", target: {
    ownerDocument: win.document, matches: sel => button && sel === "toolbarbutton.titlebar-close"
  }, stopImmediatePropagation() { stopped = true; }, preventDefault() {} });
  return stopped;
}
response = 1;
check = true;
assert.equal(command(false), false);
assert.equal(prompts, 0);
assert.equal(command(true), true);
assert.equal(prompts, 1);
assert.equal(pref, undefined);
assert.equal(close(0, true, {}), false);
assert.equal(close(1, true), true);
assert.equal(pref, undefined);
close(-1, true);
assert.equal(hides + exits, 0);
close(0, false);
assert.equal(pref, undefined);
close(0, true);
assert.equal(pref, "hide");
const count = prompts;
close(2, false);
assert.equal(prompts, count);
assert.equal(hides, 3);
tray.windows.get(win).options.get("ask").command();
close(2, true);
assert.equal(pref, "exit");
close(0, false);
assert.equal(exits, 2);
assert.equal(prompts, count + 1);
tray.quitObserver.observe();
assert.equal(close(0, false), false);
tray.detach(win);
assert.equal(listeners.size, 0);
assert.equal(observers, 0);
assert.equal(tray.windows.size, 0);
console.log("Close behavior tests passed");

let helperExitCode = 0;
let extracts = 0;
let onDisk = "";
let readOnly = true;
let locked = false;
const packaged = "MZ\\test";
const stream = { data: packaged, close() {} };
const files = new Set();
const runs = [];
const makeFile = path => ({
  path,
  append(name) { this.path += "/" + name; },
  clone() { return makeFile(this.path); },
  createUnique() { assert(!files.has(this.path)); files.add(this.path); },
  exists() { return files.has(this.path); },
  isSymlink() { return false; },
  isFile() { return true; },
  get fileSize() { return onDisk.length; },
  get permissions() { return readOnly ? 0o400 : 0o600; },
  set permissions(value) { readOnly = !(value & 0o200); },
  remove() {
    if (this.path.endsWith(".exe") && (readOnly || locked)) throw new Error("NS_ERROR_FILE_ACCESS_DENIED");
    files.delete(this.path);
  }
});
const classes = {
  "@mozilla.org/network/file-input-stream;1": { createInstance: () => ({
    init() { this.data = onDisk; }, close() {}
  }) },
  "@mozilla.org/binaryinputstream;1": { createInstance: () => ({
    setInputStream(input) { this.data = input.data; },
    readBytes(n) { return this.data.slice(0, n); }
  }) },
  "@mozilla.org/libjar/zip-reader;1": { createInstance: () => ({
    open() {}, close() {},
    getEntry() { return { realSize: packaged.length }; },
    getInputStream() { return stream; },
    extract(name, file) {
      assert.equal(name, "windows/BridgeTray.exe");
      assert(!file.exists());
      extracts++;
      onDisk = packaged;
      readOnly = true;
      files.add(file.path);
    }
  }) },
  "@mozilla.org/process/util;1": { createInstance: () => ({
    init(file) { runs.push(file.path); },
    exitValue: helperExitCode,
    runwAsync(args, count, observer) {
      observer.observe(null, this.exitValue === 0 ? "process-finished" : "process-failed");
    }
  }) }
};
context.Components = { classes, interfaces: { nsIFile: {} } };
context.ZoteroManagementBridge = { rootURI: "jar:file:///bridge.xpi!/" };
context.Services.io = { newURI: () => ({
  QueryInterface: () => ({ JARFile: { QueryInterface: () => ({ file: {} }) } })
}) };
context.Services.dirsvc = { get: () => makeFile("profile") };
context.Services.appinfo = { processID: 123 };
tray.quitting = false;
realStart.call(tray, win);
realStart.call(tray, win);
const expected = "profile/zotero-management-bridge/Zotero Management Bridge.exe";
assert.deepEqual(runs, [expected, expected]);
assert.deepEqual([...files], [expected]);
for (let i = 0; i < 100; i++) realStart.call(tray, win);
assert.equal(extracts, 1);
assert.equal(readOnly, true);
onDisk = "X" + packaged.slice(1);
locked = true;
assert.throws(() => realStart.call(tray, win), /ACCESS_DENIED/);
assert.equal(tray.session, null);
assert.equal(runs.length, 102);
assert.deepEqual([...files], [expected]);
locked = false;
readOnly = true;
realStart.call(tray, win);
assert.equal(extracts, 2);
assert.equal(onDisk, packaged);
console.log("Stable helper path, repeated read-only reuse and locked upgrade tests passed");

const oldExits = exits;
let restores = 0;
const errors = [];
win.restore = () => { restores++; };
tray.error = (_, error) => errors.push(error.message);
pref = "hide";
helperExitCode = 10;
realStart.call(tray, win);
assert.equal(exits, oldExits + 1);
assert.equal(tray.session, null);
assert.equal(pref, "hide");
assert.equal(restores, 0);
assert.deepEqual(errors, []);
helperExitCode = 4;
realStart.call(tray, win);
assert.equal(exits, oldExits + 1);
assert.equal(restores, 1);
assert.equal(errors.length, 1);
assert.match(errors[0], /4 .*process-failed/);
assert.equal(pref, "ask");
console.log("Tray quit and real failure tests passed");
