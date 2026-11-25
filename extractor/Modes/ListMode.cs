using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using CUE4Parse.FileProvider;
using CUE4Parse.FileProvider.Objects;
using Newtonsoft.Json;

namespace Extractor.Modes;

public static class ListMode
{
    private static readonly string[] CompanionExts = [".uexp", ".ubulk", ".uptnl"];

    public static int Execute(DefaultFileProvider provider, string outDir)
    {
        // Deduplicate multi-pak / patch entries, keeping the latest mounted entry per path.
        var deduped = new Dictionary<string, GameFile>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in provider.Files)
        {
            deduped[kv.Key] = kv.Value;
        }

        var companionsByStem = new Dictionary<string, List<(string Ext, long Size)>>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in deduped)
        {
            var ext = Path.GetExtension(kv.Key);
            if (!CompanionExts.Contains(ext, StringComparer.OrdinalIgnoreCase)) continue;

            var stem = Path.ChangeExtension(kv.Key, null)!;
            if (!companionsByStem.TryGetValue(stem, out var list))
            {
                list = [];
                companionsByStem[stem] = list;
            }
            list.Add((ext.ToLowerInvariant(), kv.Value.Size));
        }

        var packages = new List<object>();
        foreach (var kv in deduped.OrderBy(k => k.Key, StringComparer.OrdinalIgnoreCase))
        {
            var ext = Path.GetExtension(kv.Key);
            if (CompanionExts.Contains(ext, StringComparer.OrdinalIgnoreCase)) continue;

            var stem = Path.ChangeExtension(kv.Key, null);
            List<object>? companions = null;
            if (stem != null && companionsByStem.TryGetValue(stem, out var found))
            {
                companions = found
                    .OrderBy(c => c.Ext, StringComparer.Ordinal)
                    .Select(c => (object)new { ext = c.Ext, size = c.Size })
                    .ToList();
            }

            packages.Add(new
            {
                path = kv.Key,
                size = kv.Value.Size,
                companions
            });
        }

        var indexPath = Path.Combine(outDir, "index.json");
        File.WriteAllText(indexPath, JsonConvert.SerializeObject(new
        {
            totalMountedFiles = provider.Files.Count,
            totalUniqueFiles = deduped.Count,
            totalLogicalFiles = packages.Count,
            packages
        }, Formatting.Indented));

        Console.WriteLine($"[list] totalMountedFiles={provider.Files.Count} totalUniqueFiles={deduped.Count} totalLogicalFiles={packages.Count} -> {indexPath}");
        return 0;
    }
}
