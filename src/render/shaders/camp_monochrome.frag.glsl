// provenance: shader:MM_UI_P_Monochrome/res0_shader1_e4_Pixel
uniform sampler2D u_RT_Temp1;
uniform sampler2D u_CA_UI_CampColorCurve;

uniform vec2 u_Resolution;
uniform float u_A_Threshold;
uniform float u_B_Threshold;
uniform float u_C_Threshold;
uniform float u_D_Threshold;
uniform float u_E_Threshold;
uniform float u_Contrast;
uniform float u_LineWidth;
uniform float u_Alpha;
uniform float u_Param;
uniform float u_TexSize_X;
uniform float u_TexSize_Y;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec3 raw = texture(u_RT_Temp1, v_Uv).rgb;
  vec3 srgbBase = vec3(
    raw.r <= 0.0 ? 0.0 : pow(raw.r, 0.4545),
    raw.g <= 0.0 ? 0.0 : pow(raw.g, 0.4545),
    raw.b <= 0.0 ? 0.0 : pow(raw.b, 0.4545)
  );

  float lum = dot(vec3(0.299, 0.587, 0.114), clamp(vec3(raw.r * max(u_Contrast, 0.0001)), 0.0, 1.0));
  float tA = lum < u_A_Threshold ? 0.0 : 1.0;
  float tB = (lum < u_B_Threshold ? 0.0 : 1.0) * u_B_Threshold;
  float tC = (lum < u_C_Threshold ? 0.0 : 1.0) * u_C_Threshold;
  float tD = (lum < u_D_Threshold ? 0.0 : 1.0) * u_D_Threshold;
  float tE = (lum < u_E_Threshold ? 0.0 : 1.0) * u_E_Threshold;
  float band = max(max(tA, max(tB, tC)), max(tD, tE)) + 0.03;

  vec3 curveA = texture(u_CA_UI_CampColorCurve, vec2(band, 0.0)).rgb;
  vec3 curveB = texture(u_CA_UI_CampColorCurve, vec2(band, u_Param)).rgb;

  vec2 texSize = max(vec2(u_TexSize_X, u_TexSize_Y), max(u_Resolution, vec2(1.0)));
  vec2 stepUv = (1.0 / texSize) * max(u_LineWidth, 0.0);
  vec3 c = max(raw, vec3(0.02));
  vec3 n0 = max(texture(u_RT_Temp1, v_Uv + vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n1 = max(texture(u_RT_Temp1, v_Uv - vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n2 = max(texture(u_RT_Temp1, v_Uv + vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 n3 = max(texture(u_RT_Temp1, v_Uv - vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 lap = ((min(n0, 0.9) + min(n1, 0.9) + min(n2, 0.9) + min(n3, 0.9)) - (min(c, 0.9) * 4.0)) * 1.5 - vec3(0.05);
  float edge = dot(vec3(0.299, 0.587, 0.114), clamp(lap, 0.0, 1.0));

  vec3 inkedA = clamp(curveA - vec3(edge), 0.0, 1.0);
  vec3 inkedB = clamp(curveB - vec3(edge), 0.0, 1.0);

  float screenY = gl_FragCoord.y / max(u_Resolution.y, 1.0);
  float ramp = clamp(screenY * 1.08, 0.0, 1.0);
  vec3 gradBlend = mix(inkedA, inkedB, ramp);
  vec3 outRgb = mix(srgbBase, gradBlend, u_Alpha);

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, v_Color.a);
}
