using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Texture;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Textures;
using Newtonsoft.Json;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace Extractor.Modes;

public static class TextureMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;
        var options = new ExportOptions(textureFormat: ETextureFormat.Png, exportHdrTexturesAsHdr: false);

        Parallel.ForEach(inputs, new ParallelOptions { MaxDegreeOfParallelism = 4 }, assetPath =>
        {
            var relPng = ExtractorContext.ToRelativeContentPath(assetPath, ".png");
            var relMeta = ExtractorContext.ToRelativeContentPath(assetPath, ".tex.json");
            var outPng = Path.Combine(outDir, "textures", relPng);
            var outMeta = Path.Combine(outDir, "textures", relMeta);
            Directory.CreateDirectory(Path.GetDirectoryName(outPng)!);

            try
            {
                var pkg = provider.LoadPackage(assetPath);
                var tex = pkg.GetExports().OfType<UTexture>().FirstOrDefault();
                if (tex == null)
                {
                    Interlocked.Increment(ref err);
                    Console.Error.WriteLine($"[texture][ERR] {assetPath}: no UTexture export found");
                    return;
                }

                var decoded = tex.Decode(options);
                if (decoded == null)
                {
                    Interlocked.Increment(ref err);
                    Console.Error.WriteLine($"[texture][ERR] {assetPath}: Decode returned null");
                    return;
                }

                SaveCTextureAsPng(decoded, outPng);
                File.WriteAllText(outMeta, JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    name = tex.Name,
                    width = decoded.Width,
                    height = decoded.Height,
                    pixelFormat = tex.Format.ToString(),
                    decodedFormat = decoded.PixelFormat.ToString(),
                    srgb = tex.SRGB
                }, Formatting.Indented));

                manifest.Record(assetPath, "texture", outPng);
                manifest.Record(assetPath, "texture", outMeta);
                Interlocked.Increment(ref ok);
            }
            catch (Exception ex)
            {
                Interlocked.Increment(ref err);
                Console.Error.WriteLine($"[texture][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        });

        Console.WriteLine($"[texture] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }

    private static void SaveCTextureAsPng(CTexture tex, string outPng)
    {
        switch (tex.PixelFormat)
        {
            case EPixelFormat.PF_R8G8B8A8:
            {
                using var img = Image.LoadPixelData<Rgba32>(tex.Data, tex.Width, tex.Height);
                img.SaveAsPng(outPng);
                return;
            }
            case EPixelFormat.PF_B8G8R8A8:
            case EPixelFormat.PF_A8R8G8B8:
            {
                using var img = Image.LoadPixelData<Bgra32>(tex.Data, tex.Width, tex.Height);
                img.SaveAsPng(outPng);
                return;
            }
            case EPixelFormat.PF_G8:
            case EPixelFormat.PF_R8:
            {
                using var img = Image.LoadPixelData<L8>(tex.Data, tex.Width, tex.Height);
                img.SaveAsPng(outPng);
                return;
            }
            case EPixelFormat.PF_A16B16G16R16:
            case EPixelFormat.PF_R16G16B16A16_UINT:
            {
                var rgba = new byte[tex.Width * tex.Height * 4];
                var span = MemoryMarshal.Cast<byte, ushort>(tex.Data);
                for (int i = 0; i < rgba.Length && i < span.Length; i++)
                {
                    rgba[i] = (byte)(span[i] >> 8);
                }
                using var img = Image.LoadPixelData<Rgba32>(rgba, tex.Width, tex.Height);
                img.SaveAsPng(outPng);
                return;
            }
            case EPixelFormat.PF_FloatRGBA:
            {
                var rgba = new byte[tex.Width * tex.Height * 4];
                var span = MemoryMarshal.Cast<byte, Half>(tex.Data);
                for (int i = 0; i < rgba.Length && i < span.Length; i++)
                {
                    float v = Math.Clamp((float)span[i], 0f, 1f);
                    rgba[i] = (byte)Math.Round(v * 255f);
                }
                using var img = Image.LoadPixelData<Rgba32>(rgba, tex.Width, tex.Height);
                img.SaveAsPng(outPng);
                return;
            }
            default:
                throw new NotSupportedException($"Unsupported decoded pixel format for ImageSharp PNG: {tex.PixelFormat}");
        }
    }
}
