var ZoteroManagementBridge, BridgeTray;

function log(msg) {
  Zotero.debug("Zotero Management Bridge: " + msg);
}

function install() {
  log("Installed");
}

async function startup({ id, version, resourceURI, rootURI = resourceURI.spec }) {
  log("Starting");
  Services.scriptloader.loadSubScript(rootURI + "src/zotero-management-bridge.js");
  await ZoteroManagementBridge.start({ id, version, rootURI });
  if (Zotero.isWin) {
    Services.scriptloader.loadSubScript(rootURI + "src/tray.js");
    for (const win of Zotero.getMainWindows()) BridgeTray.attach(win);
  }
}

function onMainWindowLoad({ window }) { if (BridgeTray) BridgeTray.attach(window); }

function onMainWindowUnload({ window }) { if (BridgeTray) BridgeTray.detach(window); }

async function shutdown() {
  log("Shutting down");
  if (BridgeTray) {
    for (const win of [...BridgeTray.windows.keys()]) BridgeTray.detach(win);
    BridgeTray.stop();
  }
  if (ZoteroManagementBridge) {
    await ZoteroManagementBridge.stop();
  }
  ZoteroManagementBridge = undefined;
}

function uninstall() {
  log("Uninstalled");
}
