const assert = require("node:assert/strict");
const bridge = require("../plugin/src/zotero-management-bridge.js");
global.Zotero = {
  Sync: { Storage: { Local: { SYNC_STATE_TO_UPLOAD: 0, SYNC_STATE_IN_SYNC: 2 } },
    Runner: { syncInProgress: false } },
  Prefs: { get: key => ({ "sync.storage.enabled": true, "sync.storage.protocol": "webdav" })[key] }
};
bridge.allAttachmentItems = async () => [0, 2, 100, null].map((value, i) => ({
  key: "A" + i, attachmentSyncState: value, isImportedAttachment: () => value !== null
}));
(async () => {
  const all = await bridge.handleRequest({ operation: "sync-status" });
  assert.deepEqual(all.summary, { TO_UPLOAD: 1, IN_SYNC: 1, UNKNOWN: 1, EXTERNAL: 1 });
  assert.equal(all.protocol, "webdav");
  assert.deepEqual(all.details, []);
  const batch = await bridge.operationSyncStatus({ keys: ["A0","A0","missing"] });
  assert.deepEqual(batch.details, [{ key: "A0", state: "TO_UPLOAD" }]);
  assert.deepEqual(batch.missingKeys, ["missing"]);
  await assert.rejects(bridge.operationSyncStatus({ keys: [] }));
  await assert.rejects(bridge.operationSyncStatus({ keys: "A0" }));
  console.log("Sync status tests passed");
})().catch(e => { console.error(e); process.exitCode = 1; });
