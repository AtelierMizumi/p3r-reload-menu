using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SharpGLTF.Schema2;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;
using Image = SixLabors.ImageSharp.Image;

namespace Extractor.Tests;

public sealed class RegressionTests : IDisposable
{
    private const string PaksDir = "/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks";
    private const string LegacyReDir = "/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11";

    private readonly string _tempOutDir;

    public RegressionTests()
    {
        _tempOutDir = Path.Combine(Path.GetTempPath(), "p3r-extractor-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_tempOutDir);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempOutDir))
        {
            Directory.Delete(_tempOutDir, recursive: true);
        }
    }

    [Fact]
    public void Json_CampRootLayout_MatchesLegacy()
    {
        const string assetPath = "P3R/Content/Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.uasset";
        var exitCode = Extractor.Program.Main([
            "json",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var actualPath = Path.Combine(_tempOutDir, "json", "Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.json");
        Assert.True(File.Exists(actualPath), $"Expected JSON export at {actualPath}");

        var legacyPath = Path.Combine(LegacyReDir, "raw-dump/layout/DT_UILayout_CampRoot.json");
        var actualObj = JObject.Parse(File.ReadAllText(actualPath));
        var legacyObj = JObject.Parse(File.ReadAllText(legacyPath));

        Assert.Equal(legacyObj["package"]?.Value<string>(), actualObj["package"]?.Value<string>());
        Assert.Equal(legacyObj["isUnversioned"]?.Value<bool>(), actualObj["isUnversioned"]?.Value<bool>());

        var actualCanonical = NormalizeCanonical(actualObj["exports"]!).ToString(Formatting.None);
        var legacyCanonical = NormalizeCanonical(legacyObj["exports"]!).ToString(Formatting.None);
        Assert.Equal(legacyCanonical, actualCanonical);
    }

    [Fact]
    public void Texture_CampColorCurve_MatchesLegacy()
    {
        const string assetPath = "P3R/Content/Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.uasset";
        var exitCode = Extractor.Program.Main([
            "texture",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var actualPng = Path.Combine(_tempOutDir, "textures", "Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.png");
        var sidecarJson = Path.Combine(_tempOutDir, "textures", "Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.tex.json");
        Assert.True(File.Exists(actualPng), $"Expected PNG export at {actualPng}");
        Assert.True(File.Exists(sidecarJson), $"Expected texture metadata at {sidecarJson}");

        var legacyPng = Path.Combine(LegacyReDir, "resource-kit/textures/CA_UI_CampColorCurve.png");
        using var actualImg = Image.Load<Rgba32>(actualPng);
        using var legacyImg = Image.Load<Rgba32>(legacyPng);

        Assert.Equal(64, actualImg.Width);
        Assert.Equal(64, actualImg.Height);
        Assert.Equal(legacyImg.Width, actualImg.Width);
        Assert.Equal(legacyImg.Height, actualImg.Height);

        for (int y = 0; y < actualImg.Height; y++)
        {
            for (int x = 0; x < actualImg.Width; x++)
            {
                Assert.Equal(legacyImg[x, y], actualImg[x, y]);
            }
        }
    }

    [Fact]
    public void Mesh_PC0051_C002_VertexCountMatchesLegacy()
    {
        const string assetPath = "P3R/Content/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.uasset";
        var exitCode = Extractor.Program.Main([
            "mesh",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var actualGlb = Path.Combine(_tempOutDir, "meshes", "Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.glb");
        var metaPath = Path.Combine(_tempOutDir, "meshes", "Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.mesh.json");
        Assert.True(File.Exists(actualGlb), $"Expected GLB export at {actualGlb}");
        Assert.True(File.Exists(metaPath), $"Expected mesh metadata at {metaPath}");

        var legacyGlb = Path.Combine(LegacyReDir, "official-extract/pc0051-3d/glb/P3R/Content/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.glb");
        var (actualVerts, actualTris) = ReadGlbLod0Counts(actualGlb);
        var (legacyVerts, legacyTris) = ReadGlbLod0Counts(legacyGlb);

        Assert.Equal(legacyVerts, actualVerts);
        Assert.Equal(legacyTris, actualTris);

        var legacyMeta = JObject.Parse(File.ReadAllText(Path.Combine(LegacyReDir, "official-extract/pc0051-3d/metadata/SK_PC0051_C002_mesh_info.json")));
        var actualMeta = JObject.Parse(File.ReadAllText(metaPath));
        Assert.Equal(
            legacyMeta["lods"]![0]!["vertexCount"]!.Value<int>(),
            actualMeta["lods"]![0]!["vertexCount"]!.Value<int>());
        Assert.Equal(
            legacyMeta["lods"]![0]!["triangleCount"]!.Value<int>(),
            actualMeta["lods"]![0]!["triangleCount"]!.Value<int>());
    }

    [Fact]
    public void Manifest_LineWrittenPerExport()
    {
        const string jsonAsset = "P3R/Content/Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.uasset";
        const string texAsset = "P3R/Content/Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.uasset";

        Assert.Equal(0, Extractor.Program.Main(["json", "--paks", PaksDir, "--in", jsonAsset, "--out", _tempOutDir]));
        Assert.Equal(0, Extractor.Program.Main(["texture", "--paks", PaksDir, "--in", texAsset, "--out", _tempOutDir]));

        var manifestPath = Path.Combine(_tempOutDir, "manifest.jsonl");
        Assert.True(File.Exists(manifestPath), $"Expected manifest at {manifestPath}");

        var lines = File.ReadAllLines(manifestPath).Where(l => !string.IsNullOrWhiteSpace(l)).ToList();
        Assert.True(lines.Count >= 2);

        foreach (var line in lines)
        {
            var entry = JObject.Parse(line);
            var assetPath = entry["assetPath"]?.Value<string>();
            var mode = entry["mode"]?.Value<string>();
            var outPath = entry["outPath"]?.Value<string>();
            var sha256 = entry["sha256"]?.Value<string>();
            var bytes = entry["bytes"]?.Value<long>();
            var commit = entry["extractorCommit"]?.Value<string>();

            Assert.False(string.IsNullOrWhiteSpace(assetPath));
            Assert.False(string.IsNullOrWhiteSpace(mode));
            Assert.False(string.IsNullOrWhiteSpace(outPath));
            Assert.False(string.IsNullOrWhiteSpace(sha256));
            Assert.True(bytes > 0);
            Assert.False(string.IsNullOrWhiteSpace(commit));

            var fullPath = Path.IsPathRooted(outPath!) ? outPath : Path.Combine(_tempOutDir, outPath);
            Assert.True(File.Exists(fullPath), $"Manifest outPath does not exist: {fullPath}");

            var fileInfo = new FileInfo(fullPath);
            Assert.Equal(fileInfo.Length, bytes);

            using var fs = File.OpenRead(fullPath);
            var actualHash = Convert.ToHexStringLower(SHA256.HashData(fs));
            Assert.Equal(actualHash, sha256);
        }

        Assert.Contains(lines, l => JObject.Parse(l)["assetPath"]?.Value<string>() == jsonAsset && JObject.Parse(l)["mode"]?.Value<string>() == "json");
        Assert.Contains(lines, l => JObject.Parse(l)["assetPath"]?.Value<string>() == texAsset && JObject.Parse(l)["mode"]?.Value<string>() == "texture");
    }

    [Fact]
    public void Anim_CampTopStart_ExportsValidGltfAndMetadata()
    {
        const string assetPath = "P3R/Content/Xrd777/Characters/Player/PC0051/AnmUI/A_PC0051_UIA0001_BASE_CampTopStart.uasset";
        var exitCode = Extractor.Program.Main([
            "anim",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var glbPath = Path.Combine(_tempOutDir, "anims", "Xrd777/Characters/Player/PC0051/AnmUI/A_PC0051_UIA0001_BASE_CampTopStart.glb");
        var metaPath = Path.Combine(_tempOutDir, "anims", "Xrd777/Characters/Player/PC0051/AnmUI/A_PC0051_UIA0001_BASE_CampTopStart.anim.json");
        Assert.True(File.Exists(glbPath));
        Assert.True(File.Exists(metaPath));

        var model = ModelRoot.Load(glbPath);
        Assert.Single(model.LogicalAnimations);
        Assert.True(model.LogicalAnimations[0].Channels.Count > 0);

        var meta = JObject.Parse(File.ReadAllText(metaPath));
        var seq = meta["sequences"]![0]!;
        Assert.Equal(101, seq["numFrames"]!.Value<int>());
        Assert.Equal(30f, seq["framesPerSecond"]!.Value<float>(), 1);
    }

    [Fact]
    public void Font_AmrysMedium_ExtractsOpenTypeBytes()
    {
        const string assetPath = "P3R/Content/Xrd777/Font/Amrys-Medium.uasset";
        var exitCode = Extractor.Program.Main([
            "font",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var otfPath = Path.Combine(_tempOutDir, "fonts", "Xrd777/Font/Amrys-Medium.otf");
        var metaPath = Path.Combine(_tempOutDir, "fonts", "Xrd777/Font/Amrys-Medium.font.json");
        Assert.True(File.Exists(otfPath));
        Assert.True(File.Exists(metaPath));

        var bytes = File.ReadAllBytes(otfPath);
        Assert.True(bytes.Length > 10000);
        Assert.Equal("OTTO", Encoding.ASCII.GetString(bytes, 0, 4));
    }

    [Fact]
    public void Shader_CommunityBg_ExtractsDxilContainers()
    {
        const string assetPath = "P3R/Content/Xrd777/UI/Camp/Material/Community/MasterMaterials/MM_UI_Community_BG.uasset";
        var exitCode = Extractor.Program.Main([
            "shader",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var shaderDir = Path.Combine(_tempOutDir, "shaders", "Xrd777/UI/Camp/Material/Community/MasterMaterials/MM_UI_Community_BG");
        var mapPath = Path.Combine(shaderDir, "shadermap.json");
        Assert.True(File.Exists(mapPath));

        var map = JObject.Parse(File.ReadAllText(mapPath));
        var shaders = (JArray)map["resources"]![0]!["shaders"]!;
        Assert.True(shaders.Count >= 2);
        Assert.Contains(shaders, s => s["formatTag"]?.Value<string>() == "DXIL");
        var firstContainer = shaders[0]!["containerFile"]!.Value<string>()!;
        Assert.True(File.Exists(firstContainer));
        var header = File.ReadAllBytes(firstContainer);
        Assert.Equal("DXBC", Encoding.ASCII.GetString(header, 0, 4));
    }

    [Fact]
    public void Raw_AudioArchive_ExtractsExactBytes()
    {
        const string assetPath = "P3R/Content/Xrd777/CriData/Stream/Astrea/btl_ast_common.awb";
        var exitCode = Extractor.Program.Main([
            "raw",
            "--paks", PaksDir,
            "--in", assetPath,
            "--out", _tempOutDir
        ]);
        Assert.Equal(0, exitCode);

        var rawPath = Path.Combine(_tempOutDir, "raw", "Xrd777/CriData/Stream/Astrea/btl_ast_common.awb");
        Assert.True(File.Exists(rawPath));
        var header = File.ReadAllBytes(rawPath);
        Assert.Equal("AFS2", Encoding.ASCII.GetString(header, 0, 4));
    }

    private static (int Vertices, int Triangles) ReadGlbLod0Counts(string glbPath)
    {
        var model = ModelRoot.Load(glbPath);
        var mesh = model.LogicalMeshes[0];
        int vertices = 0;
        int triangles = 0;
        foreach (var prim in mesh.Primitives)
        {
            vertices += prim.GetVertexAccessor("POSITION").Count;
            triangles += prim.GetIndexAccessor().Count / 3;
        }
        return (vertices, triangles);
    }

    private static JToken NormalizeCanonical(JToken token)
    {
        switch (token)
        {
            case JObject obj:
            {
                var sorted = new JObject();
                foreach (var prop in obj.Properties().OrderBy(p => p.Name, StringComparer.Ordinal))
                {
                    sorted[prop.Name] = NormalizeCanonical(prop.Value);
                }
                return sorted;
            }
            case JArray arr:
            {
                var normalized = new JArray();
                foreach (var item in arr)
                {
                    normalized.Add(NormalizeCanonical(item));
                }
                return normalized;
            }
            default:
                return token.DeepClone();
        }
    }
}
