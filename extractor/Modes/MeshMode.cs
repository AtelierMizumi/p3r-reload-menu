using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Engine;
using CUE4Parse.UE4.Assets.Exports.SkeletalMesh;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Writers.Gltf;
using Newtonsoft.Json;

namespace Extractor.Modes;

public static class MeshMode
{
    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;
        var glbOpts = new ExportOptions(
            meshFormat: EMeshFormat.Gltf2,
            textureFormat: ETextureFormat.Png,
            exportMaterials: true,
            exportMorphTargets: true);

        foreach (var assetPath in inputs)
        {
            var relGlbBase = ExtractorContext.ToRelativeContentPath(assetPath, null);
            var outGlbNoExt = Path.Combine(outDir, "meshes", Path.ChangeExtension(relGlbBase, null)!);
            Directory.CreateDirectory(Path.GetDirectoryName(outGlbNoExt)!);

            try
            {
                var pkg = provider.LoadPackage(assetPath);
                var exports = pkg.GetExports().ToList();
                var skMesh = exports.OfType<USkinnedAsset>().FirstOrDefault();
                if (skMesh != null)
                {
                    ExportSkeletal(assetPath, skMesh, outGlbNoExt, glbOpts, manifest);
                    ok++;
                    continue;
                }

                var stMesh = exports.OfType<UStaticMesh>().FirstOrDefault();
                if (stMesh != null)
                {
                    ExportStatic(assetPath, stMesh, outGlbNoExt, glbOpts, manifest);
                    ok++;
                    continue;
                }

                err++;
                Console.Error.WriteLine($"[mesh][ERR] {assetPath}: no USkinnedAsset or UStaticMesh export found");
            }
            catch (Exception ex)
            {
                err++;
                Console.Error.WriteLine($"[mesh][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[mesh] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }

    private static void ExportSkeletal(string assetPath, USkinnedAsset skMesh, string outGlbNoExt, ExportOptions glbOpts, ManifestWriter manifest)
    {
        using var dto = new SkeletalMeshDto(skMesh, glbOpts);
        if (dto.LODs.Count == 0)
            throw new InvalidOperationException("Skeletal mesh has no LODs.");

        for (int i = 0; i < dto.LODs.Count; i++)
        {
            var lod = dto.LODs[i];
            var glbPath = i == 0 ? outGlbNoExt + ".glb" : $"{outGlbNoExt}_lod{lod.SourceLodIndex}.glb";
            var model = new Gltf(skMesh.Name, lod, glbOpts).Model;
            File.WriteAllBytes(glbPath, model.WriteGLB().ToArray());
            manifest.Record(assetPath, "mesh", glbPath);
        }

        var metaPath = outGlbNoExt + ".mesh.json";
        var meshInfo = new
        {
            package = assetPath,
            name = skMesh.Name,
            type = skMesh.ExportType,
            skeletonName = dto.SkeletonName,
            skeletonPath = dto.SkeletonPathName,
            bounds = new
            {
                min = new[] { dto.Bounds.Min.X, dto.Bounds.Min.Y, dto.Bounds.Min.Z },
                max = new[] { dto.Bounds.Max.X, dto.Bounds.Max.Y, dto.Bounds.Max.Z }
            },
            lodCount = dto.LODs.Count,
            lods = dto.LODs.Select(l => new
            {
                lodIndex = l.SourceLodIndex,
                vertexCount = l.Vertices.Length,
                triangleCount = l.Indices.Length / 3,
                uvChannelCount = 1 + l.ExtraUvs.Length,
                hasVertexColors = l.VertexColors != null && l.VertexColors.Length > 0,
                screenSize = l.ScreenSize,
                sections = l.Sections.Select(s => new
                {
                    materialIndex = s.MaterialIndex,
                    materialName = dto.GetMaterial(s)?.Name,
                    materialPath = dto.GetMaterial(s)?.Material?.ResolvedObject?.GetPathName(),
                    firstIndex = s.FirstIndex,
                    numFaces = s.NumFaces
                }).ToList()
            }).ToList(),
            materials = dto.Materials.Select((m, idx) => new
            {
                slot = idx,
                name = m.Name,
                path = m.Material?.ResolvedObject?.GetPathName()
            }).ToList(),
            morphTargetCount = dto.MorphTargets?.Length ?? 0,
            morphTargets = dto.MorphTargets?.Select(m => m.Name).ToList() ?? new List<string>(),
            boneCount = dto.Bones.Length,
            bones = dto.Bones.Select((b, idx) => new
            {
                index = idx,
                name = b.Name,
                parentIndex = b.ParentIndex,
                translation = new[] { b.Transform.Translation.X, b.Transform.Translation.Y, b.Transform.Translation.Z },
                rotationQuat = new[] { b.Transform.Rotation.X, b.Transform.Rotation.Y, b.Transform.Rotation.Z, b.Transform.Rotation.W },
                scale = new[] { b.Transform.Scale3D.X, b.Transform.Scale3D.Y, b.Transform.Scale3D.Z }
            }).ToList()
        };

        File.WriteAllText(metaPath, JsonConvert.SerializeObject(meshInfo, Formatting.Indented));
        manifest.Record(assetPath, "mesh", metaPath);
    }

    private static void ExportStatic(string assetPath, UStaticMesh stMesh, string outGlbNoExt, ExportOptions glbOpts, ManifestWriter manifest)
    {
        using var dto = new StaticMeshDto(stMesh, glbOpts);
        if (dto.LODs.Count == 0)
            throw new InvalidOperationException("Static mesh has no LODs.");

        for (int i = 0; i < dto.LODs.Count; i++)
        {
            var lod = dto.LODs[i];
            var glbPath = i == 0 ? outGlbNoExt + ".glb" : $"{outGlbNoExt}_lod{lod.SourceLodIndex}.glb";
            var model = new Gltf(stMesh.Name, lod, glbOpts).Model;
            File.WriteAllBytes(glbPath, model.WriteGLB().ToArray());
            manifest.Record(assetPath, "mesh", glbPath);
        }

        var metaPath = outGlbNoExt + ".mesh.json";
        var meshInfo = new
        {
            package = assetPath,
            name = stMesh.Name,
            type = stMesh.ExportType,
            lodCount = dto.LODs.Count,
            lods = dto.LODs.Select(l => new
            {
                lodIndex = l.SourceLodIndex,
                vertexCount = l.Vertices.Length,
                triangleCount = l.Indices.Length / 3,
                uvChannelCount = 1 + l.ExtraUvs.Length,
                hasVertexColors = l.VertexColors != null && l.VertexColors.Length > 0,
                screenSize = l.ScreenSize,
                sections = l.Sections.Select(s => new
                {
                    materialIndex = s.MaterialIndex,
                    materialName = dto.GetMaterial(s)?.Name,
                    materialPath = dto.GetMaterial(s)?.Material?.ResolvedObject?.GetPathName(),
                    firstIndex = s.FirstIndex,
                    numFaces = s.NumFaces
                }).ToList()
            }).ToList(),
            materials = dto.Materials.Select((m, idx) => new
            {
                slot = idx,
                name = m.Name,
                path = m.Material?.ResolvedObject?.GetPathName()
            }).ToList()
        };

        File.WriteAllText(metaPath, JsonConvert.SerializeObject(meshInfo, Formatting.Indented));
        manifest.Record(assetPath, "mesh", metaPath);
    }
}
