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
    public class InstallLaunchOptions
    {
        public bool UninstallMode;
        public bool ElevatedInstall;
        public bool ElevatedUninstall;
        public bool SystemWide;
        public bool CreateDesktop = true;
        public bool CreateStartMenu = true;
        public bool RemoveUserData;
        public string TargetDir;
        public string PreviewDir;
        public string SilentTestDir;
    }

    public partial class Program
    {
        private const string APP_VERSION = "__POLYKIT_VERSION__";
        private const string APP_INSTALL_SIZE_MB = "__POLYKIT_INSTALL_SIZE_MB__";
        private const string MAGIC_TRAILER = "PKIT7Z01";
        private const string APP_USER_MODEL_ID = "app.polykit.desktop";
        private const string UNINSTALL_REG_KEY = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\PolyKit";
        private const string RUN_REG_KEY = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RESOURCE_ICON = "polykit.icon.png";
        private const string RESOURCE_7ZA = "polykit.7za.exe";

        [STAThread]
        public static int Main(string[] args)
        {
            InstallLaunchOptions opts = ParseArgs(args);

            try
            {
                if (!string.IsNullOrEmpty(opts.SilentTestDir))
                {
                    return RunSilentExtractionTest(opts.SilentTestDir);
                }

                Application app = new Application();
                app.ShutdownMode = ShutdownMode.OnExplicitShutdown;

                InstallerWindow win = new InstallerWindow(opts);
                if (!string.IsNullOrEmpty(opts.PreviewDir))
                {
                    win.RenderAllPreviewScreens(opts.PreviewDir);
                    return 0;
                }

                app.MainWindow = win;
                win.Show();
                win.HandlePostShowActions();
                app.Run();
                return 0;
            }
            catch (Exception ex)
            {
                if (!string.IsNullOrEmpty(opts.PreviewDir))
                {
                    Directory.CreateDirectory(opts.PreviewDir);
                    File.WriteAllText(System.IO.Path.Combine(opts.PreviewDir, "error.txt"), ex.ToString());
                }
                else
                {
                    MessageBox.Show(ex.ToString(), "PolyKit Setup Startup Error", MessageBoxButton.OK, MessageBoxImage.Error);
                }
                return 1;
            }
        }

        private static InstallLaunchOptions ParseArgs(string[] args)
        {
            InstallLaunchOptions opts = new InstallLaunchOptions();
            for (int i = 0; i < args.Length; i++)
            {
                string a = (args[i] ?? "").Trim();
                if (string.Equals(a, "--uninstall", StringComparison.OrdinalIgnoreCase))
                {
                    opts.UninstallMode = true;
                }
                else if (string.Equals(a, "--remove-data", StringComparison.OrdinalIgnoreCase))
                {
                    opts.RemoveUserData = true;
                }
                else if (string.Equals(a, "--elevated-install", StringComparison.OrdinalIgnoreCase))
                {
                    opts.ElevatedInstall = true;
                }
                else if (string.Equals(a, "--elevated-uninstall", StringComparison.OrdinalIgnoreCase))
                {
                    opts.ElevatedUninstall = true;
                    opts.UninstallMode = true;
                }
                else if (string.Equals(a, "--scope", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    string val = (args[++i] ?? "").Trim();
                    opts.SystemWide = string.Equals(val, "machine", StringComparison.OrdinalIgnoreCase);
                }
                else if (string.Equals(a, "--dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.TargetDir = args[++i];
                }
                else if (string.Equals(a, "--desktop", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.CreateDesktop = string.Equals(args[++i], "1", StringComparison.OrdinalIgnoreCase);
                }
                else if (string.Equals(a, "--startmenu", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.CreateStartMenu = string.Equals(args[++i], "1", StringComparison.OrdinalIgnoreCase);
                }
                else if (string.Equals(a, "--preview-screens", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.PreviewDir = args[++i];
                }
                else if (string.Equals(a, "--silent-test", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.SilentTestDir = args[++i];
                }
            }
            // The copy installed as "Uninstall PolyKit.exe" is only ever the uninstaller, whatever it is
            // started with: an old Installed apps entry may start it with NSIS switches like /currentuser.
            if (!opts.ElevatedInstall && string.IsNullOrEmpty(opts.PreviewDir) && string.IsNullOrEmpty(opts.SilentTestDir))
            {
                try
                {
                    string self = System.IO.Path.GetFileName(Assembly.GetExecutingAssembly().Location);
                    if (string.Equals(self, "Uninstall PolyKit.exe", StringComparison.OrdinalIgnoreCase)) opts.UninstallMode = true;
                }
                catch { }
            }
            return opts;
        }

        public static string GetAppVersion()
        {
            if (APP_VERSION.IndexOf("__POLYKIT", StringComparison.Ordinal) >= 0)
            {
                return "2.0.0";
            }
            return APP_VERSION;
        }

        public static string GetInstallSizeBadgeText()
        {
            if (APP_INSTALL_SIZE_MB.IndexOf("__POLYKIT", StringComparison.Ordinal) >= 0)
            {
                return "x64 · ~300 MB";
            }
            return "x64 · ~" + APP_INSTALL_SIZE_MB + " MB";
        }

        public static string GetUserInstallDir()
        {
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return System.IO.Path.Combine(localApp, "Programs", "PolyKit");
        }

        public static string GetMachineInstallDir()
        {
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return System.IO.Path.Combine(progFiles, "PolyKit");
        }

        public static bool IsRunningAsAdmin()
        {
            try
            {
                using (WindowsIdentity id = WindowsIdentity.GetCurrent())
                {
                    WindowsPrincipal principal = new WindowsPrincipal(id);
                    return principal.IsInRole(WindowsBuiltInRole.Administrator);
                }
            }
            catch
            {
                return false;
            }
        }

        public static bool PathNeedsElevation(string path)
        {
            if (string.IsNullOrEmpty(path)) return false;
            try
            {
                string full = System.IO.Path.GetFullPath(path).TrimEnd('\\') + "\\";
                string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles).TrimEnd('\\') + "\\";
                string pfx86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86).TrimEnd('\\') + "\\";
                if (!string.IsNullOrEmpty(pf) && full.StartsWith(pf, StringComparison.OrdinalIgnoreCase)) return true;
                if (!string.IsNullOrEmpty(pfx86) && full.StartsWith(pfx86, StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch { }
            return false;
        }

        public static bool DetectSystemWideInstall(string installDir)
        {
            try
            {
                using (RegistryKey hkcu = Registry.CurrentUser.OpenSubKey(UNINSTALL_REG_KEY))
                {
                    if (hkcu != null)
                    {
                        object loc = hkcu.GetValue("InstallLocation");
                        if (loc != null && string.Equals(loc.ToString().TrimEnd('\\'), (installDir ?? "").TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                        {
                            return false;
                        }
                    }
                }
                using (RegistryKey hklm = Registry.LocalMachine.OpenSubKey(UNINSTALL_REG_KEY))
                {
                    if (hklm != null)
                    {
                        return true;
                    }
                }
            }
            catch { }
            return PathNeedsElevation(installDir);
        }
    }
}
