using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using Microsoft.Win32;

namespace PolyKitInstaller
{
    public partial class Program
    {
        public delegate void ProgressCallback(int percent, string statusText);

        // From this version on, `PolyKit.exe --quit` has the PolyKit that is running save, close its connections and end,
        // with its window open or in the tray. An older one would only come to the front.
        private static readonly Version QUITS_WHEN_ASKED = new Version(4, 3, 3);

        private static void AskPolyKitToQuit(string installDir)
        {
            try
            {
                string exe = System.IO.Path.Combine(installDir ?? "", "PolyKit.exe");
                if (Process.GetProcessesByName("PolyKit").Length == 0 || !File.Exists(exe)) return;
                FileVersionInfo info = FileVersionInfo.GetVersionInfo(exe);
                if (new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart) < QUITS_WHEN_ASKED) return;
                ProcessStartInfo psi = new ProcessStartInfo(exe, "--quit");
                psi.UseShellExecute = false;
                Process.Start(psi).Dispose();
                for (int i = 0; i < 80 && Process.GetProcessesByName("PolyKit").Length > 0; i++) Thread.Sleep(100);
            }
            catch { }
        }

        public static void KillRunningPolyKit(string installDir)
        {
            AskPolyKitToQuit(installDir);
            try
            {
                Process[] procs = Process.GetProcessesByName("PolyKit");
                foreach (Process p in procs)
                {
                    try
                    {
                        if (!p.CloseMainWindow())
                        {
                            p.Kill();
                        }
                        else if (!p.WaitForExit(1500))
                        {
                            p.Kill();
                        }
                    }
                    catch { }
                    finally
                    {
                        p.Dispose();
                    }
                }
                Thread.Sleep(250);
            }
            catch { }
        }

        private static void CleanExistingPolyKitInstall(string installDir)
        {
            if (string.IsNullOrEmpty(installDir) || !Directory.Exists(installDir)) return;
            bool looksLikePolyKit =
                File.Exists(System.IO.Path.Combine(installDir, "PolyKit.exe")) ||
                File.Exists(System.IO.Path.Combine(installDir, "resources", "app.asar"));
            if (!looksLikePolyKit) return;

            string selfPath = Assembly.GetExecutingAssembly().Location;
            foreach (string f in Directory.GetFiles(installDir, "*", SearchOption.TopDirectoryOnly))
            {
                if (string.Equals(f, selfPath, StringComparison.OrdinalIgnoreCase)) continue;
                try { File.Delete(f); } catch { }
            }
            foreach (string d in Directory.GetDirectories(installDir, "*", SearchOption.TopDirectoryOnly))
            {
                try { Directory.Delete(d, true); } catch { }
            }
        }

