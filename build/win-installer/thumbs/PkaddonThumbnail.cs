using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Web.Script.Serialization;

[assembly: ComVisible(false)]

// Explorer's picture of a .pkaddon file: PolyKit's addon page with the addon's own logo on it. It follows
// src/services/pkaddonIcon.js. It only reads the file; on any problem it fails, and Explorer shows the type's icon.
namespace PolyKit
{
    [ComVisible(true), Guid("b824b49d-22ac-4161-ac8a-9916e8fa3f7f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IInitializeWithStream
    {
        void Initialize(IStream stream, uint mode);
    }

    [ComVisible(true), Guid("e357fccd-a995-4576-b01f-234630154e96"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IThumbnailProvider
    {
        void GetThumbnail(uint size, out IntPtr bitmap, out int alphaType);
    }

    [ComVisible(true), Guid("7C1B7E52-4B55-4B0E-9F0B-1E1B5A2C9D41"), ClassInterface(ClassInterfaceType.None), ProgId("PolyKit.PkaddonThumbnail")]
    public class PkaddonThumbnail : IInitializeWithStream, IThumbnailProvider
    {
        private const int MaxPackageBytes = 20 * 1024 * 1024;
        private const int MaxJsonBytes = 120 * 1024 * 1024;
        private const int MaxLogoBytes = 256 * 1024;
        private const int WtsatArgb = 2;

        private byte[] package;

        public void Initialize(IStream stream, uint mode)
        {
            using (MemoryStream all = new MemoryStream())
            {
                byte[] chunk = new byte[65536];
                IntPtr read = Marshal.AllocHGlobal(sizeof(int));
                try
                {
                    while (true)
                    {
                        stream.Read(chunk, chunk.Length, read);
                        int n = Marshal.ReadInt32(read);
                        if (n <= 0) break;
                        all.Write(chunk, 0, n);
                        if (all.Length > MaxPackageBytes) throw new InvalidDataException("Too large.");
                    }
                }
                finally { Marshal.FreeHGlobal(read); }
                package = all.ToArray();
            }
        }

        public void GetThumbnail(uint size, out IntPtr bitmap, out int alphaType)
        {
            using (Bitmap picture = Draw(package, (int)Math.Max(16, Math.Min(512, size))))
            {
                bitmap = ToDib(picture);
            }
            alphaType = WtsatArgb;
        }

        /// <summary>The logo's PNG bytes; throws when the file is not an addon with a usable one.</summary>
        private static byte[] ReadLogo(byte[] bytes)
        {
            string json;
            using (GZipStream zip = new GZipStream(new MemoryStream(bytes), CompressionMode.Decompress))
            using (MemoryStream text = new MemoryStream())
            {
                byte[] chunk = new byte[65536];
                int n;
                while ((n = zip.Read(chunk, 0, chunk.Length)) > 0)
                {
                    text.Write(chunk, 0, n);
                    if (text.Length > MaxJsonBytes) throw new InvalidDataException("Too large.");
                }
                json = Encoding.UTF8.GetString(text.ToArray());
            }
            JavaScriptSerializer serializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
            var root = (Dictionary<string, object>)serializer.DeserializeObject(json);
            if ((string)root["format"] != "polykit-addon") throw new InvalidDataException("Not an addon.");
            var manifest = (Dictionary<string, object>)root["manifest"];
            var files = (Dictionary<string, object>)root["files"];
            var entry = (Dictionary<string, object>)files[(string)manifest["logo"]];
            string data = (string)entry["data"];
            if ((string)entry["encoding"] != "base64" || data.Length > MaxLogoBytes * 2) throw new InvalidDataException("No logo.");
            byte[] png = Convert.FromBase64String(data);
            // Width and height sit in the header; checked before the picture is decoded.
            if (png.Length < 33 || png.Length > MaxLogoBytes || png[0] != 0x89 || png[1] != 'P' || BigEndian(png, 16) > 512 || BigEndian(png, 20) > 512)
                throw new InvalidDataException("No logo.");
            return png;
        }

        private static uint BigEndian(byte[] b, int at)
        {
            return ((uint)b[at] << 24) | ((uint)b[at + 1] << 16) | ((uint)b[at + 2] << 8) | b[at + 3];
        }

        private static Stream Resource(string name)
        {
            return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        }

        private static Bitmap Draw(byte[] bytes, int size)
        {
            byte[] png = ReadLogo(bytes);
            Dictionary<string, object> layout;
            using (StreamReader reader = new StreamReader(Resource("polykit.frame.json")))
                layout = (Dictionary<string, object>)new JavaScriptSerializer().DeserializeObject(reader.ReadToEnd());
            var slot = (Dictionary<string, object>)layout["slot"];
            float scale = size / (float)(int)layout["size"];
            RectangleF box = new RectangleF((int)slot["x"] * scale, (int)slot["y"] * scale, (int)slot["width"] * scale, (int)slot["height"] * scale);
            float radius = (int)layout["radius"] * scale;

            Bitmap result = new Bitmap(size, size, PixelFormat.Format32bppPArgb);
            using (Graphics g = Graphics.FromImage(result))
            using (Stream frameStream = Resource("polykit.frame.png"))
            using (Image frame = Image.FromStream(frameStream))
            using (MemoryStream logoStream = new MemoryStream(png))
            using (Image logo = Image.FromStream(logoStream))
            using (GraphicsPath corners = new GraphicsPath())
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(frame, new RectangleF(0, 0, size, size));
                float d = Math.Max(1, radius * 2);
                corners.AddArc(box.Left, box.Top, d, d, 180, 90);
                corners.AddArc(box.Right - d, box.Top, d, d, 270, 90);
                corners.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
                corners.AddArc(box.Left, box.Bottom - d, d, d, 90, 90);
                corners.CloseFigure();
                g.SetClip(corners);
                g.DrawImage(logo, box);
            }
            return result;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BitmapInfoHeader
        {
            public int Size, Width, Height;
            public short Planes, BitCount;
            public int Compression, SizeImage, XPelsPerMeter, YPelsPerMeter, ClrUsed, ClrImportant;
        }

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BitmapInfoHeader info, uint usage, out IntPtr bits, IntPtr section, uint offset);

        // A 32-bit top-down DIB with premultiplied alpha, which Bitmap.GetHbitmap would flatten.
        private static IntPtr ToDib(Bitmap picture)
        {
            BitmapInfoHeader info = new BitmapInfoHeader { Size = 40, Width = picture.Width, Height = -picture.Height, Planes = 1, BitCount = 32 };
            IntPtr bits;
            IntPtr handle = CreateDIBSection(IntPtr.Zero, ref info, 0, out bits, IntPtr.Zero, 0);
            if (handle == IntPtr.Zero) throw new OutOfMemoryException();
            BitmapData data = picture.LockBits(new Rectangle(0, 0, picture.Width, picture.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            try
            {
                byte[] row = new byte[picture.Width * 4];
                for (int y = 0; y < picture.Height; y++)
                {
                    Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, row.Length);
                    Marshal.Copy(row, 0, IntPtr.Add(bits, y * row.Length), row.Length);
                }
            }
            finally { picture.UnlockBits(data); }
            return handle;
        }
    }
}
