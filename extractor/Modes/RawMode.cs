using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using CUE4Parse.FileProvider;

namespace Extractor.Modes;

public static class RawMode
{
    private static readonly string[] CompanionExts = [".uexp", ".ubulk", ".uptnl"];

    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;

        Parallel.ForEach(inputs, new ParallelOptions { MaxDegreeOfParallelism = 4 }, assetPath =>
        {
            var rel = ExtractorContext.ToRelativeContentPath(assetPath, null);
            var outPath = Path.Combine(outDir, "raw", rel);
            Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);

            try
            {
                var bytes = provider.SaveAsset(assetPath);
                File.WriteAllBytes(outPath, bytes);
                manifest.Record(assetPath, "raw", outPath);

                var stem = Path.ChangeExtension(assetPath, null);
                var outStem = Path.ChangeExtension(outPath, null);
                if (stem != null && outStem != null)
                {
                    foreach (var compExt in CompanionExts)
                    {
                        var compAsset = stem + compExt;
                        if (!provider.Files.ContainsKey(compAsset)) continue;

                        var compBytes = provider.SaveAsset(compAsset);
                        var compOut = outStem + compExt;
                        File.WriteAllBytes(compOut, compBytes);
                        manifest.Record(compAsset, "raw", compOut);
                    }
                }

                Interlocked.Increment(ref ok);
            }
            catch (Exception ex)
            {
                Interlocked.Increment(ref err);
                Console.Error.WriteLine($"[raw][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        });

        Console.WriteLine($"[raw] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }
}
