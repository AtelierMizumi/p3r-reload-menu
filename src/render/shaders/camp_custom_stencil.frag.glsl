// provenance: shader:MM_UI_CampCustomStencil/res0_shader4_e5_Pixel
uniform sampler2D u_SourceTex;
uniform sampler2D u_MaskTex;

uniform vec2 u_Resolution;
uniform float u_HeroGaussScale;
uniform float u_HeroGaussHorizontal;
uniform float u_HeroGaussVertical;
uniform vec4 u_HeroCaptureBgColor;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float stencilVal = texture(u_MaskTex, v_Uv).g;
  float mask = clamp(stencilVal, 0.0, 1.0);

  vec2 texel = (1.0 / max(u_Resolution, vec2(1.0))) * max(u_HeroGaussScale, 0.0);
  vec2 radius = vec2(u_HeroGaussHorizontal, u_HeroGaussVertical) * 0.0078125 * texel;

  vec4 sum = texture(u_SourceTex, v_Uv) * 0.227027;
  sum += texture(u_SourceTex, v_Uv + vec2(radius.x, 0.0)) * 0.1945946;
  sum += texture(u_SourceTex, v_Uv - vec2(radius.x, 0.0)) * 0.1945946;
  sum += texture(u_SourceTex, v_Uv + vec2(0.0, radius.y)) * 0.1945946;
  sum += texture(u_SourceTex, v_Uv - vec2(0.0, radius.y)) * 0.1945946;

  vec3 baseRgb = mix(u_HeroCaptureBgColor.rgb, sum.rgb, mask);
  vec3 outRgb = mix(baseRgb, u_Color.rgb, u_Color.a);
  fragColor = vec4(max(outRgb, 0.0) * v_Color.rgb, mask * v_Color.a);
}