        public static void PerformInstallCore(
            string installDir,
            bool systemWide,
            bool createDesktopShortcut,
            bool createStartMenuShortcut,
            bool dryRunNoSystemRegistration,
            ProgressCallback report)
        {
            string exePath = Assembly.GetExecutingAssembly().Location;
            long stubSize;
            long payloadLen;
            if (!TryReadPayloadHeader(exePath, out stubSize, out payloadLen))
            {
                throw new InvalidOperationException("Installer payload could not be verified. Please re-download PolyKit Setup.");
            }

            string tempRoot = System.IO.Path.Combine(
                System.IO.Path.GetTempPath(),
                "polykit-setup-" + Process.GetCurrentProcess().Id + "-" + Guid.NewGuid().ToString("N").Substring(0, 6));
            Directory.CreateDirectory(tempRoot);

            try
            {
                report(4, "Closing any open PolyKit windows...");
                KillRunningPolyKit(installDir);

                report(8, "Preparing upgrade & extraction engine...");
                LockedFiles.MoveAside(installDir);
                CleanExistingPolyKitInstall(installDir);

                string sevenZaPath = System.IO.Path.Combine(tempRoot, "7za.exe");
                ExtractResourceToFile(RESOURCE_7ZA, sevenZaPath);

                string archivePath = System.IO.Path.Combine(tempRoot, "app.7z");
                using (FileStream src = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (FileStream dst = new FileStream(archivePath, FileMode.Create, FileAccess.Write))
                {
                    src.Seek(stubSize, SeekOrigin.Begin);
                    byte[] buffer = new byte[1024 * 256];
                    long remaining = payloadLen;
                    while (remaining > 0)
                    {
                        int toRead = (int)Math.Min(buffer.Length, remaining);
                        int n = src.Read(buffer, 0, toRead);
                        if (n <= 0) break;
                        dst.Write(buffer, 0, n);
                        remaining -= n;
                    }
                }

                Directory.CreateDirectory(installDir);

                report(14, "Extracting PolyKit application files...");
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = sevenZaPath;
                psi.Arguments = string.Format("x -y -bsp1 \"-o{0}\" \"{1}\"", installDir.TrimEnd('\\'), archivePath);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;

                int lastExtractPct = 0;
                Regex pctRegex = new Regex(@"(\d{1,3})%");

                using (Process proc = new Process())
                {
                    proc.StartInfo = psi;
                    proc.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                    {
                        if (string.IsNullOrEmpty(e.Data)) return;
                        Match m = pctRegex.Match(e.Data);
                        if (m.Success)
                        {
                            int parsed;
                            if (int.TryParse(m.Groups[1].Value, out parsed))
                            {
                                parsed = Math.Max(0, Math.Min(100, parsed));
                                if (parsed > lastExtractPct)
                                {
                                    lastExtractPct = parsed;
                                    int mapped = 14 + (int)Math.Round(parsed * 0.74);
                                    report(mapped, string.Format("Extracting application files... {0}%", parsed));
                                }
                            }
                        }
                    };
                    proc.Start();
                    proc.BeginOutputReadLine();
                    string stderr = proc.StandardError.ReadToEnd();
                    proc.WaitForExit();
                    if (proc.ExitCode != 0)
                    {
                        throw new InvalidOperationException("Archive extraction failed (code " + proc.ExitCode + "): " + stderr);
                    }
                }

                report(90, "Installing compact uninstaller...");
                string uninstallerPath = System.IO.Path.Combine(installDir, "Uninstall PolyKit.exe");
                using (FileStream src = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (FileStream dst = new FileStream(uninstallerPath, FileMode.Create, FileAccess.Write))
                {
                    byte[] buffer = new byte[1024 * 128];
                    long remaining = stubSize;
                    while (remaining > 0)
                    {
                        int toRead = (int)Math.Min(buffer.Length, remaining);
                        int n = src.Read(buffer, 0, toRead);
                        if (n <= 0) break;
                        dst.Write(buffer, 0, n);
                        remaining -= n;
                    }
                }

                string mainExePath = System.IO.Path.Combine(installDir, "PolyKit.exe");

                if (!dryRunNoSystemRegistration)
                {
                    report(94, "Creating shortcuts...");
                    if (createDesktopShortcut)
                    {
                        Environment.SpecialFolder deskFolder = systemWide
                            ? Environment.SpecialFolder.CommonDesktopDirectory
                            : Environment.SpecialFolder.DesktopDirectory;
                        string desktopLnk = System.IO.Path.Combine(
                            Environment.GetFolderPath(deskFolder),
                            "PolyKit.lnk");
                        CreateShortcut(desktopLnk, mainExePath, installDir, "PolyKit Student Companion");
                    }

                    if (createStartMenuShortcut)
                    {
                        Environment.SpecialFolder smRoot = systemWide
                            ? Environment.SpecialFolder.CommonStartMenu
                            : Environment.SpecialFolder.StartMenu;
                        string smDir = System.IO.Path.Combine(
                            Environment.GetFolderPath(smRoot),
                            "Programs");
                        Directory.CreateDirectory(smDir);
                        string smLnk = System.IO.Path.Combine(smDir, "PolyKit.lnk");
                        CreateShortcut(smLnk, mainExePath, installDir, "PolyKit Student Companion");
                        TrySetShortcutAppUserModelId(smLnk, APP_USER_MODEL_ID);
                    }

                    report(96, "Registering PolyKit files with Explorer...");
                    RegisterFileTypes(installDir, systemWide);

                    report(97, "Registering with Windows Installed Apps...");
                    long totalBytes = ComputeDirectorySize(installDir);
                    int sizeKb = (int)Math.Max(1024, totalBytes / 1024);
                    RegistryKey regRoot = systemWide ? Registry.LocalMachine : Registry.CurrentUser;
                    using (RegistryKey key = regRoot.CreateSubKey(UNINSTALL_REG_KEY))
                    {
                        if (key != null)
                        {
                            key.SetValue("DisplayName", "PolyKit");
                            key.SetValue("DisplayVersion", GetAppVersion());
                            key.SetValue("Publisher", "PolyKit Community");
                            key.SetValue("DisplayIcon", mainExePath + ",0");
                            key.SetValue("InstallLocation", installDir);
                            key.SetValue("InstallScope", systemWide ? "machine" : "user");
                            key.SetValue("UninstallString", "\"" + uninstallerPath + "\" --uninstall");
                            key.SetValue("QuietUninstallString", "\"" + uninstallerPath + "\" --uninstall");
                            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                            key.SetValue("EstimatedSize", sizeKb, RegistryValueKind.DWord);
                        }
                    }
                }

                report(100, "Installation complete!");
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempRoot)) Directory.Delete(tempRoot, true);
                }
                catch { }
            }
        }

        public static void PerformUninstallCore(string installDir, bool systemWide, bool removeUserData, ProgressCallback report)
        {
            report(10, "Closing running PolyKit processes...");
            KillRunningPolyKit(installDir);

            report(30, "Removing shortcuts...");
            string[] desktopCandidates = new string[]
            {
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "PolyKit.lnk"),
                systemWide ? System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), "PolyKit.lnk") : null
            };
            foreach (string lnk in desktopCandidates)
            {
                if (!string.IsNullOrEmpty(lnk))
                {
                    try { if (File.Exists(lnk)) File.Delete(lnk); } catch { }
                }
            }

            string[] startMenuCandidates = new string[]
            {
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", "PolyKit.lnk"),
                systemWide ? System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu), "Programs", "PolyKit.lnk") : null
            };
            foreach (string lnk in startMenuCandidates)
            {
                if (!string.IsNullOrEmpty(lnk))
                {
                    try { if (File.Exists(lnk)) File.Delete(lnk); } catch { }
                }
            }

            report(50, "Removing Windows registry entry...");
            UnregisterFileTypes(systemWide);
            try
            {
                if (systemWide)
                {
                    Registry.LocalMachine.DeleteSubKeyTree(UNINSTALL_REG_KEY, false);
                }
                else
                {
                    Registry.CurrentUser.DeleteSubKeyTree(UNINSTALL_REG_KEY, false);
                }
            }
            catch { }

            try
            {
                using (RegistryKey runKey = Registry.CurrentUser.OpenSubKey(RUN_REG_KEY, true))
                {
                    if (runKey != null)
                    {
                        runKey.DeleteValue("PolyKit", false);
                        runKey.DeleteValue(APP_USER_MODEL_ID, false);
                        runKey.DeleteValue("electron.app.PolyKit", false);
                    }
                }
            }
            catch { }

            report(72, "Removing installed application files...");
            LockedFiles.MoveAside(installDir);
            string selfPath = Assembly.GetExecutingAssembly().Location;
            if (!string.IsNullOrEmpty(installDir) && Directory.Exists(installDir))
            {
                string[] files = Directory.GetFiles(installDir, "*", SearchOption.TopDirectoryOnly);
                foreach (string f in files)
                {
                    if (string.Equals(f, selfPath, StringComparison.OrdinalIgnoreCase)) continue;
                    try { File.Delete(f); } catch { }
                }
                string[] dirs = Directory.GetDirectories(installDir, "*", SearchOption.TopDirectoryOnly);
                foreach (string d in dirs)
                {
                    try { Directory.Delete(d, true); } catch { }
                }
            }

            if (removeUserData)
            {
                report(88, "Deleting your PolyKit data...");
                RemoveUserData();
            }

            report(95, "Scheduling uninstaller cleanup...");
            ScheduleSelfDelete(installDir);
            report(100, "PolyKit has been removed.");
        }

        // The uninstaller runs from the install folder, and while it is open Windows keeps it and the
        // d3dcompiler_47.dll that its window loads from that folder locked, so neither can go yet. A hidden
        // PowerShell waits until nothing runs from the folder any more (the uninstaller, or its elevated
        // copy, closing), then removes the whole folder. Only cmd's old timed delete is left if PowerShell
        // can't start.
        private static void ScheduleSelfDelete(string installDir)
        {
            try
            {
                string selfPath = Assembly.GetExecutingAssembly().Location;
                if (string.IsNullOrEmpty(installDir) || !selfPath.StartsWith(installDir, StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }
                string dir = installDir.TrimEnd('\\');
                string quoted = "'" + dir.Replace("'", "''") + "'";
                string script =
                    "$d = " + quoted + "; $n = 0; " +
                    "while ($n -lt 3600 -and (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($d + '\\', [StringComparison]::OrdinalIgnoreCase) })) { Start-Sleep -Seconds 1; $n++ }; " +
                    "Start-Sleep -Milliseconds 500; " +
                    "Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue";
                string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand " + encoded;
                psi.WorkingDirectory = System.IO.Path.GetTempPath();
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            catch
            {
                ScheduleSelfDeleteWithCmd(installDir);
            }
        }

        private static void ScheduleSelfDeleteWithCmd(string installDir)
        {
            try
            {
                string selfPath = Assembly.GetExecutingAssembly().Location;
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "cmd.exe";
                psi.Arguments = string.Format("/c ping 127.0.0.1 -n 3 > nul & del /f /q \"{0}\" & rmdir /s /q \"{1}\"", selfPath, installDir);
                psi.WorkingDirectory = System.IO.Path.GetTempPath();
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            catch { }
        }

        // The app keeps everything (settings, notes, decks, downloads, its Chromium cache) in
        // %APPDATA%\PolyKit. Only that one folder goes, and only when the person ticked the box.
        private static void RemoveUserData()
        {
            try
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                if (string.IsNullOrEmpty(appData)) return;
                string dataDir = System.IO.Path.Combine(appData, "PolyKit");
                DeleteTreeBestEffort(dataDir);
            }
            catch { }
        }

        // Deletes what it can, file by file, so one locked or read-only file doesn't keep the rest.
        private static void DeleteTreeBestEffort(string dir)
        {
            if (!Directory.Exists(dir)) return;
            try
            {
                foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try
                    {
                        File.SetAttributes(f, FileAttributes.Normal);
                        File.Delete(f);
                    }
                    catch { }
                }
            }
            catch { }
            try { Directory.Delete(dir, true); } catch { }
        }

        private static long ComputeDirectorySize(string dir)
        {
            long total = 0;
            try
            {
                foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try { total += new FileInfo(f).Length; } catch { }
                }
            }
            catch { }
            return total;
        }
    }
}
