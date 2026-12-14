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
        public static bool TryReadPayloadHeader(string exePath, out long stubSize, out long payloadLength)
        {
            stubSize = 0;
            payloadLength = 0;
            FileInfo fi = new FileInfo(exePath);
            if (!fi.Exists || fi.Length < 16)
            {
                return false;
            }
            using (FileStream fs = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                fs.Seek(-16, SeekOrigin.End);
                byte[] footer = new byte[16];
                int read = fs.Read(footer, 0, 16);
                if (read != 16) return false;
                string magic = Encoding.ASCII.GetString(footer, 8, 8);
                if (!string.Equals(magic, MAGIC_TRAILER, StringComparison.Ordinal))
                {
                    return false;
                }
                payloadLength = BitConverter.ToInt64(footer, 0);
                if (payloadLength <= 0 || payloadLength > fi.Length - 16)
                {
                    return false;
                }
                stubSize = fi.Length - 16 - payloadLength;
                return stubSize > 0;
            }
        }

        public static BitmapImage LoadEmbeddedIcon()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(RESOURCE_ICON))
            {
                if (s == null) return null;
                MemoryStream ms = new MemoryStream();
                s.CopyTo(ms);
                ms.Position = 0;
                BitmapImage bmp = new BitmapImage();
                bmp.BeginInit();
                bmp.CacheOption = BitmapCacheOption.OnLoad;
                bmp.StreamSource = ms;
                bmp.EndInit();
                bmp.Freeze();
                return bmp;
            }
        }

        public static void ExtractResourceToFile(string resourceName, string targetPath)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(resourceName))
            {
                if (s == null)
                {
                    throw new InvalidOperationException("Missing embedded resource: " + resourceName);
                }
                using (FileStream fs = new FileStream(targetPath, FileMode.Create, FileAccess.Write))
                {
                    s.CopyTo(fs);
                }
            }
        }

        private static int RunSilentExtractionTest(string targetDir)
        {
            try
            {
                string exePath = Assembly.GetExecutingAssembly().Location;
                long stubSize;
                long payloadLen;
                if (!TryReadPayloadHeader(exePath, out stubSize, out payloadLen))
                {
                    Console.Error.WriteLine("No embedded SFX payload trailer found.");
                    return 2;
                }

                PerformInstallCore(
                    targetDir,
                    false,
                    false,
                    false,
                    true,
                    delegate(int pct, string msg) { });

                string mainExe = System.IO.Path.Combine(targetDir, "PolyKit.exe");
                string uninstExe = System.IO.Path.Combine(targetDir, "Uninstall PolyKit.exe");
                if (!File.Exists(mainExe) || !File.Exists(uninstExe))
                {
                    Console.Error.WriteLine("Expected extracted PolyKit.exe and Uninstall PolyKit.exe missing.");
                    return 3;
                }
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex.ToString());
                return 1;
            }
        }
    }
}
