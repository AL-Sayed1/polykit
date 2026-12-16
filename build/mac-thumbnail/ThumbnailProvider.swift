import AppKit
import QuickLookThumbnailing

// Finder's picture of a .pkaddon file: PolyKit's addon page with the addon's own logo on it. It follows
// src/services/pkaddonIcon.js. It only reads the file; on any problem Finder shows the type's icon.
@objc(ThumbnailProvider)
final class ThumbnailProvider: QLThumbnailProvider {
    private struct Failed: Error {}
    private static let maxPackageBytes = 20 * 1024 * 1024
    private static let maxJsonBytes = 120 * 1024 * 1024
    private static let maxLogoBytes = 256 * 1024

    override func provideThumbnail(for request: QLFileThumbnailRequest, _ handler: @escaping (QLThumbnailReply?, Error?) -> Void) {
        do {
            let logo = try Self.readLogo(request.fileURL)
            let bundle = Bundle(for: ThumbnailProvider.self)
            guard let frameURL = bundle.url(forResource: "pkaddon-frame", withExtension: "png"),
                  let frame = NSImage(contentsOf: frameURL),
                  let layoutURL = bundle.url(forResource: "pkaddon-frame", withExtension: "json"),
                  let layout = try JSONSerialization.jsonObject(with: Data(contentsOf: layoutURL)) as? [String: Any],
                  let full = layout["size"] as? Double,
                  let slot = layout["slot"] as? [String: Double],
                  let radius = layout["radius"] as? Double
            else { throw Failed() }

            let side = min(request.maximumSize.width, request.maximumSize.height)
            let size = CGSize(width: side, height: side)
            handler(QLThumbnailReply(contextSize: size, currentContextDrawing: { () -> Bool in
                let scale = side / CGFloat(full)
                frame.draw(in: NSRect(origin: .zero, size: size))
                // AppKit counts from the bottom; the layout counts from the top.
                let box = NSRect(x: CGFloat(slot["x"]!) * scale,
                                 y: side - CGFloat(slot["y"]! + slot["height"]!) * scale,
                                 width: CGFloat(slot["width"]!) * scale,
                                 height: CGFloat(slot["height"]!) * scale)
                NSBezierPath(roundedRect: box, xRadius: CGFloat(radius) * scale, yRadius: CGFloat(radius) * scale).addClip()
                logo.draw(in: box)
                return true
            }), nil)
        } catch {
            handler(nil, error)
        }
    }

    private static func readLogo(_ url: URL) throws -> NSImage {
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max
        guard size <= maxPackageBytes else { throw Failed() }
        let json = try gunzip(Data(contentsOf: url))
        guard let root = try JSONSerialization.jsonObject(with: json) as? [String: Any],
              root["format"] as? String == "polykit-addon",
              let manifest = root["manifest"] as? [String: Any],
              let name = manifest["logo"] as? String,
              let files = root["files"] as? [String: Any],
              let entry = files[name] as? [String: Any],
              entry["encoding"] as? String == "base64",
              let text = entry["data"] as? String, text.utf8.count <= maxLogoBytes * 2,
              let png = Data(base64Encoded: text), png.count <= maxLogoBytes,
              let bitmap = NSBitmapImageRep(data: png), bitmap.pixelsWide <= 512, bitmap.pixelsHigh <= 512
        else { throw Failed() }
        let image = NSImage(size: NSSize(width: bitmap.pixelsWide, height: bitmap.pixelsHigh))
        image.addRepresentation(bitmap)
        return image
    }

    /// gzip is a header, a raw deflate stream and an 8-byte trailer that ends with the unpacked size.
    private static func gunzip(_ data: Data) throws -> Data {
        let b = [UInt8](data)
        guard b.count > 18, b[0] == 0x1f, b[1] == 0x8b, b[2] == 8 else { throw Failed() }
        let flags = b[3]
        var at = 10
        if flags & 4 != 0 { at += 2 + Int(b[at]) + Int(b[at + 1]) << 8 }
        for bit: UInt8 in [8, 16] where flags & bit != 0 {
            while at < b.count && b[at] != 0 { at += 1 }
            at += 1
        }
        if flags & 2 != 0 { at += 2 }
        let n = b.count
        let unpacked = Int(b[n - 4]) | Int(b[n - 3]) << 8 | Int(b[n - 2]) << 16 | Int(b[n - 1]) << 24
        guard at < n - 8, unpacked <= maxJsonBytes else { throw Failed() }
        let out = try (Data(b[at..<(n - 8)]) as NSData).decompressed(using: .zlib) as Data
        guard out.count <= maxJsonBytes else { throw Failed() }
        return out
    }
}
