using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace PolyKitInstaller
{
    // PolyKit's own file types in Explorer: their names, their icons, and PolyKit opening them on a
    // double-click. electron-builder only writes these from its NSIS installer, and PolyKit ships this
    // installer instead, so it writes them here: under HKCU\Software\Classes for a per-user install and
    // HKLM\Software\Classes for a system-wide one. The list must match build.fileAssociations in
    // package.json (a test checks it), and the icons come from resources\filetypes, which
    // build.win.extraResources puts there.
    public partial class Program
    {
        private sealed class PolyKitFileType
        {
            public readonly string Ext;
            public readonly string ProgId;
            public readonly string Name;
            public readonly string Mime;
            public readonly string Icon;

            public PolyKitFileType(string ext, string progId, string name, string mime, string icon)
            {
                Ext = ext;
                ProgId = progId;
                Name = name;
                Mime = mime;
                Icon = icon;
            }
        }

        private static readonly PolyKitFileType[] FILE_TYPES = new PolyKitFileType[]
        {
            new PolyKitFileType(".pkaddon", "PolyKit.Addon", "PolyKit Addon", "application/x-polykit-addon", "pkaddon.ico"),
            new PolyKitFileType(".polydeck", "PolyKit.Deck", "PolyKit Deck", "application/x-polykit-deck", "polydeck.ico"),
            new PolyKitFileType(".polynote", "PolyKit.Notebook", "PolyKit Notebook", "application/x-polykit-notebook", "polynote.ico"),
            new PolyKitFileType(".pkwidget", "PolyKit.Widget", "PolyKit Widget", "application/x-polykit-widget", "pkwidget.ico"),
        };

        private const string CLASSES_KEY = @"Software\Classes";
        private const string APP_CLASS_KEY = @"Software\Classes\Applications\PolyKit.exe";

        private const int SHCNE_ASSOCCHANGED = 0x08000000;
        private const uint SHCNF_IDLIST = 0x0000;

        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

        private static string OpenCommand(string mainExePath)
        {
            return "\"" + mainExePath + "\" \"%1\"";
        }

        private static void SetOpenCommand(RegistryKey parent, string mainExePath)
        {
            using (RegistryKey shell = parent.CreateSubKey("shell"))
            {
                shell.SetValue("", "open");
                using (RegistryKey command = shell.CreateSubKey(@"open\command"))
                {
                    command.SetValue("", OpenCommand(mainExePath));
                }
            }
        }

        /// <summary>Gives each PolyKit file type its name and icon, and opens it in PolyKit. Failures are left out quietly: PolyKit works without them.</summary>
        public static void RegisterFileTypes(string installDir, bool systemWide)
        {
            RegistryKey root = systemWide ? Registry.LocalMachine : Registry.CurrentUser;
            string mainExePath = System.IO.Path.Combine(installDir, "PolyKit.exe");
            string iconDir = System.IO.Path.Combine(installDir, "resources", "filetypes");

            foreach (PolyKitFileType type in FILE_TYPES)
            {
                try
                {
                    string iconPath = System.IO.Path.Combine(iconDir, type.Icon);
                    if (!File.Exists(iconPath)) iconPath = mainExePath; // the app icon, better than a blank page

                    using (RegistryKey progId = root.CreateSubKey(CLASSES_KEY + "\\" + type.ProgId))
                    {
                        progId.SetValue("", type.Name);
                        progId.SetValue("FriendlyTypeName", type.Name);
                        using (RegistryKey icon = progId.CreateSubKey("DefaultIcon"))
                        {
                            icon.SetValue("", iconPath + ",0");
                        }
                        SetOpenCommand(progId, mainExePath);
                    }

                    using (RegistryKey ext = root.CreateSubKey(CLASSES_KEY + "\\" + type.Ext))
                    {
                        ext.SetValue("", type.ProgId);
                        ext.SetValue("Content Type", type.Mime);
                        using (RegistryKey openWith = ext.CreateSubKey("OpenWithProgids"))
                        {
                            openWith.SetValue(type.ProgId, "");
                        }
                    }
                }
                catch { }
            }

            // PolyKit in Explorer's "Open with" list for these types, by its own name.
            try
            {
                using (RegistryKey appKey = root.CreateSubKey(APP_CLASS_KEY))
                {
                    appKey.SetValue("FriendlyAppName", "PolyKit");
                    SetOpenCommand(appKey, mainExePath);
                    using (RegistryKey supported = appKey.CreateSubKey("SupportedTypes"))
                    {
                        foreach (PolyKitFileType type in FILE_TYPES)
                        {
                            supported.SetValue(type.Ext, "");
                        }
                    }
                }
            }
            catch { }

            NotifyFileTypesChanged();
        }

        /// <summary>Takes the file types back out on uninstall, leaving an extension alone if another app has claimed it since.</summary>
        public static void UnregisterFileTypes(bool systemWide)
        {
            RegistryKey root = systemWide ? Registry.LocalMachine : Registry.CurrentUser;
            foreach (PolyKitFileType type in FILE_TYPES)
            {
                try { root.DeleteSubKeyTree(CLASSES_KEY + "\\" + type.ProgId, false); } catch { }
                try
                {
                    bool empty = false;
                    using (RegistryKey ext = root.OpenSubKey(CLASSES_KEY + "\\" + type.Ext, true))
                    {
                        if (ext == null) continue;
                        if (string.Equals(ext.GetValue("") as string, type.ProgId, StringComparison.OrdinalIgnoreCase))
                        {
                            ext.DeleteValue("", false);
                            if (string.Equals(ext.GetValue("Content Type") as string, type.Mime, StringComparison.OrdinalIgnoreCase))
                            {
                                ext.DeleteValue("Content Type", false);
                            }
                        }
                        bool openWithEmpty = false;
                        using (RegistryKey openWith = ext.OpenSubKey("OpenWithProgids", true))
                        {
                            if (openWith != null)
                            {
                                openWith.DeleteValue(type.ProgId, false);
                                openWithEmpty = openWith.ValueCount == 0 && openWith.SubKeyCount == 0;
                            }
                        }
                        if (openWithEmpty) ext.DeleteSubKey("OpenWithProgids", false);
                        empty = ext.ValueCount == 0 && ext.SubKeyCount == 0;
                    }
                    if (empty) root.DeleteSubKey(CLASSES_KEY + "\\" + type.Ext, false);
                }
                catch { }
            }
            try { root.DeleteSubKeyTree(APP_CLASS_KEY, false); } catch { }
            NotifyFileTypesChanged();
        }

        // Tells Explorer to read the file types again, so the icons change without a restart.
        private static void NotifyFileTypesChanged()
        {
            try { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero); } catch { }
        }
    }
}
