// provenance: shader:MM_UI_Camp_PersonaStatus_BG/res0_shader4_e12_Pixel
uniform sampler2D u_CA_UI_Camp_PersonaStatus;
uniform sampler2D u_T_UI_Common_Dummy_00;
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_00;
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_01;
uniform sampler2D u_T_UI_Camp_Caustics_00;

uniform vec2 u_Resolution;
uniform float u_Time;
uniform float u_A_Threshold;
uniform float u_B_Threshold;
uniform float u_C_Threshold;
uniform float u_D_Threshold;
uniform float u_E_Threshold;
uniform float u_Contrast;
uniform float u_Curve;
uniform float u_Alpha;
uniform float u_FadeAlpha;
uniform float u_UseGamma;

uniform float u_RectPointX;
uniform float u_RectPointY;
uniform float u_RectScale;
uniform float u_RectAngle;
uniform float u_RectWidth1;
uniform float u_RectHeight1;
uniform float u_RectWidth2;
uniform float u_RectHeight2;
uniform float u_RectWidth3;
uniform float u_RectHeight3;

uniform float u_SelectPlateRectWidth;
uniform float u_SelectPlateRectHeight;
uniform float u_SelectPlateScale;
uniform vec4 u_SelectPlateColor;

uniform float u_CausticsPointX;
uniform float u_CausticsPointY;
uniform float u_CausticsOffsetX;
uniform float u_CausticsOffsetY;
uniform float u_CausticsWidth;
uniform float u_CausticsHeight;
uniform float u_CausticsAngle;
uniform float u_WaveSpeed;
uniform float u_ReflectedLightSpeed;
uniform float u_SpeedX;
uniform float u_SpeedY;
uniform float u_Amount1;
uniform float u_Amount2;
uniform float u_U0;
uniform float u_V0;
uniform float u_U1;
uniform float u_V1;

uniform vec4 u_Param1;
uniform vec4 u_GradationA;
uniform vec4 u_GradationB;
uniform vec4 u_MultipleBulePanel;
uniform vec4 u_CosticesColor;
uniform vec4 u_CausticsPlateColor;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

float sdfRotatedBox(vec2 screenUv, vec2 origin, float scale, float angleRad, vec2 halfExtents) {
  vec2 d = (screenUv / max(scale, 0.0001)) - vec2(0.5) + origin;
  float c = cos(angleRad);
  float s = sin(angleRad);
  vec2 r = vec2(abs(dot(d, vec2(c, -s))), abs(dot(d, vec2(s, c)))) - halfExtents;
  float dist = length(max(r, 0.0)) * 1000.0;
  return clamp(dist, 0.0, 1.0);
}

void main() {
  vec3 raw = texture(u_T_UI_Common_Dummy_00, v_Uv).rgb;
  vec3 srgbBase = vec3(
    raw.r <= 0.0 ? 0.0 : pow(raw.r, 0.4545),
    raw.g <= 0.0 ? 0.0 : pow(raw.g, 0.4545),
    raw.b <= 0.0 ? 0.0 : pow(raw.b, 0.4545)
  );

  float lum = dot(u_Param1.rgb, vec3(clamp(raw.r * max(u_Contrast, 0.0001), 0.0, 1.0)));
  float tA = lum < u_A_Threshold ? 0.0 : 1.0;
  float tB = (lum < u_B_Threshold ? 0.0 : 1.0) * u_B_Threshold;
  float tC = (lum < u_C_Threshold ? 0.0 : 1.0) * u_C_Threshold;
  float tD = (lum < u_D_Threshold ? 0.0 : 1.0) * u_D_Threshold;
  float tE = (lum < u_E_Threshold ? 0.0 : 1.0) * u_E_Threshold;
  float band = max(max(tA, max(tB, tC)), max(tD, tE));
  vec3 curveCol = texture(u_CA_UI_Camp_PersonaStatus, vec2(band + 0.03, u_Curve)).rgb;

  vec2 screenUv = gl_FragCoord.xy / max(u_Resolution, vec2(1.0));
  float angleRad = u_RectAngle * 6.28318548;
  float r1 = sdfRotatedBox(screenUv, vec2(u_RectPointX, u_RectPointY), u_RectScale, angleRad, vec2(u_RectWidth1, u_RectHeight1));
  float r2 = sdfRotatedBox(screenUv, vec2(u_RectPointX, u_RectPointY), u_RectScale, angleRad, vec2(u_RectWidth2, u_RectHeight2));
  float r3 = sdfRotatedBox(screenUv, vec2(u_RectPointX, u_RectPointY), u_RectScale, angleRad, vec2(u_RectWidth3, u_RectHeight3));
  float plateMask = clamp(r3 * ((r2 * (1.0 - r1)) + 1.0 - r2), 0.0, 1.0);
  float invPlate = 1.0 - plateMask;

  float selectBox = sdfRotatedBox(screenUv, vec2(u_CausticsPointX, u_CausticsPointY), u_SelectPlateScale, u_CausticsAngle * 6.28318548, vec2(u_SelectPlateRectWidth, u_SelectPlateRectHeight));
  float selectMask = 1.0 - selectBox;

  vec2 warpUv = v_Uv + vec2(u_SpeedX * u_Time, u_SpeedY * u_Time);
  vec2 baseCaustic = vec2(u_CausticsOffsetX, u_CausticsOffsetY) + (vec2(u_CausticsWidth, u_CausticsHeight) * v_Uv);
  float pan = u_ReflectedLightSpeed * u_Time;
  float w1 = (u_Amount1 * texture(u_T_UI_Field_Day_Wave_Warp_00, warpUv).r) + pan;
  float w2 = u_Amount2 * texture(u_T_UI_Field_Day_Wave_Warp_01, warpUv).r;
  vec3 c1 = texture(u_T_UI_Camp_Caustics_00, baseCaustic + vec2(w1)).rgb;
  vec3 c2 = texture(u_T_UI_Camp_Caustics_00, baseCaustic + vec2(pan + w2)).rgb;
  vec3 causticLayer = ((c1 + c2) * u_CosticesColor.rgb) + u_CausticsPlateColor.rgb;

  float ramp = clamp((screenUv.y * 1.2) - 0.2, 0.0, 1.0);
  float botGlow = (1.0 - clamp(screenUv.y * 2.16, 0.0, 1.0)) * 0.77;
  vec3 bgBody = mix(srgbBase, (curveCol * mix(vec3(1.0), u_GradationA.rgb, ramp)) + (botGlow * u_GradationB.rgb), u_Alpha);
  vec3 composed = (u_SelectPlateColor.rgb * selectMask) + (selectBox * ((causticLayer * plateMask) + (invPlate * bgBody)));
  vec3 gammaRgb = mix(composed, pow(max(composed, 0.0), vec3(2.2)), u_UseGamma);
  vec3 finalRgb = mix(gammaRgb, u_MultipleBulePanel.rgb, 0.0);

  float outAlpha = clamp(selectMask + plateMask + (u_FadeAlpha * invPlate), 0.0, 1.0) * v_Color.a;
  fragColor = vec4(max(finalRgb, 0.0) * v_Color.rgb, outAlpha);
}
