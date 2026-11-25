// provenance: shader:MM_UI_Ripples/res0_shader4_e18_Pixel
uniform vec4 u_Color;
uniform float u_Size;
uniform float u_width;
uniform float u_Blur;
uniform float u_Alpha;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec2 centered = (v_Uv * 2.0) - vec2(1.0);
  float dist = length(centered);

  float innerEdge = clamp((dist - u_Size) / max(u_Blur, 0.0001), 0.0, 1.0);
  float outerEdge = clamp((dist - (u_Size + u_width)) / max(-u_Blur, -0.0001), 0.0, 1.0);
  float combined = innerEdge * outerEdge;
  float ring = (3.0 - (2.0 * outerEdge)) * (3.0 - (2.0 * innerEdge)) * (combined * combined);
  float mask = clamp(ring - (ring * u_Alpha), 0.0, 1.0);

  vec3 rgb = max(u_Color.rgb, 0.0) * v_Color.rgb * (v_Color.a * mask);
  fragColor = vec4(rgb, mask * v_Color.a);
}
