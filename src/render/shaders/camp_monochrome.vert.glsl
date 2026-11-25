// provenance: shader:MM_UI_P_Monochrome/res0_shader0_e7_Vertex
uniform vec4 u_TintColor;

out vec2 v_Uv;
out vec4 v_Color;

void main() {
  v_Uv = uv;
  v_Color = u_TintColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
