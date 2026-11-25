using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using CUE4Parse.Compression;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.FileProvider;
using CUE4Parse.MappingsProvider;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Versions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Extractor;

internal sealed class CustomJsonMappingsProvider : JsonTypeMappingsProvider
{
    private readonly string _structsJson;
    private readonly string _enumsJson;

    public CustomJsonMappingsProvider(string structsJson, string enumsJson)
    {
        _structsJson = structsJson;
        _enumsJson = enumsJson;
        Reload();
    }

    public override void Load(string path, StringComparer? comparer = null) { }
    public override void Load(byte[] bytes, StringComparer? comparer = null) { }

    public override void Reload()
    {
        MappingsForGame = new TypeMappings();
        if (!string.IsNullOrWhiteSpace(_enumsJson))
            AddEnums(_enumsJson);
        if (!string.IsNullOrWhiteSpace(_structsJson))
            AddStructs(_structsJson);
    }
}

public sealed class ManifestWriter
{
    private readonly string _manifestPath;
    private readonly string _extractorCommit;
    private readonly object _lock = new();

    public ManifestWriter(string outDir)
    {
        _manifestPath = Path.Combine(outDir, "manifest.jsonl");
        _extractorCommit = ResolveGitCommit();
    }

    public void Record(string assetPath, string mode, string outPath)
    {
        var fullOutPath = Path.GetFullPath(outPath);
        var info = new FileInfo(fullOutPath);
        string sha256;
        using (var fs = File.OpenRead(fullOutPath))
        {
            sha256 = Convert.ToHexStringLower(SHA256.HashData(fs));
        }

        var line = JsonConvert.SerializeObject(new
        {
            assetPath,
            mode,
            outPath = fullOutPath,
            sha256,
            bytes = info.Length,
            extractorCommit = _extractorCommit
        }, Formatting.None);

        lock (_lock)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_manifestPath)!);
            File.AppendAllText(_manifestPath, line + "\n");
        }
    }

    private static string ResolveGitCommit()
    {
        try
        {
            var psi = new ProcessStartInfo("git", "rev-parse --short HEAD")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            if (proc == null) return "uncommitted";
            var output = proc.StandardOutput.ReadToEnd().Trim();
            proc.WaitForExit(2000);
            return proc.ExitCode == 0 && !string.IsNullOrWhiteSpace(output) ? output : "uncommitted";
        }
        catch
        {
            return "uncommitted";
        }
    }
}

public static class ExtractorContext
{
    public const string DefaultAesKeyHex = "0x92BADFE2921B376069D3DE8541696D230BA06B5E4320084DD34A26D117D2FFEE";
    private const string FallbackExtractDir = "/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2";

    public static void EnsureOodleInitialized()
    {
        if (OodleHelper.Instance is not null) return;

        var candidates = new List<string>
        {
            Path.Combine(AppContext.BaseDirectory, OodleHelper.OodleFileName),
            Path.Combine(Environment.GetEnvironmentVariable("P3R_EXTRACT_DIR") ?? FallbackExtractDir, "tools", OodleHelper.OodleFileName),
            Path.Combine(FallbackExtractDir, "tools", OodleHelper.OodleFileName)
        };

        var existing = candidates.FirstOrDefault(File.Exists);
        if (existing != null)
        {
            OodleHelper.Initialize(existing);
        }
        else
        {
            OodleHelper.Initialize();
        }
    }

    public static DefaultFileProvider CreateProvider(
        string paksDir,
        string? mappingsPath,
        bool readScriptData,
        bool readShaderMaps)
    {
        EnsureOodleInitialized();
        var versions = new VersionContainer(EGame.GAME_UE4_27);
        var provider = new DefaultFileProvider(paksDir, SearchOption.TopDirectoryOnly, versions, StringComparer.OrdinalIgnoreCase)
        {
            ReadScriptData = readScriptData,
            ReadShaderMaps = readShaderMaps
        };

        if (!string.IsNullOrWhiteSpace(mappingsPath) && mappingsPath != "-" && File.Exists(mappingsPath))
        {
            var root = JObject.Parse(File.ReadAllText(mappingsPath));
            var structsJson = root["structs"]?.ToString(Formatting.None) ?? "[]";
            var enumsJson = root["enums"]?.ToString(Formatting.None) ?? "[]";
            provider.MappingsContainer = new CustomJsonMappingsProvider(structsJson, enumsJson);
        }

        provider.Initialize();
        provider.SubmitKey(new FGuid(), new FAesKey(DefaultAesKeyHex));
        provider.Mount();
        return provider;
    }

    public static string ToRelativeContentPath(string pkgPath, string? newExt)
    {
        var clean = pkgPath.Replace('\\', '/').TrimStart('/');
        const string prefix = "P3R/Content/";
        if (clean.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            clean = clean.Substring(prefix.Length);
        }
        return newExt is null ? clean : Path.ChangeExtension(clean, newExt);
    }

    public static List<string> ResolveInputs(IEnumerable<string> rawInputs)
    {
        var result = new List<string>();
        foreach (var raw in rawInputs)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            var spec = raw.StartsWith('@') ? raw.Substring(1) : raw;

            if ((raw.StartsWith('@') || spec.EndsWith(".txt", StringComparison.OrdinalIgnoreCase) || spec.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                && File.Exists(spec))
            {
                if (spec.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                {
                    var token = JToken.Parse(File.ReadAllText(spec));
                    CollectStringsFromJson(token, result);
                }
                else
                {
                    foreach (var line in File.ReadAllLines(spec))
                    {
                        var trimmed = line.Trim();
                        if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith('#')) continue;
                        result.Add(trimmed);
                    }
                }
            }
            else
            {
                result.Add(raw.Trim());
            }
        }
        return result.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static void CollectStringsFromJson(JToken token, List<string> output)
    {
        if (token is JArray arr)
        {
            foreach (var item in arr)
            {
                if (item.Type == JTokenType.String)
                {
                    var val = item.Value<string>();
                    if (!string.IsNullOrWhiteSpace(val)) output.Add(val);
                }
            }
        }
        else if (token is JObject obj)
        {
            foreach (var prop in obj.Properties())
            {
                if (prop.Value is JArray subArr)
                {
                    CollectStringsFromJson(subArr, output);
                }
            }
        }
    }
}
