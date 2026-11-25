using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CUE4Parse.FileProvider;
using Newtonsoft.Json;

namespace Extractor.Modes;

public static class JsonMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;

        Parallel.ForEach(inputs, new ParallelOptions { MaxDegreeOfParallelism = 4 }, assetPath =>
        {
            var rel = ExtractorContext.ToRelativeContentPath(assetPath, ".json");
            var outPath = Path.Combine(outDir, "json", rel);
            Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);

            try
            {
                var pkg = provider.LoadPackage(assetPath);
                var exports = pkg.GetExports().ToList();
                var json = JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    isUnversioned = pkg.Summary.bUnversioned,
                    exports
                }, Formatting.Indented);
                File.WriteAllText(outPath, json);
                manifest.Record(assetPath, "json", outPath);
                Interlocked.Increment(ref ok);
            }
            catch (Exception ex)
            {
                Interlocked.Increment(ref err);
                Console.Error.WriteLine($"[json][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        });

        Console.WriteLine($"[json] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }
}
