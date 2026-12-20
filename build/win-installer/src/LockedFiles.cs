using System;
using System.IO;

namespace PolyKitInstaller
{
    // Explorer keeps the .pkaddon thumbnail DLL loaded once it has drawn a thumbnail, so it can be neither deleted
    // nor overwritten, and installing over it failed with "Access is denied". Windows does let a loaded file be
    // moved, so it goes to the temp folder (or is renamed where it is) and the new copy takes its place.
    internal static class LockedFiles
    {
        public static void MoveAside(string installDir)
        {
            if (string.IsNullOrEmpty(installDir)) return;
            string dir = Path.Combine(installDir, "resources", "filetypes");
            if (!Directory.Exists(dir)) return;
            foreach (string file in Directory.GetFiles(dir, "PkaddonThumbnail-*"))
            {
                try { File.Delete(file); continue; }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                string unique = Guid.NewGuid().ToString("N").Substring(0, 8);
                try { File.Move(file, Path.Combine(Path.GetTempPath(), "polykit-old-" + unique + ".dll")); }
                catch
                {
                    // Another drive than the temp folder: a rename in place frees the name just as well.
                    try { File.Move(file, file + "." + unique + ".old"); } catch { }
                }
            }
        }
    }
}
