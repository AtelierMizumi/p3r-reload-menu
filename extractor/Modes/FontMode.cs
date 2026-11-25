using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Engine.Font;
using Newtonsoft.Json;

namespace Extractor.Modes;

public static class FontMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;

        foreach (var assetPath in inputs)
        {
            var relNoExt = ExtractorContext.ToRelativeContentPath(assetPath, null);
            var outBase = Path.Combine(outDir, "fonts", Path.ChangeExtension(relNoExt, null)!);
            Directory.CreateDirectory(Path.GetDirectoryName(outBase)!);

            try
            {
                if (assetPath.EndsWith(".ufont", StringComparison.OrdinalIgnoreCase))
                {
                    var bytes = provider.SaveAsset(assetPath);
                    var (ext, format) = DetectFontExtension(bytes);
                    var outFont = outBase + ext;
                    File.WriteAllBytes(outFont, bytes);
                    manifest.Record(assetPath, "font", outFont);

                    var metaPath = outBase + ".ufont.json";
                    File.WriteAllText(metaPath, JsonConvert.SerializeObject(new
                    {
                        package = assetPath,
                        sourceType = "ufont_raw",
                        format,
                        extension = ext,
                        bytes = bytes.Length,
                        outFile = Path.GetFullPath(outFont)
                    }, Formatting.Indented));
                    manifest.Record(assetPath, "font", metaPath);
                    ok++;
                    continue;
                }

                var pkg = provider.LoadPackage(assetPath);
                var exports = pkg.GetExports().ToList();
                var fontFaces = exports.OfType<UFontFace>().ToList();
                var fonts = exports.OfType<UFont>().ToList();

                if (fontFaces.Count == 0 && fonts.Count == 0)
                {
                    err++;
                    Console.Error.WriteLine($"[font][ERR] {assetPath}: no UFontFace or UFont export found");
                    continue;
                }

                var exportedFiles = new List<object>();

                for (int idx = 0; idx < fontFaces.Count; idx++)
                {
                    var face = fontFaces[idx];
                    var suffix = fontFaces.Count > 1 ? $"_{idx}" : "";
                    var sourceFilename = face.GetOrDefault<string>("SourceFilename");
                    var data = face.FontFaceData?.Data;
                    string? companionUfont = null;

                    if (data is not { Length: > 0 })
                    {
                        companionUfont = ResolveCompanionUfont(provider, assetPath, sourceFilename);
                        if (companionUfont != null)
                        {
                            data = provider.SaveAsset(companionUfont);
                        }
                    }

                    if (data is { Length: > 0 })
                    {
                        var (ext, format) = DetectFontExtension(data);
                        var outFont = outBase + suffix + ext;
                        File.WriteAllBytes(outFont, data);
                        manifest.Record(assetPath, "font", outFont);
                        exportedFiles.Add(new
                        {
                            exportName = face.Name,
                            exportType = face.ExportType,
                            source = companionUfont != null ? "companion_ufont" : "inline_font_face_data",
                            companionUfont,
                            sourceFilename,
                            format,
                            extension = ext,
                            bytes = data.Length,
                            outFile = Path.GetFullPath(outFont),
                            preprocessedGlyphCount = face.FontFaceData?.PreprocessedFontGeometries?.Length ?? 0
                        });
                    }
                    else
                    {
                        exportedFiles.Add(new
                        {
                            exportName = face.Name,
                            exportType = face.ExportType,
                            format = "external_or_empty",
                            sourceFilename,
                            loadingPolicy = face.GetOrDefault<object>("LoadingPolicy")?.ToString(),
                            hinting = face.GetOrDefault<object>("Hinting")?.ToString()
                        });
                    }
                }

                foreach (var font in fonts)
                {
                    exportedFiles.Add(new
                    {
                        exportName = font.Name,
                        exportType = font.ExportType,
                        charRemapCount = font.CharRemap?.Count ?? 0,
                        properties = font.Properties.ToDictionary(p => p.Name.Text, p => p.Tag?.GenericValue)
                    });
                }

                var fontMetaPath = outBase + ".font.json";
                File.WriteAllText(fontMetaPath, JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    fontFaceCount = fontFaces.Count,
                    fontCount = fonts.Count,
                    items = exportedFiles
                }, Formatting.Indented));
                manifest.Record(assetPath, "font", fontMetaPath);
                ok++;
            }
            catch (Exception ex)
            {
                err++;
                Console.Error.WriteLine($"[font][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[font] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }

    private static string? ResolveCompanionUfont(DefaultFileProvider provider, string assetPath, string? sourceFilename)
    {
        var sameStem = Path.ChangeExtension(assetPath, ".ufont");
        if (sameStem != null && provider.Files.ContainsKey(sameStem))
            return sameStem;

        if (!string.IsNullOrWhiteSpace(sourceFilename))
        {
            var normalized = sourceFilename.Replace('\\', '/');
            const string marker = "/Content/";
            var idx = normalized.IndexOf(marker, StringComparison.OrdinalIgnoreCase);
            if (idx >= 0)
            {
                var candidate = "P3R/Content/" + normalized.Substring(idx + marker.Length);
                if (provider.Files.ContainsKey(candidate))
                    return candidate;
            }
        }

        return null;
    }

    private static (string Extension, string Format) DetectFontExtension(byte[] data)
    {
        if (data.Length >= 4)
        {
            if (data[0] == 0x00 && data[1] == 0x01 && data[2] == 0x00 && data[3] == 0x00)
                return (".ttf", "TrueType");
            if (data[0] == (byte)'t' && data[1] == (byte)'r' && data[2] == (byte)'u' && data[3] == (byte)'e')
                return (".ttf", "TrueType-Apple");
            if (data[0] == (byte)'O' && data[1] == (byte)'T' && data[2] == (byte)'T' && data[3] == (byte)'O')
                return (".otf", "OpenType-CFF");
            if (data[0] == (byte)'t' && data[1] == (byte)'t' && data[2] == (byte)'c' && data[3] == (byte)'f')
                return (".ttc", "TrueType-Collection");
            if (data[0] == (byte)'w' && data[1] == (byte)'O' && data[2] == (byte)'F' && data[3] == (byte)'F')
                return (".woff", "WOFF");
            if (data[0] == (byte)'w' && data[1] == (byte)'O' && data[2] == (byte)'F' && data[3] == (byte)'2')
                return (".woff2", "WOFF2");
        }
        return (".ufont", "Unknown");
    }
}
