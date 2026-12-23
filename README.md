# Zotero Management Bridge

Manage a local Zotero library from an MCP client or the command line. Search items, inspect attachments and preview changes before applying them through Zotero's own API.

[Download v0.4.2 for Zotero](https://github.com/by1907047/zotero-management-bridge/releases/download/v0.4.2/zotero-management-bridge-0.4.2.xpi) · [Release notes](https://github.com/by1907047/zotero-management-bridge/releases/tag/v0.4.2) · [MCP setup](docs/mcp.md)

## What's new in v0.4.2

- Adds Zotero 10 support, tested on Windows with Zotero 10.0.11.
- On Windows, choose whether closing the main window hides Zotero in the tray or exits. You can remember or reset that choice.
- Inspect attachment sync states without starting a sync. The bridge also explains what to check when a request times out.

## Goals

- Let local agents manage Zotero through Zotero's own JavaScript API.
- Keep dangerous actions explicit, auditable, and dry-run first.
- Support linked-attachment workflows without mutating `linkMode` in place.
- Return structured JSON by default and write reports only when requested or useful.

## Install

1. Download the `.xpi` from the latest GitHub Release.
2. Open Zotero -> Tools -> Plugins.
3. Choose "Install Plugin From File..." and select the `.xpi`.
4. Restart Zotero if prompted.

The plugin starts a local file queue under the Zotero profile directory by default. A client writes request JSON into `requests/`, and the plugin writes response JSON into `responses/`.

## Updating

Zotero checks the [update manifest](https://raw.githubusercontent.com/by1907047/zotero-management-bridge/main/updates.json) for newer plugin releases. In **Tools → Plugins**, enable **Update Plugins Automatically** in the gear menu. Set **Allow automatic updates** for this plugin to **Default** or **On**. To check immediately, choose **Check for Updates**.

If an older plugin stays disabled after a Zotero upgrade, install the [latest XPI](https://github.com/by1907047/zotero-management-bridge/releases/latest) from the gear menu. Zotero will not automatically replace an equal or higher version.

**MCP and CLI users** should also update the local repository or download the matching source archive, then restart their MCP server to load the new tools. Zotero updates only the XPI.

## Supported Operations

Read-only:

- `status`
- `sync-status`
- `capabilities`
- `list-collections`
- `search-items`
- `get-items`
- `get-item-children`
- `list-attachments`
- `metadata-audit`
- `find-duplicate-attachments`
- `inspect`

Dry-run first / write-capable:

- `create-item`
- `add-items-to-collection`
- `update-item-fields`
- `link-file-to-item`
- `import-file-to-item`
- `copy-stored-to-cloud`
- `create-linked-copies`
- `cleanup-old-stored`
- `cleanup-duplicate-attachments`
- `trash-items-by-key`
- `erase-trash-by-key`

## CLI Examples

Check that the bridge is alive:

```powershell
python cli/zotero_bridge.py plugin-request --operation status --wait
```

Audit incomplete metadata without changing Zotero:

```powershell
python cli/zotero_bridge.py plugin-request --operation metadata-audit --item-type journalArticle --wait
```

Find duplicate attachments. The duplicate audit reports exact duplicates by size/hash, probable same-kind duplicates whose file sizes differ only slightly, and review-only possible duplicates for multiple primary files under the same Zotero item:

```powershell
python cli/zotero_bridge.py plugin-request --operation find-duplicate-attachments --args-json '{"maxHashCandidateAttachments":200}' --wait
```

Preview duplicate cleanup. This only plans extra Zotero attachment records to move to Trash:

```powershell
python cli/zotero_bridge.py plugin-request --operation cleanup-duplicate-attachments --mode dry-run --wait
```

Apply only after reviewing the dry-run response:

```powershell
python cli/zotero_bridge.py plugin-request --operation cleanup-duplicate-attachments --mode apply --args-json '{"maxHashCandidateAttachments":200}' --wait
```

Update item fields by exact key:

```powershell
python cli/zotero_bridge.py plugin-request --operation update-item-fields --mode dry-run --args-json '{"updates":[{"key":"ABCD1234","fields":{"DOI":"10.1234/example"}}]}' --wait
```

Create an item from already-verified metadata:

```powershell
python cli/zotero_bridge.py plugin-request --operation create-item --mode dry-run --item-type journalArticle --title "Example article" --doi "10.1234/example" --publication-title "Example Journal" --collection-name "Example Collection" --wait
```

For complex requests on Windows, prefer `--args-json @request.json` to avoid shell quoting issues. UTF-8 JSON files with or without BOM are accepted.

For request and response details, see `docs/api.md`.

## MCP Server

The repository also includes a local MCP stdio adapter:

```powershell
python mcp/zotero_management_bridge_mcp.py
```

The MCP server does not access Zotero directly. It forwards tool calls to the installed Zotero plugin through the same queue protocol, then returns the plugin response as structured tool output.

Example MCP client configuration:

```json
{
  "mcpServers": {
    "zotero-management-bridge": {
      "command": "python",
      "args": [
        "PATH_TO_REPO/mcp/zotero_management_bridge_mcp.py"
      ]
    }
  }
}
```

To allow write operations from MCP, start the server with `--allow-apply` or set `ZMB_MCP_ALLOW_APPLY=1`. Individual apply calls still require `confirmApply: true`. Dry-run calls are available by default.

See [docs/mcp.md](docs/mcp.md).

## Safety Model

- No arbitrary JavaScript execution endpoint.
- No direct SQLite writes.
- No in-place attachment `linkMode` mutation.
- Dangerous operations support `dry-run`.
- Permanent erase operations must target exact Zotero keys.
- External linked files are not deleted just because Zotero items are deleted.

## Configuration

The plugin reads these Zotero preferences:

- `extensions.zoteroManagementBridge.queueRoot`
- `extensions.zoteroManagementBridge.cloudBase`
- `extensions.zoteroManagementBridge.reportMode`
- `extensions.zoteroManagementBridge.intervalMs`

If `queueRoot` is unset, the plugin uses a queue under the Zotero profile directory.

`cloudBase` is the linked attachment root for workflows that copy stored files to local or cloud linked storage. It can be OneDrive, Dropbox, a local folder, NAS, or any user-managed directory. The bridge treats it as an attachment root; it does not infer or require a specific cloud provider. If it is not configured, read-only operations still work and status reports `attachmentRootConfigured:false`.

See `examples/config.example.json`.

## Packaging

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

The generated `.xpi` appears under `dist/`.

## API Documentation

See [docs/api.md](docs/api.md) for request/response examples and operation safety levels.

## Compatibility

The manifest targets Zotero 7 through 10. If an older version is marked incompatible after upgrading Zotero, use Tools → Plugins → gear → Install Plugin From File and select the new XPI. Copying files into an existing profile can leave stale plugin metadata.

### Windows tray (optional)

On Windows, minimize sends the window to the taskbar. Left-click the tray icon once to restore a hidden window. Right-click for Show Zotero or Exit Zotero. In Windows taskbar settings, look for **Zotero Management Bridge**. The tray helper uses a stable filename across sessions.

Closing the main library window on Windows prompts you to hide to the tray, exit Zotero, or cancel. Check **Remember my choice** to skip the prompt on later launches. Cancel and Escape never save a choice. Change the setting under **Tools → When closing the main window**. Choose **Ask every time** to reset it. Use **File → Exit** to quit explicitly even when hiding is the default. Closing a separate reader window does not change this setting.

This action extracts and launches a local .NET Framework WinForms helper built from [windows/BridgeTray.cs](windows/BridgeTray.cs). It checks the Zotero process and main window, displays a notification icon and exits with Zotero. It does not read library data or communicate over the network. It requires neither Codex nor a running MCP server. Building the XPI uses Windows PowerShell or PowerShell on Windows with the .NET Framework 4.x compiler.

### Attachment sync diagnostics

Call MCP tool `zmb_sync_status` for local state counts. Pass attachment keys to inspect a batch. Existing clients can call `zmb_request` with operation `sync-status` until MCP tools are refreshed. See [sync diagnostics](docs/api.md#sync-diagnostics).

Zotero plugins have full access to Zotero and local files. Install only code you trust.
