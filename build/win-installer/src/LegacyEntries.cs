using System;
using System.IO;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace PolyKitInstaller
{
    // Older PolyKit builds were installed by electron-builder's NSIS installer, which lists the app in
    // Installed apps under a GUID key as "PolyKit <version>". This installer uses the key "PolyKit" and
    // installs into the same folder, so the old entry was left behind, still pointing at
    // "Uninstall PolyKit.exe", which is now this program (pressing its Uninstall opened the installer).
    // Install and uninstall both take such entries away, but only when the folder they point at is this
    // one, is gone, or no longer holds PolyKit: an older copy that still lives somewhere else is left for
    // its own uninstaller.
    public partial class Program
    {
        private const string UNINSTALL_ROOT_KEY = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";
        private static readonly Regex OLD_DISPLAY_NAME = new Regex(@"^PolyKit( \d[\w.+-]*)?$", RegexOptions.IgnoreCase);
        private static readonly Regex GUID_NAME = new Regex(@"^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$", RegexOptions.IgnoreCase);

        public static void RemoveOldInstallEntries(string installDir, bool systemWide)
        {
            RemoveOldInstallEntries(Registry.CurrentUser, installDir);
            if (systemWide) RemoveOldInstallEntries(Registry.LocalMachine, installDir);
        }

        private static void RemoveOldInstallEntries(RegistryKey root, string installDir)
        {
            string[] names;
            try
            {
                using (RegistryKey uninstall = root.OpenSubKey(UNINSTALL_ROOT_KEY))
                {
                    if (uninstall == null) return;
                    names = uninstall.GetSubKeyNames();
                }
            }
            catch { return; }

            foreach (string name in names)
            {
                if (string.Equals(name, "PolyKit", StringComparison.OrdinalIgnoreCase)) continue; // this installer's own entry
                try
                {
                    string location;
                    using (RegistryKey entry = root.OpenSubKey(UNINSTALL_ROOT_KEY + "\\" + name))
                    {
                        if (entry == null || !IsOldPolyKitEntry(entry)) continue;
                        location = OldEntryFolder(entry);
                    }
                    if (!CanForgetOldEntry(location, installDir)) continue;

                    root.DeleteSubKeyTree(UNINSTALL_ROOT_KEY + "\\" + name, false);
                    // electron-builder also kept the install folder under Software\<its GUID>.
                    if (GUID_NAME.IsMatch(name))
                    {
                        try { root.DeleteSubKeyTree(@"Software\" + name.Trim('{', '}'), false); } catch { }
                    }
                }
                catch { }
            }
        }

        private static bool IsOldPolyKitEntry(RegistryKey entry)
        {
            string displayName = (entry.GetValue("DisplayName") as string ?? "").Trim();
            if (!OLD_DISPLAY_NAME.IsMatch(displayName)) return false;
            string uninstall = entry.GetValue("UninstallString") as string ?? "";
            return uninstall.IndexOf("Uninstall PolyKit.exe", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static string OldEntryFolder(RegistryKey entry)
        {
            string location = (entry.GetValue("InstallLocation") as string ?? "").Trim().Trim('"');
            if (location.Length > 0) return location;
            string uninstall = (entry.GetValue("UninstallString") as string ?? "").Trim();
            int end = uninstall.IndexOf("Uninstall PolyKit.exe", StringComparison.OrdinalIgnoreCase);
            if (end <= 0) return "";
            return uninstall.Substring(0, end).Trim().Trim('"').TrimEnd('\\', '/');
        }

        private static bool CanForgetOldEntry(string location, string installDir)
        {
            if (string.IsNullOrEmpty(location)) return true;
            if (string.Equals(location.TrimEnd('\\', '/'), (installDir ?? "").TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase)) return true;
            try
            {
                return !File.Exists(System.IO.Path.Combine(location, "PolyKit.exe"));
            }
            catch
            {
                return false;
            }
        }
    }
}
