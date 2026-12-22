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
uniform float u_InputScale;
uniform float u_InputMin;
uniform float u_InputMax;
// Footage-fitted per-screen tones, used where the extracted curve and gradients do not reproduce the game.
uniform float u_ToneAmount;
uniform vec3 u_ToneLow;
uniform vec3 u_ToneMid;
uniform vec3 u_ToneHigh;
uniform vec2 u_ToneEdges;
uniform vec2 u_ToneFall;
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

  float inputScale = u_InputScale > 0.0 ? u_InputScale : 1.0;
  float inputMax = u_InputMax > 0.0 ? u_InputMax : 1.0;
  float rawLum = clamp(raw.r * inputScale, u_InputMin, inputMax);
  float lum = clamp(((1.0 + u_Contrast) - (-u_Contrast)) * rawLum + (-u_Contrast), 0.0, 1.0);
  float tA = lum < u_A_Threshold ? 0.0 : 1.0;
  float tB = (lum < u_B_Threshold ? 0.0 : 1.0) * u_B_Threshold;
  float tC = (lum < u_C_Threshold ? 0.0 : 1.0) * u_C_Threshold;
  float tD = (lum < u_D_Threshold ? 0.0 : 1.0) * u_D_Threshold;
  float tE = (lum < u_E_Threshold ? 0.0 : 1.0) * u_E_Threshold;
  float band = max(max(tA, max(tB, tC)), max(tD, tE)) + 0.03;

  vec3 curve = texture(u_CA_UI_CampColorCurve, vec2(band, u_Param)).rgb;

  vec2 texSize = max(vec2(u_TexSize_X, u_TexSize_Y), max(u_Resolution, vec2(1.0)));
  vec2 stepUv = (1.0 / texSize) * max(u_LineWidth, 0.0);
  vec3 c = max(raw, vec3(0.02));
  vec3 n0 = max(texture(u_RT_Temp1, v_Uv + vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n1 = max(texture(u_RT_Temp1, v_Uv - vec2(stepUv.x, 0.0)).rgb, vec3(0.02));
  vec3 n2 = max(texture(u_RT_Temp1, v_Uv + vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 n3 = max(texture(u_RT_Temp1, v_Uv - vec2(0.0, stepUv.y)).rgb, vec3(0.02));
  vec3 lap = ((min(n0, 0.9) + min(n1, 0.9) + min(n2, 0.9) + min(n3, 0.9)) - (min(c, 0.9) * 4.0)) * 1.5 - vec3(0.05);
  float edge = dot(vec3(0.299, 0.587, 0.114), clamp(lap, 0.0, 1.0));

  vec3 inked = clamp(curve - vec3(edge), 0.0, 1.0);
  vec3 outRgb = mix(srgbBase, inked, u_Alpha);

  if (u_ToneAmount > 0.0) {
    const float SOFT = 0.03;
    vec3 tone = mix(u_ToneLow, u_ToneMid, smoothstep(u_ToneEdges.x - SOFT, u_ToneEdges.x + SOFT, raw.r));
    tone = mix(tone, u_ToneHigh, smoothstep(u_ToneEdges.y - SOFT, u_ToneEdges.y + SOFT, raw.r));
    float screenV = gl_FragCoord.y / max(u_Resolution.y, 1.0);
    outRgb = mix(outRgb, tone * mix(u_ToneFall.y, u_ToneFall.x, screenV), u_ToneAmount);
  }

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, v_Color.a);
}
