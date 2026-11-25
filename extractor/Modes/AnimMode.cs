using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Numerics;
using CUE4Parse.FileProvider;
using CUE4Parse.UE4.Assets.Exports.Animation;
using CUE4Parse_Conversion.Animations;
using CUE4Parse_Conversion.Dto;
using CUE4Parse_Conversion.Options;
using CUE4Parse_Conversion.Writers.Gltf;
using Newtonsoft.Json;
using SharpGLTF.Scenes;

namespace Extractor.Modes;

public static class AnimMode
{
    private const float UnitScale = 0.01f;

    public static int Execute(DefaultFileProvider provider, IReadOnlyList<string> inputs, string outDir, ManifestWriter manifest)
    {
        int ok = 0;
        int err = 0;

        foreach (var assetPath in inputs)
        {
            var relNoExt = ExtractorContext.ToRelativeContentPath(assetPath, null);
            var outBase = Path.Combine(outDir, "anims", Path.ChangeExtension(relNoExt, null)!);
            Directory.CreateDirectory(Path.GetDirectoryName(outBase)!);

            try
            {
                var pkg = provider.LoadPackage(assetPath);
                var animAsset = pkg.GetExports().OfType<UAnimationAsset>().FirstOrDefault();
                if (animAsset == null)
                {
                    err++;
                    Console.Error.WriteLine($"[anim][ERR] {assetPath}: no UAnimationAsset export found");
                    continue;
                }

                var animSet = animAsset.ConvertAnims();
                var refSkel = animSet.Skeleton.ReferenceSkeleton;
                var skelDto = new SkeletonDto(animSet.Skeleton, new ExportOptions());

                var sceneBuilder = new SceneBuilder();
                var armatureRoot = new NodeBuilder($"{animSet.Skeleton.Name}.ao");
                var nodes = Gltf.CreateGltfSkeleton(skelDto.Bones, armatureRoot);
                sceneBuilder.AddNode(armatureRoot);

                var seqMetaList = new List<object>();

                foreach (var seq in animSet.Sequences)
                {
                    var numFrames = Math.Max(1, seq.NumFrames);
                    var durationSec = seq.AnimEndTime > 0 ? seq.AnimEndTime : (numFrames > 1 ? (numFrames - 1) / 30f : 0f);
                    var sourceFps = (numFrames > 1 && durationSec > 0)
                        ? MathF.Round((numFrames - 1) / durationSec, 3)
                        : (seq.FramesPerSecond > 0 ? seq.FramesPerSecond : 30f);
                    var animName = string.IsNullOrWhiteSpace(seq.Name) ? animAsset.Name : seq.Name;

                    var tracksMeta = new List<object>();
                    for (int b = 0; b < nodes.Length && b < skelDto.Bones.Length; b++)
                    {
                        var node = nodes[b];
                        if (node == null) continue;

                        var trackIdx = seq.OriginalSequence.FindTrackForBoneIndex(b);
                        var hasTrack = trackIdx >= 0 && b < seq.Tracks.Count && seq.Tracks[b].HasKeys();
                        if (!hasTrack) continue;

                        var track = seq.Tracks[b];
                        var transCurve = node.UseTranslation(animName);
                        var rotCurve = node.UseRotation(animName);
                        var scaleCurve = node.UseScale(animName);

                        var restPose = skelDto.Bones[b].Transform;
                        for (int frame = 0; frame < numFrames; frame++)
                        {
                            float timeSec = numFrames > 1 ? frame * (durationSec / (numFrames - 1)) : 0f;
                            var quat = restPose.Rotation;
                            var pos = restPose.Translation;
                            var scale = restPose.Scale3D;
                            track.GetBoneTransform(frame, numFrames, ref quat, ref pos, ref scale);

                            var gltfPos = Gltf.SwapYZ(pos * UnitScale);
                            var q = Gltf.SwapYZ(quat);
                            var gltfRot = new Quaternion(q.X, q.Y, q.Z, q.W);
                            var gltfScale = Gltf.SwapYZ(scale);

                            transCurve.SetPoint(timeSec, new Vector3(gltfPos.X, gltfPos.Y, gltfPos.Z));
                            rotCurve.SetPoint(timeSec, gltfRot);
                            scaleCurve.SetPoint(timeSec, new Vector3(gltfScale.X, gltfScale.Y, gltfScale.Z));
                        }

                        var boneName = b < refSkel.FinalRefBoneInfo.Length
                            ? refSkel.FinalRefBoneInfo[b].Name.Text
                            : $"bone_{b}";
                        tracksMeta.Add(new
                        {
                            boneIndex = b,
                            boneName,
                            keyPosCount = track.KeyPos.Length,
                            keyQuatCount = track.KeyQuat.Length,
                            keyScaleCount = track.KeyScale.Length
                        });
                    }

                    seqMetaList.Add(new
                    {
                        name = animName,
                        numFrames,
                        framesPerSecond = sourceFps,
                        cue4parseFramesPerSecond = seq.FramesPerSecond,
                        durationSec,
                        animEndTime = seq.AnimEndTime,
                        isAdditive = seq.IsAdditive,
                        rateScale = seq.OriginalSequence.RateScale,
                        interpolation = seq.OriginalSequence.Interpolation.ToString(),
                        enableRootMotion = seq.OriginalSequence.bEnableRootMotion,
                        totalTracks = seq.Tracks.Count,
                        tracksWithKeys = tracksMeta.Count,
                        tracks = tracksMeta
                    });
                }

                var model = sceneBuilder.ToGltf2();
                var outGlb = outBase + ".glb";
                File.WriteAllBytes(outGlb, model.WriteGLB().ToArray());
                manifest.Record(assetPath, "anim", outGlb);

                var outMeta = outBase + ".anim.json";
                File.WriteAllText(outMeta, JsonConvert.SerializeObject(new
                {
                    package = assetPath,
                    name = animAsset.Name,
                    skeleton = animSet.Skeleton.Name,
                    boneCount = skelDto.Bones.Length,
                    sequences = seqMetaList
                }, Formatting.Indented));
                manifest.Record(assetPath, "anim", outMeta);
                ok++;
            }
            catch (Exception ex)
            {
                err++;
                Console.Error.WriteLine($"[anim][ERR] {assetPath}: {ex.GetType().Name}: {ex.Message}");
            }
        }

        Console.WriteLine($"[anim] ok={ok} err={err}");
        return err == 0 ? 0 : 1;
    }
}
