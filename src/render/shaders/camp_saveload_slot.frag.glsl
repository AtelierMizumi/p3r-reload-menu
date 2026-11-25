// provenance: shader:MM_UI_SaveLoad_GoodEnd_SlotBG/res0_shader4_e17_Pixel
uniform sampler2D u_T_UI_SaveLoad_Sakura;

uniform float u_Time;
uniform float u_Alpha;
uniform float u_Alpha1;
uniform float u_Alpha2;
uniform float u_Alpha3;
uniform float u_Horizontal1;
uniform float u_Horizontal2;
uniform float u_Horizontal3;
uniform float u_Vertical1;
uniform float u_Vertical2;
uniform float u_Vertical3;
uniform float u_RotationSpeed1;
uniform float u_RotationSpeed2;
uniform float u_RotationSpeed3;
uniform vec4 u_Color;
uniform vec4 u_BGColor;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

vec3 sampleRotLayer(sampler2D tex, vec2 uv, vec2 scale, vec2 ofs, float speed) {
  vec2 d = (uv * scale) - vec2(0.5) + ofs;
  float ang = fract(speed * u_Time) * 6.283185482025146484375;
  float c = cos(ang);
  float s = sin(ang);
  vec2 r = vec2(dot(d, vec2(c, -s)), dot(d, vec2(s, c))) + vec2(0.5);
  return texture(tex, r).rgb;
}

void main() {
  vec3 l0 = sampleRotLayer(
    u_T_UI_SaveLoad_Sakura,
    v_Uv,
    vec2(6.8359375, 0.830078065395355224609375),
    vec2(u_Vertical1, u_Horizontal1),
    u_RotationSpeed1
  );
  vec3 l1 = sampleRotLayer(
    u_T_UI_SaveLoad_Sakura,
    v_Uv,
    vec2(7.19572353363037109375, 0.873766481876373291015625),
    vec2(u_Vertical2, u_Horizontal2),
    u_RotationSpeed2
  );
  vec3 l2 = sampleRotLayer(
    u_T_UI_SaveLoad_Sakura,
    v_Uv,
    vec2(3.597861766815185546875, 0.4368832409381866455078125),
    vec2(u_Vertical3, u_Horizontal3),
    u_RotationSpeed3
  );

  vec3 blended = (l0 * u_Alpha1) + (l1 * u_Alpha2) + (l2 * u_Alpha3);
  vec3 tint = mix(u_BGColor.rgb, u_Color.rgb, blended);
  vec3 srgb = vec3(
    tint.r <= 0.0 ? 0.0 : pow(tint.r, 0.4544999897480010986328125),
    tint.g <= 0.0 ? 0.0 : pow(tint.g, 0.4544999897480010986328125),
    tint.b <= 0.0 ? 0.0 : pow(tint.b, 0.4544999897480010986328125)
  );
  vec3 outRgb = mix(srgb, u_BGColor.rgb, 0.25) * v_Color.rgb;
  fragColor = vec4(max(outRgb, 0.0), clamp(u_Alpha, 0.0, 1.0) * v_Color.a);
}
