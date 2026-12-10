using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Extractor.Modes;

namespace Extractor;

public static class Program
{
    public static int Main(string[] args)
    {
        if (args.Length == 0 || args[0] is "-h" or "--help")
        {
            PrintUsage();
            return args.Length == 0 ? 2 : 0;
        }

        var mode = args[0].ToLowerInvariant();
        string? paksDir = Environment.GetEnvironmentVariable("P3R_PAKS_DIR");
        string? mappingsPath = null;
        string? outDir = null;
        var rawInputs = new List<string>();
        bool readScripts = false;
        bool readShaders = false;

        for (int i = 1; i < args.Length; i++)
        {
            switch (args[i])
            {
                case "--paks" when i + 1 < args.Length:
                    paksDir = args[++i];
                    break;
                case "--mappings" when i + 1 < args.Length:
                    mappingsPath = args[++i];
                    break;
                case "--in" when i + 1 < args.Length:
                    rawInputs.Add(args[++i]);
                    break;
                case "--out" when i + 1 < args.Length:
                    outDir = args[++i];
                    break;
                case "--scripts":
                    readScripts = true;
                    break;
                case "--shaders":
                    readShaders = true;
                    break;
                default:
                    Console.Error.WriteLine($"Unknown or incomplete argument: {args[i]}");
                    return 2;
            }
        }

        if (string.IsNullOrWhiteSpace(paksDir) || !Directory.Exists(paksDir))
        {
            Console.Error.WriteLine($"Invalid or missing --paks directory: '{paksDir}'");
            return 2;
        }
        if (string.IsNullOrWhiteSpace(outDir))
        {
            Console.Error.WriteLine("Missing --out directory.");
            return 2;
        }

        var inputs = ExtractorContext.ResolveInputs(rawInputs);
        if (mode != "list" && inputs.Count == 0)
        {
            Console.Error.WriteLine($"Mode '{mode}' requires --in <list.txt|assetPath>.");
            return 2;
        }

        Directory.CreateDirectory(outDir);
        bool effectiveScripts = readScripts || (mode == "json" && inputs.Any(p =>
            p.Contains("/BP_", StringComparison.OrdinalIgnoreCase)
            || p.Contains("/WBP_", StringComparison.OrdinalIgnoreCase)
            || p.Contains("/ABP_", StringComparison.OrdinalIgnoreCase)));
        bool effectiveShaders = readShaders || mode == "shader" || mode == "uniforms";

        using var provider = ExtractorContext.CreateProvider(paksDir, mappingsPath, effectiveScripts, effectiveShaders);
        var manifest = new ManifestWriter(outDir);

        return mode switch
        {
            "list" => ListMode.Execute(provider, outDir),
            "json" => JsonMode.Execute(provider, inputs, outDir, manifest),
            "texture" => TextureMode.Execute(provider, inputs, outDir, manifest),
            "mesh" => MeshMode.Execute(provider, inputs, outDir, manifest),
            "anim" => AnimMode.Execute(provider, inputs, outDir, manifest),
            "font" => FontMode.Execute(provider, inputs, outDir, manifest),
            "raw" => RawMode.Execute(provider, inputs, outDir, manifest),
            "shader" => ShaderMode.Execute(provider, inputs, outDir, manifest),
            "uniforms" => UniformsMode.Execute(provider, inputs, outDir, manifest),
            _ => UnknownMode(mode)
        };
    }

    private static int UnknownMode(string mode)
    {
        Console.Error.WriteLine($"Unknown mode: {mode}");
        PrintUsage();
        return 2;
    }

    private static void PrintUsage()
    {
        Console.WriteLine("Usage: extractor <mode> --paks <dir> [--mappings <json>] [--in <list.txt|assetPath>] --out <outDir> [--scripts] [--shaders]");
        Console.WriteLine("Modes: list, json, texture, mesh, anim, font, raw, shader, uniforms");
    }
}
