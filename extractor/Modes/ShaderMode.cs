using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Readers;
using CUE4Parse.UE4.Shaders;
using K4os.Compression.LZ4;
using Newtonsoft.Json;

namespace Extractor.Modes;

public static class ShaderMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;
        Dictionary<FSHAHash, (FShaderCodeArchive Archive, int MapIdx)>? archiveLookup = null;

        foreach (var assetPath in inputs)
        {
            var relNoExt = ExtractorContext.ToRelativeContentPath(assetPath, null);
            var shaderDir = Path.Combine(outDir, "shaders", Path.ChangeExtension(relNoExt, null)!);
            Directory.CreateDirectory(shaderDir);

            try
            {
                if (assetPath.EndsWith(".ushaderbytecode", StringComparison.OrdinalIgnoreCase))
                {
                    ExportShaderArchiveFile(provider, assetPath, shaderDir, manifest);
                    ok++;
                    continue;
                }

                var pkg = provider.LoadPackage(assetPath);
                var exports = pkg.GetExports().ToList();
                var mat = exports.OfType<UMaterialInterface>().FirstOrDefault();
                if (mat == null)
                {
                    err++;
                    Console.Error.WriteLine($"[shader][ERR] {assetPath}: no UMaterialInterface export found");
                    continue;
                }

                var resolvedMat = mat;
                string? parentMaterialPath = null;
                if (mat is UMaterialInstance mi && mi.Parent != null)
                {
                    parentMaterialPath = mi.Parent.ResolvedObject?.GetPathName();
                    if ((mat.LoadedMaterialResources == null || mat.LoadedMaterialResources.Count == 0)
                        && mi.Parent.TryLoad<UMaterialInterface>(out var parentMat))
                    {
                        resolvedMat = parentMat;
                    }
                }

                var resourcesMeta = new List<object>();
                var resources = resolvedMat.LoadedMaterialResources ?? [];

                for (int rIdx = 0; rIdx < resources.Count; rIdx++)
                {
                    var resource = resources[rIdx];
                    var sm = resource.LoadedShaderMap;
                    if (sm == null)
                    {
                        resourcesMeta.Add(new { resourceIndex = rIdx, valid = false });
                        continue;
                    }

                    var shadersOut = new List<object>();
                    var inlineCode = sm.Code;

                    var shaderEntries = new List<(FShader Shader, string? PipelineName)>();
                    if (sm.Content?.Shaders != null)
                    {
                        foreach (var s in sm.Content.Shaders)
                        {
                            if (s != null) shaderEntries.Add((s, null));
                        }
                    }
                    if (sm.Content?.ShaderPipelines != null)
                    {
                        foreach (var pipe in sm.Content.ShaderPipelines)
                        {
                            if (pipe == null) continue;
                            var pipeName = ResolveHashedName(pipe.TypeName);
                            foreach (var ps in pipe.Shaders)
                            {
                                if (ps != null) shaderEntries.Add((ps, pipeName));
                            }
                        }
                    }

                    var coveredResourceIndices = new HashSet<int>();
                    for (int sIdx = 0; sIdx < shaderEntries.Count; sIdx++)
                    {
                        var (shader, pipelineName) = shaderEntries[sIdx];
                        coveredResourceIndices.Add(shader.ResourceIndex);

                        var (rawCode, uncompressedSize, frequency) = ResolveShaderBytes(
                            provider, sm, inlineCode, shader.ResourceIndex, FormatFrequency(shader.Target.Frequency), ref archiveLookup);

                        shadersOut.Add(WriteShaderArtifact(
                            assetPath, shaderDir, manifest, rIdx, sIdx,
                            shader.ResourceIndex,
                            ResolveHashedName(shader.Type),
                            ResolveHashedName(shader.VFType),
                            pipelineName,
                            frequency,
                            shader.Target.Platform.ToString(),
                            shader.NumInstructions,
                            shader.UniformBufferParameterStructs.Select(ResolveHashedName).ToList(),
                            shader.Bindings,
                            rawCode,
                            uncompressedSize));
                    }

                    if (inlineCode != null)
                    {
                        for (int eIdx = 0; eIdx < inlineCode.ShaderEntries.Length; eIdx++)
                        {
                            if (coveredResourceIndices.Contains(eIdx)) continue;
                            var entry = inlineCode.ShaderEntries[eIdx];
                            shadersOut.Add(WriteShaderArtifact(
                                assetPath, shaderDir, manifest, rIdx, shadersOut.Count,
                                eIdx, "InlineUnmapped", null, null,
                                FormatFrequency(entry.Frequency),
                                sm.ShaderPlatform.ToString(),
                                0, [], null,
                                entry.Code, entry.UncompressedSize));
                        }
                    }

                    resourcesMeta.Add(new
                    {
                        resourceIndex = rIdx,
                        valid = true,
                        shaderPlatform = sm.ShaderPlatform.ToString(),
                        resourceHash = sm.ResourceHash?.ToString(),
                        hasInlineCode = inlineCode != null,
                        inlineEntryCount = inlineCode?.ShaderEntries.Length ?? 0,
                        shaderCount = shadersOut.Count,
                        shaders = shadersOut
                    });
                }

                var parameters = new CMaterialParams2();
                mat.GetParams(parameters, EMaterialDepth.AllLayers);

                var mapJsonPath = Path.Combine(shaderDir, "shadermap.json");
                File.WriteAllText(mapJsonPath, JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    name = mat.Name,
                    exportType = mat.ExportType,
                    parentMaterialPath,
                    resolvedShaderSource = resolvedMat.GetPathName(),
                    resourceCount = resourcesMeta.Count,
                    parameters = new
                    {
                        scalars = parameters.Scalars,
                        colors = parameters.Colors,
                        switches = parameters.Switches,
                        textures = parameters.Textures.ToDictionary(
                            k => k.Key,
                            k => k.Value.TryLoad(out var texObj) ? texObj.GetPathName() : k.Value.ToString())
                    },
                    resources = resourcesMeta
                }, Formatting.Indented));
                manifest.Record(assetPath, "shader", mapJsonPath);
                ok++;
            }
            catch (Exception ex)
            {
                err++;
                Console.Error.WriteLine($"[shader][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[shader] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }

    private static (byte[]? Code, int UncompressedSize, string Frequency) ResolveShaderBytes(
        DefaultFileProvider provider,
        FMaterialShaderMap sm,
        FShaderMapResourceCode? inlineCode,
        int resourceIndex,
        string fallbackFrequency,
        ref Dictionary<FSHAHash, (FShaderCodeArchive Archive, int MapIdx)>? archiveLookup)
    {
        if (inlineCode != null)
        {
            if (resourceIndex >= 0 && resourceIndex < inlineCode.ShaderEntries.Length)
            {
                var entry = inlineCode.ShaderEntries[resourceIndex];
                return (entry.Code, entry.UncompressedSize, FormatFrequency(entry.Frequency));
            }
            if (resourceIndex >= 0 && resourceIndex < inlineCode.ShaderCodeResources.Length)
            {
                var resCode = inlineCode.ShaderCodeResources[resourceIndex];
                return (resCode.Code.Data, resCode.Header.UncompressedSize, FormatFrequency(resCode.Header.Frequency));
            }
        }
        else if (sm.ResourceHash is { } resHash)
        {
            archiveLookup ??= BuildArchiveLookup(provider);
            if (archiveLookup.TryGetValue(resHash, out var hit)
                && hit.Archive.SerializedShaders is FSerializedShaderArchive sa
                && hit.MapIdx < sa.ShaderMapEntries.Length)
            {
                var mapEntry = sa.ShaderMapEntries[hit.MapIdx];
                var entryPos = (int)(mapEntry.ShaderIndicesOffset + resourceIndex);
                if (entryPos >= 0 && entryPos < sa.ShaderIndices.Length)
                {
                    var globalIdx = (int)sa.ShaderIndices[entryPos];
                    if (globalIdx >= 0 && globalIdx < hit.Archive.ShaderCode.Length)
                    {
                        var entry = sa.ShaderEntries[globalIdx];
                        return (hit.Archive.ShaderCode[globalIdx], (int)entry.UncompressedSize, FormatFrequency((EShaderFrequency)entry.Frequency));
                    }
                }
            }
        }

        return (null, 0, fallbackFrequency);
    }

    private static string FormatFrequency(EShaderFrequency freq) => (byte)freq switch
    {
        0 => "SF_Vertex",
        1 => "SF_Hull",
        2 => "SF_Domain",
        3 => "SF_Pixel",
        4 => "SF_Geometry",
        5 => "SF_Compute",
        6 => "SF_RayGen",
        7 => "SF_RayMiss",
        8 => "SF_RayHitGroup",
        9 => "SF_RayCallable",
        _ => freq.ToString()
    };

    private static object WriteShaderArtifact(
        string assetPath,
        string shaderDir,
        ManifestWriter manifest,
        int resourceIdx,
        int shaderIdx,
        int entryIndex,
        string shaderType,
        string? vertexFactoryType,
        string? pipelineName,
        string frequency,
        string platform,
        uint numInstructions,
        List<string> uniformBufferStructs,
        FShaderParameterBindings? bindings,
        byte[]? rawCode,
        int uncompressedSize)
    {
        string? binFile = null;
        string? containerFile = null;
        string formatTag = "NONE";
        int compressedBytes = rawCode?.Length ?? 0;
        int decompressedBytes = 0;

        if (rawCode is { Length: > 0 })
        {
            var decompressed = TryDecompressShader(rawCode, uncompressedSize);
            decompressedBytes = decompressed.Length;
            (formatTag, var containerBytes) = ExtractShaderContainer(decompressed);

            var safeFreq = frequency.Replace("SF_", "");
            var baseName = $"res{resourceIdx}_shader{shaderIdx}_e{entryIndex}_{safeFreq}";
            binFile = Path.Combine(shaderDir, baseName + ".bin");
            File.WriteAllBytes(binFile, decompressed);
            manifest.Record(assetPath, "shader", binFile);

            if (containerBytes != null)
            {
                var ext = formatTag == "DXIL" ? ".dxil" : formatTag == "DXBC" ? ".dxbc" : ".shader";
                containerFile = Path.Combine(shaderDir, baseName + ext);
                File.WriteAllBytes(containerFile, containerBytes);
                manifest.Record(assetPath, "shader", containerFile);
            }
        }

        return new
        {
            shaderIndex = shaderIdx,
            resourceIndex = entryIndex,
            type = shaderType,
            vertexFactoryType,
            pipelineName,
            frequency,
            platform,
            numInstructions,
            formatTag,
            compressedBytes,
            uncompressedSize,
            decompressedBytes,
            binFile = binFile != null ? Path.GetFullPath(binFile) : null,
            containerFile = containerFile != null ? Path.GetFullPath(containerFile) : null,
            uniformBufferStructs,
            bindings
        };
    }

    private static byte[] TryDecompressShader(byte[] rawCode, int uncompressedSize)
    {
        if (uncompressedSize <= 0 || rawCode.Length >= uncompressedSize)
            return rawCode;

        try
        {
            var output = new byte[uncompressedSize];
            var decoded = LZ4Codec.Decode(rawCode, 0, rawCode.Length, output, 0, uncompressedSize);
            if (decoded == uncompressedSize)
                return output;
            if (decoded > 0)
                return output.AsSpan(0, decoded).ToArray();
        }
        catch
        {
        }
        return rawCode;
    }

    private static (string FormatTag, byte[]? ContainerBytes) ExtractShaderContainer(byte[] data)
    {
        var dxbcIdx = data.AsSpan().IndexOf("DXBC"u8);
        if (dxbcIdx >= 0 && dxbcIdx + 32 <= data.Length)
        {
            var totalSize = BinaryPrimitives.ReadInt32LittleEndian(data.AsSpan(dxbcIdx + 24, 4));
            if (totalSize >= 32 && dxbcIdx + totalSize <= data.Length)
            {
                var container = data.AsSpan(dxbcIdx, totalSize).ToArray();
                var tag = HasDxbcChunk(container, "DXIL"u8) ? "DXIL" : "DXBC";
                return (tag, container);
            }
            return (HasDxbcChunk(data.AsSpan(dxbcIdx), "DXIL"u8) ? "DXIL" : "DXBC", null);
        }

        if (data.Length >= 4 && data[0] == (byte)'B' && data[1] == (byte)'C' && data[2] == 0xC0 && data[3] == 0xDE)
            return ("DXIL", data);

        if (data.Length >= 4 && data[0] == 0x03 && data[1] == 0x02 && data[2] == 0x23 && data[3] == 0x07)
            return ("SPIRV", data);

        return ("UNKNOWN", null);
    }

    private static bool HasDxbcChunk(ReadOnlySpan<byte> dxbc, ReadOnlySpan<byte> fourcc)
    {
        if (dxbc.Length < 32) return false;
        var chunkCount = BinaryPrimitives.ReadInt32LittleEndian(dxbc.Slice(28, 4));
        if (chunkCount <= 0 || chunkCount > 64 || 32 + chunkCount * 4 > dxbc.Length)
            return dxbc.IndexOf(fourcc) >= 0;

        for (int i = 0; i < chunkCount; i++)
        {
            var offset = BinaryPrimitives.ReadInt32LittleEndian(dxbc.Slice(32 + i * 4, 4));
            if (offset >= 32 && offset + 4 <= dxbc.Length && dxbc.Slice(offset, 4).SequenceEqual(fourcc))
                return true;
        }
        return false;
    }

    private static void ExportShaderArchiveFile(DefaultFileProvider provider, string assetPath, string shaderDir, ManifestWriter manifest)
    {
        var bytes = provider.SaveAsset(assetPath);
        using var ms = new MemoryStream(bytes);
        using var reader = new FStreamArchive(assetPath, ms, provider.Versions);
        var archive = new FShaderCodeArchive(reader);

        var items = new List<object>();
        if (archive.SerializedShaders is FSerializedShaderArchive sa)
        {
            for (int i = 0; i < archive.ShaderCode.Length; i++)
            {
                var raw = archive.ShaderCode[i];
                var entry = sa.ShaderEntries[i];
                var dec = TryDecompressShader(raw, (int)entry.UncompressedSize);
                var (formatTag, containerBytes) = ExtractShaderContainer(dec);
                var freq = ((EShaderFrequency)entry.Frequency).ToString().Replace("SF_", "");
                var binPath = Path.Combine(shaderDir, $"entry_{i:D5}_{freq}.bin");
                File.WriteAllBytes(binPath, dec);
                manifest.Record(assetPath, "shader", binPath);
                items.Add(new
                {
                    index = i,
                    hash = i < sa.ShaderHashes.Length ? sa.ShaderHashes[i].ToString() : null,
                    frequency = ((EShaderFrequency)entry.Frequency).ToString(),
                    formatTag,
                    size = entry.Size,
                    uncompressedSize = entry.UncompressedSize,
                    containerExtracted = containerBytes != null,
                    binFile = Path.GetFullPath(binPath)
                });
            }
        }

        var mapPath = Path.Combine(shaderDir, "shadermap.json");
        File.WriteAllText(mapPath, JsonConvert.SerializeObject(new
        {
            package = assetPath,
            archiveType = archive.SerializedShaders?.GetType().Name,
            shaderCount = items.Count,
            shaders = items
        }, Formatting.Indented));
        manifest.Record(assetPath, "shader", mapPath);
    }

    private static Dictionary<FSHAHash, (FShaderCodeArchive Archive, int MapIdx)> BuildArchiveLookup(DefaultFileProvider provider)
    {
        var lookup = new Dictionary<FSHAHash, (FShaderCodeArchive, int)>();
        foreach (var path in provider.Files.Keys.Where(k => k.EndsWith(".ushaderbytecode", StringComparison.OrdinalIgnoreCase)))
        {
            try
            {
                var bytes = provider.SaveAsset(path);
                using var ms = new MemoryStream(bytes);
                using var reader = new FStreamArchive(path, ms, provider.Versions);
                var archive = new FShaderCodeArchive(reader);
                if (archive.SerializedShaders is FSerializedShaderArchive sa)
                {
                    for (int i = 0; i < sa.ShaderMapHashes.Length; i++)
                    {
                        lookup.TryAdd(sa.ShaderMapHashes[i], (archive, i));
                    }
                }
            }
            catch
            {
            }
        }
        return lookup;
    }

    private static string ResolveHashedName(FHashedName name)
    {
        return HashedNamesProvider.TryGetEntry(name.Hash, out var resolved) && !string.IsNullOrEmpty(resolved)
            ? resolved
            : name.ToString();
    }
}
