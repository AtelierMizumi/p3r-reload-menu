// provenance: shader:MM_UI_P_Simple_Copy/res0_shader4_e3_Pixel
uniform sampler2D u_PM_Diffuse;
uniform sampler2D u_Prev1Tex;
uniform sampler2D u_Prev2Tex;

uniform vec2 u_Resolution;
uniform float u_HeroBlurPrev1Alpha;
uniform float u_HeroBlurPrev1Offset;
uniform float u_HeroBlurPrev2Alpha;
uniform float u_HeroBlurPrev2Offset;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec4 center = texture(u_PM_Diffuse, v_Uv);
  vec2 offsetStep = vec2(0.0003906250349245965480804443359375, 0.00069444440305233001708984375);

  float a0 = texture(u_PM_Diffuse, v_Uv - offsetStep).a;
  float a1 = texture(u_PM_Diffuse, v_Uv + vec2(offsetStep.x, -offsetStep.y)).a;
  float a2 = texture(u_PM_Diffuse, v_Uv + vec2(-offsetStep.x, offsetStep.y)).a;
  float a3 = texture(u_PM_Diffuse, v_Uv + offsetStep).a;
  float haloInv = clamp((1.0 - a0) * (1.0 - center.a) * (1.0 - a1) * (1.0 - a2) * (1.0 - a3), 0.0, 1.0);

  vec2 invRes = 1.0 / max(u_Resolution, vec2(1.0));
  vec4 prev1 = texture(u_Prev1Tex, v_Uv + vec2(u_HeroBlurPrev1Offset * invRes.x, 0.0));
  vec4 prev2 = texture(u_Prev2Tex, v_Uv + vec2(u_HeroBlurPrev2Offset * invRes.x, 0.0));
  float ghostA1 = (u_HeroBlurPrev1Alpha * 0.0039215688593685626983642578125) * prev1.a;
  float ghostA2 = (u_HeroBlurPrev2Alpha * 0.0039215688593685626983642578125) * prev2.a;

  vec3 ghostRgb = (prev1.rgb * ghostA1) + (prev2.rgb * ghostA2);
  vec3 baseRgb = mix(center.rgb, u_Color.rgb, u_Color.a);
  vec3 outRgb = mix(ghostRgb, baseRgb, center.a) * v_Color.rgb;
  float outAlpha = max(haloInv, max(center.a, max(ghostA1, ghostA2))) * v_Color.a;

  fragColor = vec4(max(outRgb, 0.0), clamp(outAlpha, 0.0, 1.0));
}
