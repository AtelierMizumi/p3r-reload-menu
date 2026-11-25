// provenance: shader:MM_UI_Camp_Commu_BG/res0_shader4_e12_Pixel
uniform sampler2D u_RT_Temp1;
uniform sampler2D u_CurveAtlas;

uniform vec2 u_Resolution;
uniform float u_A_Threshold;
uniform float u_B_Threshold;
uniform float u_C_Threshold;
uniform float u_D_Threshold;
uniform float u_E_Threshold;
uniform float u_Contrast;
uniform float u_Curve;
uniform float u_LineWidth;
uniform float u_Alpha;
uniform float u_PlusBlue;
uniform float u_Reverse;
uniform float u_ReverseCurve;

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
  vec3 clampedLap = clamp(lap, 0.0, 1.0);
  return dot(vec3(0.299, 0.587, 0.114), clampedLap);
}

void main() {
  vec3 raw = texture(u_RT_Temp1, v_Uv).rgb;
  vec3 srgbBase = vec3(
    raw.r <= 0.0 ? 0.0 : pow(raw.r, 0.4545),
    raw.g <= 0.0 ? 0.0 : pow(raw.g, 0.4545),
    raw.b <= 0.0 ? 0.0 : pow(raw.b, 0.4545)
  );

  float adj = clamp(mix(u_Contrast, 0.0, raw.r) + (raw.r * (1.0 - u_Contrast)), 0.0, 1.0);
  float lum = dot(u_Param1.rgb, vec3(adj));

  float tA = lum < u_A_Threshold ? 0.0 : 1.0;
  float tB = (lum < u_B_Threshold ? 0.0 : 1.0) * u_B_Threshold;
  float tC = (lum < u_C_Threshold ? 0.0 : 1.0) * u_C_Threshold;
  float tD = (lum < u_D_Threshold ? 0.0 : 1.0) * u_D_Threshold;
  float tE = (lum < u_E_Threshold ? 0.0 : 1.0) * u_E_Threshold;
  float band = max(max(tA, max(tB, tC)), max(tD, tE));

  vec3 curveCol = texture(u_CurveAtlas, vec2(band + 0.03, u_Curve)).rgb;
  float edge = computeLaplacianEdge(u_RT_Temp1, v_Uv, 1.0 / max(u_Resolution, vec2(1.0)), u_LineWidth);
  vec3 inked = clamp(curveCol - vec3(edge), 0.0, 1.0);

  float screenY = gl_FragCoord.y / max(u_Resolution.y, 1.0);
  float ramp = clamp((screenY * 1.2) - 0.2, 0.0, 1.0);
  float rampMask = (1.0 - ramp) > 0.9999 ? 0.0 : 1.0;
  float botGlow = (1.0 - clamp(screenY * 2.16, 0.0, 1.0)) * 0.77;

  vec3 gradFactor = mix(vec3(1.0), (1.0 - ramp) + (ramp * u_GradationA.rgb), rampMask);
  vec3 stylized = mix(srgbBase, (inked * gradFactor) + (botGlow * u_GradationB.rgb), u_Alpha);
  vec3 outRgb = mix(stylized, u_MultipleBulePanel.rgb, u_PlusBlue);

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, v_Color.a);
}
