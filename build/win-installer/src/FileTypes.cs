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

        // FILE_TYPES is generated into FileTypes.g.cs from package.json build.fileAssociations at build time.
        private const string CLASSES_KEY = @"Software\Classes";
        private const string APP_CLASS_KEY = @"Software\Classes\Applications\PolyKit.exe";
        private const string SCHEME = "polykit"; // polykit:// links

        private const int SHCNE_ASSOCCHANGED = 0x08000000;
        private const uint SHCNF_IDLIST = 0x0000;

        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

        // The .pkaddon thumbnail handler (build/win-installer/thumbs/PkaddonThumbnail.cs): a .NET class Explorer runs in
        // its thumbnail host process.
        private const string THUMB_CLSID = "{7C1B7E52-4B55-4B0E-9F0B-1E1B5A2C9D41}";
        private const string THUMB_SHELLEX = @".pkaddon\ShellEx\{e357fccd-a995-4576-b01f-234630154e96}";

        private static void RegisterThumbnails(RegistryKey root, string iconDir)
        {
            try
            {
                string[] found = System.IO.Directory.GetFiles(iconDir, "PkaddonThumbnail-__POLYKIT_VERSION__.dll");
                if (found.Length == 0) return;
                var name = System.Reflection.AssemblyName.GetAssemblyName(found[0]);
                using (RegistryKey server = root.CreateSubKey(CLASSES_KEY + "\\CLSID\\" + THUMB_CLSID + "\\InprocServer32"))
                {
                    server.SetValue("", "mscoree.dll");
                    server.SetValue("ThreadingModel", "Both");
                    server.SetValue("Class", "PolyKit.PkaddonThumbnail");
                    server.SetValue("Assembly", name.FullName);
                    server.SetValue("CodeBase", new Uri(found[0]).AbsoluteUri);
                    server.SetValue("RuntimeVersion", "v4.0.30319");
                }
                using (RegistryKey handler = root.CreateSubKey(CLASSES_KEY + "\\" + THUMB_SHELLEX))
                {
                    handler.SetValue("", THUMB_CLSID);
                }
            }
            catch { }
        }

        private static void UnregisterThumbnails(RegistryKey root)
        {
            try { root.DeleteSubKeyTree(CLASSES_KEY + "\\CLSID\\" + THUMB_CLSID, false); } catch { }
            try { root.DeleteSubKeyTree(CLASSES_KEY + "\\" + THUMB_SHELLEX, false); } catch { }
            // An empty ShellEx left behind would keep the extension's key from being removed.
            try { root.DeleteSubKey(CLASSES_KEY + "\\.pkaddon\\ShellEx", false); } catch { }
        }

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

            // polykit:// links open PolyKit, from the moment it is installed.
            try
            {
                using (RegistryKey link = root.CreateSubKey(CLASSES_KEY + "\\" + SCHEME))
                {
                    link.SetValue("", "URL:PolyKit link");
                    link.SetValue("URL Protocol", "");
                    using (RegistryKey icon = link.CreateSubKey("DefaultIcon"))
                    {
                        icon.SetValue("", mainExePath + ",0");
                    }
                    SetOpenCommand(link, mainExePath);
                }
            }
            catch { }

            RegisterThumbnails(root, iconDir);
            NotifyFileTypesChanged();
        }

        /// <summary>Takes the file types back out on uninstall, leaving an extension alone if another app has claimed it since.</summary>
        public static void UnregisterFileTypes(bool systemWide)
        {
            RegistryKey root = systemWide ? Registry.LocalMachine : Registry.CurrentUser;
            UnregisterThumbnails(root);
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
            try { root.DeleteSubKeyTree(CLASSES_KEY + "\\" + SCHEME, false); } catch { }
            // The app also registers itself for this user when it runs, whichever way it was installed.
            try { Registry.CurrentUser.DeleteSubKeyTree(CLASSES_KEY + "\\" + SCHEME, false); } catch { }
            NotifyFileTypesChanged();
        }

        // Tells Explorer to read the file types again, so the icons change without a restart.
        private static void NotifyFileTypesChanged()
        {
            try { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero); } catch { }
        }
    }
}
