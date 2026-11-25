// provenance: shader:MB_CH_TiFiOpSp/res0_shader3_e3_Pixel
uniform sampler2D u_FillMaskTex;

uniform vec4 u_FillColorA;
uniform vec4 u_FillColorB;
uniform vec4 u_FillColor;

in vec2 v_Uv;
layout(location = 0) out vec4 fragColor;

void main() {
  float mask = texture(u_FillMaskTex, v_Uv).r;
  float stepMask = mask < 0.5 ? 0.0 : 1.0;
  vec3 baseRgb = mix(u_FillColorB.rgb, u_FillColorA.rgb, stepMask);
  vec3 outRgb = mix(baseRgb, u_FillColor.rgb, u_FillColor.a);
  fragColor = vec4(max(outRgb, 0.0), 1.0);
}
