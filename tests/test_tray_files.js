// Exercise the packaged JS against real files, including a Windows read-only copy.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const [script, helper, folder, mode] = process.argv.slice(2);
const bytes = fs.readFileSync(helper);
const dest = path.join(folder, "Zotero Management Bridge.exe");
const exists = () => fs.existsSync(dest);
const stat = () => fs.statSync(dest);
let writes = 0;
const exe = {
  exists,
  isSymlink: () => fs.lstatSync(dest).isSymbolicLink(),
  isFile: () => stat().isFile(),
  get fileSize() { return stat().size; },
  get permissions() { return stat().mode; },
  set permissions(value) { fs.chmodSync(dest, value); },
  remove() {
    if (!(stat().mode & 0o200)) throw new Error("read-only file");
    fs.unlinkSync(dest);
  }
};
const zip = {
  getEntry() { return { realSize: bytes.length }; },
  getInputStream() { return { data: bytes, close() {} }; },
  extract(name) {
    assert.equal(name, "windows/BridgeTray.exe");
    fs.writeFileSync(dest, bytes, {flag: "wx"});
    fs.chmodSync(dest, 0o444);
    writes++;
  }
};
const classes = {
  "@mozilla.org/network/file-input-stream;1": { createInstance: () => ({
    init() { this.data = fs.readFileSync(dest); }, close() {}
  }) },
  "@mozilla.org/binaryinputstream;1": { createInstance: () => ({
    setInputStream(input) { this.data = input.data; },
    readBytes(n) { return this.data.subarray(0,n).toString("latin1"); }
  }) }
};
const context = { Components: { classes, interfaces: {} } };
vm.runInNewContext(fs.readFileSync(script, "utf8"), context);
const prepare = () => context.BridgeTray.ensureHelper(zip, exe);
if (mode === "locked") {
  for (let n = 0; n < 20; n++) prepare();
  assert.equal(writes, 0);
  console.log("20 read-locked launches, no replacements");
} else {
  prepare();
  for (let n = 0; n < 100; n++) prepare();
  assert.equal(writes, 1);
  assert.equal(stat().mode & 0o200, 0);
  for (const broken of [Buffer.alloc(0), Buffer.alloc(bytes.length), bytes.subarray(0,1024)]) {
    fs.chmodSync(dest, 0o600);
    fs.writeFileSync(dest, broken);
    fs.chmodSync(dest, 0o444);
    prepare();
    assert.deepEqual(fs.readFileSync(dest), bytes);
  }
  assert.equal(writes, 4);
  console.log("100 read-only launches and 3 replacements passed");
}
