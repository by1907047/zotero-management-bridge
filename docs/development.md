# Development Notes

## Zotero Version Target

The plugin uses the Zotero 7+ WebExtension-style `manifest.json` and `bootstrap.js` lifecycle.

The alpha manifest currently sets:

- `strict_min_version`: `6.999`
- `strict_max_version`: `10.*`

Raise the max version only after testing with that Zotero version.

## Local Development

Use a separate Zotero profile and data directory for plugin development when possible.

Static checks:

```powershell
node --check plugin/src/zotero-management-bridge.js
python -m py_compile cli/zotero_bridge.py
```

Unit tests:

```powershell
node tests/test_plugin_helpers.js
python tests/test_cli_args_json.py
python tests/test_mcp_server.py
```

Package the plugin:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

Install the generated `.xpi` manually in Zotero through Tools -> Plugins.

## Queue Protocol

The CLI or another local client writes JSON request files into:

```text
<queueRoot>/requests
```

The plugin writes JSON responses into:

```text
<queueRoot>/responses
```

Processed and failed requests are moved into:

```text
<queueRoot>/processed
<queueRoot>/failed
```

## Release Checklist

Before publishing a release:

1. Update `plugin/manifest.json`, `plugin/install.rdf`, and `updates.json`.
2. Run JavaScript and Python syntax checks.
3. Run unit tests.
4. Parse-check JSON files: manifests, schemas, and `updates.json`.
5. Package the `.xpi`.
6. Inspect the package paths and confirm they use forward slashes, for example `src/zotero-management-bridge.js`.
7. Calculate the XPI SHA-256 and copy it into `updates.json`.
8. Run a privacy string scan to catch personal paths or institutional access strings.
9. Install or update the packaged XPI in local Zotero.
10. Run smoke tests through the plugin queue:
    - `status`
    - `inspect`
    - `metadata-audit`
    - `find-duplicate-attachments`
    - `cleanup-duplicate-attachments` in `dry-run`
11. Run the MCP smoke test from `docs/mcp.md` if the MCP adapter changed.
12. For destructive behavior, test only a tiny known fixture and confirm records are moved to Zotero Trash rather than permanently deleted.
13. Upload the `.xpi` to GitHub Releases and ensure `updates.json` points to the matching version and hash.

## Version Roadmap

- `v0.2.0-alpha.6`: native duplicate attachment audit and cleanup.
- `v0.2.0-alpha.7`: metadata audit and query API.
- `v0.3.0-beta.0`: consolidated community trial with docs, CLI, tests, packaging, and release flow.
- `v0.3.0-beta.1`: same-kind near-size duplicate attachment audit for main files, supplementary files, snapshots, media, and data attachments.
- `v0.3.0-beta.2`: review-only possible duplicate audit for multiple primary files under one item when names and sizes differ more.
- `v0.3.0-beta.3`: add the legacy `install.rdf` update URL so self-hosted updates are discoverable from older install metadata.
- `v0.4.0-beta.0`: community-preview release with `create-item`, MCP create support, configurable attachment-root messaging, CLI BOM handling, and CI.
- `v0.4.0`: first community release, with beta suffix removed for public distribution.
- `v0.4.1`: safer collection assignment with exact paths, DOI duplicate protection, and MCP support for adding existing items to collections.

- v0.4.2 adds Zotero 10 compatibility, sync diagnostics, timeout guidance and Windows tray integration.

Build on Windows with the .NET Framework 4.x compiler. Run node tests/test_sync_status.js and node tests/test_tray.js. Publish the tested XPI before updating the public update feed with its checksum.

The Windows close prompt stores ask, hide or exit in extensions.zoteroManagementBridge.closeAction. Run node tests/test_tray.js for decision and cleanup tests. Check close and restore on Windows with a separate reader open, then reset the choice from the Tools menu.

Zotero 10's library toolbar invokes window.close() directly. Handle its titlebar-close command in the capture phase, in addition to native close events. Verify both the X button and Alt+F4, and confirm unrelated toolbar commands still work. The helper uses the same executable path on each launch so Windows retains the notification preference. Compare the helper with the XPI before launching. Reuse matching read-only files and replace outdated copies. After packaging, run ./tests/test_tray_files.ps1 to test the packaged script with read-only and locked files on Windows.

Left-click the notification icon once to restore the library window. A right-click opens the menu and should leave the window hidden until the user chooses an action.
