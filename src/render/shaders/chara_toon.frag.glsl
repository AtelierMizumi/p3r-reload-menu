// provenance: shader:MM_CH_Camp_OpMk/res0_shader10_e10_Pixel
uniform sampler2D u_ColorTex;
uniform sampler2D u_maskTex;

uniform float u_SphereNormal_Toon;
uniform float u_HeightOffset_SpN;
uniform float u_CenterDepthOffset_SpN;
uniform float u_DownwardVectorOffset_SpN;
uniform float u_ToonThreshold_TS;
uniform float u_ToonSoftness_TS;
uniform float u_ToonDarkness_TS;
uniform float u_Toon2Softness_TS;
uniform float u_BaseSoftness_TS;
uniform float u_PaintIntensity_TS;
uniform float u_Offset_RLS;
uniform float u_BokehWidth_RLS;
uniform float u_ParallaxRatio;

uniform vec4 u_LightColor;
uniform vec4 u_ShadowColor;
uniform vec4 u_Shadow2Color;
uniform vec4 u_FillColor;
uniform vec4 u_LightVectorOffset;
uniform vec4 u_ReflectionColor_RLS;
uniform vec3 u_LightDir;

in vec2 v_Uv;
in vec3 v_WorldPos;
in vec3 v_WorldNormal;
in vec3 v_ActorOrigin;
layout(location = 0) out vec4 fragColor;

void main() {
  vec4 albedoSample = texture(u_ColorTex, v_Uv);
  vec4 maskSample = texture(u_maskTex, v_Uv);

  vec3 viewDir = normalize(cameraPosition - v_WorldPos);
  vec3 lightDir = normalize(u_LightDir + u_LightVectorOffset.rgb);
  vec3 halfVec = normalize(lightDir + viewDir);

  vec3 delta = v_WorldPos - (v_ActorOrigin + vec3(0.0, u_HeightOffset_SpN, u_CenterDepthOffset_SpN));
  vec3 absDelta = abs(delta);
  float maxAxis = max(absDelta.x, max(absDelta.y, absDelta.z));
  vec3 dom = max((absDelta / max(maxAxis, 0.0001)) - vec3(0.3), vec3(0.0));
  vec3 sphRaw = delta - (delta * min(dom, vec3(1.0)));
  vec3 sphDir = normalize(sphRaw + vec3(0.0, 0.0, 0.0001));
  sphDir.y = sphDir.y + (u_DownwardVectorOffset_SpN * (abs(sphDir.y) - sphDir.y));
  sphDir = normalize(sphDir);

  vec3 vertNorm = normalize(v_WorldNormal);
  vec3 toonNorm = normalize(mix(vertNorm, sphDir, clamp(u_SphereNormal_Toon, 0.0, 1.0)));

  float maskRim = clamp(maskSample.a * 2.0, 0.0, 1.0);
  float selfLit = 1.0 - clamp((1.01 - maskSample.a) * 2.0, 0.0, 1.0);
  float ndl = ((dot(halfVec, toonNorm) + 1.0) * 0.5) * maskRim;
  float lit = clamp(selfLit + ndl, 0.0, 1.0);

  float band1Base = u_ToonThreshold_TS + lit;
  float band1 = clamp((band1Base + u_ToonSoftness_TS) / max(u_BaseSoftness_TS, 0.0001), 0.0, 1.0);
  band1 = max(max(band1, band1Base), u_ToonDarkness_TS);
  float maskMod = mix(1.0, maskRim, u_PaintIntensity_TS);
  band1 = maskMod * min(band1, maskMod);

  float band2 = clamp((lit + u_Offset_RLS) / max(u_Toon2Softness_TS, 0.0001), 0.0, 1.0);

  vec3 shadowMix = mix(u_Shadow2Color.rgb, mix(u_ShadowColor.rgb, u_LightColor.rgb, band1), band2);
  vec3 litColor = shadowMix * albedoSample.rgb;
  vec3 rimHighlight = u_ReflectionColor_RLS.rgb * pow(max(1.0 - max(dot(vertNorm, viewDir), 0.0), 0.0), max(u_BokehWidth_RLS, 1.0)) * 0.1;
  vec3 finalRgb = mix(litColor + rimHighlight, u_FillColor.rgb, u_FillColor.a);

  fragColor = vec4(max(finalRgb, 0.0), 1.0);
}
