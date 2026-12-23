// Windows-only per-session tray companion. Receives only the Zotero PID and a stop-file path and an optional window handle.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Zotero Management Bridge")]
[assembly: System.Reflection.AssemblyProduct("Zotero Management Bridge")]
[assembly: System.Reflection.AssemblyDescription("Zotero Management Bridge")]
[assembly: System.Reflection.AssemblyVersion("0.4.2.0")]

internal static class Tray {
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);

    static bool Owned(IntPtr window, int pid) {
        uint owner;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out owner) != 0 && owner == pid;
    }

    [STAThread]
    static int Main(string[] args) {
        int pid;
        if ((args.Length != 2 && args.Length != 3) || !int.TryParse(args[0], out pid) || !File.Exists(args[1])) return 1;
        bool quitRequested = false;
        try {
            using (Process host = Process.GetProcessById(pid)) {
                if (!String.Equals(host.ProcessName, "zotero", StringComparison.OrdinalIgnoreCase)) return 2;
                // Launched by the main library window after the prompt closes.
                IntPtr window = args.Length == 3 ? new IntPtr(Convert.ToInt64(args[2], 16)) : host.MainWindowHandle;
                if (!Owned(window, pid)) return 3;
                Application.EnableVisualStyles();
                using (Icon icon = Icon.ExtractAssociatedIcon(host.MainModule.FileName))
                using (NotifyIcon tray = new NotifyIcon())
                using (ContextMenuStrip menu = new ContextMenuStrip())
                using (Timer timer = new Timer()) {
                    bool hidden = false;
                    bool restoring = false;
                    bool zh = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
                    Action restore = delegate {
                        if (!Owned(window, pid)) return;
                        restoring = true;
                        ShowWindowAsync(window, 9); // SW_RESTORE
                        SetForegroundWindow(window);
                    };
                    tray.Icon = icon ?? SystemIcons.Application;
                    tray.Text = "Zotero Management Bridge";
                    tray.ContextMenuStrip = menu;
                    menu.Items.Add(zh ? "显示 Zotero" : "Show Zotero", null, delegate { restore(); });
                    menu.Items.Add(zh ? "退出 Zotero" : "Exit Zotero", null, delegate { quitRequested = true; Application.ExitThread(); });
                    tray.MouseClick += delegate(object sender, MouseEventArgs e) {
                        if (e.Button == MouseButtons.Left) restore();
                    };
                    timer.Interval = 350;
                    timer.Tick += delegate {
                        if (host.HasExited || !Owned(window, pid) || !File.Exists(args[1])) {
                            Application.ExitThread();
                            return;
                        }
                        if (!IsWindowVisible(window)) return;
                        if (!IsIconic(window)) {
                            if (hidden || restoring) Application.ExitThread();
                            hidden = restoring = false;
                            return;
                        }
                        if (!restoring) hidden = ShowWindowAsync(window, 0);
                    };
                    try {
                        tray.Visible = true;
                        if (!ShowWindowAsync(window, 6)) return 5; // SW_MINIMIZE
                        timer.Start();
                        Application.Run();
                    } finally {
                        timer.Stop();
                        if (hidden && !host.HasExited) restore();
                        tray.Visible = false;
                    }
                }
            }
            return quitRequested ? 10 : 0;
        } catch (Exception) { return 4; }
    }
}
