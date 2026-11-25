// provenance: shader:MB_UI_P_Hologram/res0_shader4_e11_Pixel
uniform sampler2D u_MaskTexA_Holo;
uniform sampler2D u_MaskTexB_Holo;
uniform sampler2D u_MaskTexC_Holo;
uniform sampler2D u_MaskTexD_Holo;
uniform sampler2D u_CA_UI_CampColorCurve;
uniform sampler2D u_BlendFunc_DefBase;

uniform float u_TransitionRate_Holo;
uniform float u_ScaleGradient_Holo;
uniform float u_ColorOffset_Holo;
uniform float u_ColorID_Holo;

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
  vec2 pos = centeredUv + vec2(mix(endU, startU, rate), mix(endV, startV, rate));
  float ang = mix(endRot, startRot, rate) * twoPi;
  float c = cos(ang);
  float s = sin(ang);
  vec2 rot = vec2(dot(pos, vec2(c, -s)), dot(pos, vec2(s, c)));
  vec2 layerUv = ((rot + vec2(0.5)) / max(scale, 0.0001)) + vec2(0.5);
  return texture(tex, layerUv).r;
}

float overlayChannel(float baseCh, float blendCh) {
  float centered = blendCh - 0.5;
  return abs((blendCh >= 0.5)
    ? (1.0 - ((1.0 - baseCh) * (1.0 - (centered * 2.0))))
    : ((blendCh * 2.0) * baseCh));
}

void main() {
  vec2 centeredUv = vec2((v_Uv.x * 1.77777779102325439453125) - 0.888888895511627197265625, v_Uv.y - 0.5);
  float rate = u_TransitionRate_Holo;

  float a = sampleHoloLayer(u_MaskTexA_Holo, centeredUv, u_TexA_StartU, u_TexA_StartV, u_TexA_EndU, u_TexA_EndV, u_TexA_StartRot, u_TexA_EndRot, u_TexA_Scale, rate);
  float b = sampleHoloLayer(u_MaskTexB_Holo, centeredUv, u_TexB_StartU, u_TexB_StartV, u_TexB_EndU, u_TexB_EndV, u_TexB_StartRot, u_TexB_EndRot, u_TexB_Scale, rate);
  float c = sampleHoloLayer(u_MaskTexC_Holo, centeredUv, u_TexC_StartU, u_TexC_StartV, u_TexC_EndU, u_TexC_EndV, u_TexC_StartRot, u_TexC_EndRot, u_TexC_Scale, rate);
  float d = sampleHoloLayer(u_MaskTexD_Holo, centeredUv, u_TexD_StartU, u_TexD_StartV, u_TexD_EndU, u_TexD_EndV, u_TexD_StartRot, u_TexD_EndRot, u_TexD_Scale, rate);

  float combined = max(max(a, b), max(c, d));
  float maskSq = combined * combined;

  float gradU = (maskSq * 0.100000001490116119384765625) + (((v_Uv.x - 1.0) + u_ColorOffset_Holo) * u_ScaleGradient_Holo);
  vec4 grad = texture(u_CA_UI_CampColorCurve, vec2(gradU, u_ColorID_Holo));
  float weight = grad.a * maskSq;
  vec3 blendRgb = (weight * (grad.rgb - vec3(0.5))) + vec3(0.5);

  vec3 baseRgb = texture(u_BlendFunc_DefBase, v_Uv).rgb;
  vec3 outRgb = vec3(
    overlayChannel(baseRgb.r, blendRgb.r),
    overlayChannel(baseRgb.g, blendRgb.g),
    overlayChannel(baseRgb.b, blendRgb.b)
  );

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, v_Color.a);
}
