// provenance: shader:MB_CH_OlOpCamp/res0_shader15_e15_Pixel
uniform sampler2D u_ColorTex;

uniform vec4 u_LineColor;
uniform vec4 u_FillColor;
uniform float u_Opacity;
uniform float u_AlphaCrunch;

in vec2 v_Uv;
layout(location = 0) out vec4 fragColor;

void main() {
  float texA = texture(u_ColorTex, v_Uv).a;
  float alpha = clamp(u_Opacity * mix(1.0, texA, u_AlphaCrunch), 0.0, 1.0);
  vec3 outRgb = mix(u_LineColor.rgb, u_FillColor.rgb, u_FillColor.a);
  fragColor = vec4(max(outRgb, 0.0), alpha);
}
