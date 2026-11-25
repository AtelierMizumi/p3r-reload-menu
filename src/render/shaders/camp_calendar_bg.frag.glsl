// provenance: shader:MM_UI_Camp_Calendar_BG/res0_shader4_e1_Pixel
uniform sampler2D u_RT_Temp1;
uniform sampler2D u_CA_UI_Camp_Calendar;

uniform vec2 u_Resolution;
uniform float u_A_Threshold;
uniform float u_B_Threshold;
uniform float u_C_Threshold;
uniform float u_D_Threshold;
uniform float u_E_Threshold;
uniform float u_Contrast;
uniform float u_Curve;
uniform float u_LineWidth;
uniform float u_Blur;
uniform float u_IsCamp;
uniform float u_UseGamma;
uniform float u_Mask_Sircle_Size;
uniform float u_Mask_Sircle_Scale;
uniform float u_White_Sircle_Size;
uniform float u_White_Sircle_Scale;
uniform float u_Sircle_Center_Point_X;
uniform float u_Sircle_Center_Point_Y;

uniform vec4 u_Param1;
uniform vec4 u_Param2;
uniform vec4 u_GradationA;
uniform vec4 u_GradationB;
uniform vec4 u_MultipleBulePanel;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

float computeLaplacianEdge(sampler2D tex, vec2 uv, vec2 invRes, float width) {
  vec3 c = max(texture(tex, uv).rgb, vec3(0.02));
  vec2 stepUv = invRes * max(width, 0.0);
  vec3 n0 = max(texture(tex, uv + vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n1 = max(texture(tex, uv - vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n2 = max(texture(tex, uv + vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 n3 = max(texture(tex, uv - vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 lap = ((min(n0, 0.9) + min(n1, 0.9) + min(n2, 0.9) + min(n3, 0.9)) - (min(c, 0.9) * 4.0)) * 1.5 - vec3(0.05);
  return dot(vec3(0.0554087, 0.1416667, 0.0), clamp(lap, 0.0, 1.0));
}

void main() {
  vec3 raw = texture(u_RT_Temp1, v_Uv).rgb;
  float adj = clamp(((u_Contrast - u_Param2.z) * raw.r) + u_Param2.z, 0.0, 1.0);
  float lum = dot(u_Param1.rgb, vec3(adj));

  float tA = lum < u_A_Threshold ? 0.0 : 1.0;
  float tB = (lum < u_B_Threshold ? 0.0 : 1.0) * u_B_Threshold;
  float tC = (lum < u_C_Threshold ? 0.0 : 1.0) * u_C_Threshold;
  float tD = (lum < u_D_Threshold ? 0.0 : 1.0) * u_D_Threshold;
  float tE = (lum < u_E_Threshold ? 0.0 : 1.0) * u_E_Threshold;
  float band = max(max(tA, max(tB, tC)), max(tD, tE));

  vec3 curveCol = texture(u_CA_UI_Camp_Calendar, vec2(band + 0.03, u_Curve)).rgb;
  float edge = computeLaplacianEdge(u_RT_Temp1, v_Uv, 1.0 / max(u_Resolution, vec2(1.0)), u_LineWidth);
  vec3 inked = clamp(curveCol - vec3(edge), 0.0, 1.0);

  vec2 screenUv = gl_FragCoord.xy / max(u_Resolution, vec2(1.0));
  float ramp = clamp((screenUv.y * 1.2) - 0.2, 0.0, 1.0);
  float botGlow = (1.0 - clamp(screenUv.y * 2.16, 0.0, 1.0)) * 0.77;

  vec2 circleDelta = vec2((screenUv.x * 1.77777779) + u_Sircle_Center_Point_X, screenUv.y + u_Sircle_Center_Point_Y);
  float dist = length(circleDelta);

  float maskOuter = smoothstep(u_Mask_Sircle_Size, max(u_Mask_Sircle_Scale, u_Mask_Sircle_Size + 0.0001), dist);
  float whiteInner = smoothstep(u_White_Sircle_Size, max(u_White_Sircle_Scale, u_White_Sircle_Size + 0.0001), dist);
  float ringAlpha = (1.0 - whiteInner) * maskOuter;

  vec3 bgPanel = (inked * mix(vec3(1.0), u_GradationA.rgb, ramp)) + (botGlow * u_GradationB.rgb);
  vec3 composited = vec3(ringAlpha) + (bgPanel * (1.0 - maskOuter));
  vec3 gammaRgb = mix(composited, pow(max(composited, 0.0), vec3(2.2)), u_UseGamma);
  vec3 finalRgb = mix(gammaRgb, u_MultipleBulePanel.rgb, clamp(u_IsCamp, 0.0, 1.0) * 0.0);

  float outAlpha = clamp(mix(1.0 - whiteInner, ringAlpha, u_Blur), 0.0, 1.0) * v_Color.a;
  fragColor = vec4(max(finalRgb, 0.0) * v_Color.rgb, outAlpha);
}
