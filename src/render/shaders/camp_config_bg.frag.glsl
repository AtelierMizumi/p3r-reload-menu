// provenance: shader:MM_UI_Camp_Config_BG/res0_shader4_e4_Pixel
uniform sampler2D u_RT_Temp1;
uniform sampler2D u_CA_UI_Camp_Config;

uniform vec2 u_Resolution;
uniform float u_Curve;
uniform float u_Alpha;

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

  float stepR = raw.r < 0.45 ? 0.0 : 1.0;
  float curved = (raw.g <= 0.0 ? 0.0 : pow(raw.g, 0.4535)) + (raw.b * 0.268);
  float band = max(curved < 0.3 ? 0.0 : 0.3, curved < 0.1 ? 0.0 : 0.1);
  float lookupU = ((raw.g < 0.395 ? 0.0 : 0.5) + (raw.b < 0.06 ? 0.0 : 0.5)) + band;

  vec3 gradCol = texture(u_CA_UI_Camp_Config, vec2(lookupU, u_Curve)).rgb;
  float screenY = gl_FragCoord.y / max(u_Resolution.y, 1.0);
  float ramp = clamp(screenY - 0.074074074, 0.0, 1.0);
  float topMask = (1.0 - ramp) > 0.9999 ? 0.0 : 1.0;
  float botGlow = (1.0 - clamp(screenY * 1.08, 0.0, 1.0));

  vec3 accent = vec3(0.063646, 0.109847, 0.391667) * stepR;
  vec3 tint = vec3(0.0738866, 0.2687177, 0.3408854);
  vec3 outRgb = mix(srgbBase, accent + (gradCol + (botGlow * tint)), u_Alpha);
  outRgb = mix(outRgb, outRgb * (1.0 - (ramp * 0.25)), topMask);

  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, v_Color.a);
}
