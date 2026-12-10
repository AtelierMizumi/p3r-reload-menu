using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Material;
using Newtonsoft.Json;

namespace Extractor.Modes;

/// <summary>
/// Dumps the material uniform expression set (UE4 FUniformExpressionSet) of a material's compiled
/// shader map: vector/scalar preshader headers, parameter tables and the raw preshader bytecode.
/// The preshader programs fill the material uniform buffer slots the decompiled shaders read
/// (e.g. <c>_23._m0[N]</c>) with CPU-evaluated expressions of the material parameters.
/// </summary>
public static class UniformsMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;

        foreach (var assetPath in inputs)
        {
            var rel = ExtractorContext.ToRelativeContentPath(assetPath, ".uniforms.json");
            var outPath = Path.Combine(outDir, "uniforms", rel);
            Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);

            try
            {
                var pkg = provider.LoadPackage(assetPath);
                var mat = pkg.GetExports().OfType<UMaterialInterface>().FirstOrDefault();
                if (mat == null)
                {
                    err++;
                    Console.Error.WriteLine($"[uniforms][ERR] {assetPath}: no UMaterialInterface export found");
                    continue;
                }

                var resolvedMat = mat;
                if (mat is UMaterialInstance mi && mi.Parent != null
                    && (mat.LoadedMaterialResources == null || mat.LoadedMaterialResources.Count == 0)
                    && mi.Parent.TryLoad<UMaterialInterface>(out var parentMat))
                {
                    resolvedMat = parentMat;
                }

                var resourcesOut = new List<object>();
                var resources = resolvedMat.LoadedMaterialResources ?? [];
                for (int rIdx = 0; rIdx < resources.Count; rIdx++)
                {
                    var content = resources[rIdx].LoadedShaderMap?.Content as FMaterialShaderMapContent;
                    var set = content?.MaterialCompilationOutput?.UniformExpressionSet;
                    if (set == null)
                    {
                        resourcesOut.Add(new { resourceIndex = rIdx, valid = false });
                        continue;
                    }

                    resourcesOut.Add(new
                    {
                        resourceIndex = rIdx,
                        valid = true,
                        vectorPreshaders = set.UniformVectorPreshaders.Select(h => new { offset = h.OpcodeOffset, size = h.OpcodeSize }),
                        scalarPreshaders = set.UniformScalarPreshaders.Select(h => new { offset = h.OpcodeOffset, size = h.OpcodeSize }),
                        scalarParameters = set.UniformScalarParameters.Select(p => new
                        {
                            name = p.ParameterInfo?.Name.Text ?? p.ParameterName,
                            index = p.ParameterInfo?.Index,
                            association = p.ParameterInfo?.Association.ToString(),
                            defaultValue = p.DefaultValue
                        }),
                        vectorParameters = set.UniformVectorParameters.Select(p => new
                        {
                            name = p.ParameterInfo?.Name.Text ?? p.ParameterName,
                            index = p.ParameterInfo?.Index,
                            association = p.ParameterInfo?.Association.ToString(),
                            defaultValue = new[] { p.DefaultValue.R, p.DefaultValue.G, p.DefaultValue.B, p.DefaultValue.A }
                        }),
                        textureParameterCounts = set.UniformTextureParameters.Select(a => a?.Length ?? 0),
                        // Per EMaterialTextureParameterType (0 = Standard2D): shader sampler order.
                        // textureIndex points into the material's ReferencedTextures (default value).
                        textureParameters = set.UniformTextureParameters.Select(a => (a ?? Array.Empty<FMaterialTextureParameterInfo>()).Select(t => new
                        {
                            name = t.ParameterInfo?.Name.Text,
                            textureIndex = t.TextureIndex,
                            samplerSource = t.SamplerSource.ToString()
                        })),
                        preshaderNames = set.UniformPreshaderData.Names?.Select(n => n.Text),
                        preshaderDataHex = Convert.ToHexString(set.UniformPreshaderData.Data),
                        parameterCollections = set.ParameterCollections.Select(g => g.ToString())
                    });
                }

                File.WriteAllText(outPath, JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    name = mat.Name,
                    resolvedShaderSource = resolvedMat.GetPathName(),
                    resources = resourcesOut
                }, Formatting.Indented));
                manifest.Record(assetPath, "uniforms", outPath);
                ok++;
            }
            catch (Exception ex)
            {
                err++;
                Console.Error.WriteLine($"[uniforms][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[uniforms] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }
}
