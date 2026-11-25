// provenance: shader:MM_UI_Camp_Quest_BG/res0_shader4_e1_Pixel
uniform vec2 u_Resolution;
uniform float u_Alpha;
uniform vec4 u_GradationA;
uniform vec4 u_GradationB;
uniform vec4 u_MultipleBulePanel;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float screenY = gl_FragCoord.y / max(u_Resolution.y, 1.0);
  float ramp = clamp((screenY * 1.2) - 0.2, 0.0, 1.0);
  float rampMask = (1.0 - ramp) > 0.9999 ? 0.0 : 1.0;
  float botGlow = (1.0 - clamp(screenY * 2.16, 0.0, 1.0)) * 0.77;

  vec3 gradRgb = (rampMask * u_GradationB.rgb * (((u_GradationA.rgb - vec3(1.0)) * ramp) + vec3(1.0)))
    + (u_GradationB.rgb * (1.0 - rampMask))
    + (botGlow * u_MultipleBulePanel.rgb);

  vec3 outRgb = mix(gradRgb, u_MultipleBulePanel.rgb, 0.0);
  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, clamp(u_Alpha, 0.0, 1.0) * v_Color.a);
}
