// provenance: shader:MM_UI_AllMask/res0_shader4_e7_Pixel
uniform sampler2D u_Texture;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float a = texture(u_Texture, v_Uv).a;
  float binaryMask = 1.0 - float(1 - int(abs(a - 0.55) + 0.5));
  float outAlpha = clamp(binaryMask, 0.0, 1.0) * v_Color.a;
  vec3 outRgb = max(u_Color.rgb * u_Color.a, 0.0) * v_Color.rgb;
  fragColor = vec4(outRgb, outAlpha);
}
