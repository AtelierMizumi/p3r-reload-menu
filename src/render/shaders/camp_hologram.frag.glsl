// provenance: shader:MB_UI_P_Hologram/res0_shader4_e11_Pixel
uniform sampler2D u_MaskTexA_Holo;
uniform sampler2D u_MaskTexB_Holo;
uniform sampler2D u_MaskTexC_Holo;
uniform sampler2D u_MaskTexD_Holo;
uniform sampler2D u_CA_UI_CampColorCurve;

uniform float u_TransitionRate_Holo;
uniform float u_ScaleGradient_Holo;
uniform float u_ColorOffset_Holo;
uniform float u_ColorID_Holo;
// 0: write the hard-light multiplier k, 1: write the offset c (out = frame * k + c).
uniform float u_HardLightTerm;

uniform float u_TexA_StartU;
uniform float u_TexA_StartV;
uniform float u_TexA_EndU;
uniform float u_TexA_EndV;
uniform float u_TexA_StartRot;
uniform float u_TexA_EndRot;
uniform float u_TexA_Scale;

uniform float u_TexB_StartU;
uniform float u_TexB_StartV;
uniform float u_TexB_EndU;
uniform float u_TexB_EndV;
uniform float u_TexB_StartRot;
uniform float u_TexB_EndRot;
uniform float u_TexB_Scale;

uniform float u_TexC_StartU;
uniform float u_TexC_StartV;
uniform float u_TexC_EndU;
uniform float u_TexC_EndV;
uniform float u_TexC_StartRot;
uniform float u_TexC_EndRot;
uniform float u_TexC_Scale;

uniform float u_TexD_StartU;
uniform float u_TexD_StartV;
uniform float u_TexD_EndU;
uniform float u_TexD_EndV;
uniform float u_TexD_StartRot;
uniform float u_TexD_EndRot;
uniform float u_TexD_Scale;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

float sampleHoloLayer(
  sampler2D tex,
  vec2 centeredUv,
  float startU,
  float startV,
  float endU,
  float endV,
  float startRot,
  float endRot,
  float scale,
  float rate
) {
  float twoPi = 6.283185482025146484375;
  // Pixel_3784b7e0ddd9: pos = centered + Start + (End - Start) * rate (vec4 slots 1..8).
  vec2 pos = centeredUv + vec2(mix(startU, endU, rate), mix(startV, endV, rate));
  float ang = mix(startRot, endRot, rate) * twoPi;
  float c = cos(ang);
  float s = sin(ang);
  vec2 rot = vec2(dot(pos, vec2(c, -s)), dot(pos, vec2(s, c)));
  // Scale slot .w holds 0.5 / Scale (preshader Div), subtracted after the scale.
  float safeScale = abs(scale) > 0.0001 ? scale : 0.0001;
  vec2 layerUv = ((rot + vec2(0.5)) / safeScale) + vec2(0.5) - (0.5 / safeScale);
  return texture(tex, layerUv).r;
}

void main() {
  // Slate TEXCOORD has v = 0 at the top; createFullscreenQuadGeometry has v = 1 there. The base RT
  // is still sampled with v_Uv (GL orientation).
  vec2 slateUv = vec2(v_Uv.x, 1.0 - v_Uv.y);
  vec2 centeredUv = vec2((slateUv.x * 1.77777779102325439453125) - 0.888888895511627197265625, slateUv.y - 0.5);
  float rate = u_TransitionRate_Holo;

  float a = sampleHoloLayer(u_MaskTexA_Holo, centeredUv, u_TexA_StartU, u_TexA_StartV, u_TexA_EndU, u_TexA_EndV, u_TexA_StartRot, u_TexA_EndRot, u_TexA_Scale, rate);
  float b = sampleHoloLayer(u_MaskTexB_Holo, centeredUv, u_TexB_StartU, u_TexB_StartV, u_TexB_EndU, u_TexB_EndV, u_TexB_StartRot, u_TexB_EndRot, u_TexB_Scale, rate);
  float c = sampleHoloLayer(u_MaskTexC_Holo, centeredUv, u_TexC_StartU, u_TexC_StartV, u_TexC_EndU, u_TexC_EndV, u_TexC_StartRot, u_TexC_EndRot, u_TexC_Scale, rate);
  float d = sampleHoloLayer(u_MaskTexD_Holo, centeredUv, u_TexD_StartU, u_TexD_StartV, u_TexD_EndU, u_TexD_EndV, u_TexD_StartRot, u_TexD_EndRot, u_TexD_Scale, rate);

  float combined = max(max(a, b), max(c, d));
  float maskSq = combined * combined;

  float gradU = (maskSq * 0.100000001490116119384765625) + (((v_Uv.x - 1.0) + u_ColorOffset_Holo * 2.0) * u_ScaleGradient_Holo);
  vec4 grad = texture(u_CA_UI_CampColorCurve, vec2(gradU, u_ColorID_Holo));
  float weight = grad.a * maskSq;
  vec3 blendRgb = (weight * (grad.rgb - vec3(0.5))) + vec3(0.5);

  // Hard light against the composited frame below (the native binding of the "Texture" base),
  // as out = base * k + c: b >= 0.5 -> k = 2 - 2b, c = 2b - 1; b < 0.5 -> k = 2b, c = 0.
  vec3 hi = step(vec3(0.5), blendRgb);
  vec3 hlScale = mix(blendRgb * 2.0, vec3(2.0) - blendRgb * 2.0, hi);
  vec3 hlOffset = hi * (blendRgb * 2.0 - vec3(1.0));
  vec3 outRgb = u_HardLightTerm > 0.5 ? hlOffset : hlScale;
  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, 1.0);
}
