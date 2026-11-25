// provenance: shader:MM_UI_OneMask/res0_shader4_e5_Pixel
uniform sampler2D u_Texture;
uniform sampler2D u_SceneTexture;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec3 sceneRgb = texture(u_SceneTexture, v_Uv).rgb;
  float maskA = texture(u_Texture, v_Uv).a;
  float alpha = clamp((max(maskA - 0.6, 0.0)) * 10.0, 0.0, 1.0);
  vec3 masked = sceneRgb * alpha;
  vec3 outRgb = mix(masked, u_Color.rgb, u_Color.a);
  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, alpha * v_Color.a);
}
